/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { CreativeProject } from '../../shared/types';
import type { ManuscriptSection } from '../../shared/narrativeTypes';
import type { NarrativeBase } from '../../lib/narrative/manuscriptModel';
import type { ProseTypographyPreference } from '../../lib/workspacePreference';
import { ProseTypographyControl } from './ProseTypographyControl';
import { AtelierStatusBadge } from '../ui/AtelierPrimitives';

interface ManuscriptHeaderBarProps {
  project: CreativeProject;
  words: number;
  focus: boolean;
  enabled: boolean;
  canExportDraft?: boolean;
  saving: boolean;
  adopting: boolean;
  isComposing: boolean;
  hasDraft: boolean;
  draft: { base: NarrativeBase; sections: ManuscriptSection[] } | null;
  canUndo: boolean;
  canRedo: boolean;
  storyCount: number;
  error: string;
  buttonClassName: string;
  prosePreference?: ProseTypographyPreference;
  onChangeProsePreference?: (next: ProseTypographyPreference) => void;
  onToggleFocus: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveDraft: () => void;
  onStartAdopting: () => void;
  onExportDraft: () => void;
  onDiscardDraft: () => void;
}

const ManuscriptHeaderBar: React.FC<ManuscriptHeaderBarProps> = ({
  project,
  words,
  focus,
  enabled,
  canExportDraft = true,
  saving,
  adopting,
  isComposing,
  hasDraft,
  canUndo,
  canRedo,
  storyCount,
  error,
  buttonClassName,
  prosePreference,
  onChangeProsePreference,
  onToggleFocus,
  onUndo,
  onRedo,
  onSaveDraft,
  onStartAdopting,
  onExportDraft,
  onDiscardDraft,
}) => {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-pcc-ink dark:text-pcc-dark-ink">
            Working Manuscript
          </h1>
          <p className="pcc-tabular break-words text-sm text-pcc-muted dark:text-pcc-dark-muted">
            {project.name} · {words.toLocaleString()} words
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {prosePreference && onChangeProsePreference && (
            <ProseTypographyControl
              preference={prosePreference}
              onChange={onChangeProsePreference}
            />
          )}
          <button
            type="button"
            className={buttonClassName}
            aria-pressed={focus}
            disabled={isComposing}
            onClick={onToggleFocus}
          >
            {focus ? 'Return to writing' : 'Focus mode'}
          </button>
          {!focus && (
            <button
              type="button"
              className={buttonClassName}
              disabled={!enabled || hasDraft || !canUndo}
              onClick={onUndo}
            >
              Undo
            </button>
          )}
          {!focus && (
            <button
              type="button"
              className={buttonClassName}
              disabled={!enabled || hasDraft || !canRedo}
              onClick={onRedo}
            >
              Redo
            </button>
          )}
        </div>
      </header>
      {!enabled && (
        <p role="status" className="mt-3 text-sm text-pcc-muted dark:text-pcc-dark-muted">
          Writing requires available IndexedDB and a verified workspace load.
        </p>
      )}
      <div className="my-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={buttonClassName}
          disabled={!hasDraft || saving || !enabled || isComposing || adopting}
          onClick={onSaveDraft}
        >
          Save manuscript
        </button>
        <span role="status" className="inline-flex items-center gap-1.5 text-sm">
          {saving ? (
            <AtelierStatusBadge tone="action" label="Saving…" />
          ) : hasDraft ? (
            <AtelierStatusBadge tone="inference" label="Unsaved draft" />
          ) : project.persistedRevision === project.revision ? (
            <AtelierStatusBadge tone="canon" label="Saved" />
          ) : (
            <AtelierStatusBadge tone="belief" label="Project changes pending" />
          )}
        </span>
        {storyCount > 0 && (
          <button
            type="button"
            className={buttonClassName}
            disabled={!enabled || saving || hasDraft || isComposing}
            onClick={onStartAdopting}
          >
            Adopt generated story
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mb-3 break-words text-sm font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
          {error}
        </p>
      )}
      {hasDraft && !saving && !adopting && (
        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" className={buttonClassName} disabled={!canExportDraft} onClick={onExportDraft}>
            Export draft
          </button>
          <button type="button" className={buttonClassName} onClick={onDiscardDraft}>
            Discard draft
          </button>
        </div>
      )}
    </>
  );
};

export default ManuscriptHeaderBar;
