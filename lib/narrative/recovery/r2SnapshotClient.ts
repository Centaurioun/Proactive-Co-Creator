/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CreativeProject } from '../../../shared/types.ts';
import {
  keyRecoveryDrillRecordSchema,
  r2NonSecretConfigSchema,
  r2SnapshotReceiptSchema,
  type EncryptedBackupEnvelope,
  type KeyRecoveryDrillRecord,
  type R2ConfigureRequest,
  type R2NonSecretConfig,
  type R2RemoteObjectSummary,
  type R2RuntimeStatus,
  type R2SnapshotReceipt,
} from '../../../shared/recoveryAndR2Types.ts';
import { createFullFidelityBackup, type VerifiedBackupInspectionResult } from './fullFidelityRecovery.ts';
import {
  decryptAndVerifyProjectBackup,
  encryptVerifiedProjectBackup,
  type EncryptionSecret,
} from './encryptedSnapshot.ts';

const R2_CONFIG_STORAGE_KEY = 'pcc-r2-nonsecret-config-v1';
const R2_RECEIPTS_STORAGE_KEY = 'pcc-r2-snapshot-receipts-v1';
const KEY_DRILL_STORAGE_KEY = 'pcc-key-recovery-drill-v1';

export type R2SnapshotPushPhase =
  | 'prepare'
  | 'verify'
  | 'encrypt'
  | 'upload'
  | 'confirm';

export const DEFAULT_R2_NONSECRET_CONFIG: R2NonSecretConfig = {
  enabled: false,
  accountId: '',
  jurisdiction: 'default',
  bucket: '',
  prefix: 'pcc-backups/',
  explicitConsentAcknowledged: false,
  manualReminderDays: 0,
};

export function readStoredR2NonSecretConfig(): R2NonSecretConfig {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_R2_NONSECRET_CONFIG };
  try {
    const raw = localStorage.getItem(R2_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_R2_NONSECRET_CONFIG };
    const parsed = r2NonSecretConfigSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : { ...DEFAULT_R2_NONSECRET_CONFIG };
  } catch {
    return { ...DEFAULT_R2_NONSECRET_CONFIG };
  }
}

export function writeStoredR2NonSecretConfig(config: R2NonSecretConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const validated = r2NonSecretConfigSchema.parse(config);
    localStorage.setItem(R2_CONFIG_STORAGE_KEY, JSON.stringify(validated));
  } catch {
    // Non-fatal local preference write failure
  }
}

export function readStoredR2Receipts(): R2SnapshotReceipt[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(R2_RECEIPTS_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const out: R2SnapshotReceipt[] = [];
    for (const item of arr) {
      const parsed = r2SnapshotReceiptSchema.safeParse(item);
      if (parsed.success) out.push(parsed.data);
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export function writeStoredR2Receipts(receipts: readonly R2SnapshotReceipt[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      R2_RECEIPTS_STORAGE_KEY,
      JSON.stringify(receipts)
    );
  } catch {
    // Non-fatal
  }
}

export function upsertStoredR2Receipt(receipt: R2SnapshotReceipt): R2SnapshotReceipt[] {
  const existing = readStoredR2Receipts();
  const next = [
    receipt,
    ...existing.filter(
      (r) =>
        r.id !== receipt.id &&
        !(r.bucketFingerprint === receipt.bucketFingerprint && r.objectKey === receipt.objectKey)
    ),
  ];
  writeStoredR2Receipts(next);
  return next;
}

export function readStoredKeyRecoveryDrill(): KeyRecoveryDrillRecord | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KEY_DRILL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = keyRecoveryDrillRecordSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeStoredKeyRecoveryDrill(record: KeyRecoveryDrillRecord | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!record) localStorage.removeItem(KEY_DRILL_STORAGE_KEY);
    else localStorage.setItem(KEY_DRILL_STORAGE_KEY, JSON.stringify(keyRecoveryDrillRecordSchema.parse(record)));
  } catch {
    // Non-fatal
  }
}

