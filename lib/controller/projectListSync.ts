/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getDeletedProjectIds, type IndexedDbLoadStatus } from '../storageEngine.ts';
import { areStableValuesEqual } from '../storage/casPolicy.ts';
import { isSnapshotSemanticallyEqual } from '../historyEngine.ts';
import type { CreativeProject } from '../../shared/types.ts';
import type { AppliedProposalReceipt } from '../../shared/storyLabTypes.ts';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes.ts';

export const MAX_SAVED_PROPOSAL_DRAFTS = 20;
export const MAX_APPLIED_PROPOSAL_RECEIPTS = 60;
export const MAX_PINNED_STORY_ELEMENTS = 12;

export function resolveProposalModalProject(
  targetProjectId: string | null,
  activeProject: CreativeProject,
  savedProjects: readonly CreativeProject[]
): CreativeProject | null {
  if (!targetProjectId || targetProjectId === activeProject.id) return activeProject;
  return savedProjects.find((project) => project.id === targetProjectId) ?? null;
}

export interface LateProposalCommitPublicationParams {
  originProject: CreativeProject;
  committedProject: CreativeProject;
  currentActiveProject: CreativeProject;
  currentSavedProjects: CreativeProject[];
  saveEpochCurrent: boolean;
  selectionEpochCurrent: boolean;
  canMutateCurrent: boolean;
  originTargetProjectId?: string | null;
  currentTargetProjectId?: string | null;
  isDeleted?: boolean;
}

export interface LateProposalCommitResolution {
  shouldPublishActive: boolean;
  shouldPublishUiIntent: boolean;
  shouldPublishModalProposal: boolean;
  shouldUpdateSavedList: boolean;
  nextSavedProjects: CreativeProject[];
  staleReason?:
    | 'epoch-mismatch'
    | 'deleted'
    | 'project-switched'
    | 'active-advanced'
    | 'selection-epoch-changed'
    | 'read-only-perspective'
    | 'target-project-changed';
}

/**
 * Evaluates whether an async E3 proposal commit that just completed durable persistence
 * is still eligible to publish onto the active project, modal UI state, and/or `savedProjects` (`INT-S01`, `R1-02`).
 *
 * All safety boundary flags (`saveEpochCurrent`, `selectionEpochCurrent`, `canMutateCurrent`) are required
 * so callers can never rely on a default-allow fallback.
 */
