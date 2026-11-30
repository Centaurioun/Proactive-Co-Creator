/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ManuscriptEditor from './components/manuscript/ManuscriptEditor';
import type { PendingProposalReview } from './components/workspace/review/proposalReviewContext';
import AdaptivePlanWorkspace, {
  type PlanInspectorDestination,
  type WorldVisualizationTab,
} from './components/workspace/AdaptivePlanWorkspace';
import { MindMapWorkspaceV1 } from './components/world/MindMapWorkspaceV1';
import { CausalityWorkspaceV3 } from './components/world/CausalityWorkspaceV3';
import { DualTrackTimelineV4 } from './components/world/DualTrackTimelineV4';
import { EpistemicMatrixWorkspaceV5 } from './components/world/EpistemicMatrixWorkspaceV5';
import { ThreadsPromisesWorkspaceV6 } from './components/world/ThreadsPromisesWorkspaceV6';
import { DualAxisScrubberBar } from './components/world/DualAxisScrubberBar';
import ChunkErrorBoundary, { createRetryableLazy } from './components/workspace/ChunkErrorBoundary';
import HistoryPanel from './components/inspector/HistoryPanel';
import AiSettingsModal from './components/workspace/AiSettingsModal';
import CreateProjectDialog from './components/projects/CreateProjectDialog';
import StorageAlertBanner, { type StorageConflictAlert } from './components/workspace/StorageAlertBanner';
import OperationActivityStrip from './components/workspace/OperationActivityStrip';
import ReviewDiffModal from './components/workspace/ReviewDiffModal';
import BeliefGraph from './components/BeliefGraph';
import ContextualInspector, { type RightPanelTab } from './components/ContextualInspector';
import DecisionInboxPanel from './components/DecisionInboxPanel';
import Header, { type WorkspaceSection } from './components/Header';
import InfoModal from './components/InfoModal';
import OutputDisplay from './components/OutputGallery';
import PromptInput from './components/PromptInput';
import WorkspaceBottomBar from './components/WorkspaceBottomBar';
import { NarrativeSearchModal } from './components/workspace/NarrativeSearchModal';
import { ContextInspectorModal } from './components/workspace/ContextInspectorModal';
import { UnifiedProposalReviewModal } from './components/workspace/UnifiedProposalReviewModal';
import {
  CreativeStudioWorkspace,
  type StudioSubView,
} from './components/workspace/CreativeStudioWorkspace';
import {
  StoryDevelopmentWorkspace,
  type PassageFocusAnchor,
} from './components/workspace/StoryDevelopmentWorkspace';
import { StoryQaPanel } from './components/workspace/StoryQaPanel';
import { CommandPaletteModal } from './components/workspace/CommandPaletteModal';
import type { CreativeLock, UnifiedProposal } from './shared/unifiedProposalTypes';
import type { PinnedStoryElement, StoryLabSandbox } from './shared/storyLabTypes';
import {
  buildUnifiedProposalFromBatchEdit,
  prepareUnifiedProposalAtomicCommit,
} from './lib/narrative/proposals/unifiedProposalEngine';
import { createAppliedProposalReceipt } from './lib/narrative/impact/impactAndRevertEngine';
import {
  cloneProjectAsIndependentAlternative,
  compareProjectsLocally,
} from './lib/narrative/multiverse/alternativeProjectEngine';
import {
  applyCreativeWorkspaceMetadataToProject,
  createCreativeSession,
} from './lib/narrative/sessions/creativeSessionEngine';
import { CompanionPinnedElements } from './components/companion/CompanionPinnedElements';
import {
  resolveCitationDiffCard,
  type CitationAnchorInput,
} from './lib/narrative/context/citationAnchorResolver';
import {
  buildReaderScopedProjectView,
  buildReaderScopedProjection,
  DEFAULT_READER_PERSPECTIVE_STATE,
  resetReaderBoundaryForProject,
  guardActionUnderReaderScope,
  type ReaderPerspectiveState,
} from './lib/narrative/readerScope';
import { manuscriptSections, manuscriptText } from './lib/narrative/manuscriptModel';
import { parseProjectBackup, registryReport, safeFilename } from './lib/narrative/recovery';
import { prepareFullFidelityRestoreCopy } from './lib/narrative/recovery/fullFidelityRecovery';
import { createSaltLedgerSampleProject } from './lib/narrative/sample/saltLedgerSample';
import type { OperationReportPayload, ProjectActivityPayload } from './lib/controller/useOperationActivity';
import {
  buildContentExportEntries,
  downloadBinaryFile,
  downloadTextFile,
  triggerManuscriptDocxDownload,
  triggerManuscriptMarkdownDownload,
  triggerManuscriptTextDownload,
  triggerProjectBackupDownload,
  triggerRefinedPromptDownload,
  triggerStoryBibleMarkdownDownload,
} from './lib/workspace/projectExports';
import { getSavePresentation } from './lib/workspace/savePresentation';
import {
  appendProjectLocalActivity,
  BUILTIN_WORKSPACE_PRESETS,
  proseFontStack,
  readBrowserCompanionState,
  readBrowserDisclosurePreference,
  readBrowserResumeBreadcrumb,
  readBrowserWorkspacePreference,
  readLaunchBehaviorPreference,
  readProseTypographyPreference,
  validateResumeBreadcrumbAgainstProject,
  writeBrowserCompanionState,
  writeBrowserDisclosurePreference,
  writeBrowserResumeBreadcrumb,
  writeBrowserWorkspacePreference,
  writeProseTypographyPreference,
  type CompanionPaneKind,
  type CompanionPaneState,
  type ProseTypographyPreference,
  type WorkspaceDisclosureMode,
  type WorkspaceMode,
  type WorkspaceResumeBreadcrumb,
} from './lib/workspacePreference';
import { useProjectPersistence } from './lib/controller/useProjectPersistence';
import { useDurableWorkspaceActions } from './lib/controller/useDurableWorkspaceActions';
import { cancelOperationTicket } from './lib/controller/aiTicketCoordinator';
import {
  evaluateProposalReceiptCapacity,
  executeMetadataPersistence,
  filterClearedRevertedReceipts,
  MAX_PINNED_STORY_ELEMENTS,
  MAX_SAVED_PROPOSAL_DRAFTS,
  removeSavedProposalDraftById,
  resolveLateProposalCommitPublication,
  resolveProposalModalProject,
  upsertProjectInSavedList,
  type MetadataPersistenceNotices,
} from './lib/controller/projectListSync';
import { useCanonicalPlanHandlers, useGlobalWorkspaceShortcuts } from './lib/controller/useCanonicalPlanHandlers';
import {
  AUTO_BACKUP_PREF_KEY,
  useNarrativeWorkflowActions,
} from './lib/controller/useNarrativeWorkflowActions';
import { getReadableErrorMessage, useAiPlanActions } from './lib/controller/useAiPlanActions';
import {
  executeNavigationWithFlush,
  shouldAllowNonDestructiveOverlay,
  type DraftFlushResult,
} from './lib/controller/navigationFlush';
import { useProviderHubStatus } from './lib/controller/useProviderHubStatus';
import {
  deriveTicketOperationActivities,
  filterOperationsForReaderScope,
  mergeReportedOperationActivity,
  persistOperationCenterHistory,
  restoreOperationCenterHistoryOnLaunch,
  type OperationActivityRecord,
} from './lib/controller/useOperationActivity';
import { createSampleProject } from './lib/canonicalModel';
import { evaluateProjectConsistency } from './lib/consistencyChecker';
import {
  createUndoRedoState,
  serializeUndoHistory,
  type UndoRedoState,
} from './lib/historyEngine';
import { projectRelationships } from './lib/narrative/projections/relationshipProjection';
import {
  buildReviewDiffModel,
  createAiTicketAuthority,
  isProjectActionLoading,
  prepareProjectSwitch,
  refreshArtifactsCurrentness,
  runAsyncAnalysisSlot,
  type AiTicketAuthority,
  type InFlightTicketsMap,
  type SerializedSaveOptions,
} from './lib/projectController';
import { buildStartupAnalysisProviderInputs } from './lib/promptBuilder';
import {
  deleteProjectCompletely,
  loadProjectsFromLocalStorage,
  setCachedProjectSelection,
  type IndexedDbLoadStatus,
} from './lib/storageEngine';
import { analyzePromptToBeliefGraph, generateClarifications } from './services/apiClient';
import { MAX_PROMPT_CHARS, validateEffectivePromptLength } from './shared/schemas';
import type {
  BatchEditProposalResult,
  CreativeProject,
  GenerationMode,
  Relationship,
  StoryBibleFields,
} from './shared/types';

const { Component: ImportWorkflow, retry: retryImportWorkflow } = createRetryableLazy(() =>
  lazy(() => import('./components/narrativeImport/ImportWorkflow'))
);
const { Component: NarrativeReview, retry: retryNarrativeReview } = createRetryableLazy(() =>
  lazy(() => import('./components/workspace/NarrativeReview'))
);
const { Component: ProjectHub, retry: retryProjectHub } = createRetryableLazy(() =>
  lazy(() => import('./components/workspace/ProjectHub'))
);
const { Component: AiConnectionsPanel, retry: retryAiConnectionsPanel } = createRetryableLazy(() =>
  lazy(() => import('./components/settings/AiConnectionsPanel'))
);

type MobileTab = 'decisions' | 'graph' | 'inspector' | 'output';

