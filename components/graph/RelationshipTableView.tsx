/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { getEffectiveAttributeValue } from '../../lib/beliefGraphUtils';
import type { RelationshipProjection } from '../../lib/narrative/projections/relationshipProjection';
import type { ConsistencyIssue, Entity, Relationship } from '../../shared/types';
import type { TableRelationshipRow } from './graphProjection';

export interface RelationshipTableViewProps {
  visibleEntities: Entity[];
  relationships: Relationship[];
  tableRelationships: TableRelationshipRow[];
  relationshipProjection: RelationshipProjection;
  selectedEntity: Entity | null;
  selectedRelationship: Relationship | null;
  selectedEntityRelationshipsOnly: boolean;
  issueCountByEntityId: Map<string, number>;
  consistencyIssues: ConsistencyIssue[];
  onSelectEntity: (entity: Entity | null) => void;
  onSelectRelationship?: (rel: Relationship | null) => void;
  onToggleSelectedEntityRelationshipsOnly: () => void;
  onOpenChecks?: () => void;
}

const RelationshipTableView: React.FC<RelationshipTableViewProps> = ({
  visibleEntities,
  relationships,
  tableRelationships,
  relationshipProjection,
  selectedEntity,
  selectedRelationship,
  selectedEntityRelationshipsOnly,
  issueCountByEntityId,
  consistencyIssues,
  onSelectEntity,
  onSelectRelationship,
  onToggleSelectedEntityRelationshipsOnly,
  onOpenChecks,
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-4 min-h-0 space-y-6">
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-pcc-muted dark:text-pcc-dark-muted mb-2">
          Entities ({visibleEntities.length})
        </h3>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-pcc-line dark:border-pcc-dark-line text-pcc-muted dark:text-pcc-dark-muted">
              <th className="py-2 px-2.5 font-semibold">Entity</th>
              <th className="py-2 px-2.5 font-semibold">Category</th>
              <th className="py-2 px-2.5 font-semibold">Origin</th>
              <th className="py-2 px-2.5 font-semibold">Key Attributes</th>
              <th className="py-2 px-2.5 font-semibold text-right">Connections</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-pcc-line/60 dark:divide-pcc-dark-line/60">
            {visibleEntities.map((ent) => {
              const isSelected = selectedEntity?.name === ent.name;
              const connCount = relationships.filter(
                (r) => r.source === ent.name || r.target === ent.name
              ).length;
              const attrSummary = ent.attributes
                .filter((a) => a.name !== 'existence')
                .map((a) => `${a.name}: ${getEffectiveAttributeValue(a)}`)
                .join(' · ');

              return (
                <tr
                  key={ent.id ?? ent.name}
                  tabIndex={0}
                  role="button"
                  aria-label={`Inspect entity ${ent.name}${ent.excluded ? ' (Excluded)' : ''}`}
                  onClick={() => {
                    onSelectEntity(ent);
                    onSelectRelationship?.(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectEntity(ent);
                      onSelectRelationship?.(null);
                    }
                  }}
                  className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
                    isSelected
                      ? 'bg-pcc-draft dark:bg-pcc-dark-draft'
                      : 'hover:bg-pcc-mat/50 dark:hover:bg-pcc-dark-mat/50'
                  }`}
                >
                  <td className="py-2.5 px-2.5 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    <span>
                      {ent.name}
                      {ent.excluded ? ' (Excluded)' : ''}
                    </span>
                    {ent.id && (issueCountByEntityId.get(ent.id) ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpenChecks?.();
                        }}
                        className="ml-1.5 inline-flex items-center rounded bg-pcc-stale px-1.5 py-0.5 text-[10px] font-semibold text-pcc-stale-ink dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
                      >
                        ⚠ {issueCountByEntityId.get(ent.id)} issue
                        {issueCountByEntityId.get(ent.id) === 1 ? '' : 's'}
                      </button>
                    )}
                  </td>
                  <td className="py-2.5 px-2.5 capitalize text-pcc-secondary dark:text-pcc-dark-secondary">
                    {ent.category ?? 'entity'}
                  </td>
                  <td className="py-2.5 px-2.5 text-pcc-muted dark:text-pcc-dark-muted">
                    {ent.presence_in_prompt ? 'Explicit' : 'Inferred'}
                  </td>
                  <td className="py-2.5 px-2.5 text-pcc-secondary dark:text-pcc-dark-secondary max-w-xs truncate">
                    {attrSummary || '—'}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-pcc-muted dark:text-pcc-dark-muted">
                    {connCount}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-pcc-muted dark:text-pcc-dark-muted">
            Directed Relationships ({tableRelationships.length}
            {selectedEntityRelationshipsOnly && selectedEntity?.id
              ? ` of ${relationshipProjection.edges.length}`
              : ''}
            )
          </h3>
          <button
            type="button"
            disabled={!selectedEntity?.id}
            aria-pressed={selectedEntityRelationshipsOnly}
            onClick={onToggleSelectedEntityRelationshipsOnly}
            className="rounded border border-pcc-control/70 px-2 py-1 text-[11px] text-pcc-secondary hover:bg-pcc-mat disabled:cursor-not-allowed disabled:opacity-50 dark:border-pcc-dark-control/70 dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat"
          >
            {selectedEntityRelationshipsOnly
              ? 'Show all relationships'
              : 'Filter to selected character'}
          </button>
        </div>
        <p className="mb-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted" id="relationship-checks-help">
          Checks reflect the current project snapshot and are read-only. They are also listed in the Checks tab.
        </p>
        <table className="w-full text-left border-collapse text-xs">
          <caption className="sr-only">
            Canonical ID directed relationships and current related consistency findings
          </caption>
          <thead>
            <tr className="border-b border-pcc-line dark:border-pcc-dark-line text-pcc-muted dark:text-pcc-dark-muted">
              <th className="py-2 px-2.5 font-semibold">Source</th>
              <th className="py-2 px-2.5 font-semibold">Directed Label</th>
              <th className="py-2 px-2.5 font-semibold">Target</th>
              <th className="py-2 px-2.5 font-semibold text-right">Status</th>
              <th className="py-2 px-2.5 font-semibold">Provenance</th>
              <th className="py-2 px-2.5 font-semibold">Current checks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-pcc-line/60 dark:divide-pcc-dark-line/60">
            {tableRelationships.map(({ edge, source, target, relationship: rel }) => {
              const endpointIds = new Set([edge.sourceId, edge.targetId]);
              const rowIssues = consistencyIssues.filter(
                (issue) =>
                  issue.relationshipId === edge.id ||
                  issue.targets?.some(
                    (issueTarget) =>
                      issueTarget.kind === 'relationship' && issueTarget.relationshipId === edge.id
                  ) ||
                  issue.affectedEntityIds.some((id) => endpointIds.has(id))
              );
              const isSelected = selectedRelationship?.id === edge.id;
              return (
                <tr
                  key={edge.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`Inspect directed relationship ${source.name} ${edge.label} ${target.name}`}
                  onClick={() => {
                    onSelectRelationship?.(rel);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectRelationship?.(rel);
                    }
                  }}
                  className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
                    isSelected
                      ? 'bg-pcc-stale/70 dark:bg-pcc-dark-stale/70'
                      : 'hover:bg-pcc-mat/50 dark:hover:bg-pcc-dark-mat/50'
                  }`}
                >
                  <td className="py-2 px-2.5 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {source.name}
                  </td>
                  <td className="py-2 px-2.5 text-pcc-action dark:text-pcc-dark-action font-medium">
                    → {edge.label} →
                  </td>
                  <td className="py-2 px-2.5 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {target.name}
                  </td>
                  <td className="py-2 px-2.5 text-right capitalize text-pcc-muted dark:text-pcc-dark-muted">
                    {edge.status ?? 'unspecified'}
                  </td>
                  <td className="py-2 px-2.5 text-pcc-muted dark:text-pcc-dark-muted">
                    {edge.provenance ?? 'unspecified'}
                  </td>
                  <td className="py-2 px-2.5 text-pcc-secondary dark:text-pcc-dark-secondary">
                    {rowIssues.length ? (
                      <ul
                        aria-label={`Current consistency findings related to ${rel.source} ${rel.label} ${rel.target}`}
                        className="space-y-1"
                      >
                        {rowIssues.map((issue) => (
                          <li
                            key={issue.id}
                            className="rounded border border-pcc-stale-ink/35 bg-pcc-stale p-1.5 text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
                          >
                            <span className="font-semibold">
                              {issue.severity === 'error' ? 'Error' : 'Warning'} · {issue.category}
                            </span>
                            <p className="font-medium">{issue.title}</p>
                            <p>{issue.description}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-pcc-muted dark:text-pcc-dark-muted">None</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {tableRelationships.length === 0 && (
              <tr>
                <td colSpan={6} className="py-3 px-2.5 text-center text-pcc-muted dark:text-pcc-dark-muted">
                  No relationships with valid canonical IDs match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {relationshipProjection.omissions.length > 0 && (
          <details className="mt-2 rounded border border-pcc-stale-ink/35 bg-pcc-stale/60 p-2 text-xs text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale/60 dark:text-pcc-dark-stale-ink">
            <summary className="cursor-pointer font-semibold">
              {relationshipProjection.omissions.length} relationship(s) omitted from this table because canonical identity or label checks failed
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {relationshipProjection.omissions.map((omission, index) => (
                <li key={`${omission.relationshipId ?? 'missing'}-${index}`}>
                  <span>{omission.label || 'Empty label'}</span>
                  <span className="text-pcc-muted dark:text-pcc-dark-muted"> — {omission.reasons.join(', ')}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
};

export default RelationshipTableView;
