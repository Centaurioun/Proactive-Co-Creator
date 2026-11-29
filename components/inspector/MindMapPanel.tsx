/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type {
  ConsistencyIssue,
  ConsistencyIssueTarget,
  Entity,
  StoryBible,
  StoryBibleFields,
} from '../../shared/types';

export type MindMapStatusFilter = 'all' | 'confirmed' | 'pending';

export interface MindMapPanelProps {
  storyBible: StoryBible;
  entities: Entity[];
  actualConsistencyIssues: ConsistencyIssue[];
  filter: MindMapStatusFilter;
  onChangeFilter: (filter: MindMapStatusFilter) => void;
  onSelectEntityForInspector: (entity: Entity) => void;
  onNavigateConsistencyTarget?: (target: ConsistencyIssueTarget) => void;
  allowedEntityIds?: ReadonlySet<string>;
  onOpenFullMindMap?: () => void;
}
import {
  ATELIER_BTN_SECONDARY,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

const MIND_MAP_GROUPS: Array<{
  title: string;
  fields: Array<keyof StoryBibleFields>;
  entities?: boolean;
}> = [
  { title: 'Topics & themes', fields: ['themes', 'genre', 'tone'] },
  { title: 'Plot', fields: ['centralConflict', 'pacing', 'narrativePerspective'] },
  { title: 'World', fields: ['setting', 'continuityRules', 'explicitExclusions'] },
  { title: 'Visual style', fields: ['visualStyle', 'cameraAndLighting'] },
  { title: 'Characters', fields: [], entities: true },
];

const MindMapPanel: React.FC<MindMapPanelProps> = ({
  storyBible,
  entities,
  actualConsistencyIssues,
  filter,
  onChangeFilter,
  onSelectEntityForInspector,
  onNavigateConsistencyTarget,
  allowedEntityIds,
  onOpenFullMindMap,
}) => {
  const issueCountForEntity = (entityId?: string) =>
    entityId
      ? actualConsistencyIssues.filter((i) => i.affectedEntityIds.includes(entityId)).length
      : 0;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
            Narrative Mind Map
          </h3>
          <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
            Groups show topic association only; click any card to inspect or edit it in the Story Bible or Inspector.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenFullMindMap && (
            <button
              type="button"
              onClick={onOpenFullMindMap}
              className={`${ATELIER_BTN_SECONDARY} !min-h-7 !px-2 !py-0.5 !text-[11px] !border-pcc-action/45 !text-pcc-action dark:!border-pcc-dark-action/45 dark:!text-pcc-dark-action`}
            >
              Open Spatial Mind Map (V1) →
            </button>
          )}
          <div
            role="group"
            aria-label="Filter mind map status"
            className={ATELIER_SEGMENT_GROUP}
          >
            {(['all', 'confirmed', 'pending'] as const).map((statusOpt) => (
              <button
                key={statusOpt}
                type="button"
                aria-pressed={filter === statusOpt}
                onClick={() => onChangeFilter(statusOpt)}
                className={`${ATELIER_SEGMENT_TAB(filter === statusOpt)} capitalize !min-h-7 !px-2 !py-0.5 !text-[11px]`}
              >
                {statusOpt}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {MIND_MAP_GROUPS.map((group) => {
          const bibleEntries = group.fields.flatMap((field) => {
            const item = storyBible[field];
            if (!item.value.trim()) return [];
            if (filter !== 'all' && item.status !== filter) return [];
            return [
              {
                key: field,
                label: field
                  .replace(/[A-Z]/gu, (letter) => ` ${letter}`)
                  .replace(/^./u, (letter) => letter.toUpperCase()),
                value: item.value,
                status: item.status,
                provenance: item.provenance,
              },
            ];
          });
          const characters = group.entities
            ? entities.filter((entity) => {
                if (entity.category !== 'character' || entity.excluded) return false;
                if (allowedEntityIds && entity.id && !allowedEntityIds.has(entity.id)) return false;
                if (filter === 'confirmed') return (entity.status ?? 'confirmed') === 'confirmed';
                if (filter === 'pending') return entity.status === 'pending';
                return true;
              })
            : [];

          return (
            <section
              key={group.title}
              aria-label={`${group.title} group`}
              className="pcc-canon-surface min-h-24 rounded-lg p-3"
            >
              <h4 className="mb-2 text-xs font-bold text-pcc-ink dark:text-pcc-dark-ink">{group.title}</h4>
              {bibleEntries.length === 0 && characters.length === 0 ? (
                <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">No matching entries.</p>
              ) : (
                <ul className="space-y-2">
                  {bibleEntries.map((entry) => (
                    <li
                      key={entry.label}
                      className="rounded border border-pcc-line bg-pcc-mat/55 p-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat/55"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateConsistencyTarget?.({
                            id: `mm_${entry.key}`,
                            kind: 'story_bible',
                            label: entry.label,
                            storyField: entry.key,
                          })
                        }
                        className="w-full text-left hover:text-pcc-action dark:hover:text-pcc-dark-action"
                      >
                        <strong className="text-pcc-ink dark:text-pcc-dark-ink">{entry.label}</strong>
                        <p className="text-pcc-secondary dark:text-pcc-dark-secondary">{entry.value}</p>
                        <span className="text-pcc-muted dark:text-pcc-dark-muted">
                          {entry.status} · {entry.provenance}
                        </span>
                      </button>
                    </li>
                  ))}
                  {characters.map((entity) => {
                    const issuesCount = issueCountForEntity(entity.id);
                    return (
                      <li
                        key={entity.id ?? entity.name}
                        className="rounded border border-pcc-line bg-pcc-mat/55 p-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat/55"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectEntityForInspector(entity)}
                          className="w-full text-left hover:text-pcc-action dark:hover:text-pcc-dark-action"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <strong className="text-pcc-ink dark:text-pcc-dark-ink">{entity.name}</strong>
                            {issuesCount > 0 && (
                              <AtelierStatusBadge
                                tone="belief"
                                label={`${issuesCount} issue${issuesCount === 1 ? '' : 's'}`}
                                className="text-[10px]"
                              />
                            )}
                          </div>
                          {entity.description && (
                            <p className="text-pcc-secondary dark:text-pcc-dark-secondary">{entity.description}</p>
                          )}
                          <span className="text-pcc-muted dark:text-pcc-dark-muted">
                            {entity.status ?? 'confirmed'} · {entity.provenance ?? 'recorded'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default MindMapPanel;