/**
 * Generates an opaque immutable object key containing ZERO project titles or manuscript text.
 */
export function buildOpaqueR2ObjectKey(prefix: string, opaqueSnapshotId: string, now = new Date()): string {
  const cleanPrefix = prefix.trim().replace(/^\/+/, '');
  const normalized = cleanPrefix ? (cleanPrefix.endsWith('/') ? cleanPrefix : `${cleanPrefix}/`) : '';
  const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `${normalized}snapshots/${dateStamp}-${opaqueSnapshotId}.pccenc.json`;
}

async function r2ApiRequest<T>(
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const res = await fetchImpl(`/api/backup/r2${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    let msg = `R2 request failed (${res.status}).`;
    try {
      const payload = (await res.json()) as { error?: { message?: string }; message?: string };
      msg = payload.error?.message ?? payload.message ?? msg;
    } catch {
      // Keep status fallback
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchR2RuntimeStatus(fetchImpl: typeof fetch = fetch): Promise<R2RuntimeStatus> {
  return r2ApiRequest<R2RuntimeStatus>('/status', { method: 'GET' }, fetchImpl);
}

export async function configureR2Session(
  input: R2ConfigureRequest,
  fetchImpl: typeof fetch = fetch
): Promise<R2RuntimeStatus> {
  return r2ApiRequest<R2RuntimeStatus>(
    '/configure',
    { method: 'POST', body: JSON.stringify(input) },
    fetchImpl
  );
}

export async function clearR2Session(fetchImpl: typeof fetch = fetch): Promise<R2RuntimeStatus> {
  return r2ApiRequest<R2RuntimeStatus>('/session', { method: 'DELETE' }, fetchImpl);
}

export async function testR2Connection(
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<NonNullable<R2RuntimeStatus['lastConnectionCheck']>> {
  const res = await fetchImpl('/api/backup/r2/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    signal,
  });
  const payload = (await res.json()) as NonNullable<R2RuntimeStatus['lastConnectionCheck']>;
  return payload;
}

export async function listRemoteR2Snapshots(
  params: { continuationToken?: string; maxKeys?: number } = {},
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<{
  objects: R2RemoteObjectSummary[];
  isTruncated: boolean;
  nextContinuationToken?: string;
  prefix: string;
}> {
  return r2ApiRequest(
    '/list',
    { method: 'POST', body: JSON.stringify(params), signal },
    fetchImpl
  );
}

export async function headRemoteR2Snapshot(
  objectKey: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<{ exists: boolean; sizeBytes?: number; etag?: string; lastModified?: string }> {
  return r2ApiRequest(
    '/head',
    { method: 'POST', body: JSON.stringify({ objectKey }), signal },
    fetchImpl
  );
}

export async function deleteRemoteR2Snapshot(
  objectKey: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<{ objectKey: string; deleted: true }> {
  return r2ApiRequest(
    '/delete',
    { method: 'POST', body: JSON.stringify({ objectKey }), signal },
    fetchImpl
  );
}

/**
 * Explicit manual Push Versioned Snapshot lifecycle:
 * 1. Prepare & Verify durable local revision (refuses unsaved revision!)
 * 2. Encrypt strictly client-side with AES-256-GCM
 * 3. Persist local 'uncertain' receipt before transport so cancellation/timeout can reconcile via HEAD
 * 4. Conditional PutObject (If-None-Match: *) via /api/backup/r2/upload
 * 5. Confirm uploaded receipt (never silently retries uncertain uploads)
 */
export async function pushVersionedEncryptedR2Snapshot(params: {
  project: CreativeProject;
  secret: EncryptionSecret;
  r2Status: R2RuntimeStatus;
  label?: string;
  onPhase?: (phase: R2SnapshotPushPhase, detail: string) => void;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<{ receipt: R2SnapshotReceipt; envelope: EncryptedBackupEnvelope }> {
  const { project, secret, r2Status, label, onPhase, signal, fetchImpl = fetch } = params;

  if (!r2Status.enabled || !r2Status.configured || !r2Status.bucket) {
    throw new Error('Cloudflare R2 backup is not enabled or configured for this session.');
  }
  if (project.persistedRevision !== project.revision) {
    throw new Error(
      'Save the current project revision durably in IndexedDB before pushing a versioned R2 snapshot.'
    );
  }

  onPhase?.('prepare', `Preparing durable Revision #${project.revision} backup payload…`);
  const backupV2 = await createFullFidelityBackup(
    project,
    label?.trim() || `R2 Snapshot r${project.revision}`
  );

  onPhase?.('verify', `Verified full-fidelity manifest (${backupV2.bytes} bytes, SHA-256 verified).`);

  onPhase?.('encrypt', 'Encrypting snapshot locally with Web Crypto AES-256-GCM…');
  const envelope = await encryptVerifiedProjectBackup(backupV2, secret);

  const objectKey = buildOpaqueR2ObjectKey(r2Status.prefix ?? 'pcc-backups/', envelope.header.opaqueSnapshotId);
  const clientRequestId = `req_${crypto.randomUUID()}`;
  const bucketFingerprint = `${r2Status.accountFingerprint ?? 'acct'}:${r2Status.bucket}`;

  const uncertainReceipt: R2SnapshotReceipt = r2SnapshotReceiptSchema.parse({
    id: crypto.randomUUID(),
    projectId: project.id,
    projectName: project.name,
    revision: project.revision,
    baseSnapshotDigest: backupV2.baseSnapshotDigest,
    opaqueSnapshotId: envelope.header.opaqueSnapshotId,
    objectKey,
    bucketFingerprint,
    ciphertextSha256: envelope.ciphertextSha256,
    ciphertextBytes: envelope.ciphertextBytes,
    keyFingerprint: envelope.header.keyFingerprint,
    createdAt: Date.now(),
    status: 'uncertain',
    pinned: false,
    note: 'Upload in flight or interrupted — reconcile via HEAD before retrying.',
  });
  upsertStoredR2Receipt(uncertainReceipt);

  onPhase?.('upload', `Uploading encrypted ciphertext (${envelope.ciphertextBytes} bytes) to R2…`);

  try {
    const uploadResult = await r2ApiRequest<{
      objectKey: string;
      etag?: string;
      uploadedBytes: number;
      ciphertextSha256: string;
    }>(
      '/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          objectKey,
          envelope,
          clientRequestId,
        }),
        signal,
      },
      fetchImpl
    );

    const confirmedReceipt: R2SnapshotReceipt = {
      ...uncertainReceipt,
      status: 'uploaded',
      etag: uploadResult.etag,
      note: 'Transport acknowledged by R2 (not yet verified by download + decrypt).',
    };
    upsertStoredR2Receipt(confirmedReceipt);
    onPhase?.('confirm', `Encrypted snapshot uploaded to ${uploadResult.objectKey}.`);
    return { receipt: confirmedReceipt, envelope };
  } catch (err) {
    const aborted = signal?.aborted || (err instanceof Error && /abort|cancel|timeout/i.test(err.message));
    const finalReceipt: R2SnapshotReceipt = {
      ...uncertainReceipt,
      status: aborted ? 'uncertain' : 'failed',
      note: aborted
        ? 'Upload cancelled or timed out — remote state is uncertain. Use Reconcile (HEAD) instead of blind retry.'
        : err instanceof Error
          ? err.message.slice(0, 280)
          : 'Upload failed.',
    };
    upsertStoredR2Receipt(finalReceipt);
    throw err;
  }
}

