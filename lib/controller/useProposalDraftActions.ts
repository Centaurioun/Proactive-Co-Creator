/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useCallback } from 'react';
import { shouldAllowNonDestructiveOverlay } from './navigationFlush';
import {
  executeMetadataPersistence,
  filterClearedRevertedReceipts,
  MAX_PINNED_STORY_ELEMENTS,
  MAX_SAVED_PROPOSAL_DRAFTS,
  removeSavedProposalDraftById,
  upsertProjectInSavedList,
  type MetadataPersistenceNotices,
} from './projectListSync';
import type { UndoRedoState } from '../historyEngine';
import { createAppliedProposalReceipt } from '../narrative/impact/impactAndRevertEngine';
import type { applyCreativeWorkspaceMetadataToProject } from '../narrative/sessions/creativeSessionEngine';
import type { SerializedSaveOptions } from '../projectController';
import type { StorageSaveResult } from '../storageEngine';
import type { PinnedStoryElement } from '../../shared/storyLabTypes';
import type { CreativeProject } from '../../shared/types';
import type { CreativeLock, UnifiedProposal } from '../../shared/unifiedProposalTypes';

export function attachReceiptToCommittedProject(
  project: CreativeProject,
  appliedProposal: UnifiedProposal,
  inverseProposal: UnifiedProposal
): CreativeProject {
  const receipt = createAppliedProposalReceipt({ appliedProposal, inverseProposal });
  const existingReceipts = project.narrative?.appliedProposalReceipts ?? [];
  const revertedId =
    appliedProposal.originOperation === 'selective-revert'
      ? appliedProposal.provenance?.revertedReceiptId
      : undefined;
  const updatedReceipts = [
    ...existingReceipts.map((r) =>
      revertedId && r.id === revertedId
        ? { ...r, revertedByRevision: project.revision, revertedAt: Date.now() }
        : r
    ),
    receipt,
  ];
  return {
    ...project,
    narrative: {
      ...(project.narrative ?? {
        versions: [],
        sectionVersions: [],
        sources: [],
        claims: [],
        issues: [],
        audit: [],
      }),
      appliedProposalReceipts: updatedReceipts,
    },
  };
}

export interface UseProposalDraftActionsParams {
  activeProjectRef: React.MutableRefObject<CreativeProject>;
  undoStateRef: React.MutableRefObject<UndoRedoState>;
  savedProjectsRef: React.MutableRefObject<CreativeProject[]>;
  hasLocalEditsSinceMountRef: React.MutableRefObject<boolean>;
  compositionPendingRef: React.MutableRefObject<boolean>;
  proposalTargetProjectIdRef: React.MutableRefObject<string | null>;
  guardAuthorWorkspaceWrite: () => boolean;
  canWriteWorkspace: () => boolean;
  publishCurrentProject: (current: CreativeProject, undo: UndoRedoState) => void;
  setSavedProjects: React.Dispatch<React.SetStateAction<CreativeProject[]>>;
  flushProjectDurably: (
    project: CreativeProject,
    options?: SerializedSaveOptions
  ) => Promise<StorageSaveResult>;
  isProjectSaveEpochCurrent: (projectId: string, capturedEpoch: number) => boolean;
  getProjectSaveEpoch: (projectId: string) => number;
  setStatusNotification: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveUnifiedProposal: React.Dispatch<React.SetStateAction<UnifiedProposal | null>>;
  setProposalTargetProjectId: React.Dispatch<React.SetStateAction<string | null>>;
  setUnifiedProposalInitialTab: React.Dispatch<
    React.SetStateAction<'diff' | 'changemap' | 'locks' | 'receipts'>
  >;
  setShowUnifiedProposalModal: React.Dispatch<React.SetStateAction<boolean>>;
  handleSaveCreativeData: (
    updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1],
    notices?: MetadataPersistenceNotices
  ) => false | Promise<boolean>;
}

