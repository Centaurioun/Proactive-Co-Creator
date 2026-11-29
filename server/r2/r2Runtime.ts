/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  encryptedBackupEnvelopeSchema,
  type EncryptedBackupEnvelope,
  type R2ConfigureRequest,
  type R2Jurisdiction,
  type R2RemoteObjectSummary,
  type R2RuntimeStatus,
  type R2UploadSnapshotRequest,
} from '../../shared/recoveryAndR2Types.ts';
import {
  assertR2ObjectKeyInScope,
  buildPinnedR2Endpoint,
  normalizeR2Prefix,
  parseListObjectsV2Xml,
  sha256HexNode,
  signR2S3Request,
  validateR2BucketName,
} from './r2SigV4.ts';

const MAX_UPLOAD_BODY_BYTES = 24 * 1024 * 1024; // 24 MiB ciphertext cap
const MAX_DOWNLOAD_BODY_BYTES = 32 * 1024 * 1024;
const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;

export interface R2SessionState {
  enabled: boolean;
  accountId: string;
  jurisdiction: R2Jurisdiction;
  bucket: string;
  prefix: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  explicitConsentAcknowledged: boolean;
}

export class R2AdapterError extends Error {
  readonly statusCode: number;
  readonly category:
    | 'auth'
    | 'permission'
    | 'not-found'
    | 'collision'
    | 'rate-limit'
    | 'network'
    | 'validation'
    | 'unconfigured';

  constructor(
    message: string,
    statusCode: number,
    category: R2AdapterError['category']
  ) {
    super(message);
    this.name = 'R2AdapterError';
    this.statusCode = statusCode;
    this.category = category;
  }
}

export interface R2BackupRuntimeOptions {
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
}

/**
 * Memory-only optional Cloudflare R2 S3-compatible backup adapter runtime.
 * - Strictly OFF by default.
 * - Completely independent from Workers AI embeddings credentials and configuration.
 * - Never handles plaintext manuscripts, titles, or decryption keys (ciphertext-only transport).
 * - Never writes credentials to disk, localStorage, backups, or logs.
 */
export class R2BackupRuntime {
  private readonly fetchImpl: typeof fetch;
  private readonly requestTimeoutMs: number;
  private state: R2SessionState | null = null;
  private configEpoch = 0;
  private lastConnectionCheck: R2RuntimeStatus['lastConnectionCheck'];
  private classAOps = 0;
  private classBOps = 0;
  private uploadedBytes = 0;
  private downloadedBytes = 0;

  constructor(options: R2BackupRuntimeOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  }

  getConfigEpoch(): number {
    return this.configEpoch;
  }

  getStatus(localBoundaryAvailable: boolean): R2RuntimeStatus {
    const s = this.state;
    const hasCreds = Boolean(s?.accessKeyId && s?.secretAccessKey);
    const configured = Boolean(s?.accountId && s?.bucket && hasCreds);
    let endpointHost: string | undefined;
    if (s?.accountId) {
      try {
        endpointHost = buildPinnedR2Endpoint(s.accountId, s.jurisdiction).host;
      } catch {
        endpointHost = undefined;
      }
    }

    return {
      localBoundaryAvailable,
      enabled: Boolean(s?.enabled && configured),
      configured,
      hasSessionCredentials: hasCreds,
      ...(s?.accountId ? { accountFingerprint: sha256HexNode(s.accountId).slice(0, 12) } : {}),
      ...(s?.bucket ? { bucket: s.bucket } : {}),
      ...(s?.jurisdiction ? { jurisdiction: s.jurisdiction } : {}),
      ...(s ? { prefix: s.prefix } : {}),
      ...(endpointHost ? { endpointHost } : {}),
      explicitConsentAcknowledged: Boolean(s?.explicitConsentAcknowledged),
      ...(this.lastConnectionCheck ? { lastConnectionCheck: this.lastConnectionCheck } : {}),
      scopedUsageCounters: {
        classAOps: this.classAOps,
        classBOps: this.classBOps,
        uploadedBytes: this.uploadedBytes,
        downloadedBytes: this.downloadedBytes,
        caveat:
          'Session-scoped PCC request counters only. Cloudflare account-wide billing, free tier eligibility, and other bucket clients are not observed here.',
      },
    };
  }

