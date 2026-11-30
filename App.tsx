/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ContextualInspector, { type RightPanelTab } from './components/ContextualInspector';
import DecisionInboxPanel from './components/DecisionInboxPanel';
import Header from './components/Header';
import InfoModal from './components/InfoModal';
import OutputDisplay from './components/OutputGallery';
import PromptInput from './components/PromptInput';
import WorkspaceBottomBar from './components/WorkspaceBottomBar';
import { CompanionAlternativeCompare } from './components/companion/CompanionAlternativeCompare';
import { CompanionCitationCard } from './components/companion/CompanionCitationCard';
import { DualPaneCompanion } from './components/companion/DualPaneCompanion';
import ManuscriptEditor from './components/manuscript/ManuscriptEditor';
import HistoryPanel from './components/inspector/HistoryPanel';
import CreateProjectDialog from './components/projects/CreateProjectDialog';
import AdaptivePlanWorkspace, {
  type PlanInspectorDestination,
  type WorldVisualizationTab,
} from './components/workspace/AdaptivePlanWorkspace';
import AiSettingsModal from './components/workspace/AiSettingsModal';
import ChunkErrorBoundary, { createRetryableLazy } from './components/workspace/ChunkErrorBoundary';
import { CommandPaletteModal } from './components/workspace/CommandPaletteModal';
import { ContextInspectorModal } from './components/workspace/ContextInspectorModal';
import {
  CreativeStudioWorkspace,
  type StudioSubView,
} from './components/workspace/CreativeStudioWorkspace';
import { MobileWorkspaceNav } from './components/workspace/MobileWorkspaceNav';
import { NarrativeSearchModal } from './components/workspace/NarrativeSearchModal';
import OperationActivityStrip from './components/workspace/OperationActivityStrip';
import ReviewDiffModal from './components/workspace/ReviewDiffModal';
import StorageAlertBanner, { type StorageConflictAlert } from './components/workspace/StorageAlertBanner';
import {
  StoryDevelopmentWorkspace,
  type PassageFocusAnchor,
} from './components/workspace/StoryDevelopmentWorkspace';
import { UnifiedProposalReviewModal } from './components/workspace/UnifiedProposalReviewModal';
import { ResumeWorkBanner, WorkspaceNavBar } from './components/workspace/WorkspaceNavBar';
import type { PendingProposalReview } from './components/workspace/review/proposalReviewContext';
import { DualAxisScrubberBar } from './components/world/DualAxisScrubberBar';
import { WorldCanvasHost } from './components/world/WorldCanvasHost';
import { createSampleProject } from './lib/canonicalModel';
import {
  shouldAllowNonDestructiveOverlay,
  type DraftFlushResult,
} from './lib/controller/navigationFlush';
import {
  evaluateProposalReceiptCapacity,
  executeMetadataPersistence,
  resolveLateProposalCommitPublication,
  resolveProposalModalProject,
  upsertProjectInSavedList,
  type MetadataPersistenceNotices,
} from './lib/controller/projectListSync';
import { getReadableErrorMessage, useAiPlanActions } from './lib/controller/useAiPlanActions';
import { useAiTicketState } from './lib/controller/useAiTicketState';
import { useCanonicalPlanHandlers, useGlobalWorkspaceShortcuts } from './lib/controller/useCanonicalPlanHandlers';
import { useDurableWorkspaceActions } from './lib/controller/useDurableWorkspaceActions';
import {
  AUTO_BACKUP_PREF_KEY,
  useNarrativeWorkflowActions,
} from './lib/controller/useNarrativeWorkflowActions';
import { useProjectCreationAndRestore } from './lib/controller/useProjectCreationAndRestore';
import { useProjectPersistence } from './lib/controller/useProjectPersistence';
import {
  attachReceiptToCommittedProject,
  useProposalDraftActions,
} from './lib/controller/useProposalDraftActions';
import { useProviderHubStatus } from './lib/controller/useProviderHubStatus';
import { useReaderScopedProjections } from './lib/controller/useReaderScopedProjections';
import {
  useWorkspaceNavigation,
  type MobileWorkspaceTab,
} from './lib/controller/useWorkspaceNavigation';
import { useWorkspaceOperations } from './lib/controller/useWorkspaceOperations';
import { useWorkspacePreferences } from './lib/controller/useWorkspacePreferences';
import {
  createUndoRedoState,
  serializeUndoHistory,
  type UndoRedoState,
} from './lib/historyEngine';
import type { CitationAnchorInput } from './lib/narrative/context/citationAnchorResolver';
import { manuscriptSections } from './lib/narrative/manuscriptModel';
import {
  buildUnifiedProposalFromBatchEdit,
  prepareUnifiedProposalAtomicCommit,
} from './lib/narrative/proposals/unifiedProposalEngine';
import {
  buildReaderScopedProjection,
  DEFAULT_READER_PERSPECTIVE_STATE,
  resetReaderBoundaryForProject,
  type ReaderPerspectiveState,
} from './lib/narrative/readerScope';
import { parseProjectBackup } from './lib/narrative/recovery';
import { applyCreativeWorkspaceMetadataToProject } from './lib/narrative/sessions/creativeSessionEngine';
import {
  buildReviewDiffModel,
  prepareProjectSwitch,
  refreshArtifactsCurrentness,
  runAsyncAnalysisSlot,
  type SerializedSaveOptions,
} from './lib/projectController';
import { buildStartupAnalysisProviderInputs } from './lib/promptBuilder';
import {
  deleteProjectCompletely,
  loadProjectsFromLocalStorage,
  setCachedProjectSelection,
  type IndexedDbLoadStatus,
} from './lib/storageEngine';
import {
  buildContentExportEntries,
  createProjectExportHandlers,
} from './lib/workspace/projectExports';
import { getSavePresentation } from './lib/workspace/savePresentation';
import {
  readBrowserWorkspacePreference,
  readLaunchBehaviorPreference,
  writeBrowserWorkspacePreference,
  type WorkspaceMode,
} from './lib/workspacePreference';
import { analyzePromptToBeliefGraph, generateClarifications } from './services/apiClient';
import { MAX_PROMPT_CHARS, validateEffectivePromptLength } from './shared/schemas';
import type {
  BatchEditProposalResult,
  CreativeProject,
  StoryBibleFields,
} from './shared/types';
import type { UnifiedProposal } from './shared/unifiedProposalTypes';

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