/**
 * Reconciles an uncertain R2 upload receipt via scoped HEAD without duplicating the upload.
 */
export async function reconcileUncertainR2Receipt(
  receipt: R2SnapshotReceipt,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<R2SnapshotReceipt> {
  const head = await headRemoteR2Snapshot(receipt.objectKey, signal, fetchImpl);
  const updated: R2SnapshotReceipt = head.exists
    ? {
        ...receipt,
        status: 'uploaded',
        etag: head.etag ?? receipt.etag,
        note: `Reconciled via HEAD: object exists in R2 (${head.sizeBytes ?? receipt.ciphertextBytes} bytes). Download & decrypt to verify recoverability.`,
      }
    : {
        ...receipt,
        status: 'failed',
        note: 'Reconciled via HEAD: object not found in R2. Safe to push a new snapshot manually.',
      };
  upsertStoredR2Receipt(updated);
  return updated;
}

/**
 * Explicit remote snapshot download -> ciphertext SHA-256 verification -> local AES-256-GCM decrypt
 * -> inner full-fidelity manifest verification -> marks local receipt 'verified-download'.
 */
export async function downloadAndVerifyRemoteR2Snapshot(params: {
  objectKey: string;
  secret: EncryptionSecret;
  bucketFingerprint?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<{
  inspection: VerifiedBackupInspectionResult;
  envelope: EncryptedBackupEnvelope;
  downloadedBytes: number;
}> {
  const { objectKey, secret, bucketFingerprint, signal, fetchImpl = fetch } = params;
  const res = await r2ApiRequest<{
    objectKey: string;
    envelope: EncryptedBackupEnvelope;
    downloadedBytes: number;
  }>('/download', { method: 'POST', body: JSON.stringify({ objectKey }), signal }, fetchImpl);

  const { inspection, envelope } = await decryptAndVerifyProjectBackup(res.envelope, secret);

  const existing = readStoredR2Receipts().find(
    (r) =>
      r.objectKey === objectKey &&
      (!bucketFingerprint || r.bucketFingerprint === bucketFingerprint)
  );
  if (existing) {
    upsertStoredR2Receipt({
      ...existing,
      status: 'verified-download',
      lastVerifiedDownloadAt: Date.now(),
      note: `Verified full remote download + AES-256-GCM decryption + manifest SHA-256 on ${new Date().toLocaleString()}.`,
    });
  }

  return {
    inspection,
    envelope,
    downloadedBytes: res.downloadedBytes,
  };
}

export interface R2RetentionPlanCandidate {
  objectKey: string;
  sizeBytes: number;
  lastModified?: string;
  receiptId?: string;
  revision?: number;
  reason: string;
}

export interface R2ManualRetentionPlan {
  protectedKeys: Array<{ objectKey: string; reason: string }>;
  candidates: R2RetentionPlanCandidate[];
  warnings: string[];
  totalReclaimableBytes: number;
}

/**
 * Manual-only R2 retention preview:
 * - Protects all pinned snapshots.
 * - Protects the newest verified-download (or newest uploaded) snapshot for every known project.
 * - Strictly fences receipts by activeBucketFingerprint + objectKey + configuredPrefix so receipts from
 *   one bucket/prefix can never match or authorize pruning objects in another bucket/prefix.
 * - NEVER proposes deleting unknown/unmatched remote objects or the last recoverable snapshot.
 */
export function planR2ManualRetention(params: {
  remoteObjects: readonly R2RemoteObjectSummary[];
  receipts: readonly R2SnapshotReceipt[];
  keepCount: number;
  configuredPrefix: string;
  activeBucketFingerprint?: string;
}): R2ManualRetentionPlan {
  const keepCount = Math.max(1, Math.min(100, Math.trunc(params.keepCount || 1)));
  const normalizedPrefix = params.configuredPrefix.trim().replace(/^\/+/, '');
  const prefix = normalizedPrefix ? (normalizedPrefix.endsWith('/') ? normalizedPrefix : `${normalizedPrefix}/`) : '';
  const activeBucketFingerprint = params.activeBucketFingerprint?.trim();

  const matchingReceipts = params.receipts.filter(
    (r) =>
      (!activeBucketFingerprint || r.bucketFingerprint === activeBucketFingerprint) &&
      (!prefix || r.objectKey.startsWith(prefix))
  );
  const receiptByKey = new Map(matchingReceipts.map((r) => [r.objectKey, r]));
  const foreignBucketReceiptByKey = new Map(
    params.receipts
      .filter((r) => Boolean(activeBucketFingerprint && r.bucketFingerprint !== activeBucketFingerprint))
      .map((r) => [r.objectKey, r])
  );
  const protectedKeys: Array<{ objectKey: string; reason: string }> = [];
  const candidates: R2RetentionPlanCandidate[] = [];
  const warnings: string[] = [];

  // Group known receipts by projectId
  const knownObjects: Array<{ obj: R2RemoteObjectSummary; receipt: R2SnapshotReceipt }> = [];
  for (const obj of params.remoteObjects) {
    if (prefix && !obj.objectKey.startsWith(prefix)) {
      protectedKeys.push({ objectKey: obj.objectKey, reason: 'Outside configured PCC prefix (protected).' });
      continue;
    }
    const receipt = receiptByKey.get(obj.objectKey);
    if (!receipt) {
      const foreignReceipt = foreignBucketReceiptByKey.get(obj.objectKey);
      protectedKeys.push({
        objectKey: obj.objectKey,
        reason: foreignReceipt
          ? `Receipt belongs to a different bucket fingerprint (${foreignReceipt.bucketFingerprint}) — protected from cross-bucket retention pruning.`
          : 'Unknown / other-device snapshot (not tracked locally — never auto-proposed for deletion).',
      });
      continue;
    }
    knownObjects.push({ obj, receipt });
  }

  const byProject = new Map<string, Array<{ obj: R2RemoteObjectSummary; receipt: R2SnapshotReceipt }>>();
  for (const pair of knownObjects) {
    const list = byProject.get(pair.receipt.projectId) ?? [];
    list.push(pair);
    byProject.set(pair.receipt.projectId, list);
  }

  for (const [, pairs] of byProject) {
    const sorted = [...pairs].sort(
      (a, b) => b.receipt.createdAt - a.receipt.createdAt || b.receipt.revision - a.receipt.revision
    );
    const newestVerified = sorted.find((p) => p.receipt.status === 'verified-download');
    let kept = 0;
    for (const pair of sorted) {
      const { obj, receipt } = pair;
      if (receipt.pinned) {
        protectedKeys.push({ objectKey: obj.objectKey, reason: 'Pinned by author.' });
        kept += 1;
        continue;
      }
      if (newestVerified && newestVerified.obj.objectKey === obj.objectKey) {
        protectedKeys.push({ objectKey: obj.objectKey, reason: 'Newest download-verified snapshot.' });
        kept += 1;
        continue;
      }
      if (kept < keepCount || sorted.length <= 1) {
        protectedKeys.push({
          objectKey: obj.objectKey,
          reason: sorted.length <= 1 ? 'Last recoverable snapshot for project.' : `Within keep-last-${keepCount} policy.`,
        });
        kept += 1;
        continue;
      }
      candidates.push({
        objectKey: obj.objectKey,
        sizeBytes: obj.sizeBytes,
        lastModified: obj.lastModified,
        receiptId: receipt.id,
        revision: receipt.revision,
        reason: `Exceeds manual keep-last-${keepCount} target for "${receipt.projectName}".`,
      });
    }
  }

  if (protectedKeys.some((p) => p.reason.includes('Unknown'))) {
    warnings.push(
      'One or more remote objects were created on another device or lack local receipts; they are protected from retention cleanup.'
    );
  }

  return {
    protectedKeys,
    candidates,
    warnings,
    totalReclaimableBytes: candidates.reduce((sum, c) => sum + c.sizeBytes, 0),
  };
}
