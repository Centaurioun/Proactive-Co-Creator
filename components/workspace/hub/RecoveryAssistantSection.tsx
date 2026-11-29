/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import type { CreativeProject } from '../../../shared/types';
import type { HydrationWriteGate } from '../../../lib/controller/projectListSync';
import {
  compareProjectWithBackup,
  createFullFidelityBackup,
  inspectAndVerifyBackupPayload,
  listBrowserBackupsWithDiagnostics,
  validateReplacementConfirmation,
  type BackupComparisonSummary,
  type CorruptBrowserBackupRecord,
  type VerifiedBackupInspectionResult,
} from '../../../lib/narrative/recovery/fullFidelityRecovery';
import { safeFilename, saveBackup } from '../../../lib/narrative/recovery';
import { downloadTextFile } from '../../../lib/workspace/projectExports';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  guardActionUnderReaderScope,
  type ReaderPerspectiveState,
} from '../../../lib/narrative/readerScope';

interface RecoveryAssistantSectionProps {
  project: CreativeProject;
  backupCount: number;
  hydrationGate?: HydrationWriteGate;
  hasStorageAlert?: boolean;
  readerPerspectiveState?: ReaderPerspectiveState;
  onExitReaderMode?: () => void;
  onExportJsonBackup?: () => void;
  onOpenReviewSync?: () => void;
  onRestoreBackupPayload?: (payload: string, replace?: boolean) => Promise<{ ok: boolean; error?: string }>;
  onAfterBackupOrRestore?: (summary: string) => void;
}

