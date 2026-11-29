import type { CreativeProject } from '../../../shared/types.ts';
import type {
  CreativeLock,
  ProposalConflictDiagnostic,
  ProposalSpeculativeImpact,
  UnifiedManuscriptHunk,
  UnifiedModelOperation,
  UnifiedProposal,
} from '../../../shared/unifiedProposalTypes.ts';
import {
  sandboxLockRelaxationSchema,
  storyLabSandboxSchema,
  type SandboxLockRelaxation,
  type StoryLabSandbox,
  type StoryLabScenarioVersion,
  type StoryLabWorkflowKind,
} from '../../../shared/storyLabTypes.ts';
import {
  compileUnifiedProposalPreview,
  computeProjectBaseSnapshotDigest,
  createUnifiedProposalEnvelope,
  type CompiledProposalPreviewResult,
} from '../proposals/unifiedProposalEngine.ts';
import { evaluateLocksAgainstProposalOperations } from '../proposals/creativeLocks.ts';
import { buildVisualChangeMap, type VisualChangeMapProjection } from '../proposals/changeMapProjector.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { guardActionUnderReaderScope, type ReaderPerspectiveState } from '../readerScope.ts';

/**
 * PCC-EV-WP05 D4 — Story Lab Durable Non-Destructive Sandbox Engine.
 *
 * Key Guarantees:
 * - Distinct from (1) creative idea versions and (3) independent alternative projects.
 * - Stores compact deltas anchored to exact `(projectId, baseRevision, baseSnapshotDigest, baseManuscriptVersionId)`.
 * - Fails stale sandboxes honestly (NEVER silently rebases onto mutated canon).
 * - Implements `UIC-05` sandbox-only lock relaxation:
 *   * Relaxing a hard lock affects ONLY sandbox exploration preview (`sandbox.relaxedLocks`).
 *   * Canonical `project.narrative.creativeLocks` are NEVER modified.
 *   * `Apply to Current Project` ALWAYS evaluates ALL original hard locks with NO override flag —
 *     blocking canonical apply cleanly whenever a relaxed hard lock is violated.
 * - Strictly author-only when Reader Mode is active (`D-18`).
 */

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const STORY_LAB_WORKFLOW_META: Record<
  StoryLabWorkflowKind,
  {
    label: string;
    shortDescription: string;
    examplePremise: string;
  }
> = {
  'what-if': {
    label: 'What-If Scenario',
    shortDescription: 'Test a structural premise change without touching the original manuscript.',
    examplePremise: 'What if the pocket watch stopped because it was deliberately sabotaged at 03:17?',
  },
  'butterfly-effect': {
    label: 'Butterfly Effect',
    shortDescription: 'Trace how changing one early scene detail ripples through characters and later chapters.',
    examplePremise: 'What ripples across Chapter 7 if the protagonist never receives the warning in Chapter 1?',
  },
  'scene-simulator': {
    label: 'Scene Simulator',
    shortDescription: 'Run a bounded hypothetical scene beat between canon characters (analytical beat draft, not live roleplay).',
    examplePremise: 'Simulate an unexpected confrontation inside the archive when both characters hold partial secrets.',
  },
  'alternative-endings': {
    label: 'Alternative Endings Lab',
    shortDescription: 'Draft and compare distinct tonal or structural endings while preserving the current ending.',
    examplePremise: 'Test a bittersweet sacrifice ending versus an ambiguous open-mystery ending.',
  },
  'reverse-plotting': {
    label: 'Reverse Plotting / Twist Engineer',
    shortDescription: 'Start from a desired twist or finale and derive the earlier clue chain required to earn it.',
    examplePremise: 'Reverse-engineer the clue trail needed if the radio signal originated from inside the house.',
  },
  'creative-crossroads': {
    label: 'Creative Crossroads',
    shortDescription: 'Compare 2–3 competing dramatic forks at a pivotal turning point before committing.',
    examplePremise: 'Branch A: Reveal the secret early. Branch B: Conceal it and let an ally discover the watch.',
  },
};

export function getActiveSandboxVersion(sandbox: StoryLabSandbox): StoryLabScenarioVersion {
  return (
    sandbox.versions.find((v) => v.versionId === sandbox.activeVersionId) ??
    sandbox.versions[sandbox.versions.length - 1]
  );
}