export function resolveLateProposalCommitPublication(
  params: LateProposalCommitPublicationParams
): LateProposalCommitResolution {
  const {
    originProject,
    committedProject,
    currentActiveProject,
    currentSavedProjects,
    saveEpochCurrent,
    selectionEpochCurrent,
    canMutateCurrent,
    originTargetProjectId = null,
    currentTargetProjectId = null,
  } = params;
  const deletedIds = getDeletedProjectIds();
  const deleted =
    params.isDeleted ??
    (deletedIds.has(committedProject.id) || deletedIds.has(originProject.id));

  if (deleted) {
    return {
      shouldPublishActive: false,
      shouldPublishUiIntent: false,
      shouldPublishModalProposal: false,
      shouldUpdateSavedList: true,
      nextSavedProjects: currentSavedProjects.filter(
        (p) =>
          p.id !== committedProject.id &&
          p.id !== originProject.id &&
          !deletedIds.has(p.id)
      ),
      staleReason: 'deleted',
    };
  }

  if (!saveEpochCurrent) {
    return {
      shouldPublishActive: false,
      shouldPublishUiIntent: false,
      shouldPublishModalProposal: false,
      shouldUpdateSavedList: false,
      nextSavedProjects: currentSavedProjects,
      staleReason: 'epoch-mismatch',
    };
  }

  // Check whether the origin project diverged in memory (canonical revision OR same-revision metadata edit)
  // while the E3 commit was awaiting durable persistence.
  const activeIsOrigin = currentActiveProject.id === originProject.id;
  const savedOriginEntry = currentSavedProjects.find((p) => p.id === originProject.id);
  const originReferenceInMemory = activeIsOrigin ? currentActiveProject : savedOriginEntry;

  if (originReferenceInMemory && !sameProjectVersion(originReferenceInMemory, originProject)) {
    const preservedSaved = activeIsOrigin
      ? upsertProjectInSavedList(currentSavedProjects, currentActiveProject)
      : currentSavedProjects;
    return {
      shouldPublishActive: false,
      shouldPublishUiIntent: false,
      shouldPublishModalProposal: false,
      shouldUpdateSavedList: false,
      nextSavedProjects: preservedSaved,
      staleReason: 'active-advanced',
    };
  }

  // If the commit targeted an explicit non-active project that disappeared from savedProjects during await,
  // refuse publication rather than resurrecting a removed project entry.
  if (!activeIsOrigin && !savedOriginEntry) {
    return {
      shouldPublishActive: false,
      shouldPublishUiIntent: false,
      shouldPublishModalProposal: false,
      shouldUpdateSavedList: false,
      nextSavedProjects: currentSavedProjects,
      staleReason: 'target-project-changed',
    };
  }

  const nextSavedProjects = upsertProjectInSavedList(currentSavedProjects, committedProject);
  const targetModalStillMatches =
    originTargetProjectId === currentTargetProjectId &&
    (originTargetProjectId === null || originTargetProjectId === committedProject.id);

  if (!activeIsOrigin) {
    const explicitTargetCommit =
      originTargetProjectId !== null && originTargetProjectId === originProject.id;
    return {
      shouldPublishActive: false,
      shouldPublishUiIntent: false,
      shouldPublishModalProposal:
        explicitTargetCommit &&
        targetModalStillMatches &&
        selectionEpochCurrent &&
        canMutateCurrent,
      shouldUpdateSavedList: true,
      nextSavedProjects,
      staleReason:
        explicitTargetCommit && !targetModalStillMatches
          ? 'target-project-changed'
          : 'project-switched',
    };
  }

  if (!canMutateCurrent) {
    return {
      shouldPublishActive: false,
      shouldPublishUiIntent: false,
      shouldPublishModalProposal: false,
      shouldUpdateSavedList: true,
      nextSavedProjects,
      staleReason: 'read-only-perspective',
    };
  }

  // Unchanged A -> B -> A policy (`R1-02`):
  // When the user switched A -> B -> A without modifying A, `selectionEpochCurrent` is false.
  // The pre-switch E3 UI intent must NOT clobber post-switch active UI state, undo stack, modal state,
  // or cached selection; however, because `committedProject` was durably persisted for unchanged A,
  // `savedProjects` is updated so the authoritative durable commit remains reconciled and recoverable.
  if (!selectionEpochCurrent) {
    return {
      shouldPublishActive: false,
      shouldPublishUiIntent: false,
      shouldPublishModalProposal: false,
      shouldUpdateSavedList: true,
      nextSavedProjects,
      staleReason: 'selection-epoch-changed',
    };
  }

  if (!targetModalStillMatches) {
    return {
      shouldPublishActive: true,
      shouldPublishUiIntent: true,
      shouldPublishModalProposal: false,
      shouldUpdateSavedList: true,
      nextSavedProjects,
      staleReason: 'target-project-changed',
    };
  }

  return {
    shouldPublishActive: true,
    shouldPublishUiIntent: true,
    shouldPublishModalProposal: true,
    shouldUpdateSavedList: true,
    nextSavedProjects,
  };
}

export interface MetadataPersistenceNotices {
  pendingNotice?: string;
  persistedNotice?: string;
  failureNotice?: string;
  failureFallbackNotice?: string;
  onDurableResult?: (result: {
    ok: boolean;
    saved: boolean;
    stale: boolean;
    error?: string;
  }) => void;
}

