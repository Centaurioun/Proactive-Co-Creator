/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { buildDualTrackChronology } from '../../lib/narrative/intelligence/chronologyEngine';
import type { CreativeProject } from '../../shared/types';

export type TimelineViewMode = 'narrative' | 'chronology';

export interface TimelinePanelProps {
  project: CreativeProject;
  timelineView: TimelineViewMode;
  onChangeTimelineView: (view: TimelineViewMode) => void;
  onJumpToSection?: (sectionId: string) => void;
  allowedSectionIds?: ReadonlySet<string>;
  onOpenFullTimeline?: () => void;
}

const TimelinePanel: React.FC<TimelinePanelProps> = ({
  project,
  timelineView,
  onChangeTimelineView,
  onJumpToSection,
  allowedSectionIds,
  onOpenFullTimeline,
}) => {
  const projection = useMemo(
    () => buildDualTrackChronology(project, { allowedSectionIds }),
    [project, allowedSectionIds]
  );

  const displayedRows =
    timelineView === 'narrative'
      ? projection.presentationTrack
      : [...projection.chronologicalTrack, ...projection.undatedOrAmbiguousLane];

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-gray-900 dark:text-gray-100">
            Story Timeline
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Switch between Narrative Order (manuscript sequence) and Story-World Chronology. Missing dates stay explicitly undated — never sorted alphabetically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenFullTimeline && (
            <button
              type="button"
              onClick={onOpenFullTimeline}
              className="rounded border border-indigo-400/50 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-200"
            >
              Open Dual Timeline (V4) →
            </button>
          )}
          <div
            role="group"
            aria-label="Timeline ordering"
            className="flex rounded bg-gray-100 p-0.5 text-[11px] dark:bg-gray-800"
          >
            <button
              type="button"
              aria-pressed={timelineView === 'narrative'}
              onClick={() => onChangeTimelineView('narrative')}
              className={`rounded px-2 py-0.5 font-semibold ${
                timelineView === 'narrative'
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-gray-900 dark:text-blue-400'
                  : 'text-gray-600 dark:text-gray-400'
              }`}
            >
              Narrative Order
            </button>
            <button
              type="button"
              aria-pressed={timelineView === 'chronology'}
              onClick={() => onChangeTimelineView('chronology')}
              className={`rounded px-2 py-0.5 font-semibold ${
                timelineView === 'chronology'
                  ? 'bg-white text-blue-600 shadow-xs dark:bg-gray-900 dark:text-blue-400'
                  : 'text-gray-600 dark:text-gray-400'
              }`}
            >
              Story Chronology
            </button>
          </div>
        </div>
      </div>

      {projection.conflicts.length > 0 && (
        <div
          role="alert"
          className="rounded border border-red-300 bg-red-50 p-2 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
        >
          <strong>Timeline Conflict:</strong>{' '}
          {projection.conflicts.map((c) => c.description).join(' ')}
        </div>
      )}

      {displayedRows.length === 0 ? (
        <p className="rounded border border-gray-200 p-3 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300">
          No manuscript sections are available within the active scope.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border border-gray-200 dark:border-gray-700">
          <table className="w-full border-collapse text-left text-xs">
            <caption className="sr-only">
              Manuscript order and dual-track chronology records
            </caption>
            <thead className="bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              <tr>
                <th scope="col" className="px-2.5 py-2">Pres #</th>
                <th scope="col" className="px-2.5 py-2">World Rank</th>
                <th scope="col" className="px-2.5 py-2">Section</th>
                <th scope="col" className="px-2.5 py-2">Story-World Time</th>
                <th scope="col" className="px-2.5 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {displayedRows.map((row) => (
                <tr key={row.recordId}>
                  <td className="px-2.5 py-2 font-mono tabular-nums">#{row.presentationIndex}</td>
                  <td className="px-2.5 py-2 font-mono tabular-nums">
                    {row.worldOrderRank ? `W#${row.worldOrderRank}` : 'Undated'}
                  </td>
                  <th scope="row" className="px-2.5 py-2 font-semibold">
                    <div className="flex flex-col items-start gap-1">
                      <span>{row.sectionTitle}</span>
                      {onJumpToSection && (
                        <button
                          type="button"
                          onClick={() => onJumpToSection(row.sectionId)}
                          className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Jump to scene →
                        </button>
                      )}
                    </div>
                  </th>
                  <td className="px-2.5 py-2">{row.displayLabel}</td>
                  <td className="px-2.5 py-2">
                    {row.inConflictCycle
                      ? 'Cycle conflict'
                      : row.isFlashback
                        ? 'Flashback'
                        : row.isFlashforward
                          ? 'Flashforward'
                          : row.confirmedByAuthor
                            ? `Confirmed (${row.precision})`
                            : row.worldTimeKind === 'unknown'
                              ? 'Undated / unspecified'
                              : `${row.worldTimeKind} (${row.precision})`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default TimelinePanel;
