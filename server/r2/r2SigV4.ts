/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash, createHmac } from 'node:crypto';
import {
  R2_ACCOUNT_ID_REGEX,
  R2_BUCKET_NAME_REGEX,
  R2_OBJECT_KEY_REGEX,
  R2_PREFIX_REGEX,
  type R2Jurisdiction,
  type R2RemoteObjectSummary,
} from '../../shared/recoveryAndR2Types.ts';

export function sha256HexNode(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function encodeS3UriSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Deterministically constructs the official Cloudflare R2 S3-compatible endpoint host.
 * Never accepts arbitrary user-supplied URLs (prevents SSRF).
 */
export function buildPinnedR2Endpoint(
  accountId: string,
  jurisdiction: R2Jurisdiction = 'default'
): { origin: string; host: string } {
  const cleanAccount = accountId.trim().toLowerCase();
  if (!R2_ACCOUNT_ID_REGEX.test(cleanAccount)) {
    throw new Error('Invalid Cloudflare Account ID format (expected 32 hex characters).');
  }
  const host =
    jurisdiction === 'eu'
      ? `${cleanAccount}.eu.r2.cloudflarestorage.com`
      : jurisdiction === 'fedramp'
        ? `${cleanAccount}.fedramp.r2.cloudflarestorage.com`
        : `${cleanAccount}.r2.cloudflarestorage.com`;
  return { origin: `https://${host}`, host };
}

export function validateR2BucketName(bucket: string): string {
  const clean = bucket.trim().toLowerCase();
  if (!R2_BUCKET_NAME_REGEX.test(clean)) {
    throw new Error('Invalid R2 bucket name (must be 3-63 lowercase letters, digits, or hyphens).');
  }
  return clean;
}

export function normalizeR2Prefix(prefix: string): string {
  const clean = prefix.trim().replace(/^\/+/, '');
  if (!clean) return '';
  if (clean.includes('..') || clean.includes('\\') || !R2_PREFIX_REGEX.test(clean)) {
    throw new Error('Invalid R2 object prefix.');
  }
  return clean.endsWith('/') ? clean : `${clean}/`;
}

export function assertR2ObjectKeyInScope(objectKey: string, normalizedPrefix: string): string {
  const cleanKey = objectKey.trim();
  if (
    !cleanKey ||
    cleanKey.startsWith('/') ||
    cleanKey.includes('..') ||
    cleanKey.includes('\\') ||
    !R2_OBJECT_KEY_REGEX.test(cleanKey)
  ) {
    throw new Error('Invalid R2 snapshot object key.');
  }
  if (!cleanKey.endsWith('.pccenc.json')) {
    throw new Error('R2 snapshot object key must end with ".pccenc.json".');
  }
  if (normalizedPrefix && !cleanKey.startsWith(normalizedPrefix)) {
    throw new Error(
      `Refused out-of-scope R2 object key: must reside under configured prefix "${normalizedPrefix}".`
    );
  }
  return cleanKey;
}

export interface SignR2RequestParams {
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  accountId: string;
  jurisdiction: R2Jurisdiction;
  bucket: string;
  objectKey?: string;
  queryParams?: Record<string, string>;
  extraHeaders?: Record<string, string>;
  bodyBytes?: Uint8Array;
  accessKeyId: string;
  secretAccessKey: string;
  now?: Date;
}

export interface SignedR2Request {
  url: string;
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  headers: Record<string, string>;
}

/**
 * Signs a Cloudflare R2 S3-compatible request using AWS Signature Version 4
 * (AWS4-HMAC-SHA256, region="auto", service="s3") with Node native crypto.
 */
export function signR2S3Request(params: SignR2RequestParams): SignedR2Request {
  const { origin, host } = buildPinnedR2Endpoint(params.accountId, params.jurisdiction);
  const bucket = validateR2BucketName(params.bucket);
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const pathParts = [encodeS3UriSegment(bucket)];
  if (params.objectKey) {
    for (const seg of params.objectKey.split('/')) {
      if (seg.length > 0) pathParts.push(encodeS3UriSegment(seg));
    }
  }
  const canonicalUri = `/${pathParts.join('/')}`;

  const queryEntries = Object.entries(params.queryParams ?? {})
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  const canonicalQueryString = queryEntries
    .map(([k, v]) => `${encodeS3UriSegment(k)}=${encodeS3UriSegment(v)}`)
    .join('&');

  const payloadHash = sha256HexNode(params.bodyBytes ?? new Uint8Array(0));

  const headerMap = new Map<string, string>();
  headerMap.set('host', host);
  headerMap.set('x-amz-content-sha256', payloadHash);
  headerMap.set('x-amz-date', amzDate);

  for (const [k, v] of Object.entries(params.extraHeaders ?? {})) {
    const lower = k.toLowerCase().trim();
    if (lower === 'authorization') continue;
    headerMap.set(lower, v.trim().replace(/\s+/g, ' '));
  }

  const sortedHeaders = Array.from(headerMap.entries()).sort(([a], [b]) => a.localeCompare(b));
  const canonicalHeaders = sortedHeaders.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = sortedHeaders.map(([k]) => k).join(';');

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256HexNode(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {};
  for (const [k, v] of sortedHeaders) {
    if (k === 'host') continue;
    outHeaders[k] = v;
  }
  outHeaders.authorization = authorization;

  const url = `${origin}${canonicalUri}${canonicalQueryString ? `?${canonicalQueryString}` : ''}`;
  return {
    url,
    method: params.method,
    headers: outHeaders,
  };
}

function unescapeXmlText(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractTagValue(block: string, tagName: string): string | undefined {
  const regex = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`, 'i');
  const match = regex.exec(block);
  return match ? unescapeXmlText(match[1].trim()) : undefined;
}

export interface ParsedListObjectsV2Result {
  objects: R2RemoteObjectSummary[];
  isTruncated: boolean;
  nextContinuationToken?: string;
}

/**
 * Parses S3 ListObjectsV2 XML safely without external XML parsers or entity expansion.
 */
export function parseListObjectsV2Xml(xml: string): ParsedListObjectsV2Result {
  const objects: R2RemoteObjectSummary[] = [];
  const contentsRegex = /<Contents>([\s\S]*?)<\/Contents>/gi;
  let match: RegExpExecArray | null;
  while ((match = contentsRegex.exec(xml)) !== null) {
    const block = match[1];
    const objectKey = extractTagValue(block, 'Key');
    const sizeRaw = extractTagValue(block, 'Size');
    if (!objectKey) continue;
    const sizeBytes = Number.isFinite(Number(sizeRaw)) ? Math.max(0, Math.trunc(Number(sizeRaw))) : 0;
    const lastModified = extractTagValue(block, 'LastModified');
    const etagRaw = extractTagValue(block, 'ETag');
    const etag = etagRaw ? etagRaw.replace(/^"+|"+$/g, '') : undefined;
    objects.push({
      objectKey,
      sizeBytes,
      ...(lastModified ? { lastModified } : {}),
      ...(etag ? { etag } : {}),
    });
  }

  const truncatedRaw = extractTagValue(xml, 'IsTruncated');
  const isTruncated = truncatedRaw?.toLowerCase() === 'true';
  const nextContinuationToken = extractTagValue(xml, 'NextContinuationToken');

  return {
    objects,
    isTruncated,
    ...(isTruncated && nextContinuationToken ? { nextContinuationToken } : {}),
  };
}
