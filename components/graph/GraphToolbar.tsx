/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { Entity, EntityCategory } from '../../shared/types';

export type GraphDisplayMode = 'graph' | 'table' | 'ego' | 'kinship';

export interface GraphToolbarProps {
  totalEntityCount: number;
  searchQuery: string;
  categoryFilter: 'all' | EntityCategory;
  selectedEntity: Entity | null;
  highlightConnections: boolean;
  showInferred: boolean;
  collapseGuestGroup: boolean;
  showExcluded: boolean;
  displayMode: GraphDisplayMode;
  onChangeSearchQuery: (query: string) => void;
  onChangeCategoryFilter: (category: 'all' | EntityCategory) => void;
  onFocusSelectedEntity: (entity: Entity) => void;
  onToggleHighlightConnections: () => void;
  onToggleShowInferred: () => void;
  onToggleCollapseGuestGroup: () => void;
  onToggleShowExcluded: () => void;
  onChangeDisplayMode: (mode: GraphDisplayMode) => void;
}

const GraphToolbar: React.FC<GraphToolbarProps> = ({
  totalEntityCount,
  searchQuery,
  categoryFilter,
  selectedEntity,
  highlightConnections,
  showInferred,
  collapseGuestGroup,
  showExcluded,
  displayMode,
  onChangeSearchQuery,
  onChangeCategoryFilter,
  onFocusSelectedEntity,
  onToggleHighlightConnections,
  onToggleShowInferred,
  onToggleCollapseGuestGroup,
  onToggleShowExcluded,
  onChangeDisplayMode,
}) => {
  return (
    <div className="px-3 py-2 border-b border-pcc-line dark:border-pcc-dark-line bg-pcc-mat/70 dark:bg-pcc-dark-mat/70 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
      <div className="flex items-center gap-2 flex-1 min-w-[200px]">
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onChangeSearchQuery(e.target.value)}
          placeholder="Search entities or traits…"
          aria-label="Search belief graph"
          className="w-full min-w-[11rem] max-w-[15rem] sm:w-56 text-xs bg-pcc-surface dark:bg-pcc-dark-surface border border-pcc-control/70 dark:border-pcc-dark-control/70 rounded-md px-2.5 py-1.5 text-pcc-ink dark:text-pcc-dark-ink placeholder:text-pcc-muted dark:placeholder:text-pcc-dark-muted focus:outline-none focus:ring-2 focus:ring-pcc-focus dark:focus:ring-pcc-dark-focus"
        />

        <select
          aria-label="Filter graph by entity category"
          value={categoryFilter}
          onChange={(e) => onChangeCategoryFilter(e.target.value as 'all' | EntityCategory)}
          className="text-xs bg-pcc-surface dark:bg-pcc-dark-surface border border-pcc-control/70 dark:border-pcc-dark-control/70 rounded-md px-2 py-1.5 text-pcc-ink dark:text-pcc-dark-ink focus:outline-none focus:ring-2 focus:ring-pcc-focus dark:focus:ring-pcc-dark-focus"
        >
          <option value="all">All Types ({totalEntityCount})</option>
          <option value="character">Characters</option>
          <option value="location">Locations</option>
          <option value="object">Objects</option>
          <option value="event">Events</option>
          <option value="group">Groups</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {selectedEntity && (
          <button
            type="button"
            onClick={() => onFocusSelectedEntity(selectedEntity)}
            className="px-2.5 py-1 text-xs font-medium rounded border border-pcc-action/45 dark:border-pcc-dark-action/45 bg-pcc-draft dark:bg-pcc-dark-draft text-pcc-action dark:text-pcc-dark-action hover:opacity-90 whitespace-nowrap"
          >
            Focus &ldquo;{selectedEntity.name}&rdquo;
          </button>
        )}

        <button
          type="button"
          onClick={onToggleHighlightConnections}
          aria-pressed={highlightConnections}
          className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
            highlightConnections
              ? 'border-pcc-control dark:border-pcc-dark-control bg-pcc-surface dark:bg-pcc-dark-surface text-pcc-ink dark:text-pcc-dark-ink'
              : 'border-pcc-line dark:border-pcc-dark-line text-pcc-muted dark:text-pcc-dark-muted'
          }`}
        >
          Highlight Links
        </button>

        <button
          type="button"
          onClick={onToggleShowInferred}
          aria-pressed={showInferred}
          className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
            showInferred
              ? 'border-pcc-control dark:border-pcc-dark-control bg-pcc-surface dark:bg-pcc-dark-surface text-pcc-ink dark:text-pcc-dark-ink'
              : 'border-pcc-line dark:border-pcc-dark-line text-pcc-muted dark:text-pcc-dark-muted'
          }`}
        >
          {showInferred ? 'Inferred: Shown' : 'Inferred: Hidden'}
        </button>

        <button
          type="button"
          onClick={onToggleCollapseGuestGroup}
          aria-pressed={collapseGuestGroup}
          className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
            collapseGuestGroup
              ? 'border-pcc-action dark:border-pcc-dark-action bg-pcc-draft dark:bg-pcc-dark-draft text-pcc-action dark:text-pcc-dark-action'
              : 'border-pcc-line dark:border-pcc-dark-line bg-pcc-surface dark:bg-pcc-dark-surface text-pcc-secondary dark:text-pcc-dark-secondary'
          }`}
        >
          {collapseGuestGroup ? 'Expand Group' : 'Cluster Group'}
        </button>

        <button
          type="button"
          onClick={onToggleShowExcluded}
          aria-pressed={showExcluded}
          className={`px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
            showExcluded
              ? 'border-pcc-stale-ink/60 dark:border-pcc-dark-stale-ink/60 bg-pcc-stale dark:bg-pcc-dark-stale text-pcc-stale-ink dark:text-pcc-dark-stale-ink'
              : 'border-pcc-line dark:border-pcc-dark-line bg-pcc-surface dark:bg-pcc-dark-surface text-pcc-secondary dark:text-pcc-dark-secondary'
          }`}
        >
          Excluded
        </button>

        {/* Graph / Table / Ego Map / Family (Kinship) Switcher */}
        <div
          role="group"
          aria-label="Graph display mode"
          className="flex flex-wrap border border-pcc-line dark:border-pcc-dark-line bg-pcc-canvas dark:bg-pcc-dark-canvas p-0.5 rounded-md"
        >
          {(
            [
              ['graph', 'Graph'],
              ['table', 'Table'],
              ['ego', 'Ego Map'],
              ['kinship', 'Family'],
            ] as const
          ).map(([modeKey, modeLabel]) => (
            <button
              key={modeKey}
              type="button"
              onClick={() => onChangeDisplayMode(modeKey)}
              aria-pressed={displayMode === modeKey}
              className={`px-2 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                displayMode === modeKey
                  ? 'bg-pcc-surface dark:bg-pcc-dark-surface text-pcc-action dark:text-pcc-dark-action shadow-xs'
                  : 'text-pcc-muted dark:text-pcc-dark-muted hover:text-pcc-ink dark:hover:text-pcc-dark-ink'
              }`}
            >
              {modeLabel}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default GraphToolbar;
