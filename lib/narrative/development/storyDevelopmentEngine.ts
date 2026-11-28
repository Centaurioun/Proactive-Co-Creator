import type { CreativeProject } from '../../../shared/types.ts';
import type {
  DevelopmentLensFamily,
  DevelopmentOperationHunk,
  DevelopmentPreservationPolicy,
  ManuscriptSection,
  StoryDevelopmentSession,
  StoryDevelopmentVersion,
  WholeStoryExpansionSegmentPlan,
} from '../../../shared/narrativeTypes.ts';
import type {
  StoryDevelopRequest,
  StoryDevelopResponse,
} from '../../../shared/narrativeAiSchemas.ts';
import type { CreativeLock, UnifiedManuscriptHunk, UnifiedModelOperation, UnifiedProposal } from '../../../shared/unifiedProposalTypes.ts';
import type { CreativeSession } from '../../../shared/creativeSessionTypes.ts';
import { requestStoryDevelopment } from '../../../services/apiClient.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { computeDeterministicDigest, isValidUtf16Boundary } from '../memory/textNormalization.ts';
import { createUnifiedProposalEnvelope } from '../proposals/unifiedProposalEngine.ts';
import { createCreativeSession } from '../sessions/creativeSessionEngine.ts';
import type { ReaderScopedProjection } from '../readerScope.ts';

/**
 * WP04 C1 — Story Development Engine.
 *
 * Implements all 5 lens families + subactions, UTF-16 passage selection anchors,
 * bounded whole-story expansion planner, editable Preservation Policy vs E3 Hard Locks,
 * validated replacement/insert/delete/model hunks (fixing D-15), and strict D-14
 * fail-closed remote execution vs explicit transparent local craft guidance.
 */

export interface DevelopmentSubActionMeta {
  id: string;
  label: string;
  description: string;
  prefersReplacementHunk: boolean;
}

export interface DevelopmentLensFamilyMeta {
  id: DevelopmentLensFamily;
  label: string;
  tagline: string;
  subActions: DevelopmentSubActionMeta[];
}

