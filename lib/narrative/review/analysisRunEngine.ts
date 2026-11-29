import type { CreativeProject } from '../../../shared/types.ts';
import type {
  AnalysisRunCheckpoint,
  AnalysisSegmentCheckpoint,
  NarrativeIssue,
} from '../../../shared/narrativeTypes.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import {
  buildScopedDiagnosticPlan,
  buildScopedSyncPlan,
  findLastScanBaselineRevision,
  type DiagnosticContextPlan,
  type SyncContextPlan,
} from './scopedContextBuilder.ts';

/**
 * WP04 C6 — Checkpointed Complete-Scope Analysis Engine.
 *
 * Manages durable multi-segment Diagnostics & Sync runs atop `scopedContextBuilder`:
 * - Explicit plan with real segment/token/call budget disclosure
 * - Manual Next/Continue segment execution default + opt-in capped batch
 * - Deduplication via deterministic attemptKey
 * - Stale revision freeze (preserving historical findings)
 * - Partial failure NEVER marks run `completed`
 * - Deterministic cross-segment reconciliation & coverage summary
 */

export function estimateSegmentBudget(payload: unknown): { inputChars: number; estimatedTokens: number } {
  const chars = JSON.stringify(payload).length;
  return {
    inputChars: chars,
    estimatedTokens: Math.max(1, Math.ceil(chars / 4)),
  };
}

