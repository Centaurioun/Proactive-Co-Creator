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
 * - Honors distinct workflow premise/action semantics and target scene/entity selection across:
 *   `what-if`, `butterfly-effect`, `scene-simulator`, `alternative-endings`, `reverse-plotting`, and `creative-crossroads`.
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

/**
 * Resolves the target section for a Story Lab workflow:
 * - If `targetSectionId` is explicitly specified on the sandbox, use that section.
 * - For `alternative-endings`, default to the final manuscript section.
 * - For `reverse-plotting` or `butterfly-effect`, default to the opening section (where setup/triggers are planted).
 * - For `scene-simulator`, `what-if`, `creative-crossroads`, default to `targetSectionId` or the first section.
 */
export function resolveSandboxTargetSection(
  project: CreativeProject,
  workflowKind: StoryLabWorkflowKind,
  targetSectionId?: string
) {
  const sections = manuscriptSections(project);
  if (sections.length === 0) return undefined;
  if (targetSectionId) {
    const matched = sections.find((s) => s.id === targetSectionId);
    if (matched) return matched;
  }
  if (workflowKind === 'alternative-endings') {
    return sections[sections.length - 1];
  }
  return sections[0];
}

/**
 * Synthesizes workflow-specific manuscript hunks, model operations, branch decisions, and speculative consequences
 * from either local author input or remote AI simulation response.
 */