export interface ExecuteMetadataPersistenceParams {
  getCurrentProject: () => CreativeProject;
  getSavedProjects?: () => CreativeProject[];
  guardAuthorWrite?: () => boolean;
  canMutateAuthorWorkspace?: () => boolean;
  canWriteWorkspace: () => boolean;
  buildUpdatedProject: (current: CreativeProject) => CreativeProject | null;
  onStageInMemory?: (updatedProject: CreativeProject) => void;
  publishInMemory?: (updatedProject: CreativeProject, nextSavedProjects: CreativeProject[]) => void;
  persistDurably: (
    updatedProject: CreativeProject,
    options: { expectedPersistedRevision?: number }
  ) => Promise<{ ok?: boolean; saved?: boolean; error?: string }>;
  getSaveEpoch: (projectId: string) => number;
  isSaveEpochCurrent: (projectId: string, capturedEpoch: number) => boolean;
  isDeleted?: (projectId: string) => boolean;
  isProjectDeleted?: (projectId: string) => boolean;
  setStatusNotification: (msg: string) => void;
  blockedAuthorMessage?: string;
  blockedStorageMessage?: string;
  notices?: MetadataPersistenceNotices;
}

/**
 * Coordinates non-revision-bumping metadata and proposal-draft persistence (`INT-S02`, `R1-01`).
 *
 * - Rejects synchronously with `false` when Author mode or storage readiness checks fail.
 * - Marks the in-memory project copy dirty (`persistedRevision: undefined`, monotonic `updatedAt`)
 *   and reports pending state only (never durable success) before `persistDurably` resolves.
 * - Emits `persistedNotice` and resolves to `true` ONLY when `persistDurably` resolves with `saved: true`
 *   while the originating project's save epoch is current, the project is not deleted, and no newer edit
 *   has superseded the saved snapshot.
 */
export function executeMetadataPersistence(
  params: ExecuteMetadataPersistenceParams
): false | Promise<boolean> {
  const {
    getCurrentProject,
    getSavedProjects,
    guardAuthorWrite,
    canMutateAuthorWorkspace,
    canWriteWorkspace,
    buildUpdatedProject,
    onStageInMemory,
    publishInMemory,
    persistDurably,
    getSaveEpoch,
    isSaveEpochCurrent,
    isDeleted,
    isProjectDeleted,
    setStatusNotification,
    blockedAuthorMessage,
    blockedStorageMessage,
    notices,
  } = params;

  const checkAuthor = guardAuthorWrite ?? canMutateAuthorWorkspace ?? (() => true);
  if (!checkAuthor()) {
    if (blockedAuthorMessage) {
      setStatusNotification(blockedAuthorMessage);
    }
    return false;
  }

  if (!canWriteWorkspace()) {
    setStatusNotification(
      blockedStorageMessage ??
        'Storage is not ready. Your workspace change was not saved; retry storage or export a backup before continuing.'
    );
    return false;
  }

  const current = getCurrentProject();
  const built = buildUpdatedProject(current);
  if (!built) {
    return false;
  }

  const expectedPersistedRevision = current.persistedRevision ?? current.revision;
  const updatedProject: CreativeProject = {
    ...built,
    updatedAt: Math.max(Date.now(), (current.updatedAt ?? 0) + 1, (built.updatedAt ?? 0)),
    persistedRevision: undefined,
  };

  if (onStageInMemory) {
    onStageInMemory(updatedProject);
  }
  if (publishInMemory) {
    const nextSaved = upsertProjectInSavedList(getSavedProjects ? getSavedProjects() : [], updatedProject);
    publishInMemory(updatedProject, nextSaved);
  }

  if (notices?.pendingNotice) {
    setStatusNotification(notices.pendingNotice);
  }

  const originId = updatedProject.id;
  const originEpoch = getSaveEpoch(originId);
  const checkDeleted = (id: string) =>
    isDeleted ? isDeleted(id) : isProjectDeleted ? isProjectDeleted(id) : getDeletedProjectIds().has(id);
  const fallbackFailureText =
    notices?.failureFallbackNotice ??
    notices?.failureNotice ??
    'Durable storage write failed; changes remain in memory until you retry storage or export a backup.';

  let persistencePromise: Promise<{ ok?: boolean; saved?: boolean; error?: string }>;
  try {
    persistencePromise = Promise.resolve(
      persistDurably(updatedProject, {
        expectedPersistedRevision,
      })
    );
  } catch (syncErr) {
    persistencePromise = Promise.reject(syncErr);
  }

  return persistencePromise.then(
      (res) => {
        const epochCurrent = isSaveEpochCurrent(originId, originEpoch);
        const deleted = checkDeleted(originId);
        const latestActive = getCurrentProject();
        const activeStillMatches =
          epochCurrent &&
          !deleted &&
          latestActive.id === originId &&
          sameProjectVersion(latestActive, updatedProject);

        if (!res || res.saved !== true) {
          const errText = res?.error ?? fallbackFailureText;
          if (epochCurrent && !deleted) {
            setStatusNotification(errText);
          }
          notices?.onDurableResult?.({
            ok: false,
            saved: false,
            stale: !activeStillMatches,
            error: errText,
          });
          return false;
        }

        if (activeStillMatches && notices?.persistedNotice) {
          setStatusNotification(notices.persistedNotice);
        }
        notices?.onDurableResult?.({
          ok: true,
          saved: true,
          stale: !activeStillMatches,
        });
        return activeStillMatches;
      },
      (err) => {
        const epochCurrent = isSaveEpochCurrent(originId, originEpoch);
        const deleted = checkDeleted(originId);
        const errText =
          err instanceof Error && err.message ? err.message : fallbackFailureText;
        if (epochCurrent && !deleted) {
          setStatusNotification(errText);
        }
        notices?.onDurableResult?.({
          ok: false,
          saved: false,
          stale: !epochCurrent || deleted,
          error: errText,
        });
        return false;
      }
    );
}