export const DEVELOPMENT_LENS_CATALOG: readonly DevelopmentLensFamilyMeta[] = [
  {
    id: 'expand-continue',
    label: 'Expand & Continue',
    tagline: 'Elaborate existing beats, develop chapters, plan full-story expansions, or continue from the end.',
    subActions: [
      { id: 'expand-passage', label: 'Expand Selected Passage', description: 'Deepen sensory detail and beat weight within the selected span (replacement hunk).', prefersReplacementHunk: true },
      { id: 'expand-scene', label: 'Expand Scene', description: 'Flesh out beats in the scene while respecting preservation constraints.', prefersReplacementHunk: false },
      { id: 'develop-chapter', label: 'Develop Chapters', description: 'Build chapter beats and drafted scenes within bounded scope.', prefersReplacementHunk: false },
      { id: 'whole-story-expand', label: 'Whole-Story Bounded Plan', description: 'Plan all beats & target lengths segment-by-segment before drafting.', prefersReplacementHunk: false },
      { id: 'continue-from-end', label: 'Continue Draft', description: 'Draft immediate continuation after the selected passage or scene end.', prefersReplacementHunk: false },
    ],
  },
  {
    id: 'character-depth',
    label: 'Character Depth',
    tagline: 'Sharpen motivation, relationship tension, internal conflict, POV specificity, and voice subtext without inventing contradicting facts.',
    subActions: [
      { id: 'deepen-motivation', label: 'Motivation & Stakes', description: 'Clarify character desire, cost, and immediate choices in the scene.', prefersReplacementHunk: true },
      { id: 'internal-conflict', label: 'Internal Conflict & Subtext', description: 'Surface inner contradiction without melodrama or contradicting canon.', prefersReplacementHunk: true },
      { id: 'relationship-tension', label: 'Relationship Dynamics', description: 'Heighten friction and mutual history based on established ties.', prefersReplacementHunk: true },
      { id: 'scene-pov', label: 'Scene-Specific POV Focus', description: 'Anchor perception and vocabulary to the viewpoint character.', prefersReplacementHunk: true },
    ],
  },
  {
    id: 'scene-dialogue',
    label: 'Scene & Dialogue',
    tagline: 'Rewrite passages, draft dialogue alternatives, layer nonverbal subtext, and improve clarity while keeping dialogue intent.',
    subActions: [
      { id: 'rewrite-scene', label: 'Rewrite Scene / Passage', description: 'Replace the selected span directly rather than appending.', prefersReplacementHunk: true },
      { id: 'dialogue-alternatives', label: 'Dialogue Alternatives', description: 'Offer tighter or more loaded spoken turns anchored to the passage.', prefersReplacementHunk: true },
      { id: 'nonverbal-subtext', label: 'Nonverbal & Blocking Beats', description: 'Weave physical action, silence, and subtext into existing lines.', prefersReplacementHunk: true },
      { id: 'clarity-flow', label: 'Clarity & Flow', description: 'Smooth transitions and spatial staging without altering plot outcome.', prefersReplacementHunk: true },
    ],
  },
  {
    id: 'pacing-structure',
    label: 'Pacing & Structure',
    tagline: 'Shape beat sequences, scene transitions, setup/payoff links, and restructuring options without silently reordering events.',
    subActions: [
      { id: 'beat-pacing', label: 'Sequence & Beat Pacing', description: 'Diagnose beat acceleration/deceleration and adjust beat tension.', prefersReplacementHunk: false },
      { id: 'transitions', label: 'Scene Transitions', description: 'Refine entry hook and exit turn between adjacent scenes.', prefersReplacementHunk: true },
      { id: 'setup-payoff', label: 'Setup & Payoff Links', description: 'Strengthen early planted detail or payoff echo without inventing canon.', prefersReplacementHunk: true },
      { id: 'restructure-options', label: 'Restructuring Options', description: 'Outline explicit ordering alternatives for author decision (no auto-reorder).', prefersReplacementHunk: false },
    ],
  },
  {
    id: 'voice-tighten',
    label: 'Voice & Tighten',
    tagline: 'Compress prose and trim accidental redundancy while guarding deliberate motifs, key clues, and author register.',
    subActions: [
      { id: 'tighten-prose', label: 'Tighten & Compress', description: 'Condense wording directly in place via exact replacement hunks.', prefersReplacementHunk: true },
      { id: 'trim-redundancy', label: 'Remove Accidental Repetition', description: 'Trim unintentional echoes while protecting deliberate motifs and setups.', prefersReplacementHunk: true },
      { id: 'preserve-style', label: 'Register & Voice Polish', description: 'Align cadence and diction with Story Bible voice notes without claiming mathematical style proof.', prefersReplacementHunk: true },
    ],
  },
] as const;

export const DEFAULT_PRESERVATION_POLICY: DevelopmentPreservationPolicy = {
  preservePlotBeats: true,
  preserveCharacterMotives: true,
  preserveEnding: true,
  preserveTimeline: true,
  preserveRelationships: true,
  preservePov: true,
  preserveVoice: true,
  preserveGenreTone: true,
  preserveWorldRules: true,
  allowNewSubplots: false,
  allowReorderEvents: false,
  targetLengthRange: 'match',
  customConstraints: [],
};

