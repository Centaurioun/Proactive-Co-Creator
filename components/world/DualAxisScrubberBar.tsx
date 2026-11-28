import React, { useMemo } from 'react';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { buildDualTrackChronology } from '../../lib/narrative/intelligence/chronologyEngine';
import type {
  ReaderPerspectiveState,
  ReaderScopedProjection,
} from '../../lib/narrative/readerScope';
import type { CreativeProject } from '../../shared/types';

interface DualAxisScrubberBarProps {
  project: CreativeProject;
  state: ReaderPerspectiveState;
  projection: ReaderScopedProjection;
  onChangeState: (next: ReaderPerspectiveState) => void;
  compact?: boolean;
}

export const DualAxisScrubberBar: React.FC<DualAxisScrubberBarProps> = ({
  project,
  state,
  projection,
  onChangeState,
  compact = false,
}) => {
  const sections = useMemo(() => manuscriptSections(project), [project]);
  const chrono = useMemo(() => buildDualTrackChronology(project), [project]);

  const distinctWorldDates = useMemo(() => {
    const labels = new Set<string>();
    for (const node of [...chrono.chronologicalTrack, ...chrono.undatedOrAmbiguousLane]) {
      if (node.displayLabel && node.displayLabel !== 'Undated / Unspecified') {
        labels.add(node.displayLabel);
      }
    }
    return Array.from(labels).slice(0, 24);
  }, [chrono]);

  const activeOrder = state.readerCutoffOrder ?? Math.max(1, sections.length);
  const activeSection = sections[activeOrder - 1];
  const maxChars = Math.max(0, activeSection?.text.length ?? 0);
  const currentCharOffset =
    state.readerCutoffCharOffset === null
      ? maxChars
      : Math.min(maxChars, Math.max(0, state.readerCutoffCharOffset));

  const isFiltered = projection.isReaderScoped || projection.isWorldTimeFiltered;

  const handleToggleMode = (mode: 'author' | 'reader') => {
    if (mode === 'author') {
      onChangeState({
        mode: 'author',
        readerCutoffSectionId: null,
        readerCutoffOrder: null,
        readerCutoffCharOffset: null,
        worldTimeFilter: 'all',
      });
      return;
    }
    const defaultOrder = state.readerCutoffOrder ?? Math.max(1, Math.min(sections.length, 1));
    const sec = sections[defaultOrder - 1];
    onChangeState({
      ...state,
      mode: 'reader',
      readerCutoffOrder: defaultOrder,
      readerCutoffSectionId: sec?.id ?? null,
      readerCutoffCharOffset: null,
    });
  };

  return (
    <div
      data-testid="dual-axis-scrubber-bar"
      className={`flex flex-wrap items-center justify-between gap-2.5 border-b border-pcc-line bg-pcc-surface/90 px-3 py-2 text-xs text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface/90 dark:text-pcc-dark-ink ${
        compact ? 'text-[11px]' : ''
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Perspective mode"
          className="inline-flex rounded-md border border-pcc-line bg-pcc-canvas p-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
        >
          <button
            type="button"
            data-testid="scrubber-mode-author"
            aria-pressed={state.mode === 'author'}
            onClick={() => handleToggleMode('author')}
            className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
              state.mode === 'author'
                ? 'bg-pcc-surface text-pcc-action shadow-xs dark:bg-pcc-dark-surface dark:text-pcc-dark-ink'
                : 'text-pcc-muted hover:text-pcc-ink dark:text-pcc-dark-muted'
            }`}
          >
            Author (Full)
          </button>
          <button
            type="button"
            data-testid="scrubber-mode-reader"
            aria-pressed={state.mode === 'reader'}
            disabled={sections.length === 0}
            onClick={() => handleToggleMode('reader')}
            className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-45 ${
              state.mode === 'reader'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-pcc-muted hover:text-pcc-ink dark:text-pcc-dark-muted'
            }`}
          >
            Reader As-Of
          </button>
        </div>

        {state.mode === 'reader' && sections.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted">
                Read through:
              </span>
              <select
                aria-label="Reader presentation cutoff scene"
                data-testid="scrubber-scene-select"
                value={activeOrder}
                onChange={(e) => {
                  const nextOrder = Number(e.target.value);
                  const sec = sections[nextOrder - 1];
                  onChangeState({
                    ...state,
                    mode: 'reader',
                    readerCutoffOrder: nextOrder,
                    readerCutoffSectionId: sec?.id ?? null,
                    readerCutoffCharOffset: null,
                  });
                }}
                className="max-w-[200px] truncate rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                {sections.map((sec, idx) => (
                  <option key={sec.id} value={idx + 1}>
                    #{idx + 1} · {sec.title || `Scene ${idx + 1}`}
                  </option>
                ))}
              </select>
            </label>

            {maxChars > 0 && (
              <label className="flex items-center gap-1.5" title="Optional partial UTF-16 passage boundary inside cutoff scene">
                <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Passage:</span>
                <input
                  type="range"
                  aria-label="Reader passage character cutoff"
                  data-testid="scrubber-char-slider"
                  min={0}
                  max={maxChars}
                  step={Math.max(1, Math.floor(maxChars / 25))}
                  value={currentCharOffset}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onChangeState({
                      ...state,
                      readerCutoffCharOffset: val >= maxChars ? null : val,
                    });
                  }}
                  className="w-24 accent-amber-600"
                />
                <span className="font-mono text-[11px] tabular-nums text-pcc-muted dark:text-pcc-dark-muted">
                  {state.readerCutoffCharOffset === null ? 'End' : `${currentCharOffset}/${maxChars}`}
                </span>
              </label>
            )}
          </div>
        )}

        <label className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted">
            World Time:
          </span>
          <select
            aria-label="Story-World Time filter"
            data-testid="scrubber-world-time-select"
            value={
              state.worldTimeFilter === 'all' ||
              state.worldTimeFilter === 'sync-to-reader' ||
              distinctWorldDates.includes(state.worldTimeFilter)
                ? state.worldTimeFilter
                : 'all'
            }
            onChange={(e) =>
              onChangeState({
                ...state,
                worldTimeFilter: e.target.value,
              })
            }
            className="max-w-[170px] truncate rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
          >
            <option value="all">All story-world times</option>
            {state.mode === 'reader' && (
              <option value="sync-to-reader">At or before cutoff scene world date</option>
            )}
            {distinctWorldDates.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
        {isFiltered ? (
          <>
            <span data-testid="scrubber-hidden-summary" className="tabular-nums text-amber-800 dark:text-amber-300">
              Boundary active · Hidden: {projection.hiddenSectionCount} scenes / {projection.hiddenEntityCount} entities / {projection.hiddenAttributeCount} attrs
            </span>
            <button
              type="button"
              data-testid="scrubber-reset-btn"
              onClick={() => handleToggleMode('author')}
              className="whitespace-nowrap rounded border border-amber-500/40 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-200"
            >
              Reset to Full Manuscript
            </button>
          </>
        ) : (
          <span>Full manuscript scope · Author perspective</span>
        )}
      </div>
    </div>
  );
};