export interface ProposalReceiptCapacityEvaluation {
  allowed: boolean;
  isSelectiveRevert: boolean;
  hasRevertedReceipts: boolean;
  message?: string;
}

/**
 * Evaluates receipt capacity without ever silently pruning receipts or locking out
 * valid `selective-revert` at `N+1` (`INT-S03`, `R1-03`).
 *
 * A `selective-revert` proposal is only valid if `provenance.revertedReceiptId` refers to an
 * actual, existing, non-reverted receipt in `existingReceipts`. Invalid, missing, or already-reverted
 * target receipt IDs never bypass the receipt capacity limit.
 */
export function evaluateProposalReceiptCapacity(
  existingReceipts: readonly AppliedProposalReceipt[],
  proposal: Pick<UnifiedProposal, 'originOperation' | 'provenance'>,
  maxReceipts = MAX_APPLIED_PROPOSAL_RECEIPTS
): ProposalReceiptCapacityEvaluation {
  const afterClear = filterClearedRevertedReceipts(existingReceipts);
  const hasRevertedReceipts = afterClear.length < existingReceipts.length;

  if (proposal.originOperation === 'selective-revert') {
    const revertedReceiptId = proposal.provenance?.revertedReceiptId?.trim();
    const targetReceipt = revertedReceiptId
      ? existingReceipts.find((r) => r.id === revertedReceiptId)
      : undefined;

    if (!targetReceipt) {
      return {
        allowed: false,
        isSelectiveRevert: false,
        hasRevertedReceipts,
        message:
          'Selective revert target receipt was not found on this project. Refresh receipts before applying.',
      };
    }

    if (targetReceipt.revertedByRevision !== undefined) {
      return {
        allowed: false,
        isSelectiveRevert: false,
        hasRevertedReceipts,
        message: `Receipt "${targetReceipt.title}" was already selectively reverted at Revision #${targetReceipt.revertedByRevision}.`,
      };
    }

    return {
      allowed: true,
      isSelectiveRevert: true,
      hasRevertedReceipts,
    };
  }

  if (existingReceipts.length >= maxReceipts) {
    return {
      allowed: false,
      isSelectiveRevert: false,
      hasRevertedReceipts,
      message: hasRevertedReceipts
        ? `The ${maxReceipts} saved proposal receipts are full. Clear reverted receipts in E3 or export a backup before applying another proposal.`
        : `The ${maxReceipts} saved proposal receipts are full. Revert an applied receipt in E3 or export a backup before applying another proposal.`,
    };
  }

  return {
    allowed: true,
    isSelectiveRevert: false,
    hasRevertedReceipts,
  };
}

/**
 * Explicit user-initiated cleanup of closed reverted receipt pairs (`INT-S03`, `R1-03`).
 * Never invoked automatically; only runs on explicit user action.
 *
 * Pairs each receipt that has `revertedByRevision` with its companion `selective-revert` receipt
 * so closed net-zero pairs (`+Δ` and `-Δ`) are removed together, while any un-reverted live tail
 * of a revert-of-revert chain (`+Δ -> -Δ -> +Δ`) remains intact with its inverse operations.
 */