export function createWholeStoryExpansionPlan(
  sections: readonly ManuscriptSection[],
  targetTotalWords = 6000
): WholeStoryExpansionSegmentPlan[] {
  if (sections.length === 0) {
    return [
      {
        segmentIndex: 0,
        title: 'Opening Act & Inciting Setup',
        sectionIds: [],
        beatOutline: 'Establish core character need, world pressure, and opening hook.',
        targetWordCount: Math.max(800, Math.round(targetTotalWords * 0.35)),
        actualWordCount: 0,
        status: 'planned',
        draftText: '',
      },
      {
        segmentIndex: 1,
        title: 'Escalation & Complication',
        sectionIds: [],
        beatOutline: 'Deepen conflict, reveal cost, and escalate opposing stakes.',
        targetWordCount: Math.max(800, Math.round(targetTotalWords * 0.35)),
        actualWordCount: 0,
        status: 'planned',
        draftText: '',
      },
      {
        segmentIndex: 2,
        title: 'Climax & Resolution',
        sectionIds: [],
        beatOutline: 'Resolve central confrontation consistent with Preservation Policy.',
        targetWordCount: Math.max(800, targetTotalWords - Math.round(targetTotalWords * 0.7)),
        actualWordCount: 0,
        status: 'planned',
        draftText: '',
      },
    ];
  }

  const perSegmentCount = Math.max(1, Math.min(3, Math.ceil(sections.length / 4)));
  const buckets: ManuscriptSection[][] = [];
  for (let i = 0; i < sections.length; i += perSegmentCount) {
    buckets.push(sections.slice(i, i + perSegmentCount));
  }
  const perBucketTarget = Math.max(400, Math.round(targetTotalWords / buckets.length));

  return buckets.map((bucket, idx) => ({
    segmentIndex: idx,
    title:
      bucket.length === 1
        ? bucket[0].title || `Section ${idx + 1}`
        : `${bucket[0].title || `Part ${idx + 1}`} — ${bucket[bucket.length - 1].title || 'Segment'}`,
    sectionIds: bucket.map((s) => s.id),
    beatOutline: bucket
      .map((s) => (s.synopsis?.trim() ? s.synopsis.trim() : `${s.title || s.kind}: ${s.text.slice(0, 90).trim()}...`))
      .join(' | '),
    targetWordCount: perBucketTarget,
    actualWordCount: bucket.reduce((sum, s) => sum + (s.text.trim() ? s.text.trim().split(/\s+/).length : 0), 0),
    status: 'planned',
    draftText: '',
  }));
}

