/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_QUIET,
  ATELIER_INPUT,
} from '../ui/AtelierPrimitives';

interface ProjectBackupRestoreSectionProps {
  onPreviewProjectJson: (rawJson: string) => Promise<CreativeProject>;
  onImportProjectJson: (rawJson: string) => Promise<{ ok: boolean; error?: string }>;
}

const ProjectBackupRestoreSection: React.FC<ProjectBackupRestoreSectionProps> = ({
  onPreviewProjectJson,
  onImportProjectJson,
}) => {
  const [importJsonText, setImportJsonText] = useState('');
  const [restorePreview, setRestorePreview] = useState<{
    raw: string;
    project: CreativeProject;
  } | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [importMessage, setImportMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const mountedRef = useRef(true);
  const requestEpochRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestEpochRef.current += 1;
    };
  }, []);

  async function previewProjectBackup(raw: string) {
    const epoch = ++requestEpochRef.current;
    setRestorePreview(null);
    setImportMessage(null);
    setRestoreBusy(true);
    try {
      const preview = await onPreviewProjectJson(raw);
      if (!mountedRef.current || epoch !== requestEpochRef.current) return;
      setRestorePreview({ raw, project: preview });
    } catch (cause) {
      if (!mountedRef.current || epoch !== requestEpochRef.current) return;
      setImportMessage({
        ok: false,
        text: cause instanceof Error ? cause.message : 'Invalid backup.',
      });
    } finally {
      if (mountedRef.current && epoch === requestEpochRef.current) {
        setRestoreBusy(false);
      }
    }
  }

  const handleFileImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    const epoch = ++requestEpochRef.current;
    void file
      .text()
      .then(
        (raw) => {
          if (!mountedRef.current || epoch !== requestEpochRef.current) return;
          return previewProjectBackup(raw);
        },
        () => {
          if (!mountedRef.current || epoch !== requestEpochRef.current) return;
          setImportMessage({ ok: false, text: 'Backup file could not be read.' });
        }
      );
  };

  const handleRestoreCopy = async () => {
    if (!restorePreview) return;
    const epoch = ++requestEpochRef.current;
    const raw = restorePreview.raw;
    setRestoreBusy(true);
    try {
      const result = await onImportProjectJson(raw);
      if (!mountedRef.current || epoch !== requestEpochRef.current) return;
      setImportMessage({
        ok: result.ok,
        text: result.ok
          ? 'Restored project copy saved.'
          : result.error ?? 'Restore failed.',
      });
      if (result.ok) {
        setRestorePreview(null);
        setImportJsonText('');
      }
    } catch (cause) {
      if (!mountedRef.current || epoch !== requestEpochRef.current) return;
      setImportMessage({
        ok: false,
        text: cause instanceof Error ? cause.message : 'Restore failed.',
      });
    } finally {
      if (mountedRef.current && epoch === requestEpochRef.current) {
        setRestoreBusy(false);
      }
    }
  };

  return (
    <div className="space-y-2 pt-2">
      <label className="block text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
        Restore Project Backup from JSON File or Paste JSON
      </label>
      <input
        type="file"
        accept=".json,application/json"
        onChange={handleFileImport}
        aria-label="Import project JSON file"
        className="block w-full text-xs text-pcc-secondary dark:text-pcc-dark-secondary file:mr-2 file:rounded-md file:border file:border-pcc-action/30 file:bg-pcc-action-tint file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-pcc-action dark:file:border-pcc-dark-action/30 dark:file:bg-pcc-dark-action-tint dark:file:text-pcc-dark-action"
      />
      <div className="flex gap-1.5">
        <input
          type="text"
          value={importJsonText}
          onChange={(e) => setImportJsonText(e.target.value)}
          placeholder="Or paste raw project JSON here..."
          aria-label="Paste project JSON"
          className={`${ATELIER_INPUT} flex-1 min-w-0 py-1.5 text-xs`}
        />
        <button
          type="button"
          disabled={restoreBusy || !importJsonText.trim()}
          onClick={() => void previewProjectBackup(importJsonText)}
          className={ATELIER_BTN_PRIMARY}
        >
          Preview JSON
        </button>
      </div>
      {restorePreview && (
        <div className="pcc-draft-surface pcc-tabular space-y-2 rounded-lg p-3 text-xs">
          <p className="break-words font-medium text-pcc-ink dark:text-pcc-dark-ink">
            {restorePreview.project.name} · Schema {restorePreview.project.schemaVersion} · Revision{' '}
            {restorePreview.project.revision}
          </p>
          <p className="text-pcc-secondary dark:text-pcc-dark-secondary">
            A separate project will be created with the included manuscript, plan, artifacts and history.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${ATELIER_BTN_QUIET} font-semibold text-pcc-action underline dark:text-pcc-dark-action`}
              disabled={restoreBusy}
              onClick={() => void handleRestoreCopy()}
            >
              Restore a copy
            </button>
            <button
              type="button"
              className={`${ATELIER_BTN_QUIET} underline`}
              disabled={restoreBusy}
              onClick={() => setRestorePreview(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {importMessage && (
        <p
          role="alert"
          className={`text-xs font-medium ${
            importMessage.ok
              ? 'text-pcc-canon-ink dark:text-pcc-dark-canon-ink'
              : 'text-pcc-danger-ink dark:text-pcc-dark-danger-ink'
          }`}
        >
          {importMessage.text}
        </p>
      )}
    </div>
  );
};

export default ProjectBackupRestoreSection;