function readInitialAutoBackupPref(): boolean {
  try {
    return window.localStorage?.getItem(AUTO_BACKUP_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function resolveInitialProject(initialData: ReturnType<typeof loadProjectsFromLocalStorage>): CreativeProject {
  return (
    initialData.projects.find((p) => p.id === initialData.activeProjectId) ??
    initialData.projects[0] ??
    createSampleProject()
  );
}

const LazyViewFallback = ({ label }: { label: string }) => (
  <div className="flex flex-1 items-center justify-center p-6 text-sm text-pcc-muted dark:text-pcc-dark-muted">
    Loading {label}…
  </div>
);

function App() {
  const initialData = useMemo(
    () => loadProjectsFromLocalStorage({ skipAutoSeedIfEmpty: true, readOnly: true }),
    []
  );
  const initialProject = useMemo(() => resolveInitialProject(initialData), [initialData]);

  const [savedProjects, setSavedProjects] = useState<CreativeProject[]>(initialData.projects);
  const [project, setProject] = useState<CreativeProject>(initialProject);
  const [undoState, setUndoState] = useState<UndoRedoState>(() =>
    createUndoRedoState(initialProject.snapshot, initialProject.revisions, initialProject.undoHistory)
  );

  const snapshot = undoState.present;
  const mode = snapshot.mode;

  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('inspector');
  const [adoptArtifactId, setAdoptArtifactId] = useState<string>();
  const [focusedSectionId, setFocusedSectionId] = useState<string>();
  const [historyTarget, setHistoryTarget] = useState<{ id: string; sequence: number } | null>(null);
  const [resumedProposalReview, setResumedProposalReview] = useState<PendingProposalReview>();
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() =>
    readLaunchBehaviorPreference() === 'open-library'
      ? 'projects'
      : readBrowserWorkspacePreference()
  );
  const lastStableWorkspaceModeRef = useRef<'write' | 'plan'>(
    workspaceMode === 'write' || workspaceMode === 'plan' ? workspaceMode : 'write'
  );
  const [recordedOperations, setRecordedOperations] = useState<OperationActivityRecord[]>(() =>
    restoreOperationCenterHistoryOnLaunch()
  );
  const [disclosureMode, setDisclosureMode] = useState<WorkspaceDisclosureMode>(
    readBrowserDisclosurePreference
  );
  const [companionState, setCompanionState] = useState<CompanionPaneState>(
    readBrowserCompanionState
  );
  const [showCommandPalette, setShowCommandPalette] = useState<boolean>(false);
  const [activeStudioSessionId, setActiveStudioSessionId] = useState<string | null>(null);
  const [qaInitialQuestion, setQaInitialQuestion] = useState<string>('');
  const [worldView, setWorldView] = useState<WorldVisualizationTab>('story-map');
  const [readerPerspectiveState, setReaderPerspectiveState] = useState<ReaderPerspectiveState>(
    DEFAULT_READER_PERSPECTIVE_STATE
  );
  const readerPerspectiveRef = useRef(readerPerspectiveState);
  useLayoutEffect(() => {
    readerPerspectiveRef.current = readerPerspectiveState;
  }, [readerPerspectiveState]);
  const [focusedPassageSelection, setFocusedPassageSelection] =
    useState<PassageFocusAnchor | null>(null);
  const [companionCitationAnchor, setCompanionCitationAnchor] =
    useState<CitationAnchorInput | null>(null);
  const [inspectorCitationFocus, setInspectorCitationFocus] =
    useState<CitationAnchorInput | null>(null);
  const [resumeBannerDismissed, setResumeBannerDismissed] = useState<boolean>(false);
  const [autoAnalysisCallsUsed, setAutoAnalysisCallsUsed] = useState<number>(0);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState<boolean>(readInitialAutoBackupPref);

  const draftDirtyRef = useRef(false);
  const compositionPendingRef = useRef(false);
  const restorePendingRef = useRef(false);
  const flushDraftRef = useRef<(() => Promise<DraftFlushResult>) | null>(null);
  const navigationIntentRef = useRef(0);

  const [mobileTab, setMobileTab] = useState<MobileTab>('graph');
  const [showOutputDrawer, setShowOutputDrawer] = useState<boolean>(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  const [prosePreference, setProsePreference] = useState<ProseTypographyPreference>(
    readProseTypographyPreference
  );
  const [companionSwapped, setCompanionSwapped] = useState<boolean>(false);
  const [showInfoModal, setShowInfoModal] = useState<boolean>(false);
  const [showAiSettings, setShowAiSettings] = useState<boolean>(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createProjectPending, setCreateProjectPending] = useState(false);
  const [manuscriptDraftDirty, setManuscriptDraftDirty] = useState(false);
  const [restorePending, setRestorePending] = useState(false);
  const [pendingDurableSaveProjectIds, setPendingDurableSaveProjectIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isReviewModalOpen, setIsReviewModalOpen] = useState<boolean>(false);
  const [showSearchModal, setShowSearchModal] = useState<boolean>(false);
  const [showContextInspector, setShowContextInspector] = useState<boolean>(false);
  const [activeUnifiedProposal, setActiveUnifiedProposal] = useState<UnifiedProposal | null>(
    () =>
      initialProject.narrative?.unifiedProposals?.find(
        (p) => p.status === 'draft' || p.status === 'ready'
      ) ?? null
  );
  const [showUnifiedProposalModal, setShowUnifiedProposalModal] = useState<boolean>(false);
  const [unifiedProposalInitialTab, setUnifiedProposalInitialTab] = useState<
    'diff' | 'changemap' | 'locks' | 'receipts'
  >('diff');
  const [proposalTargetProjectId, setProposalTargetProjectId] = useState<string | null>(null);
  const proposalTargetProjectIdRef = useRef<string | null>(proposalTargetProjectId);
  useLayoutEffect(() => {
    proposalTargetProjectIdRef.current = proposalTargetProjectId;
  }, [proposalTargetProjectId]);
  const [requestedStudioSubView, setRequestedStudioSubView] = useState<{
    view: StudioSubView | 'story-lab';
    seq: number;
  } | null>(null);
  const [projectHubInitialView, setProjectHubInitialView] = useState<
    'projects' | 'multiverse' | 'recovery' | 'history'
  >('projects');
  const [companionCompareProjectId, setCompanionCompareProjectId] = useState<string>('');
  const [lastUndoProposal, setLastUndoProposal] = useState<UnifiedProposal | null>(null);
  const [statusNotification, setStatusNotification] = useState<string | null>(null);
  const [storageAlert, setStorageAlert] = useState<StorageConflictAlert | null>(null);

  useEffect(() => {
    if (workspaceMode === 'projects' || workspaceMode === 'import') return;
    if (workspaceMode === 'write' || workspaceMode === 'plan') {
      lastStableWorkspaceModeRef.current = workspaceMode;
    }
    writeBrowserWorkspacePreference(workspaceMode);
  }, [workspaceMode]);

  useEffect(() => {
    writeBrowserDisclosurePreference(disclosureMode);
  }, [disclosureMode]);

  useEffect(() => {
    writeBrowserCompanionState(companionState);
  }, [companionState]);

  useEffect(() => {
    writeProseTypographyPreference(prosePreference);
  }, [prosePreference]);

  useEffect(() => {
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const allowNavigation = useCallback((): boolean => {
    if (!draftDirtyRef.current && !restorePendingRef.current && !compositionPendingRef.current) {
      return true;
    }
    setStatusNotification(
      compositionPendingRef.current
        ? 'Finish text composition before changing workspaces.'
        : 'Save the open manuscript draft or wait for the restore before leaving this workspace.'
    );
    return false;
  }, []);

  const navigateWithFlush = useCallback((action: () => void | Promise<void>) => {
    const navigationIntent = ++navigationIntentRef.current;
    const originProjectId = activeProjectRef.current.id;
    void executeNavigationWithFlush(
      {
        isDraftDirty: () => draftDirtyRef.current,
        isRestorePending: () => restorePendingRef.current,
        isCompositionPending: () => compositionPendingRef.current,
        flushDraft: flushDraftRef.current,
        notify: setStatusNotification,
        isNavigationCurrent: () =>
          navigationIntent === navigationIntentRef.current &&
          activeProjectRef.current.id === originProjectId,
      },
      action
    );
  }, []);

  const navigateToSection = useCallback(
    (sectionId: string, afterNavigate?: () => void) => {
      navigateWithFlush(() => {
        const currentProject = activeProjectRef.current;
        const sectionExists = manuscriptSections(currentProject).some(
          (section) => section.id === sectionId
        );
        const currentProjection = buildReaderScopedProjection(
          currentProject,
          readerPerspectiveRef.current
        );
        const isRestricted =
          currentProjection.isReaderScoped || currentProjection.isWorldTimeFiltered;
        if (!sectionExists || (isRestricted && !currentProjection.permittedSectionIds.has(sectionId))) {
          setStatusNotification('That section is no longer available in the current reader scope.');
          return;
        }
        setFocusedSectionId(sectionId);
        setWorkspaceMode('write');
        afterNavigate?.();
      });
    },
    [navigateWithFlush]
  );

  const navigateToEntity = useCallback(
    (entityId: string) => {
      navigateWithFlush(() => {
        const currentProject = activeProjectRef.current;
        const entityExists = currentProject.snapshot.entities.some(
          (entity) => entity.id === entityId
        );
        const currentProjection = buildReaderScopedProjection(
          currentProject,
          readerPerspectiveRef.current
        );
        const isRestricted =
          currentProjection.isReaderScoped || currentProjection.isWorldTimeFiltered;
        if (!entityExists || (isRestricted && !currentProjection.permittedEntityIds.has(entityId))) {
          setStatusNotification('That entity is no longer available in the current reader scope.');
          return;
        }
        setSelectedEntityId(entityId);
        setRightPanelTab('inspector');
        setWorkspaceMode('world');
      });
    },
    [navigateWithFlush]
  );

  const providerHub = useProviderHubStatus();

  const openAiSettingsModal = useCallback(() => {
    if (
      shouldAllowNonDestructiveOverlay({
        isCompositionPending: () => compositionPendingRef.current,
        notify: setStatusNotification,
      })
    ) {
      setShowAiSettings(true);
    }
  }, []);

  const [stagedBatchPreview, setStagedBatchPreview] = useState<BatchEditProposalResult | null>(null);
  const [stagedDecisionDrafts, setStagedDecisionDrafts] = useState<Record<string, string>>({});
  const [storyBibleErrors, setStoryBibleErrors] = useState<
    Partial<Record<keyof StoryBibleFields, string>>
  >({});
  const [focusedStoryBibleField, setFocusedStoryBibleField] = useState<{
    field: keyof StoryBibleFields;
    seq: number;
  } | null>(null);

  const [inFlightTickets, setInFlightTickets] = useState<InFlightTicketsMap>({});
  const [cancelRequestedTicketKeys, setCancelRequestedTicketKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [aiTicketAuthority] = useState<AiTicketAuthority>(() =>
    createAiTicketAuthority((nextTickets) => {
      setInFlightTickets(nextTickets);
      setCancelRequestedTicketKeys((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Set(prev);
        for (const key of prev) {
          if (!(key in nextTickets)) {
            next.delete(key);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    })
  );
  const aiTicketAuthorityRef = useRef<AiTicketAuthority>(aiTicketAuthority);
  const [analysisErrors, setAnalysisErrors] = useState<Record<string, string | null>>({});
  const [clarificationErrors, setClarificationErrors] = useState<Record<string, string | null>>({});
  const [galleryErrors, setGalleryErrors] = useState<
    Record<string, Record<GenerationMode, string | null>>
  >({});
  const hasLocalEditsSinceMountRef = useRef<boolean>(false);

  useEffect(
    () => () => {
      aiTicketAuthorityRef.current?.invalidateAll();
    },
    []
  );

  const reviewButtonRef = useRef<HTMLButtonElement | null>(null);

  const activeProject = useMemo<CreativeProject>(() => {
    const refreshedArtifacts = refreshArtifactsCurrentness(project.artifacts, undoState.present);
    const nextUndoHistory = serializeUndoHistory(undoState);
    return {
      ...project,
      snapshot: undoState.present,
      artifacts: refreshedArtifacts,
      undoHistory: nextUndoHistory,
    };
  }, [project, undoState]);

  const activeProjectRef = useRef<CreativeProject>(activeProject);
  const undoStateRef = useRef<UndoRedoState>(undoState);
  const savedProjectsRef = useRef<CreativeProject[]>(savedProjects);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- Durable callbacks require a synchronous latest-project ref.
    activeProjectRef.current = activeProject;
    undoStateRef.current = undoState;
    savedProjectsRef.current = savedProjects;
  }, [activeProject, undoState, savedProjects]);

  const publishCurrentProject = useCallback((current: CreativeProject, undo: UndoRedoState) => {
    // eslint-disable-next-line react-hooks/immutability -- Publish ref-backed authority before React state so sequential callbacks see this commit.
    activeProjectRef.current = current;
    undoStateRef.current = undo;
    setProject(current);
    setUndoState(undo);
  }, []);

  const gateRef = useRef<() => 'pending' | 'ready' | 'unavailable' | 'blocked-read-error'>(
    () => 'pending'
  );
  const acceptReadStatusRef = useRef<(status: IndexedDbLoadStatus) => void>(
    () => {}
  );
  const cancelAutosaveRef = useRef<() => void>(() => {});

  const transientSetters = useMemo(
    () => ({
      setSelectedEntityId,
      setSelectedRelationshipId,
      setStoryBibleErrors,
      setAdoptArtifactId,
      setFocusedSectionId,
      setHistoryTarget,
      setResumedProposalReview,
    }),
    []
  );

  const durableActions = useDurableWorkspaceActions({
    activeProjectRef,
    undoStateRef,
    savedProjectsRef,
    hasLocalEditsSinceMountRef,
    draftDirtyRef,
    restorePendingRef,
    aiTicketAuthorityRef,
    publishCurrentProject,
    setSavedProjects,
    setProject,
    setManuscriptDraftDirty,
    setRestorePending,
    setCreateProjectPending,
    setCreateProjectOpen,
    setPendingDurableSaveProjectIds,
    setStorageAlert,
    storageAlert,
    setStatusNotification,
    setWorkspaceMode,
    allowNavigation,
    getHydrationGate: () => gateRef.current(),
    acceptReadStatus: (status) => acceptReadStatusRef.current(status),
    cancelAutosave: () => cancelAutosaveRef.current(),
    transientSetters,
  });

  const {
    saveQueueRef,
    canWriteWorkspace,
    resetProjectSaveState,
    getProjectSaveEpoch,
    isProjectSaveEpochCurrent,
    getWorkspaceSelectionEpoch,
    bumpWorkspaceSelectionEpoch,
    isWorkspaceSelectionEpochCurrent,
    selectProject,
    flushProjectDurably,
    handleReloadLatestFromStorage,
    handleForceOverwriteStorage,
    handleResetSampleProject,
    handleCreateNewProject,
    applyPostDeleteState,
    handleImportProjectJson,
    handleRestoreArchiveProjects,
  } = durableActions;

  const prevReaderModeRef = useRef(readerPerspectiveState.mode);
  useLayoutEffect(() => {
    if (prevReaderModeRef.current !== readerPerspectiveState.mode) {
      prevReaderModeRef.current = readerPerspectiveState.mode;
      bumpWorkspaceSelectionEpoch();
    }
  }, [bumpWorkspaceSelectionEpoch, readerPerspectiveState.mode]);

  const persistenceWorkspace = useMemo(
    () => ({
      read: () => ({
        project: activeProjectRef.current,
        undo: undoStateRef.current,
        projects: savedProjectsRef.current,
        edited: hasLocalEditsSinceMountRef.current,
        draftPending:
          draftDirtyRef.current || restorePendingRef.current || compositionPendingRef.current,
      }),
      publish: (next: {
        savedProjects: CreativeProject[];
        activeProject: CreativeProject;
        activeUndoState: UndoRedoState;
      }) => {
        savedProjectsRef.current = next.savedProjects;
        setSavedProjects(next.savedProjects);
        if (next.activeProject !== activeProjectRef.current || next.activeUndoState !== undoStateRef.current) {
          publishCurrentProject(next.activeProject, next.activeUndoState);
        }
      },
      initialize: (candidate: CreativeProject, options?: SerializedSaveOptions) =>
        saveQueueRef.current.enqueue(candidate, options),
    }),
    [publishCurrentProject, saveQueueRef]
  );

  const {
    gate: hydrationGate,
    getGate: getHydrationGate,
    acceptReadStatus,
    cancelAutosave,
  } = useProjectPersistence({
    project: activeProject,
    startup: initialData,
    workspace: persistenceWorkspace,
    persist: flushProjectDurably,
    alert: storageAlert,
    report: setStorageAlert,
  });
  useLayoutEffect(() => {
    gateRef.current = getHydrationGate;
    acceptReadStatusRef.current = acceptReadStatus;
    cancelAutosaveRef.current = cancelAutosave;
  }, [getHydrationGate, acceptReadStatus, cancelAutosave]);
  const hydrationSettled = hydrationGate === 'ready' || hydrationGate === 'unavailable';

  const aiPlanActions = useAiPlanActions({
    activeProject,
    activeProjectRef,
    undoStateRef,
    savedProjectsRef,
    hasLocalEditsSinceMountRef,
    aiTicketAuthorityRef,
    setProject,
    setUndoState,
    setSavedProjects,
    setShowOutputDrawer,
    setStatusNotification,
    setAnalysisErrors,
    setClarificationErrors,
    setGalleryErrors,
  });

  const narrativeActions = useNarrativeWorkflowActions({
    activeProject,
    activeProjectRef,
    undoStateRef,
    savedProjectsRef,
    hasLocalEditsSinceMountRef,
    aiTicketAuthorityRef,
    setProject,
    setUndoState,
    setStatusNotification,
    setStorageAlert,
    storageAlert,
    setWorkspaceMode,
    setIsReviewModalOpen,
    setAutoAnalysisCallsUsed,
    autoBackupEnabled,
    setAutoBackupEnabled,
    aiConfigured: aiPlanActions.aiConfigured,
    hydrationGate,
    getHydrationGate,
    allowNavigation,
    cancelAutosave,
    selectProject,
    flushProjectDurably,
  });

  const planHandlers = useCanonicalPlanHandlers({
    getActiveProject: () => activeProjectRef.current,
    getUndoState: () => undoStateRef.current,
    publishCurrentProject,
    markLocalEdits: () => {
      hasLocalEditsSinceMountRef.current = true;
    },
    setStoryBibleErrors,
    setStatusNotification,
    allowNavigation,
    navigateToPlan: () => setWorkspaceMode('plan'),
    navigateToWriteSection: (sectionId) => {
      setFocusedSectionId(sectionId);
      setWorkspaceMode('write');
    },
    setSelectedEntityId,
    setSelectedRelationshipId,
    setRightPanelTab,
    setMobileTab,
    setFocusedStoryBibleField,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    document.body.style.backgroundColor = isDarkMode ? '#151717' : '#f5f2ea';
  }, [isDarkMode]);

  useGlobalWorkspaceShortcuts({
    getActiveProject: useCallback(() => activeProjectRef.current, []),
    getUndoState: useCallback(() => undoStateRef.current, []),
    isDraftOrRestorePending: useCallback(
      () => draftDirtyRef.current || restorePendingRef.current,
      []
    ),
    onUndo: planHandlers.handleUndo,
    onRedo: planHandlers.handleRedo,
  });

  // Kept in App.tsx for startupAnalysisProviderBoundary contract check.
  const handleAnalyzeIdea = useCallback(async () => {
    const originProject = activeProjectRef.current;
    const providerInputs = buildStartupAnalysisProviderInputs(originProject);
    if (!providerInputs.ok) {
      setAnalysisErrors((prev) => ({ ...prev, [originProject.id]: providerInputs.reason }));
      setClarificationErrors((prev) => ({ ...prev, [originProject.id]: providerInputs.reason }));
      setStatusNotification(providerInputs.reason);
      return;
    }
    if (providerInputs.warning) setStatusNotification(providerInputs.warning);
    const trimmed = providerInputs.prompt.trim();
    if (!trimmed) return;

    const lengthCheck = validateEffectivePromptLength(trimmed, MAX_PROMPT_CHARS);
    if (!lengthCheck.ok) {
      const msg = lengthCheck.error ?? 'Prompt exceeds character limit.';
      setAnalysisErrors((prev) => ({ ...prev, [originProject.id]: msg }));
      setStatusNotification(msg);
      return;
    }

    await runAsyncAnalysisSlot({
      authority: aiTicketAuthorityRef.current,
      originProject,
      getState: () => ({
        activeProject: activeProjectRef.current,
        activeUndoState: undoStateRef.current,
        savedProjects: savedProjectsRef.current,
      }),
      commitState: (applied) => {
        activeProjectRef.current = applied.activeProject;
        undoStateRef.current = applied.activeUndoState;
        savedProjectsRef.current = applied.savedProjects;
        setProject(applied.activeProject);
        setUndoState(applied.activeUndoState);
        setSavedProjects(applied.savedProjects);
      },
      analyzeGraph: (signal) =>
        analyzePromptToBeliefGraph(providerInputs.prompt, providerInputs.mode, signal),
      fetchClarifications: (signal) =>
        generateClarifications(
          providerInputs.prompt,
          providerInputs.askedQuestions,
          providerInputs.mode,
          signal,
          providerInputs.confirmedFacts
        ),
      onStart: () => {
        setAnalysisErrors((prev) => ({ ...prev, [originProject.id]: null }));
        setClarificationErrors((prev) => ({ ...prev, [originProject.id]: null }));
      },
      onAnalysisError: (projectId, err) => {
        const message = getReadableErrorMessage(
          err,
          'Could not reach AI analysis service; local plan preserved.'
        );
        setAnalysisErrors((prev) => ({
          ...prev,
          [projectId]: message,
        }));
        setStatusNotification(message);
      },
      onClarificationError: (projectId, err) => {
        setClarificationErrors((prev) => ({
          ...prev,
          [projectId]: getReadableErrorMessage(
            err,
            'Could not fetch new AI questions; existing decisions preserved.'
          ),
        }));
      },
      onRebased: () => {
        setStatusNotification(
          'Rebased AI analysis onto your latest edits without overwriting confirmed changes.'
        );
      },
      label: 'Reanalyze Prompt with AI',
      summary: 'Merged AI analysis while preserving confirmed user decisions.',
    });
  }, []);

  // Kept in App.tsx for releaseQualification contract check.
  const handleSwitchProject = (projectId: string, afterSwitch?: () => void) => {
    navigateWithFlush(() => {
      const current = activeProjectRef.current;
      if (projectId === current.id) {
        afterSwitch?.();
        return;
      }

      const switchRes = prepareProjectSwitch({
        currentProject: current,
        savedProjects: savedProjectsRef.current,
        targetProjectId: projectId,
      });
      if (!switchRes.targetProject) return;

      cancelAutosave();
      const nextTarget = switchRes.targetProject;
      const nextUndo = createUndoRedoState(
        nextTarget.snapshot,
        nextTarget.revisions,
        nextTarget.undoHistory
      );
      savedProjectsRef.current = switchRes.savedProjects;
      setSavedProjects(switchRes.savedProjects);
      selectProject(nextTarget, nextUndo);
      if (readerPerspectiveRef.current.mode === 'reader') {
        const nextReaderState = resetReaderBoundaryForProject(
          nextTarget,
          readerPerspectiveRef.current
        );
        readerPerspectiveRef.current = nextReaderState;
        setReaderPerspectiveState(nextReaderState);
      }
      if (getHydrationGate() !== 'blocked-read-error') {
        setStorageAlert(null);
      }

      if (switchRes.projectToFlush && canWriteWorkspace()) {
        void flushProjectDurably(switchRes.projectToFlush, {
          expectedPersistedRevision: switchRes.projectToFlush.persistedRevision,
        });
      }
      afterSwitch?.();
    });
  };

  // Kept in App.tsx for storageLifecycle contract check.
  const handleDeleteProject = (projectId: string) => {
    navigateWithFlush(() => {
      if (activeProjectRef.current.id === projectId) cancelAutosave();
      resetProjectSaveState(projectId);
      aiTicketAuthorityRef.current?.invalidateProject(projectId);
      void deleteProjectCompletely(projectId).then((delRes) => {
        applyPostDeleteState(projectId, delRes);
      });
    });
  };

  const selectedEntity = useMemo(() => {
    if (!selectedEntityId) return null;
    return (
      snapshot.entities.find((e) => e.id === selectedEntityId || e.name === selectedEntityId) ??
      null
    );
  }, [snapshot.entities, selectedEntityId]);

  const selectedRelationship = useMemo(() => {
    if (!selectedRelationshipId) return null;
    return snapshot.relationships.find((r) => r.id === selectedRelationshipId) ?? null;
  }, [snapshot.relationships, selectedRelationshipId]);

  const consistencyIssues = useMemo(() => evaluateProjectConsistency(snapshot), [snapshot]);
  const readerProjection = useMemo(
    () => buildReaderScopedProjection(activeProject, readerPerspectiveState),
    [activeProject, readerPerspectiveState]
  );
  const visibleSelectedEntity = readerProjection.isReaderScoped
    ? readerProjection.permittedEntities.find((entity) => entity.id === selectedEntityId || entity.name === selectedEntityId) ?? null
    : selectedEntity;
  const visibleSelectedRelationship = readerProjection.isReaderScoped
    ? readerProjection.permittedRelationships.find((relationship) => relationship.id === selectedRelationshipId) ?? null
    : selectedRelationship;
  const relationshipProjection = useMemo(
    () =>
      projectRelationships(
        readerProjection.isReaderScoped || readerProjection.isWorldTimeFiltered
          ? {
              ...snapshot,
              entities: readerProjection.permittedEntities,
              relationships: readerProjection.permittedRelationships,
            }
          : snapshot
      ),
    [snapshot, readerProjection]
  );
  const studioScopedProject = useMemo<CreativeProject>(
    () => buildReaderScopedProjectView(activeProject, readerProjection),
    [activeProject, readerProjection]
  );
  const readerScopedPinStrip = readerProjection.isReaderScoped || readerProjection.isWorldTimeFiltered;
  const displayedConsistencyIssues = useMemo(
    () => evaluateProjectConsistency(readerProjection.isReaderScoped ? studioScopedProject.snapshot : snapshot),
    [readerProjection.isReaderScoped, snapshot, studioScopedProject.snapshot]
  );
  const visiblePinnedElements = readerScopedPinStrip
    ? studioScopedProject.narrative?.pinnedElements ?? []
    : activeProject.narrative?.pinnedElements ?? [];
  const readerTimelineAllowedSectionIds = useMemo(() => {
    const allowed = new Set(readerProjection.permittedSectionIds);
    if (readerProjection.isReaderScoped && readerProjection.state.readerCutoffCharOffset !== null) {
      if (readerProjection.state.readerCutoffSectionId) {
        allowed.delete(readerProjection.state.readerCutoffSectionId);
      }
    }
    return allowed;
  }, [readerProjection]);
  const resetReaderBoundary = useCallback(() => {
    setReaderPerspectiveState(DEFAULT_READER_PERSPECTIVE_STATE);
  }, []);

  const latestStoryArtifact = useMemo(
    () => activeProject.artifacts.find((a) => a.mode === 'story' && a.storyText),
    [activeProject.artifacts]
  );
  const latestImageArtifact = useMemo(
    () => activeProject.artifacts.find((a) => a.mode === 'image' && a.images && a.images.length > 0),
    [activeProject.artifacts]
  );
  const isCurrentOutputOutdated = useMemo(() => {
    const activeArt = mode === 'story' ? latestStoryArtifact : latestImageArtifact;
    return Boolean(activeArt?.isOutdated);
  }, [mode, latestStoryArtifact, latestImageArtifact]);

  const isGraphLoading = isProjectActionLoading(inFlightTickets, activeProject.id, 'analyze');
  const isClarificationsLoading =
    isGraphLoading || isProjectActionLoading(inFlightTickets, activeProject.id, 'clarify');
  const isBatchLoading = isProjectActionLoading(inFlightTickets, activeProject.id, 'batch');
  const isGenerating = isProjectActionLoading(inFlightTickets, activeProject.id, 'generate');
  const isPolishingPrompt = isProjectActionLoading(inFlightTickets, activeProject.id, 'polish');

  useEffect(() => {
    persistOperationCenterHistory(recordedOperations);
  }, [recordedOperations]);

  const handleReportOperation = useCallback((op: OperationReportPayload) => {
    const now = Date.now();
    setRecordedOperations((prev) => {
      const existing = prev.find((item) => item.id === op.id && item.projectId === op.projectId);
      const nextRecord = mergeReportedOperationActivity(op, existing, now);
      return [nextRecord, ...prev.filter((item) => item.id !== op.id || item.projectId !== op.projectId)].slice(0, 30);
    });
  }, []);

  const handleDismissOperation = useCallback((operationId: string) => {
    setRecordedOperations((prev) => prev.filter((item) => item.id !== operationId));
  }, []);

  const handleRecordProjectActivity = useCallback((activity: ProjectActivityPayload) => {
    appendProjectLocalActivity({
      projectId: activity.projectId,
      eventType: 'backup-created',
      summary: activity.summary,
      revision: activity.revision,
    });
  }, []);

  const ticketOperations = useMemo(
    () =>
      deriveTicketOperationActivities(
        inFlightTickets,
        activeProject.id,
        activeProject.revision,
        new Map(),
        cancelRequestedTicketKeys,
        0
      ),
    [inFlightTickets, activeProject.id, activeProject.revision, cancelRequestedTicketKeys]
  );

  const activeOperations = useMemo(() => {
    const projectRecorded = recordedOperations.filter(
      (op) =>
        op.projectId === activeProject.id &&
        (op.phase === 'running' ||
          op.phase === 'waiting' ||
          op.phase === 'interrupted' ||
          op.phase === 'uncertain' ||
          op.phase === 'failed')
    );
    return filterOperationsForReaderScope(
      [...ticketOperations, ...projectRecorded],
      readerPerspectiveState.mode === 'reader'
    );
  }, [ticketOperations, recordedOperations, activeProject.id, readerPerspectiveState.mode]);

  const allOperationHistory = useMemo(
    () =>
      filterOperationsForReaderScope(
        [...ticketOperations, ...recordedOperations],
        readerPerspectiveState.mode === 'reader'
      ),
    [ticketOperations, recordedOperations, readerPerspectiveState.mode]
  );

  const handleCancelActiveOperation = useCallback(
    (operationId: string) => {
      const authority = aiTicketAuthorityRef.current;
      if (!authority || !cancelOperationTicket(authority, operationId, activeProjectRef.current.id)) {
        setStatusNotification('That AI operation is no longer active.');
        return;
      }
      setCancelRequestedTicketKeys((prev) => {
        const next = new Set(prev);
        next.delete(operationId);
        return next;
      });
      setStatusNotification('Cancel requested for active AI operation.');
    },
    []
  );

  const analysisError = analysisErrors[activeProject.id] ?? null;
  const clarificationError = clarificationErrors[activeProject.id] ?? null;
  const currentGalleryError = galleryErrors[activeProject.id]?.[mode] ?? null;

  const contentExports = useMemo(() => buildContentExportEntries(activeProject), [activeProject]);

  const exportManuscript = () => {
    void triggerManuscriptMarkdownDownload(activeProject).catch((cause) =>
      setStatusNotification(cause instanceof Error ? cause.message : 'Manuscript export failed.')
    );
  };
  const exportManuscriptText = () => {
    void triggerManuscriptTextDownload(activeProject).catch((cause) =>
      setStatusNotification(cause instanceof Error ? cause.message : 'Manuscript export failed.')
    );
  };
  const exportManuscriptDocx = () => {
    void triggerManuscriptDocxDownload(activeProject).catch((cause) =>
      setStatusNotification(cause instanceof Error ? cause.message : 'DOCX export failed.')
    );
  };

  const exportContent = (id: string) => {
    const entry = contentExports.find((item) => item.id === id);
    if (!entry) return;
    void import('./lib/narrative/recovery/contentExport')
      .then(({ projectContentExport }) => {
        const file = projectContentExport(activeProject, entry.selection);
        downloadTextFile(file.name, file.text, file.mediaType);
      })
      .catch((cause) => {
        setStatusNotification(
          cause instanceof Error ? cause.message : 'Selected content could not be exported.'
        );
      });
  };

  const exportContentBundle = async (ids: string[]) => {
    try {
      const selections = ids
        .map((id) => contentExports.find((item) => item.id === id))
        .filter((entry): entry is typeof contentExports[number] => Boolean(entry))
        .map((entry) => entry.selection);
      const { projectContentBundle } = await import('./lib/narrative/recovery/bundleExporter');
      const bundle = await projectContentBundle(activeProject, selections);
      downloadBinaryFile(bundle.name, bundle.bytes, 'application/zip');
    } catch (cause) {
      setStatusNotification(
        cause instanceof Error ? cause.message : 'Selected content bundle could not be exported.'
      );
    }
  };

  const openPlan = (
    panel: RightPanelTab,
    target?: 'revision-history' | 'project-management' | 'export-content'
  ) => {
    navigateWithFlush(() => {
      setRightPanelTab(panel);
      setMobileTab('inspector');
      if (target) setHistoryTarget((previous) => ({ id: target, sequence: (previous?.sequence ?? 0) + 1 }));
      setWorkspaceMode('plan');
    });
  };

  const handleSelectHeaderSection = (section: WorkspaceSection) => {
    navigateWithFlush(() => {
      setWorkspaceMode('plan');
      if (section === 'story-bible') {
        setRightPanelTab('story-bible');
        setMobileTab('inspector');
      } else if (section === 'history') {
        setRightPanelTab('history');
        setMobileTab('inspector');
        setHistoryTarget((previous) => ({ id: 'revision-history', sequence: (previous?.sequence ?? 0) + 1 }));
      } else if (section === 'output') {
        setShowOutputDrawer(true);
        setMobileTab('output');
      } else {
        setRightPanelTab('inspector');
        setMobileTab('graph');
      }
    });
  };

  const pendingDecisions = useMemo(
    () => snapshot.decisions.filter((d) => d.status === 'pending'),
    [snapshot.decisions]
  );
  const pendingDecisionCount = pendingDecisions.length;

  const reviewDiffModel = useMemo(
    () =>
      buildReviewDiffModel({
        project: activeProject,
        draftDecisionValues: stagedDecisionDrafts,
        stagedBatch: stagedBatchPreview,
        polishProposal: aiPlanActions.activePolishProposal,
      }),
    [activeProject, stagedDecisionDrafts, stagedBatchPreview, aiPlanActions.activePolishProposal]
  );

  const closeReviewModal = useCallback(() => {
    setIsReviewModalOpen(false);
    requestAnimationFrame(() => {
      reviewButtonRef.current?.focus();
    });
  }, []);

  const savePresentation = getSavePresentation({
    restoring: restorePending,
    draftDirty: manuscriptDraftDirty,
    savePending: pendingDurableSaveProjectIds.has(activeProject.id) || createProjectPending,
    projectPersisted: activeProject.persistedRevision === activeProject.revision,
    storageState:
      storageAlert?.projectId === activeProject.id
        ? storageAlert.type === 'conflict'
          ? 'conflict'
          : 'failed'
        : null,
  });

  const guardAuthorWorkspaceWrite = useCallback(() => {
    const guard = guardActionUnderReaderScope('author-workspace-write', readerPerspectiveState);
    if (!guard.allowed) {
      setStatusNotification(guard.reason ?? 'Switch to Author Perspective before saving author workspace changes.');
      return false;
    }
    return true;
  }, [readerPerspectiveState]);

  const guardProjectExport = useCallback((action: () => void) => {
    const guard = guardActionUnderReaderScope('project-export', readerPerspectiveState);
    if (!guard.allowed) {
      setStatusNotification(guard.reason ?? 'Switch to Author Perspective before exporting project data.');
      return;
    }
    action();
  }, [readerPerspectiveState]);

  const handleSaveCreativeData = useCallback(
    (
      updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1],
      notices?: MetadataPersistenceNotices
    ): false | Promise<boolean> => {
      return executeMetadataPersistence({
        guardAuthorWrite: guardAuthorWorkspaceWrite,
        canWriteWorkspace,
        getCurrentProject: () => activeProjectRef.current,
        buildUpdatedProject: (current) => applyCreativeWorkspaceMetadataToProject(current, updates),
        onStageInMemory: (updatedProject) => {
          hasLocalEditsSinceMountRef.current = true;
          publishCurrentProject(updatedProject, undoStateRef.current);
          const nextSaved = upsertProjectInSavedList(savedProjectsRef.current, updatedProject);
          savedProjectsRef.current = nextSaved;
          setSavedProjects(nextSaved);
        },
        persistDurably: (updatedProject, options) =>
          flushProjectDurably(updatedProject, options),
        isSaveEpochCurrent: (projectId, capturedEpoch) =>
          isProjectSaveEpochCurrent(projectId, capturedEpoch),
        getSaveEpoch: (projectId) => getProjectSaveEpoch(projectId),
        setStatusNotification,
        blockedStorageMessage:
          'Storage is not ready. Your workspace change was not saved; retry storage or export a backup before continuing.',
        notices: {
          pendingNotice: notices?.pendingNotice,
          persistedNotice: notices?.persistedNotice,
          failureFallbackNotice:
            notices?.failureFallbackNotice ??
            'Durable storage write failed; changes remain in memory until you retry storage or export a backup.',
        },
      });
    },
    [
      canWriteWorkspace,
      flushProjectDurably,
      getProjectSaveEpoch,
      guardAuthorWorkspaceWrite,
      isProjectSaveEpochCurrent,
      publishCurrentProject,
    ]
  );

  const handleInspectCitation = useCallback((anchor: CitationAnchorInput) => {
    setCompanionCitationAnchor(anchor);
    setInspectorCitationFocus(anchor);
    setCompanionState((prev) => ({
      ...prev,
      kind: 'citation',
    }));
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setShowContextInspector(true);
    }
  }, []);

  const handleSaveProposalDraft = useCallback(
    (
      draftProposal: UnifiedProposal,
      notices?: MetadataPersistenceNotices
    ): false | Promise<boolean> => {
      if (!guardAuthorWorkspaceWrite()) return false;
      if (!canWriteWorkspace()) {
        setStatusNotification('Storage is not ready. The proposal draft was not saved. Retry storage before continuing.');
        return false;
      }
      const current = activeProjectRef.current;
      const existingList = current.narrative?.unifiedProposals ?? [];
      if (
        !existingList.some((item) => item.id === draftProposal.id) &&
        existingList.length >= MAX_SAVED_PROPOSAL_DRAFTS
      ) {
        setStatusNotification('The 20 saved proposal slots are full. Remove a saved proposal before adding another.');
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
        persistDurably: (updatedProject, options) =>
          flushProjectDurably(updatedProject, options),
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
      canWriteWorkspace,
      flushProjectDurably,
      getProjectSaveEpoch,
      guardAuthorWorkspaceWrite,
      isProjectSaveEpochCurrent,
      publishCurrentProject,
    ]
  );

  const handleDeleteProposalDraft = useCallback(
    (
      proposalId: string,
      notices?: MetadataPersistenceNotices
    ): false | Promise<boolean> => {
      if (!guardAuthorWorkspaceWrite()) return false;
      if (!canWriteWorkspace()) {
        setStatusNotification('Storage is not ready. Wait or retry storage before removing a proposal draft.');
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
        setActiveUnifiedProposal((prev) => (prev?.id === proposalId ? nextList[0] ?? null : prev));
      }
      return ok;
    },
    [canWriteWorkspace, guardAuthorWorkspaceWrite, handleSaveCreativeData]
  );

  const handleClearRevertedProposalReceipts = useCallback(
    (notices?: MetadataPersistenceNotices): false | Promise<boolean> => {
      if (!guardAuthorWorkspaceWrite()) return false;
      if (!canWriteWorkspace()) {
        setStatusNotification('Storage is not ready. Wait or retry storage before clearing reverted proposal receipts.');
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
    [canWriteWorkspace, guardAuthorWorkspaceWrite, handleSaveCreativeData]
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
    [handleSaveProposalDraft]
  );

  const proposalModalProject = useMemo(() => {
    return resolveProposalModalProject(proposalTargetProjectId, activeProject, savedProjects);
  }, [proposalTargetProjectId, savedProjects, activeProject]);

  const attachReceiptToCommittedProject = useCallback(
    (
      project: CreativeProject,
      appliedProposal: UnifiedProposal,
      inverseProposal: UnifiedProposal
    ): CreativeProject => {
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
    },
    []
  );

  const handleApplyUnifiedProposal = useCallback(
    async (proposal: UnifiedProposal): Promise<{ ok: boolean; message?: string }> => {
      if (!guardAuthorWorkspaceWrite()) {
        return { ok: false, message: 'Switch to Author Perspective before applying proposals.' };
      }
      const originTargetId = proposalTargetProjectIdRef.current;
      const targetId = originTargetId ?? activeProjectRef.current.id;
      const isActiveAtStart = targetId === activeProjectRef.current.id;
      const target = isActiveAtStart
        ? activeProjectRef.current
        : savedProjectsRef.current.find((p) => p.id === targetId);
      if (!target) return { ok: false, message: 'Target project not found.' };
      if (!canWriteWorkspace()) {
        const msg = 'Workspace storage is blocked. Export a backup before applying proposals.';
        setStatusNotification(msg);
        return { ok: false, message: msg };
      }
      const cap = evaluateProposalReceiptCapacity(target.narrative?.appliedProposalReceipts ?? [], proposal);
      if (!cap.allowed) {
        const msg = cap.message ?? 'The 60 saved proposal receipts are full. Export a backup before applying another proposal.';
        setStatusNotification(msg);
        return { ok: false, message: msg };
      }
      const baseUndo = isActiveAtStart ? undoStateRef.current : createUndoRedoState(target.snapshot);
      const prepared = prepareUnifiedProposalAtomicCommit(target, baseUndo, proposal);
      if (!prepared.ok) return { ok: false, message: prepared.message };
      const nextProj = attachReceiptToCommittedProject(prepared.project, prepared.appliedProposal, prepared.inverseProposal);
      const saveEpoch = getProjectSaveEpoch(target.id);
      const selEpoch = getWorkspaceSelectionEpoch();
      const saveResult = await flushProjectDurably(nextProj, {
        expectedPersistedRevision: target.persistedRevision,
        intentId: prepared.intentId,
        selectProject: false,
        skipAutoReconcile: true,
      });
      if (!saveResult.saved) {
        const msg = saveResult.error ?? 'Durable save failed; canonical state was not modified.';
        setStatusNotification(msg);
        return { ok: false, message: msg };
      }
      const committed = saveResult.storedProject ?? {
        ...nextProj,
        persistedRevision: saveResult.persistedRevision ?? nextProj.revision,
      };
      const pub = resolveLateProposalCommitPublication({
        originProject: target,
        committedProject: committed,
        currentActiveProject: activeProjectRef.current,
        currentSavedProjects: savedProjectsRef.current,
        saveEpochCurrent: isProjectSaveEpochCurrent(target.id, saveEpoch),
        selectionEpochCurrent: isWorkspaceSelectionEpochCurrent(selEpoch),
        canMutateCurrent: readerPerspectiveRef.current.mode !== 'reader',
        originTargetProjectId: originTargetId,
        currentTargetProjectId: proposalTargetProjectIdRef.current,
      });
      if (pub.shouldUpdateSavedList) {
        savedProjectsRef.current = pub.nextSavedProjects;
        setSavedProjects(pub.nextSavedProjects);
      }
      if (pub.shouldPublishModalProposal) setActiveUnifiedProposal(prepared.appliedProposal);
      if (!pub.shouldPublishActive) {
        if (pub.staleReason === 'deleted' || pub.staleReason === 'epoch-mismatch') {
          const msg = `Proposal "${proposal.title}" finished after project "${target.name}" was reset or deleted; active workspace was not modified.`;
          setStatusNotification(msg);
          return { ok: false, message: msg };
        }
        const msg = `Applied proposal "${proposal.title}" durably to "${committed.name}" (Revision #${committed.revision}) without overwriting your newer active workspace state.`;
        setStatusNotification(msg);
        return { ok: true, message: msg };
      }
      hasLocalEditsSinceMountRef.current = true;
      publishCurrentProject(committed, prepared.undoHistory);
      setCachedProjectSelection(committed.id);
      setLastUndoProposal(prepared.inverseProposal);
      setActiveUnifiedProposal(prepared.appliedProposal);
      setStatusNotification(
        `Applied proposal "${proposal.title}" atomically to "${committed.name}" (Revision #${committed.revision}).`
      );
      return {
        ok: true,
        message: `Applied "${proposal.title}" to "${committed.name}" at Revision #${committed.revision}.`,
      };
    },
    [
      attachReceiptToCommittedProject,
      canWriteWorkspace,
      flushProjectDurably,
      getProjectSaveEpoch,
      getWorkspaceSelectionEpoch,
      guardAuthorWorkspaceWrite,
      isProjectSaveEpochCurrent,
      isWorkspaceSelectionEpochCurrent,
      publishCurrentProject,
    ]
  );

  const handleSaveAsAlternativeProject = useCallback(
    async (
      sourceProject: CreativeProject,
      newName: string,
      options?: {
        stagedProposal?: UnifiedProposal | null;
        originSandbox?: StoryLabSandbox | null;
      }
    ): Promise<{
      ok: boolean;
      error?: string;
      alternativeProjectId?: string;
      alternativeProjectName?: string;
    }> => {
      if (!canWriteWorkspace()) {
        return {
          ok: false,
          error: 'Workspace storage is not ready or is blocked. Wait before creating an Alternative Project.',
        };
      }
      const cloned = cloneProjectAsIndependentAlternative(sourceProject, {
        newName,
        stagedProposal: options?.stagedProposal ?? null,
        originSandbox: options?.originSandbox ?? null,
        existingProjects: savedProjectsRef.current,
        readerState: readerPerspectiveState,
      });
      if (!cloned.ok) {
        return { ok: false, error: cloned.error || 'Could not clone Alternative Project.' };
      }
      if (cloned.idempotentHit) {
        return {
          ok: true,
          alternativeProjectId: cloned.project.id,
          alternativeProjectName: cloned.project.name,
        };
      }
      // Durable create-only write: expectedBaseProject=null & selectProject=false (NEVER auto-switches!)
      const saveResult = await flushProjectDurably(cloned.project, {
        expectedBaseProject: null,
        selectProject: false,
        intentId: cloned.project.narrative?.alternativeLineage?.idempotencyKey,
      });
      if (!saveResult.saved) {
        return {
          ok: false,
          error:
            saveResult.error ||
            'Durable storage write failed for Alternative Project; original project remains untouched.',
        };
      }
      const persistedAlt = saveResult.storedProject ?? {
        ...cloned.project,
        persistedRevision: saveResult.persistedRevision ?? cloned.project.revision,
      };
      const nextSaved = [
        persistedAlt,
        ...savedProjectsRef.current.filter((p) => p.id !== persistedAlt.id),
      ];
      savedProjectsRef.current = nextSaved;
      setSavedProjects(nextSaved);
      setStatusNotification(
        `Created independent Alternative Project "${persistedAlt.name}". Current project "${activeProjectRef.current.name}" remains active.`
      );
      return {
        ok: true,
        alternativeProjectId: persistedAlt.id,
        alternativeProjectName: persistedAlt.name,
      };
    },
    [canWriteWorkspace, flushProjectDurably, readerPerspectiveState]
  );

  const handleExploreSaltLedgerSample = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    projectName?: string;
  }> => {
    if (!canWriteWorkspace()) {
      return {
        ok: false,
        error: 'Workspace storage is not ready or is blocked. Wait before creating the sample project.',
      };
    }
    const existingIds = new Set(savedProjectsRef.current.map((p) => p.id));
    const sampleProject = await createSaltLedgerSampleProject(existingIds);
    const saveResult = await flushProjectDurably(sampleProject, {
      expectedBaseProject: null,
    });
    if (!saveResult.saved) {
      return {
        ok: false,
        error: saveResult.error || 'Could not save optional sample project durably.',
      };
    }
    const persisted = saveResult.storedProject ?? {
      ...sampleProject,
      persistedRevision: saveResult.persistedRevision ?? sampleProject.revision,
    };
    const nextSaved = [
      persisted,
      ...savedProjectsRef.current.filter((p) => p.id !== persisted.id),
    ];
    savedProjectsRef.current = nextSaved;
    setSavedProjects(nextSaved);
    const nextUndo = createUndoRedoState(persisted.snapshot, persisted.revisions, persisted.undoHistory);
    selectProject(persisted, nextUndo);
    setFocusedSectionId(manuscriptSections(persisted)[0]?.id);
    setWorkspaceMode('write');
    appendProjectLocalActivity({
      projectId: persisted.id,
      eventType: 'sample-opened',
      summary: 'Opened optional sample story (The Salt Ledger / Tuz Defteri)',
      revision: persisted.revision,
    });
    setStatusNotification(
      `Opened optional sample project "${persisted.name}". Your existing projects were not modified.`
    );
    return { ok: true, projectName: persisted.name };
  }, [canWriteWorkspace, flushProjectDurably, selectProject]);

  const handleRestoreVerifiedProjectCopy = useCallback(
    async (
      sourceRestoredProject: CreativeProject,
      label: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!canWriteWorkspace()) {
        return {
          ok: false,
          error: 'Workspace storage is not ready or is blocked. Wait before restoring.',
        };
      }
      const remapped = prepareFullFidelityRestoreCopy(
        sourceRestoredProject,
        new Set(savedProjectsRef.current.map((p) => p.id))
      );
      const saveResult = await flushProjectDurably(remapped, {
        expectedBaseProject: null,
        selectProject: false,
      });
      if (!saveResult.saved) {
        return {
          ok: false,
          error: saveResult.error || 'Could not persist restored project copy durably.',
        };
      }
      const persisted = saveResult.storedProject ?? {
        ...remapped,
        persistedRevision: saveResult.persistedRevision ?? remapped.revision,
      };
      const nextSaved = [
        persisted,
        ...savedProjectsRef.current.filter((p) => p.id !== persisted.id),
      ];
      savedProjectsRef.current = nextSaved;
      setSavedProjects(nextSaved);
      appendProjectLocalActivity({
        projectId: persisted.id,
        eventType: 'restore-copy',
        summary: `Restored full-fidelity copy from ${label}`,
        revision: persisted.revision,
      });
      setStatusNotification(
        `Restored "${persisted.name}" as an independent copy without altering "${activeProjectRef.current.name}".`
      );
      return { ok: true };
    },
    [canWriteWorkspace, flushProjectDurably]
  );

  const handleApplyWorkspacePreset = useCallback(
    (presetId: string) => {
      const preset = BUILTIN_WORKSPACE_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      navigateWithFlush(() => {
        setWorkspaceMode(preset.primaryMode);
        setDisclosureMode(preset.disclosureMode);
        setCompanionState((prev) => ({
          ...prev,
          kind: preset.companionKind,
        }));
        setStatusNotification(`Applied Workspace Preset: ${preset.name}.`);
      });
    },
    [navigateWithFlush]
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
        setStatusNotification('The 12 story pin slots are full. Remove a pin before adding another.');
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
    [handleSaveCreativeData]
  );

  const handleSaveCreativeLocks = useCallback(
    (locks: CreativeLock[], notices?: MetadataPersistenceNotices) =>
      handleSaveCreativeData({ creativeLocks: locks }, notices),
    [handleSaveCreativeData]
  );

  const handleExplorePassageInStudio = useCallback(
    (payload: {
      sectionId: string;
      sectionTitle: string;
      startOffset: number;
      endOffset: number;
      selectedText: string;
      initialGoal?: string;
    }) => {
      navigateWithFlush(() => {
        const current = activeProjectRef.current;
        if (!manuscriptSections(current).some((section) => section.id === payload.sectionId)) return;
        const newSession = createCreativeSession(current, {
          title: `Scene Explore: ${payload.sectionTitle}`,
          mode: 'discover',
          scope: { kind: 'section', sectionIds: [payload.sectionId], entityIds: [] },
          goal: payload.initialGoal || `Brainstorm directions for "${payload.sectionTitle}"`,
          compassSummary: payload.selectedText ? `Excerpt anchor: "${payload.selectedText.slice(0, 140)}"` : undefined,
        });
        const existing = current.narrative?.creativeSessions ?? [];
        if (!handleSaveCreativeData({ creativeSessions: [newSession, ...existing] })) return;
        setActiveStudioSessionId(newSession.id);
        setWorkspaceMode('studio');
      });
    },
    [handleSaveCreativeData, navigateWithFlush]
  );

  const handleTurnQaInsightIntoStudio = useCallback(
    (payload: {
      question: string;
      answer: string;
      suggestedDirection: string;
      citedSourceIds: string[];
    }) => {
      navigateWithFlush(() => {
        const current = activeProjectRef.current;
        const newSession = createCreativeSession(current, {
          title: `Q&A Seed: ${payload.question.slice(0, 42)}`,
          mode: 'discover',
          goal: payload.suggestedDirection,
          compassSummary: `Grounded in Q&A (${payload.citedSourceIds.length} citations): ${payload.answer.slice(0, 160)}`,
        });
        const existing = current.narrative?.creativeSessions ?? [];
        if (!handleSaveCreativeData({ creativeSessions: [newSession, ...existing] })) return;
        setActiveStudioSessionId(newSession.id);
        setWorkspaceMode('studio');
      });
    },
    [handleSaveCreativeData, navigateWithFlush]
  );

  const handleTurnQaInsightIntoDevelop = useCallback(
    (payload: {
      question: string;
      answer: string;
      suggestedDirection: string;
      citedSourceIds: string[];
    }) => {
      navigateWithFlush(() => {
        const current = activeProjectRef.current;
        const currentProjection = buildReaderScopedProjection(current, readerPerspectiveRef.current);
        const isRestricted = currentProjection.isReaderScoped || currentProjection.isWorldTimeFiltered;
        const citedSection = manuscriptSections(current).find(
          (section) => payload.citedSourceIds.includes(section.id) &&
            (!isRestricted || currentProjection.permittedSectionIds.has(section.id))
        );
        if (citedSection) setFocusedSectionId(citedSection.id);
        setWorkspaceMode('develop');
      });
    },
    [navigateWithFlush]
  );

  const rawResumeBreadcrumb = useMemo<WorkspaceResumeBreadcrumb | null>(
    () => readBrowserResumeBreadcrumb(activeProject.id),
    [activeProject.id]
  );
  const resumeValidation = useMemo(
    () =>
      validateResumeBreadcrumbAgainstProject(rawResumeBreadcrumb, {
        id: activeProject.id,
        sectionIds: new Set(manuscriptSections(activeProject).map((s) => s.id)),
        entityIds: new Set(
          activeProject.snapshot.entities
            .map((e) => e.id)
            .filter((id): id is string => Boolean(id))
        ),
        sessionIds: new Set((activeProject.narrative?.creativeSessions ?? []).map((s) => s.id)),
        sandboxIds: new Set((activeProject.narrative?.storyLabSandboxes ?? []).map((s) => s.id)),
      }),
    [rawResumeBreadcrumb, activeProject]
  );
  const resumeBreadcrumb = resumeValidation.resolved;

  useEffect(() => {
    if (workspaceMode === 'projects' || workspaceMode === 'import') return;
    const secTitle = manuscriptSections(activeProject).find(
      (s) => s.id === focusedSectionId
    )?.title;
    const labelMap: Record<WorkspaceMode, string> = {
      write: secTitle ? `Write · ${secTitle}` : 'Write Studio',
      world: 'World & Canon',
      plan: 'World & Canon',
      studio: 'Creative Studio',
      develop: 'Story Development',
      review: 'Review & Sync',
      projects: 'Projects',
      import: 'Import',
    };
    writeBrowserResumeBreadcrumb({
      projectId: activeProject.id,
      mode: workspaceMode,
      label: labelMap[workspaceMode],
      sectionId: focusedSectionId,
      entityId: selectedEntityId ?? undefined,
      sessionId: activeStudioSessionId ?? undefined,
      timestamp: Date.now(),
    });
  }, [
    activeProject,
    activeStudioSessionId,
    focusedSectionId,
    selectedEntityId,
    workspaceMode,
  ]);

  const isWorldWorkspace = workspaceMode === 'world' || workspaceMode === 'plan';
  const showCompanionPane =
    companionState.kind !== 'none' &&
    workspaceMode !== 'projects' &&
    workspaceMode !== 'import';

  const proseCssVariables = useMemo(
    () =>
      ({
        '--pcc-prose-font': proseFontStack(prosePreference.font),
        '--pcc-prose-size': `${prosePreference.fontSizePx}px`,
        '--pcc-prose-lh': String(prosePreference.lineHeight),
        '--pcc-prose-measure': `${prosePreference.measureCh}ch`,
      }) as React.CSSProperties,
    [prosePreference]
  );

  return (
    <div
      data-disclosure-mode={disclosureMode}
      style={proseCssVariables}
      className={`${
        isDarkMode ? 'dark' : ''
      } pcc-shell font-sans min-h-screen xl:h-screen flex flex-col text-pcc-ink dark:text-pcc-dark-ink transition-colors duration-150 overflow-x-hidden xl:overflow-hidden`}
    >
      <Header
        isDarkMode={isDarkMode}
        toggleDarkMode={() => setIsDarkMode((prev) => !prev)}
        onShowInfo={() => setShowInfoModal(true)}
        onLoadSampleProject={() => { if (guardAuthorWorkspaceWrite()) navigateWithFlush(handleResetSampleProject); }}
        savePresentation={savePresentation}
        providerStatusPill={providerHub.pillSummary}
        onOpenAiSettings={openAiSettingsModal}
        project={activeProject}
        projects={savedProjects}
        onSwitchProject={handleSwitchProject}
        onNewProject={() => { if (guardAuthorWorkspaceWrite()) navigateWithFlush(() => setCreateProjectOpen(true)); }}
        onOpenImport={() => { if (guardAuthorWorkspaceWrite()) navigateWithFlush(() => setWorkspaceMode('import')); }}
        importDisabled={!hydrationSettled || readerPerspectiveState.mode === 'reader'}
        onOpenProjects={() => navigateWithFlush(() => setWorkspaceMode('projects'))}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        disclosureMode={disclosureMode}
        onToggleDisclosureMode={() =>
          setDisclosureMode((prev) => (prev === 'calm' ? 'deep' : 'calm'))
        }
        resumeBreadcrumb={resumeBreadcrumb}
        onResumeWork={() => {
          if (!resumeBreadcrumb) return;
          navigateWithFlush(() => {
            if (resumeBreadcrumb.sectionId) setFocusedSectionId(resumeBreadcrumb.sectionId);
            if (resumeBreadcrumb.entityId) setSelectedEntityId(resumeBreadcrumb.entityId);
            if (resumeBreadcrumb.sessionId) setActiveStudioSessionId(resumeBreadcrumb.sessionId);
            setWorkspaceMode(resumeBreadcrumb.mode);
          });
        }}
      />

      {!resumeBannerDismissed &&
        resumeBreadcrumb &&
        resumeBreadcrumb.mode !== workspaceMode && (
          <div
            data-testid="resume-work-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-evidence-ink/30 bg-pcc-evidence px-4 py-1.5 text-xs text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink"
          >
            <span>
              <span aria-hidden="true" className="mr-1.5">↩</span>
              Continue where you left off: <strong>{resumeBreadcrumb.label}</strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigateWithFlush(() => {
                    if (resumeBreadcrumb.sectionId) setFocusedSectionId(resumeBreadcrumb.sectionId);
                    if (resumeBreadcrumb.entityId) setSelectedEntityId(resumeBreadcrumb.entityId);
                    if (resumeBreadcrumb.sessionId) setActiveStudioSessionId(resumeBreadcrumb.sessionId);
                    setWorkspaceMode(resumeBreadcrumb.mode);
                    setResumeBannerDismissed(true);
                  });
                }}
                className="rounded-md bg-pcc-action px-2.5 py-1 text-xs font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast"
              >
                Resume Position
              </button>
              <button
                type="button"
                onClick={() => setResumeBannerDismissed(true)}
                className="rounded-md border border-pcc-control bg-pcc-surface px-2 py-1 text-xs font-medium text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

      <CreateProjectDialog
        open={createProjectOpen}
        pending={createProjectPending}
        onCancel={() => setCreateProjectOpen(false)}
        onCreate={handleCreateNewProject}
      />

      <StorageAlertBanner
        storageAlert={storageAlert}
        hydrationGate={hydrationGate}
        statusNotification={statusNotification}
        onReloadFromStorage={handleReloadLatestFromStorage}
        onForceOverwriteStorage={handleForceOverwriteStorage}
        onExportBackupJson={() =>
          triggerProjectBackupDownload(activeProject, `r${activeProject.revision}-backup`)
        }
        onDismissStorageAlert={() => setStorageAlert(null)}
        onDismissStatusNotification={() => setStatusNotification(null)}
        canUndo={undoState.past.length > 0 && !manuscriptDraftDirty && !restorePending}
        undoLabel={undoState.past[undoState.past.length - 1]?.label}
        onUndo={planHandlers.handleUndo}
      />

      <OperationActivityStrip
        operations={activeOperations}
        activeRevision={activeProject.revision}
        onCancelOperation={handleCancelActiveOperation}
        onDismissOperation={handleDismissOperation}
      />

      {/* M6 Workspace Navigation: Projects Anchor Left + 5 Intent Workspaces + Utility & Companion Triggers */}
      <nav
        aria-label="Narrative workspace"
        className="flex flex-col gap-1 border-b border-pcc-line bg-pcc-surface px-2.5 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5 sm:px-5 sm:py-2"
      >
        <div className="flex max-w-full flex-wrap items-center gap-1.5">
          {!readerProjection.isReaderScoped && <button
            type="button"
            data-testid="nav-projects-anchor-btn"
            aria-current={workspaceMode === 'projects' ? 'page' : undefined}
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md border border-pcc-control bg-pcc-canvas px-2.5 sm:px-3 text-xs sm:text-sm font-medium text-pcc-ink transition-colors hover:bg-pcc-mat aria-[current=page]:border-pcc-action aria-[current=page]:bg-pcc-action aria-[current=page]:text-pcc-action-contrast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:aria-[current=page]:border-pcc-dark-action dark:aria-[current=page]:bg-pcc-dark-action dark:aria-[current=page]:text-pcc-dark-action-contrast"
            onClick={() => navigateWithFlush(() => setWorkspaceMode('projects'))}
          >
            Projects
          </button>}

          <div
            className="inline-flex max-w-full flex-wrap rounded-lg border border-pcc-line bg-pcc-mat p-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-mat"
            role="group"
            aria-label="Workspace mode"
          >
            {([
              ['write', 'Write'],
              ['world', 'World'],
              ['studio', 'Creative Studio'],
              ['develop', 'Story Development'],
              ['review', 'Review'],
            ] as const).map(([modeKey, label]) => {
              const isCurrent =
                modeKey === 'world' ? isWorldWorkspace : workspaceMode === modeKey;
              return (
                <button
                  type="button"
                  key={modeKey}
                  data-testid={`nav-workspace-${modeKey}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2.5 sm:px-3 text-xs sm:text-sm font-medium text-pcc-secondary transition-colors hover:text-pcc-ink aria-[current=page]:bg-pcc-surface aria-[current=page]:font-semibold aria-[current=page]:text-pcc-action aria-[current=page]:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:text-pcc-dark-ink dark:aria-[current=page]:bg-pcc-dark-surface dark:aria-[current=page]:text-pcc-dark-action"
                  onClick={() => {
                    if (isCurrent) return;
                    navigateWithFlush(() => {
                      setAdoptArtifactId(undefined);
                      setWorkspaceMode(modeKey);
                    });
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-1 sm:ml-auto">
          <select
            aria-label="Workspace layout preset"
            data-testid="workspace-preset-select"
            value=""
            onChange={(e) => {
              if (e.target.value) handleApplyWorkspacePreset(e.target.value);
            }}
            className="hidden sm:inline-block min-h-8 sm:min-h-10 shrink-0 rounded-md border border-pcc-control bg-pcc-surface px-2 text-xs font-medium text-pcc-secondary hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary"
          >
            <option value="">Presets…</option>
            {BUILTIN_WORKSPACE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="toggle-qa-companion-btn"
            aria-pressed={companionState.kind === 'qa'}
            className={`min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md border px-2 sm:px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
              companionState.kind === 'qa'
                ? 'border-pcc-evidence-ink/50 bg-pcc-evidence text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/50 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink'
                : 'border-pcc-control bg-pcc-surface text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat'
            }`}
            onClick={() =>
              setCompanionState((prev) => ({
                ...prev,
                kind: prev.kind === 'qa' ? 'none' : 'qa',
              }))
            }
          >
            Story Q&amp;A
          </button>
          <button
            type="button"
            data-testid="toggle-dual-pane-companion-btn"
            aria-pressed={companionState.kind !== 'none'}
            className={`min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md border px-2 sm:px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
              companionState.kind !== 'none'
                ? 'border-pcc-action bg-pcc-surface font-semibold text-pcc-action dark:border-pcc-dark-action dark:bg-pcc-dark-surface dark:text-pcc-dark-action'
                : 'border-pcc-control bg-pcc-surface text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat'
            }`}
            onClick={() =>
              setCompanionState((prev) => ({
                ...prev,
                kind: prev.kind === 'none' ? 'entity' : 'none',
              }))
            }
          >
            Companion
          </button>
          <button
            type="button"
            data-testid="open-narrative-search-btn"
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
            onClick={() => {
              if (
                shouldAllowNonDestructiveOverlay({
                  isCompositionPending: () => compositionPendingRef.current,
                  notify: setStatusNotification,
                })
              ) {
                setShowSearchModal(true);
              }
            }}
            aria-haspopup="dialog"
          >
            Search
          </button>
          {!readerProjection.isReaderScoped && <button
            type="button"
            data-testid="open-context-inspector-btn"
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
            onClick={() => {
              if (
                shouldAllowNonDestructiveOverlay({
                  isCompositionPending: () => compositionPendingRef.current,
                  notify: setStatusNotification,
                })
              ) {
                setShowContextInspector(true);
              }
            }}
            aria-haspopup="dialog"
          >
            Context Inspector
          </button>}
          {!readerProjection.isReaderScoped && <button
            type="button"
            data-testid="open-unified-proposal-engine-btn"
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
            onClick={() => {
              if (
                !shouldAllowNonDestructiveOverlay({
                  isCompositionPending: () => compositionPendingRef.current,
                  notify: setStatusNotification,
                })
              ) {
                return;
              }
              if (!activeUnifiedProposal && stagedBatchPreview) {
                const converted = buildUnifiedProposalFromBatchEdit(activeProject, stagedBatchPreview);
                handleSaveProposalDraft(converted);
                setUnifiedProposalInitialTab('diff');
              }
              setShowUnifiedProposalModal(true);
            }}
            aria-haspopup="dialog"
          >
            Proposals &amp; Locks (E3)
          </button>}
          {disclosureMode === 'deep' && (
            <button
              type="button"
              className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
              onClick={openAiSettingsModal}
              aria-haspopup="dialog"
            >
              AI settings
            </button>
          )}
        </div>
      </nav>

      {/* Main Split Workspace + Optional Dual-Pane Companion */}
      <div className={`flex min-h-0 flex-1 overflow-y-auto xl:overflow-hidden ${companionSwapped && showCompanionPane ? 'lg:flex-row-reverse' : ''}`}>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto xl:overflow-hidden">
      <div
        hidden={workspaceMode !== 'write'}
        className={workspaceMode === 'write' ? 'flex min-h-0 flex-1 flex-col' : undefined}
      >
        <ManuscriptEditor
          key={`${activeProject.id}:${readerProjection.isReaderScoped ? 'reader' : 'author'}`}
          project={readerProjection.isReaderScoped ? studioScopedProject : activeProject}
          isActive={workspaceMode === 'write'}
          canExportDraft={!readerProjection.isReaderScoped}
          onSave={async (...args) => {
            if (!guardAuthorWorkspaceWrite()) throw new Error('Switch to Author Perspective before saving manuscript changes.');
            return narrativeActions.saveManuscript(...args);
          }}
          flushDraftRef={flushDraftRef}
          hydrationGate={hydrationGate}
          initialArtifactId={adoptArtifactId}
          onDismissAdoption={() => setAdoptArtifactId(undefined)}
          focusedSectionId={focusedSectionId}
          aiConfigured={aiPlanActions.aiConfigured}
          onSaveWritingAlternative={(alternative) => {
            if (guardAuthorWorkspaceWrite()) narrativeActions.handleSaveWritingAlternative(alternative);
          }}
          onExportDraft={(sections) => guardProjectExport(() =>
            downloadTextFile(
              safeFilename(activeProject.name, 'unsaved-draft', 'md'),
              manuscriptText(sections),
              'text/markdown;charset=utf-8'
            )
          )}
          onDirty={(dirty) => {
            draftDirtyRef.current = dirty;
            setManuscriptDraftDirty(dirty);
          }}
          onCompositionChange={(composing) => {
            compositionPendingRef.current = composing;
          }}
          onUndo={planHandlers.handleUndo}
          onRedo={planHandlers.handleRedo}
          canUndo={undoState.past.length > 0}
          canRedo={undoState.future.length > 0}
          enabled={hydrationGate === 'ready' && typeof window !== 'undefined' && Boolean(window.indexedDB) && !readerProjection.isReaderScoped}
          onOpenContextInspector={(secId) => {
            if (secId) setFocusedSectionId(secId);
            setShowContextInspector(true);
          }}
          onReviewUnifiedProposal={(proposal) => handleOpenUnifiedProposalReview(proposal, 'diff')}
          readingMarginNotes={studioScopedProject.narrative?.readingMarginNotes ?? []}
          onSaveMarginNotes={(notes) => handleSaveCreativeData({ readingMarginNotes: notes })}
          onExplorePassageInStudio={handleExplorePassageInStudio}
          onOpenStoryDevelopment={(secId, selection) => {
            if (!secId) return;
            navigateToSection(secId, () => {
              setFocusedPassageSelection(selection ?? null);
              setWorkspaceMode('develop');
            });
          }}
          onOpenReview={(secId) => {
            if (secId) setFocusedSectionId(secId);
            navigateWithFlush(() => setWorkspaceMode('review'));
          }}
          onAskQaAboutPassage={(query, selection) => {
            navigateWithFlush(() => {
              const current = activeProjectRef.current;
              const currentProjection = buildReaderScopedProjection(current, readerPerspectiveRef.current);
              if (selection) {
                const exists = manuscriptSections(current).some((section) => section.id === selection.sectionId);
                const allowed = !currentProjection.isReaderScoped || currentProjection.permittedSectionIds.has(selection.sectionId);
                if (!exists || !allowed) {
                  setStatusNotification('That passage is no longer available in the current reader scope.');
                  return;
                }
              }
              setQaInitialQuestion(query);
              setFocusedPassageSelection(selection ?? null);
              setCompanionState((prev) => ({ ...prev, kind: 'qa' }));
            });
          }}
          permittedSectionsForInsights={readerProjection.permittedSections}
          onSaveWritingMotifs={(motifs) => handleSaveCreativeData({ writingMotifs: motifs })}
          prosePreference={prosePreference}
          onChangeProsePreference={setProsePreference}
        />
      </div>

      {workspaceMode === 'studio' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {readerProjection.isReaderScoped && (
            <DualAxisScrubberBar
              project={activeProject}
              state={readerPerspectiveState}
              projection={readerProjection}
              onChangeState={(nextState) => navigateWithFlush(() => setReaderPerspectiveState(nextState))}
              compact
            />
          )}
          <CreativeStudioWorkspace
            key={activeProject.id}
            project={studioScopedProject}
            aiConfigured={aiPlanActions.aiConfigured}
            disclosureMode={disclosureMode}
            activeSessionId={activeStudioSessionId}
            onSelectSessionId={setActiveStudioSessionId}
            onSaveCreativeData={handleSaveCreativeData}
            onReviewUnifiedProposal={(proposal) => handleOpenUnifiedProposalReview(proposal, 'diff')}
            onOpenContextInspector={() => {
              setInspectorCitationFocus(null);
              setShowContextInspector(true);
            }}
            onNavigateToWorldOutput={() => navigateWithFlush(() => setWorkspaceMode('world'))}
            onJumpToSection={navigateToSection}
            readerPerspectiveState={readerPerspectiveState}
            onExitReaderMode={resetReaderBoundary}
            onSaveLocks={handleSaveCreativeLocks}
            onSaveAsAlternativeProject={(proposal, newName, originSandbox) =>
              handleSaveAsAlternativeProject(activeProjectRef.current, newName, {
                stagedProposal: proposal,
                originSandbox: originSandbox ?? null,
              })
            }
            onOpenAlternativeProject={(projectId) =>
              handleSwitchProject(projectId, () => setWorkspaceMode('write'))
            }
            onOpenOriginalCompanion={() =>
              setCompanionState((prev) => ({ ...prev, kind: 'original-reference' }))
            }
            requestedSubView={requestedStudioSubView}
          />
        </div>
      )}

      {workspaceMode === 'develop' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <StoryDevelopmentWorkspace
            key={activeProject.id}
            project={activeProject}
            aiConfigured={aiPlanActions.aiConfigured}
            disclosureMode={disclosureMode}
            readerProjection={readerProjection}
            initialSectionId={focusedSectionId}
            initialPassageSelection={focusedPassageSelection}
            onSaveDevelopmentSessions={(sessions) =>
              handleSaveCreativeData({ developmentSessions: sessions })
            }
            onResetReaderBoundary={resetReaderBoundary}
            onReviewUnifiedProposal={(proposal) => handleOpenUnifiedProposalReview(proposal, 'diff')}
            onOpenCreativeLocks={() => {
              setUnifiedProposalInitialTab('locks');
              setShowUnifiedProposalModal(true);
            }}
            onOpenContextInspector={() => {
              setInspectorCitationFocus(null);
              setShowContextInspector(true);
            }}
            onJumpToSection={navigateToSection}
            onOpenInCreativeStudio={(session) => {
              const existing = activeProjectRef.current.narrative?.creativeSessions ?? [];
              handleSaveCreativeData({
                creativeSessions: [session, ...existing],
              });
              setActiveStudioSessionId(session.id);
              navigateWithFlush(() => setWorkspaceMode('studio'));
            }}
          />
        </div>
      )}

      {workspaceMode === 'review' && (
        <ChunkErrorBoundary
          resetKey={`review:${activeProject.id}`}
          viewLabel="Review & Diagnostics"
          onRetry={retryNarrativeReview}
          onReturnToWorkspace={() => setWorkspaceMode(lastStableWorkspaceModeRef.current)}
        >
          <Suspense fallback={<LazyViewFallback label="Review & Diagnostics" />}>
            <NarrativeReview
              key={activeProject.id}
              project={readerProjection.isReaderScoped ? studioScopedProject : activeProject}
              checks={displayedConsistencyIssues}
              aiConfigured={aiPlanActions.aiConfigured}
              openChecks={() => openPlan('consistency')}
              openHistory={() => openPlan('history', 'revision-history')}
              openOutput={() => handleSelectHeaderSection('output')}
              openOpportunities={() => openPlan('opportunities')}
              exportReport={(format) =>
                downloadTextFile(
                  safeFilename(activeProject.name, 'evidence-audit', format),
                  registryReport(activeProject, format),
                  format === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8'
                )
              }
              onIssueDisposition={(...args) => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleIssueDisposition(...args);
              }}
              onRunLocalDiagnostics={() => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleRunLocalDiagnostics();
              }}
              onRunSemanticDiagnostics={async (...args) =>
                guardAuthorWorkspaceWrite() ? narrativeActions.runSemanticDiagnostics(...args) : null
              }
              onApplyDiagnosticFix={async (...args) =>
                guardAuthorWorkspaceWrite()
                  ? narrativeActions.handleApplyDiagnosticFix(...args)
                  : { ok: false, message: 'Switch to Author Perspective before applying a diagnostic fix.' }
              }
              onNavigateTarget={(target) => {
                if (readerProjection.isReaderScoped) {
                  if (target.sectionId) navigateToSection(target.sectionId);
                  else if (target.entityId && readerProjection.permittedEntityIds.has(target.entityId)) {
                    navigateToEntity(target.entityId);
                  } else if (target.relationshipId && readerProjection.permittedRelationships.some((rel) => rel.id === target.relationshipId)) {
                    planHandlers.handleNavigateConsistencyTarget(target);
                  }
                  return;
                }
                planHandlers.handleNavigateConsistencyTarget(target);
              }}
              onApplyModelSyncProposal={async (...args) =>
                guardAuthorWorkspaceWrite()
                  ? narrativeActions.handleApplyModelSyncProposal(...args)
                  : { ok: false, message: 'Switch to Author Perspective before applying model sync.' }
              }
              onApplyManuscriptSyncPatch={async (...args) =>
                guardAuthorWorkspaceWrite()
                  ? narrativeActions.handleApplyManuscriptSyncPatch(...args)
                  : { ok: false, message: 'Switch to Author Perspective before applying manuscript sync.' }
              }
              onRecordSyncCheckpoint={(...args) => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleRecordSyncCheckpoint(...args);
              }}
              onUpdateAutomationPreferences={(...args) => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleUpdateAutomationPreferences(...args);
              }}
              autoAnalysisCallsUsed={autoAnalysisCallsUsed}
              resumeProposalReview={
                !readerProjection.isReaderScoped && resumedProposalReview?.projectId === activeProject.id
                  ? resumedProposalReview
                  : undefined
              }
              onClearResumedProposalReview={() => setResumedProposalReview(undefined)}
              onReturnToWriting={(target, review) => {
                if (!allowNavigation()) return;
                setResumedProposalReview(review?.projectId === activeProject.id ? review : undefined);
                if (
                  target?.sectionId &&
                    manuscriptSections(activeProject).some((section) => section.id === target.sectionId) &&
                  (!readerProjection.isReaderScoped || readerProjection.permittedSectionIds.has(target.sectionId))
                ) {
                  setFocusedSectionId(target.sectionId);
                }
                setWorkspaceMode('write');
              }}
              onOpenContextInspector={() => {
                setInspectorCitationFocus(null);
                setShowContextInspector(true);
              }}
              onReviewUnifiedProposal={(proposal) => handleOpenUnifiedProposalReview(proposal, 'diff')}
              onSaveAnalysisRuns={(runs) => handleSaveCreativeData({ analysisRuns: runs })}
              onInspectCitation={handleInspectCitation}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {workspaceMode === 'import' && readerPerspectiveState.mode === 'reader' && (
        <div role="status" className="m-6 rounded-xl border border-pcc-line p-5 text-sm">Import is available in Author Perspective.</div>
      )}

      {workspaceMode === 'import' && readerPerspectiveState.mode !== 'reader' && (
        <ChunkErrorBoundary
          resetKey={`import:${activeProject.id}`}
          viewLabel="Import Story"
          onRetry={retryImportWorkflow}
          onReturnToWorkspace={() => setWorkspaceMode(lastStableWorkspaceModeRef.current)}
        >
          <Suspense fallback={<LazyViewFallback label="Import Story" />}>
            <ImportWorkflow
              existingProjects={savedProjects}
              activeProjectId={activeProject.id}
              aiConfigured={aiPlanActions.aiConfigured}
              onCreateProject={narrativeActions.handleCreateImportedProject}
              onAppendToExistingProject={narrativeActions.handleAppendToExistingProject}
              onCancelImport={() => setWorkspaceMode(lastStableWorkspaceModeRef.current)}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {workspaceMode === 'projects' && (
        <ChunkErrorBoundary
          resetKey={`projects:${activeProject.id}`}
          viewLabel="Projects"
          onRetry={retryProjectHub}
          onReturnToWorkspace={() => setWorkspaceMode(lastStableWorkspaceModeRef.current)}
        >
          <Suspense fallback={<LazyViewFallback label="Projects" />}>
            <ProjectHub
              key={`${activeProject.id}:${projectHubInitialView}`}
              project={activeProject}
              savedProjects={savedProjects}
              initialHubView={projectHubInitialView}
              readerPerspectiveState={readerPerspectiveState}
              onExitReaderMode={resetReaderBoundary}
              onCreateBlankAlternative={(sourceProj, newName) =>
                guardAuthorWorkspaceWrite()
                  ? handleSaveAsAlternativeProject(sourceProj, newName)
                  : Promise.resolve({ ok: false, error: 'Switch to Author Perspective before creating a project.' })
              }
              onStageTransferProposalForTarget={(targetProj, proposal) =>
                handleOpenUnifiedProposalReview(proposal, 'diff', targetProj.id)
              }
              onResumeWorkspace={() =>
                navigateWithFlush(() => setWorkspaceMode(lastStableWorkspaceModeRef.current))
              }
              onOpenProject={(projectId) => {
                navigateWithFlush(() => {
                  handleSwitchProject(projectId);
                  setWorkspaceMode('write');
                });
              }}
              onJumpToWorkspaceMode={(targetMode) =>
                navigateWithFlush(() => setWorkspaceMode(targetMode))
              }
              onCreateNewProject={(...args) =>
                guardAuthorWorkspaceWrite() ? handleCreateNewProject(...args) : Promise.resolve(false)
              }
              onExploreSaltLedgerSample={handleExploreSaltLedgerSample}
              onRestoreVerifiedProjectCopy={handleRestoreVerifiedProjectCopy}
              onReportOperation={handleReportOperation}
              onRecordActivity={handleRecordProjectActivity}
              hydrationGate={hydrationGate}
              hasStorageAlert={Boolean(storageAlert && storageAlert.projectId === activeProject.id)}
              onExportJsonBackup={() =>
                triggerProjectBackupDownload(activeProject, `r${activeProject.revision}-backup`)
              }
              onOpenReviewSync={() => navigateWithFlush(() => setWorkspaceMode('review'))}
              historyContent={
                <HistoryPanel
                  project={activeProject}
                  savedProjects={savedProjects}
                  historyTarget={historyTarget}
                  contentExports={contentExports.map(({ id, label }) => ({ id, label }))}
                  onExportJson={() =>
                    triggerProjectBackupDownload(activeProject, `r${activeProject.revision}-backup`)
                  }
                  onExportStoryBibleMarkdown={() => triggerStoryBibleMarkdownDownload(activeProject)}
                  onExportPromptText={() => triggerRefinedPromptDownload(activeProject)}
                  onExportManuscript={snapshot.manuscriptVersionId ? exportManuscript : undefined}
                  onExportManuscriptDocx={
                    manuscriptSections(activeProject).length > 0 ? exportManuscriptDocx : undefined
                  }
                  onExportManuscriptText={
                    manuscriptSections(activeProject).length > 0 ? exportManuscriptText : undefined
                  }
                  onExportContent={exportContent}
                  onExportContentBundle={exportContentBundle}
                  onPreviewProjectJson={parseProjectBackup}
                  onImportProjectJson={handleImportProjectJson}
                  onSwitchProject={handleSwitchProject}
                  onCreateNewProject={handleCreateNewProject}
                  onDeleteProject={handleDeleteProject}
                  onRestoreRevision={planHandlers.handleRestoreRevision}
                />
              }
              openProjects={() => openPlan('history', 'project-management')}
              openExport={() => guardProjectExport(() => openPlan('history', 'export-content'))}
              openImport={() => { if (guardAuthorWorkspaceWrite()) navigateWithFlush(() => setWorkspaceMode('import')); }}
              restore={async (...args) => {
                if (!guardAuthorWorkspaceWrite()) return { ok: false, error: 'Switch to Author Perspective before importing.' };
                return handleImportProjectJson(...args);
              }}
              restoreArchiveProjects={async (...args) => {
                if (!guardAuthorWorkspaceWrite()) return {
                  ok: false,
                  count: 0,
                  remainingProjects: savedProjects,
                  error: 'Switch to Author Perspective before restoring an archive.',
                };
                return handleRestoreArchiveProjects(...args);
              }}
              downloadBackup={(backup) =>
                downloadTextFile(
                  safeFilename(activeProject.name, `r${backup.revision}-${backup.id.slice(0, 8)}-backup`, 'json'),
                  JSON.stringify(backup, null, 2),
                  'application/json;charset=utf-8'
                )
              }
              onExportManuscriptDocx={
                manuscriptSections(activeProject).length > 0 ? exportManuscriptDocx : undefined
              }
              onExportManuscriptText={
                manuscriptSections(activeProject).length > 0 ? exportManuscriptText : undefined
              }
              onExportStoryBible={() => triggerStoryBibleMarkdownDownload(activeProject)}
              onExportPrompt={() => triggerRefinedPromptDownload(activeProject)}
              onExportIssuesAudit={() =>
                downloadTextFile(
                  safeFilename(activeProject.name, 'issues-audit', 'md'),
                  registryReport(activeProject, 'md'),
                  'text/markdown;charset=utf-8'
                )
              }
              onDownloadAllProjectsArchive={(filename, bytes) =>
                downloadBinaryFile(filename, bytes, 'application/zip')
              }
              autoBackupEnabled={autoBackupEnabled}
              onToggleAutoBackup={narrativeActions.handleToggleAutoBackup}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      <div className={isWorldWorkspace ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
        <AdaptivePlanWorkspace
          projectName={activeProject.name}
          pendingDecisionCount={pendingDecisionCount}
          mobileTab={mobileTab}
          onMobileTabChange={setMobileTab}
          worldView={worldView}
          onWorldViewChange={setWorldView}
          scrubberBar={
            <DualAxisScrubberBar
              project={activeProject}
              state={readerPerspectiveState}
              projection={readerProjection}
              onChangeState={(nextState) => navigateWithFlush(() => setReaderPerspectiveState(nextState))}
            />
          }
          entities={readerProjection.permittedEntities}
          relationships={readerProjection.permittedRelationships}
          selectedEntityId={selectedEntityId}
          selectedRelationshipId={selectedRelationshipId}
          onSelectEntity={(entity) => {
            setSelectedEntityId(entity.id ?? entity.name);
            setSelectedRelationshipId(null);
          }}
          onSelectRelationship={(relationship) => {
            setSelectedRelationshipId(relationship.id ?? null);
            setSelectedEntityId(null);
          }}
          onOpenInspectorTab={(tab: PlanInspectorDestination) => {
            setRightPanelTab(tab);
            setMobileTab('inspector');
          }}
          outputExpanded={showOutputDrawer}
          onToggleOutput={() => {
            if (readerProjection.isReaderScoped) {
              setStatusNotification('Generated output is unavailable in Reader Perspective.');
              return;
            }
            setShowOutputDrawer((value) => !value);
          }}
          decisionInbox={
            readerProjection.isReaderScoped ? (
              <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary">
                Decision Inbox is available in Author Perspective.
              </div>
            ) : <DecisionInboxPanel
              key={activeProject.id}
              decisions={snapshot.decisions}
              activeProjectId={activeProject.id}
              activeRevision={activeProject.revision}
              onApplyDecisions={planHandlers.handleApplyDecisions}
              onInspectDecisionTarget={planHandlers.handleInspectDecisionTarget}
              onRefreshClarifications={aiPlanActions.handleRefreshClarifications}
              isClarificationsLoading={isClarificationsLoading}
              clarificationError={clarificationError}
              onPreviewBatchInstruction={aiPlanActions.handlePreviewBatchInstruction}
              onApplyBatchOperations={aiPlanActions.handleApplyBatchOperations}
              onBatchPreviewChange={setStagedBatchPreview}
              onDraftValuesChange={setStagedDecisionDrafts}
              isBatchLoading={isBatchLoading}
            />
          }
          graphControls={
            readerProjection.isReaderScoped ? (
              <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary">
                Prompt controls are available in Author Perspective.
              </div>
            ) : <PromptInput
              key={activeProject.id}
              prompt={snapshot.originalIdea}
              setPrompt={planHandlers.handleSetOriginalIdea}
              onSubmit={aiPlanActions.handleGenerateOutput}
              onAnalyze={handleAnalyzeIdea}
              isLoading={isGraphLoading || isGenerating}
              isGenerating={isGenerating}
              isFirstRun={!latestStoryArtifact && !latestImageArtifact}
              mode={mode}
              setMode={planHandlers.handleModeChange}
              compiledPromptLength={snapshot.refinedPrompt.trim().length}
              maxPromptChars={MAX_PROMPT_CHARS}
            />
          }
          graphCanvas={
            <div className="flex h-full min-h-0 flex-col gap-2.5 p-2.5 sm:p-3">
              <div className="flex min-h-0 flex-1 flex-col">
                {worldView === 'story-map' && (
                  <BeliefGraph
                    key={activeProject.id}
                    data={{
                      prompt: readerProjection.isReaderScoped ? '' : snapshot.originalIdea,
                      entities: readerProjection.permittedEntities,
                      relationships: readerProjection.permittedRelationships,
                    }}
                    isLoading={isGraphLoading}
                    error={analysisError}
                    selectedEntity={visibleSelectedEntity}
                    selectedRelationship={visibleSelectedRelationship}
                    onSelectEntity={(entity) => {
                      setSelectedEntityId(entity ? (entity.id ?? entity.name) : null);
                      if (entity) {
                        setSelectedRelationshipId(null);
                        setRightPanelTab('inspector');
                      }
                    }}
                    onSelectRelationship={(relationship: Relationship | null) => {
                      setSelectedRelationshipId(relationship?.id ?? null);
                      if (relationship) {
                        setSelectedEntityId(null);
                        setRightPanelTab('inspector');
                      }
                    }}
                    onRelationshipChange={planHandlers.handleUpsertRelationship}
                    onAttributeChange={planHandlers.handleAttributeChange}
                    onOpenChecks={() => {
                      setRightPanelTab('consistency');
                      setMobileTab('inspector');
                    }}
                    currentPrompt={snapshot.originalIdea}
                    consistencyIssues={consistencyIssues}
                    relationshipProjection={relationshipProjection}
                  />
                )}

                {worldView === 'mind-map' && (
                  <MindMapWorkspaceV1
                    project={activeProject}
                    allowedEntityIds={
                      readerProjection.isReaderScoped ? readerProjection.permittedEntityIds : undefined
                    }
                    readOnly={readerProjection.isReaderScoped}
                    onSaveMindMapState={(next) => handleSaveCreativeData({ mindMapState: next })}
                    onSelectEntity={(entity) => {
                      setSelectedEntityId(entity.id ?? entity.name);
                      setSelectedRelationshipId(null);
                      setRightPanelTab('inspector');
                      setMobileTab('inspector');
                    }}
                    onInspectStoryField={(field) => {
                      setFocusedStoryBibleField({ field, seq: Date.now() });
                      setRightPanelTab('story-bible');
                      setMobileTab('inspector');
                    }}
                    onJumpToSection={navigateToSection}
                    onSendNodeToStudio={(node) => {
                      const session = createCreativeSession(activeProject, {
                        title: `Mind Map Branch: ${node.label}`,
                        mode: 'discover',
                        scope: {
                          kind: node.linkedEntityId ? 'entity' : 'project',
                          entityIds: node.linkedEntityId ? [node.linkedEntityId] : [],
                          sectionIds: [],
                        },
                        goal: `Develop narrative possibilities around "${node.label}"`,
                      });
                      const existing = activeProject.narrative?.creativeSessions ?? [];
                      handleSaveCreativeData({ creativeSessions: [session, ...existing] });
                      setActiveStudioSessionId(session.id);
                      navigateWithFlush(() => setWorkspaceMode('studio'));
                    }}
                  />
                )}

                {worldView === 'causality' && (
                  <CausalityWorkspaceV3
                    project={activeProject}
                    allowedSectionIds={
                      readerProjection.isReaderScoped ? readerProjection.permittedSectionIds : undefined
                    }
                    readOnly={readerProjection.isReaderScoped}
                    onSaveCausalEdges={(next) => handleSaveCreativeData({ causalEdges: next })}
                    onJumpToSection={navigateToSection}
                  />
                )}

                {worldView === 'timeline' && (
                  <DualTrackTimelineV4
                    project={activeProject}
                    allowedSectionIds={
                      readerProjection.isReaderScoped ? readerTimelineAllowedSectionIds : undefined
                    }
                    readOnly={readerProjection.isReaderScoped}
                    onSaveChronology={(records, edges) =>
                      handleSaveCreativeData({
                        chronologyRecords: records,
                        ...(edges ? { relativeTemporalEdges: edges } : {}),
                      })
                    }
                    onJumpToSection={navigateToSection}
                  />
                )}

                {worldView === 'epistemic' && (
                  <EpistemicMatrixWorkspaceV5
                    project={activeProject}
                    readerCutoffOrder={readerProjection.state.readerCutoffOrder}
                    readerCutoffCharOffset={readerProjection.state.readerCutoffCharOffset}
                    allowedEntityIds={
                      readerProjection.isReaderScoped ? readerProjection.permittedEntityIds : undefined
                    }
                    readOnly={readerProjection.isReaderScoped}
                    onSaveEpistemicAssertions={(next) =>
                      handleSaveCreativeData({ epistemicAssertions: next })
                    }
                    onJumpToSection={navigateToSection}
                  />
                )}

                {worldView === 'threads' && (
                  <ThreadsPromisesWorkspaceV6
                    project={activeProject}
                    allowedSectionIds={
                      readerProjection.isReaderScoped ? readerProjection.permittedSectionIds : undefined
                    }
                    allowedEntityIds={
                      readerProjection.isReaderScoped ? readerProjection.permittedEntityIds : undefined
                    }
                    readOnly={readerProjection.isReaderScoped}
                    onSaveThreads={(next) => handleSaveCreativeData({ narrativeThreads: next })}
                    onJumpToSection={navigateToSection}
                  />
                )}
              </div>
            </div>
          }
          generatedOutput={
            readerProjection.isReaderScoped ? (
              <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary">
                Generated output is unavailable in Reader Perspective.
              </div>
            ) : <OutputDisplay
              key={activeProject.id}
              originalIdea={snapshot.originalIdea}
              refinedPrompt={snapshot.refinedPrompt}
              freeformNotes={snapshot.freeformNotes}
              onChangeFreeformNotes={planHandlers.handleSetFreeformNotes}
              onPolishPromptWithAi={aiPlanActions.handlePolishPromptWithAi}
              isPolishingPrompt={isPolishingPrompt}
              polishProposal={aiPlanActions.activePolishProposal}
              isPolishStale={Boolean(aiPlanActions.polishValidation && !aiPlanActions.polishValidation.ok)}
              polishStaleReason={aiPlanActions.polishValidation?.reason ?? null}
              onAcceptPolishProposal={aiPlanActions.handleAcceptPolishProposal}
              onRejectPolishProposal={aiPlanActions.handleRejectPolishProposal}
              artifacts={activeProject.artifacts}
              images={latestImageArtifact?.images ?? []}
              imageWarning={latestImageArtifact?.warning ?? null}
              story={latestStoryArtifact?.storyText ?? null}
              storyProviderSelection={aiPlanActions.storyProviderSelection}
              chatGptStoryLocalActivation={aiPlanActions.chatGptStoryLocalActivation}
              storyProviderUsage={aiPlanActions.lastStoryProviderUsage}
              mode={mode}
              isLoading={isGenerating}
              error={currentGalleryError}
              isOutdated={isCurrentOutputOutdated}
              onGenerate={aiPlanActions.handleGenerateOutput}
              onAdoptStory={(artifactId) => {
                if (!allowNavigation()) return;
                setAdoptArtifactId(artifactId);
                setWorkspaceMode('write');
              }}
            />
          }
          contextualInspector={
            <ContextualInspector
              readerMode={readerProjection.isReaderScoped}
              activeTab={readerProjection.isReaderScoped && rightPanelTab === 'history' ? 'story-bible' : rightPanelTab}
              historyTarget={readerProjection.isReaderScoped ? null : historyTarget}
              onSelectTab={(tab) => {
                if (readerProjection.isReaderScoped && tab === 'history') {
                  setStatusNotification('Project history and exports are available in Author Perspective.');
                  return;
                }
                setRightPanelTab(tab);
              }}
              project={readerProjection.isReaderScoped ? studioScopedProject : activeProject}
              savedProjects={readerProjection.isReaderScoped ? [] : savedProjects}
              selectedEntity={visibleSelectedEntity}
              selectedRelationship={visibleSelectedRelationship}
              onSelectEntity={(entity) => {
                setSelectedEntityId(entity ? (entity.id ?? entity.name) : null);
                if (entity) setSelectedRelationshipId(null);
              }}
              onSelectRelationship={(relationship) => {
                setSelectedRelationshipId(relationship?.id ?? null);
                if (relationship) setSelectedEntityId(null);
              }}
              onAttributeChange={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleAttributeChange(...args);
              }}
              onRenameEntity={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleRenameEntity(...args);
              }}
              onAddEntity={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleAddEntity(...args);
              }}
              onUpsertRelationship={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleUpsertRelationship(...args);
              }}
              onUpdateRelationshipById={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleUpdateRelationshipById(...args);
              }}
              onRemoveRelationship={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleRemoveRelationship(...args);
              }}
              onUpdateStoryBible={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleUpdateStoryBible(...args);
              }}
              onConfirmPendingStoryBible={(...args) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleConfirmPendingStoryBible(...args);
              }}
              storyBibleErrors={storyBibleErrors}
              focusedStoryBibleField={focusedStoryBibleField}
              consistencyIssues={displayedConsistencyIssues}
              onNavigateConsistencyTarget={(target) => {
                if (!readerProjection.isReaderScoped) {
                  planHandlers.handleNavigateConsistencyTarget(target);
                } else if (target.sectionId) {
                  navigateToSection(target.sectionId);
                } else if (target.entityId && readerProjection.permittedEntityIds.has(target.entityId)) {
                  navigateToEntity(target.entityId);
                }
              }}
              onRestoreRevision={(revisionId) => {
                if (guardAuthorWorkspaceWrite()) planHandlers.handleRestoreRevision(revisionId);
              }}
              onSwitchProject={handleSwitchProject}
              onCreateNewProject={(...args) => {
                if (guardAuthorWorkspaceWrite()) handleCreateNewProject(...args);
              }}
              onDeleteProject={(projectId) => {
                if (guardAuthorWorkspaceWrite()) handleDeleteProject(projectId);
              }}
              onExportJson={() => guardProjectExport(() => triggerProjectBackupDownload(activeProject, `r${activeProject.revision}-backup`))}
              onExportStoryBibleMarkdown={() => guardProjectExport(() => triggerStoryBibleMarkdownDownload(activeProject))}
              onExportPromptText={() => guardProjectExport(() => triggerRefinedPromptDownload(activeProject))}
              onExportManuscript={snapshot.manuscriptVersionId && !readerProjection.isReaderScoped ? exportManuscript : undefined}
              onExportManuscriptDocx={
                manuscriptSections(activeProject).length > 0 && !readerProjection.isReaderScoped ? exportManuscriptDocx : undefined
              }
              onExportManuscriptText={
                manuscriptSections(activeProject).length > 0 && !readerProjection.isReaderScoped ? exportManuscriptText : undefined
              }
              onOpenReviewDiagnostics={() => navigateWithFlush(() => setWorkspaceMode('review'))}
              onJumpToSection={navigateToSection}
              aiConfigured={aiPlanActions.aiConfigured}
              onSendOpportunityToReview={(...args) => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleSendOpportunityToReview(...args);
              }}
              contentExports={readerProjection.isReaderScoped ? [] : contentExports.map(({ id, label }) => ({ id, label }))}
              onExportContent={(id) => guardProjectExport(() => exportContent(id))}
              onExportContentBundle={(ids) => guardProjectExport(() => exportContentBundle(ids))}
              onCreateOpportunity={(...args) => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleCreateOpportunity(...args);
              }}
              onCreateOpportunityBatch={(...args) => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleCreateOpportunitiesBatch(...args);
              }}
              onTransitionOpportunity={(...args) => {
                if (guardAuthorWorkspaceWrite()) narrativeActions.handleTransitionOpportunity(...args);
              }}
              onImportProjectJson={async (rawJson) => {
                if (!guardAuthorWorkspaceWrite()) return { ok: false, error: 'Switch to Author Perspective before importing a project.' };
                return handleImportProjectJson(rawJson);
              }}
              onPreviewProjectJson={parseProjectBackup}
              isLoading={isGraphLoading}
              allowedSectionIds={
                readerProjection.isReaderScoped ? readerTimelineAllowedSectionIds : undefined
              }
              allowedEntityIds={
                readerProjection.isReaderScoped ? readerProjection.permittedEntityIds : undefined
              }
              allowedRelationships={
                readerProjection.isReaderScoped ? readerProjection.permittedRelationships : undefined
              }
              onOpenFullMindMap={() => setWorldView('mind-map')}
              onOpenFullTimeline={() => setWorldView('timeline')}
            />
          }
        />

        <nav
          aria-label="Mobile workspace panels"
          className="shrink-0 border-t border-pcc-line bg-pcc-surface px-2 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface xl:hidden"
        >
          <div className="grid grid-cols-4 gap-1">
            {([
              ['decisions', `Inbox (${pendingDecisionCount})`],
              ['graph', 'Belief Graph'],
              ['inspector', 'Inspector'],
              ['output', 'Output'],
            ] as const).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setMobileTab(tabKey)}
                aria-current={mobileTab === tabKey ? 'page' : undefined}
                className={`min-h-11 rounded-md px-1 text-center text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
                  mobileTab === tabKey
                    ? 'bg-pcc-canvas text-pcc-action dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink'
                    : 'text-pcc-muted dark:text-pcc-dark-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </nav>

        <WorkspaceBottomBar
          pendingDecisionCount={pendingDecisionCount}
          canUndo={undoState.past.length > 0}
          canRedo={undoState.future.length > 0}
          undoLabel={undoState.past[undoState.past.length - 1]?.label}
          redoLabel={undoState.future[0]?.label}
          onUndo={planHandlers.handleUndo}
          onRedo={planHandlers.handleRedo}
          onAcceptAllPending={planHandlers.handleAcceptAllPendingDecisions}
          onReviewChanges={() => setIsReviewModalOpen(true)}
          reviewButtonRef={reviewButtonRef}
          mode={mode}
          onModeChange={planHandlers.handleModeChange}
          onGenerate={aiPlanActions.handleGenerateOutput}
          isGenerating={isGenerating}
          showOutputDrawer={showOutputDrawer}
          onToggleOutputDrawer={() => setShowOutputDrawer((value) => !value)}
          revisionCount={activeProject.revision}
          isOutdated={isCurrentOutputOutdated}
          compactOnMobile={isWorldWorkspace}
        />
      </div>
      </div>

      {/* Optional Resizable / Swappable Dual-Pane Companion (Responsive on Mobile Sheet + Desktop Side Pane) */}
      {showCompanionPane && (
        <aside
          data-testid="dual-pane-companion"
          aria-label="Dual-pane companion workspace"
          style={{ ['--companion-w' as string]: `${companionState.widthPercent}%` }}
          className={`fixed inset-0 z-40 flex flex-col bg-pcc-surface lg:static lg:z-auto lg:w-[var(--companion-w)] lg:min-w-[280px] lg:max-w-[60vw] lg:shrink-0 dark:bg-pcc-dark-surface ${
            companionSwapped
              ? 'lg:border-r lg:border-pcc-line dark:lg:border-pcc-dark-line'
              : 'lg:border-l lg:border-pcc-line dark:lg:border-pcc-dark-line'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-line bg-pcc-mat px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
            <select
              aria-label="Companion pane view"
              data-testid="companion-kind-select"
              value={companionState.kind}
              onChange={(e) =>
                setCompanionState((prev) => ({
                  ...prev,
                  kind: e.target.value as CompanionPaneKind,
                }))
              }
              className="rounded-md border border-pcc-control bg-pcc-surface px-2 py-1 text-xs font-semibold text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
            >
              <option value="qa">Story Q&amp;A</option>
              <option value="citation">Citation Diff &amp; Anchor</option>
              <option value="entity">Canon Entity Inspector</option>
              <option value="story-bible">Story Bible Quick View</option>
              <option value="story-map">Scene Map &amp; Index</option>
              <option value="studio">Creative Studio Companion</option>
              <option value="original-reference">Original Story (Read-Only)</option>
              <option value="alternative-compare">Alternative Project Diff (Read-Only)</option>
            </select>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="hidden lg:flex items-center gap-1 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                <span>Width</span>
                <input
                  type="range"
                  min={28}
                  max={55}
                  value={companionState.widthPercent}
                  onChange={(e) =>
                    setCompanionState((prev) => ({
                      ...prev,
                      widthPercent: Number(e.target.value),
                    }))
                  }
                  className="w-16 accent-[var(--accent-primary)]"
                />
              </label>
              <button
                type="button"
                data-testid="companion-swap-btn"
                onClick={() => setCompanionSwapped((prev) => !prev)}
                aria-pressed={companionSwapped}
                title="Swap companion pane side"
                className="hidden lg:inline-flex rounded border border-pcc-control bg-pcc-surface px-2 py-0.5 text-[11px] font-medium text-pcc-ink hover:bg-pcc-canvas dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
              >
                Swap
              </button>
              <button
                type="button"
                data-testid="companion-expand-btn"
                onClick={() => {
                  const target =
                    companionState.kind === 'studio'
                      ? 'studio'
                      : companionState.kind === 'entity' || companionState.kind === 'story-bible'
                        ? 'world'
                        : 'write';
                  navigateWithFlush(() => setWorkspaceMode(target));
                }}
                className="rounded border border-pcc-control bg-pcc-surface px-2 py-0.5 text-[11px] font-medium text-pcc-ink hover:bg-pcc-canvas dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
              >
                Expand
              </button>
              <button
                type="button"
                data-testid="companion-close-btn"
                onClick={() => setCompanionState((prev) => ({ ...prev, kind: 'none' }))}
                className="rounded border border-pcc-control bg-pcc-surface px-2 py-0.5 text-[11px] font-medium text-pcc-ink hover:bg-pcc-canvas dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
              >
                Close
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
            {companionState.kind === 'qa' && (
              <StoryQaPanel
                project={activeProject}
                aiConfigured={aiPlanActions.aiConfigured}
                initialQuestion={qaInitialQuestion}
                readerProjection={readerProjection}
                selectedExcerpt={
                  focusedPassageSelection
                    ? {
                        sectionId: focusedPassageSelection.sectionId,
                        startOffset: focusedPassageSelection.startOffset,
                        endOffset: focusedPassageSelection.endOffset,
                        text: focusedPassageSelection.excerpt,
                      }
                    : null
                }
                onSaveQaHistory={(qaHistory) => handleSaveCreativeData({ qaHistory })}
                onJumpToSection={navigateToSection}
                onInspectCitation={handleInspectCitation}
                onTurnInsightIntoStudioDraft={handleTurnQaInsightIntoStudio}
                onTurnInsightIntoDevelop={handleTurnQaInsightIntoDevelop}
                onResetReaderBoundary={resetReaderBoundary}
                onClose={() => setCompanionState((prev) => ({ ...prev, kind: 'none' }))}
              />
            )}

            {companionState.kind === 'citation' && !readerProjection.isReaderScoped && (
              <div className="space-y-3" data-testid="companion-citation-diff">
                {(() => {
                  if (!companionCitationAnchor) {
                    return (
                      <div className="rounded-lg border border-pcc-line bg-pcc-canvas p-3 text-[11px] text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-muted">
                        Click any citation or issue anchor in Story Q&amp;A or Review to inspect exact archived-vs-current UTF-16 diffs here.
                      </div>
                    );
                  }
                  const card = resolveCitationDiffCard(activeProject, companionCitationAnchor);
                  return (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                            {card.label}
                          </div>
                          <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                            {card.targetTitle} · <span className="font-mono tabular-nums">{card.status}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setInspectorCitationFocus(companionCitationAnchor);
                            setShowContextInspector(true);
                          }}
                          className="shrink-0 rounded border border-pcc-line px-2 py-1 text-[11px] font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line"
                        >
                          Full Inspector
                        </button>
                      </div>
                      <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                        {card.explanation}
                      </p>
                      <div className="rounded border border-pcc-line bg-pcc-canvas p-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                        <div className="text-[10px] font-semibold uppercase text-pcc-muted">
                          Archived Quote (r{card.anchoredRevision ?? '?'} · {card.archivedSpan.startOffset}..{card.archivedSpan.endOffset})
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-[11px] text-pcc-ink dark:text-pcc-dark-ink">
                          “{card.archivedSpan.quote}”
                        </p>
                      </div>
                      {card.resolvedSpan && (
                        <div className="rounded-lg border border-pcc-evidence-ink/35 bg-pcc-evidence p-2 dark:border-pcc-dark-evidence-ink/35 dark:bg-pcc-dark-evidence">
                          <div className="text-[10px] font-semibold uppercase text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink pcc-tabular">
                            Current Verified Span ({card.resolvedSpan.startOffset}..{card.resolvedSpan.endOffset})
                          </div>
                          <p className="pcc-editorial mt-1 whitespace-pre-wrap text-[12px] text-pcc-ink dark:text-pcc-dark-ink">
                            {card.resolvedSpan.contextBefore}
                            <mark className="rounded bg-pcc-evidence-ink/20 px-0.5 text-pcc-ink dark:bg-pcc-dark-evidence-ink/25 dark:text-pcc-dark-ink">
                              {card.resolvedSpan.excerpt}
                            </mark>
                            {card.resolvedSpan.contextAfter}
                          </p>
                        </div>
                      )}
                      {card.sourceKind === 'manuscript' && (
                        <button
                          type="button"
                          onClick={() => navigateToSection(card.targetId)}
                          className="rounded border border-pcc-action/40 bg-pcc-surface px-2.5 py-1 text-[11px] font-semibold text-pcc-action hover:bg-pcc-canvas dark:bg-pcc-dark-surface"
                        >
                          Jump to Section
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {companionState.kind === 'entity' && (
              <div className="space-y-3">
                <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Canonical Entities ({readerProjection.permittedEntities.length})
                  {readerProjection.isReaderScoped ? ' · Reader Scoped' : ''}
                </div>
                <div className="space-y-2">
                  {readerProjection.permittedEntities.map((entity) => (
                    <div
                      key={entity.id ?? entity.name}
                      className="pcc-canon-surface rounded-lg border p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          {entity.name}
                        </span>
                        <span className="text-[10px] uppercase text-pcc-muted dark:text-pcc-dark-muted">
                          {entity.category}
                        </span>
                      </div>
                      {entity.description && (
                        <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                          {entity.description}
                        </p>
                      )}
                    </div>
                  ))}
                  {readerProjection.permittedEntities.length === 0 && (
                    <p className="text-pcc-muted dark:text-pcc-dark-muted">
                      No canonical entities visible in current scope. Add or analyze in World.
                    </p>
                  )}
                </div>
              </div>
            )}

            {companionState.kind === 'story-bible' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    Story Bible Overview
                  </span>
                  <button
                    type="button"
                    onClick={() => openPlan('story-bible')}
                    className="rounded border border-pcc-line px-2 py-0.5 text-[11px] hover:bg-pcc-canvas dark:border-pcc-dark-line"
                  >
                    Edit in World
                  </button>
                </div>
                {readerProjection.withheldStoryBibleNotice && (
                  <p className="rounded border border-pcc-stale-ink/35 bg-pcc-stale px-2.5 py-1.5 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
                    {readerProjection.withheldStoryBibleNotice}
                  </p>
                )}
                {(readerProjection.isReaderScoped
                  ? Object.entries(readerProjection.permittedStoryBible).map(([fieldKey, value]) => [fieldKey, { value }] as const)
                  : Object.entries(snapshot.storyBible)
                ).map(([fieldKey, entry]) => {
                  const fieldObj = entry as { value?: string };
                  const displayVal = readerProjection.isReaderScoped
                    ? fieldObj.value || '(Unset)'
                    : fieldObj?.value || '(Unset)';
                  return (
                    <div key={fieldKey} className="pcc-canon-surface rounded-lg border p-2.5">
                      <div className="text-[10px] font-semibold uppercase text-pcc-muted dark:text-pcc-dark-muted">
                        {fieldKey}
                      </div>
                      <div className="mt-0.5 text-pcc-ink dark:text-pcc-dark-ink">
                        {displayVal}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(companionState.kind === 'story-map' || companionState.kind === 'source') && (
              <div className="space-y-2">
                <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Manuscript Scene Index ({readerProjection.permittedSections.length})
                </div>
                {readerProjection.permittedSections.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => navigateToSection(sec.id)}
                    className="w-full rounded-lg border border-pcc-line bg-pcc-canvas p-2 text-left hover:border-pcc-action dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  >
                    <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      {sec.title || 'Untitled Section'}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                      {sec.text.slice(0, 120) || '(Empty)'}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Project-Scoped Pinned Story Elements Strip (`D7`) */}
            <CompanionPinnedElements
              pins={visiblePinnedElements}
              readerScoped={readerScopedPinStrip}
              projectName={activeProject.name}
              onOpenPin={(pin) => {
                if (pin.kind === 'section') {
                  navigateToSection(pin.targetId);
                } else {
                  navigateToEntity(pin.targetId);
                }
              }}
              onUnpin={(pin) =>
                handleTogglePinElement({
                  kind: pin.kind,
                  targetId: pin.targetId,
                  label: pin.label,
                })
              }
            />

            {companionState.kind === 'original-reference' && (
              <div className="space-y-3" data-testid="companion-original-reference">
                <div className="pcc-reference-surface rounded-lg p-2.5 text-[11px]">
                  <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    ◌ Read-Only Original Story Reference
                  </div>
                  <div className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">
                    Active Write Target: <strong>{activeProject.name}</strong> (r{activeProject.revision})
                  </div>
                </div>
                {readerProjection.permittedSections.map((sec) => (
                  <div
                    key={sec.id}
                    className="pcc-reference-surface rounded-lg p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                        {sec.title || 'Untitled Section'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleTogglePinElement({
                            kind: 'section',
                            targetId: sec.id,
                            label: sec.title || 'Untitled Section',
                          })
                        }
                        className="rounded border border-pcc-control bg-pcc-surface px-1.5 py-0.5 text-[10px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface"
                      >
                        Pin
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap font-serif text-[12px] leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
                      {sec.text.slice(0, 600)}
                      {sec.text.length > 600 ? '…' : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {companionState.kind === 'alternative-compare' && !readerProjection.isReaderScoped && (
              <div className="space-y-3" data-testid="companion-alternative-compare">
                <div className="pcc-reference-surface rounded-lg p-2.5 text-[11px]">
                  <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    ◌ Side-by-Side Alternative Diff (Read-Only)
                  </div>
                  <div className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">
                    Active Write Target: <strong>{activeProject.name}</strong>
                  </div>
                </div>
                {savedProjects.filter((p) => p.id !== activeProject.id).length === 0 ? (
                  <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    Create an Alternative Project from Story Lab or E3 Proposal Review to compare branches side by side.
                  </p>
                ) : (
                  (() => {
                    const otherProjects = savedProjects.filter((p) => p.id !== activeProject.id);
                    const compareTarget =
                      otherProjects.find((p) => p.id === companionCompareProjectId) ?? otherProjects[0];
                    const diff = compareProjectsLocally(activeProject, compareTarget);
                    return (
                      <div className="space-y-2.5">
                        <select
                          aria-label="Select alternative project to compare"
                          value={compareTarget.id}
                          onChange={(e) => setCompanionCompareProjectId(e.target.value)}
                          className="w-full rounded-md border border-pcc-control bg-pcc-surface px-2 py-1 text-xs dark:border-pcc-dark-control dark:bg-pcc-dark-surface"
                        >
                          {otherProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (r{p.revision})
                            </option>
                          ))}
                        </select>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <div className="pcc-canon-surface rounded-lg p-2">
                            <div className="text-pcc-muted dark:text-pcc-dark-muted">Changed Sections</div>
                            <div className="font-bold pcc-tabular">
                              {diff.summaryCounts.modifiedSections +
                                diff.summaryCounts.addedSections +
                                diff.summaryCounts.removedSections}
                            </div>
                          </div>
                          <div className="pcc-canon-surface rounded-lg p-2">
                            <div className="text-pcc-muted dark:text-pcc-dark-muted">Changed Entities</div>
                            <div className="font-bold pcc-tabular">{diff.summaryCounts.changedEntities}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setProjectHubInitialView('multiverse');
                            navigateWithFlush(() => setWorkspaceMode('projects'));
                          }}
                          className="w-full rounded-lg border border-pcc-action bg-pcc-surface px-2.5 py-1.5 text-xs font-semibold text-pcc-action hover:bg-pcc-mat dark:border-pcc-dark-action dark:bg-pcc-dark-surface dark:text-pcc-dark-action dark:hover:bg-pcc-dark-mat"
                        >
                          Open Full Multiverse &amp; Selective Transfer →
                        </button>
                      </div>
                    );
                  })()
                )}
              </div>
            )}

            {companionState.kind === 'studio' && (
              <CreativeStudioWorkspace
                key={`companion-studio:${activeProject.id}`}
                project={studioScopedProject}
                aiConfigured={aiPlanActions.aiConfigured}
                disclosureMode="calm"
                activeSessionId={activeStudioSessionId}
                onSelectSessionId={setActiveStudioSessionId}
                onSaveCreativeData={handleSaveCreativeData}
                onReviewUnifiedProposal={(proposal) =>
                  handleOpenUnifiedProposalReview(proposal, 'diff')
                }
                onOpenContextInspector={() => {
                  setInspectorCitationFocus(null);
                  setShowContextInspector(true);
                }}
                onNavigateToWorldOutput={() => navigateWithFlush(() => setWorkspaceMode('world'))}
                readerPerspectiveState={readerPerspectiveState}
                onExitReaderMode={resetReaderBoundary}
                onSaveLocks={handleSaveCreativeLocks}
                onSaveAsAlternativeProject={(proposal, newName, originSandbox) =>
                  handleSaveAsAlternativeProject(activeProjectRef.current, newName, {
                    stagedProposal: proposal,
                    originSandbox: originSandbox ?? null,
                  })
                }
                onOpenAlternativeProject={(projectId) => {
                  navigateWithFlush(() => {
                    handleSwitchProject(projectId);
                    setWorkspaceMode('write');
                  });
                }}
                onOpenOriginalCompanion={() =>
                  setCompanionState((prev) => ({ ...prev, kind: 'original-reference' }))
                }
              />
            )}
          </div>
        </aside>
      )}
      </div>

      <ReviewDiffModal
        isOpen={isReviewModalOpen}
        activeProject={activeProject}
        mode={mode}
        pendingDecisions={pendingDecisions}
        stagedDecisionDrafts={stagedDecisionDrafts}
        reviewDiffModel={reviewDiffModel}
        consistencyIssues={consistencyIssues}
        onClose={closeReviewModal}
        onApplyDecisions={planHandlers.handleApplyDecisions}
        onRestoreRevision={planHandlers.handleRestoreRevision}
        onOpenStoryBible={() => setRightPanelTab('story-bible')}
      />

      <InfoModal isOpen={showInfoModal} onClose={() => setShowInfoModal(false)} />

      <AiSettingsModal isOpen={showAiSettings} onClose={() => setShowAiSettings(false)}>
        <ChunkErrorBoundary
          resetKey={`ai-settings:${showAiSettings ? 'open' : 'closed'}`}
          viewLabel="AI settings"
          onRetry={retryAiConnectionsPanel}
          onReturnToWorkspace={() => setShowAiSettings(false)}
          returnLabel="Close"
        >
          <Suspense fallback={<LazyViewFallback label="AI settings" />}>
            <AiConnectionsPanel
              project={activeProject}
              operationHistory={allOperationHistory}
              onDismissOperation={handleDismissOperation}
            />
          </Suspense>
        </ChunkErrorBoundary>
      </AiSettingsModal>

      <NarrativeSearchModal
        isOpen={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        project={activeProject}
        readerProjection={readerProjection}
        onJumpToSection={(sectionId) =>
          navigateToSection(sectionId, () => setShowSearchModal(false))
        }
        onOpenAiSettings={() => {
          setShowSearchModal(false);
          openAiSettingsModal();
        }}
      />

      <ContextInspectorModal
        key={inspectorCitationFocus ? `ctx-${inspectorCitationFocus.id}` : 'ctx-default'}
        isOpen={showContextInspector && !readerProjection.isReaderScoped}
        onClose={() => setShowContextInspector(false)}
        project={activeProject}
        activeSectionId={focusedSectionId ?? manuscriptSections(activeProject)[0]?.id}
        readerProjection={readerProjection}
        focusCitationAnchor={inspectorCitationFocus}
        onOpenLocksManager={() => {
          if (readerProjection.isReaderScoped) return;
          setShowContextInspector(false);
          setUnifiedProposalInitialTab('locks');
          setShowUnifiedProposalModal(true);
        }}
      />

      {!readerProjection.isReaderScoped && showUnifiedProposalModal && proposalTargetProjectId && !proposalModalProject && (
        <div role="alert" className="fixed inset-x-4 top-4 z-[120] mx-auto max-w-xl rounded-lg border border-pcc-danger-ink/30 bg-pcc-surface p-4 text-sm shadow-lg dark:bg-pcc-dark-surface">
          <p className="font-semibold">The proposal target project is no longer available.</p>
          <p className="mt-1">The review cannot show or apply a proposal against a different project.</p>
          <button
            type="button"
            className="mt-3 rounded border border-pcc-line px-3 py-1.5 font-semibold"
            onClick={() => {
              setShowUnifiedProposalModal(false);
              setProposalTargetProjectId(null);
            }}
          >
            Close review
          </button>
        </div>
      )}

      {!readerProjection.isReaderScoped && proposalModalProject && (
      <UnifiedProposalReviewModal
        isOpen={showUnifiedProposalModal}
        onClose={() => {
          setShowUnifiedProposalModal(false);
          setProposalTargetProjectId(null);
        }}
        project={proposalModalProject}
        proposal={activeUnifiedProposal}
        lastUndoProposal={
          proposalModalProject.id === activeProject.id ? lastUndoProposal : null
        }
        targetProjectLabel={
          proposalModalProject.id !== activeProject.id ? proposalModalProject.name : undefined
        }
        onApplyProposal={handleApplyUnifiedProposal}
        onSaveProposalDraft={
          proposalModalProject.id === activeProject.id ? handleSaveProposalDraft : undefined
        }
        onDeleteProposalDraft={
          proposalModalProject.id === activeProject.id ? handleDeleteProposalDraft : undefined
        }
        onClearRevertedReceipts={
          proposalModalProject.id === activeProject.id ? handleClearRevertedProposalReceipts : undefined
        }
        onSaveLocks={
          proposalModalProject.id === activeProject.id ? handleSaveCreativeLocks : undefined
        }
        onSaveAsAlternativeProject={(proposal, newName) =>
          handleSaveAsAlternativeProject(proposalModalProject, newName, {
            stagedProposal: proposal,
          })
        }
        onOpenAlternativeProject={(projectId) =>
          handleSwitchProject(projectId, () => setWorkspaceMode('write'))
        }
        initialTab={unifiedProposalInitialTab}
      />
      )}

      <CommandPaletteModal
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        project={activeProject}
        readerProjection={readerProjection}
        onNavigateWorkspace={(modeKey) => {
          navigateWithFlush(() => setWorkspaceMode(modeKey));
        }}
        onJumpToSection={navigateToSection}
        onInspectEntity={navigateToEntity}
        onOpenCreativeSession={(sessionId) => {
          navigateWithFlush(() => {
            const sessionExists = (activeProjectRef.current.narrative?.creativeSessions ?? [])
              .some((session) => session.id === sessionId);
            if (!sessionExists) {
              setStatusNotification('That Creative Studio session is no longer available.');
              return;
            }
            setActiveStudioSessionId(sessionId);
            setWorkspaceMode('studio');
          });
        }}
        onOpenCompanion={(kind) => {
          setCompanionState((prev) => ({
            ...prev,
            kind,
          }));
        }}
        onOpenSearch={() => setShowSearchModal(true)}
        onOpenContextInspector={() => {
          setInspectorCitationFocus(null);
          setShowContextInspector(true);
        }}
        onOpenProposalsLocks={() => {
          setProposalTargetProjectId(null);
          setUnifiedProposalInitialTab('diff');
          setShowUnifiedProposalModal(true);
        }}
        onOpenStudioSubView={(subView) => {
          navigateWithFlush(() => {
            setRequestedStudioSubView({ view: subView, seq: Date.now() });
            setWorkspaceMode('studio');
          });
        }}
        onOpenMultiverse={() => {
          navigateWithFlush(() => {
            setProjectHubInitialView('multiverse');
            setWorkspaceMode('projects');
          });
        }}
        onApplyWorkspacePreset={handleApplyWorkspacePreset}
      />
    </div>
  );
}

export default App;
