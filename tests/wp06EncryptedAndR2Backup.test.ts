/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createSaltLedgerSampleProject } from '../lib/narrative/sample/saltLedgerSample.ts';
import { createFullFidelityBackup } from '../lib/narrative/recovery/fullFidelityRecovery.ts';
import {
  createKeyRecoveryDrillChallenge,
  decryptAndVerifyProjectBackup,
  encryptVerifiedProjectBackup,
  generatePortableRecoveryKey,
  parseRecoveryKeyFile,
  verifyKeyRecoveryDrillChallenge,
} from '../lib/narrative/recovery/encryptedSnapshot.ts';
import {
  assertR2ObjectKeyInScope,
  buildPinnedR2Endpoint,
  parseListObjectsV2Xml,
  validateR2BucketName,
} from '../server/r2/r2SigV4.ts';
import { R2BackupRuntime } from '../server/r2/r2Runtime.ts';
import {
  planR2ManualRetention,
  pushVersionedEncryptedR2Snapshot,
  reconcileUncertainR2Receipt,
  downloadAndVerifyRemoteR2Snapshot,
} from '../lib/narrative/recovery/r2SnapshotClient.ts';
import {
  filterOperationsForReaderScope,
  persistOperationCenterHistory,
  restoreOperationCenterHistoryOnLaunch,
  type OperationActivityRecord,
} from '../lib/controller/useOperationActivity.ts';
import { createApp } from '../server.ts';

