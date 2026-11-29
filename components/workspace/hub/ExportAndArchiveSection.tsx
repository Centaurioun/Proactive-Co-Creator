/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import type { CreativeProject } from '../../../shared/types';
import type {
  ArchiveRestoreSequenceResult,
  VerifiedArchiveRestoreResult,
} from '../../../lib/narrative/recovery/allProjectsArchive';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_QUIET,
  ATELIER_BTN_SECONDARY,
} from '../../ui/AtelierPrimitives';
import { runArchiveRestoreWithFinally } from './backupOperations';

interface ExportAndArchiveSectionProps {
  projectId: string;
  savedProjects: CreativeProject[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  setMessage: (message: string) => void;
  isCurrentTarget: (id: string) => boolean;
  retentionEnabled: boolean;
  maxBackups: number;
  autoBackupEnabled: boolean;
  openExport: () => void;
  restoreArchiveProjects?: (projects: CreativeProject[]) => Promise<ArchiveRestoreSequenceResult<CreativeProject>>;
  onExportManuscriptDocx?: () => void;
  onExportManuscriptText?: () => void;
  onExportStoryBible?: () => void;
  onExportPrompt?: () => void;
  onExportIssuesAudit?: () => void;
  onDownloadAllProjectsArchive?: (filename: string, bytes: Uint8Array) => void;
}

export const ExportAndArchiveSection: React.FC<ExportAndArchiveSectionProps> = ({
  projectId,
  savedProjects,
  busy,
  setBusy,
  setMessage,
  isCurrentTarget,
  retentionEnabled,
  maxBackups,
  autoBackupEnabled,
  openExport,
  restoreArchiveProjects,
  onExportManuscriptDocx,
  onExportManuscriptText,
  onExportStoryBible,
  onExportPrompt,
  onExportIssuesAudit,
  onDownloadAllProjectsArchive,
}) => {
  const [archivePreview, setArchivePreview] = useState<VerifiedArchiveRestoreResult | null>(null);
  const [archiveError, setArchiveError] = useState('');
  const [archiveRestoredCount, setArchiveRestoredCount] = useState(0);

  const handleExportAllProjects = async () => {
    setBusy(true);
    setMessage('');
    try {
      const { buildAllProjectsArchiveZip } = await import('../../../lib/narrative/recovery/allProjectsArchive');
      const archive = await buildAllProjectsArchiveZip(savedProjects, {
        retentionEnabled,
        retentionMaxBackups: maxBackups,
        autoBackupEnabled,
      });
      if (!isCurrentTarget(projectId)) return;
      onDownloadAllProjectsArchive?.(archive.filename, archive.bytes);
      setMessage(`Exported verified portable archive (${archive.manifest.projectCount} project(s), SHA-256 manifest included).`);
    } catch (cause) {
      if (isCurrentTarget(projectId)) {
        setMessage(cause instanceof Error ? cause.message : 'All-projects archive export failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectArchiveFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setArchiveError('');
    setArchivePreview(null);
    setArchiveRestoredCount(0);
    setBusy(true);
    try {
      const { parseAndVerifyAllProjectsArchive } = await import('../../../lib/narrative/recovery/allProjectsArchive');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const existingIds = new Set(savedProjects.map((p) => p.id));
      const verified = await parseAndVerifyAllProjectsArchive(bytes, existingIds);
      if (isCurrentTarget(projectId)) setArchivePreview(verified);
    } catch (cause) {
      if (isCurrentTarget(projectId)) {
        setArchiveError(cause instanceof Error ? cause.message : 'Portable archive could not be verified.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmArchiveRestore = async () => {
    if (!restoreArchiveProjects || !archivePreview) return;
    const previewSnapshot = archivePreview;
    await runArchiveRestoreWithFinally({
      setBusy,
      setArchiveError,
      run: async () => {
        const res = await restoreArchiveProjects(previewSnapshot.projects);
        if (!isCurrentTarget(projectId)) return;
        if (res.ok) {
          setArchivePreview(null);
          setMessage(`Restored ${archiveRestoredCount + res.count} verified project(s) from portable archive.`);
          setArchiveRestoredCount(0);
          return;
        }
        setArchiveError(res.error ?? 'Archive restore failed.');
        if (res.count > 0 && res.remainingProjects?.length) {
          setArchiveRestoredCount((count) => count + res.count);
          setArchivePreview((current) => (current ? { ...current, projects: res.remainingProjects! } : current));
          setMessage(`${res.count} project(s) restored in this attempt; retry will process only the remaining archive projects.`);
        } else if (res.count > 0) {
          setArchivePreview(null);
          setArchiveRestoredCount(0);
        }
      },
    });
  };

  return (
    <>
      <section aria-labelledby="recovery-export-title" className="space-y-1 border-t border-pcc-line pt-6 dark:border-pcc-dark-line">
        <h2 id="recovery-export-title" className="font-display text-xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">Backup, export &amp; recovery</h2>
        <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
          A verified project backup contains restorable project data. Content exports such as DOCX, Markdown and TXT are separate files.
        </p>
        <button
          type="button"
          className={`${ATELIER_BTN_QUIET} mt-2 font-semibold text-pcc-action hover:underline dark:text-pcc-dark-action`}
          onClick={openExport}
        >
          Open export center
        </button>
      </section>

      <section aria-labelledby="export-center-heading" className="pcc-canon-surface space-y-3 rounded-xl p-4">
        <h2 id="export-center-heading" className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Export Center &amp; Portable All-Projects Archive</h2>
        <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
          Export working manuscript deliverables (DOCX, Markdown, TXT), Story Bible, refined prompt, evidence/issues audit, or a SHA-256 verified all-projects portable ZIP archive. Exports never include API keys or secrets.
        </p>
        <div className="flex flex-wrap gap-2">
          {onExportManuscriptDocx && (
            <button type="button" className={ATELIER_BTN_SECONDARY} onClick={onExportManuscriptDocx}>
              Export Manuscript (.docx)
            </button>
          )}
          {onExportManuscriptText && (
            <button type="button" className={ATELIER_BTN_SECONDARY} onClick={onExportManuscriptText}>
              Export Manuscript (.txt)
            </button>
          )}
          {onExportStoryBible && (
            <button type="button" className={ATELIER_BTN_SECONDARY} onClick={onExportStoryBible}>
              Export Story Bible (.md)
            </button>
          )}
          {onExportPrompt && (
            <button type="button" className={ATELIER_BTN_SECONDARY} onClick={onExportPrompt}>
              Export Refined Prompt (.txt)
            </button>
          )}
          {onExportIssuesAudit && (
            <button type="button" className={ATELIER_BTN_SECONDARY} onClick={onExportIssuesAudit}>
              Export Issues &amp; Audit (.md)
            </button>
          )}
          <button type="button" className={ATELIER_BTN_PRIMARY} disabled={busy || savedProjects.length === 0} onClick={() => void handleExportAllProjects()}>
            Download All-Projects Archive (.zip · {savedProjects.length})
          </button>
        </div>

        <div className="space-y-2 border-t border-pcc-line pt-3 text-xs dark:border-pcc-dark-line">
          <label className="block font-semibold text-pcc-ink dark:text-pcc-dark-ink" htmlFor="all-projects-archive-input">
            Restore from All-Projects Portable Archive (.zip)
          </label>
          <input
            id="all-projects-archive-input"
            type="file"
            accept=".zip,application/zip"
            onChange={(e) => void handleSelectArchiveFile(e)}
            className="block w-full text-xs text-pcc-secondary dark:text-pcc-dark-secondary"
          />
          {archiveError && <p role="alert" className="text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{archiveError}</p>}
          {archivePreview && (
            <div className="pcc-draft-surface space-y-2 rounded-lg p-3">
              <p className="pcc-tabular font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                {archiveRestoredCount > 0
                  ? `Partial restore: ${archiveRestoredCount} project(s) restored; ${archivePreview.projects.length} remain.`
                  : `Verified archive: ${archivePreview.projects.length} project(s) · Exported ${new Date(archivePreview.manifest.exportedAt).toLocaleString()}`}
              </p>
              {archivePreview.remappedIds.length > 0 && (
                <p className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                  {archivePreview.remappedIds.length} colliding project ID(s) will be restored as separate copies with fresh IDs (no existing project will be overwritten).
                </p>
              )}
              {archivePreview.warnings.map((w, idx) => (
                <p key={idx} className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">{w}</p>
              ))}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !restoreArchiveProjects}
                  onClick={() => void handleConfirmArchiveRestore()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  {archiveRestoredCount > 0
                    ? `Restore Remaining Projects (${archivePreview.projects.length})`
                    : `Confirm Verified Restore (${archivePreview.projects.length})`}
                </button>
                <button type="button" className={ATELIER_BTN_SECONDARY} onClick={() => { setArchivePreview(null); setArchiveRestoredCount(0); }}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
};
