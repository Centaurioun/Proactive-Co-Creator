/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { GenerationMode } from '../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
} from './ui/AtelierPrimitives';

interface WorkspaceBottomBarProps {
  readerMode?: boolean;
  pendingDecisionCount: number;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onAcceptAllPending: () => void;
  onReviewChanges: () => void;
  reviewButtonRef?: React.RefObject<HTMLButtonElement | null>;
  mode: GenerationMode;
  onModeChange: (mode: GenerationMode) => void;
  onGenerate: () => void;
  isGenerating: boolean;
  showOutputDrawer: boolean;
  onToggleOutputDrawer: () => void;
  revisionCount: number;
  isOutdated: boolean;
  compactOnMobile?: boolean;
}

const WorkspaceBottomBar: React.FC<WorkspaceBottomBarProps> = ({
  readerMode = false,
  pendingDecisionCount,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onAcceptAllPending,
  onReviewChanges,
  reviewButtonRef,
  mode,
  onModeChange,
  onGenerate,
  isGenerating,
  showOutputDrawer,
  onToggleOutputDrawer,
  revisionCount,
  isOutdated,
  compactOnMobile = false,
}) => {
  const effectiveCanUndo = !readerMode && canUndo;
  const effectiveCanRedo = !readerMode && canRedo;
  const effectiveUndoLabel = readerMode ? undefined : undoLabel;
  const effectiveRedoLabel = readerMode ? undefined : redoLabel;
  const effectivePendingCount = readerMode ? 0 : pendingDecisionCount;
  const effectiveIsOutdated = !readerMode && isOutdated;

  return (
    <footer
      aria-label="Change review, undo/redo, and generation controls"
      className="z-30 flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-t border-pcc-line bg-pcc-surface px-3 py-2 text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink sm:gap-3 sm:px-4"
    >
      {/* Left: Undo / Redo & Pending Change Review */}
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
        <div
          role="group"
          aria-label="Undo and Redo"
          className="inline-flex overflow-hidden rounded-lg border border-pcc-control dark:border-pcc-dark-control"
        >
          <button
            type="button"
            onClick={onUndo}
            disabled={!effectiveCanUndo}
            title={
              readerMode
                ? 'Undo is disabled in Reader Perspective'
                : effectiveUndoLabel
                  ? `Undo: ${effectiveUndoLabel}`
                  : 'Undo last confirmed change'
            }
            aria-label="Undo"
            className="min-h-9 border-r border-pcc-line bg-pcc-surface px-2.5 text-xs font-medium text-pcc-ink transition-colors hover:bg-pcc-mat disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat sm:px-3"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!effectiveCanRedo}
            title={
              readerMode
                ? 'Redo is disabled in Reader Perspective'
                : effectiveRedoLabel
                  ? `Redo: ${effectiveRedoLabel}`
                  : 'Redo undone change'
            }
            aria-label="Redo"
            className="min-h-9 bg-pcc-surface px-2.5 text-xs font-medium text-pcc-ink transition-colors hover:bg-pcc-mat disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat sm:px-3"
          >
            Redo
          </button>
        </div>

        {readerMode ? (
          <span className="hidden font-mono text-xs text-pcc-muted sm:inline dark:text-pcc-dark-muted">
            Reader Perspective (read-only)
          </span>
        ) : (
          <span className="hidden font-mono text-xs text-pcc-muted pcc-tabular sm:inline dark:text-pcc-dark-muted">
            {effectivePendingCount} pending · {revisionCount} rev{revisionCount === 1 ? '' : 's'}
          </span>
        )}

        {!readerMode && effectivePendingCount > 0 && (
          <button
            type="button"
            onClick={onAcceptAllPending}
            className={ATELIER_BTN_SECONDARY}
          >
            Accept All Pending ({effectivePendingCount})
          </button>
        )}

        <button
          ref={reviewButtonRef}
          type="button"
          disabled={readerMode}
          onClick={onReviewChanges}
          className={ATELIER_BTN_SECONDARY}
        >
          Review Plan &amp; Prompt
        </button>
      </div>

      {/* Right: Mode Selector ('story' | 'image') & Primary Generation Action */}
      <div className={`flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5 ${compactOnMobile ? 'hidden xl:flex' : ''}`}>
        <button
          type="button"
          disabled={readerMode}
          onClick={onToggleOutputDrawer}
          className={ATELIER_BTN_SECONDARY}
        >
          {showOutputDrawer && !readerMode ? 'Hide Output Panel' : 'Show Prompt & Output'}
          {effectiveIsOutdated ? ' (Updated)' : ''}
        </button>

        <div
          role="group"
          aria-label="Generation mode"
          className={ATELIER_SEGMENT_GROUP}
        >
          <button
            type="button"
            disabled={readerMode}
            onClick={() => onModeChange('story')}
            aria-pressed={mode === 'story'}
            className={ATELIER_SEGMENT_TAB(mode === 'story')}
          >
            Story
          </button>
          <button
            type="button"
            disabled={readerMode}
            onClick={() => onModeChange('image')}
            aria-pressed={mode === 'image'}
            className={ATELIER_SEGMENT_TAB(mode === 'image')}
          >
            Image
          </button>
        </div>

        {/* Single Dominant Primary CTA */}
        <button
          type="button"
          onClick={onGenerate}
          disabled={readerMode || isGenerating}
          className={ATELIER_BTN_PRIMARY}
        >
          {isGenerating
            ? mode === 'story'
              ? 'Writing Story...'
              : 'Generating Images...'
            : mode === 'story'
              ? 'Generate Story'
              : 'Generate Images'}
        </button>
      </div>
    </footer>
  );
};

export default WorkspaceBottomBar;