export function createDiagnosticRunCheckpoint(params: {
  project: CreativeProject;
  scope: 'full' | 'changed' | 'scene' | 'entity';
  scopeTargetId?: string;
  executionMode: 'manual-step' | 'bounded-batch';
  providerLabel: string;
  maxCallsBudget: number;
  maxTokensBudget: number;
}): { run: AnalysisRunCheckpoint; plan: DiagnosticContextPlan } {
  const { project, scope, scopeTargetId } = params;
  const sections = manuscriptSections(project);
  const plan = buildScopedDiagnosticPlan({ project, sections, scope, scopeTargetId });
  const runId = `arun_diag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  const segments: AnalysisSegmentCheckpoint[] = plan.segments.map((seg) => {
    const metrics = estimateSegmentBudget(seg.payload);
    return {
      segmentIndex: seg.index,
      sectionIds: seg.sectionIds,
      sectionTitles: seg.sectionTitles,
      attemptKey: `${runId}:seg${seg.index}:att0`,
      attemptCount: 0,
      status: 'pending',
      inputChars: metrics.inputChars,
      estimatedTokens: metrics.estimatedTokens,
      findingsCount: 0,
      findingIds: [],
    };
  });

  const uncoveredNotes: string[] = [];
  if (plan.coverage.omittedSectionTitles.length > 0) {
    uncoveredNotes.push(
      `Omitted by "${scope}" scope: ${plan.coverage.omittedSectionTitles.join(', ')}.`
    );
  }
  if (plan.coverage.truncatedSectionIds.length > 0) {
    uncoveredNotes.push(
      `${plan.coverage.truncatedSectionIds.length} long section(s) partitioned across overlapping bounded spans.`
    );
  }

  return {
    plan,
    run: {
      id: runId,
      projectId: project.id,
      mode: 'diagnostics',
      scope,
      scopeTargetId,
      baseRevision: Math.max(1, project.revision ?? 1),
      baselineRevision: findLastScanBaselineRevision(project, 'diagnostics'),
      executionMode: params.executionMode,
      status: 'planned',
      providerLabel: params.providerLabel,
      maxCallsBudget: Math.max(1, Math.min(20, params.maxCallsBudget)),
      maxTokensBudget: Math.max(500, Math.min(40_000, params.maxTokensBudget)),
      callsExecuted: 0,
      tokensEstimatedTotal: segments.reduce((acc, s) => acc + s.estimatedTokens, 0),
      segments,
      crossSegmentLinks: [],
      uncoveredNotes,
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function createSyncRunCheckpoint(params: {
  project: CreativeProject;
  direction: 'manuscript-to-model' | 'model-to-manuscript';
  executionMode: 'manual-step' | 'bounded-batch';
  providerLabel: string;
  maxCallsBudget: number;
  maxTokensBudget: number;
}): { run: AnalysisRunCheckpoint; plan: SyncContextPlan } {
  const { project, direction } = params;
  const sections = manuscriptSections(project);
  const plan = buildScopedSyncPlan({ project, sections, direction });
  const runId = `arun_sync_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  const segments: AnalysisSegmentCheckpoint[] = plan.segments.map((seg) => {
    const metrics = estimateSegmentBudget(seg.payload);
    return {
      segmentIndex: seg.index,
      sectionIds: seg.sectionIds,
      sectionTitles: seg.sectionTitles,
      attemptKey: `${runId}:seg${seg.index}:att0`,
      attemptCount: 0,
      status: 'pending',
      inputChars: metrics.inputChars,
      estimatedTokens: metrics.estimatedTokens,
      findingsCount: 0,
      findingIds: [],
    };
  });

  return {
    plan,
    run: {
      id: runId,
      projectId: project.id,
      mode: 'sync',
      scope: 'full',
      syncDirection: direction,
      baseRevision: Math.max(1, project.revision ?? 1),
      baselineRevision: findLastScanBaselineRevision(project, 'sync'),
      executionMode: params.executionMode,
      status: 'planned',
      providerLabel: params.providerLabel,
      maxCallsBudget: Math.max(1, Math.min(20, params.maxCallsBudget)),
      maxTokensBudget: Math.max(500, Math.min(40_000, params.maxTokensBudget)),
      callsExecuted: 0,
      tokensEstimatedTotal: segments.reduce((acc, s) => acc + s.estimatedTokens, 0),
      segments,
      crossSegmentLinks: [],
      uncoveredNotes: [],
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function deriveRunStatus(
  run: AnalysisRunCheckpoint,
  currentRevision: number
): AnalysisRunCheckpoint['status'] {
  if (run.baseRevision !== currentRevision) return 'stale';
  if (run.segments.length === 0) return 'completed';
  const hasFailed = run.segments.some((s) => s.status === 'failed' || s.status === 'cancelled');
  const hasPending = run.segments.some((s) => s.status === 'pending' || s.status === 'running');
  if (hasFailed) return 'partial-failure';
  if (hasPending) return run.callsExecuted > 0 ? 'paused' : 'planned';
  return 'completed';
}

export function findNextPendingSegmentIndex(run: AnalysisRunCheckpoint): number | null {
  const idx = run.segments.findIndex(
    (s) => s.status === 'pending' || s.status === 'failed' || s.status === 'cancelled'
  );
  return idx >= 0 ? idx : null;
}

export function updateSegmentCheckpoint(
  run: AnalysisRunCheckpoint,
  segmentIndex: number,
  currentRevision: number,
  patch: Partial<AnalysisSegmentCheckpoint>
): AnalysisRunCheckpoint {
  const segments = run.segments.map((seg) => {
    if (seg.segmentIndex !== segmentIndex) return seg;
    const nextAttempts = patch.attemptCount ?? seg.attemptCount;
    return {
      ...seg,
      ...patch,
      attemptKey: `${run.id}:seg${segmentIndex}:att${nextAttempts}`,
    };
  });
  const nextRun: AnalysisRunCheckpoint = {
    ...run,
    segments,
    callsExecuted:
      patch.status === 'completed' || patch.status === 'failed' || patch.status === 'cancelled'
        ? run.callsExecuted + 1
        : run.callsExecuted,
    updatedAt: new Date().toISOString(),
  };
  return {
    ...nextRun,
    status: deriveRunStatus(nextRun, currentRevision),
  };
}

function extractStructuredPropertyAndValue(statement: string, fallbackField?: string): {
  propertyKey: string;
  normalizedValue: string;
  epistemicKind: 'canon-fact' | 'character-belief';
  holderKey: string;
} {
  const trimmed = statement.trim();
  const beliefMatch = /^([a-z0-9 _-]+?)\s+(?:believes|thinks|assumes|suspects|claims)\b[:\s-]*(.+)$/i.exec(trimmed);
  const epistemicKind: 'canon-fact' | 'character-belief' = beliefMatch ? 'character-belief' : 'canon-fact';
  const holderKey = beliefMatch ? beliefMatch[1].trim().toLowerCase() : 'narrator-canon';
  const body = beliefMatch ? beliefMatch[2].trim() : trimmed;

  const kvMatch = /^([a-z0-9 _/-]{2,40})\s*(?::|=|\bis\b|\bwas\b|\bhas\b)\s*(.+)$/i.exec(body);
  if (kvMatch) {
    return {
      propertyKey: (fallbackField || kvMatch[1]).trim().toLowerCase(),
      normalizedValue: kvMatch[2].trim().toLowerCase(),
      epistemicKind,
      holderKey,
    };
  }
  return {
    propertyKey: (fallbackField || 'statement').trim().toLowerCase(),
    normalizedValue: body.toLowerCase(),
    epistemicKind,
    holderKey,
  };
}

/**
 * Deterministic cross-segment reconciliation (`C6`):
 * Links findings touching shared entities/sections across multiple segments,
 * compares structured (entity/target, attribute/property key, epistemic kind/holder, story-world time),
 * distinguishes intentional flashbacks from unintentional timeline contradictions,
 * separates unfinished/failed segments, and avoids claiming complete contradiction detection.
 */
export function reconcileRunFindingsLocally(
  project: CreativeProject,
  run: AnalysisRunCheckpoint
): {
  reconciliationSummary: string;
  crossSegmentLinks: string[];
  uncoveredNotes: string[];
} {
  const allIssues: NarrativeIssue[] = project.narrative?.issues ?? [];
  const segByFindingId = new Map<string, number>();
  for (const seg of run.segments) {
    for (const fid of seg.findingIds) segByFindingId.set(fid, seg.segmentIndex);
  }

  const completedSegs = run.segments.filter((s) => s.status === 'completed');
  const incompleteSegs = run.segments.filter((s) => s.status !== 'completed');

  const uncoveredNotes = [...run.uncoveredNotes.filter((n) => !n.startsWith('Unscanned segments'))];
  if (incompleteSegs.length > 0) {
    uncoveredNotes.push(
      `Unscanned segments (${incompleteSegs.length}): #${incompleteSegs.map((s) => s.segmentIndex + 1).join(', #')}. Coverage is incomplete until resumed.`
    );
  }

  // Group issues across different segments by shared affectedTargetIds
  const issuesByTarget = new Map<string, Array<{ issue: NarrativeIssue; segIdx: number }>>();
  for (const issue of allIssues) {
    const segIdx = segByFindingId.get(issue.id);
    if (segIdx === undefined) continue;
    for (const tid of issue.affectedTargetIds ?? []) {
      const list = issuesByTarget.get(tid) ?? [];
      list.push({ issue, segIdx });
      issuesByTarget.set(tid, list);
    }
  }

  const crossSegmentLinks: string[] = [];
  for (const [targetId, items] of issuesByTarget.entries()) {
    const distinctSegs = new Set(items.map((i) => i.segIdx));
    if (distinctSegs.size > 1) {
      crossSegmentLinks.push(
        `Target "${targetId}" recurs across segments #${Array.from(distinctSegs).map((s) => s + 1).join(', #')} (${items.map((i) => i.issue.title).slice(0, 3).join('; ')}).`
      );
    }
  }

  // Deterministic cross-segment claim/attribute value comparison across completed segments (`D-19`)
  const segmentBySectionId = new Map<string, number>();
  for (const seg of completedSegs) {
    for (const secId of seg.sectionIds) {
      segmentBySectionId.set(secId, seg.segmentIndex);
    }
  }

  const worldTimeBySectionId = new Map<string, string>();
  for (const rec of project.narrative?.chronologyRecords ?? []) {
    if (rec.sectionId && (rec.isoStart || rec.displayLabel)) {
      worldTimeBySectionId.set(rec.sectionId, rec.isoStart || rec.displayLabel);
    }
  }

  const structuredAssertionsByKey = new Map<
    string,
    Array<{
      targetId: string;
      propertyKey: string;
      epistemicKind: string;
      holderKey: string;
      worldTime: string;
      statement: string;
      normalizedValue: string;
      segIdx: number;
      sectionId: string;
    }>
  >();

  for (const claim of project.narrative?.claims ?? []) {
    const statement = (claim.authoredText ?? claim.rationale ?? '').trim();
    if (!statement) continue;
    const parsed = extractStructuredPropertyAndValue(statement, claim.kind);
    for (const anchor of claim.anchors ?? []) {
      const segIdx = anchor.sourceId ? segmentBySectionId.get(anchor.sourceId) : undefined;
      if (segIdx === undefined || !anchor.sourceId) continue;
      const worldTime = worldTimeBySectionId.get(anchor.sourceId) ?? 'unspecified-time';
      const compositeKey = `${claim.targetId}::${parsed.propertyKey}::${parsed.epistemicKind}::${parsed.holderKey}`;
      const list = structuredAssertionsByKey.get(compositeKey) ?? [];
      list.push({
        targetId: claim.targetId,
        propertyKey: parsed.propertyKey,
        epistemicKind: parsed.epistemicKind,
        holderKey: parsed.holderKey,
        worldTime,
        statement,
        normalizedValue: parsed.normalizedValue,
        segIdx,
        sectionId: anchor.sourceId,
      });
      structuredAssertionsByKey.set(compositeKey, list);
    }
  }

  for (const assertion of project.narrative?.epistemicAssertions ?? []) {
    const segIdx = assertion.introducedInSectionId
      ? segmentBySectionId.get(assertion.introducedInSectionId)
      : undefined;
    if (segIdx === undefined || !assertion.introducedInSectionId) continue;
    const targetId = assertion.targetEntityId || assertion.holderEntityId || assertion.id;
    const parsed = extractStructuredPropertyAndValue(assertion.summary);
    const epistemicKind =
      assertion.kind === 'character-belief' || assertion.kind === 'deliberate-lie'
        ? 'character-belief'
        : 'canon-fact';
    const holderKey = (assertion.holderEntityId || 'narrator-canon').toLowerCase();
    const worldTime = worldTimeBySectionId.get(assertion.introducedInSectionId) ?? 'unspecified-time';
    const compositeKey = `${targetId}::${parsed.propertyKey}::${epistemicKind}::${holderKey}`;
    const list = structuredAssertionsByKey.get(compositeKey) ?? [];
    list.push({
      targetId,
      propertyKey: parsed.propertyKey,
      epistemicKind,
      holderKey,
      worldTime,
      statement: assertion.summary,
      normalizedValue: parsed.normalizedValue,
      segIdx,
      sectionId: assertion.introducedInSectionId,
    });
    structuredAssertionsByKey.set(compositeKey, list);
  }

  for (const [, entries] of structuredAssertionsByKey.entries()) {
    const distinctSegs = new Set(entries.map((e) => e.segIdx));
    const distinctValues = new Set(entries.map((e) => e.normalizedValue));
    if (distinctSegs.size > 1 && distinctValues.size > 1) {
      const first = entries[0];
      const summary = entries
        .map((e) => `seg #${e.segIdx + 1} (${e.worldTime})="${e.statement}"`)
        .slice(0, 3)
        .join(' vs ');
      const kindLabel =
        first.epistemicKind === 'character-belief'
          ? `character-belief (${first.holderKey})`
          : 'canon-fact';
      crossSegmentLinks.push(
        `Cross-segment claim/attribute divergence on "${first.targetId}" (${kindLabel} [${first.propertyKey}]) across segments #${Array.from(distinctSegs).map((s) => s + 1).join(', #')}: ${summary}.`
      );
    }
  }

  // Deterministic cross-segment chronology inversion vs intentional flashback check across completed segments
  const chronoRecords = (project.narrative?.chronologyRecords ?? [])
    .filter((rec) => segmentBySectionId.has(rec.sectionId) && Boolean(rec.isoStart))
    .map((rec) => ({
      sectionId: rec.sectionId,
      segIdx: segmentBySectionId.get(rec.sectionId)!,
      isoStart: rec.isoStart!,
      timeLabel: rec.displayLabel || rec.isoStart!,
      isIntentionalFlashback:
        /flashback|memory|recollection|earlier|prologue|retrospect/i.test(
          `${rec.displayLabel ?? ''} ${rec.relativeOffsetNote ?? ''}`
        ),
    }));

  for (let i = 1; i < chronoRecords.length; i += 1) {
    const prev = chronoRecords[i - 1];
    const curr = chronoRecords[i];
    if (curr.segIdx > prev.segIdx && curr.isoStart < prev.isoStart) {
      if (curr.isIntentionalFlashback) {
        crossSegmentLinks.push(
          `Cross-segment intentional flashback / non-linear transition between segment #${prev.segIdx + 1} (${prev.timeLabel}) and segment #${curr.segIdx + 1} (${curr.timeLabel}).`
        );
      } else {
        crossSegmentLinks.push(
          `Cross-segment unflagged chronology inversion between segment #${prev.segIdx + 1} (${prev.timeLabel}) and segment #${curr.segIdx + 1} (${curr.timeLabel}) — verify whether flashback is intentional.`
        );
      }
    }
  }

  const reconciliationSummary = [
    `Run scanned ${completedSegs.length} of ${run.segments.length} bounded segment(s) at r${run.baseRevision}.`,
    crossSegmentLinks.length > 0
      ? `Detected ${crossSegmentLinks.length} cross-segment recurring target or attribute/chronology link(s).`
      : 'No duplicate target clusters or cross-segment attribute divergences found across completed segments.',
    incompleteSegs.length > 0
      ? `Partial coverage only (${incompleteSegs.length} segment(s) uncompleted).`
      : 'All planned segments completed; coverage reflects scanned regions, not an absolute proof against subtle prose ambiguities.',
  ].join(' ');

  return {
    reconciliationSummary,
    crossSegmentLinks,
    uncoveredNotes,
  };
}
