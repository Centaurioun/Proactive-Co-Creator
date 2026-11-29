/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import type { Entity, EntityCategory } from '../../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
} from '../ui/AtelierPrimitives';

interface EntityDirectoryViewProps {
  objectEntities: Entity[];
  onSelectEntity: (entity: Entity | null) => void;
  onAddEntity: (name: string, category: EntityCategory, description: string) => void;
}

const EntityDirectoryView: React.FC<EntityDirectoryViewProps> = ({
  objectEntities,
  onSelectEntity,
  onAddEntity,
}) => {
  const [newEntityName, setNewEntityName] = useState('');
  const [newEntityCategory, setNewEntityCategory] = useState<EntityCategory>('character');
  const [newEntityDesc, setNewEntityDesc] = useState('');

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink mb-1">
          Story Elements Directory ({objectEntities.length})
        </h3>
        <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted mb-3">
          Select any node on the Belief Graph or click an entity below to inspect and edit its attributes, provenance, and relationships.
        </p>

        <div className="divide-y divide-pcc-line dark:divide-pcc-dark-line border border-pcc-line dark:border-pcc-dark-line rounded-md bg-pcc-surface dark:bg-pcc-dark-surface overflow-hidden">
          {objectEntities.map((ent) => {
            const confirmedCount = ent.attributes.filter(
              (a) => a.status === 'confirmed' && a.name !== 'existence'
            ).length;
            return (
              <button
                key={ent.id ?? ent.name}
                type="button"
                onClick={() => onSelectEntity(ent)}
                className="w-full text-left px-3 py-2.5 hover:bg-pcc-mat dark:hover:bg-pcc-dark-mat flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink truncate">
                    {ent.name}{' '}
                    {ent.excluded && (
                      <span className="text-pcc-danger-ink dark:text-pcc-dark-danger-ink font-normal">
                        (Excluded)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    <span className="capitalize">{ent.category ?? 'entity'}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{confirmedCount} confirmed traits</span>
                  </div>
                </div>
                <span className="text-xs font-medium text-pcc-action dark:text-pcc-dark-action whitespace-nowrap">
                  Inspect &rarr;
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Add New Entity Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (newEntityName.trim()) {
            onAddEntity(
              newEntityName.trim(),
              newEntityCategory,
              newEntityDesc.trim()
            );
            setNewEntityName('');
            setNewEntityDesc('');
          }
        }}
        className="pcc-reference-surface p-3 rounded-md space-y-2.5"
      >
        <h4 className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          Add New Entity to Graph
        </h4>
        <div className="flex gap-2">
          <input
            type="text"
            value={newEntityName}
            onChange={(e) => setNewEntityName(e.target.value)}
            placeholder="Entity name (e.g. Owl)"
            aria-label="New entity name"
            className={`${ATELIER_INPUT} flex-1 min-w-0 !px-2.5 !py-1.5 !text-xs`}
          />
          <select
            aria-label="New entity category"
            value={newEntityCategory}
            onChange={(e) => setNewEntityCategory(e.target.value as EntityCategory)}
            className={`${ATELIER_SELECT} !min-h-8 shrink-0 !py-1.5 !pl-2.5 !pr-7 !text-xs`}
          >
            <option value="character">Character</option>
            <option value="location">Location</option>
            <option value="object">Object</option>
            <option value="event">Event</option>
            <option value="group">Group</option>
          </select>
        </div>
        <input
          type="text"
          value={newEntityDesc}
          onChange={(e) => setNewEntityDesc(e.target.value)}
          placeholder="Short description..."
          aria-label="New entity description"
          className={`${ATELIER_INPUT} !px-2.5 !py-1.5 !text-xs`}
        />
        <button
          type="submit"
          disabled={!newEntityName.trim()}
          className={`${ATELIER_BTN_PRIMARY} w-full !min-h-8 !py-1.5 !text-xs`}
        >
          Add to Story Graph
        </button>
      </form>
    </div>
  );
};

export default EntityDirectoryView;