function createFakeR2ServerFetch() {
  const objects = new Map<string, { body: string; etag: string; lastModified: string }>();
  const wireLog: Array<{ method: string; url: string; body?: string }> = [];

  const fetchImpl: typeof fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr);
    const method = (init?.method ?? 'GET').toUpperCase();
    const bodyText =
      typeof init?.body === 'string'
        ? init.body
        : init?.body instanceof Uint8Array
          ? Buffer.from(init.body).toString('utf8')
          : undefined;
    wireLog.push({ method, url: urlStr, body: bodyText });

    // Require SigV4 Authorization header on every R2 request
    const headersObj = new Headers(init?.headers);
    const auth = headersObj.get('authorization') ?? '';
    if (!auth.startsWith('AWS4-HMAC-SHA256 ')) {
      return new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 });
    }

    // Path format: /<bucket> or /<bucket>/<key>
    const parts = url.pathname.replace(/^\/+/, '').split('/');
    const key = parts.slice(1).map(decodeURIComponent).join('/');

    if (method === 'GET' && url.searchParams.get('list-type') === '2') {
      const prefix = url.searchParams.get('prefix') ?? '';
      const maxKeys = Number(url.searchParams.get('max-keys') ?? '100');
      const matching = [...objects.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .slice(0, maxKeys);
      const contentsXml = matching
        .map(
          ([k, v]) =>
            `<Contents><Key>${k}</Key><LastModified>${v.lastModified}</LastModified><ETag>${v.etag}</ETag><Size>${Buffer.byteLength(v.body, 'utf8')}</Size></Contents>`
        )
        .join('');
      const xml = `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><IsTruncated>false</IsTruncated>${contentsXml}</ListBucketResult>`;
      return new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    }

    if (method === 'PUT') {
      const ifNoneMatch = headersObj.get('if-none-match');
      if (ifNoneMatch === '*' && objects.has(key)) {
        return new Response('<Error><Code>PreconditionFailed</Code></Error>', { status: 412 });
      }
      const etag = `"etag-${objects.size + 1}"`;
      objects.set(key, {
        body: bodyText ?? '',
        etag,
        lastModified: new Date().toISOString(),
      });
      return new Response('', { status: 200, headers: { ETag: etag } });
    }

    if (method === 'HEAD') {
      const found = objects.get(key);
      if (!found) return new Response('', { status: 404 });
      return new Response('', {
        status: 200,
        headers: {
          ETag: found.etag,
          'Content-Length': String(Buffer.byteLength(found.body, 'utf8')),
          'Last-Modified': found.lastModified,
        },
      });
    }

    if (method === 'GET') {
      const found = objects.get(key);
      if (!found) return new Response('<Error><Code>NoSuchKey</Code></Error>', { status: 404 });
      return new Response(found.body, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (method === 'DELETE') {
      objects.delete(key);
      return new Response(null, { status: 204 });
    }

    return new Response('Unsupported', { status: 400 });
  };

  return { fetchImpl, objects, wireLog };
}

test('E5: AES-256-GCM passphrase & raw recovery key roundtrip, unique IV/salt, tamper rejection, and UIC-04 drill', async () => {
  const sample = await createSaltLedgerSampleProject();
  const backupV2 = await createFullFidelityBackup(sample, 'Encrypted test');

  // 1. Passphrase roundtrip
  const secretPass = { kind: 'passphrase' as const, passphrase: 'strong-passphrase-salt-ledger-1954' };
  const env1 = await encryptVerifiedProjectBackup(backupV2, secretPass);
  const env2 = await encryptVerifiedProjectBackup(backupV2, secretPass);

  // Unique IV and salt per snapshot
  assert.notEqual(env1.header.ivBase64, env2.header.ivBase64);
  assert.notEqual(env1.header.saltBase64, env2.header.saltBase64);
  assert.notEqual(env1.header.opaqueSnapshotId, env2.header.opaqueSnapshotId);

  // Zero plaintext prose or project title leaked in encrypted envelope JSON
  const serializedEnv1 = JSON.stringify(env1);
  assert.equal(serializedEnv1.includes('The Salt Ledger'), false);
  assert.equal(serializedEnv1.includes('Tuz Defteri'), false);
  assert.equal(serializedEnv1.includes('Fresnel'), false);

  const decrypted = await decryptAndVerifyProjectBackup(serializedEnv1, secretPass);
  assert.equal(decrypted.inspection.project.id, sample.id);
  assert.equal(decrypted.inspection.formatVersion, 2);
  assert.equal(decrypted.inspection.sha256, backupV2.sha256);

  // Wrong passphrase fails closed
  await assert.rejects(
    () => decryptAndVerifyProjectBackup(serializedEnv1, { kind: 'passphrase', passphrase: 'wrong-passphrase-salt-ledger-1954' }),
    /decrypt|passphrase|key/i
  );

  // AAD / header tamper fails closed
  const tamperedHeader = {
    ...env1,
    header: { ...env1.header, opaqueSnapshotId: 'tampered_snapshot_id_123456' },
  };
  await assert.rejects(() => decryptAndVerifyProjectBackup(tamperedHeader, secretPass));

  // Ciphertext digest tamper fails closed
  const tamperedDigest = { ...env1, ciphertextSha256: 'f'.repeat(64) };
  await assert.rejects(() => decryptAndVerifyProjectBackup(tamperedDigest, secretPass), /checksum|integrity|SHA-256/i);

  // Short passphrase rejected
  await assert.rejects(
    () => encryptVerifiedProjectBackup(backupV2, { kind: 'passphrase', passphrase: 'short' }),
    /at least 12/i
  );

  // 2. Portable 256-bit Recovery Key roundtrip
  const rawKey = await generatePortableRecoveryKey();
  const parsedKey = await parseRecoveryKeyFile(JSON.stringify(rawKey));
  assert.equal(parsedKey.keyFingerprint, rawKey.keyFingerprint);

  const envRaw = await encryptVerifiedProjectBackup(backupV2, { kind: 'recovery-key', keyFile: parsedKey });
  const decRaw = await decryptAndVerifyProjectBackup(envRaw, { kind: 'recovery-key', keyFile: parsedKey });
  assert.equal(decRaw.inspection.project.name, sample.name);

  // 3. UIC-04 synthetic Key Recovery Drill
  const challenge = await createKeyRecoveryDrillChallenge(secretPass);
  const drillPassed = await verifyKeyRecoveryDrillChallenge(challenge, secretPass);
  assert.equal(drillPassed.verified, true);
  assert.equal(drillPassed.kdf, 'PBKDF2-SHA-256');
  await assert.rejects(() =>
    verifyKeyRecoveryDrillChallenge(challenge, { kind: 'passphrase', passphrase: 'incorrect-drill-passphrase' })
  );
});

test('E6: SigV4 endpoint pinning (SSRF defense), bucket/prefix scope enforcement, and ListObjectsV2 XML parsing', () => {
  const validAccount = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
  assert.equal(
    buildPinnedR2Endpoint(validAccount, 'default').origin,
    `https://${validAccount}.r2.cloudflarestorage.com`
  );
  assert.equal(
    buildPinnedR2Endpoint(validAccount, 'eu').origin,
    `https://${validAccount}.eu.r2.cloudflarestorage.com`
  );
  assert.throws(() => buildPinnedR2Endpoint('127.0.0.1:8080', 'default'));
  assert.throws(() => buildPinnedR2Endpoint('evil.example.com#', 'default'));

  assert.doesNotThrow(() => validateR2BucketName('my-pcc-backups-01'));
  assert.throws(() => validateR2BucketName('INVALID_BUCKET'));

  assert.doesNotThrow(() =>
    assertR2ObjectKeyInScope('pcc-backups/2026/11/snap_1.pccenc.json', 'pcc-backups/')
  );
  assert.throws(() => assertR2ObjectKeyInScope('pcc-backups/../other.pccenc.json', 'pcc-backups/'));
  assert.throws(() => assertR2ObjectKeyInScope('other-prefix/snap_1.pccenc.json', 'pcc-backups/'));
  assert.throws(() => assertR2ObjectKeyInScope('pcc-backups/plaintext.json', 'pcc-backups/'));

  const parsed = parseListObjectsV2Xml(
    `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>tok123</NextContinuationToken><Contents><Key>pcc-backups/a.pccenc.json</Key><Size>512</Size><ETag>"abc"</ETag></Contents></ListBucketResult>`
  );
  assert.equal(parsed.isTruncated, true);
  assert.equal(parsed.nextContinuationToken, 'tok123');
  assert.equal(parsed.objects.length, 1);
  assert.equal(parsed.objects[0].objectKey, 'pcc-backups/a.pccenc.json');
  assert.equal(parsed.objects[0].sizeBytes, 512);
});

test('E6: Real Express /api/backup/r2/* lifecycle with synthetic fake R2 transport (zero plaintext/secret leakage, 412 collision, HEAD reconcile, scoped delete)', async () => {
  const fakeR2 = createFakeR2ServerFetch();
  const runtime = new R2BackupRuntime({ fetchImpl: fakeR2.fetchImpl });
  const app = createApp({
    r2BackupRouterOptions: {
      runtime,
      bypassLoopbackGuardForTests: true,
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const localFetch: typeof fetch = (input, init) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const target = raw.startsWith('/') ? `${baseUrl}${raw}` : raw;
    return fetch(target, init);
  };

  try {
    // 1. Default status is strictly OFF
    const statusRes = await localFetch('/api/backup/r2/status');
    assert.equal(statusRes.status, 200);
    const initialStatus = await statusRes.json();
    assert.equal(initialStatus.enabled, false);
    assert.equal(initialStatus.configured, false);

    // 2. Configure memory-only R2 session
    const secretAccessKey = 'super-secret-r2-key-never-echoed-9876543210';
    const configRes = await localFetch('/api/backup/r2/configure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        accountId: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
        jurisdiction: 'default',
        bucket: 'pcc-synthetic-bucket',
        prefix: 'pcc-backups/',
        accessKeyId: 'AKIA_SYNTHETIC_KEY_ID',
        secretAccessKey,
        explicitConsentAcknowledged: true,
      }),
    });
    assert.equal(configRes.status, 200);
    const configuredStatus = await configRes.json();
    assert.equal(configuredStatus.configured, true);
    assert.equal(JSON.stringify(configuredStatus).includes(secretAccessKey), false);
    assert.equal(JSON.stringify(configuredStatus).includes('AKIA_SYNTHETIC_KEY_ID'), false);

    // 3. Test Connection (metadata-only)
    const testRes = await localFetch('/api/backup/r2/test', { method: 'POST' });
    assert.equal(testRes.status, 200);
    const testPayload = await testRes.json();
    assert.equal(testPayload.ok, true);

    // 4. Push versioned encrypted snapshot via client coordinator
    const sample = await createSaltLedgerSampleProject();
    const durableSample = { ...sample, persistedRevision: sample.revision };
    const secretPass = { kind: 'passphrase' as const, passphrase: 'r2-end-to-end-test-passphrase-2026' };

    const pushed = await pushVersionedEncryptedR2Snapshot({
      project: durableSample,
      secret: secretPass,
      r2Status: configuredStatus,
      fetchImpl: localFetch,
    });
    assert.equal(pushed.receipt.status, 'uploaded');
    assert.ok(pushed.receipt.objectKey.startsWith('pcc-backups/'));
    assert.ok(pushed.receipt.objectKey.endsWith('.pccenc.json'));

    // Verify wire body contained ZERO plaintext title or prose or secrets
    const putWire = fakeR2.wireLog.find((entry) => entry.method === 'PUT');
    assert.ok(putWire?.body);
    assert.equal(putWire!.body!.includes('The Salt Ledger'), false);
    assert.equal(putWire!.body!.includes('Fresnel'), false);
    assert.equal(putWire!.body!.includes(secretAccessKey), false);

    // 5. Conditional PutObject collision -> 412 fail closed
    const dupRes = await localFetch('/api/backup/r2/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        objectKey: pushed.receipt.objectKey,
        envelope: pushed.envelope,
        clientRequestId: 'req_duplicate_collision_test',
      }),
    });
    assert.equal(dupRes.status, 412); // exact upstream 412 Precondition Failed preserved

    // 6. HEAD reconciliation for uncertain receipt (exists vs missing)
    const reconciledExists = await reconcileUncertainR2Receipt(
      { ...pushed.receipt, status: 'uncertain' },
      undefined,
      localFetch
    );
    assert.equal(reconciledExists.status, 'uploaded');

    const reconciledMissing = await reconcileUncertainR2Receipt(
      {
        ...pushed.receipt,
        status: 'uncertain',
        objectKey: 'pcc-backups/nonexistent-object.pccenc.json',
      },
      undefined,
      localFetch
    );
    assert.equal(reconciledMissing.status, 'failed');

    // 7. Download, verify SHA-256, and decrypt locally
    const downloaded = await downloadAndVerifyRemoteR2Snapshot({
      objectKey: pushed.receipt.objectKey,
      secret: secretPass,
      fetchImpl: localFetch,
    });
    assert.equal(downloaded.inspection.project.id, sample.id);
    assert.equal(downloaded.inspection.formatVersion, 2);
    assert.ok(downloaded.inspection.sha256.length === 64);

    // 8. Scoped delete rejects out-of-prefix key and deletes valid scoped key
    const badDelete = await localFetch('/api/backup/r2/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ objectKey: 'outside-prefix/evil.pccenc.json' }),
    });
    assert.equal(badDelete.status, 400);

    const goodDelete = await localFetch('/api/backup/r2/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ objectKey: pushed.receipt.objectKey }),
    });
    assert.equal(goodDelete.status, 200);
    assert.equal(fakeR2.objects.size, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('E7: Manual R2 retention planner protects pinned, newest verified, and unknown/other-device objects', () => {
  const baseReceipt = {
    projectId: 'proj_1',
    projectName: 'Harbor',
    baseSnapshotDigest: 'd'.repeat(64),
    opaqueSnapshotId: 'snap',
    bucketFingerprint: 'acct:bucket',
    ciphertextSha256: 'c'.repeat(64),
    ciphertextBytes: 1024,
    keyFingerprint: 'k'.repeat(16),
  };

  const plan = planR2ManualRetention({
    configuredPrefix: 'pcc-backups/',
    keepCount: 1,
    remoteObjects: [
      { objectKey: 'pcc-backups/snap-3-newest.pccenc.json', sizeBytes: 1000 },
      { objectKey: 'pcc-backups/snap-2-pinned.pccenc.json', sizeBytes: 1000 },
      { objectKey: 'pcc-backups/snap-1-old.pccenc.json', sizeBytes: 1000 },
      { objectKey: 'pcc-backups/other-device-unknown.pccenc.json', sizeBytes: 1000 },
      { objectKey: 'unrelated/foreign.pccenc.json', sizeBytes: 1000 },
    ],
    receipts: [
      {
        ...baseReceipt,
        id: 'r3',
        revision: 3,
        objectKey: 'pcc-backups/snap-3-newest.pccenc.json',
        createdAt: 3000,
        status: 'verified-download',
        pinned: false,
      },
      {
        ...baseReceipt,
        id: 'r2',
        revision: 2,
        objectKey: 'pcc-backups/snap-2-pinned.pccenc.json',
        createdAt: 2000,
        status: 'uploaded',
        pinned: true,
      },
      {
        ...baseReceipt,
        id: 'r1',
        revision: 1,
        objectKey: 'pcc-backups/snap-1-old.pccenc.json',
        createdAt: 1000,
        status: 'uploaded',
        pinned: false,
      },
    ],
  });

  assert.deepEqual(
    plan.candidates.map((c) => c.objectKey),
    ['pcc-backups/snap-1-old.pccenc.json']
  );
  assert.equal(plan.protectedKeys.length, 4);
  assert.equal(plan.totalReclaimableBytes, 1000);
});

test('E7: Unified Operation Center converts interrupted/uncertain ops on reload and filters Reader Mode', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  const liveOps: OperationActivityRecord[] = [
    {
      id: 'op_r2_1',
      projectId: 'p1',
      revision: 4,
      label: 'R2 Push',
      category: 'r2',
      phase: 'running',
      cancellable: true,
      startedAt: 1000,
      updatedAt: 2000,
    },
    {
      id: 'op_ai_1',
      projectId: 'p1',
      revision: 4,
      label: 'Story Analysis',
      category: 'ai',
      phase: 'running',
      cancellable: true,
      startedAt: 1000,
      updatedAt: 2000,
    },
  ];

  persistOperationCenterHistory(liveOps, storage);
  const restored = restoreOperationCenterHistoryOnLaunch(storage);
  assert.equal(restored.length, 2);
  const r2Restored = restored.find((o) => o.id === 'op_r2_1');
  const aiRestored = restored.find((o) => o.id === 'op_ai_1');
  assert.equal(r2Restored?.phase, 'uncertain');
  assert.ok(r2Restored?.detail?.includes('HEAD'));
  assert.equal(aiRestored?.phase, 'interrupted');

  // Reader Mode hides author-only backup/R2 operations
  const filteredReader = filterOperationsForReaderScope(restored, true);
  assert.equal(filteredReader.some((o) => o.id === 'op_r2_1'), false);
});

test('E6 security: R2 routes enforce same-origin loopback guard (403 on cross-origin/missing Origin POST, isLocalBackend:false on cross-origin GET)', async () => {
  const fakeR2 = createFakeR2ServerFetch();
  const runtime = new R2BackupRuntime({ fetchImpl: fakeR2.fetchImpl });
  const app = createApp({
    r2BackupRouterOptions: {
      runtime,
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const crossOriginStatus = await fetch(`${baseUrl}/api/backup/r2/status`, {
      headers: { origin: 'https://evil.example.com' },
    });
    assert.equal(crossOriginStatus.status, 200);
    const statusJson = (await crossOriginStatus.json()) as { localBoundaryAvailable: boolean };
    assert.equal(statusJson.localBoundaryAvailable, false);

    const crossOriginPost = await fetch(`${baseUrl}/api/backup/r2/configure`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(crossOriginPost.status, 403);
    const body = (await crossOriginPost.json()) as { error?: { code?: string; message?: string } };
    assert.equal(body.error?.code, 'LOCAL_ONLY');

    const missingOriginPost = await fetch(`${baseUrl}/api/backup/r2/configure`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(missingOriginPost.status, 403);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
