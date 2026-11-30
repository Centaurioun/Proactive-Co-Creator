import type { CreativeProject } from '../../../shared/types.ts';
import type {
  QaEvidencePacketItem,
  QaHistoryEntry,
  QaVerifiedClaim,
} from '../../../shared/narrativeTypes.ts';
import type { StoryQaAskRequest, StoryQaAskResponse } from '../../../shared/narrativeAiSchemas.ts';
import { requestGroundedStoryQa } from '../../../services/apiClient.ts';
import {
  assembleOperationContext,
  transitionContextInspectorReportStage,
} from '../context/contextAssembler.ts';
import { computeDeterministicDigest } from '../memory/textNormalization.ts';
import type { ReaderScopedProjection } from '../readerScope.ts';

/**
 * WP04 C5 — Full Grounded Story Q&A Engine.
 *
 * - Builds strictly permitted evidence packets scoped by Project/Scene/Entity/Selection + Dual-Axis Reader Boundary.
 * - Supports transparent deterministic Local Search mode (`mode: 'local'`) and explicit Remote AI (`mode: 'ai'`).
 * - Post-response per-claim citation validator verifies every cited ID against permitted context blocks.
 * - Strictly fail-closed on remote failure (`D-14`).
 */

export interface PermittedQaPacket {
  scopeKind: 'project' | 'scene' | 'entity' | 'selection';
  scopeTargetId?: string;
  scopeLabel: string;
  items: QaEvidencePacketItem[];
  omittedCount: number;
  totalCandidateCount: number;
  maxPacketItems: number;
}

const STOP_WORDS = new Set([
  'what', 'when', 'where', 'which', 'about', 'there', 'their', 'this', 'that', 'with', 'from',
  'does', 'have', 'were', 'been', 'into', 'neden', 'nasıl', 'kim', 'hangi', 'ne', 'zaman', 'nerede',
  'hakkında', 'gibi', 'için', 'daha', 'ama', 'ile', 'veya', 'olan',
]);

function extractKeywords(question: string): string[] {
  return Array.from(
    new Set(
      question
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    )
  ).slice(0, 14);
}

function scoreMatch(text: string, keywords: readonly string[]): number {
  if (!text.trim() || keywords.length === 0) return 0;
  const low = text.toLowerCase();
  let score = 0;
  for (const kw of keywords) {
    if (low.includes(kw)) score += 2;
  }
  return score;
}

function findBestSnippet(
  text: string,
  keywords: readonly string[],
  maxLen = 420
): { excerpt: string; startOffset: number; endOffset: number } {
  const low = text.toLowerCase();
  let bestPos = -1;
  for (const kw of keywords) {
    const idx = low.indexOf(kw);
    if (idx >= 0) {
      bestPos = idx;
      break;
    }
  }
  const start = bestPos >= 0 ? Math.max(0, bestPos - 90) : 0;
  const end = Math.min(text.length, start + maxLen);
  return {
    excerpt: text.slice(start, end),
    startOffset: start,
    endOffset: end,
  };
}

