/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  encryptedBackupEnvelopeSchema,
  keyRecoveryDrillRecordSchema,
  MAX_ENCRYPTED_ENVELOPE_BYTES,
  PBKDF2_DEFAULT_ITERATIONS,
  PBKDF2_MAX_ITERATIONS,
  PBKDF2_MIN_ITERATIONS,
  recoveryKeyFileSchema,
  type EncryptedBackupEnvelope,
  type EncryptedEnvelopeHeader,
  type KeyRecoveryDrillRecord,
  type ProjectBackupV2,
  type RecoveryKeyFile,
} from '../../../shared/recoveryAndR2Types.ts';
import {
  inspectAndVerifyBackupPayload,
  type VerifiedBackupInspectionResult,
} from './fullFidelityRecovery.ts';

export type EncryptionSecret =
  | { kind: 'passphrase'; passphrase: string }
  | { kind: 'recovery-key'; keyFile: RecoveryKeyFile };

export const MIN_PASSPHRASE_LENGTH = 12;
const KEY_RECOVERY_DRILL_FIXTURE_TEXT =
  'The Salt Ledger / Tuz Defteri — Synthetic Local Key Recovery Verification Fixture (v1).';

function assertWebCryptoAvailable(): SubtleCrypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle || !globalThis.crypto.getRandomValues) {
    throw new Error(
      'Web Crypto (AES-256-GCM / PBKDF2) is unavailable in this browser context. Encrypted backup is blocked and will never fall back to plaintext.'
    );
  }
  return globalThis.crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = assertWebCryptoAvailable();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeKeyFingerprint(materialBytes: Uint8Array): Promise<string> {
  const prefix = new TextEncoder().encode('pcc-key-fingerprint-v1:');
  const combined = new Uint8Array(prefix.byteLength + materialBytes.byteLength);
  combined.set(prefix, 0);
  combined.set(materialBytes, prefix.byteLength);
  return (await sha256Hex(combined)).slice(0, 32);
}

/**
 * Generates a high-entropy 256-bit portable recovery key file for offline local storage.
 * Must NEVER be uploaded to R2 or transmitted to any remote server.
 */
export async function generatePortableRecoveryKey(): Promise<RecoveryKeyFile> {
  assertWebCryptoAvailable();
  const rawKey = new Uint8Array(32);
  globalThis.crypto.getRandomValues(rawKey);
  const keyFingerprint = await computeKeyFingerprint(rawKey);
  return recoveryKeyFileSchema.parse({
    format: 'pcc-recovery-key',
    version: 1,
    keyFingerprint,
    rawKeyBase64: bytesToBase64(rawKey),
    createdAt: new Date().toISOString(),
    warning:
      'Store this recovery key offline in a password manager or secure vault. Never upload it to Cloudflare R2. Losing this key makes encrypted backups permanently unrecoverable.',
  });
}

export async function parseRecoveryKeyFile(rawJson: string): Promise<RecoveryKeyFile> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Recovery key file is not valid JSON.');
  }
  const keyFile = recoveryKeyFileSchema.parse(parsed);
  const rawBytes = base64ToBytes(keyFile.rawKeyBase64);
  if (rawBytes.byteLength !== 32) {
    throw new Error('Recovery key must contain exactly 256 bits (32 bytes) of key material.');
  }
  const expectedFingerprint = await computeKeyFingerprint(rawBytes);
  if (expectedFingerprint !== keyFile.keyFingerprint) {
    throw new Error('Recovery key fingerprint mismatch; file may be corrupted.');
  }
  return keyFile;
}

