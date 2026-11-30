/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { RightPanelTab } from '../../components/ContextualInspector';
import type { WorkspaceSection } from '../../components/Header';
import {
  executeNavigationWithFlush,
  shouldAllowNonDestructiveOverlay,
  type DraftFlushResult,
} from './navigationFlush';
import type { MetadataPersistenceNotices } from './projectListSync';
import { manuscriptSections } from '../narrative/manuscriptModel';
import {
  buildReaderScopedProjection,
  type ReaderPerspectiveState,
} from '../narrative/readerScope';
import {
  applyCreativeWorkspaceMetadataToProject,
  createCreativeSession,
} from '../narrative/sessions/creativeSessionEngine';
import {
  BUILTIN_WORKSPACE_PRESETS,
  readBrowserResumeBreadcrumb,
  validateResumeBreadcrumbAgainstProject,
  writeBrowserResumeBreadcrumb,
  type CompanionPaneState,
  type WorkspaceDisclosureMode,
  type WorkspaceMode,
  type WorkspaceResumeBreadcrumb,
} from '../workspacePreference';
import type { CreativeProject } from '../../shared/types';

export type MobileWorkspaceTab = 'decisions' | 'graph' | 'inspector' | 'output';

export interface UseWorkspaceNavigationParams {
  activeProject: CreativeProject;
  activeProjectRef: React.MutableRefObject<CreativeProject>;
  readerPerspectiveRef: React.MutableRefObject<ReaderPerspectiveState>;
  draftDirtyRef: React.MutableRefObject<boolean>;
  restorePendingRef: React.MutableRefObject<boolean>;
  compositionPendingRef: React.MutableRefObject<boolean>;
  flushDraftRef: React.MutableRefObject<(() => Promise<DraftFlushResult>) | null>;
  workspaceMode: WorkspaceMode;
  setWorkspaceMode: React.Dispatch<React.SetStateAction<WorkspaceMode>>;
  focusedSectionId: string | undefined;
  setFocusedSectionId: React.Dispatch<React.SetStateAction<string | undefined>>;
  selectedEntityId: string | null;
  setSelectedEntityId: React.Dispatch<React.SetStateAction<string | null>>;
  activeStudioSessionId: string | null;
  setActiveStudioSessionId: React.Dispatch<React.SetStateAction<string | null>>;
  setRightPanelTab: React.Dispatch<React.SetStateAction<RightPanelTab>>;
  setMobileTab: React.Dispatch<React.SetStateAction<MobileWorkspaceTab>>;
  setHistoryTarget: React.Dispatch<React.SetStateAction<{ id: string; sequence: number } | null>>;
  setShowOutputDrawer: React.Dispatch<React.SetStateAction<boolean>>;
  setDisclosureMode: React.Dispatch<React.SetStateAction<WorkspaceDisclosureMode>>;
  setCompanionState: React.Dispatch<React.SetStateAction<CompanionPaneState>>;
  setShowAiSettings: React.Dispatch<React.SetStateAction<boolean>>;
  setStatusNotification: React.Dispatch<React.SetStateAction<string | null>>;
  saveCreativeDataRef: React.MutableRefObject<
    (
      updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1],
      notices?: MetadataPersistenceNotices
    ) => false | Promise<boolean>
  >;
}