  configure(input: R2ConfigureRequest): R2RuntimeStatus {
    const bucket = validateR2BucketName(input.bucket);
    const prefix = normalizeR2Prefix(input.prefix);
    buildPinnedR2Endpoint(input.accountId, input.jurisdiction);

    const prev = this.state;
    const accessKeyId = input.accessKeyId ?? prev?.accessKeyId;
    const secretAccessKey = input.secretAccessKey ?? prev?.secretAccessKey;

    if (input.enabled && (!accessKeyId || !secretAccessKey)) {
      throw new R2AdapterError(
        'Bucket-scoped R2 S3 Access Key ID and Secret Access Key are required to enable R2 backups.',
        400,
        'validation'
      );
    }
    if (input.enabled && !input.explicitConsentAcknowledged) {
      throw new R2AdapterError(
        'Explicit consent acknowledging that encrypted snapshots leave this device for your private R2 bucket is required.',
        400,
        'validation'
      );
    }

    this.configEpoch += 1;
    this.state = {
      enabled: input.enabled,
      accountId: input.accountId.trim().toLowerCase(),
      jurisdiction: input.jurisdiction,
      bucket,
      prefix,
      accessKeyId,
      secretAccessKey,
      explicitConsentAcknowledged: input.explicitConsentAcknowledged,
    };
    this.lastConnectionCheck = undefined;
    return this.getStatus(true);
  }

  clearSession(): R2RuntimeStatus {
    this.configEpoch += 1;
    this.state = null;
    this.lastConnectionCheck = undefined;
    return this.getStatus(true);
  }

  private requireConfigured(requireEnabled = true): Required<R2SessionState> {
    if (!this.state || !this.state.accessKeyId || !this.state.secretAccessKey) {
      throw new R2AdapterError(
        'Cloudflare R2 backup is not configured for this session.',
        400,
        'unconfigured'
      );
    }
    if (requireEnabled && !this.state.enabled) {
      throw new R2AdapterError(
        'Cloudflare R2 backup is currently disabled. Enable it explicitly in Safety & Backup first.',
        400,
        'unconfigured'
      );
    }
    return this.state as Required<R2SessionState>;
  }