export function filterClearedRevertedReceipts(
  existingReceipts: readonly AppliedProposalReceipt[]
): AppliedProposalReceipt[] {
  const clearIds = new Set<string>();
  const consumedTargets = new Set<string>();

  for (const receipt of existingReceipts) {
    if (clearIds.has(receipt.id)) continue;
    if (receipt.revertedByRevision === undefined) continue;

    const companion = existingReceipts.find(
      (candidate) =>
        !clearIds.has(candidate.id) &&
        candidate.id !== receipt.id &&
        candidate.originOperation === 'selective-revert' &&
        (candidate.appliedAtRevision === receipt.revertedByRevision ||
          candidate.proposalId.includes(receipt.id) ||
          candidate.id.includes(receipt.id))
    );

    if (companion) {
      clearIds.add(receipt.id);
      clearIds.add(companion.id);
      consumedTargets.add(receipt.id);
      consumedTargets.add(companion.id);
    } else if (!consumedTargets.has(receipt.id)) {
      clearIds.add(receipt.id);
      consumedTargets.add(receipt.id);
    }
  }

  return existingReceipts.filter((r) => !clearIds.has(r.id));
}

/**
 * Explicit user-initiated removal of a saved proposal draft by ID (`INT-S03`).
 */
export function removeSavedProposalDraftById(
  existingDrafts: readonly UnifiedProposal[],
  draftId: string
): UnifiedProposal[] {
  return existingDrafts.filter((draft) => draft.id !== draftId);
}

/**
 * Merges a project version into `savedProjects` without ever regressing a newer
 * in-memory revision or resurrecting a deleted project.
 */
export function upsertProjectInSavedList(
  savedProjects: CreativeProject[],
  candidate: CreativeProject
): CreativeProject[] {
  const deletedIds = getDeletedProjectIds();
  const filtered = savedProjects.filter((p) => !deletedIds.has(p.id));
  if (deletedIds.has(candidate.id)) {
    return filtered;
  }

  const idx = filtered.findIndex((p) => p.id === candidate.id);
  if (idx === -1) {
    return [candidate, ...filtered];
  }

  const existing = filtered[idx];
  const candidateRev = candidate.revision ?? 1;
  const existingRev = existing.revision ?? 1;
  const selected = candidateRev > existingRev ||
    (candidateRev === existingRev && candidate.updatedAt >= existing.updatedAt) ? candidate : existing;
  const other = selected === candidate ? existing : candidate;
  const sameRevisionDiverged = candidateRev === existingRev && !sameProjectVersion(candidate, existing);
  const inheritedRevision = sameRevisionDiverged ? 0 : other.persistedRevision ?? 0;
  const persistedRevision = Math.max(selected.persistedRevision ?? 0, inheritedRevision) || undefined;

  const next = [...filtered];
  next[idx] = { ...selected, persistedRevision };
  return next;
}

/**
 * Prepares a safe project switch (e.g., A -> B) when the current project may have
 * unpersisted in-memory edits or a pending debounced autosave timer:
 * - Synchronously commits the latest in-memory `currentProject` into `savedProjects`
 *   so switching back B -> A never reads a stale revision.
 * - Flags `projectToFlush` whenever `currentProject` has unpersisted edits so the
 *   caller flushes the durable save immediately rather than discarding it on timer cleanup.
 */
export function prepareProjectSwitch(params: {
  currentProject: CreativeProject;
  savedProjects: CreativeProject[];
  targetProjectId: string;
}): {
  savedProjects: CreativeProject[];
  targetProject: CreativeProject | null;
  projectToFlush: CreativeProject | null;
} {
  const { currentProject, savedProjects, targetProjectId } = params;
  const deletedIds = getDeletedProjectIds();
  const nextSaved = upsertProjectInSavedList(savedProjects, currentProject);
  const targetProject = nextSaved.find((p) => p.id === targetProjectId) ?? null;

  const isDirty =
    currentProject.persistedRevision === undefined ||
    (currentProject.revision ?? 1) > currentProject.persistedRevision;
  const projectToFlush =
    !deletedIds.has(currentProject.id) &&
    currentProject.id !== targetProjectId &&
    isDirty
      ? currentProject
      : null;

  return {
    savedProjects: nextSaved,
    targetProject,
    projectToFlush,
  };
}