export function useWorkspaceNavigation({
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
}: UseWorkspaceNavigationParams) {
  const navigationIntentRef = useRef(0);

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
  }, [compositionPendingRef, draftDirtyRef, restorePendingRef, setStatusNotification]);

  const navigateWithFlush = useCallback(
    (action: () => void | Promise<void>) => {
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
    },
    [
      activeProjectRef,
      compositionPendingRef,
      draftDirtyRef,
      flushDraftRef,
      restorePendingRef,
      setStatusNotification,
    ]
  );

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
        if (
          !sectionExists ||
          (isRestricted && !currentProjection.permittedSectionIds.has(sectionId))
        ) {
          setStatusNotification('That section is no longer available in the current reader scope.');
          return;
        }
        setFocusedSectionId(sectionId);
        setWorkspaceMode('write');
        afterNavigate?.();
      });
    },
    [
      activeProjectRef,
      navigateWithFlush,
      readerPerspectiveRef,
      setFocusedSectionId,
      setStatusNotification,
      setWorkspaceMode,
    ]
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
        if (
          !entityExists ||
          (isRestricted && !currentProjection.permittedEntityIds.has(entityId))
        ) {
          setStatusNotification('That entity is no longer available in the current reader scope.');
          return;
        }
        setSelectedEntityId(entityId);
        setRightPanelTab('inspector');
        setWorkspaceMode('world');
      });
    },
    [
      activeProjectRef,
      navigateWithFlush,
      readerPerspectiveRef,
      setRightPanelTab,
      setSelectedEntityId,
      setStatusNotification,
      setWorkspaceMode,
    ]
  );

  const openAiSettingsModal = useCallback(() => {
    if (
      shouldAllowNonDestructiveOverlay({
        isCompositionPending: () => compositionPendingRef.current,
        notify: setStatusNotification,
      })
    ) {
      setShowAiSettings(true);
    }
  }, [compositionPendingRef, setShowAiSettings, setStatusNotification]);

  const openPlan = useCallback(
    (
      panel: RightPanelTab,
      target?: 'revision-history' | 'project-management' | 'export-content'
    ) => {
      navigateWithFlush(() => {
        setRightPanelTab(panel);
        setMobileTab('inspector');
        if (target) {
          setHistoryTarget((previous) => ({
            id: target,
            sequence: (previous?.sequence ?? 0) + 1,
          }));
        }
        setWorkspaceMode('plan');
      });
    },
    [navigateWithFlush, setHistoryTarget, setMobileTab, setRightPanelTab, setWorkspaceMode]
  );

  const handleSelectHeaderSection = useCallback(
    (section: WorkspaceSection) => {
      navigateWithFlush(() => {
        setWorkspaceMode('plan');
        if (section === 'story-bible') {
          setRightPanelTab('story-bible');
          setMobileTab('inspector');
        } else if (section === 'history') {
          setRightPanelTab('history');
          setMobileTab('inspector');
          setHistoryTarget((previous) => ({
            id: 'revision-history',
            sequence: (previous?.sequence ?? 0) + 1,
          }));
        } else if (section === 'output') {
          setShowOutputDrawer(true);
          setMobileTab('output');
        } else {
          setRightPanelTab('inspector');
          setMobileTab('graph');
        }
      });
    },
    [
      navigateWithFlush,
      setHistoryTarget,
      setMobileTab,
      setRightPanelTab,
      setShowOutputDrawer,
      setWorkspaceMode,
    ]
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
    [navigateWithFlush, setCompanionState, setDisclosureMode, setStatusNotification, setWorkspaceMode]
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
          compassSummary: payload.selectedText
            ? `Excerpt anchor: "${payload.selectedText.slice(0, 140)}"`
            : undefined,
        });
        const existing = current.narrative?.creativeSessions ?? [];
        if (!saveCreativeDataRef.current({ creativeSessions: [newSession, ...existing] })) return;
        setActiveStudioSessionId(newSession.id);
        setWorkspaceMode('studio');
      });
    },
    [activeProjectRef, navigateWithFlush, saveCreativeDataRef, setActiveStudioSessionId, setWorkspaceMode]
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
        if (!saveCreativeDataRef.current({ creativeSessions: [newSession, ...existing] })) return;
        setActiveStudioSessionId(newSession.id);
        setWorkspaceMode('studio');
      });
    },
    [activeProjectRef, navigateWithFlush, saveCreativeDataRef, setActiveStudioSessionId, setWorkspaceMode]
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
        const isRestricted =
          currentProjection.isReaderScoped || currentProjection.isWorldTimeFiltered;
        const citedSection = manuscriptSections(current).find(
          (section) =>
            payload.citedSourceIds.includes(section.id) &&
            (!isRestricted || currentProjection.permittedSectionIds.has(section.id))
        );
        if (citedSection) setFocusedSectionId(citedSection.id);
        setWorkspaceMode('develop');
      });
    },
    [activeProjectRef, navigateWithFlush, readerPerspectiveRef, setFocusedSectionId, setWorkspaceMode]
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

  const handleResumeBreadcrumb = useCallback(
    (afterResume?: () => void) => {
      if (!resumeBreadcrumb) return;
      navigateWithFlush(() => {
        if (resumeBreadcrumb.sectionId) setFocusedSectionId(resumeBreadcrumb.sectionId);
        if (resumeBreadcrumb.entityId) setSelectedEntityId(resumeBreadcrumb.entityId);
        if (resumeBreadcrumb.sessionId) setActiveStudioSessionId(resumeBreadcrumb.sessionId);
        setWorkspaceMode(resumeBreadcrumb.mode);
        afterResume?.();
      });
    },
    [
      navigateWithFlush,
      resumeBreadcrumb,
      setActiveStudioSessionId,
      setFocusedSectionId,
      setSelectedEntityId,
      setWorkspaceMode,
    ]
  );

  const handleOpenCreativeSession = useCallback(
    (sessionId: string) => {
      navigateWithFlush(() => {
        const sessionExists = (activeProjectRef.current.narrative?.creativeSessions ?? []).some(
          (session) => session.id === sessionId
        );
        if (!sessionExists) {
          setStatusNotification('That Creative Studio session is no longer available.');
          return;
        }
        setActiveStudioSessionId(sessionId);
        setWorkspaceMode('studio');
      });
    },
    [
      activeProjectRef,
      navigateWithFlush,
      setActiveStudioSessionId,
      setStatusNotification,
      setWorkspaceMode,
    ]
  );

  return {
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
  };
}