export function buildWorkflowOperationsForSandbox(params: {
  project: CreativeProject;
  workflowKind: StoryLabWorkflowKind;
  premise: string;
  hypothesisSummary: string;
  proposedProse?: string;
  branchDecisions?: string[];
  speculativeConsequences?: string[];
  targetSectionId?: string;
  targetEntityIds?: string[];
}): {
  manuscriptHunks: UnifiedManuscriptHunk[];
  modelOperations: UnifiedModelOperation[];
  branchDecisions: string[];
  speculativeConsequences: ProposalSpeculativeImpact[];
} {
  const {
    project,
    workflowKind,
    premise,
    hypothesisSummary,
    proposedProse,
    targetSectionId,
    targetEntityIds = [],
  } = params;

  const sections = manuscriptSections(project);
  const targetSec = resolveSandboxTargetSection(project, workflowKind, targetSectionId);
  const firstSec = sections[0];
  const lastSec = sections[sections.length - 1] ?? firstSec;

  const proseOrSummary = (proposedProse?.trim() || hypothesisSummary.trim() || premise.trim());
  const manuscriptHunks: UnifiedManuscriptHunk[] = [];
  const modelOperations: UnifiedModelOperation[] = [];

  const matchedEntities = (project.snapshot.entities ?? []).filter(
    (e) => !e.excluded && targetEntityIds.includes(e.id ?? e.name)
  );
  const entityNames = matchedEntities.map((e) => e.name);

  if (workflowKind === 'alternative-endings') {
    const endingSec = targetSec ?? lastSec;
    if (endingSec && proseOrSummary) {
      manuscriptHunks.push({
        id: makeId('hunk_end'),
        sectionId: endingSec.id,
        sectionTitle: endingSec.title || 'Finale Scene',
        operation: 'insert',
        startOffset: endingSec.text.length,
        endOffset: endingSec.text.length,
        expectedText: '',
        replacementText: `\n\n${proseOrSummary}`,
        rationale: `Alternative Endings Lab on "${endingSec.title || endingSec.id}": ${premise}`,
        dependencyIds: [],
      });
    }
  } else if (workflowKind === 'reverse-plotting') {
    const setupSec = targetSec ?? firstSec;
    if (setupSec && proseOrSummary) {
      manuscriptHunks.push({
        id: makeId('hunk_rev_setup'),
        sectionId: setupSec.id,
        sectionTitle: setupSec.title || 'Opening Setup Scene',
        operation: 'insert',
        startOffset: setupSec.text.length,
        endOffset: setupSec.text.length,
        expectedText: '',
        replacementText: `\n\n${proseOrSummary}`,
        rationale: `Reverse-Engineered Setup Clue in "${setupSec.title || setupSec.id}" for twist: ${premise}`,
        dependencyIds: [],
      });
    }
    const existingContinuity = project.snapshot.storyBible.continuityRules?.value ?? '';
    const clueChainNote = `[Reverse Plotting Clue Trail] Target Twist: ${premise} -> Planted in "${setupSec?.title || 'Setup'}"`;
    modelOperations.push({
      id: makeId('mop_rev_sb'),
      targetType: 'story_bible',
      action: 'update',
      targetId: 'continuityRules',
      targetLabel: 'Story Bible: continuityRules',
      field: 'continuityRules',
      beforeValue: existingContinuity,
      afterValue: existingContinuity ? `${existingContinuity}\n${clueChainNote}` : clueChainNote,
      rationale: `Record reverse-engineered clue trail for twist "${premise.slice(0, 120)}".`,
      dependencyIds: [],
    });
  } else if (workflowKind === 'scene-simulator') {
    const simSec = targetSec ?? firstSec;
    const castLabel = entityNames.length > 0 ? ` (${entityNames.join(' & ')})` : '';
    if (simSec && proseOrSummary) {
      manuscriptHunks.push({
        id: makeId('hunk_sim'),
        sectionId: simSec.id,
        sectionTitle: simSec.title || 'Simulated Scene',
        operation: 'insert',
        startOffset: simSec.text.length,
        endOffset: simSec.text.length,
        expectedText: '',
        replacementText: `\n\n${proseOrSummary}`,
        rationale: `Scene Simulator Beat${castLabel} in "${simSec.title || simSec.id}": ${premise}`,
        dependencyIds: [],
      });
    }
  } else if (workflowKind === 'butterfly-effect') {
    const triggerSec = targetSec ?? firstSec;
    if (triggerSec && proseOrSummary) {
      manuscriptHunks.push({
        id: makeId('hunk_bfly'),
        sectionId: triggerSec.id,
        sectionTitle: triggerSec.title || 'Trigger Scene',
        operation: 'insert',
        startOffset: triggerSec.text.length,
        endOffset: triggerSec.text.length,
        expectedText: '',
        replacementText: `\n\n${proseOrSummary}`,
        rationale: `Butterfly Effect Trigger in "${triggerSec.title || triggerSec.id}": ${premise}`,
        dependencyIds: [],
      });
    }
  } else if (workflowKind === 'creative-crossroads') {
    const forkSec = targetSec ?? firstSec;
    if (forkSec && proseOrSummary) {
      manuscriptHunks.push({
        id: makeId('hunk_xroad'),
        sectionId: forkSec.id,
        sectionTitle: forkSec.title || 'Crossroads Scene',
        operation: 'insert',
        startOffset: forkSec.text.length,
        endOffset: forkSec.text.length,
        expectedText: '',
        replacementText: `\n\n${proseOrSummary}`,
        rationale: `Creative Crossroads Fork in "${forkSec.title || forkSec.id}": ${premise}`,
        dependencyIds: [],
      });
    }
  } else {
    // what-if
    const whatIfSec = targetSec ?? firstSec;
    if (whatIfSec && proseOrSummary) {
      manuscriptHunks.push({
        id: makeId('hunk_whatif'),
        sectionId: whatIfSec.id,
        sectionTitle: whatIfSec.title || 'Target Scene',
        operation: 'insert',
        startOffset: whatIfSec.text.length,
        endOffset: whatIfSec.text.length,
        expectedText: '',
        replacementText: `\n\n${proseOrSummary}`,
        rationale: `What-If Scenario on "${whatIfSec.title || whatIfSec.id}": ${premise}`,
        dependencyIds: [],
      });
    }
  }

  const defaultBranchDecisions =
    params.branchDecisions && params.branchDecisions.length > 0
      ? params.branchDecisions
      : workflowKind === 'creative-crossroads'
        ? [
            `Fork A (${targetSec?.title || 'Current Turn'}): Commit immediately to the high-tension reveal.`,
            `Fork B (${targetSec?.title || 'Current Turn'}): Delay the reveal and force a character compromise.`,
          ]
        : workflowKind === 'reverse-plotting'
          ? [
              `Backward Clue 1: Plant prerequisite detail in "${(targetSec ?? firstSec)?.title || 'Opening'}".`,
              `Backward Clue 2: Add midpoint misdirection before "${lastSec?.title || 'Finale'}".`,
            ]
          : [];

  const rawConsequences =
    params.speculativeConsequences && params.speculativeConsequences.length > 0
      ? params.speculativeConsequences
      : workflowKind === 'butterfly-effect'
        ? sections
            .filter((s) => s.id !== (targetSec ?? firstSec)?.id)
            .slice(0, 3)
            .map(
              (s) =>
                `Downstream Ripple in "${s.title || s.id}": Character knowledge and dialogue beats shift in response to "${premise.slice(0, 90)}".`
            )
        : [];

  const speculativeConsequences: ProposalSpeculativeImpact[] = rawConsequences.map(
    (summary, idx) => ({
      id: makeId(`spec_lab_${idx + 1}`),
      targetLabel:
        entityNames.length > 0
          ? entityNames.join(', ')
          : targetSec?.title || STORY_LAB_WORKFLOW_META[workflowKind].label,
      targetKind:
        workflowKind === 'alternative-endings'
          ? 'arc'
          : workflowKind === 'scene-simulator'
            ? 'character-arc'
            : 'continuity',
      summary: summary.slice(0, 600),
      epistemicKind: 'speculative-ripple',
    })
  );

  return {
    manuscriptHunks,
    modelOperations,
    branchDecisions: defaultBranchDecisions,
    speculativeConsequences,
  };
}

