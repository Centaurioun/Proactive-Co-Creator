/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';

// ============================================================================
// E4: Full-Fidelity Backup Manifest (v2) & Legacy v1 Compatibility Contracts
// ============================================================================

export const MAX_BACKUP_PAYLOAD_BYTES = 32 * 1024 * 1024; // 32 MiB ceiling
export const MAX_ENCRYPTED_ENVELOPE_BYTES = 44 * 1024 * 1024; // base64 overhead ceiling

export const sourceCompletenessSchema = z.enum([
  'all-retained',
  'partial-extracted-only',
  'extracted-only',
  'no-sources',
]);
export type SourceCompleteness = z.infer<typeof sourceCompletenessSchema>;

export const backupCollectionCountsSchema = z.strictObject({
  sections: z.number().int().min(0),
  entities: z.number().int().min(0),
  relationships: z.number().int().min(0),
  revisions: z.number().int().min(0),
  artifacts: z.number().int().min(0),
  sources: z.number().int().min(0),
  retainedOriginalSources: z.number().int().min(0),
  extractedOnlySources: z.number().int().min(0),
  creativeSessions: z.number().int().min(0),
  creativeIdeas: z.number().int().min(0),
  readingMarginNotes: z.number().int().min(0),
  creativeLocks: z.number().int().min(0),
  unifiedProposals: z.number().int().min(0),
  appliedProposalReceipts: z.number().int().min(0),
  storyLabSandboxes: z.number().int().min(0),
  chronologyRecords: z.number().int().min(0),
  epistemicAssertions: z.number().int().min(0),
  narrativeThreads: z.number().int().min(0),
  qaHistory: z.number().int().min(0),
  analysisRuns: z.number().int().min(0),
  developmentSessions: z.number().int().min(0),
  transferReceipts: z.number().int().min(0),
});
export type BackupCollectionCounts = z.infer<typeof backupCollectionCountsSchema>;