async function deriveAesKeyFromSecret(
  secret: EncryptionSecret,
  salt: Uint8Array | null,
  iterations: number | undefined
): Promise<{ aesKey: CryptoKey; keyFingerprint: string }> {
  const subtle = assertWebCryptoAvailable();

  if (secret.kind === 'recovery-key') {
    const rawKeyBytes = base64ToBytes(secret.keyFile.rawKeyBase64);
    if (rawKeyBytes.byteLength !== 32) {
      throw new Error('Recovery key must be 256 bits (32 bytes).');
    }
    const keyFingerprint = await computeKeyFingerprint(rawKeyBytes);
    const keyBuffer = new Uint8Array(rawKeyBytes.byteLength);
    keyBuffer.set(rawKeyBytes);
    const aesKey = await subtle.importKey('raw', keyBuffer.buffer, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    return { aesKey, keyFingerprint };
  }

  const trimmed = secret.passphrase;
  if (trimmed.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`);
  }
  if (!salt || salt.byteLength < 16) {
    throw new Error('Passphrase encryption requires a cryptographic 128-bit (16-byte) random salt.');
  }
  const boundIterations = iterations ?? PBKDF2_DEFAULT_ITERATIONS;
  if (
    !Number.isInteger(boundIterations) ||
    boundIterations < PBKDF2_MIN_ITERATIONS ||
    boundIterations > PBKDF2_MAX_ITERATIONS
  ) {
    throw new Error(
      `PBKDF2 iterations must be between ${PBKDF2_MIN_ITERATIONS} and ${PBKDF2_MAX_ITERATIONS}.`
    );
  }

  const passBytes = new TextEncoder().encode(trimmed);
  const keyMaterial = await subtle.importKey('raw', passBytes, 'PBKDF2', false, ['deriveBits', 'deriveKey']);
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltCopy.buffer,
      iterations: boundIterations,
    },
    keyMaterial,
    256
  );
  const derivedBytes = new Uint8Array(derivedBits);
  const keyFingerprint = await computeKeyFingerprint(derivedBytes);
  const aesKey = await subtle.importKey('raw', derivedBits, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  return { aesKey, keyFingerprint };
}

function buildOpaqueSnapshotId(): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `snap_${hex}`;
}

async function encryptPlaintextBytes(
  plaintextBytes: Uint8Array,
  secret: EncryptionSecret,
  options?: { opaqueSnapshotId?: string; iterations?: number }
): Promise<EncryptedBackupEnvelope> {
  const subtle = assertWebCryptoAvailable();
  if (plaintextBytes.byteLength > MAX_ENCRYPTED_ENVELOPE_BYTES) {
    throw new Error('Plaintext backup exceeds encrypted envelope size limit.');
  }

  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const isPassphrase = secret.kind === 'passphrase';
  const salt = isPassphrase ? new Uint8Array(16) : null;
  if (salt) globalThis.crypto.getRandomValues(salt);

  const iterations = isPassphrase ? (options?.iterations ?? PBKDF2_DEFAULT_ITERATIONS) : undefined;
  const { aesKey, keyFingerprint } = await deriveAesKeyFromSecret(secret, salt, iterations);

  const header: EncryptedEnvelopeHeader = {
    format: 'pcc-encrypted-backup',
    version: 1,
    cipher: 'AES-256-GCM',
    kdf: isPassphrase ? 'PBKDF2-SHA-256' : 'RAW-KEY-256',
    ...(isPassphrase ? { iterations, saltBase64: bytesToBase64(salt!) } : {}),
    ivBase64: bytesToBase64(iv),
    opaqueSnapshotId: options?.opaqueSnapshotId ?? buildOpaqueSnapshotId(),
    createdAt: new Date().toISOString(),
    keyFingerprint,
  };

  // Bind every header field cryptographically as AES-GCM Additional Authenticated Data (AAD)
  const aadBytes = new TextEncoder().encode(JSON.stringify(header));
  const aadBase64 = bytesToBase64(aadBytes);

  const plainCopy = new Uint8Array(plaintextBytes.byteLength);
  plainCopy.set(plaintextBytes);

  const ciphertextBuffer = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: aadBytes,
      tagLength: 128,
    },
    aesKey,
    plainCopy.buffer
  );
  const ciphertextBytes = new Uint8Array(ciphertextBuffer);
  const ciphertextSha256 = await sha256Hex(ciphertextBytes);

  const envelope: EncryptedBackupEnvelope = {
    header,
    aadBase64,
    ciphertextBase64: bytesToBase64(ciphertextBytes),
    ciphertextBytes: ciphertextBytes.byteLength,
    ciphertextSha256,
  };

  return encryptedBackupEnvelopeSchema.parse(envelope);
}

async function decryptEnvelopeToBytes(
  rawOrEnvelope: string | EncryptedBackupEnvelope,
  secret: EncryptionSecret
): Promise<{ plaintextBytes: Uint8Array; envelope: EncryptedBackupEnvelope }> {
  const subtle = assertWebCryptoAvailable();
  if (typeof rawOrEnvelope === 'string' && rawOrEnvelope.length > MAX_ENCRYPTED_ENVELOPE_BYTES * 1.5) {
    throw new Error('Encrypted backup file exceeds maximum supported envelope size.');
  }

  let parsed: unknown;
  try {
    parsed = typeof rawOrEnvelope === 'string' ? JSON.parse(rawOrEnvelope) : rawOrEnvelope;
  } catch {
    throw new Error('Encrypted backup envelope is not valid JSON.');
  }

  const envelope = encryptedBackupEnvelopeSchema.parse(parsed);
  const { header } = envelope;

  // Verify AAD matches serialized header verbatim before attempting decryption
  const expectedAadBytes = new TextEncoder().encode(JSON.stringify(header));
  const expectedAadBase64 = bytesToBase64(expectedAadBytes);
  if (envelope.aadBase64 !== expectedAadBase64) {
    throw new Error('Encrypted backup header authentication metadata (AAD) was tampered with.');
  }

  const ciphertextBytes = base64ToBytes(envelope.ciphertextBase64);
  if (ciphertextBytes.byteLength !== envelope.ciphertextBytes) {
    throw new Error('Encrypted ciphertext byte length does not match envelope manifest.');
  }
  const actualCipherSha = await sha256Hex(ciphertextBytes);
  if (actualCipherSha !== envelope.ciphertextSha256) {
    throw new Error('Encrypted ciphertext SHA-256 digest mismatch; payload may be truncated or tampered.');
  }

  if (header.kdf === 'PBKDF2-SHA-256' && secret.kind !== 'passphrase') {
    throw new Error('This encrypted backup requires a passphrase, not a raw recovery key file.');
  }
  if (header.kdf === 'RAW-KEY-256' && secret.kind !== 'recovery-key') {
    throw new Error('This encrypted backup requires its portable Recovery Key file, not a passphrase.');
  }

  const iv = base64ToBytes(header.ivBase64);
  if (iv.byteLength !== 12) {
    throw new Error('Encrypted envelope IV must be exactly 96 bits (12 bytes).');
  }

  const salt = header.kdf === 'PBKDF2-SHA-256' ? base64ToBytes(header.saltBase64 ?? '') : null;
  const { aesKey } = await deriveAesKeyFromSecret(secret, salt, header.iterations);

  try {
    const cipherCopy = new Uint8Array(ciphertextBytes.byteLength);
    cipherCopy.set(ciphertextBytes);
    const ivCopy = new Uint8Array(iv.byteLength);
    ivCopy.set(iv);
    const decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivCopy,
        additionalData: expectedAadBytes,
        tagLength: 128,
      },
      aesKey,
      cipherCopy.buffer
    );
    return { plaintextBytes: new Uint8Array(decryptedBuffer), envelope };
  } catch {
    throw new Error(
      'Decryption authentication failed: wrong passphrase/recovery key or tampered ciphertext. No data was altered.'
    );
  }
}

/**
 * Encrypts a verified full-fidelity ProjectBackupV2 strictly client-side with AES-256-GCM.
 * Zero plaintext titles, prose, notes, or manifest details appear outside the ciphertext.
 */
export async function encryptVerifiedProjectBackup(
  backup: ProjectBackupV2,
  secret: EncryptionSecret,
  options?: { opaqueSnapshotId?: string; iterations?: number }
): Promise<EncryptedBackupEnvelope> {
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(backup));
  return encryptPlaintextBytes(plaintextBytes, secret, options);
}

/**
 * Authenticates, decrypts, and verifies an encrypted project backup envelope end-to-end.
 */
export async function decryptAndVerifyProjectBackup(
  rawOrEnvelope: string | EncryptedBackupEnvelope,
  secret: EncryptionSecret
): Promise<{
  inspection: VerifiedBackupInspectionResult;
  envelope: EncryptedBackupEnvelope;
}> {
  const { plaintextBytes, envelope } = await decryptEnvelopeToBytes(rawOrEnvelope, secret);
  const plaintextJson = new TextDecoder().decode(plaintextBytes);
  const inspection = await inspectAndVerifyBackupPayload(plaintextJson);
  return { inspection, envelope };
}

/**
 * UIC-04 Guided Snapshot Key-Recovery Verification Drill (Step 1):
 * Encrypts a fixed synthetic local fixture using the chosen secret (no real manuscript or network call).
 */
export async function createKeyRecoveryDrillChallenge(
  secret: EncryptionSecret,
  options?: { iterations?: number }
): Promise<EncryptedBackupEnvelope> {
  const payload = JSON.stringify({
    kind: 'pcc-key-recovery-drill',
    version: 1,
    fixture: KEY_RECOVERY_DRILL_FIXTURE_TEXT,
  });
  return encryptPlaintextBytes(new TextEncoder().encode(payload), secret, {
    opaqueSnapshotId: `drill_${buildOpaqueSnapshotId()}`,
    iterations: options?.iterations,
  });
}

/**
 * UIC-04 Guided Snapshot Key-Recovery Verification Drill (Step 2):
 * Independently decrypts the synthetic drill envelope using the user's re-entered passphrase/key file.
 * Strictly distinguishes local cryptographic verification from remote R2 object recovery.
 */
export async function verifyKeyRecoveryDrillChallenge(
  challengeEnvelope: EncryptedBackupEnvelope,
  reenteredSecret: EncryptionSecret
): Promise<KeyRecoveryDrillRecord> {
  const { plaintextBytes, envelope } = await decryptEnvelopeToBytes(challengeEnvelope, reenteredSecret);
  const parsed = JSON.parse(new TextDecoder().decode(plaintextBytes)) as {
    kind?: string;
    version?: number;
    fixture?: string;
  };
  if (parsed.kind !== 'pcc-key-recovery-drill' || parsed.fixture !== KEY_RECOVERY_DRILL_FIXTURE_TEXT) {
    throw new Error('Key recovery drill decrypted unexpected content.');
  }
  return keyRecoveryDrillRecordSchema.parse({
    verified: true,
    verifiedAt: Date.now(),
    keyFingerprint: envelope.header.keyFingerprint,
    kdf: envelope.header.kdf,
    envelopeVersion: 1,
    scopeNotice:
      'Verified local decryption on synthetic fixture only. Does not verify remote cloud storage or restore.',
  });
}
