/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { useCallback } from 'react';
import { createUndoRedoState, type UndoRedoState } from '../historyEngine';
import { manuscriptSections } from '../narrative/manuscriptModel';
import { cloneProjectAsIndependentAlternative } from '../narrative/multiverse/alternativeProjectEngine';
import type { ReaderPerspectiveState } from '../narrative/readerScope';
import { prepareFullFidelityRestoreCopy } from '../narrative/recovery/fullFidelityRecovery';
import { createSaltLedgerSampleProject } from '../narrative/sample/saltLedgerSample';
import type { SerializedSaveOptions } from '../projectController';
import type { StorageSaveResult } from '../storageEngine';
import { appendProjectLocalActivity, type WorkspaceMode } from '../workspacePreference';
import type { StoryLabSandbox } from '../../shared/storyLabTypes';
import type { CreativeProject } from '../../shared/types';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes';

export interface UseProjectCreationAndRestoreParams {
  activeProjectRef: React.MutableRefObject<CreativeProject>;
  savedProjectsRef: React.MutableRefObject<CreativeProject[]>;
  readerPerspectiveState: ReaderPerspectiveState;
  canWriteWorkspace: () => boolean;
  flushProjectDurably: (
    project: CreativeProject,
    options?: SerializedSaveOptions
  ) => Promise<StorageSaveResult>;
  selectProject: (project: CreativeProject, undo: UndoRedoState) => void;
  setSavedProjects: React.Dispatch<React.SetStateAction<CreativeProject[]>>;
  setFocusedSectionId: React.Dispatch<React.SetStateAction<string | undefined>>;
  setWorkspaceMode: React.Dispatch<React.SetStateAction<WorkspaceMode>>;
  setStatusNotification: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useProjectCreationAndRestore({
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
}: UseProjectCreationAndRestoreParams) {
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
          error:
            'Workspace storage is not ready or is blocked. Wait before creating an Alternative Project.',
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
    [
      activeProjectRef,
      canWriteWorkspace,
      flushProjectDurably,
      readerPerspectiveState,
      savedProjectsRef,
      setSavedProjects,
      setStatusNotification,
    ]
  );

  const handleExploreSaltLedgerSample = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    projectName?: string;
  }> => {
    if (!canWriteWorkspace()) {
      return {
        ok: false,
        error:
          'Workspace storage is not ready or is blocked. Wait before creating the sample project.',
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
    const nextUndo = createUndoRedoState(
      persisted.snapshot,
      persisted.revisions,
      persisted.undoHistory
    );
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
  }, [
    canWriteWorkspace,
    flushProjectDurably,
    savedProjectsRef,
    selectProject,
    setFocusedSectionId,
    setSavedProjects,
    setStatusNotification,
    setWorkspaceMode,
  ]);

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
    [
      activeProjectRef,
      canWriteWorkspace,
      flushProjectDurably,
      savedProjectsRef,
      setSavedProjects,
      setStatusNotification,
    ]
  );

  return {
    handleSaveAsAlternativeProject,
    handleExploreSaltLedgerSample,
    handleRestoreVerifiedProjectCopy,
  };
}
