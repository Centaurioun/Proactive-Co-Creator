import React from 'react';
import BeliefGraph from '../BeliefGraph';
import type { WorldVisualizationTab } from '../workspace/AdaptivePlanWorkspace';
import { MindMapWorkspaceV1 } from './MindMapWorkspaceV1';
import { CausalityWorkspaceV3 } from './CausalityWorkspaceV3';
import { DualTrackTimelineV4 } from './DualTrackTimelineV4';
import { EpistemicMatrixWorkspaceV5 } from './EpistemicMatrixWorkspaceV5';
import { ThreadsPromisesWorkspaceV6 } from './ThreadsPromisesWorkspaceV6';
import type { ReaderScopedProjection } from '../../lib/narrative/readerScope';
import type { RelationshipProjection } from '../../lib/narrative/projections/relationshipProjection';
import type { applyCreativeWorkspaceMetadataToProject } from '../../lib/narrative/sessions/creativeSessionEngine';
import type {
  ConsistencyIssue,
  CreativeProject,
  Entity,
  ProjectSnapshot,
  Relationship,
  StoryBibleFields,
} from '../../shared/types';

export interface WorldCanvasHostView {
  worldView: WorldVisualizationTab;
  activeProject: CreativeProject;
  snapshot: ProjectSnapshot;
  isGraphLoading: boolean;
  analysisError: string | null;
  visibleSelectedEntity: Entity | null;
  visibleSelectedRelationship: Relationship | null;
  consistencyIssues: ConsistencyIssue[];
  relationshipProjection: RelationshipProjection;
  readerProjection: ReaderScopedProjection;
  readerTimelineAllowedSectionIds: Set<string>;
}

export interface WorldCanvasHostCommands {
  onSelectEntityFromGraph: (entity: Entity | null) => void;
  onSelectRelationshipFromGraph: (relationship: Relationship | null) => void;
  onRelationshipChange: (
    source: string,
    target: string,
    label: string,
    relationshipId?: string
  ) => void;
  onAttributeChange: (entityName: string, attributeName: string, value: string) => void;
  onOpenChecks: () => void;
  onSelectEntityFromMindMap: (entity: Entity) => void;
  onInspectStoryField: (field: keyof StoryBibleFields) => void;
  onJumpToSection: (sectionId: string) => void;
  onSendMindMapNodeToStudio: (node: { label: string; linkedEntityId?: string }) => void;
  onSaveCreativeData: (
    updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1]
  ) => boolean;
}

export interface WorldCanvasHostProps {
  view: WorldCanvasHostView;
  commands: WorldCanvasHostCommands;
}

export const WorldCanvasHost: React.FC<WorldCanvasHostProps> = ({ view, commands }) => {
  const {
    worldView,
    activeProject,
    snapshot,
    isGraphLoading,
    analysisError,
    visibleSelectedEntity,
    visibleSelectedRelationship,
    consistencyIssues,
    relationshipProjection,
    readerProjection,
    readerTimelineAllowedSectionIds,
  } = view;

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
            onSelectEntity={commands.onSelectEntityFromGraph}
            onSelectRelationship={commands.onSelectRelationshipFromGraph}
            onRelationshipChange={commands.onRelationshipChange}
            onAttributeChange={commands.onAttributeChange}
            onOpenChecks={commands.onOpenChecks}
            currentPrompt={readerProjection.isReaderScoped ? '' : snapshot.originalIdea}
            consistencyIssues={readerProjection.isReaderScoped ? [] : consistencyIssues}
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
            onSaveMindMapState={(next) => commands.onSaveCreativeData({ mindMapState: next })}
            onSelectEntity={commands.onSelectEntityFromMindMap}
            onInspectStoryField={commands.onInspectStoryField}
            onJumpToSection={commands.onJumpToSection}
            onSendNodeToStudio={commands.onSendMindMapNodeToStudio}
          />
        )}

        {worldView === 'causality' && (
          <CausalityWorkspaceV3
            project={activeProject}
            allowedSectionIds={
              readerProjection.isReaderScoped ? readerProjection.permittedSectionIds : undefined
            }
            readOnly={readerProjection.isReaderScoped}
            onSaveCausalEdges={(next) => commands.onSaveCreativeData({ causalEdges: next })}
            onJumpToSection={commands.onJumpToSection}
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
              commands.onSaveCreativeData({
                chronologyRecords: records,
                ...(edges ? { relativeTemporalEdges: edges } : {}),
              })
            }
            onJumpToSection={commands.onJumpToSection}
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
              commands.onSaveCreativeData({ epistemicAssertions: next })
            }
            onJumpToSection={commands.onJumpToSection}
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
            onSaveThreads={(next) => commands.onSaveCreativeData({ narrativeThreads: next })}
            onJumpToSection={commands.onJumpToSection}
          />
        )}
      </div>
    </div>
  );
};
