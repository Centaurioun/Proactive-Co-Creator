/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ATELIER_BTN_QUIET,
  ATELIER_BTN_SECONDARY,
  ATELIER_SELECT,
} from '../ui/AtelierPrimitives';

interface ContentExportSectionProps {
  contentExports: { id: string; label: string }[];
  onExportJson: () => void;
  onExportStoryBibleMarkdown: () => void;
  onExportPromptText: () => void;
  onExportManuscript?: () => void;
  onExportManuscriptDocx?: () => void;
  onExportManuscriptText?: () => void;
  onExportContent: (id: string) => void;
  onExportContentBundle: (ids: string[]) => void;
}

const ContentExportSection: React.FC<ContentExportSectionProps> = ({
  contentExports,
  onExportJson,
  onExportStoryBibleMarkdown,
  onExportPromptText,
  onExportManuscript,
  onExportManuscriptDocx,
  onExportManuscriptText,
  onExportContent,
  onExportContentBundle,
}) => {
  const [selectedExport, setSelectedExport] = useState('');
  const [selectedBundleExports, setSelectedBundleExports] = useState<string[]>([]);

  return (
    <>
      <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
        Export Content
      </h3>
      <div className="grid grid-cols-1 gap-2">
        <button
          type="button"
          onClick={onExportJson}
          className={`${ATELIER_BTN_SECONDARY} w-full justify-start text-left`}
        >
          Download Project Backup (.json)
        </button>
        <button
          type="button"
          onClick={onExportStoryBibleMarkdown}
          className={`${ATELIER_BTN_SECONDARY} w-full justify-start text-left`}
        >
          Export Story Bible as Markdown (.md)
        </button>
        <button
          type="button"
          onClick={onExportPromptText}
          className={`${ATELIER_BTN_SECONDARY} w-full justify-start text-left`}
        >
          Export Refined Prompt (.txt)
        </button>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {onExportManuscript && (
          <button type="button" className={`${ATELIER_BTN_QUIET} underline`} onClick={onExportManuscript}>
            Download Working Manuscript (.md)
          </button>
        )}
        {onExportManuscriptDocx && (
          <button type="button" className={`${ATELIER_BTN_QUIET} underline`} onClick={onExportManuscriptDocx}>
            Download Working Manuscript (.docx)
          </button>
        )}
        {onExportManuscriptText && (
          <button type="button" className={`${ATELIER_BTN_QUIET} underline`} onClick={onExportManuscriptText}>
            Download Working Manuscript (.txt)
          </button>
        )}
      </div>

      {contentExports.length > 0 && (
        <div className="flex flex-col gap-2 text-xs">
          <label className="flex min-w-0 flex-col gap-1 text-pcc-ink dark:text-pcc-dark-ink">
            Content to export
            <select
              className={`${ATELIER_SELECT} max-w-full`}
              value={selectedExport}
              onChange={(event) => setSelectedExport(event.target.value)}
            >
              <option value="">Select content</option>
              {contentExports.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={`${ATELIER_BTN_QUIET} self-end underline`}
            disabled={!contentExports.some((entry) => entry.id === selectedExport)}
            onClick={() => onExportContent(selectedExport)}
          >
            Download selected content
          </button>
          <fieldset className="pcc-reference-surface space-y-1 rounded-lg p-2.5">
            <legend className="px-1 font-semibold text-pcc-ink dark:text-pcc-dark-ink">Content ZIP bundle</legend>
            {contentExports.map((entry) => (
              <label key={entry.id} className="flex items-start gap-2 text-pcc-ink dark:text-pcc-dark-ink">
                <input
                  type="checkbox"
                  checked={selectedBundleExports.includes(entry.id)}
                  onChange={(event) =>
                    setSelectedBundleExports((previous) =>
                      event.target.checked
                        ? [...previous, entry.id]
                        : previous.filter((id) => id !== entry.id)
                    )
                  }
                />
                <span>{entry.label}</span>
              </label>
            ))}
            <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
              ZIP includes a manifest and selected content. It is not a full project backup.
            </p>
            <button
              type="button"
              className={`${ATELIER_BTN_QUIET} underline`}
              disabled={selectedBundleExports.length === 0}
              onClick={() => onExportContentBundle(selectedBundleExports)}
            >
              Download selected content ZIP
            </button>
          </fieldset>
        </div>
      )}
    </>
  );
};

export default ContentExportSection;