export function sameProjectVersion(first: CreativeProject, second: CreativeProject): boolean {
  if (first === second) return true;
  return first.id === second.id && first.revision === second.revision &&
    first.name === second.name &&
    isSnapshotSemanticallyEqual(first.snapshot, second.snapshot) &&
    areStableValuesEqual(first.narrative, second.narrative) &&
    areStableValuesEqual(first.artifacts, second.artifacts) &&
    areStableValuesEqual(first.revisions, second.revisions) &&
    areStableValuesEqual(first.undoHistory, second.undoHistory);
}

function acknowledges(project: CreativeProject, committed: CreativeProject): boolean {
  if (project.id !== committed.id) return false;
  if (sameProjectVersion(project, committed)) return true;
  const committedHead = committed.revisions[0];
  return Boolean(project.revision > committed.revision && committedHead &&
    project.revisions.some(revision => revision.id === committedHead.id &&
      revision.revisionNumber === committed.revision &&
      isSnapshotSemanticallyEqual(revision.snapshot, committed.snapshot)));
}

/** Reconcile a durable acknowledgement against the projects that still own those edits. */
export function reconcileAsyncSaveAcknowledgement(params: {
  acknowledgedProject: CreativeProject;
  acknowledgedRevision: number;
  currentActiveProject: CreativeProject;
  savedProjects: CreativeProject[];
}): {
  activeProject: CreativeProject;
  savedProjects: CreativeProject[];
} {
  const { acknowledgedProject, acknowledgedRevision, currentActiveProject, savedProjects } = params;
  if (acknowledgedRevision !== acknowledgedProject.revision || getDeletedProjectIds().has(acknowledgedProject.id)) {
    return { activeProject: currentActiveProject, savedProjects };
  }
  const sync = (project: CreativeProject) =>
    (project.persistedRevision ?? 0) < acknowledgedRevision && acknowledges(project, acknowledgedProject)
      ? { ...project, persistedRevision: acknowledgedRevision }
      : project;
  const active = sync(currentActiveProject);
  const existing = savedProjects.find(project => project.id === acknowledgedProject.id);
  const baseline = active.id === acknowledgedProject.id && active.revision >= (existing?.revision ?? 0)
    ? active : existing;
  const durable = { ...acknowledgedProject, persistedRevision: acknowledgedRevision };
  const selected = baseline && baseline.revision >= acknowledgedRevision ? sync(baseline) : durable;
  const next = existing
    ? savedProjects.map(project => project.id === selected.id ? selected : project)
    : [selected, ...savedProjects];
  return { activeProject: active, savedProjects: next };
}

export type HydrationWriteGate =
  | 'pending'
  | 'ready'
  | 'unavailable'
  | 'blocked-read-error';

export function resolveHydrationWriteGate(status: IndexedDbLoadStatus): HydrationWriteGate {
  if (status === 'ok' || status === 'empty') {
    return 'ready';
  }
  if (status === 'unavailable') {
    return 'unavailable';
  }
  return 'blocked-read-error';
}

export function shouldAllowUnsolicitedPersistence(params: {
  hydrationGate: HydrationWriteGate;
  hasLocalEditsSinceMount: boolean;
  isDeleted: boolean;
  storageAlertType?: 'conflict' | 'quota' | 'error' | null;
  storageAlertProjectId?: string | null;
  activeProjectId: string;
}): boolean {
  if (params.isDeleted) {
    return false;
  }
  if (
    params.storageAlertType === 'conflict' &&
    params.storageAlertProjectId === params.activeProjectId
  ) {
    return false;
  }
  if (params.hydrationGate === 'blocked-read-error') {
    return false;
  }
  if (params.hydrationGate === 'pending' && !params.hasLocalEditsSinceMount) {
    return false;
  }
  return true;
}