export function createStoryLabSandbox(
  project: CreativeProject,
  input: {
    title: string;
    workflowKind: StoryLabWorkflowKind;
    premise: string;
    hypothesisSummary?: string;
    branchDecisions?: string[];
    manuscriptHunks?: UnifiedManuscriptHunk[];
    modelOperations?: UnifiedModelOperation[];
    speculativeConsequences?: ProposalSpeculativeImpact[];
    parentSandboxId?: string;
    relaxedLocks?: SandboxLockRelaxation[];
  }
): StoryLabSandbox {
  const now = new Date().toISOString();
  const versionId = makeId('labv');
  const version: StoryLabScenarioVersion = {
    versionId,
    versionNumber: 1,
    label: 'v1 — Initial Hypothesis',
    premise: input.premise.trim() || 'Exploratory What-If scenario',
    hypothesisSummary:
      input.hypothesisSummary?.trim() ||
      `Non-canonical ${STORY_LAB_WORKFLOW_META[input.workflowKind].label} anchored to revision r${project.revision}.`,
    branchDecisions: input.branchDecisions ?? [],
    manuscriptHunks: input.manuscriptHunks ?? [],
    modelOperations: input.modelOperations ?? [],
    speculativeConsequences: input.speculativeConsequences ?? [],
    createdAt: now,
  };

  return storyLabSandboxSchema.parse({
    id: makeId('lab'),
    projectId: project.id,
    title: input.title.trim().slice(0, 240) || `${STORY_LAB_WORKFLOW_META[input.workflowKind].label}`,
    workflowKind: input.workflowKind,
    status: 'active',
    baseRevision: project.revision ?? 1,
    baseSnapshotDigest: computeProjectBaseSnapshotDigest(project),
    baseManuscriptVersionId: project.snapshot.manuscriptVersionId || 'default-manuscript',
    activeVersionId: versionId,
    versions: [version],
    parentSandboxId: input.parentSandboxId,
    relaxedLocks: input.relaxedLocks ?? [],
    createdAt: now,
    updatedAt: now,
  });
}

export function addStoryLabScenarioVersion(
  sandbox: StoryLabSandbox,
  input: {
    label?: string;
    premise?: string;
    hypothesisSummary?: string;
    branchDecisions?: string[];
    manuscriptHunks?: UnifiedManuscriptHunk[];
    modelOperations?: UnifiedModelOperation[];
    speculativeConsequences?: ProposalSpeculativeImpact[];
  }
): StoryLabSandbox {
  const now = new Date().toISOString();
  const active = getActiveSandboxVersion(sandbox);
  const nextNumber = Math.max(...sandbox.versions.map((v) => v.versionNumber), 0) + 1;
  const versionId = makeId('labv');
  const nextVersion: StoryLabScenarioVersion = {
    versionId,
    versionNumber: nextNumber,
    label: input.label?.trim() || `v${nextNumber} — Iteration`,
    premise: input.premise?.trim() || active.premise,
    hypothesisSummary: input.hypothesisSummary?.trim() ?? active.hypothesisSummary,
    branchDecisions: input.branchDecisions ?? active.branchDecisions,
    manuscriptHunks: input.manuscriptHunks ?? active.manuscriptHunks,
    modelOperations: input.modelOperations ?? active.modelOperations,
    speculativeConsequences: input.speculativeConsequences ?? active.speculativeConsequences,
    createdAt: now,
  };

  return storyLabSandboxSchema.parse({
    ...sandbox,
    activeVersionId: versionId,
    versions: [...sandbox.versions, nextVersion],
    updatedAt: now,
  });
}

export function selectStoryLabVersion(
  sandbox: StoryLabSandbox,
  versionId: string
): StoryLabSandbox {
  if (!sandbox.versions.some((v) => v.versionId === versionId)) return sandbox;
  return storyLabSandboxSchema.parse({
    ...sandbox,
    activeVersionId: versionId,
    updatedAt: new Date().toISOString(),
  });
}

export function branchStoryLabSandbox(
  project: CreativeProject,
  parentSandbox: StoryLabSandbox,
  newTitle: string,
  premiseOverride?: string
): StoryLabSandbox {
  const active = getActiveSandboxVersion(parentSandbox);
  return createStoryLabSandbox(project, {
    title: newTitle.trim() || `${parentSandbox.title} (Branch)`,
    workflowKind: parentSandbox.workflowKind,
    premise: premiseOverride?.trim() || active.premise,
    hypothesisSummary: active.hypothesisSummary,
    branchDecisions: [...active.branchDecisions],
    manuscriptHunks: active.manuscriptHunks.map((h) => ({ ...h })),
    modelOperations: active.modelOperations.map((op) => ({ ...op })),
    speculativeConsequences: active.speculativeConsequences.map((s) => ({ ...s })),
    parentSandboxId: parentSandbox.id,
    relaxedLocks: parentSandbox.relaxedLocks.map((r) => ({ ...r })),
  });
}