export function buildPermittedQaEvidencePacket(params: {
  project: CreativeProject;
  projection: ReaderScopedProjection;
  question: string;
  scopeKind: 'project' | 'scene' | 'entity' | 'selection';
  scopeTargetId?: string;
  selectedExcerpt?: {
    sectionId: string;
    startOffset: number;
    endOffset: number;
    text: string;
  };
  maxItems?: number;
}): PermittedQaPacket {
  const { project, projection, question, scopeKind, scopeTargetId, selectedExcerpt } = params;
  const maxItems = params.maxItems ?? 18;
  const keywords = extractKeywords(question);

  const candidates: Array<{ item: QaEvidencePacketItem; score: number }> = [];
  let scopeLabel = 'Permitted Manuscript & Canon';

  // 1. Explicit selection scope (validated & clamped against permitted section text and mid-scene Reader cutoff)
  if (
    scopeKind === 'selection' &&
    selectedExcerpt &&
    projection.permittedSectionIds.has(selectedExcerpt.sectionId)
  ) {
    const sec = projection.permittedSections.find((s) => s.id === selectedExcerpt.sectionId);
    if (sec && sec.text.length > 0) {
      const clampedStart = Math.max(0, Math.min(sec.text.length, selectedExcerpt.startOffset));
      const clampedEnd = Math.max(clampedStart, Math.min(sec.text.length, selectedExcerpt.endOffset));
      // Only include if the selection starts strictly before the clamped permitted section boundary
      if (clampedStart < sec.text.length && clampedEnd > clampedStart) {
        const verifiedSlice = sec.text.slice(clampedStart, clampedEnd);
        if (verifiedSlice.trim().length > 0) {
          scopeLabel = `Selection in ${sec.title || selectedExcerpt.sectionId}`;
          candidates.push({
            item: {
              sourceId: `sel_${selectedExcerpt.sectionId}_${clampedStart}`,
              sourceKind: 'manuscript-section',
              label: scopeLabel,
              sectionId: selectedExcerpt.sectionId,
              startOffset: clampedStart,
              endOffset: clampedEnd,
              excerpt: verifiedSlice.slice(0, 1400),
              sectionDigest: computeDeterministicDigest(sec.text),
            },
            score: 100,
          });
        }
      }
    }
  }

  // 2. Permitted Manuscript Sections (already conservatively cut off by projection!)
  const candidateSections =
    scopeKind === 'scene' && scopeTargetId
      ? projection.permittedSections.filter((s) => s.id === scopeTargetId)
      : projection.permittedSections;

  if (scopeKind === 'scene' && candidateSections[0]) {
    scopeLabel = `Scene: ${candidateSections[0].title || candidateSections[0].id}`;
  }

  for (const sec of candidateSections) {
    const haystack = `${sec.title}\n${sec.text}`;
    const sc = scoreMatch(haystack, keywords);
    const snippet = findBestSnippet(sec.text, keywords, 650);
    candidates.push({
      item: {
        sourceId: sec.id,
        sourceKind: 'manuscript-section',
        label: sec.title || `Untitled ${sec.kind}`,
        sectionId: sec.id,
        startOffset: snippet.startOffset,
        endOffset: snippet.endOffset,
        excerpt: snippet.excerpt || sec.text.slice(0, 650),
        sectionDigest: computeDeterministicDigest(sec.text),
      },
      score: sc + (scopeKind === 'scene' ? 50 : 1),
    });
  }

  // 3. Permitted Entities
  const candidateEntities =
    scopeKind === 'entity' && scopeTargetId
      ? projection.permittedEntities.filter((e) => (e.id ?? e.name) === scopeTargetId)
      : projection.permittedEntities;

  if (scopeKind === 'entity' && candidateEntities[0]) {
    scopeLabel = `Entity: ${candidateEntities[0].name}`;
  }

  for (const entity of candidateEntities) {
    const attrs = entity.attributes
      .map((a) => `${a.name}: ${a.confirmedValue ?? a.value[0]?.name ?? ''}${a.epistemicKind ? ` [${a.epistemicKind}]` : ''}`)
      .join('; ');
    const summary = `${entity.name} (${entity.category ?? 'entity'}): ${entity.description ?? ''} ${attrs}`.trim();
    const sc = scoreMatch(summary, keywords) + (scopeKind === 'entity' ? 40 : 0);
    if (sc > 0 || scopeKind === 'entity') {
      candidates.push({
        item: {
          sourceId: entity.id ?? `ent_${entity.name}`,
          sourceKind: 'entity',
          label: `Entity · ${entity.name}`,
          excerpt: summary.slice(0, 1200),
        },
        score: sc,
      });
    }
  }

  // 4. Permitted Relationships
  for (const rel of projection.permittedRelationships) {
    const txt = `${rel.source} -> ${rel.label} -> ${rel.target} (${rel.status ?? 'confirmed'}${rel.epistemicKind ? `, ${rel.epistemicKind}` : ''})`;
    const sc = scoreMatch(txt, keywords);
    if (sc > 0 || (scopeKind === 'entity' && (rel.sourceId === scopeTargetId || rel.targetId === scopeTargetId))) {
      candidates.push({
        item: {
          sourceId: rel.id ?? `rel_${rel.source}_${rel.target}`,
          sourceKind: 'relationship',
          label: `Relationship · ${rel.source} ↔ ${rel.target}`,
          excerpt: txt.slice(0, 600),
        },
        score: sc + 2,
      });
    }
  }

  // 5. Permitted Story Bible fields (already stripped of plot spoilers in Reader mode!)
  for (const [fieldKey, val] of Object.entries(projection.permittedStoryBible)) {
    const sc = scoreMatch(`${fieldKey} ${val}`, keywords);
    if (sc > 0) {
      candidates.push({
        item: {
          sourceId: `story_bible:${fieldKey}`,
          sourceKind: 'story-bible',
          label: `Story Bible · ${fieldKey}`,
          excerpt: val.slice(0, 800),
        },
        score: sc + 1,
      });
    }
  }

  // 6. Permitted Chronology Notes
  for (const chrono of project.narrative?.chronologyRecords ?? []) {
    if (!projection.permittedSectionIds.has(chrono.sectionId)) continue;
    if (
      projection.isReaderScoped &&
      projection.state.readerCutoffCharOffset !== null &&
      chrono.sectionId === projection.state.readerCutoffSectionId
    ) continue;
    const text = `${chrono.eventLabel || chrono.sectionId}: ${chrono.displayLabel} (${chrono.worldTimeKind})`;
    const sc = scoreMatch(text, keywords);
    if (sc > 0 || /when|date|time|timeline|ne zaman|tarih/i.test(question)) {
      candidates.push({
        item: {
          sourceId: chrono.id,
          sourceKind: 'chronology',
          label: `Chronology · ${chrono.eventLabel || chrono.sectionId}`,
          sectionId: chrono.sectionId,
          excerpt: text,
        },
        score: sc + 1,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const selected = candidates.slice(0, maxItems).map((c) => c.item);
  // Count only permitted candidates omitted by the packet budget; never disclose how much content
  // exists beyond the reader boundary.
  const omittedCount = Math.max(0, candidates.length - selected.length);

  return {
    scopeKind,
    scopeTargetId,
    scopeLabel,
    items: selected,
    omittedCount,
    totalCandidateCount: candidates.length,
    maxPacketItems: maxItems,
  };
}

/**
 * Deterministic local exact/lexical Story Q&A lookup.
 * Separates confirmed matches vs belief/reported entries vs honest absence-of-evidence.
 */
export function runLocalStoryQaLookup(params: {
  project: CreativeProject;
  question: string;
  packet: PermittedQaPacket;
  projection: ReaderScopedProjection;
}): QaHistoryEntry {
  const { project, question, packet, projection } = params;
  const keywords = extractKeywords(question);

  const matchedItems = packet.items.filter((item) => {
    if (keywords.length === 0) return true;
    return scoreMatch(`${item.label} ${item.excerpt}`, keywords) > 0;
  });

  const claims: QaVerifiedClaim[] = matchedItems.slice(0, 8).map((item) => {
    const isBeliefOrReport = /\[belief\]|\[reported\]|epistemicKind/i.test(item.excerpt);
    return {
      statement: `${item.label}: "${item.excerpt.slice(0, 220).trim()}${item.excerpt.length > 220 ? '…' : ''}"`,
      supportingSourceIds: [item.sourceId],
      unverifiedSourceIds: [],
      epistemicStatus: isBeliefOrReport ? 'reported-or-belief' : 'grounded-fact',
      ...(isBeliefOrReport
        ? { uncertaintyNote: 'Recorded as character belief or report — not settled world truth.' }
        : {}),
    };
  });

  const openGaps: string[] = [];
  if (claims.length === 0) {
    claims.push({
      statement: `No explicit match found in ${packet.items.length} permitted context block(s) for keywords: ${keywords.join(', ') || '(none)'}.`,
      supportingSourceIds: [],
      unverifiedSourceIds: [],
      epistemicStatus: 'absence-of-evidence',
      uncertaintyNote: 'Absence of evidence in scanned/permitted text does not prove non-existence in unwritten or masked scenes.',
    });
    openGaps.push('Try broadening scope, refining keywords, or invoking explicit Live AI synthesis.');
  }
  if (projection.isReaderScoped) {
    openGaps.push(`Reader Boundary active at ${projection.cutoffSectionTitle ?? `Section #${projection.state.readerCutoffOrder}`}: later scenes, unanchored entities, and global spoilers excluded.`);
  }

  return {
    id: `qa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    question,
    mode: 'local',
    scopeKind: packet.scopeKind,
    scopeTargetId: packet.scopeTargetId,
    scopeLabel: packet.scopeLabel,
    readerCutoffOrder: projection.isReaderScoped ? projection.state.readerCutoffOrder : null,
    readerCutoffCharOffset: projection.isReaderScoped ? projection.state.readerCutoffCharOffset : null,
    worldTimeFilter: projection.isWorldTimeFiltered ? projection.state.worldTimeFilter : null,
    baseRevision: Math.max(1, project.revision ?? 1),
    answerSummary:
      matchedItems.length > 0
        ? `Local exact/lexical search found ${matchedItems.length} grounded match(es) across ${packet.scopeLabel}. Select any citation to verify exact passage diff in Companion.`
        : `No direct lexical matches found inside permitted scope (${packet.scopeLabel}).`,
    claims,
    openGaps,
    conflictingAccounts: [],
    coverageNote: `Local Index · Inspected ${packet.items.length} permitted block(s); ${packet.omittedCount} permitted block(s) left outside this packet.`,
    omittedCount: packet.omittedCount,
    providerLabel: 'Local Canon & Lexical Search (No AI)',
    evidencePacket: packet.items,
    suggestedStudioDirection: matchedItems[0]?.label ? `Explore questions around ${matchedItems[0].label}` : '',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Post-response citation validator (`C5`): ensures AI never cites non-existent or masked sourceIds.
 * Any claim citing unpermitted IDs or zero verified permitted IDs is transparently downgraded.
 */
export function validateQaResponseClaims(
  response: StoryQaAskResponse,
  permittedPacket: PermittedQaPacket
): QaVerifiedClaim[] {
  const validIds = new Set(permittedPacket.items.map((item) => item.sourceId));
  return response.claims.map((claim) => {
    const valid = claim.supportingSourceIds.filter((id) => validIds.has(id));
    const unverified = claim.supportingSourceIds.filter((id) => !validIds.has(id));
    if (unverified.length > 0 || (valid.length === 0 && claim.epistemicStatus !== 'absence-of-evidence')) {
      return {
        statement: claim.statement,
        supportingSourceIds: valid,
        unverifiedSourceIds: unverified,
        epistemicStatus: 'unverified',
        uncertaintyNote:
          unverified.length > 0
            ? `Downgraded: model cited non-permitted or non-existent source(s): ${unverified.join(', ')}.`
            : 'No permitted supporting passage was cited for this statement.',
      };
    }
    return {
      statement: claim.statement,
      supportingSourceIds: valid,
      unverifiedSourceIds: [],
      epistemicStatus: claim.epistemicStatus,
      uncertaintyNote: claim.uncertaintyNote,
    };
  });
}

/**
 * Remote AI grounded Story Q&A. Strictly fail-closed on failure (D-14).
 */
export async function executeRemoteStoryQa(params: {
  project: CreativeProject;
  question: string;
  packet: PermittedQaPacket;
  projection: ReaderScopedProjection;
  language?: 'en' | 'tr';
  signal?: AbortSignal;
}): Promise<QaHistoryEntry> {
  const { project, question, packet, projection } = params;
  const dispatchedBlocks = packet.items.slice(0, 25);
  const dispatchedSectionIds = new Set(
    dispatchedBlocks.map((b) => b.sectionId).filter((id): id is string => Boolean(id))
  );
  const maxPresentationOrder =
    projection.isReaderScoped && projection.state.readerCutoffOrder !== null
      ? Math.max(0, projection.state.readerCutoffOrder - 1)
      : undefined;

  const plannedReport = assembleOperationContext(project, {
    operationIntent: 'story-qa',
    queryHint: question,
    maxPresentationOrder,
    executionStage: 'planned',
  });

  const payload: StoryQaAskRequest = {
    projectId: project.id,
    baseRevision: Math.max(1, project.revision ?? 1),
    question,
    scopeKind: packet.scopeKind,
    scopeLabel: packet.scopeLabel,
    readerBoundary: {
      active: projection.isReaderScoped,
      cutoffOrder: projection.state.readerCutoffOrder,
      cutoffCharOffset: projection.state.readerCutoffCharOffset,
      worldTimeFilter: projection.isWorldTimeFiltered ? projection.state.worldTimeFilter : null,
    },
    permittedContextBlocks: dispatchedBlocks.map((item) => ({
      sourceId: item.sourceId,
      sourceKind: item.sourceKind,
      label: item.label,
      excerpt: item.excerpt.slice(0, 2000),
    })),
    omittedCount: packet.omittedCount + Math.max(0, packet.items.length - dispatchedBlocks.length),
    language: params.language ?? 'en',
  };

  const sentReport = transitionContextInspectorReportStage(
    plannedReport,
    'sent',
    undefined,
    dispatchedSectionIds.size > 0 ? { dispatchedSectionIds } : undefined
  );

  // Never catch & mask remote errors (D-14).
  const response = await requestGroundedStoryQa(payload, params.signal);
  transitionContextInspectorReportStage(
    sentReport,
    'completed',
    response.usage?.providerInputTokens ?? response.usage?.actualPromptTokens
  );
  const verifiedClaims = validateQaResponseClaims(response, packet);

  return {
    id: `qa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    question,
    mode: 'ai',
    scopeKind: packet.scopeKind,
    scopeTargetId: packet.scopeTargetId,
    scopeLabel: packet.scopeLabel,
    readerCutoffOrder: projection.isReaderScoped ? projection.state.readerCutoffOrder : null,
    readerCutoffCharOffset: projection.isReaderScoped ? projection.state.readerCutoffCharOffset : null,
    worldTimeFilter: projection.isWorldTimeFiltered ? projection.state.worldTimeFilter : null,
    baseRevision: Math.max(1, project.revision ?? 1),
    answerSummary: response.answerSummary,
    claims: verifiedClaims,
    openGaps: response.openGaps,
    conflictingAccounts: response.conflictingAccounts,
    coverageNote: response.coverageNote,
    omittedCount: packet.omittedCount,
    providerLabel: response.usage ? `${response.usage.model}` : 'Live AI Synthesis',
    evidencePacket: packet.items,
    suggestedStudioDirection: response.suggestedStudioDirection,
    createdAt: new Date().toISOString(),
  };
}

