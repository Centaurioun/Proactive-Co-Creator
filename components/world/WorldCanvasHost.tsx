/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import BeliefGraph, { type BeliefGraphProps } from '../BeliefGraph';
import type { WorldVisualizationTab } from '../workspace/AdaptivePlanWorkspace';
import { CausalityWorkspaceV3 } from './CausalityWorkspaceV3';
import { DualTrackTimelineV4 } from './DualTrackTimelineV4';
import { EpistemicMatrixWorkspaceV5 } from './EpistemicMatrixWorkspaceV5';
import { MindMapWorkspaceV1 } from './MindMapWorkspaceV1';
import { ThreadsPromisesWorkspaceV6 } from './ThreadsPromisesWorkspaceV6';
import type { MetadataPersistenceNotices } from '../../lib/controller/projectListSync';
import type { RelationshipProjection } from '../../lib/narrative/projections/relationshipProjection';
import type { ReaderScopedProjection } from '../../lib/narrative/readerScope';
import {
  applyCreativeWorkspaceMetadataToProject,
  createCreativeSession,
} from '../../lib/narrative/sessions/creativeSessionEngine';
import type {
  ConsistencyIssue,
  CreativeProject,
  Entity,
  Relationship,
  StoryBibleFields,
} from '../../shared/types';

export interface WorldCanvasHostProps {
  worldView: WorldVisualizationTab;
  activeProject: CreativeProject;
  readerProjection: ReaderScopedProjection;
  timelineAllowedSectionIds?: Set<string>;
  isGraphLoading: boolean;
  analysisError: string | null;
  visibleSelectedEntity: Entity | null;
  visibleSelectedRelationship: Relationship | null;
  consistencyIssues: ConsistencyIssue[];
  relationshipProjection: RelationshipProjection;
  onSelectEntity: (entity: Entity | null, openMobileInspector?: boolean) => void;
  onSelectRelationship: (relationship: Relationship | null) => void;
  onRelationshipChange: BeliefGraphProps['onRelationshipChange'];
  onAttributeChange: BeliefGraphProps['onAttributeChange'];
  onOpenChecks: () => void;
  onInspectStoryField: (field: keyof StoryBibleFields) => void;
  onJumpToSection: (sectionId: string) => void;
  onSaveCreativeData: (
    updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1],
    notices?: MetadataPersistenceNotices
  ) => false | Promise<boolean>;
  onOpenMindMapSessionInStudio: (sessionId: string) => void;
}

export const WorldCanvasHost: React.FC<WorldCanvasHostProps> = ({
  worldView,
  activeProject,
  readerProjection,
  timelineAllowedSectionIds,
  isGraphLoading,
  analysisError,
  visibleSelectedEntity,
  visibleSelectedRelationship,
  consistencyIssues,
  relationshipProjection,
  onSelectEntity,
  onSelectRelationship,
  onRelationshipChange,
  onAttributeChange,
  onOpenChecks,
  onInspectStoryField,
  onJumpToSection,
  onSaveCreativeData,
  onOpenMindMapSessionInStudio,
}) => {
  const snapshot = activeProject.snapshot;

  return (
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
            onSelectEntity={(entity) => onSelectEntity(entity, false)}
            onSelectRelationship={onSelectRelationship}
            onRelationshipChange={onRelationshipChange}
            onAttributeChange={onAttributeChange}
            onOpenChecks={onOpenChecks}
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
            onSaveMindMapState={(next) => onSaveCreativeData({ mindMapState: next })}
            onSelectEntity={(entity) => onSelectEntity(entity, true)}
            onInspectStoryField={onInspectStoryField}
            onJumpToSection={onJumpToSection}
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
              onSaveCreativeData({ creativeSessions: [session, ...existing] });
              onOpenMindMapSessionInStudio(session.id);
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
            onSaveCausalEdges={(next) => onSaveCreativeData({ causalEdges: next })}
            onJumpToSection={onJumpToSection}
          />
        )}

        {worldView === 'timeline' && (
          <DualTrackTimelineV4
            project={activeProject}
            allowedSectionIds={timelineAllowedSectionIds}
            readOnly={readerProjection.isReaderScoped}
            onSaveChronology={(records, edges) =>
              onSaveCreativeData({
                chronologyRecords: records,
                ...(edges ? { relativeTemporalEdges: edges } : {}),
              })
            }
            onJumpToSection={onJumpToSection}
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
              onSaveCreativeData({ epistemicAssertions: next })
            }
            onJumpToSection={onJumpToSection}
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
            onSaveThreads={(next) => onSaveCreativeData({ narrativeThreads: next })}
            onJumpToSection={onJumpToSection}
          />
        )}
      </div>
    </div>
  );
};