export function useProposalDraftActions({
  activeProjectRef,
  undoStateRef,
  savedProjectsRef,
  hasLocalEditsSinceMountRef,
  compositionPendingRef,
  proposalTargetProjectIdRef,
  guardAuthorWorkspaceWrite,
  canWriteWorkspace,
  publishCurrentProject,
  setSavedProjects,
  flushProjectDurably,
  isProjectSaveEpochCurrent,
  getProjectSaveEpoch,
  setStatusNotification,
  setActiveUnifiedProposal,
  setProposalTargetProjectId,
  setUnifiedProposalInitialTab,
  setShowUnifiedProposalModal,
  handleSaveCreativeData,
}: UseProposalDraftActionsParams) {
  const handleSaveProposalDraft = useCallback(
    (
      draftProposal: UnifiedProposal,
      notices?: MetadataPersistenceNotices
    ): false | Promise<boolean> => {
      if (!guardAuthorWorkspaceWrite()) return false;
      if (!canWriteWorkspace()) {
        setStatusNotification(
          'Storage is not ready. The proposal draft was not saved. Retry storage before continuing.'
        );
        return false;
      }
      const current = activeProjectRef.current;
      const existingList = current.narrative?.unifiedProposals ?? [];
      if (
        !existingList.some((item) => item.id === draftProposal.id) &&
        existingList.length >= MAX_SAVED_PROPOSAL_DRAFTS
      ) {
        setStatusNotification(
          'The 20 saved proposal slots are full. Remove a saved proposal before adding another.'
        );
        return false;
      }
      const filtered = existingList.filter((item) => item.id !== draftProposal.id);
      const nextList = [draftProposal, ...filtered];
      return executeMetadataPersistence({
        guardAuthorWrite: guardAuthorWorkspaceWrite,
        canWriteWorkspace,
        getCurrentProject: () => activeProjectRef.current,
        buildUpdatedProject: (cur) => ({
          ...cur,
          persistedRevision: undefined,
          updatedAt: Math.max(Date.now(), (cur.updatedAt ?? 0) + 1),
          narrative: {
            ...(cur.narrative ?? {
              versions: [],
              sectionVersions: [],
              sources: [],
              claims: [],
              issues: [],
              audit: [],
            }),
            unifiedProposals: nextList,
          },
        }),
        onStageInMemory: (updatedProject) => {
          setActiveUnifiedProposal(draftProposal);
          hasLocalEditsSinceMountRef.current = true;
          publishCurrentProject(updatedProject, undoStateRef.current);
          const nextSaved = upsertProjectInSavedList(savedProjectsRef.current, updatedProject);
          savedProjectsRef.current = nextSaved;
          setSavedProjects(nextSaved);
        },
        persistDurably: (updatedProject, options) => flushProjectDurably(updatedProject, options),
        isSaveEpochCurrent: (projectId, capturedEpoch) =>
          isProjectSaveEpochCurrent(projectId, capturedEpoch),
        getSaveEpoch: (projectId) => getProjectSaveEpoch(projectId),
        setStatusNotification,
        blockedStorageMessage:
          'Storage is not ready. The proposal draft was not saved. Retry storage before continuing.',
        notices: {
          pendingNotice: notices?.pendingNotice,
          persistedNotice: notices?.persistedNotice,
          failureFallbackNotice:
            notices?.failureFallbackNotice ??
            'Durable storage write failed for proposal draft; draft remains in memory until you retry storage or export a backup.',
        },
      });
    },
    [
      activeProjectRef,
      canWriteWorkspace,
      flushProjectDurably,
      getProjectSaveEpoch,
      guardAuthorWorkspaceWrite,
      hasLocalEditsSinceMountRef,
      isProjectSaveEpochCurrent,
      publishCurrentProject,
      savedProjectsRef,
      setActiveUnifiedProposal,
      setSavedProjects,
      setStatusNotification,
      undoStateRef,
    ]
  );

  const handleDeleteProposalDraft = useCallback(
    (
      proposalId: string,
      notices?: MetadataPersistenceNotices
    ): false | Promise<boolean> => {
      if (!guardAuthorWorkspaceWrite()) return false;
      if (!canWriteWorkspace()) {
        setStatusNotification(
          'Storage is not ready. Wait or retry storage before removing a proposal draft.'
        );
        return false;
      }
      const current = activeProjectRef.current;
      const existingList = current.narrative?.unifiedProposals ?? [];
      const nextList = removeSavedProposalDraftById(existingList, proposalId);
      if (nextList.length === existingList.length) return false;
      const ok = handleSaveCreativeData(
        { unifiedProposals: nextList },
        {
          pendingNotice:
            notices?.pendingNotice ??
            'Removing saved proposal draft in memory (pending durable storage)…',
          persistedNotice: notices?.persistedNotice ?? 'Removed saved proposal draft.',
          failureFallbackNotice:
            notices?.failureFallbackNotice ??
            'Durable storage write failed while removing proposal draft; change remains in memory until you retry storage or export a backup.',
        }
      );
      if (ok !== false) {
        setActiveUnifiedProposal((prev) =>
          prev?.id === proposalId ? nextList[0] ?? null : prev
        );
      }
      return ok;
    },
    [
      activeProjectRef,
      canWriteWorkspace,
      guardAuthorWorkspaceWrite,
      handleSaveCreativeData,
      setActiveUnifiedProposal,
      setStatusNotification,
    ]
  );

  const handleClearRevertedProposalReceipts = useCallback(
    (notices?: MetadataPersistenceNotices): false | Promise<boolean> => {
      if (!guardAuthorWorkspaceWrite()) return false;
      if (!canWriteWorkspace()) {
        setStatusNotification(
          'Storage is not ready. Wait or retry storage before clearing reverted proposal receipts.'
        );
        return false;
      }
      const current = activeProjectRef.current;
      const existingReceipts = current.narrative?.appliedProposalReceipts ?? [];
      const nextReceipts = filterClearedRevertedReceipts(existingReceipts);
      if (nextReceipts.length === existingReceipts.length) return false;
      const clearedCount = existingReceipts.length - nextReceipts.length;
      return handleSaveCreativeData(
        { appliedProposalReceipts: nextReceipts },
        {
          pendingNotice:
            notices?.pendingNotice ??
            'Clearing reverted proposal receipts in memory (pending durable storage)…',
          persistedNotice:
            notices?.persistedNotice ??
            `Cleared ${clearedCount} reverted proposal receipt(s).`,
          failureFallbackNotice:
            notices?.failureFallbackNotice ??
            'Durable storage write failed while clearing reverted proposal receipts; change remains in memory until you retry storage or export a backup.',
        }
      );
    },
    [
      activeProjectRef,
      canWriteWorkspace,
      guardAuthorWorkspaceWrite,
      handleSaveCreativeData,
      setStatusNotification,
    ]
  );

  const handleOpenUnifiedProposalReview = useCallback(
    (
      proposal: UnifiedProposal,
      initialTab: 'diff' | 'changemap' | 'locks' | 'receipts' = 'diff',
      targetProjectId?: string
    ) => {
      if (
        !shouldAllowNonDestructiveOverlay({
          isCompositionPending: () => compositionPendingRef.current,
          notify: setStatusNotification,
        })
      ) {
        return;
      }
      const resolvedTargetId = targetProjectId ?? activeProjectRef.current.id;
      const nextTargetId =
        resolvedTargetId === activeProjectRef.current.id ? null : resolvedTargetId;
      proposalTargetProjectIdRef.current = nextTargetId;
      setProposalTargetProjectId(nextTargetId);
      if (resolvedTargetId === activeProjectRef.current.id) {
        setActiveUnifiedProposal(proposal);
        void handleSaveProposalDraft(proposal);
      } else {
        setActiveUnifiedProposal(proposal);
      }
      setUnifiedProposalInitialTab(initialTab);
      setShowUnifiedProposalModal(true);
    },
    [
      activeProjectRef,
      compositionPendingRef,
      handleSaveProposalDraft,
      proposalTargetProjectIdRef,
      setActiveUnifiedProposal,
      setProposalTargetProjectId,
      setShowUnifiedProposalModal,
      setStatusNotification,
      setUnifiedProposalInitialTab,
    ]
  );

  const handleTogglePinElement = useCallback(
    (
      pin: Omit<PinnedStoryElement, 'id' | 'pinnedAt'>,
      notices?: MetadataPersistenceNotices
    ): false | Promise<boolean> => {
      const existing = activeProjectRef.current.narrative?.pinnedElements ?? [];
      const already = existing.find(
        (item) => item.kind === pin.kind && item.targetId === pin.targetId
      );
      const nextPins: PinnedStoryElement[] = already
        ? existing.filter((item) => item.id !== already.id)
        : existing.length >= MAX_PINNED_STORY_ELEMENTS
          ? existing
          : [
              {
                ...pin,
                id: `pin-${pin.kind}-${pin.targetId.slice(0, 12)}-${Date.now().toString(36)}`,
                pinnedAt: new Date().toISOString(),
              },
              ...existing,
            ];
      if (!already && existing.length >= MAX_PINNED_STORY_ELEMENTS) {
        setStatusNotification(
          'The 12 story pin slots are full. Remove a pin before adding another.'
        );
        return false;
      }
      return handleSaveCreativeData(
        { pinnedElements: nextPins },
        {
          pendingNotice: notices?.pendingNotice,
          persistedNotice:
            notices?.persistedNotice ??
            (already ? `Unpinned "${already.label}".` : `Pinned "${pin.label}".`),
          failureFallbackNotice:
            notices?.failureFallbackNotice ??
            'Durable storage write failed for story pin; pin change remains in memory until you retry storage or export a backup.',
        }
      );
    },
    [activeProjectRef, handleSaveCreativeData, setStatusNotification]
  );

  const handleSaveCreativeLocks = useCallback(
    (locks: CreativeLock[], notices?: MetadataPersistenceNotices) =>
      handleSaveCreativeData({ creativeLocks: locks }, notices),
    [handleSaveCreativeData]
  );

  return {
    handleSaveProposalDraft,
    handleDeleteProposalDraft,
    handleClearRevertedProposalReceipts,
    handleOpenUnifiedProposalReview,
    handleTogglePinElement,
    handleSaveCreativeLocks,
  };
}
