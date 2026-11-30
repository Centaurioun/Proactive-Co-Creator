/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useMemo } from 'react';
import { evaluateProjectConsistency } from '../consistencyChecker';
import { projectRelationships } from '../narrative/projections/relationshipProjection';
import {
  buildReaderScopedProjectView,
  buildReaderScopedProjection,
  DEFAULT_READER_PERSPECTIVE_STATE,
  guardActionUnderReaderScope,
  type ReaderPerspectiveState,
} from '../narrative/readerScope';
import type { CreativeProject } from '../../shared/types';

export interface UseReaderScopedProjectionsParams {
  activeProject: CreativeProject;
  readerPerspectiveState: ReaderPerspectiveState;
  setReaderPerspectiveState: (state: ReaderPerspectiveState) => void;
  selectedEntityId: string | null;
  selectedRelationshipId: string | null;
  setStatusNotification: (message: string | null) => void;
}

export function useReaderScopedProjections({
  activeProject,
  readerPerspectiveState,
  setReaderPerspectiveState,
  selectedEntityId,
  selectedRelationshipId,
  setStatusNotification,
}: UseReaderScopedProjectionsParams) {
  const snapshot = activeProject.snapshot;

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
    ? readerProjection.permittedEntities.find(
        (entity) => entity.id === selectedEntityId || entity.name === selectedEntityId
      ) ?? null
    : selectedEntity;

  const visibleSelectedRelationship = readerProjection.isReaderScoped
    ? readerProjection.permittedRelationships.find(
        (relationship) => relationship.id === selectedRelationshipId
      ) ?? null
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

  const readerScopedPinStrip =
    readerProjection.isReaderScoped || readerProjection.isWorldTimeFiltered;

  const displayedConsistencyIssues = useMemo(
    () =>
      evaluateProjectConsistency(
        readerProjection.isReaderScoped ? studioScopedProject.snapshot : snapshot
      ),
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
  }, [setReaderPerspectiveState]);

  const guardAuthorWorkspaceWrite = useCallback(() => {
    const guard = guardActionUnderReaderScope('author-workspace-write', readerPerspectiveState);
    if (!guard.allowed) {
      setStatusNotification(
        guard.reason ?? 'Switch to Author Perspective before saving author workspace changes.'
      );
      return false;
    }
    return true;
  }, [readerPerspectiveState, setStatusNotification]);

  const guardAuthorCall = useCallback(
    <TArgs extends unknown[]>(fn: (...args: TArgs) => void) =>
      (...args: TArgs) => {
        if (guardAuthorWorkspaceWrite()) fn(...args);
      },
    [guardAuthorWorkspaceWrite]
  );

  const guardAuthorAsync = useCallback(
    <TArgs extends unknown[], TResult>(
      fn: (...args: TArgs) => Promise<TResult>,
      fallback: () => TResult
    ) =>
      async (...args: TArgs): Promise<TResult> =>
        guardAuthorWorkspaceWrite() ? fn(...args) : fallback(),
    [guardAuthorWorkspaceWrite]
  );

  const guardProjectExport = useCallback(
    (action: () => void) => {
      const guard = guardActionUnderReaderScope('project-export', readerPerspectiveState);
      if (!guard.allowed) {
        setStatusNotification(
          guard.reason ?? 'Switch to Author Perspective before exporting project data.'
        );
        return;
      }
      action();
    },
    [readerPerspectiveState, setStatusNotification]
  );

  return {
    selectedEntity,
    selectedRelationship,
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
  };
}