export function setStoryLabSandboxStatus(
  sandbox: StoryLabSandbox,
  status: StoryLabSandbox['status']
): StoryLabSandbox {
  return storyLabSandboxSchema.parse({
    ...sandbox,
    status,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * `UIC-05` Sandbox-Only Lock Relaxation:
 * Temporarily suspends a canonical lock ONLY inside this sandbox exploration.
 * Original canonical project locks remain 100% untouched.
 */
export function relaxLockInSandbox(
  sandbox: StoryLabSandbox,
  lock: CreativeLock,
  reason: string
): StoryLabSandbox {
  if (sandbox.relaxedLocks.some((r) => r.lockId === lock.id)) return sandbox;
  const now = new Date().toISOString();
  const record = sandboxLockRelaxationSchema.parse({
    lockId: lock.id,
    lockLabel: lock.targetLabel,
    reason: reason.trim().slice(0, 400) || 'Exploratory What-If test inside Story Lab sandbox only.',
    relaxedAt: now,
  });
  return storyLabSandboxSchema.parse({
    ...sandbox,
    relaxedLocks: [...sandbox.relaxedLocks, record],
    updatedAt: now,
  });
}

export function restoreLockInSandbox(
  sandbox: StoryLabSandbox,
  lockId: string
): StoryLabSandbox {
  return storyLabSandboxSchema.parse({
    ...sandbox,
    relaxedLocks: sandbox.relaxedLocks.filter((r) => r.lockId !== lockId),
    updatedAt: new Date().toISOString(),
  });
}

export interface SandboxFreshnessCheck {
  isFresh: boolean;
  reason?: string;
  currentRevision: number;
  sandboxBaseRevision: number;
}

/**
 * Detects whether the project has diverged from the sandbox's anchored base revision/digest.
 * Never silently rebases!
 */
export function checkStoryLabSandboxFreshness(
  project: CreativeProject,
  sandbox: StoryLabSandbox
): SandboxFreshnessCheck {
  const currentRevision = project.revision ?? 1;
  const currentDigest = computeProjectBaseSnapshotDigest(project);
  if (sandbox.projectId !== project.id) {
    return {
      isFresh: false,
      reason: `Sandbox belongs to project "${sandbox.projectId}", not "${project.id}".`,
      currentRevision,
      sandboxBaseRevision: sandbox.baseRevision,
    };
  }
  if (sandbox.baseRevision !== currentRevision || sandbox.baseSnapshotDigest !== currentDigest) {
    return {
      isFresh: false,
      reason: `Original story moved from revision r${sandbox.baseRevision} to r${currentRevision}. Review stale deltas explicitly or start a fresh branch from r${currentRevision} (never silently rebased).`,
      currentRevision,
      sandboxBaseRevision: sandbox.baseRevision,
    };
  }
  return {
    isFresh: true,
    currentRevision,
    sandboxBaseRevision: sandbox.baseRevision,
  };
}

/**
 * Builds a standard E3 `UnifiedProposal` from the active version of a Story Lab sandbox.
 * Notice: NO override boolean exists — canonical E3 apply ALWAYS enforces original hard locks (`UIC-05`).
 */
export function buildUnifiedProposalFromSandbox(
  project: CreativeProject,
  sandbox: StoryLabSandbox
): UnifiedProposal {
  const active = getActiveSandboxVersion(sandbox);
  const sections = manuscriptSections(project);
  const fallbackSection = sections[0];

  const hunks: UnifiedManuscriptHunk[] =
    active.manuscriptHunks.length > 0
      ? active.manuscriptHunks
      : fallbackSection && active.hypothesisSummary.trim()
        ? [
            {
              id: `hunk_lab_${sandbox.id}_${active.versionNumber}`,
              sectionId: fallbackSection.id,
              sectionTitle: fallbackSection.title || 'Opening Scene',
              operation: 'insert',
              startOffset: fallbackSection.text.length,
              endOffset: fallbackSection.text.length,
              expectedText: '',
              replacementText: `\n\n${active.hypothesisSummary.trim()}`,
              rationale: `Story Lab (${STORY_LAB_WORKFLOW_META[sandbox.workflowKind].label}): ${active.premise}`,
              dependencyIds: [],
            },
          ]
        : [];

  return createUnifiedProposalEnvelope({
    project,
    originOperation: 'story-lab',
    title: `Story Lab: ${sandbox.title} (v${active.versionNumber})`,
    rationale: `${STORY_LAB_WORKFLOW_META[sandbox.workflowKind].label} — ${active.premise}`,
    manuscriptHunks: hunks,
    modelOperations: active.modelOperations,
    provenance: {
      sandboxId: sandbox.id,
      sandboxVersionId: active.versionId,
      sourceAnchorIds: [sandbox.id, active.versionId],
    },
    speculativeImpacts: active.speculativeConsequences,
  });
}

export interface StoryLabSandboxEvaluation {
  freshness: SandboxFreshnessCheck;
  readerGuard: { allowed: boolean; reason?: string };
  proposal: UnifiedProposal;
  /** Preview compiled strictly against ALL canonical project locks (controls Apply to Current). */
  canonicalCompile: CompiledProposalPreviewResult;
  /** Preview compiled with sandbox.relaxedLocks suspended ONLY for sandbox exploration visualization. */
  sandboxExplorationDiagnostics: ProposalConflictDiagnostic[];
  relaxedLockViolationsBlockingCanonicalApply: ProposalConflictDiagnostic[];
  canExploreInSandbox: boolean;
  canApplyToCurrentProject: boolean;
  canSaveAsAlternativeProject: boolean;
  visualChangeMap: VisualChangeMapProjection;
}

/**
 * Evaluates a Story Lab sandbox under both:
 * 1) Sandbox exploration rules (allowing `UIC-05` sandbox-relaxed locks with explicit banner), and
 * 2) Canonical Apply-to-Current rules (strictly enforcing ALL original project hard locks — zero bypass!).
 */
export function evaluateStoryLabSandbox(
  project: CreativeProject,
  sandbox: StoryLabSandbox,
  readerState?: ReaderPerspectiveState
): StoryLabSandboxEvaluation {
  const freshness = checkStoryLabSandboxFreshness(project, sandbox);
  const readerGuard = readerState
    ? guardActionUnderReaderScope('story-lab', readerState)
    : { allowed: true };

  const proposal = buildUnifiedProposalFromSandbox(project, sandbox);
  const canonicalCompile = compileUnifiedProposalPreview(project, proposal);

  const relaxedIds = new Set(sandbox.relaxedLocks.map((r) => r.lockId));
  const canonicalHardLockBlocks = canonicalCompile.diagnostics.filter(
    (d) => d.code === 'HARD_CREATIVE_LOCK_VIOLATION' && d.severity === 'hard-block'
  );
  const relaxedLockViolationsBlockingCanonicalApply = canonicalHardLockBlocks.filter(
    (d) => d.lockId && relaxedIds.has(d.lockId)
  );

  // Evaluate non-relaxed locks for sandbox exploration feedback
  const nonRelaxedLocks = (project.narrative?.creativeLocks ?? []).filter(
    (l) => !relaxedIds.has(l.id)
  );
  const selectedSet = new Set(proposal.selectedIds);
  const nonRelaxedLockDiags = evaluateLocksAgainstProposalOperations({
    locks: nonRelaxedLocks,
    selectedHunks: proposal.manuscriptHunks.filter((h) => selectedSet.has(h.id)),
    selectedModelOps: proposal.modelOperations.filter((m) => selectedSet.has(m.id)),
  });

  const nonLockDiags = canonicalCompile.diagnostics.filter(
    (d) => d.code !== 'HARD_CREATIVE_LOCK_VIOLATION' && d.code !== 'SOFT_CREATIVE_LOCK_ADVISORY'
  );
  const sandboxExplorationDiagnostics = [...nonLockDiags, ...nonRelaxedLockDiags];
  const sandboxHasHardBlocks = sandboxExplorationDiagnostics.some(
    (d) => d.severity === 'hard-block'
  );

  const visualChangeMap = buildVisualChangeMap(project, proposal, canonicalCompile);

  return {
    freshness,
    readerGuard,
    proposal,
    canonicalCompile,
    sandboxExplorationDiagnostics,
    relaxedLockViolationsBlockingCanonicalApply,
    canExploreInSandbox: readerGuard.allowed && freshness.isFresh && !sandboxHasHardBlocks,
    // Canonical Apply is STRICTLY blocked if ANY canonical hard lock (including relaxed ones) or stale/conflict diagnostic triggers
    canApplyToCurrentProject: readerGuard.allowed && freshness.isFresh && canonicalCompile.canApply,
    // Saving as an independent Alternative Project is allowed even when a sandbox-relaxed lock diverges from the original project,
    // provided structural non-lock checks & freshness pass and author mode is active!
    canSaveAsAlternativeProject:
      readerGuard.allowed &&
      freshness.isFresh &&
      !sandboxHasHardBlocks &&
      proposal.selectedIds.length > 0,
    visualChangeMap,
  };
}