export const backupManifestV2Schema = z.strictObject({
  format: z.literal('pcc-project-backup'),
  version: z.literal(2),
  id: z.string().min(1).max(128),
  projectId: z.string().min(1).max(128),
  projectName: z.string().min(1).max(200),
  revision: z.number().int().min(1),
  persistedRevision: z.number().int().min(1).optional(),
  schemaVersion: z.number().int().min(1),
  baseSnapshotDigest: z.string().min(16).max(128),
  label: z.string().min(1).max(200),
  createdAt: z.number().int().min(0),
  bytes: z.number().int().min(2).max(MAX_BACKUP_PAYLOAD_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  completeness: z.literal('project'),
  sourceCompleteness: sourceCompletenessSchema,
  collectionCounts: backupCollectionCountsSchema,
  excludedItems: z.array(z.string().min(1).max(120)).max(24),
  includesDerivedCaches: z.literal(false),
  integrityNotice: z.string().min(1).max(300),
  pinned: z.boolean(),
  payload: z.string().min(2),
});
export type ProjectBackupV2 = z.infer<typeof backupManifestV2Schema>;

// ============================================================================
// E5: Client-Side Encrypted Snapshot Envelope & Recovery Key File Contracts
// ============================================================================

export const PBKDF2_MIN_ITERATIONS = 210_000;
export const PBKDF2_DEFAULT_ITERATIONS = 310_000;
export const PBKDF2_MAX_ITERATIONS = 1_000_000;

export const encryptedEnvelopeHeaderSchema = z.strictObject({
  format: z.literal('pcc-encrypted-backup'),
  version: z.literal(1),
  cipher: z.literal('AES-256-GCM'),
  kdf: z.enum(['PBKDF2-SHA-256', 'RAW-KEY-256']),
  iterations: z
    .number()
    .int()
    .min(PBKDF2_MIN_ITERATIONS)
    .max(PBKDF2_MAX_ITERATIONS)
    .optional(),
  saltBase64: z.string().min(16).max(128).optional(),
  ivBase64: z.string().min(12).max(64),
  opaqueSnapshotId: z.string().regex(/^[a-zA-Z0-9._-]{8,96}$/),
  createdAt: z.string().min(10).max(64),
  keyFingerprint: z.string().regex(/^[a-f0-9]{16,64}$/i),
});
export type EncryptedEnvelopeHeader = z.infer<typeof encryptedEnvelopeHeaderSchema>;

export const encryptedBackupEnvelopeSchema = z.strictObject({
  header: encryptedEnvelopeHeaderSchema,
  aadBase64: z.string().min(16).max(4096),
  ciphertextBase64: z.string().min(16),
  ciphertextBytes: z.number().int().min(16).max(MAX_ENCRYPTED_ENVELOPE_BYTES),
  ciphertextSha256: z.string().regex(/^[a-f0-9]{64}$/i),
});
export type EncryptedBackupEnvelope = z.infer<typeof encryptedBackupEnvelopeSchema>;

export const recoveryKeyFileSchema = z.strictObject({
  format: z.literal('pcc-recovery-key'),
  version: z.literal(1),
  keyFingerprint: z.string().regex(/^[a-f0-9]{16,64}$/i),
  rawKeyBase64: z.string().min(40).max(64),
  createdAt: z.string().min(10).max(64),
  warning: z.string().min(10).max(400),
});
export type RecoveryKeyFile = z.infer<typeof recoveryKeyFileSchema>;

export const keyRecoveryDrillRecordSchema = z.strictObject({
  verified: z.boolean(),
  verifiedAt: z.number().int().min(0),
  keyFingerprint: z.string().min(8).max(64),
  kdf: z.enum(['PBKDF2-SHA-256', 'RAW-KEY-256']),
  envelopeVersion: z.literal(1),
  scopeNotice: z.string().min(1).max(300),
});
export type KeyRecoveryDrillRecord = z.infer<typeof keyRecoveryDrillRecordSchema>;

// ============================================================================
// E6 & E7: Optional Cloudflare R2 Configuration, Adapter & Receipt Schemas
// ============================================================================

export const R2_ACCOUNT_ID_REGEX = /^[a-f0-9]{32}$/i;
export const R2_BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
export const R2_PREFIX_REGEX = /^[a-zA-Z0-9._/-]{0,120}$/;
export const R2_OBJECT_KEY_REGEX = /^[a-zA-Z0-9._/-]{4,240}$/;

export const r2JurisdictionSchema = z.enum(['default', 'eu', 'fedramp']);
export type R2Jurisdiction = z.infer<typeof r2JurisdictionSchema>;

export const r2NonSecretConfigSchema = z.strictObject({
  enabled: z.boolean(),
  accountId: z.string().trim().max(64),
  jurisdiction: r2JurisdictionSchema.default('default'),
  bucket: z.string().trim().max(63),
  prefix: z.string().trim().max(120).default('pcc-backups/'),
  explicitConsentAcknowledged: z.boolean().default(false),
  manualReminderDays: z.number().int().min(0).max(365).default(0),
});
export type R2NonSecretConfig = z.infer<typeof r2NonSecretConfigSchema>;

export const r2ConfigureRequestSchema = z.strictObject({
  enabled: z.boolean(),
  accountId: z.string().trim().regex(R2_ACCOUNT_ID_REGEX, 'Cloudflare Account ID must be a 32-character hex string.'),
  jurisdiction: r2JurisdictionSchema.default('default'),
  bucket: z.string().trim().regex(R2_BUCKET_NAME_REGEX, 'Bucket name must be 3–63 lowercase alphanumeric characters or hyphens.'),
  prefix: z
    .string()
    .trim()
    .max(120)
    .refine((v) => !v.startsWith('/') && !v.includes('..') && !v.includes('\\') && R2_PREFIX_REGEX.test(v), {
      message: 'Prefix must be a relative path using only letters, numbers, dots, hyphens, underscores, or slashes.',
    })
    .default('pcc-backups/'),
  accessKeyId: z.string().trim().min(12).max(128).optional(),
  secretAccessKey: z.string().trim().min(20).max(256).optional(),
  explicitConsentAcknowledged: z.boolean(),
});
export type R2ConfigureRequest = z.infer<typeof r2ConfigureRequestSchema>;

export const r2UploadSnapshotRequestSchema = z.strictObject({
  objectKey: z
    .string()
    .trim()
    .regex(R2_OBJECT_KEY_REGEX)
    .refine((v) => !v.startsWith('/') && !v.includes('..') && v.endsWith('.pccenc.json'), {
      message: 'Snapshot object key must end with .pccenc.json and contain no traversal segments.',
    }),
  envelope: encryptedBackupEnvelopeSchema,
  clientRequestId: z.string().min(8).max(128),
});
export type R2UploadSnapshotRequest = z.infer<typeof r2UploadSnapshotRequestSchema>;

export const r2ListSnapshotsRequestSchema = z.strictObject({
  continuationToken: z.string().max(1024).optional(),
  maxKeys: z.number().int().min(1).max(100).default(50),
});
export type R2ListSnapshotsRequest = z.infer<typeof r2ListSnapshotsRequestSchema>;

export const r2ObjectKeyRequestSchema = z.strictObject({
  objectKey: z
    .string()
    .trim()
    .regex(R2_OBJECT_KEY_REGEX)
    .refine((v) => !v.startsWith('/') && !v.includes('..') && v.endsWith('.pccenc.json'), {
      message: 'Invalid snapshot object key.',
    }),
});
export type R2ObjectKeyRequest = z.infer<typeof r2ObjectKeyRequestSchema>;

export const r2RemoteObjectSummarySchema = z.strictObject({
  objectKey: z.string().min(1).max(240),
  sizeBytes: z.number().int().min(0),
  lastModified: z.string().max(64).optional(),
  etag: z.string().max(128).optional(),
});
export type R2RemoteObjectSummary = z.infer<typeof r2RemoteObjectSummarySchema>;

export const r2SnapshotReceiptSchema = z.strictObject({
  id: z.string().min(1).max(128),
  projectId: z.string().min(1).max(128),
  projectName: z.string().min(1).max(200),
  revision: z.number().int().min(1),
  baseSnapshotDigest: z.string().min(16).max(128),
  opaqueSnapshotId: z.string().min(8).max(96),
  objectKey: z.string().min(4).max(240),
  bucketFingerprint: z.string().min(8).max(64),
  ciphertextSha256: z.string().regex(/^[a-f0-9]{64}$/i),
  ciphertextBytes: z.number().int().min(16),
  keyFingerprint: z.string().min(8).max(64),
  createdAt: z.number().int().min(0),
  status: z.enum(['uploaded', 'uncertain', 'verified-download', 'deleted', 'failed']),
  pinned: z.boolean().default(false),
  lastVerifiedDownloadAt: z.number().int().min(0).optional(),
  etag: z.string().max(128).optional(),
  note: z.string().max(300).optional(),
});
export type R2SnapshotReceipt = z.infer<typeof r2SnapshotReceiptSchema>;

export const r2RuntimeStatusSchema = z.strictObject({
  localBoundaryAvailable: z.boolean(),
  enabled: z.boolean(),
  configured: z.boolean(),
  hasSessionCredentials: z.boolean(),
  accountFingerprint: z.string().optional(),
  bucket: z.string().optional(),
  jurisdiction: r2JurisdictionSchema.optional(),
  prefix: z.string().optional(),
  endpointHost: z.string().optional(),
  explicitConsentAcknowledged: z.boolean(),
  lastConnectionCheck: z
    .strictObject({
      ok: z.boolean(),
      checkedAt: z.number().int(),
      category: z.enum(['ok', 'auth', 'permission', 'not-found', 'network', 'cors', 'unsupported', 'unconfigured']),
      message: z.string().max(400),
    })
    .optional(),
  scopedUsageCounters: z.strictObject({
    classAOps: z.number().int().min(0),
    classBOps: z.number().int().min(0),
    uploadedBytes: z.number().int().min(0),
    downloadedBytes: z.number().int().min(0),
    caveat: z.string(),
  }),
});
export type R2RuntimeStatus = z.infer<typeof r2RuntimeStatusSchema>;