export function RecoveryAssistantSection({
  project,
  backupCount,
  hydrationGate = 'ready',
  hasStorageAlert = false,
  readerPerspectiveState = DEFAULT_READER_PERSPECTIVE_STATE,
  onExitReaderMode,
  onExportJsonBackup,
  onOpenReviewSync,
  onRestoreBackupPayload,
  onAfterBackupOrRestore,
}: RecoveryAssistantSectionProps) {
  const isDurablySynced = project.persistedRevision === project.revision;
  const readerGuard = useMemo(
    () => guardActionUnderReaderScope('recovery-assistant', readerPerspectiveState),
    [readerPerspectiveState]
  );

  const [storageEstimate, setStorageEstimate] = useState<{ usageBytes?: number; quotaBytes?: number } | null>(null);
  const [corruptRecords, setCorruptRecords] = useState<CorruptBrowserBackupRecord[]>([]);
  const [diagError, setDiagError] = useState('');
  const [exportingV2, setExportingV2] = useState(false);
  const [actionStatus, setActionStatus] = useState('');

  // Local backup inspection + side-by-side comparison state
  const [inspectedRawPayload, setInspectedRawPayload] = useState<string>('');
  const [inspectedBackup, setInspectedBackup] = useState<VerifiedBackupInspectionResult | null>(null);
  const [inspectError, setInspectError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [showReplacePanel, setShowReplacePanel] = useState(false);
  const [replaceConfirmName, setReplaceConfirmName] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((est) => {
          if (!cancelled) {
            setStorageEstimate({ usageBytes: est.usage, quotaBytes: est.quota });
          }
        })
        .catch(() => {
          /* optional browser capability */
        });
    }
    void listBrowserBackupsWithDiagnostics(project.id).then(
      (res) => {
        if (cancelled) return;
        setCorruptRecords(res.corrupt);
        setDiagError('');
      },
      () => {
        if (cancelled) return;
        setDiagError('Could not inspect browser backup storage.');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [project.id, backupCount]);

  const comparison: BackupComparisonSummary | null = useMemo(() => {
    if (!inspectedBackup) return null;
    return compareProjectWithBackup(project, inspectedBackup.project);
  }, [project, inspectedBackup]);

  const replacementCheck = useMemo(() => {
    if (!inspectedBackup) return { ok: false, error: 'Inspect a verified backup first.' };
    return validateReplacementConfirmation(project, inspectedBackup.project, replaceConfirmName);
  }, [project, inspectedBackup, replaceConfirmName]);

  const handleDownloadFullFidelityV2 = async () => {
    if (exportingV2) return;
    setExportingV2(true);
    setActionStatus('');
    try {
      const backupV2 = await createFullFidelityBackup(
        project,
        `Manual full-fidelity backup (r${project.revision})`
      );
      downloadTextFile(
        safeFilename(project.name, `r${project.revision}-full-v2-backup`, 'json'),
        JSON.stringify(backupV2, null, 2),
        'application/json;charset=utf-8'
      );
      const msg = `Downloaded verified v2 backup (${backupV2.bytes.toLocaleString()} bytes, ${backupV2.sourceCompleteness}).`;
      setActionStatus(msg);
      onAfterBackupOrRestore?.(msg);
    } catch (cause) {
      setActionStatus(cause instanceof Error ? cause.message : 'Full-fidelity backup failed.');
    } finally {
      setExportingV2(false);
    }
  };

  const handleInspectFile = async (file: File | null) => {
    setInspectError('');
    setActionStatus('');
    setInspectedBackup(null);
    setInspectedRawPayload('');
    setShowReplacePanel(false);
    setReplaceConfirmName('');
    if (!file) return;
    try {
      const text = await file.text();
      const verified = await inspectAndVerifyBackupPayload(text);
      setInspectedRawPayload(text);
      setInspectedBackup(verified);
    } catch (cause) {
      setInspectError(
        cause instanceof Error ? cause.message : 'Could not verify the selected backup file.'
      );
    }
  };

  const handleRestoreCopy = async () => {
    if (!onRestoreBackupPayload || !inspectedRawPayload || restoring) return;
    setRestoring(true);
    setActionStatus('');
    try {
      const result = await onRestoreBackupPayload(inspectedRawPayload, false);
      if (!result.ok) {
        setActionStatus(result.error ?? 'Restore as copy failed.');
      } else {
        const msg = 'Restored verified backup as an independent new project copy.';
        setActionStatus(msg);
        onAfterBackupOrRestore?.(msg);
      }
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmedReplace = async () => {
    if (!onRestoreBackupPayload || !inspectedRawPayload || !replacementCheck.ok || restoring) return;
    setRestoring(true);
    setActionStatus('');
    try {
      // Capture automatic safety checkpoint of active project before replacement
      await saveBackup(project, `Pre-replace safety checkpoint (r${project.revision})`);
      const result = await onRestoreBackupPayload(inspectedRawPayload, true);
      if (!result.ok) {
        setActionStatus(result.error ?? 'Project replacement failed.');
      } else {
        const msg = 'Captured safety checkpoint and replaced active project from verified backup.';
        setActionStatus(msg);
        setShowReplacePanel(false);
        setReplaceConfirmName('');
        onAfterBackupOrRestore?.(msg);
      }
    } catch (cause) {
      setActionStatus(cause instanceof Error ? cause.message : 'Replacement aborted safely.');
    } finally {
      setRestoring(false);
    }
  };

  const formatMb = (bytes?: number) =>
    typeof bytes === 'number' ? `${(bytes / (1024 * 1024)).toFixed(2)} MB` : 'Unknown';

  return (
    <section
      aria-label="Recovery assistant"
      data-testid="recovery-assistant-section"
      className="space-y-5 rounded-xl border border-[#dad8d2] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h2 className="text-base font-semibold text-[#25262a] dark:text-gray-100">
            Recovery Assistant &amp; Full-Fidelity Local Backups
          </h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
            Your work is stored locally in IndexedDB. Download a verified full-fidelity backup (v2 with SHA-256 integrity, all WP01–WP05 sessions, locks, sandboxes, and retained sources) or inspect a backup side-by-side before restoring.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="download-v2-backup-btn"
            disabled={!readerGuard.allowed || exportingV2}
            onClick={() => void handleDownloadFullFidelityV2()}
            className="min-h-10 rounded-lg bg-[#62445e] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#52374f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exportingV2 ? 'Verifying & Exporting…' : 'Download Full-Fidelity Backup (v2)'}
          </button>
          {onExportJsonBackup && (
            <button
              type="button"
              disabled={!readerGuard.allowed}
              onClick={onExportJsonBackup}
              className="min-h-10 rounded-lg border border-[#dad8d2] bg-[#fbfaf7] px-3.5 py-2 text-sm font-medium text-[#25262a] hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            >
              Quick Raw JSON
            </button>
          )}
          {onOpenReviewSync && (
            <button
              type="button"
              onClick={onOpenReviewSync}
              className="min-h-10 rounded-lg border border-[#dad8d2] bg-[#fbfaf7] px-3.5 py-2 text-sm font-medium text-[#25262a] hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            >
              Open Narrative Sync
            </button>
          )}
        </div>
      </div>

      {!readerGuard.allowed && (
        <div
          role="alert"
          data-testid="recovery-reader-gate"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <span>{readerGuard.reason}</span>
          {onExitReaderMode && (
            <button
              type="button"
              onClick={onExitReaderMode}
              className="rounded bg-amber-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Exit Reader Mode
            </button>
          )}
        </div>
      )}

      {actionStatus && (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
        >
          {actionStatus}
        </p>
      )}

      {/* Storage & Diagnostics Cards */}
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 dark:border-gray-800 dark:bg-gray-950">
          <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">Active Revision &amp; Durability</dt>
          <dd className="mt-1 text-sm font-semibold text-[#25262a] dark:text-gray-100">
            Revision #{project.revision}
          </dd>
          <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
            {hasStorageAlert
              ? 'Attention needed — review the storage alert banner above.'
              : hydrationGate === 'unavailable'
                ? 'IndexedDB unavailable — download v2 JSON or encrypted backup.'
                : isDurablySynced
                  ? 'Durably persisted in IndexedDB.'
                  : 'Local changes pending durable sync.'}
          </p>
        </div>

        <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 dark:border-gray-800 dark:bg-gray-950">
          <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">Browser Safety Backups</dt>
          <dd className="mt-1 text-sm font-semibold text-[#25262a] dark:text-gray-100">
            {backupCount} verified {backupCount === 1 ? 'snapshot' : 'snapshots'}
            {corruptRecords.length > 0 && (
              <span className="ml-1.5 text-amber-700 dark:text-amber-300">
                · {corruptRecords.length} unreadable
              </span>
            )}
          </dd>
          <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
            Restoring creates an independent full-fidelity copy by default.
          </p>
        </div>

        <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 dark:border-gray-800 dark:bg-gray-950">
          <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">Browser Storage Estimate</dt>
          <dd className="mt-1 text-sm font-semibold text-[#25262a] dark:text-gray-100">
            {storageEstimate
              ? `${formatMb(storageEstimate.usageBytes)} / ${formatMb(storageEstimate.quotaBytes)}`
              : 'Local IndexedDB'}
          </dd>
          <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
            Clearing site data removes browser storage. Keep periodic offline or encrypted backups.
          </p>
        </div>
      </dl>

      {/* Explicit Corrupt Browser Backup Diagnostics (D-23) */}
      {(corruptRecords.length > 0 || diagError) && (
        <div
          role="alert"
          data-testid="corrupt-backup-diagnostics"
          className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="font-semibold">Unreadable / Corrupt Browser Backup Records Detected</p>
          {diagError && <p>{diagError}</p>}
          {corruptRecords.length > 0 && (
            <ul className="list-disc space-y-1 pl-4">
              {corruptRecords.map((rec) => (
                <li key={rec.id}>
                  <code>{rec.id}</code> — {rec.reason}
                  {typeof rec.rawByteEstimate === 'number' ? ` (~${rec.rawByteEstimate} bytes)` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Inspect & Side-by-Side Restore Comparison */}
      {readerGuard.allowed && (
        <div className="space-y-3 rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-4 dark:border-gray-800 dark:bg-gray-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#25262a] dark:text-gray-100">
                Inspect, Compare &amp; Restore a Local Backup File
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                Supports v2 full-fidelity backups, legacy v1 backups, and raw project JSON. Verify integrity and compare counts before restoring.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center rounded-lg border border-[#dad8d2] bg-white px-3 py-1.5 text-xs font-semibold text-[#62445e] hover:bg-[#f3edf2] dark:border-gray-700 dark:bg-gray-900 dark:text-purple-200">
              <span>Choose JSON backup…</span>
              <input
                type="file"
                accept=".json,application/json"
                data-testid="inspect-local-backup-input"
                className="sr-only"
                onChange={(e) => void handleInspectFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          {inspectError && (
            <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
              {inspectError}
            </p>
          )}

          {inspectedBackup && comparison && (
            <div data-testid="backup-comparison-preview" className="space-y-3 rounded-lg border border-[#dad8d2] bg-white p-3.5 text-xs dark:border-gray-700 dark:bg-gray-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm">{inspectedBackup.project.name}</p>
                  <p className="text-[11px] text-gray-600 dark:text-gray-400">
                    Format: <strong>v{inspectedBackup.formatVersion}</strong> · SHA-256:{' '}
                    <strong>{inspectedBackup.formatVersion === 'raw-json' ? 'Computed on import' : 'Verified'}</strong> ·
                    Sources: <strong>{inspectedBackup.sourceCompleteness}</strong>
                  </p>
                </div>
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                  Schema Validated
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded border border-[#eeebe5] p-2 dark:border-gray-800">
                  <p className="text-[11px] text-gray-500">Revision</p>
                  <p className="font-semibold">
                    Current r{comparison.currentRevision} → Backup r{comparison.backupRevision} (
                    {comparison.revisionDelta >= 0 ? `+${comparison.revisionDelta}` : comparison.revisionDelta})
                  </p>
                </div>
                <div className="rounded border border-[#eeebe5] p-2 dark:border-gray-800">
                  <p className="text-[11px] text-gray-500">Est. Manuscript Words</p>
                  <p className="font-semibold">
                    {comparison.currentWords.toLocaleString()} → {comparison.backupWords.toLocaleString()} (
                    {comparison.wordDelta >= 0 ? `+${comparison.wordDelta}` : comparison.wordDelta})
                  </p>
                </div>
                <div className="rounded border border-[#eeebe5] p-2 dark:border-gray-800">
                  <p className="text-[11px] text-gray-500">Historical Collections</p>
                  <p className="font-semibold">
                    {comparison.backupCounts.creativeSessions} sessions · {comparison.backupCounts.storyLabSandboxes} sandboxes · {comparison.backupCounts.creativeLocks} locks
                  </p>
                </div>
              </div>

              {onRestoreBackupPayload && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="restore-backup-as-copy-btn"
                    disabled={restoring}
                    onClick={() => void handleRestoreCopy()}
                    className="rounded-lg bg-[#62445e] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#52374f] disabled:opacity-50"
                  >
                    {restoring ? 'Restoring…' : 'Restore as New Copy (Recommended)'}
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-replace-project-btn"
                    onClick={() => setShowReplacePanel((prev) => !prev)}
                    className="rounded-lg border border-red-300 px-3 py-2 text-xs font-medium text-red-800 hover:bg-red-50 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-950/30"
                  >
                    {showReplacePanel ? 'Cancel Replace' : 'Replace Active Project…'}
                  </button>
                </div>
              )}

              {showReplacePanel && (
                <div className="space-y-2 rounded-lg border border-red-300 bg-red-50/70 p-3 dark:border-red-800 dark:bg-red-950/30">
                  <p className="font-semibold text-red-900 dark:text-red-200">
                    Destructive Replacement Confirmation
                  </p>
                  <p className="text-[11px] text-red-900/90 dark:text-red-200/90">
                    A safety checkpoint of your active project will be saved first. Type the exact project title{' '}
                    <strong>{project.name}</strong> to enable replacement.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={replaceConfirmName}
                      onChange={(e) => setReplaceConfirmName(e.target.value)}
                      placeholder={project.name}
                      aria-label="Type active project name to confirm replacement"
                      className="min-h-9 flex-1 rounded border border-red-300 bg-white px-2.5 text-xs text-gray-900 dark:border-red-800 dark:bg-gray-950 dark:text-gray-100"
                    />
                    <button
                      type="button"
                      disabled={!replacementCheck.ok || restoring}
                      onClick={() => void handleConfirmedReplace()}
                      className="min-h-9 rounded bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Confirm Replace Active Project
                    </button>
                  </div>
                  {!replacementCheck.ok && replacementCheck.error && (
                    <p className="text-[11px] text-red-800 dark:text-red-300">{replacementCheck.error}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