export function createDevelopmentSession(
  project: CreativeProject,
  params: {
    lensFamily?: DevelopmentLensFamily;
    subAction?: string;
    scopeKind?: StoryDevelopmentSession['scopeKind'];
    sectionIds?: string[];
    chapterId?: string;
    entityId?: string;
    passageSelection?: {
      sectionId: string;
      startOffset: number;
      endOffset: number;
      excerpt: string;
    };
    customInstruction?: string;
  }
): StoryDevelopmentSession {
  const sections = manuscriptSections(project);
  const firstSection = sections[0];
  const lensFamily = params.lensFamily ?? 'scene-dialogue';
  const lensMeta = DEVELOPMENT_LENS_CATALOG.find((l) => l.id === lensFamily) ?? DEVELOPMENT_LENS_CATALOG[0];
  const subAction = params.subAction ?? lensMeta.subActions[0].id;
  const scopeKind = params.scopeKind ?? (params.passageSelection ? 'passage' : firstSection ? 'scene' : 'whole-story');
  const sectionIds =
    params.sectionIds && params.sectionIds.length > 0
      ? params.sectionIds
      : params.passageSelection
        ? [params.passageSelection.sectionId]
        : firstSection
          ? [firstSection.id]
          : [];
  const targetSection = sections.find((s) => s.id === sectionIds[0]);
  const now = new Date().toISOString();

  return {
    id: `devsess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: project.id,
    title: `${lensMeta.label} · ${targetSection?.title || scopeKind}`,
    lensFamily,
    subAction,
    scopeKind,
    sectionIds,
    chapterId: params.chapterId,
    entityId: params.entityId,
    passageStartOffset: params.passageSelection?.startOffset,
    passageEndOffset: params.passageSelection?.endOffset,
    passageExcerpt: params.passageSelection?.excerpt,
    sectionDigest: targetSection ? computeDeterministicDigest(targetSection.text) : undefined,
    baseRevision: project.revision ?? 1,
    customInstruction: params.customInstruction ?? '',
    preservationPolicy: { ...DEFAULT_PRESERVATION_POLICY },
    wholeStoryPlan:
      scopeKind === 'whole-story'
        ? createWholeStoryExpansionPlan(sections)
        : [],
    versions: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Validates model-returned operation hunks against actual manuscript text & UTF-16 boundaries.
 * Fixes D-15: tighten/rewrite operations MUST map to valid `replace` or `delete` hunks when targeting existing prose,
 * and unanchored/incompatible spans are cleanly flagged rather than silently forcing `append-section`.
 */
export function resolveValidatedDevelopmentHunks(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  rawOps: StoryDevelopResponse['operations'],
  proposedProse: string
): DevelopmentOperationHunk[] {
  const sections = manuscriptSections(project);
  const subMeta = DEVELOPMENT_LENS_CATALOG.find((l) => l.id === session.lensFamily)?.subActions.find(
    (s) => s.id === session.subAction
  );
  const requiresReplacement = Boolean(subMeta?.prefersReplacementHunk || session.lensFamily === 'voice-tighten');

  // If the AI produced rewritten prose for a selected passage without emitting an explicit hunk,
  // synthesize a strictly validated replacement hunk when the passage anchor matches UTF-16 bounds.
  const opsToValidate = [...rawOps];
  if (opsToValidate.length === 0 && proposedProse.trim()) {
    const primarySection = sections.find((s) => s.id === session.sectionIds[0]);
    if (
      requiresReplacement &&
      session.scopeKind === 'passage' &&
      primarySection &&
      session.passageStartOffset !== undefined &&
      session.passageEndOffset !== undefined &&
      session.passageExcerpt
    ) {
      opsToValidate.push({
        id: `dev_hunk_${Date.now()}`,
        kind: 'replace',
        sectionId: primarySection.id,
        sectionTitle: primarySection.title || primarySection.kind,
        beforeText: session.passageExcerpt,
        afterText: proposedProse.trim(),
        rationale: `${session.lensFamily} (${session.subAction}) direct passage replacement.`,
      });
    } else if (
      !requiresReplacement &&
      session.subAction === 'continue-from-end' &&
      primarySection
    ) {
      opsToValidate.push({
        id: `dev_hunk_${Date.now()}`,
        kind: 'insert',
        sectionId: primarySection.id,
        sectionTitle: primarySection.title || primarySection.kind,
        beforeText: '',
        afterText: proposedProse.trim(),
        rationale: 'Continuation appended strictly to scene end.',
      });
    }
  }

  return opsToValidate.map((op, index) => {
    const id = op.id || `dev_op_${index + 1}`;
    if (op.kind === 'model') {
      return {
        id,
        kind: 'model',
        sectionId: op.sectionId,
        sectionTitle: op.sectionTitle,
        beforeText: op.beforeText,
        afterText: op.afterText,
        rationale: op.rationale,
        targetEntityName: op.targetEntityName,
        compatible: Boolean(op.afterText.trim()),
        ...(!op.afterText.trim() ? { incompatibilityReason: 'Missing model update text.' } : {}),
      };
    }

    const sec =
      sections.find((s) => s.id === op.sectionId) ??
      sections.find((s) => s.id === session.sectionIds[0]);

    if (!sec) {
      return {
        id,
        kind: op.kind,
        sectionId: op.sectionId,
        sectionTitle: op.sectionTitle,
        beforeText: op.beforeText,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        incompatibilityReason: 'Target manuscript section no longer exists in current revision.',
      };
    }

    // D-15 safeguard: reject forced append/insert when lens strictly requires replacing selected span
    if (
      requiresReplacement &&
      op.kind === 'insert' &&
      session.scopeKind === 'passage' &&
      session.passageExcerpt
    ) {
      return {
        id,
        kind: 'replace',
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        startOffset: session.passageStartOffset,
        endOffset: session.passageEndOffset,
        beforeText: session.passageExcerpt,
        afterText: op.afterText,
        rationale: op.rationale,
        validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
        compatible: Boolean(
          session.passageStartOffset !== undefined &&
            session.passageEndOffset !== undefined &&
            sec.text.slice(session.passageStartOffset, session.passageEndOffset) === session.passageExcerpt
        ),
        incompatibilityReason:
          session.passageStartOffset !== undefined &&
          session.passageEndOffset !== undefined &&
          sec.text.slice(session.passageStartOffset, session.passageEndOffset) === session.passageExcerpt
            ? undefined
            : 'Selected passage span shifted in section; inspect draft manually.',
      };
    }

    if (op.kind === 'insert') {
      const offset = sec.text.length;
      return {
        id,
        kind: 'insert',
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        startOffset: offset,
        endOffset: offset,
        beforeText: '',
        afterText: op.afterText,
        rationale: op.rationale,
        validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
        compatible: Boolean(op.afterText.trim()),
        ...(!op.afterText.trim() ? { incompatibilityReason: 'Empty insertion text.' } : {}),
      };
    }

    // replace or delete: must locate exact UTF-16 occurrence cleanly
    const searchTarget = op.beforeText || (session.scopeKind === 'passage' ? session.passageExcerpt ?? '' : '');
    if (!searchTarget) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: '',
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        incompatibilityReason: 'Replacement/delete hunk omitted original excerpt; preserved as readable draft note rather than unsafe append.',
      };
    }

    // Prefer exact selected offsets when valid
    if (
      session.passageStartOffset !== undefined &&
      session.passageEndOffset !== undefined &&
      sec.id === session.sectionIds[0] &&
      sec.text.slice(session.passageStartOffset, session.passageEndOffset) === searchTarget &&
      isValidUtf16Boundary(sec.text, session.passageStartOffset) &&
      isValidUtf16Boundary(sec.text, session.passageEndOffset)
    ) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        startOffset: session.passageStartOffset,
        endOffset: session.passageEndOffset,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
        compatible: true,
      };
    }

    const firstIdx = sec.text.indexOf(searchTarget);
    const secondIdx = firstIdx >= 0 ? sec.text.indexOf(searchTarget, firstIdx + 1) : -1;
    if (firstIdx === -1) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        incompatibilityReason: 'Original excerpt could not be matched verbatim in current scene; review manually before applying.',
      };
    }
    if (secondIdx !== -1) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        incompatibilityReason: 'Matched multiple identical spans in this scene; disambiguate selection before applying.',
      };
    }
    const endIdx = firstIdx + searchTarget.length;
    if (!isValidUtf16Boundary(sec.text, firstIdx) || !isValidUtf16Boundary(sec.text, endIdx)) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        incompatibilityReason: 'Span falls inside a UTF-16 surrogate pair boundary.',
      };
    }

    return {
      id,
      kind: op.kind,
      sectionId: sec.id,
      sectionTitle: sec.title || sec.kind,
      startOffset: firstIdx,
      endOffset: endIdx,
      beforeText: searchTarget,
      afterText: op.afterText,
      rationale: op.rationale,
      validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
      compatible: true,
    };
  });
}

/**
 * Generates an explicit transparent LOCAL craft guidance note/checklist when AI is unavailable or user selects Local Guidance.
 * Explicitly labeled `executionKind: 'local-guidance'` and NEVER writes prompts/placeholders into `proposedProse` (`D-15`).
 */
export function buildLocalCraftGuidanceVersion(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  projection?: ReaderScopedProjection
): StoryDevelopmentVersion {
  const sections = projection ? projection.permittedSections : manuscriptSections(project);
  const targetSections = sections.filter((s) => session.sectionIds.includes(s.id));
  const primarySection = targetSections[0];
  const sourceText = session.passageExcerpt || primarySection?.text || '';
  const words = sourceText.trim() ? sourceText.trim().split(/\s+/).length : 0;
  const hardLocks = (project.narrative?.creativeLocks ?? []).filter((l) => l.active && l.hardness === 'hard-structural');

  const craftNotes = [
    `[Local Craft Guidance · Not AI Rewriting] Lens: ${session.lensFamily} (${session.subAction}).`,
    `Target span stats: ${words} word(s), ${sourceText.length} characters across ${targetSections.length || sections.length} section(s).`,
    `Active Preservation Policy: ${session.preservationPolicy.preservePlotBeats ? 'Plot beats kept' : 'Plot open'}, ${session.preservationPolicy.preservePov ? 'POV kept' : 'POV flexible'}, ${session.preservationPolicy.preserveVoice ? 'Voice kept' : 'Voice flexible'}, target length: ${session.preservationPolicy.targetLengthRange}.`,
    hardLocks.length > 0
      ? `Protected by ${hardLocks.length} E3 Hard Structural Lock(s): ${hardLocks.slice(0, 4).map((l) => l.targetLabel).join(', ')}.`
      : 'No Tier 1 Hard Structural Locks currently active.',
  ].join('\n');

  const hypotheses: string[] = [];
  if (session.lensFamily === 'voice-tighten') {
    hypotheses.push('Check passive/filter verbs (saw, felt, seemed) and repeated transitional adverbs.');
    hypotheses.push('Verify intentional motifs in Writing Insights before trimming recurring phrases.');
  } else if (session.lensFamily === 'character-depth') {
    hypotheses.push('Test what the viewpoint character avoids saying out loud in this beat.');
  } else if (session.lensFamily === 'pacing-structure') {
    hypotheses.push('Compare scene entry delay vs exit turn; confirm temporal continuity before reordering.');
  } else if (session.lensFamily === 'scene-dialogue') {
    hypotheses.push('Check whether dialogue lines carry conflicting goals rather than pure exposition.');
  } else {
    hypotheses.push('Expand sensory anchoring (sound, temperature, physical obstacle) tied to established facts.');
  }

  return {
    versionId: `devver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    versionNumber: (session.versions[session.versions.length - 1]?.versionNumber ?? 0) + 1,
    lensFamily: session.lensFamily,
    subAction: session.subAction,
    executionKind: 'local-guidance',
    providerLabel: 'Local Craft Heuristics (No AI)',
    beforeSnapshotExcerpt: sourceText.slice(0, 1800),
    craftAdvice: craftNotes,
    hypotheses,
    sceneOutline: '',
    proposedProse: '', // Strictly empty in local heuristic mode — author edits or triggers AI explicitly
    assumptions: ['Local craft inspection only; prose was not rewritten automatically.'],
    operations: [],
    coverageNote: `Inspected ${targetSections.length || sections.length} section(s) locally without network calls.`,
    sourceRefs: targetSections.map((s) => ({
      sourceId: s.id,
      label: s.title || s.kind,
      excerpt: s.text.slice(0, 240),
    })),
    editedByAuthor: false,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Executes remote Story Development AI action cleanly.
 * Strict D-14 adherence: throws on failure rather than silently returning fake local output.
 */
export async function executeRemoteStoryDevelopment(params: {
  project: CreativeProject;
  session: StoryDevelopmentSession;
  projection?: ReaderScopedProjection;
  wholeStorySegmentTitle?: string;
  language?: 'en' | 'tr';
  signal?: AbortSignal;
}): Promise<StoryDevelopmentVersion> {
  const { project, session, projection } = params;
  const sections = projection ? projection.permittedSections : manuscriptSections(project);
  const entities = projection ? projection.permittedEntities : project.snapshot.entities.filter((e) => e.category !== 'scene');
  const storyBible = projection
    ? projection.permittedStoryBible
    : Object.fromEntries(
        Object.entries(project.snapshot.storyBible)
          .filter(([, f]) => f.value.trim())
          .map(([k, f]) => [k, f.value.trim().slice(0, 600)])
      );

  const selectedSections = (
    session.sectionIds.length > 0
      ? sections.filter((s) => session.sectionIds.includes(s.id))
      : sections.slice(0, 4)
  ).slice(0, 10);

  const hardLocks = (project.narrative?.creativeLocks ?? [])
    .filter((l: CreativeLock) => l.active && l.hardness === 'hard-structural')
    .slice(0, 30)
    .map((l) => ({
      targetLabel: l.targetLabel,
      lockType: l.targetKind,
      scopeLabel: l.ruleText.slice(0, 200),
    }));

  const requestPayload: StoryDevelopRequest = {
    projectId: project.id,
    baseRevision: Math.max(1, project.revision ?? 1),
    lensFamily: session.lensFamily,
    subAction: session.subAction,
    scopeKind: session.scopeKind,
    sections: selectedSections.map((s) => ({
      id: s.id,
      title: s.title || s.kind,
      kind: s.kind,
      text: s.text.slice(0, 10_000),
    })),
    ...(session.scopeKind === 'passage' && session.passageExcerpt && session.sectionIds[0]
      ? {
          selectedPassage: {
            sectionId: session.sectionIds[0],
            sectionTitle: selectedSections[0]?.title || 'Selected Passage',
            startOffset: session.passageStartOffset ?? 0,
            endOffset: session.passageEndOffset ?? session.passageExcerpt.length,
            text: session.passageExcerpt.slice(0, 8_000),
          },
        }
      : {}),
    preservationPolicy: session.preservationPolicy,
    hardLocks,
    customInstruction: session.customInstruction.slice(0, 1200),
    confirmedEntities: entities
      .filter((e) => !e.excluded)
      .slice(0, 30)
      .map((e) => ({
        id: e.id ?? e.name,
        name: e.name,
        summary: (e.description || '').slice(0, 360),
      })),
    confirmedStoryBible: storyBible,
    ...(params.wholeStorySegmentTitle ? { wholeStorySegmentTitle: params.wholeStorySegmentTitle } : {}),
    language: params.language ?? 'en',
  };

  // Remote call intentionally NOT caught & replaced with mock/local fallback (D-14).
  const response = await requestStoryDevelopment(requestPayload, params.signal);
  const validatedOps = resolveValidatedDevelopmentHunks(
    project,
    session,
    response.operations,
    response.proposedProse
  );

  const primaryText = session.passageExcerpt || selectedSections[0]?.text || '';
  return {
    versionId: `devver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    versionNumber: (session.versions[session.versions.length - 1]?.versionNumber ?? 0) + 1,
    lensFamily: session.lensFamily,
    subAction: session.subAction,
    executionKind: 'ai',
    providerLabel: response.usage ? `${response.usage.model}` : 'Configured AI Provider',
    beforeSnapshotExcerpt: primaryText.slice(0, 1800),
    craftAdvice: response.craftAdvice,
    hypotheses: response.hypotheses,
    sceneOutline: response.sceneOutline,
    proposedProse: response.proposedProse,
    assumptions: response.assumptions,
    operations: validatedOps,
    coverageNote: response.coverageNote,
    sourceRefs: selectedSections.map((s) => ({
      sourceId: s.id,
      label: s.title || s.kind,
      excerpt: s.text.slice(0, 240),
    })),
    editedByAuthor: false,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Converts compatible hunks from a StoryDevelopmentVersion into an E3 UnifiedProposal
 * with full conflict diagnostics, lock checks, and partial hunk selection.
 */
export function buildUnifiedProposalFromDevelopmentVersion(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  version: StoryDevelopmentVersion
): UnifiedProposal | null {
  const compatibleOps = version.operations.filter((op) => op.compatible);
  const manuscriptHunks: UnifiedManuscriptHunk[] = [];
  const modelOperations: UnifiedModelOperation[] = [];

  for (const op of compatibleOps) {
    if (op.kind === 'model') {
      modelOperations.push({
        id: op.id,
        targetType: 'entity',
        action: 'update',
        targetId: op.targetEntityName || op.id,
        targetLabel: op.targetEntityName || 'Model note',
        beforeValue: op.beforeText,
        afterValue: op.afterText,
        rationale: op.rationale,
        dependencyIds: [],
      });
      continue;
    }
    if (
      !op.sectionId ||
      op.startOffset === undefined ||
      op.endOffset === undefined
    ) {
      continue;
    }
    manuscriptHunks.push({
      id: op.id,
      sectionId: op.sectionId,
      sectionTitle: op.sectionTitle || op.sectionId,
      operation: op.kind,
      startOffset: op.startOffset,
      endOffset: op.endOffset,
      expectedText: op.beforeText,
      replacementText: op.afterText,
      rationale: op.rationale || `${version.lensFamily} (${version.subAction})`,
      dependencyIds: [],
    });
  }

  if (manuscriptHunks.length === 0 && modelOperations.length === 0) {
    return null;
  }

  return createUnifiedProposalEnvelope({
    project,
    originOperation: 'story-development',
    title: `${session.title} (v${version.versionNumber})`,
    rationale: version.craftAdvice.slice(0, 800) || `Story Development (${version.lensFamily})`,
    manuscriptHunks,
    modelOperations,
    provenance: {
      sessionId: session.id,
      sourceAnchorIds: session.sectionIds,
    },
  });
}

export function createStudioSessionFromDevelopment(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  activeVersion?: StoryDevelopmentVersion
): CreativeSession {
  const created = createCreativeSession(project, {
    mode: 'focused',
    title: `Explore from Develop: ${session.title}`,
    scope: {
      kind: session.scopeKind === 'passage' ? 'passage' : session.sectionIds.length > 0 ? 'section' : 'project',
      sectionIds: session.sectionIds,
      entityIds: session.entityId ? [session.entityId] : [],
      relationshipIds: [],
      eventIds: [],
      seedPrompt: activeVersion?.craftAdvice || session.customInstruction || session.title,
      focusSummary: `Handoff from Story Development (${session.lensFamily})`,
    },
    goal: `Explore alternative story directions after working in ${session.lensFamily}`,
    customInstruction: session.customInstruction,
  });
  return created;
}
