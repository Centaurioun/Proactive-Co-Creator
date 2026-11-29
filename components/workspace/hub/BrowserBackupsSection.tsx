/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../../shared/types';
import {
  deleteBackup,
  saveBackup,
  setBackupPinLocked,
  verifyBackup,
  type ProjectBackup,
} from '../../../lib/narrative/recovery';
import { planBackupRetention, type RetentionRecord } from '../../../lib/narrative/retentionPlanner';
import {
  detectExternalFolderBackupSupport,
  writeVerifiedExternalFolderBackup,
} from '../../../lib/narrative/recovery/externalFolderBackup';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
} from '../../ui/AtelierPrimitives';

interface RetentionPlannerBoxProps {
  backups: ProjectBackup[];
  busy: boolean;
  retentionEnabled: boolean;
  setRetentionEnabled: (enabled: boolean) => void;
  maxBackups: number;
  setMaxBackups: (count: number) => void;
  perform: (operation: () => Promise<string>) => Promise<void>;
}

const RetentionPlannerBox: React.FC<RetentionPlannerBoxProps> = ({
  backups,
  busy,
  retentionEnabled,
  setRetentionEnabled,
  maxBackups,
  setMaxBackups,
  perform,
}) => {
  const retentionPlan = useMemo(() => {
    if (!retentionEnabled) return null;
    const records: RetentionRecord[] = backups.map((b) => ({
      id: b.id,
      projectId: b.projectId,
      destinationId: 'internal-vault',
      format: 'pcc-project-backup',
      formatVersion: 1,
      schemaVersion: b.schemaVersion,
      completeness: 'project',
      payloadBytes: b.bytes,
      payloadSha256: b.sha256,
      createdAt: b.createdAt,
      pinned: b.pinned,
      verification: 'verified',
    }));
    try {
      return planBackupRetention(records, {
        enabled: true,
        maxBackups: Math.max(1, Math.trunc(maxBackups || 1)),
      });
    } catch {
      return { candidates: [], warnings: ['Enter a positive integer for max backups.'] };
    }
  }, [backups, retentionEnabled, maxBackups]);

  return (
    <div className="pcc-reference-surface space-y-2 rounded-lg p-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          <input type="checkbox" checked={retentionEnabled} onChange={(e) => setRetentionEnabled(e.target.checked)} />
          Plan backup retention cleanup (opt-in, never auto-deletes)
        </label>
        {retentionEnabled && (
          <label className="flex items-center gap-1.5 text-pcc-secondary dark:text-pcc-dark-secondary">
            <span>Keep at most</span>
            <input
              type="number"
              min={1}
              max={50}
              value={maxBackups}
              onChange={(e) => setMaxBackups(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              className={`${ATELIER_INPUT} w-16 py-0.5 text-xs`}
            />
            <span>backups (pinned &amp; newest verified always protected)</span>
          </label>
        )}
      </div>
      {retentionPlan && (
        <div className="space-y-1.5">
          {retentionPlan.warnings.map((w, idx) => (
            <p key={idx} className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">{w}</p>
          ))}
          {retentionPlan.candidates.length === 0 ? (
            <p className="text-pcc-secondary dark:text-pcc-dark-secondary">No backups proposed for cleanup under the current policy.</p>
          ) : (
            <div className="space-y-1.5">
              <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Proposed for deletion ({retentionPlan.candidates.length}):</p>
              <ul className="list-disc pl-5 text-pcc-secondary dark:text-pcc-dark-secondary">
                {retentionPlan.candidates.map((cand) => {
                  const match = backups.find((b) => b.id === cand.id);
                  return (
                    <li key={cand.id}>
                      {match?.label ?? cand.id} (Rev {match?.revision ?? '?'}) — {cand.reasons.join(', ')}
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(`Delete ${retentionPlan.candidates.length} proposed backup(s)? Pinned and newest verified backups remain protected.`)) return;
                  void perform(async () => {
                    let removed = 0;
                    for (const cand of retentionPlan.candidates) {
                      const match = backups.find((b) => b.id === cand.id);
                      if (match && !match.pinned) {
                        await deleteBackup(match);
                        removed += 1;
                      }
                    }
                    return `Deleted ${removed} planned backup(s).`;
                  });
                }}
                className={ATELIER_BTN_DANGER}
              >
                Confirm Retention Cleanup ({retentionPlan.candidates.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface BackupPreviewCardProps {
  project: CreativeProject;
  preview: { backup: ProjectBackup; project: CreativeProject };
  busy: boolean;
  isCurrentTarget: (id: string) => boolean;
  perform: (operation: () => Promise<string>) => Promise<void>;
  restore: (payload: string, replace?: boolean) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

const BackupPreviewCard: React.FC<BackupPreviewCardProps> = ({
  project,
  preview,
  busy,
  isCurrentTarget,
  perform,
  restore,
  onClose,
}) => (
  <div className="pcc-draft-surface space-y-3 rounded-xl p-4 text-sm">
    <div>
      <h3 className="font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">Verified backup preview</h3>
      <p className="mt-1 text-pcc-secondary dark:text-pcc-dark-secondary">Choose whether to restore a separate copy or replace the active project. A replacement saves a verified safety checkpoint first.</p>
    </div>
    <dl className="pcc-tabular grid gap-3 sm:grid-cols-2">
      <div className="pcc-canon-surface rounded-lg p-3">
        <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Active project · Revision {project.revision}</dt>
        <dd className="mt-1 text-pcc-ink dark:text-pcc-dark-ink">{project.name}</dd>
        <dd className="mt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{project.snapshot.entities.length} elements · {project.snapshot.relationships.length} relationships</dd>
      </div>
      <div className="pcc-canon-surface rounded-lg p-3">
        <dt className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Backup · Revision {preview.backup.revision}</dt>
        <dd className="mt-1 text-pcc-ink dark:text-pcc-dark-ink">{preview.project.name}</dd>
        <dd className="mt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{preview.project.snapshot.entities.length} elements · {preview.project.snapshot.relationships.length} relationships · Verified {new Date(preview.backup.createdAt).toLocaleString()}</dd>
      </div>
    </dl>
    <p className="text-xs text-pcc-stale-ink dark:text-pcc-dark-stale-ink">This project backup contains restorable project data. Content exports are separate files and cannot restore a project.</p>
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={ATELIER_BTN_PRIMARY}
        disabled={busy}
        onClick={() =>
          void perform(async () => {
            const result = await restore(JSON.stringify(preview.backup));
            if (!result.ok) throw new Error(result.error);
            return 'Restored project copy saved.';
          })
        }
      >
        Restore as a separate project
      </button>
      <button
        type="button"
        className={ATELIER_BTN_DANGER}
        disabled={busy || preview.backup.schemaVersion < project.schemaVersion}
        onClick={() => {
          if (!window.confirm('Replace the current project with this backup? A verified safety checkpoint will be saved first.')) return;
          void perform(async () => {
            const result = await restore(JSON.stringify(preview.backup), true);
            if (!result.ok) throw new Error(result.error);
            if (isCurrentTarget(project.id)) onClose();
            return 'Project replaced after saving a verified safety checkpoint.';
          });
        }}
      >
        Review replacement confirmation
      </button>
      <button type="button" className={ATELIER_BTN_SECONDARY} disabled={busy} onClick={onClose}>Cancel</button>
    </div>
  </div>
);

interface BrowserBackupsSectionProps {
  project: CreativeProject;
  savedProjects: CreativeProject[];
  backups: ProjectBackup[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  message: string;
  retentionEnabled: boolean;
  setRetentionEnabled: (enabled: boolean) => void;
  maxBackups: number;
  setMaxBackups: (count: number) => void;
  autoBackupEnabled: boolean;
  onToggleAutoBackup?: (enabled: boolean) => void;
  isCurrentTarget: (id: string) => boolean;
  perform: (operation: () => Promise<string>) => Promise<void>;
  restore: (payload: string, replace?: boolean) => Promise<{ ok: boolean; error?: string }>;
  downloadBackup: (backup: ProjectBackup) => void;
}

export const BrowserBackupsSection: React.FC<BrowserBackupsSectionProps> = ({
  project,
  savedProjects,
  backups,
  busy,
  setBusy,
  message,
  retentionEnabled,
  setRetentionEnabled,
  maxBackups,
  setMaxBackups,
  autoBackupEnabled,
  onToggleAutoBackup,
  isCurrentTarget,
  perform,
  restore,
  downloadBackup,
}) => {
  const [label, setLabel] = useState('');
  const [preview, setPreview] = useState<{ backup: ProjectBackup; project: CreativeProject } | null>(null);
  const externalFolderSupport = useMemo(() => detectExternalFolderBackupSupport(), []);
  const [externalStatus, setExternalStatus] = useState('');

  const handleExternalFolderBackup = async () => {
    setBusy(true);
    setExternalStatus('');
    try {
      const { buildAllProjectsArchiveZip } = await import('../../../lib/narrative/recovery/allProjectsArchive');
      const archive = await buildAllProjectsArchiveZip(savedProjects, {
        retentionEnabled,
        retentionMaxBackups: maxBackups,
        autoBackupEnabled,
      });
      const result = await writeVerifiedExternalFolderBackup(archive.filename, archive.bytes);
      if (!isCurrentTarget(project.id)) return;
      setExternalStatus(
        result.ok
          ? `Verified external folder backup saved to "${result.folderName}/${result.filename}" (readback SHA-256: ${result.sha256?.slice(0, 12)}…).`
          : (result.error ?? 'External folder backup failed.')
      );
    } catch (cause) {
      if (isCurrentTarget(project.id)) {
        setExternalStatus(cause instanceof Error ? cause.message : 'External folder backup failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="backup-destinations-heading" className="pcc-canon-surface space-y-3 rounded-xl p-4">
      <h2 id="backup-destinations-heading" className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Backup &amp; Restore Destinations</h2>
      <div className="grid gap-2 text-xs sm:grid-cols-3">
        <div className="pcc-reference-surface rounded-lg p-2.5">
          <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">1. Internal Browser Backup</div>
          <p className="pcc-tabular mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">{backups.length} verified backup(s) in this browser. Clearing site data removes them.</p>
        </div>
        <div className="pcc-reference-surface rounded-lg p-2.5">
          <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">2. Portable Download</div>
          <p className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">Available in all browsers via JSON or All-Projects ZIP above.</p>
        </div>
        <div className="pcc-reference-surface rounded-lg p-2.5">
          <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">3. External Folder Backup</div>
          <p className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">{externalFolderSupport.reason}</p>
          <button
            type="button"
            disabled={busy || !externalFolderSupport.supported}
            onClick={() => void handleExternalFolderBackup()}
            className={`${ATELIER_BTN_SECONDARY} mt-2 text-xs`}
          >
            Save Verified Backup to Folder
          </button>
        </div>
      </div>
      {externalStatus && <p role="status" className="text-xs font-medium text-pcc-ink dark:text-pcc-dark-ink">{externalStatus}</p>}

      {onToggleAutoBackup && (
        <label className="flex items-center gap-2 pt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
          <input type="checkbox" checked={autoBackupEnabled} onChange={(e) => onToggleAutoBackup(e.target.checked)} />
          <span>Opt-in: create a verified browser backup automatically while the app is open after major revisions (never deletes existing backups).</span>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-pcc-line pt-2 dark:border-pcc-dark-line">
        <label className="text-sm text-pcc-ink dark:text-pcc-dark-ink">
          Backup label{' '}
          <input className={`${ATELIER_INPUT} ml-1 inline-block w-auto py-1`} value={label} onChange={(event) => setLabel(event.target.value)} />
        </label>
        <button
          type="button"
          className={ATELIER_BTN_PRIMARY}
          disabled={busy || project.persistedRevision !== project.revision}
          onClick={() =>
            void perform(async () => {
              await saveBackup(project, label.trim() || 'Manual backup');
              if (isCurrentTarget(project.id)) setLabel('');
              return 'Verified project backup created.';
            })
          }
        >
          Create Backup
        </button>
      </div>
      {project.persistedRevision !== project.revision && <p className="text-sm text-pcc-stale-ink dark:text-pcc-dark-stale-ink">Save the current project revision to enable a browser backup.</p>}
      {message && <p role="status" className="break-words text-sm text-pcc-canon-ink dark:text-pcc-dark-canon-ink">{message}</p>}

      <RetentionPlannerBox
        backups={backups}
        busy={busy}
        retentionEnabled={retentionEnabled}
        setRetentionEnabled={setRetentionEnabled}
        maxBackups={maxBackups}
        setMaxBackups={setMaxBackups}
        perform={perform}
      />

      {backups.length === 0 && <p className="text-sm text-pcc-secondary dark:text-pcc-dark-secondary">No verified browser backups for this project.</p>}
      <ul className="space-y-3">
        {backups.map((backup) => (
          <li key={backup.id} className="space-y-2 border-t border-pcc-line pt-3 dark:border-pcc-dark-line">
            <p className="break-words font-medium text-pcc-ink dark:text-pcc-dark-ink">{backup.label}{backup.pinned ? ' · Pinned' : ''}</p>
            <p className="pcc-tabular text-sm text-pcc-secondary dark:text-pcc-dark-secondary">{new Date(backup.createdAt).toLocaleString()} · Revision {backup.revision} · Schema {backup.schemaVersion} · {backup.bytes} bytes · Complete project</p>
            <details className="break-all text-xs text-pcc-muted dark:text-pcc-dark-muted"><summary>SHA-256</summary>{backup.sha256}</details>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={ATELIER_BTN_SECONDARY}
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    const verified = await verifyBackup(backup);
                    if (isCurrentTarget(project.id)) setPreview({ backup, project: verified });
                    return 'Backup verified. Review its contents before restoring.';
                  })
                }
              >
                Preview restore
              </button>
              <button
                type="button"
                className={ATELIER_BTN_SECONDARY}
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await verifyBackup(backup);
                    downloadBackup(backup);
                    return 'Backup download requested.';
                  })
                }
              >
                Export backup
              </button>
              <button
                type="button"
                className={ATELIER_BTN_SECONDARY}
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await setBackupPinLocked(backup, !backup.pinned);
                    return backup.pinned ? 'Backup unpinned.' : 'Backup pinned.';
                  })
                }
              >
                {backup.pinned ? 'Unpin' : 'Pin'}
              </button>
              <button
                type="button"
                className={ATELIER_BTN_DANGER}
                disabled={busy || backup.pinned || backups.length <= 1}
                onClick={() => {
                  if (window.confirm(`Delete browser backup “${backup.label}”?`)) {
                    void perform(async () => {
                      await deleteBackup(backup);
                      return 'Browser backup deleted.';
                    });
                  }
                }}
              >
                Delete backup
              </button>
            </div>
          </li>
        ))}
      </ul>

      {preview && (
        <BackupPreviewCard
          project={project}
          preview={preview}
          busy={busy}
          isCurrentTarget={isCurrentTarget}
          perform={perform}
          restore={restore}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  );
};