export function createStoryLabSandbox(
  project: CreativeProject,
  input: {
    title: string;
    workflowKind: StoryLabWorkflowKind;
    premise: string;
    targetSectionId?: string;
    targetEntityIds?: string[];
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
  const resolvedTargetSection = resolveSandboxTargetSection(
    project,
    input.workflowKind,
    input.targetSectionId
  );
  const cleanPremise = input.premise.trim() || 'Exploratory What-If scenario';
  const cleanSummary =
    input.hypothesisSummary?.trim() ||
    `Non-canonical ${STORY_LAB_WORKFLOW_META[input.workflowKind].label} anchored to revision r${project.revision}${resolvedTargetSection ? ` on "${resolvedTargetSection.title || resolvedTargetSection.id}"` : ''}.`;

  const derivedOps = buildWorkflowOperationsForSandbox({
    project,
    workflowKind: input.workflowKind,
    premise: cleanPremise,
    hypothesisSummary: cleanSummary,
    branchDecisions: input.branchDecisions,
    targetSectionId: resolvedTargetSection?.id,
    targetEntityIds: input.targetEntityIds,
  });

  const version: StoryLabScenarioVersion = {
    versionId,
    versionNumber: 1,
    label: 'v1 — Initial Hypothesis',
    premise: cleanPremise,
    hypothesisSummary: cleanSummary,
    branchDecisions: input.branchDecisions ?? derivedOps.branchDecisions,
    manuscriptHunks: input.manuscriptHunks ?? derivedOps.manuscriptHunks,
    modelOperations: input.modelOperations ?? derivedOps.modelOperations,
    speculativeConsequences: input.speculativeConsequences ?? derivedOps.speculativeConsequences,
    createdAt: now,
  };

  return storyLabSandboxSchema.parse({
    id: makeId('lab'),
    projectId: project.id,
    title: input.title.trim().slice(0, 240) || `${STORY_LAB_WORKFLOW_META[input.workflowKind].label}`,
    workflowKind: input.workflowKind,
    targetSectionId: resolvedTargetSection?.id,
    targetEntityIds: input.targetEntityIds ?? [],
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
    targetSectionId: parentSandbox.targetSectionId,
    targetEntityIds: [...(parentSandbox.targetEntityIds ?? [])],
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
  const targetSection = resolveSandboxTargetSection(
    project,
    sandbox.workflowKind,
    sandbox.targetSectionId
  );

  const hunks: UnifiedManuscriptHunk[] =
    active.manuscriptHunks.length > 0
      ? active.manuscriptHunks
      : targetSection && active.hypothesisSummary.trim()
        ? [
            {
              id: `hunk_lab_${sandbox.id}_${active.versionNumber}`,
              sectionId: targetSection.id,
              sectionTitle: targetSection.title || 'Target Scene',
              operation: 'insert',
              startOffset: targetSection.text.length,
              endOffset: targetSection.text.length,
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