  private async executeSignedRequest(params: {
    method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
    objectKey?: string;
    queryParams?: Record<string, string>;
    extraHeaders?: Record<string, string>;
    bodyBytes?: Uint8Array;
    requireEnabled?: boolean;
    signal?: AbortSignal;
  }): Promise<Response> {
    const epochBefore = this.configEpoch;
    const cfg = this.requireConfigured(params.requireEnabled ?? true);
    const signed = signR2S3Request({
      method: params.method,
      accountId: cfg.accountId,
      jurisdiction: cfg.jurisdiction,
      bucket: cfg.bucket,
      objectKey: params.objectKey,
      queryParams: params.queryParams,
      extraHeaders: params.extraHeaders,
      bodyBytes: params.bodyBytes,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('R2 request timed out')), this.requestTimeoutMs);
    const onExternalAbort = () => controller.abort(params.signal?.reason);
    if (params.signal) {
      if (params.signal.aborted) {
        clearTimeout(timer);
        throw new R2AdapterError('R2 request cancelled before transport.', 499, 'network');
      }
      params.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const init: RequestInit = {
        method: signed.method,
        headers: signed.headers,
        redirect: 'error',
        signal: controller.signal,
        ...(params.bodyBytes
          ? { body: Buffer.from(params.bodyBytes) }
          : {}),
      };
      const response = await this.fetchImpl(signed.url, init);
      if (this.configEpoch !== epochBefore) {
        throw new R2AdapterError(
          'R2 configuration or session changed while request was in flight; stale response discarded.',
          409,
          'collision'
        );
      }
      return response;
    } catch (err) {
      if (err instanceof R2AdapterError) {
        throw err;
      }
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'R2 request timed out or was cancelled.'
          : 'Could not reach Cloudflare R2 endpoint (network or TLS failure).';
      throw new R2AdapterError(msg, 502, 'network');
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  private classifyHttpError(status: number, operation: string): R2AdapterError {
    if (status === 401) {
      return new R2AdapterError(
        `R2 ${operation} rejected (401 Unauthorized). Check your bucket-scoped S3 Access Key ID and Secret Access Key.`,
        401,
        'auth'
      );
    }
    if (status === 403) {
      return new R2AdapterError(
        `R2 ${operation} denied (403 Forbidden). Verify bucket name, jurisdiction, and object read/write token permissions.`,
        403,
        'permission'
      );
    }
    if (status === 404) {
      return new R2AdapterError(
        `R2 ${operation} target not found (404). Verify the bucket or snapshot key exists.`,
        404,
        'not-found'
      );
    }
    if (status === 409 || status === 412) {
      return new R2AdapterError(
        `R2 ${operation} refused due to conditional precondition conflict (${status}). Existing snapshot was NOT overwritten.`,
        412,
        'collision'
      );
    }
    if (status === 429) {
      return new R2AdapterError(
        `R2 ${operation} rate-limited (429). Wait before retrying manually.`,
        429,
        'rate-limit'
      );
    }
    return new R2AdapterError(
      `R2 ${operation} failed with upstream HTTP status ${status}.`,
      502,
      'network'
    );
  }

  /**
   * Explicit bounded metadata/list connectivity test against configured bucket & prefix.
   * Explicitly does not claim upload or restore proof.
   */
  async testConnection(signal?: AbortSignal): Promise<NonNullable<R2RuntimeStatus['lastConnectionCheck']>> {
    let cfg: Required<R2SessionState>;
    try {
      cfg = this.requireConfigured(false);
    } catch (err) {
      const check: NonNullable<R2RuntimeStatus['lastConnectionCheck']> = {
        ok: false,
        checkedAt: Date.now(),
        category: 'unconfigured',
        message: err instanceof Error ? err.message : 'R2 is not configured.',
      };
      this.lastConnectionCheck = check;
      return check;
    }

    try {
      this.classAOps += 1;
      const res = await this.executeSignedRequest({
        method: 'GET',
        queryParams: {
          'list-type': '2',
          'max-keys': '1',
          ...(cfg.prefix ? { prefix: cfg.prefix } : {}),
        },
        requireEnabled: false,
        signal,
      });

      if (!res.ok) {
        const classified = this.classifyHttpError(res.status, 'connection check');
        const category =
          classified.category === 'auth' ||
          classified.category === 'permission' ||
          classified.category === 'not-found'
            ? classified.category
            : 'network';
        const check: NonNullable<R2RuntimeStatus['lastConnectionCheck']> = {
          ok: false,
          checkedAt: Date.now(),
          category,
          message: classified.message,
        };
        this.lastConnectionCheck = check;
        return check;
      }

      const check: NonNullable<R2RuntimeStatus['lastConnectionCheck']> = {
        ok: true,
        checkedAt: Date.now(),
        category: 'ok',
        message: `Scoped ListObjectsV2 succeeded on bucket "${cfg.bucket}" (${cfg.prefix || 'root'}). Metadata connectivity only — does not verify upload or restore.`,
      };
      this.lastConnectionCheck = check;
      return check;
    } catch (err) {
      const check: NonNullable<R2RuntimeStatus['lastConnectionCheck']> = {
        ok: false,
        checkedAt: Date.now(),
        category: 'network',
        message: err instanceof Error ? err.message : 'R2 connection check failed.',
      };
      this.lastConnectionCheck = check;
      return check;
    }
  }

  /**
   * Conditional PutObject (If-None-Match: *) uploading ONLY opaque client-encrypted ciphertext.
   * Fails closed on 412 collision — never overwrites an existing remote snapshot.
   */
  async uploadEncryptedSnapshot(
    input: R2UploadSnapshotRequest,
    signal?: AbortSignal
  ): Promise<{
    objectKey: string;
    etag?: string;
    uploadedBytes: number;
    ciphertextSha256: string;
  }> {
    const cfg = this.requireConfigured(true);
    let objectKey: string;
    try {
      objectKey = assertR2ObjectKeyInScope(input.objectKey, cfg.prefix);
    } catch (err) {
      throw new R2AdapterError(err instanceof Error ? err.message : 'Object key out of scope.', 400, 'validation');
    }
    const envelope = encryptedBackupEnvelopeSchema.parse(input.envelope);

    // Independently verify base64 ciphertext digest before touching network
    const rawCipher = Buffer.from(envelope.ciphertextBase64, 'base64');
    if (
      rawCipher.byteLength !== envelope.ciphertextBytes ||
      sha256HexNode(rawCipher) !== envelope.ciphertextSha256
    ) {
      throw new R2AdapterError(
        'Refused upload: encrypted envelope ciphertext digest or byte length does not match header.',
        400,
        'validation'
      );
    }

    const bodyBytes = new TextEncoder().encode(JSON.stringify(envelope));
    if (bodyBytes.byteLength > MAX_UPLOAD_BODY_BYTES) {
      throw new R2AdapterError(
        `Encrypted snapshot (${bodyBytes.byteLength} bytes) exceeds the ${MAX_UPLOAD_BODY_BYTES} byte upload limit.`,
        413,
        'validation'
      );
    }

    this.classAOps += 1;
    const res = await this.executeSignedRequest({
      method: 'PUT',
      objectKey,
      extraHeaders: {
        'content-type': 'application/octet-stream',
        'if-none-match': '*',
      },
      bodyBytes,
      signal,
    });

    if (!res.ok) {
      throw this.classifyHttpError(res.status, 'conditional PutObject');
    }

    this.uploadedBytes += bodyBytes.byteLength;
    const etagRaw = res.headers.get('etag');
    const etag = etagRaw ? etagRaw.replace(/^"+|"+$/g, '') : undefined;
    return {
      objectKey,
      ...(etag ? { etag } : {}),
      uploadedBytes: bodyBytes.byteLength,
      ciphertextSha256: envelope.ciphertextSha256,
    };
  }

  async headSnapshot(
    rawObjectKey: string,
    signal?: AbortSignal
  ): Promise<{ exists: boolean; sizeBytes?: number; etag?: string; lastModified?: string }> {
    const cfg = this.requireConfigured(true);
    let objectKey: string;
    try {
      objectKey = assertR2ObjectKeyInScope(rawObjectKey, cfg.prefix);
    } catch (err) {
      throw new R2AdapterError(err instanceof Error ? err.message : 'Object key out of scope.', 400, 'validation');
    }

    this.classBOps += 1;
    const res = await this.executeSignedRequest({
      method: 'HEAD',
      objectKey,
      signal,
    });

    if (res.status === 404) return { exists: false };
    if (!res.ok) throw this.classifyHttpError(res.status, 'HeadObject');

    const lenRaw = res.headers.get('content-length');
    const sizeBytes = lenRaw && Number.isFinite(Number(lenRaw)) ? Math.max(0, Math.trunc(Number(lenRaw))) : undefined;
    const etagRaw = res.headers.get('etag');
    const etag = etagRaw ? etagRaw.replace(/^"+|"+$/g, '') : undefined;
    const lastModified = res.headers.get('last-modified') ?? undefined;
    return {
      exists: true,
      ...(sizeBytes !== undefined ? { sizeBytes } : {}),
      ...(etag ? { etag } : {}),
      ...(lastModified ? { lastModified } : {}),
    };
  }

  async listSnapshots(
    params: { continuationToken?: string; maxKeys?: number } = {},
    signal?: AbortSignal
  ): Promise<{
    objects: R2RemoteObjectSummary[];
    isTruncated: boolean;
    nextContinuationToken?: string;
    prefix: string;
  }> {
    const cfg = this.requireConfigured(true);
    const maxKeys = Math.max(1, Math.min(100, Math.trunc(params.maxKeys ?? 50)));

    this.classAOps += 1;
    const res = await this.executeSignedRequest({
      method: 'GET',
      queryParams: {
        'list-type': '2',
        'max-keys': String(maxKeys),
        ...(cfg.prefix ? { prefix: cfg.prefix } : {}),
        ...(params.continuationToken ? { 'continuation-token': params.continuationToken } : {}),
      },
      signal,
    });

    if (!res.ok) throw this.classifyHttpError(res.status, 'ListObjectsV2');
    const xml = await res.text();
    const parsed = parseListObjectsV2Xml(xml);
    // Filter strictly to snapshots matching our prefix and .pccenc.json suffix
    const scopedObjects = parsed.objects.filter(
      (obj) =>
        obj.objectKey.endsWith('.pccenc.json') &&
        (!cfg.prefix || obj.objectKey.startsWith(cfg.prefix))
    );
    return {
      objects: scopedObjects,
      isTruncated: parsed.isTruncated,
      ...(parsed.nextContinuationToken ? { nextContinuationToken: parsed.nextContinuationToken } : {}),
      prefix: cfg.prefix,
    };
  }

  async downloadSnapshot(
    rawObjectKey: string,
    signal?: AbortSignal
  ): Promise<{ objectKey: string; envelope: EncryptedBackupEnvelope; downloadedBytes: number }> {
    const cfg = this.requireConfigured(true);
    let objectKey: string;
    try {
      objectKey = assertR2ObjectKeyInScope(rawObjectKey, cfg.prefix);
    } catch (err) {
      throw new R2AdapterError(err instanceof Error ? err.message : 'Object key out of scope.', 400, 'validation');
    }

    this.classBOps += 1;
    const res = await this.executeSignedRequest({
      method: 'GET',
      objectKey,
      signal,
    });

    if (!res.ok) throw this.classifyHttpError(res.status, 'GetObject');
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength > MAX_DOWNLOAD_BODY_BYTES) {
      throw new R2AdapterError(
        'Downloaded snapshot exceeds maximum safe envelope size limit.',
        413,
        'validation'
      );
    }

    this.downloadedBytes += arrayBuf.byteLength;
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(arrayBuf));
    } catch {
      throw new R2AdapterError('Downloaded R2 object is not valid encrypted envelope JSON.', 502, 'validation');
    }

    const envelope = encryptedBackupEnvelopeSchema.parse(parsed);
    return {
      objectKey,
      envelope,
      downloadedBytes: arrayBuf.byteLength,
    };
  }

  async deleteSnapshot(
    rawObjectKey: string,
    signal?: AbortSignal
  ): Promise<{ objectKey: string; deleted: true }> {
    const cfg = this.requireConfigured(true);
    let objectKey: string;
    try {
      objectKey = assertR2ObjectKeyInScope(rawObjectKey, cfg.prefix);
    } catch (err) {
      throw new R2AdapterError(err instanceof Error ? err.message : 'Object key out of scope.', 400, 'validation');
    }

    const res = await this.executeSignedRequest({
      method: 'DELETE',
      objectKey,
      signal,
    });

    if (!res.ok && res.status !== 204) {
      throw this.classifyHttpError(res.status, 'DeleteObject');
    }

    return { objectKey, deleted: true };
  }
}

export const defaultR2BackupRuntime = new R2BackupRuntime();
