/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CreativeProject } from '../../../shared/types';
import type {
  KeyRecoveryDrillRecord,
  R2Jurisdiction,
  R2NonSecretConfig,
  R2RemoteObjectSummary,
  R2RuntimeStatus,
  R2SnapshotReceipt,
} from '../../../shared/recoveryAndR2Types';
import {
  createFullFidelityBackup,
  compareProjectWithBackup,
} from '../../../lib/narrative/recovery/fullFidelityRecovery';
import {
  createKeyRecoveryDrillChallenge,
  decryptAndVerifyProjectBackup,
  encryptVerifiedProjectBackup,
  generatePortableRecoveryKey,
  MIN_PASSPHRASE_LENGTH,
  parseRecoveryKeyFile,
  verifyKeyRecoveryDrillChallenge,
  type EncryptionSecret,
} from '../../../lib/narrative/recovery/encryptedSnapshot';
import {
  clearR2Session,
  configureR2Session,
  deleteRemoteR2Snapshot,
  downloadAndVerifyRemoteR2Snapshot,
  fetchR2RuntimeStatus,
  listRemoteR2Snapshots,
  planR2ManualRetention,
  pushVersionedEncryptedR2Snapshot,
  readStoredKeyRecoveryDrill,
  readStoredR2NonSecretConfig,
  readStoredR2Receipts,
  reconcileUncertainR2Receipt,
  testR2Connection,
  upsertStoredR2Receipt,
  writeStoredKeyRecoveryDrill,
  writeStoredR2NonSecretConfig,
  type R2ManualRetentionPlan,
} from '../../../lib/narrative/recovery/r2SnapshotClient';
import { safeFilename } from '../../../lib/narrative/recovery';
import { downloadTextFile } from '../../../lib/workspace/projectExports';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  guardActionUnderReaderScope,
  type ReaderPerspectiveState,
} from '../../../lib/narrative/readerScope';
import type {
  OperationActivityCategory,
  OperationActivityPhase,
} from '../../../lib/controller/useOperationActivity';

export interface OperationReportPayload {
  id: string;
  label: string;
  category: OperationActivityCategory;
  phase: OperationActivityPhase;
  detail?: string;
  durableSaved?: boolean;
  recoveryHint?: string;
}

interface EncryptedAndR2BackupSectionProps {
  project: CreativeProject;
  readerPerspectiveState?: ReaderPerspectiveState;
  onExitReaderMode?: () => void;
  onRestoreVerifiedProjectCopy?: (restoredProject: CreativeProject, label: string) => Promise<{ ok: boolean; error?: string }>;
  onReportOperation?: (op: OperationReportPayload) => void;
  onRecordActivity?: (summary: string) => void;
}

