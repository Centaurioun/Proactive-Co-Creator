/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { buildDualTrackChronology } from '../../lib/narrative/intelligence/chronologyEngine';
import type { CreativeProject } from '../../shared/types';
import {
  ATELIER_BTN_SECONDARY,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
} from '../ui/AtelierPrimitives';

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
          <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
            Story Timeline
          </h3>
          <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
            Switch between Narrative Order (manuscript sequence) and Story-World Chronology. Missing dates stay explicitly undated — never sorted alphabetically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenFullTimeline && (
            <button
              type="button"
              onClick={onOpenFullTimeline}
              className={`${ATELIER_BTN_SECONDARY} !min-h-7 !px-2 !py-0.5 !text-[11px] !border-pcc-action/45 !text-pcc-action dark:!border-pcc-dark-action/45 dark:!text-pcc-dark-action`}
            >
              Open Dual Timeline (V4) →
            </button>
          )}
          <div
            role="group"
            aria-label="Timeline ordering"
            className={ATELIER_SEGMENT_GROUP}
          >
            <button
              type="button"
              aria-pressed={timelineView === 'narrative'}
              onClick={() => onChangeTimelineView('narrative')}
              className={`${ATELIER_SEGMENT_TAB(timelineView === 'narrative')} !min-h-7 !px-2 !py-0.5 !text-[11px]`}
            >
              Narrative Order
            </button>
            <button
              type="button"
              aria-pressed={timelineView === 'chronology'}
              onClick={() => onChangeTimelineView('chronology')}
              className={`${ATELIER_SEGMENT_TAB(timelineView === 'chronology')} !min-h-7 !px-2 !py-0.5 !text-[11px]`}
            >
              Story Chronology
            </button>
          </div>
        </div>
      </div>

      {projection.conflicts.length > 0 && (
        <div
          role="alert"
          className="rounded border border-pcc-danger-ink/45 bg-pcc-danger p-2 text-xs text-pcc-danger-ink dark:border-pcc-dark-danger-ink/45 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
        >
          <strong>◆ Timeline Conflict:</strong>{' '}
          {projection.conflicts.map((c) => c.description).join(' ')}
        </div>
      )}

      {displayedRows.length === 0 ? (
        <p className="pcc-reference-surface rounded p-3 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
          No manuscript sections are available within the active scope.
        </p>
      ) : (
        <div className="pcc-canon-surface overflow-x-auto rounded-lg">
          <table className="w-full border-collapse text-left text-xs">
            <caption className="sr-only">
              Manuscript order and dual-track chronology records
            </caption>
            <thead className="bg-pcc-mat text-pcc-secondary dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary">
              <tr>
                <th scope="col" className="px-2.5 py-2 font-semibold">Pres #</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">World Rank</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Section</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Story-World Time</th>
                <th scope="col" className="px-2.5 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pcc-line dark:divide-pcc-dark-line">
              {displayedRows.map((row) => (
                <tr key={row.recordId}>
                  <td className="px-2.5 py-2 font-mono tabular-nums text-pcc-secondary dark:text-pcc-dark-secondary">#{row.presentationIndex}</td>
                  <td className="px-2.5 py-2 font-mono tabular-nums text-pcc-secondary dark:text-pcc-dark-secondary">
                    {row.worldOrderRank ? `W#${row.worldOrderRank}` : 'Undated'}
                  </td>
                  <th scope="row" className="px-2.5 py-2 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    <div className="flex flex-col items-start gap-1">
                      <span>{row.sectionTitle}</span>
                      {onJumpToSection && (
                        <button
                          type="button"
                          onClick={() => onJumpToSection(row.sectionId)}
                          className="text-[11px] font-medium text-pcc-action dark:text-pcc-dark-action hover:underline"
                        >
                          Jump to scene →
                        </button>
                      )}
                    </div>
                  </th>
                  <td className="px-2.5 py-2 text-pcc-secondary dark:text-pcc-dark-secondary">{row.displayLabel}</td>
                  <td className="px-2.5 py-2 text-pcc-secondary dark:text-pcc-dark-secondary">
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
