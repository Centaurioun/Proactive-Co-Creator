/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { Entity, Relationship } from '../../shared/types';

export interface EgoMapViewProps {
  rawObjectEntities: Entity[];
  resolvedEgoFocusId: string;
  egoHops: 1 | 2;
  egoNetwork: { nodeIds: Set<string>; edges: Relationship[] };
  issueCountByEntityId: Map<string, number>;
  onChangeEgoFocusId: (id: string) => void;
  onChangeEgoHops: (hops: 1 | 2) => void;
  onSelectEntity: (entity: Entity | null) => void;
  onSelectRelationship?: (rel: Relationship | null) => void;
}

const EgoMapView: React.FC<EgoMapViewProps> = ({
  rawObjectEntities,
  resolvedEgoFocusId,
  egoHops,
  egoNetwork,
  issueCountByEntityId,
  onChangeEgoFocusId,
  onChangeEgoHops,
  onSelectEntity,
  onSelectRelationship,
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-4 min-h-0 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
        <div>
          <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
            Character Ego Network
          </h3>
          <p className="text-pcc-muted dark:text-pcc-dark-muted">
            Shows direct (1-hop) or extended (2-hop) canonical relationships centered on one selected entity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Focus entity for ego map"
            value={resolvedEgoFocusId}
            onChange={(e) => onChangeEgoFocusId(e.target.value)}
            className="rounded border border-pcc-control/70 bg-pcc-surface px-2 py-1 text-xs text-pcc-ink dark:border-pcc-dark-control/70 dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
          >
            {rawObjectEntities
              .filter((e) => !e.excluded && e.id)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.category ?? 'entity'})
                </option>
              ))}
          </select>
          <div
            role="group"
            aria-label="Ego network depth"
            className="flex rounded border border-pcc-line bg-pcc-mat p-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-mat"
          >
            {([1, 2] as const).map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={egoHops === h}
                onClick={() => onChangeEgoHops(h)}
                className={`rounded px-2 py-0.5 text-xs font-semibold ${
                  egoHops === h
                    ? 'bg-pcc-surface text-pcc-action shadow-xs dark:bg-pcc-dark-surface dark:text-pcc-dark-action'
                    : 'text-pcc-muted dark:text-pcc-dark-muted hover:text-pcc-ink dark:hover:text-pcc-dark-ink'
                }`}
              >
                {h}-hop
              </button>
            ))}
          </div>
        </div>
      </div>

      {egoNetwork.edges.length === 0 ? (
        <p className="rounded border border-pcc-line bg-pcc-mat/50 p-4 text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-mat/50 dark:text-pcc-dark-secondary">
          No canonical-ID relationships connect to this entity within {egoHops} hop
          {egoHops === 1 ? '' : 's'}.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {rawObjectEntities
              .filter((e) => e.id && egoNetwork.nodeIds.has(e.id))
              .map((ent) => {
                const count = ent.id ? issueCountByEntityId.get(ent.id) ?? 0 : 0;
                const isCenter = ent.id === resolvedEgoFocusId;
                return (
                  <button
                    key={ent.id}
                    type="button"
                    onClick={() => {
                      onSelectEntity(ent);
                      onSelectRelationship?.(null);
                    }}
                    className={`rounded border px-2.5 py-1.5 text-left transition-colors ${
                      isCenter
                        ? 'border-pcc-action bg-pcc-draft font-bold text-pcc-action dark:border-pcc-dark-action dark:bg-pcc-dark-draft dark:text-pcc-dark-action'
                        : 'border-pcc-line bg-pcc-surface hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat'
                    }`}
                  >
                    <span>{ent.name}</span>
                    {isCenter && (
                      <span className="ml-1.5 text-[10px] uppercase text-pcc-action dark:text-pcc-dark-action">
                        (Focus)
                      </span>
                    )}
                    {count > 0 && (
                      <span className="ml-1.5 rounded bg-pcc-stale px-1 py-0.5 text-[10px] font-semibold text-pcc-stale-ink dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
                        ⚠ {count}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
          <ul className="space-y-1.5">
            {egoNetwork.edges.map((rel) => (
              <li
                key={rel.id ?? `${rel.source}-${rel.target}-${rel.label}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-pcc-line bg-pcc-surface p-2 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
              >
                <button
                  type="button"
                  onClick={() => onSelectRelationship?.(rel)}
                  className="text-left hover:underline"
                >
                  <strong>{rel.source}</strong> →{' '}
                  <span className="text-pcc-action dark:text-pcc-dark-action font-medium">{rel.label}</span>{' '}
                  → <strong>{rel.target}</strong>
                </button>
                <span className="capitalize text-pcc-muted dark:text-pcc-dark-muted">{rel.status ?? 'confirmed'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default EgoMapView;