export const EncryptedAndR2BackupSection: React.FC<EncryptedAndR2BackupSectionProps> = ({
  project,
  readerPerspectiveState = DEFAULT_READER_PERSPECTIVE_STATE,
  onExitReaderMode,
  onRestoreVerifiedProjectCopy,
  onReportOperation,
  onRecordActivity,
}) => {
  const readerGuard = useMemo(
    () => guardActionUnderReaderScope('recovery-assistant', readerPerspectiveState),
    [readerPerspectiveState]
  );

  // Client-side encryption state
  const [secretMode, setSecretMode] = useState<'passphrase' | 'recovery-key'>('passphrase');
  const [passphrase, setPassphrase] = useState('');
  const [recoveryKeyText, setRecoveryKeyText] = useState('');
  const [recoveryKeyFingerprint, setRecoveryKeyFingerprint] = useState('');
  const [drillRecord, setDrillRecord] = useState<KeyRecoveryDrillRecord | null>(() =>
    readStoredKeyRecoveryDrill()
  );
  const [drillRunning, setDrillRunning] = useState(false);
  const [cryptoBusy, setCryptoBusy] = useState(false);
  const [cryptoMessage, setCryptoMessage] = useState('');
  const [cryptoError, setCryptoError] = useState('');

  // Decrypted preview (shared by local .pccenc.json & R2 remote download)
  const [decryptedPreview, setDecryptedPreview] = useState<{
    sourceLabel: string;
    restoredProject: CreativeProject;
    sha256Verified: boolean;
    sourceCompleteness: string;
  } | null>(null);
  const [restoringCopy, setRestoringCopy] = useState(false);

  // Optional Cloudflare R2 state (STRICTLY OFF BY DEFAULT)
  const [r2Config, setR2Config] = useState<R2NonSecretConfig>(() => readStoredR2NonSecretConfig());
  const [r2ConsentChecked, setR2ConsentChecked] = useState<boolean>(() => readStoredR2NonSecretConfig().enabled);
  const [accessKeyIdInput, setAccessKeyIdInput] = useState('');
  const [secretAccessKeyInput, setSecretAccessKeyInput] = useState('');
  const [r2Status, setR2Status] = useState<R2RuntimeStatus | null>(null);
  const [r2Receipts, setR2Receipts] = useState<R2SnapshotReceipt[]>(() => readStoredR2Receipts());
  const [remoteObjects, setRemoteObjects] = useState<R2RemoteObjectSummary[]>([]);
  const [r2Busy, setR2Busy] = useState(false);
  const [r2PhaseDetail, setR2PhaseDetail] = useState('');
  const [r2Message, setR2Message] = useState('');
  const [r2Error, setR2Error] = useState('');
  const [retentionKeepCount, setRetentionKeepCount] = useState(5);
  const [retentionPlan, setRetentionPlan] = useState<R2ManualRetentionPlan | null>(null);

  const [r2Abortable, setR2Abortable] = useState(false);

  const activeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchR2RuntimeStatus()
      .then((status) => {
        if (!cancelled) setR2Status(status);
      })
      .catch(() => {
        if (!cancelled) {
          setR2Status({
            localBoundaryAvailable: false,
            enabled: false,
            configured: false,
            hasSessionCredentials: false,
            explicitConsentAcknowledged: false,
            scopedUsageCounters: {
              classAOps: 0,
              classBOps: 0,
              uploadedBytes: 0,
              downloadedBytes: 0,
              caveat: 'R2 runtime status endpoint unavailable in this environment.',
            },
          });
        }
      });
    return () => {
      cancelled = true;
      activeAbortRef.current?.abort();
    };
  }, []);

  const buildActiveSecret = async (): Promise<EncryptionSecret> => {
    if (secretMode === 'passphrase') {
      if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
        throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
      }
      return { kind: 'passphrase', passphrase };
    }
    if (!recoveryKeyText.trim()) {
      throw new Error('Generate or load a portable 256-bit Recovery Key file first.');
    }
    const keyFile = await parseRecoveryKeyFile(recoveryKeyText);
    return { kind: 'recovery-key', keyFile };
  };

  const handleGenerateRecoveryKey = async () => {
    setCryptoError('');
    setCryptoMessage('');
    try {
      const keyFile = await generatePortableRecoveryKey();
      const serialized = JSON.stringify(keyFile, null, 2);
      setRecoveryKeyText(serialized);
      setRecoveryKeyFingerprint(keyFile.keyFingerprint);
      setSecretMode('recovery-key');
      downloadTextFile(
        `pcc-recovery-key-${keyFile.keyFingerprint.slice(0, 8)}.json`,
        serialized,
        'application/json;charset=utf-8'
      );
      setCryptoMessage(
        `Generated 256-bit portable Recovery Key (${keyFile.keyFingerprint.slice(0, 12)}…) and downloaded locally. Store it offline — NEVER upload this key file to R2.`
      );
    } catch (cause) {
      setCryptoError(cause instanceof Error ? cause.message : 'Could not generate recovery key.');
    }
  };

  const handleLoadRecoveryKeyFile = async (file: File | null) => {
    if (!file) return;
    setCryptoError('');
    setCryptoMessage('');
    try {
      const text = await file.text();
      const parsed = await parseRecoveryKeyFile(text);
      setRecoveryKeyText(text);
      setRecoveryKeyFingerprint(parsed.keyFingerprint);
      setSecretMode('recovery-key');
      setCryptoMessage(`Loaded portable Recovery Key (${parsed.keyFingerprint.slice(0, 12)}…).`);
    } catch (cause) {
      setCryptoError(cause instanceof Error ? cause.message : 'Invalid recovery key file.');
    }
  };

  // UIC-04: Explicit 2-step Key Recovery Drill on fixed synthetic fixture
  const handleRunKeyRecoveryDrill = async () => {
    setDrillRunning(true);
    setCryptoError('');
    setCryptoMessage('');
    const opId = `uic04-drill-${Date.now()}`;
    try {
      const secret = await buildActiveSecret();
      const challenge = await createKeyRecoveryDrillChallenge(secret);
      const record = await verifyKeyRecoveryDrillChallenge(challenge, secret);
      setDrillRecord(record);
      writeStoredKeyRecoveryDrill(record);
      setCryptoMessage(
        `Recovery Key Drill passed locally (${record.kdf}, fingerprint ${record.keyFingerprint.slice(0, 12)}…). Note: this local drill verifies your key/passphrase roundtrip only; it does not confirm any remote R2 upload.`
      );
      onReportOperation?.({
        id: opId,
        label: 'UIC-04 Local Recovery Key Drill',
        category: 'backup',
        phase: 'completed',
        detail: `${record.kdf} verified locally (fingerprint ${record.keyFingerprint.slice(0, 12)}…)`,
        durableSaved: true,
      });
      onRecordActivity?.('Passed local UIC-04 Recovery Key Drill');
    } catch (cause) {
      const errMsg = cause instanceof Error ? cause.message : 'Recovery Key Drill failed.';
      setCryptoError(errMsg);
      onReportOperation?.({
        id: opId,
        label: 'UIC-04 Local Recovery Key Drill',
        category: 'backup',
        phase: 'failed',
        detail: errMsg,
      });
    } finally {
      setDrillRunning(false);
    }
  };

  // Offline encrypted snapshot download (.pccenc.json)
  const handleDownloadEncryptedBackup = async () => {
    setCryptoBusy(true);
    setCryptoError('');
    setCryptoMessage('');
    const opId = `enc-export-${Date.now()}`;
    try {
      const secret = await buildActiveSecret();
      onReportOperation?.({
        id: opId,
        label: 'Encrypt local backup (AES-256-GCM)',
        category: 'backup',
        phase: 'running',
        detail: `Preparing r${project.revision}…`,
      });
      const backupV2 = await createFullFidelityBackup(
        project,
        `Encrypted local backup (r${project.revision})`
      );
      const envelope = await encryptVerifiedProjectBackup(backupV2, secret);
      downloadTextFile(
        safeFilename(project.name, `r${project.revision}-encrypted`, 'pccenc.json'),
        JSON.stringify(envelope, null, 2),
        'application/json;charset=utf-8'
      );
      const msg = `Encrypted and downloaded offline .pccenc.json backup (${envelope.ciphertextBytes.toLocaleString()} ciphertext bytes, key ${envelope.header.keyFingerprint.slice(0, 12)}…).`;
      setCryptoMessage(msg);
      onReportOperation?.({
        id: opId,
        label: 'Encrypt local backup (AES-256-GCM)',
        category: 'backup',
        phase: 'completed',
        detail: `${envelope.ciphertextBytes.toLocaleString()} bytes downloaded`,
        durableSaved: true,
      });
      onRecordActivity?.(`Downloaded encrypted .pccenc.json backup (r${project.revision})`);
    } catch (cause) {
      const errMsg = cause instanceof Error ? cause.message : 'Encrypted backup failed.';
      setCryptoError(errMsg);
      onReportOperation?.({
        id: opId,
        label: 'Encrypt local backup (AES-256-GCM)',
        category: 'backup',
        phase: 'failed',
        detail: errMsg,
      });
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleDecryptLocalEncryptedFile = async (file: File | null) => {
    if (!file) return;
    setCryptoBusy(true);
    setCryptoError('');
    setCryptoMessage('');
    setDecryptedPreview(null);
    try {
      const secret = await buildActiveSecret();
      const raw = await file.text();
      const { inspection } = await decryptAndVerifyProjectBackup(raw, secret);
      setDecryptedPreview({
        sourceLabel: `Local encrypted file: ${file.name}`,
        restoredProject: inspection.project,
        sha256Verified: Boolean(inspection.sha256),
        sourceCompleteness: inspection.sourceCompleteness,
      });
      setCryptoMessage('Decrypted and verified local .pccenc.json backup. Inspect the summary below before restoring as a copy.');
    } catch (cause) {
      setCryptoError(
        cause instanceof Error ? cause.message : 'Could not decrypt or verify the encrypted backup.'
      );
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleCommitDecryptedCopy = async () => {
    if (!decryptedPreview || !onRestoreVerifiedProjectCopy || restoringCopy) return;
    setRestoringCopy(true);
    try {
      const res = await onRestoreVerifiedProjectCopy(
        decryptedPreview.restoredProject,
        decryptedPreview.sourceLabel
      );
      if (!res.ok) {
        setCryptoError(res.error ?? 'Could not restore decrypted copy.');
      } else {
        setCryptoMessage('Restored decrypted backup as an independent new project copy.');
        setDecryptedPreview(null);
      }
    } finally {
      setRestoringCopy(false);
    }
  };

  // --- Optional Cloudflare R2 Handlers ---
  const updateNonSecretConfig = (patch: Partial<R2NonSecretConfig>) => {
    setR2Config((prev) => {
      const next = { ...prev, ...patch };
      writeStoredR2NonSecretConfig(next);
      return next;
    });
  };

  const handleSaveR2SessionConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    setR2Busy(true);
    setR2Error('');
    setR2Message('');
    try {
      if (!r2Config.enabled || !r2ConsentChecked) {
        throw new Error('Explicitly enable Cloudflare R2 backups and acknowledge the consent checkbox first.');
      }
      const nextStatus = await configureR2Session({
        enabled: true,
        accountId: r2Config.accountId.trim(),
        jurisdiction: r2Config.jurisdiction,
        bucket: r2Config.bucket.trim(),
        prefix: r2Config.prefix.trim() || 'pcc-backups/',
        accessKeyId: accessKeyIdInput.trim(),
        secretAccessKey: secretAccessKeyInput.trim(),
        explicitConsentAcknowledged: true,
      });
      setR2Status(nextStatus);
      // Clear secret inputs immediately after sending to memory-only server session
      setAccessKeyIdInput('');
      setSecretAccessKeyInput('');
      writeStoredR2NonSecretConfig(r2Config);
      setR2Message('Cloudflare R2 session credentials configured in local server memory (cleared from form inputs and never saved to browser storage).');
    } catch (cause) {
      setR2Error(cause instanceof Error ? cause.message : 'Could not configure R2 session.');
    } finally {
      setR2Busy(false);
    }
  };

  const handleClearR2Session = async () => {
    setR2Busy(true);
    setR2Error('');
    setR2Message('');
    try {
      const nextStatus = await clearR2Session();
      setR2Status(nextStatus);
      setRemoteObjects([]);
      setRetentionPlan(null);
      updateNonSecretConfig({ enabled: false });
      setR2ConsentChecked(false);
      setR2Message('Cleared Cloudflare R2 session credentials from server memory and disabled R2 backups.');
    } catch (cause) {
      setR2Error(cause instanceof Error ? cause.message : 'Could not clear R2 session.');
    } finally {
      setR2Busy(false);
    }
  };

  const handleTestR2Connection = async () => {
    setR2Busy(true);
    setR2Error('');
    setR2Message('');
    try {
      const res = await testR2Connection();
      setR2Message(res.detail);
      setR2Status(await fetchR2RuntimeStatus());
    } catch (cause) {
      setR2Error(cause instanceof Error ? cause.message : 'R2 connection test failed.');
    } finally {
      setR2Busy(false);
    }
  };

  const handleRefreshRemoteR2List = async () => {
    setR2Busy(true);
    setR2Error('');
    setR2Message('');
    try {
      const res = await listRemoteR2Snapshots();
      setRemoteObjects(res.objects);
      setR2Status(await fetchR2RuntimeStatus());
      setR2Message(`Listed ${res.objects.length} scoped encrypted object(s) in R2.`);
    } catch (cause) {
      setR2Error(cause instanceof Error ? cause.message : 'Could not list R2 snapshots.');
    } finally {
      setR2Busy(false);
    }
  };

  const handlePushR2Snapshot = async () => {
    if (!r2Status?.configured || r2Busy) return;
    setR2Busy(true);
    setR2Error('');
    setR2Message('');
    setR2PhaseDetail('Preparing…');
    const opId = `r2-push-${Date.now()}`;
    const controller = new AbortController();
    activeAbortRef.current = controller;
    setR2Abortable(true);
    try {
      const secret = await buildActiveSecret();
      const result = await pushVersionedEncryptedR2Snapshot({
        project,
        secret,
        r2Status,
        signal: controller.signal,
        onPhase: (phase, detail) => {
          setR2PhaseDetail(`${phase.toUpperCase()}: ${detail}`);
          onReportOperation?.({
            id: opId,
            label: `R2 Push (${project.name} r${project.revision})`,
            category: 'r2',
            phase: 'running',
            detail,
          });
        },
      });
      setR2Receipts(readStoredR2Receipts());
      setR2Status(await fetchR2RuntimeStatus());
      setR2Message(
        `Uploaded versioned encrypted snapshot ${result.receipt.objectKey} (${result.receipt.ciphertextBytes.toLocaleString()} bytes). Download & decrypt to verify full recoverability.`
      );
      onReportOperation?.({
        id: opId,
        label: `R2 Push (${project.name} r${project.revision})`,
        category: 'r2',
        phase: 'completed',
        detail: result.receipt.objectKey,
        durableSaved: true,
      });
      onRecordActivity?.(`Pushed encrypted R2 snapshot (r${project.revision})`);
    } catch (cause) {
      setR2Receipts(readStoredR2Receipts());
      const aborted = controller.signal.aborted;
      const errMsg = cause instanceof Error ? cause.message : 'R2 upload failed.';
      setR2Error(errMsg);
      onReportOperation?.({
        id: opId,
        label: `R2 Push (${project.name} r${project.revision})`,
        category: 'r2',
        phase: aborted ? 'uncertain' : 'failed',
        detail: errMsg,
        recoveryHint: aborted
          ? 'Upload was cancelled or interrupted — use Reconcile (HEAD) on the receipt before pushing again.'
          : undefined,
      });
    } finally {
      activeAbortRef.current = null;
      setR2Abortable(false);
      setR2PhaseDetail('');
      setR2Busy(false);
    }
  };

  const handleReconcileReceipt = async (receipt: R2SnapshotReceipt) => {
    setR2Busy(true);
    setR2Error('');
    try {
      const updated = await reconcileUncertainR2Receipt(receipt);
      setR2Receipts(readStoredR2Receipts());
      setR2Message(updated.note ?? `Reconciled ${receipt.objectKey}.`);
    } catch (cause) {
      setR2Error(cause instanceof Error ? cause.message : 'HEAD reconciliation failed.');
    } finally {
      setR2Busy(false);
    }
  };

  const handleDownloadVerifyR2 = async (objectKey: string) => {
    setR2Busy(true);
    setR2Error('');
    setR2Message('');
    setDecryptedPreview(null);
    const opId = `r2-dl-${Date.now()}`;
    try {
      const secret = await buildActiveSecret();
      onReportOperation?.({
        id: opId,
        label: 'R2 Download & Decrypt',
        category: 'r2',
        phase: 'running',
        detail: objectKey,
      });
      const res = await downloadAndVerifyRemoteR2Snapshot({ objectKey, secret });
      setR2Receipts(readStoredR2Receipts());
      setR2Status(await fetchR2RuntimeStatus());
      setDecryptedPreview({
        sourceLabel: `Cloudflare R2: ${objectKey}`,
        restoredProject: res.inspection.project,
        sha256Verified: Boolean(res.inspection.sha256),
        sourceCompleteness: res.inspection.sourceCompleteness,
      });
      setR2Message(`Downloaded, decrypted, and verified ${objectKey}. Preview ready below to Restore as New Copy.`);
      onReportOperation?.({
        id: opId,
        label: 'R2 Download & Decrypt',
        category: 'r2',
        phase: 'completed',
        detail: `${res.downloadedBytes.toLocaleString()} bytes verified`,
      });
    } catch (cause) {
      const errMsg = cause instanceof Error ? cause.message : 'R2 download/decrypt failed.';
      setR2Error(errMsg);
      onReportOperation?.({
        id: opId,
        label: 'R2 Download & Decrypt',
        category: 'r2',
        phase: 'failed',
        detail: errMsg,
      });
    } finally {
      setR2Busy(false);
    }
  };

  const handlePreviewRetention = () => {
    const plan = planR2ManualRetention({
      remoteObjects,
      receipts: r2Receipts,
      keepCount: retentionKeepCount,
      configuredPrefix: r2Config.prefix,
    });
    setRetentionPlan(plan);
  };

  const handleExecuteRetentionDeletes = async () => {
    if (!retentionPlan || retentionPlan.candidates.length === 0 || r2Busy) return;
    setR2Busy(true);
    setR2Error('');
    let deleted = 0;
    try {
      for (const candidate of retentionPlan.candidates) {
        await deleteRemoteR2Snapshot(candidate.objectKey);
        deleted += 1;
      }
      setRetentionPlan(null);
      await handleRefreshRemoteR2List();
      setR2Message(`Manually deleted ${deleted} old R2 snapshot(s) outside the protected retention window.`);
      onRecordActivity?.(`Pruned ${deleted} old Cloudflare R2 snapshot(s) manually`);
    } catch (cause) {
      setR2Error(
        `Deleted ${deleted} snapshot(s) before error: ${cause instanceof Error ? cause.message : 'Unknown error'}`
      );
    } finally {
      setR2Busy(false);
    }
  };

  const decryptedComparison = useMemo(
    () => (decryptedPreview ? compareProjectWithBackup(project, decryptedPreview.restoredProject) : null),
    [project, decryptedPreview]
  );

  const projectReceipts = useMemo(
    () => r2Receipts.filter((r) => r.projectId === project.id),
    [r2Receipts, project.id]
  );

  return (
    <div className="space-y-6">
      {/* SECTION A: Client-Side Encryption & UIC-04 Key Recovery Drill */}
      <section
        aria-label="Client-side encrypted backups"
        data-testid="encrypted-backup-section"
        className="space-y-4 rounded-xl border border-[#dad8d2] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-base font-semibold text-[#25262a] dark:text-gray-100">
              Client-Side Encrypted Snapshots (AES-256-GCM) &amp; Key Recovery Drill
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
              Encrypt full-fidelity project backups locally in your browser using Web Crypto AES-256-GCM before saving offline (<code>.pccenc.json</code>) or uploading to optional Cloudflare R2. Works 100% offline with zero server secrets.
            </p>
          </div>
          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
            Zero-Knowledge Client Encryption
          </span>
        </div>

        {!readerGuard.allowed ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            <span>{readerGuard.reason}</span>
            {onExitReaderMode && (
              <button
                type="button"
                onClick={onExitReaderMode}
                className="rounded bg-amber-800 px-2.5 py-1 text-xs font-semibold text-white"
              >
                Exit Reader Mode
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSecretMode('passphrase')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  secretMode === 'passphrase'
                    ? 'bg-[#62445e] text-white'
                    : 'border border-[#dad8d2] bg-[#fbfaf7] text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'
                }`}
              >
                Passphrase (PBKDF2-SHA-256)
              </button>
              <button
                type="button"
                onClick={() => setSecretMode('recovery-key')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  secretMode === 'recovery-key'
                    ? 'bg-[#62445e] text-white'
                    : 'border border-[#dad8d2] bg-[#fbfaf7] text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'
                }`}
              >
                Portable 256-bit Recovery Key File
              </button>
            </div>

            {secretMode === 'passphrase' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium" htmlFor="backup-passphrase-input">
                  Encryption Passphrase (minimum {MIN_PASSPHRASE_LENGTH} characters; never saved in browser storage)
                </label>
                <input
                  id="backup-passphrase-input"
                  data-testid="backup-passphrase-input"
                  type="password"
                  autoComplete="new-password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter a strong memorable passphrase…"
                  className="min-h-10 w-full max-w-md rounded-lg border border-[#dad8d2] bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-950"
                />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="generate-recovery-key-btn"
                  onClick={() => void handleGenerateRecoveryKey()}
                  className="min-h-9 rounded-lg border border-[#62445e] bg-[#f3edf2] px-3 py-1.5 text-xs font-semibold text-[#62445e] hover:bg-[#e9dfe8] dark:border-purple-700 dark:bg-purple-950/40 dark:text-purple-100"
                >
                  Generate &amp; Download 256-bit Recovery Key
                </button>
                <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-[#dad8d2] bg-[#fbfaf7] px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100">
                  <span>Load Recovery Key (.json)…</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(e) => void handleLoadRecoveryKeyFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                {recoveryKeyFingerprint && (
                  <span className="text-xs text-emerald-700 dark:text-emerald-300">
                    Active key fingerprint: <code>{recoveryKeyFingerprint.slice(0, 12)}…</code>
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="uic04-key-drill-btn"
                disabled={drillRunning || cryptoBusy}
                onClick={() => void handleRunKeyRecoveryDrill()}
                className="min-h-10 rounded-lg border border-emerald-600 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100"
              >
                {drillRunning ? 'Running Key Drill…' : 'Test Recovery Key (UIC-04 Drill)'}
              </button>
              <button
                type="button"
                data-testid="download-encrypted-backup-btn"
                disabled={cryptoBusy}
                onClick={() => void handleDownloadEncryptedBackup()}
                className="min-h-10 rounded-lg bg-[#62445e] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#52374f] disabled:opacity-50"
              >
                {cryptoBusy ? 'Encrypting…' : 'Download Encrypted Backup (.pccenc.json)'}
              </button>
              <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-[#dad8d2] bg-[#fbfaf7] px-3.5 py-2 text-xs font-semibold text-[#25262a] hover:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100">
                <span>Decrypt &amp; Inspect Local .pccenc.json…</span>
                <input
                  type="file"
                  accept=".json,.pccenc.json,application/json"
                  className="sr-only"
                  onChange={(e) => void handleDecryptLocalEncryptedFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            {drillRecord && (
              <div
                data-testid="uic04-drill-status"
                className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100"
              >
                <strong>Last Local Key Recovery Drill:</strong> Passed on{' '}
                {new Date(drillRecord.verifiedAt).toLocaleString()} ({drillRecord.kdf}, fingerprint{' '}
                <code>{drillRecord.keyFingerprint.slice(0, 12)}…</code>). Scope: local key verification only — does not confirm remote cloud uploads.
              </div>
            )}

            {cryptoMessage && (
              <p role="status" className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
                {cryptoMessage}
              </p>
            )}
            {cryptoError && (
              <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
                {cryptoError}
              </p>
            )}

            {decryptedPreview && decryptedComparison && (
              <div className="space-y-2.5 rounded-lg border border-[#62445e]/40 bg-[#f7f2f6] p-4 text-xs dark:border-purple-800 dark:bg-purple-950/25">
                <p className="font-semibold text-sm">
                  Decrypted &amp; Verified Preview — {decryptedPreview.restoredProject.name}
                </p>
                <p className="text-gray-700 dark:text-gray-300">
                  Source: {decryptedPreview.sourceLabel} · Revision r{decryptedComparison.backupRevision} ·
                  ~{decryptedComparison.backupWords.toLocaleString()} words ·{' '}
                  {decryptedPreview.sourceCompleteness}
                </p>
                {onRestoreVerifiedProjectCopy && (
                  <button
                    type="button"
                    disabled={restoringCopy}
                    onClick={() => void handleCommitDecryptedCopy()}
                    className="rounded-lg bg-[#62445e] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#52374f] disabled:opacity-50"
                  >
                    {restoringCopy ? 'Restoring Copy…' : 'Restore Decrypted Snapshot as New Copy'}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* SECTION B: Optional Cloudflare R2 Private Cloud Backup (OFF BY DEFAULT) */}
      <section
        aria-label="Optional Cloudflare R2 private cloud backup"
        data-testid="r2-backup-section"
        className="space-y-4 rounded-xl border border-[#dad8d2] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-base font-semibold text-[#25262a] dark:text-gray-100">
              Optional Cloudflare R2 Private Cloud Backup
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
              <strong>OFF by default.</strong> Completely separate from Workers AI embeddings. Uses your own Cloudflare R2 bucket via S3-compatible API, uploads only client-side AES-256-GCM ciphertext, and keeps S3 credentials in local server memory for this session only.
            </p>
          </div>
          <span
            data-testid="r2-status-badge"
            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
              r2Status?.configured
                ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
                : 'bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
            }`}
          >
            {r2Status?.configured ? 'Session Configured (Manual Push)' : 'OFF / Local-Only'}
          </span>
        </div>

        {r2Status && !r2Status.localBoundaryAvailable && (
          <div
            role="status"
            data-testid="r2-local-boundary-notice"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
          >
            Direct R2 S3 session proxy is only available in local/loopback server sessions. You can still download and decrypt <code>.pccenc.json</code> snapshots 100% offline above.
          </div>
        )}

        <details className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 text-xs dark:border-gray-800 dark:bg-gray-950">
          <summary className="cursor-pointer font-semibold text-gray-800 dark:text-gray-100">
            Manual Cloudflare R2 Setup &amp; Official Documentation Guide
          </summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-gray-700 dark:text-gray-300">
            <li>Create a private R2 bucket in your own Cloudflare dashboard.</li>
            <li>Create a scoped R2 S3 API token with <strong>Object Read &amp; Write</strong> permission limited to that single bucket.</li>
            <li>Copy your Cloudflare Account ID, Bucket Name, Access Key ID, and Secret Access Key below. PCC pins endpoints strictly to official <code>*.r2.cloudflarestorage.com</code> hosts.</li>
            <li>NEVER upload your passphrase or portable Recovery Key file to R2.</li>
          </ol>
          <p className="mt-2 text-[11px] text-gray-600 dark:text-gray-400">
            Official references:{' '}
            <a
              href="https://developers.cloudflare.com/r2/api/s3/api/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Cloudflare R2 S3 API Docs
            </a>{' '}
            ·{' '}
            <a
              href="https://developers.cloudflare.com/r2/pricing/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Cloudflare R2 Pricing &amp; Class A/B Operations
            </a>
          </p>
        </details>

        {readerGuard.allowed && (
          <>
            <form onSubmit={(e) => void handleSaveR2SessionConfig(e)} className="space-y-3 rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-4 dark:border-gray-800 dark:bg-gray-950">
              <label className="flex cursor-pointer items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  data-testid="r2-enable-checkbox"
                  checked={r2Config.enabled}
                  onChange={(e) => updateNonSecretConfig({ enabled: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  <strong>Enable optional Cloudflare R2 private backups</strong> (manual pushes only; no background uploads).
                </span>
              </label>

              {r2Config.enabled && (
                <>
                  <label className="flex cursor-pointer items-start gap-2 text-xs text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={r2ConsentChecked}
                      onChange={(e) => setR2ConsentChecked(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I acknowledge that snapshots are encrypted client-side before upload to my own Cloudflare R2 bucket, credentials stay in local server memory for this session only, and Cloudflare may bill Class A/B requests above free-tier quotas.
                    </span>
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">Cloudflare Account ID</span>
                      <input
                        type="text"
                        value={r2Config.accountId}
                        onChange={(e) => updateNonSecretConfig({ accountId: e.target.value })}
                        placeholder="32-char hex account ID"
                        className="min-h-9 w-full rounded border border-[#dad8d2] bg-white px-2.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">Jurisdiction</span>
                      <select
                        value={r2Config.jurisdiction}
                        onChange={(e) =>
                          updateNonSecretConfig({ jurisdiction: e.target.value as R2Jurisdiction })
                        }
                        className="min-h-9 w-full rounded border border-[#dad8d2] bg-white px-2.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                      >
                        <option value="default">Default (*.r2.cloudflarestorage.com)</option>
                        <option value="eu">EU (*.eu.r2.cloudflarestorage.com)</option>
                        <option value="fedramp">FedRAMP (*.fedramp.r2.cloudflarestorage.com)</option>
                      </select>
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">Bucket Name</span>
                      <input
                        type="text"
                        value={r2Config.bucket}
                        onChange={(e) => updateNonSecretConfig({ bucket: e.target.value })}
                        placeholder="my-pcc-backups"
                        className="min-h-9 w-full rounded border border-[#dad8d2] bg-white px-2.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">Key Prefix</span>
                      <input
                        type="text"
                        value={r2Config.prefix}
                        onChange={(e) => updateNonSecretConfig({ prefix: e.target.value })}
                        placeholder="pcc-backups/"
                        className="min-h-9 w-full rounded border border-[#dad8d2] bg-white px-2.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                      />
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">S3 Access Key ID (session memory only)</span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={accessKeyIdInput}
                        onChange={(e) => setAccessKeyIdInput(e.target.value)}
                        placeholder="Scoped R2 Access Key ID"
                        className="min-h-9 w-full rounded border border-[#dad8d2] bg-white px-2.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">S3 Secret Access Key (session memory only)</span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={secretAccessKeyInput}
                        onChange={(e) => setSecretAccessKeyInput(e.target.value)}
                        placeholder="Scoped R2 Secret Access Key"
                        className="min-h-9 w-full rounded border border-[#dad8d2] bg-white px-2.5 text-xs dark:border-gray-700 dark:bg-gray-900"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={r2Busy || !r2Status?.localBoundaryAvailable}
                      className="min-h-9 rounded-lg bg-[#62445e] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#52374f] disabled:opacity-50"
                    >
                      Save Session Config
                    </button>
                    <button
                      type="button"
                      disabled={r2Busy || !r2Status?.configured}
                      onClick={() => void handleTestR2Connection()}
                      className="min-h-9 rounded-lg border border-[#dad8d2] bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                    >
                      Test Connection (Metadata Only)
                    </button>
                    <button
                      type="button"
                      disabled={r2Busy}
                      onClick={() => void handleClearR2Session()}
                      className="min-h-9 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-200"
                    >
                      Clear Session Credentials
                    </button>
                  </div>
                </>
              )}
            </form>

            {/* Manual Push, List, Receipts & Retention Controls */}
            {r2Status?.configured && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 text-xs dark:border-gray-800 dark:bg-gray-950">
                  <div>
                    <p className="font-semibold">
                      Manual Versioned Snapshot Push — {project.name} (r{project.revision})
                    </p>
                    <p className="text-[11px] text-gray-600 dark:text-gray-400">
                      Bucket: <code>{r2Status.bucket}</code> · Prefix: <code>{r2Status.prefix}</code> ·
                      Session Class A: {r2Status.scopedUsageCounters.classAOps} · Class B:{' '}
                      {r2Status.scopedUsageCounters.classBOps}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={r2Busy}
                      onClick={() => void handlePushR2Snapshot()}
                      className="min-h-9 rounded-lg bg-[#62445e] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#52374f] disabled:opacity-50"
                    >
                      Push Encrypted Snapshot
                    </button>
                    {r2Busy && r2Abortable && (
                      <button
                        type="button"
                        onClick={() => activeAbortRef.current?.abort()}
                        className="min-h-9 rounded-lg border border-amber-500 px-3 py-1.5 text-xs font-semibold text-amber-800"
                      >
                        Cancel Upload
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={r2Busy}
                      onClick={() => void handleRefreshRemoteR2List()}
                      className="min-h-9 rounded-lg border border-[#dad8d2] bg-white px-3 py-1.5 text-xs font-semibold dark:border-gray-700 dark:bg-gray-900"
                    >
                      List Remote Snapshots
                    </button>
                  </div>
                </div>

                {r2PhaseDetail && (
                  <p role="status" className="text-xs font-medium text-[#62445e] dark:text-purple-200">
                    {r2PhaseDetail}
                  </p>
                )}

                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {r2Status.scopedUsageCounters.caveat}
                </p>

                {/* Local Project Receipts */}
                {projectReceipts.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      Recorded R2 Snapshot Receipts ({projectReceipts.length})
                    </h3>
                    <ul className="divide-y divide-[#eeebe5] rounded-lg border border-[#dad8d2] bg-white text-xs dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900">
                      {projectReceipts.map((receipt) => (
                        <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              r{receipt.revision} · <code>{receipt.objectKey}</code>{' '}
                              <span className="ml-1 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase dark:bg-gray-800">
                                {receipt.status}
                              </span>
                            </p>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              {receipt.ciphertextBytes.toLocaleString()} bytes · {new Date(receipt.createdAt).toLocaleString()}
                              {receipt.note ? ` · ${receipt.note}` : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                upsertStoredR2Receipt({ ...receipt, pinned: !receipt.pinned });
                                setR2Receipts(readStoredR2Receipts());
                              }}
                              className="rounded border border-[#dad8d2] px-2 py-1 text-[11px] font-medium dark:border-gray-700"
                            >
                              {receipt.pinned ? 'Unpin' : 'Pin'}
                            </button>
                            {receipt.status === 'uncertain' && (
                              <button
                                type="button"
                                disabled={r2Busy}
                                onClick={() => void handleReconcileReceipt(receipt)}
                                className="rounded border border-amber-500 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200"
                              >
                                Reconcile (HEAD)
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={r2Busy}
                              onClick={() => void handleDownloadVerifyR2(receipt.objectKey)}
                              className="rounded bg-[#62445e] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#52374f] disabled:opacity-50"
                            >
                              Download &amp; Verify
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Manual Retention Preview */}
                {remoteObjects.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 text-xs dark:border-gray-800 dark:bg-gray-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        Manual R2 Retention Controls ({remoteObjects.length} remote object(s) listed)
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1">
                          <span>Keep newest:</span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={retentionKeepCount}
                            onChange={(e) =>
                              setRetentionKeepCount(
                                Math.max(1, Math.min(100, Number(e.target.value) || 1))
                              )
                            }
                            className="w-16 rounded border border-[#dad8d2] bg-white px-2 py-1 text-xs dark:border-gray-700 dark:bg-gray-900"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={handlePreviewRetention}
                          className="rounded border border-[#dad8d2] bg-white px-2.5 py-1 text-xs font-semibold dark:border-gray-700 dark:bg-gray-900"
                        >
                          Preview Cleanup
                        </button>
                      </div>
                    </div>

                    {retentionPlan && (
                      <div className="space-y-2 border-t border-[#e8e5df] pt-2 dark:border-gray-800">
                        <p>
                          Protected objects: <strong>{retentionPlan.protectedKeys.length}</strong> (pinned, newest verified, and unknown/other-device snapshots are never proposed) · Reclaimable candidates:{' '}
                          <strong>{retentionPlan.candidates.length}</strong> ({retentionPlan.totalReclaimableBytes.toLocaleString()} bytes)
                        </p>
                        {retentionPlan.candidates.length > 0 && (
                          <button
                            type="button"
                            disabled={r2Busy}
                            onClick={() => void handleExecuteRetentionDeletes()}
                            className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            Confirm Delete {retentionPlan.candidates.length} Old Snapshot(s)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {r2Message && (
              <p role="status" className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
                {r2Message}
              </p>
            )}
            {r2Error && (
              <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
                {r2Error}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
};