function readInitialAutoBackupPref(): boolean {
  try {
    return window.localStorage?.getItem(AUTO_BACKUP_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function resolveInitialProject(
  initialData: ReturnType<typeof loadProjectsFromLocalStorage>
): CreativeProject {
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

  // Core project & undo state
  const [savedProjects, setSavedProjects] = useState<CreativeProject[]>(initialData.projects);
  const [project, setProject] = useState<CreativeProject>(initialProject);
  const [undoState, setUndoState] = useState<UndoRedoState>(() =>
    createUndoRedoState(initialProject.snapshot, initialProject.revisions, initialProject.undoHistory)
  );
  const snapshot = undoState.present;
  const mode = snapshot.mode;

  // Workspace navigation & selection state
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() =>
    readLaunchBehaviorPreference() === 'open-library'
      ? 'projects'
      : readBrowserWorkspacePreference()
  );
  const lastStableWorkspaceModeRef = useRef<'write' | 'plan'>(
    workspaceMode === 'write' || workspaceMode === 'plan' ? workspaceMode : 'write'
  );
  const [worldView, setWorldView] = useState<WorldVisualizationTab>('story-map');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<RightPanelTab>('inspector');
  const [mobileTab, setMobileTab] = useState<MobileWorkspaceTab>('graph');
  const [adoptArtifactId, setAdoptArtifactId] = useState<string>();
  const [focusedSectionId, setFocusedSectionId] = useState<string>();
  const [historyTarget, setHistoryTarget] = useState<{ id: string; sequence: number } | null>(null);
  const [resumedProposalReview, setResumedProposalReview] = useState<PendingProposalReview>();
  const [activeStudioSessionId, setActiveStudioSessionId] = useState<string | null>(null);
  const [requestedStudioSubView, setRequestedStudioSubView] = useState<{
    view: StudioSubView | 'story-lab';
    seq: number;
  } | null>(null);
  const [projectHubInitialView, setProjectHubInitialView] = useState<
    'projects' | 'multiverse' | 'recovery' | 'history'
  >('projects');
  const [qaInitialQuestion, setQaInitialQuestion] = useState<string>('');
  const [focusedPassageSelection, setFocusedPassageSelection] =
    useState<PassageFocusAnchor | null>(null);
  const [companionCitationAnchor, setCompanionCitationAnchor] =
    useState<CitationAnchorInput | null>(null);
  const [inspectorCitationFocus, setInspectorCitationFocus] =
    useState<CitationAnchorInput | null>(null);
  const [companionCompareProjectId, setCompanionCompareProjectId] = useState<string>('');
  const [resumeBannerDismissed, setResumeBannerDismissed] = useState<boolean>(false);

  // Reader perspective state
  const [readerPerspectiveState, setReaderPerspectiveState] = useState<ReaderPerspectiveState>(
    DEFAULT_READER_PERSPECTIVE_STATE
  );
  const readerPerspectiveRef = useRef(readerPerspectiveState);
  useLayoutEffect(() => {
    readerPerspectiveRef.current = readerPerspectiveState;
  }, [readerPerspectiveState]);

  // Display preferences & global shortcut
  const {
    disclosureMode,
    setDisclosureMode,
    companionState,
    setCompanionState,
    isDarkMode,
    setIsDarkMode,
    prosePreference,
    setProsePreference,
    companionSwapped,
    setCompanionSwapped,
    showCommandPalette,
    setShowCommandPalette,
    proseCssVariables,
  } = useWorkspacePreferences();

  // Modal, overlay, and status state
  const [showOutputDrawer, setShowOutputDrawer] = useState<boolean>(false);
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
  const [autoAnalysisCallsUsed, setAutoAnalysisCallsUsed] = useState<number>(0);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState<boolean>(readInitialAutoBackupPref);
  const [statusNotification, setStatusNotification] = useState<string | null>(null);
  const [storageAlert, setStorageAlert] = useState<StorageConflictAlert | null>(null);

  // Proposal & review staging state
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
  const [lastUndoProposal, setLastUndoProposal] = useState<UnifiedProposal | null>(null);
  const [stagedBatchPreview, setStagedBatchPreview] = useState<BatchEditProposalResult | null>(null);
  const [stagedDecisionDrafts, setStagedDecisionDrafts] = useState<Record<string, string>>({});
  const [storyBibleErrors, setStoryBibleErrors] = useState<
    Partial<Record<keyof StoryBibleFields, string>>
  >({});
  const [focusedStoryBibleField, setFocusedStoryBibleField] = useState<{
    field: keyof StoryBibleFields;
    seq: number;
  } | null>(null);

  // Draft/flush & ticket authority refs
  const draftDirtyRef = useRef(false);
  const compositionPendingRef = useRef(false);
  const restorePendingRef = useRef(false);
  const flushDraftRef = useRef<(() => Promise<DraftFlushResult>) | null>(null);
  const hasLocalEditsSinceMountRef = useRef<boolean>(false);
  const reviewButtonRef = useRef<HTMLButtonElement | null>(null);

  const {
    inFlightTickets,
    cancelRequestedTicketKeys,
    setCancelRequestedTicketKeys,
    aiTicketAuthorityRef,
    analysisErrors,
    setAnalysisErrors,
    clarificationErrors,
    setClarificationErrors,
    galleryErrors,
    setGalleryErrors,
  } = useAiTicketState();

  // W6-D10: Persist workspace mode preference while keeping lastStableWorkspaceModeRef scoped to write/plan.
  useEffect(() => {
    if (workspaceMode === 'projects' || workspaceMode === 'import') return;
    if (workspaceMode === 'write' || workspaceMode === 'plan') {
      lastStableWorkspaceModeRef.current = workspaceMode;
    }
    writeBrowserWorkspacePreference(workspaceMode);
  }, [workspaceMode]);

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
    activeProjectRef.current = activeProject;
    undoStateRef.current = undoState;
    savedProjectsRef.current = savedProjects;
  }, [activeProject, undoState, savedProjects]);

  const publishCurrentProject = useCallback((current: CreativeProject, undo: UndoRedoState) => {
    activeProjectRef.current = current;
    undoStateRef.current = undo;
    setProject(current);
    setUndoState(undo);
  }, []);

  const saveCreativeDataRef = useRef<
    (
      updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1],
      notices?: MetadataPersistenceNotices
    ) => false | Promise<boolean>
  >(() => false);

  const navigation = useWorkspaceNavigation({
    activeProject,
    activeProjectRef,
    readerPerspectiveRef,
    draftDirtyRef,
    restorePendingRef,
    compositionPendingRef,
    flushDraftRef,
    workspaceMode,
    setWorkspaceMode,
    focusedSectionId,
    setFocusedSectionId,
    selectedEntityId,
    setSelectedEntityId,
    activeStudioSessionId,
    setActiveStudioSessionId,
    setRightPanelTab,
    setMobileTab,
    setHistoryTarget,
    setShowOutputDrawer,
    setDisclosureMode,
    setCompanionState,
    setShowAiSettings,
    setStatusNotification,
    saveCreativeDataRef,
  });
  const {
    allowNavigation,
    navigateWithFlush,
    navigateToSection,
    navigateToEntity,
    openAiSettingsModal,
    openPlan,
    handleSelectHeaderSection,
    handleApplyWorkspacePreset,
    handleExplorePassageInStudio,
    handleTurnQaInsightIntoStudio,
    handleTurnQaInsightIntoDevelop,
    resumeBreadcrumb,
    handleResumeBreadcrumb,
    handleOpenCreativeSession,
  } = navigation;

  const providerHub = useProviderHubStatus();

  const gateRef = useRef<() => 'pending' | 'ready' | 'unavailable' | 'blocked-read-error'>(
    () => 'pending'
  );
  const acceptReadStatusRef = useRef<(status: IndexedDbLoadStatus) => void>(() => {});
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
        if (
          next.activeProject !== activeProjectRef.current ||
          next.activeUndoState !== undoStateRef.current
        ) {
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
  }, [aiTicketAuthorityRef, setAnalysisErrors, setClarificationErrors]);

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

  // Reader perspective projections, scoped views, and guards
  const {
    consistencyIssues,
    readerProjection,
    visibleSelectedEntity,
    visibleSelectedRelationship,
    relationshipProjection,
    studioScopedProject,
    readerScopedPinStrip,
    displayedConsistencyIssues,
    visiblePinnedElements,
    readerTimelineAllowedSectionIds,
    resetReaderBoundary,
    guardAuthorWorkspaceWrite,
    guardAuthorCall,
    guardAuthorAsync,
    guardProjectExport,
  } = useReaderScopedProjections({
    activeProject,
    readerPerspectiveState,
    setReaderPerspectiveState,
    selectedEntityId,
    selectedRelationshipId,
    setStatusNotification,
  });

  // Operation center tracking & AI loading indicators
  const {
    activeOperations,
    allOperationHistory,
    handleReportOperation,
    handleDismissOperation,
    handleRecordProjectActivity,
    handleCancelActiveOperation,
    isGraphLoading,
    isClarificationsLoading,
    isBatchLoading,
    isGenerating,
    isPolishingPrompt,
  } = useWorkspaceOperations({
    activeProject,
    activeProjectRef,
    inFlightTickets,
    cancelRequestedTicketKeys,
    setCancelRequestedTicketKeys,
    aiTicketAuthorityRef,
    isReaderMode: readerPerspectiveState.mode === 'reader',
    setStatusNotification,
  });

  // Output, error, and export derivations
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

  const analysisError = analysisErrors[activeProject.id] ?? null;
  const clarificationError = clarificationErrors[activeProject.id] ?? null;
  const currentGalleryError = galleryErrors[activeProject.id]?.[mode] ?? null;

  const contentExports = useMemo(() => buildContentExportEntries(activeProject), [activeProject]);
  const projectExports = useMemo(
    () => createProjectExportHandlers(activeProject, contentExports, setStatusNotification),
    [activeProject, contentExports]
  );
  const hasManuscriptSections = manuscriptSections(activeProject).length > 0;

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

  // Kept in App.tsx for Reader guard and metadata persistence contract checks.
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
        persistDurably: (updatedProject, options) => flushProjectDurably(updatedProject, options),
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

  useLayoutEffect(() => {
    saveCreativeDataRef.current = handleSaveCreativeData;
  }, [handleSaveCreativeData]);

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
  }, [setCompanionState]);

  const {
    handleSaveProposalDraft,
    handleDeleteProposalDraft,
    handleClearRevertedProposalReceipts,
    handleOpenUnifiedProposalReview,
    handleTogglePinElement,
    handleSaveCreativeLocks,
  } = useProposalDraftActions({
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
  });

  const proposalModalProject = useMemo(
    () => resolveProposalModalProject(proposalTargetProjectId, activeProject, savedProjects),
    [proposalTargetProjectId, savedProjects, activeProject]
  );

  // Kept in App.tsx for atomic commit durability contract check.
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

  const {
    handleSaveAsAlternativeProject,
    handleExploreSaltLedgerSample,
    handleRestoreVerifiedProjectCopy,
  } = useProjectCreationAndRestore({
    activeProjectRef,
    savedProjectsRef,
    readerPerspectiveState,
    canWriteWorkspace,
    flushProjectDurably,
    selectProject,
    setSavedProjects,
    setFocusedSectionId,
    setWorkspaceMode,
    setStatusNotification,
  });

  const isWorldWorkspace = workspaceMode === 'world' || workspaceMode === 'plan';
  const showCompanionPane =
    companionState.kind !== 'none' &&
    workspaceMode !== 'projects' &&
    workspaceMode !== 'import';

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
        onLoadSampleProject={() => {
          if (guardAuthorWorkspaceWrite()) navigateWithFlush(handleResetSampleProject);
        }}
        savePresentation={savePresentation}
        providerStatusPill={providerHub.pillSummary}
        onOpenAiSettings={openAiSettingsModal}
        project={activeProject}
        projects={savedProjects}
        onSwitchProject={handleSwitchProject}
        onNewProject={() => {
          if (guardAuthorWorkspaceWrite()) navigateWithFlush(() => setCreateProjectOpen(true));
        }}
        onOpenImport={() => {
          if (guardAuthorWorkspaceWrite()) navigateWithFlush(() => setWorkspaceMode('import'));
        }}
        importDisabled={!hydrationSettled || readerPerspectiveState.mode === 'reader'}
        onOpenProjects={() => navigateWithFlush(() => setWorkspaceMode('projects'))}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        disclosureMode={disclosureMode}
        onToggleDisclosureMode={() =>
          setDisclosureMode((prev) => (prev === 'calm' ? 'deep' : 'calm'))
        }
        resumeBreadcrumb={resumeBreadcrumb}
        onResumeWork={() => handleResumeBreadcrumb()}
      />

      <ResumeWorkBanner
        breadcrumb={resumeBreadcrumb}
        currentWorkspaceMode={workspaceMode}
        dismissed={resumeBannerDismissed}
        onResume={() => handleResumeBreadcrumb(() => setResumeBannerDismissed(true))}
        onDismiss={() => setResumeBannerDismissed(true)}
      />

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
        onExportBackupJson={projectExports.exportBackupJson}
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

      <WorkspaceNavBar
        workspaceMode={workspaceMode}
        isWorldWorkspace={isWorldWorkspace}
        isReaderScoped={readerProjection.isReaderScoped}
        disclosureMode={disclosureMode}
        companionState={companionState}
        onOpenProjects={() => navigateWithFlush(() => setWorkspaceMode('projects'))}
        onSelectWorkspaceMode={(modeKey) => {
          navigateWithFlush(() => {
            setAdoptArtifactId(undefined);
            setWorkspaceMode(modeKey);
          });
        }}
        onApplyPreset={handleApplyWorkspacePreset}
        onToggleQaCompanion={() =>
          setCompanionState((prev) => ({
            ...prev,
            kind: prev.kind === 'qa' ? 'none' : 'qa',
          }))
        }
        onToggleDualPaneCompanion={() =>
          setCompanionState((prev) => ({
            ...prev,
            kind: prev.kind === 'none' ? 'entity' : 'none',
          }))
        }
        onOpenSearch={() => {
          if (
            shouldAllowNonDestructiveOverlay({
              isCompositionPending: () => compositionPendingRef.current,
              notify: setStatusNotification,
            })
          ) {
            setShowSearchModal(true);
          }
        }}
        onOpenContextInspector={() => {
          if (
            shouldAllowNonDestructiveOverlay({
              isCompositionPending: () => compositionPendingRef.current,
              notify: setStatusNotification,
            })
          ) {
            setShowContextInspector(true);
          }
        }}
        proposalsButton={
          !readerProjection.isReaderScoped && <button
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
          </button>
        }
        onOpenAiSettings={openAiSettingsModal}
      />

      {/* Main Split Workspace + Optional Dual-Pane Companion */}
      <div
        className={`flex min-h-0 flex-1 overflow-y-auto xl:overflow-hidden ${
          companionSwapped && showCompanionPane ? 'lg:flex-row-reverse' : ''
        }`}
      >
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
                if (!guardAuthorWorkspaceWrite()) {
                  throw new Error('Switch to Author Perspective before saving manuscript changes.');
                }
                return narrativeActions.saveManuscript(...args);
              }}
              flushDraftRef={flushDraftRef}
              hydrationGate={hydrationGate}
              initialArtifactId={adoptArtifactId}
              onDismissAdoption={() => setAdoptArtifactId(undefined)}
              focusedSectionId={focusedSectionId}
              aiConfigured={aiPlanActions.aiConfigured}
              onSaveWritingAlternative={(alternative) => {
                if (guardAuthorWorkspaceWrite()) {
                  narrativeActions.handleSaveWritingAlternative(alternative);
                }
              }}
              onExportDraft={(sections) => guardProjectExport(() => projectExports.exportUnsavedDraft(sections))}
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
              enabled={
                hydrationGate === 'ready' &&
                typeof window !== 'undefined' &&
                Boolean(window.indexedDB) &&
                !readerProjection.isReaderScoped
              }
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
                  const currentProjection = buildReaderScopedProjection(
                    current,
                    readerPerspectiveRef.current
                  );
                  if (selection) {
                    const exists = manuscriptSections(current).some(
                      (section) => section.id === selection.sectionId
                    );
                    const allowed =
                      !currentProjection.isReaderScoped ||
                      currentProjection.permittedSectionIds.has(selection.sectionId);
                    if (!exists || !allowed) {
                      setStatusNotification(
                        'That passage is no longer available in the current reader scope.'
                      );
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
                  onChangeState={(nextState) =>
                    navigateWithFlush(() => setReaderPerspectiveState(nextState))
                  }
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
                  exportReport={projectExports.exportEvidenceReport}
                  onIssueDisposition={guardAuthorCall(narrativeActions.handleIssueDisposition)}
                  onRunLocalDiagnostics={guardAuthorCall(narrativeActions.handleRunLocalDiagnostics)}
                  onRunSemanticDiagnostics={guardAuthorAsync(
                    narrativeActions.runSemanticDiagnostics,
                    () => null
                  )}
                  onApplyDiagnosticFix={async (...args) =>
                    guardAuthorWorkspaceWrite()
                      ? narrativeActions.handleApplyDiagnosticFix(...args)
                      : {
                          ok: false,
                          message: 'Switch to Author Perspective before applying a diagnostic fix.',
                        }
                  }
                  onNavigateTarget={(target) => {
                    if (readerProjection.isReaderScoped) {
                      if (target.sectionId) navigateToSection(target.sectionId);
                      else if (
                        target.entityId &&
                        readerProjection.permittedEntityIds.has(target.entityId)
                      ) {
                        navigateToEntity(target.entityId);
                      } else if (
                        target.relationshipId &&
                        readerProjection.permittedRelationships.some(
                          (rel) => rel.id === target.relationshipId
                        )
                      ) {
                        planHandlers.handleNavigateConsistencyTarget(target);
                      }
                      return;
                    }
                    planHandlers.handleNavigateConsistencyTarget(target);
                  }}
                  onApplyModelSyncProposal={guardAuthorAsync(
                    narrativeActions.handleApplyModelSyncProposal,
                    () => ({
                      ok: false,
                      message: 'Switch to Author Perspective before applying model sync.',
                    })
                  )}
                  onApplyManuscriptSyncPatch={guardAuthorAsync(
                    narrativeActions.handleApplyManuscriptSyncPatch,
                    () => ({
                      ok: false,
                      message: 'Switch to Author Perspective before applying manuscript sync.',
                    })
                  )}
                  onRecordSyncCheckpoint={guardAuthorCall(
                    narrativeActions.handleRecordSyncCheckpoint
                  )}
                  onUpdateAutomationPreferences={(...args) => {
                    if (guardAuthorWorkspaceWrite()) {
                      narrativeActions.handleUpdateAutomationPreferences(...args);
                    }
                  }}
                  autoAnalysisCallsUsed={autoAnalysisCallsUsed}
                  resumeProposalReview={
                    !readerProjection.isReaderScoped &&
                    resumedProposalReview?.projectId === activeProject.id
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
                      (!readerProjection.isReaderScoped ||
                        readerProjection.permittedSectionIds.has(target.sectionId))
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
            <div role="status" className="m-6 rounded-xl border border-pcc-line p-5 text-sm">
              Import is available in Author Perspective.
            </div>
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
                      : Promise.resolve({
                          ok: false,
                          error: 'Switch to Author Perspective before creating a project.',
                        })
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
                    guardAuthorWorkspaceWrite()
                      ? handleCreateNewProject(...args)
                      : Promise.resolve(false)
                  }
                  onExploreSaltLedgerSample={handleExploreSaltLedgerSample}
                  onRestoreVerifiedProjectCopy={handleRestoreVerifiedProjectCopy}
                  onReportOperation={handleReportOperation}
                  onRecordActivity={handleRecordProjectActivity}
                  hydrationGate={hydrationGate}
                  hasStorageAlert={Boolean(storageAlert && storageAlert.projectId === activeProject.id)}
                  onExportJsonBackup={projectExports.exportBackupJson}
                  onOpenReviewSync={() => navigateWithFlush(() => setWorkspaceMode('review'))}
                  historyContent={
                    <HistoryPanel
                      project={activeProject}
                      savedProjects={savedProjects}
                      historyTarget={historyTarget}
                      contentExports={contentExports.map(({ id, label }) => ({ id, label }))}
                      onExportJson={projectExports.exportBackupJson}
                      onExportStoryBibleMarkdown={projectExports.exportStoryBible}
                      onExportPromptText={projectExports.exportPromptText}
                      onExportManuscript={
                        snapshot.manuscriptVersionId ? projectExports.exportManuscript : undefined
                      }
                      onExportManuscriptDocx={
                        hasManuscriptSections ? projectExports.exportManuscriptDocx : undefined
                      }
                      onExportManuscriptText={
                        hasManuscriptSections ? projectExports.exportManuscriptText : undefined
                      }
                      onExportContent={projectExports.exportContent}
                      onExportContentBundle={projectExports.exportContentBundle}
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
                  openImport={() => {
                    if (guardAuthorWorkspaceWrite()) {
                      navigateWithFlush(() => setWorkspaceMode('import'));
                    }
                  }}
                  restore={async (...args) => {
                    if (!guardAuthorWorkspaceWrite()) {
                      return { ok: false, error: 'Switch to Author Perspective before importing.' };
                    }
                    return handleImportProjectJson(...args);
                  }}
                  restoreArchiveProjects={async (...args) => {
                    if (!guardAuthorWorkspaceWrite()) {
                      return {
                        ok: false,
                        count: 0,
                        remainingProjects: savedProjects,
                        error: 'Switch to Author Perspective before restoring an archive.',
                      };
                    }
                    return handleRestoreArchiveProjects(...args);
                  }}
                  downloadBackup={projectExports.exportBackupRecord}
                  onExportManuscriptDocx={
                    hasManuscriptSections ? projectExports.exportManuscriptDocx : undefined
                  }
                  onExportManuscriptText={
                    hasManuscriptSections ? projectExports.exportManuscriptText : undefined
                  }
                  onExportStoryBible={projectExports.exportStoryBible}
                  onExportPrompt={projectExports.exportPromptText}
                  onExportIssuesAudit={projectExports.exportIssuesAudit}
                  onDownloadAllProjectsArchive={projectExports.downloadArchive}
                  autoBackupEnabled={autoBackupEnabled}
                  onToggleAutoBackup={narrativeActions.handleToggleAutoBackup}
                />
              </Suspense>
            </ChunkErrorBoundary>
          )}

          <div
            className={isWorldWorkspace ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}
          >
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
                  onChangeState={(nextState) =>
                    navigateWithFlush(() => setReaderPerspectiveState(nextState))
                  }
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
                ) : (
                  <DecisionInboxPanel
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
                )
              }
              graphControls={
                readerProjection.isReaderScoped ? (
                  <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary">
                    Prompt controls are available in Author Perspective.
                  </div>
                ) : (
                  <PromptInput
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
                )
              }
              graphCanvas={
                <WorldCanvasHost
                  worldView={worldView}
                  activeProject={activeProject}
                  readerProjection={readerProjection}
                  timelineAllowedSectionIds={
                    readerProjection.isReaderScoped ? readerTimelineAllowedSectionIds : undefined
                  }
                  isGraphLoading={isGraphLoading}
                  analysisError={analysisError}
                  visibleSelectedEntity={visibleSelectedEntity}
                  visibleSelectedRelationship={visibleSelectedRelationship}
                  consistencyIssues={consistencyIssues}
                  relationshipProjection={relationshipProjection}
                  onSelectEntity={(entity, openMobileInspector) => {
                    setSelectedEntityId(entity ? (entity.id ?? entity.name) : null);
                    if (entity) {
                      setSelectedRelationshipId(null);
                      setRightPanelTab('inspector');
                      if (openMobileInspector) setMobileTab('inspector');
                    }
                  }}
                  onSelectRelationship={(relationship) => {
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
                  onInspectStoryField={(field) => {
                    setFocusedStoryBibleField({ field, seq: Date.now() });
                    setRightPanelTab('story-bible');
                    setMobileTab('inspector');
                  }}
                  onJumpToSection={navigateToSection}
                  onSaveCreativeData={handleSaveCreativeData}
                  onOpenMindMapSessionInStudio={(sessionId) => {
                    setActiveStudioSessionId(sessionId);
                    navigateWithFlush(() => setWorkspaceMode('studio'));
                  }}
                />
              }
              generatedOutput={
                readerProjection.isReaderScoped ? (
                  <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary">
                    Generated output is unavailable in Reader Perspective.
                  </div>
                ) : (
                  <OutputDisplay
                    key={activeProject.id}
                    originalIdea={snapshot.originalIdea}
                    refinedPrompt={snapshot.refinedPrompt}
                    freeformNotes={snapshot.freeformNotes}
                    onChangeFreeformNotes={planHandlers.handleSetFreeformNotes}
                    onPolishPromptWithAi={aiPlanActions.handlePolishPromptWithAi}
                    isPolishingPrompt={isPolishingPrompt}
                    polishProposal={aiPlanActions.activePolishProposal}
                    isPolishStale={Boolean(
                      aiPlanActions.polishValidation && !aiPlanActions.polishValidation.ok
                    )}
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
                )
              }
              contextualInspector={
                <ContextualInspector
                  readerMode={readerProjection.isReaderScoped}
                  activeTab={
                    readerProjection.isReaderScoped && rightPanelTab === 'history'
                      ? 'story-bible'
                      : rightPanelTab
                  }
                  historyTarget={readerProjection.isReaderScoped ? null : historyTarget}
                  onSelectTab={(tab) => {
                    if (readerProjection.isReaderScoped && tab === 'history') {
                      setStatusNotification(
                        'Project history and exports are available in Author Perspective.'
                      );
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
                  onAttributeChange={guardAuthorCall(planHandlers.handleAttributeChange)}
                  onRenameEntity={guardAuthorCall(planHandlers.handleRenameEntity)}
                  onAddEntity={guardAuthorCall(planHandlers.handleAddEntity)}
                  onUpsertRelationship={guardAuthorCall(planHandlers.handleUpsertRelationship)}
                  onUpdateRelationshipById={guardAuthorCall(planHandlers.handleUpdateRelationshipById)}
                  onRemoveRelationship={guardAuthorCall(planHandlers.handleRemoveRelationship)}
                  onUpdateStoryBible={(...args) => {
                    if (guardAuthorWorkspaceWrite()) planHandlers.handleUpdateStoryBible(...args);
                  }}
                  onConfirmPendingStoryBible={guardAuthorCall(
                    planHandlers.handleConfirmPendingStoryBible
                  )}
                  storyBibleErrors={storyBibleErrors}
                  focusedStoryBibleField={focusedStoryBibleField}
                  consistencyIssues={displayedConsistencyIssues}
                  onNavigateConsistencyTarget={(target) => {
                    if (!readerProjection.isReaderScoped) {
                      planHandlers.handleNavigateConsistencyTarget(target);
                    } else if (target.sectionId) {
                      navigateToSection(target.sectionId);
                    } else if (
                      target.entityId &&
                      readerProjection.permittedEntityIds.has(target.entityId)
                    ) {
                      navigateToEntity(target.entityId);
                    }
                  }}
                  onRestoreRevision={guardAuthorCall(planHandlers.handleRestoreRevision)}
                  onSwitchProject={handleSwitchProject}
                  onCreateNewProject={guardAuthorCall(handleCreateNewProject)}
                  onDeleteProject={(projectId) => {
                    if (guardAuthorWorkspaceWrite()) handleDeleteProject(projectId);
                  }}
                  onExportJson={() => guardProjectExport(projectExports.exportBackupJson)}
                  onExportStoryBibleMarkdown={() => guardProjectExport(projectExports.exportStoryBible)}
                  onExportPromptText={() => guardProjectExport(projectExports.exportPromptText)}
                  onExportManuscript={
                    snapshot.manuscriptVersionId && !readerProjection.isReaderScoped
                      ? projectExports.exportManuscript
                      : undefined
                  }
                  onExportManuscriptDocx={
                    hasManuscriptSections && !readerProjection.isReaderScoped
                      ? projectExports.exportManuscriptDocx
                      : undefined
                  }
                  onExportManuscriptText={
                    hasManuscriptSections && !readerProjection.isReaderScoped
                      ? projectExports.exportManuscriptText
                      : undefined
                  }
                  onOpenReviewDiagnostics={() => navigateWithFlush(() => setWorkspaceMode('review'))}
                  onJumpToSection={navigateToSection}
                  aiConfigured={aiPlanActions.aiConfigured}
                  onSendOpportunityToReview={guardAuthorCall(
                    narrativeActions.handleSendOpportunityToReview
                  )}
                  contentExports={
                    readerProjection.isReaderScoped
                      ? []
                      : contentExports.map(({ id, label }) => ({ id, label }))
                  }
                  onExportContent={(id) => guardProjectExport(() => projectExports.exportContent(id))}
                  onExportContentBundle={(ids) =>
                    guardProjectExport(() => void projectExports.exportContentBundle(ids))
                  }
                  onCreateOpportunity={guardAuthorCall(narrativeActions.handleCreateOpportunity)}
                  onCreateOpportunityBatch={guardAuthorCall(
                    narrativeActions.handleCreateOpportunitiesBatch
                  )}
                  onTransitionOpportunity={guardAuthorCall(
                    narrativeActions.handleTransitionOpportunity
                  )}
                  onImportProjectJson={guardAuthorAsync(handleImportProjectJson, () => ({
                    ok: false,
                    error: 'Switch to Author Perspective before importing a project.',
                  }))}
                  onPreviewProjectJson={parseProjectBackup}
                  isLoading={isGraphLoading}
                  allowedSectionIds={
                    readerProjection.isReaderScoped ? readerTimelineAllowedSectionIds : undefined
                  }
                  allowedEntityIds={
                    readerProjection.isReaderScoped ? readerProjection.permittedEntityIds : undefined
                  }
                  allowedRelationships={
                    readerProjection.isReaderScoped
                      ? readerProjection.permittedRelationships
                      : undefined
                  }
                  onOpenFullMindMap={() => setWorldView('mind-map')}
                  onOpenFullTimeline={() => setWorldView('timeline')}
                />
              }
            />

            <MobileWorkspaceNav
              mobileTab={mobileTab}
              pendingDecisionCount={pendingDecisionCount}
              onSelectMobileTab={setMobileTab}
            />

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

        {showCompanionPane && (
          <DualPaneCompanion
            companionState={companionState}
            companionSwapped={companionSwapped}
            activeProject={activeProject}
            studioScopedProject={studioScopedProject}
            readerPerspectiveState={readerPerspectiveState}
            readerProjection={readerProjection}
            visiblePinnedElements={visiblePinnedElements}
            readerScopedPinStrip={readerScopedPinStrip}
            storyBibleEntries={
              readerProjection.isReaderScoped
                ? Object.entries(readerProjection.permittedStoryBible).map(
                    ([fieldKey, value]) => [fieldKey, value] as const
                  )
                : Object.entries(snapshot.storyBible).map(
                    ([fieldKey, entry]) =>
                      [fieldKey, (entry as { value?: string })?.value] as const
                  )
            }
            aiConfigured={aiPlanActions.aiConfigured}
            qaInitialQuestion={qaInitialQuestion}
            focusedPassageSelection={focusedPassageSelection}
            activeStudioSessionId={activeStudioSessionId}
            citationContent={
              companionState.kind === 'citation' && !readerProjection.isReaderScoped ? (
                <CompanionCitationCard
                  project={activeProject}
                  anchor={companionCitationAnchor}
                  onOpenFullInspector={(anchor) => {
                    setInspectorCitationFocus(anchor);
                    setShowContextInspector(true);
                  }}
                  onJumpToSection={navigateToSection}
                />
              ) : null
            }
            alternativeCompareContent={
              companionState.kind === 'alternative-compare' && !readerProjection.isReaderScoped ? (
                <CompanionAlternativeCompare
                  activeProject={activeProject}
                  savedProjects={savedProjects}
                  compareProjectId={companionCompareProjectId}
                  onSelectCompareProjectId={setCompanionCompareProjectId}
                  onOpenFullMultiverse={() => {
                    setProjectHubInitialView('multiverse');
                    navigateWithFlush(() => setWorkspaceMode('projects'));
                  }}
                />
              ) : null
            }
            onChangeKind={(kind) => setCompanionState((prev) => ({ ...prev, kind }))}
            onChangeWidthPercent={(widthPercent) =>
              setCompanionState((prev) => ({ ...prev, widthPercent }))
            }
            onToggleSwap={() => setCompanionSwapped((prev) => !prev)}
            onExpandToWorkspace={(target) => navigateWithFlush(() => setWorkspaceMode(target))}
            onClose={() => setCompanionState((prev) => ({ ...prev, kind: 'none' }))}
            onSaveCreativeData={handleSaveCreativeData}
            onJumpToSection={navigateToSection}
            onNavigateToEntity={navigateToEntity}
            onInspectCitation={handleInspectCitation}
            onTurnQaInsightIntoStudio={handleTurnQaInsightIntoStudio}
            onTurnQaInsightIntoDevelop={handleTurnQaInsightIntoDevelop}
            onResetReaderBoundary={resetReaderBoundary}
            onOpenStoryBibleInWorld={() => openPlan('story-bible')}
            onTogglePinElement={handleTogglePinElement}
            onSelectStudioSessionId={setActiveStudioSessionId}
            onReviewUnifiedProposal={(proposal) => handleOpenUnifiedProposalReview(proposal, 'diff')}
            onOpenContextInspector={() => {
              setInspectorCitationFocus(null);
              setShowContextInspector(true);
            }}
            onNavigateToWorldOutput={() => navigateWithFlush(() => setWorkspaceMode('world'))}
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
          />
        )}
      </div>

      {/* Global Workspace Modals */}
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

      {!readerProjection.isReaderScoped &&
        showUnifiedProposalModal &&
        proposalTargetProjectId &&
        !proposalModalProject && (
          <div
            role="alert"
            className="fixed inset-x-4 top-4 z-[120] mx-auto max-w-xl rounded-lg border border-pcc-danger-ink/30 bg-pcc-surface p-4 text-sm shadow-lg dark:bg-pcc-dark-surface"
          >
            <p className="font-semibold">The proposal target project is no longer available.</p>
            <p className="mt-1">
              The review cannot show or apply a proposal against a different project.
            </p>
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
            proposalModalProject.id === activeProject.id
              ? handleClearRevertedProposalReceipts
              : undefined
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
        onOpenCreativeSession={handleOpenCreativeSession}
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
