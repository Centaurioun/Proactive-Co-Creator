import {
  EmbeddingBatchRequest,
  EmbeddingBatchResponse,
  EmbeddingNamespaceDescriptor,
  EmbeddingProviderId,
} from '../../../shared/embeddingSchema';
import {
  NarrativeChunkRecord,
  NarrativeChunkSourceKind,
  NarrativeMemoryIndexSnapshot,
} from '../../../shared/narrativeMemoryTypes';
import { NARRATIVE_VECTOR_STORE } from '../../storage/constants';
import { getDb } from '../../storage/indexedDbOperations';
import { getDeletedProjectIds } from '../../storage/tombstoneRegistry';

export interface StoredChunkVectorRecord {
  /** Primary key: `${projectId}::${namespace.namespaceKey}::${chunkDigest}` */
  id: string;
  projectId: string;
  projectRevision: number;
  sourceKind: NarrativeChunkSourceKind;
  sourceId: string;
  sectionId: string;
  chunkId: string;
  chunkDigest: string;
  namespace: EmbeddingNamespaceDescriptor;
  credentialEpoch: number;
  vector: number[];
  updatedAt: number;
}

export interface VectorNamespaceSummary {
  namespace: EmbeddingNamespaceDescriptor;
  vectorCount: number;
  lastUpdatedAt: number;
}

export interface SemanticIndexingJobCheckpoint {
  jobKey: string;
  projectId: string;
  projectRevision: number;
  sourceDigest: string;
  targetNamespaceKeys: string[];
  completedChunkDigestsByNamespace: Record<string, string[]>;
  failedChunkIdsByNamespace: Record<string, string[]>;
  attemptCount: number;
  consumedRequests: number;
  lastBatchOffset: number;
  updatedAt: number;
}

export interface SemanticIndexingJobProgress {
  projectId: string;
  projectRevision: number;
  status: 'idle' | 'running' | 'completed' | 'cancelled' | 'partial' | 'error';
  totalChunks: number;
  completedChunks: number;
  reusedChunks: number;
  failedChunks: number;
  consumedRequests: number;
  activeNamespaces: string[];
  persistenceMode?: 'indexeddb' | 'memory-only';
  attemptCount?: number;
  message?: string;
}

const memoryVectorStore = new Map<string, StoredChunkVectorRecord>();
const queryVectorCache = new Map<string, { vector: number[]; namespace: EmbeddingNamespaceDescriptor; cachedAt: number }>();
const indexingCheckpointStore = new Map<string, SemanticIndexingJobCheckpoint>();
let lastVectorPersistenceMode: 'indexeddb' | 'memory-only' = 'memory-only';

const CHECKPOINT_STORAGE_PREFIX = 'pcc_semantic_index_job_v1::';

export function getVectorPersistenceMode(): 'indexeddb' | 'memory-only' {
  return lastVectorPersistenceMode;
}

function buildIndexingJobKey(
  projectId: string,
  projectRevision: number,
  sourceDigest: string,
  namespaceFingerprint: string
): string {
  return `${projectId}::r${projectRevision}::${sourceDigest}::${namespaceFingerprint}`;
}

export function loadSemanticIndexingJobCheckpoint(
  jobKey: string
): SemanticIndexingJobCheckpoint | null {
  const inMem = indexingCheckpointStore.get(jobKey);
  if (inMem) return inMem;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${CHECKPOINT_STORAGE_PREFIX}${jobKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as SemanticIndexingJobCheckpoint;
        indexingCheckpointStore.set(jobKey, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors in Node or private browsing
  }
  return null;
}

export function saveSemanticIndexingJobCheckpoint(
  checkpoint: SemanticIndexingJobCheckpoint
): void {
  indexingCheckpointStore.set(checkpoint.jobKey, checkpoint);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        `${CHECKPOINT_STORAGE_PREFIX}${checkpoint.jobKey}`,
        JSON.stringify(checkpoint)
      );
    }
  } catch {
    // Ignore localStorage quota/availability errors
  }
}

function isProjectTombstoned(projectId: string): boolean {
  try {
    return getDeletedProjectIds().has(projectId);
  } catch {
    return false;
  }
}

export function buildVectorRecordId(projectId: string, namespaceKey: string, chunkDigest: string): string {
  return `${projectId}::${namespaceKey}::${chunkDigest}`;
}

export async function saveChunkVectorRecords(records: StoredChunkVectorRecord[]): Promise<boolean> {
  if (records.length === 0) return lastVectorPersistenceMode === 'indexeddb';
  const validRecords = records.filter(
    (r) =>
      r.projectId &&
      !isProjectTombstoned(r.projectId) &&
      Array.isArray(r.vector) &&
      r.vector.length > 0 &&
      r.vector.length === r.namespace.dimensions
  );
  if (validRecords.length === 0) return lastVectorPersistenceMode === 'indexeddb';

  for (const rec of validRecords) {
    memoryVectorStore.set(rec.id, rec);
  }

  try {
    const db = await getDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(NARRATIVE_VECTOR_STORE, 'readwrite');
      const store = tx.objectStore(NARRATIVE_VECTOR_STORE);
      for (const rec of validRecords) {
        store.put(rec);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Vector store write aborted'));
    });
    lastVectorPersistenceMode = 'indexeddb';
    return true;
  } catch {
    // Still available in memoryVectorStore in Node test environment; report honestly
    lastVectorPersistenceMode = 'memory-only';
    return false;
  }
}

export async function loadProjectVectorRecords(
  projectId: string,
  namespaceKeyFilter?: string
): Promise<StoredChunkVectorRecord[]> {
  if (!projectId || isProjectTombstoned(projectId)) {
    return [];
  }

  try {
    const db = await getDb();
    const dbRecords = await new Promise<StoredChunkVectorRecord[]>((resolve, reject) => {
      const tx = db.transaction(NARRATIVE_VECTOR_STORE, 'readonly');
      const store = tx.objectStore(NARRATIVE_VECTOR_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredChunkVectorRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    lastVectorPersistenceMode = 'indexeddb';
    for (const rec of dbRecords) {
      if (rec?.id && rec.projectId && !isProjectTombstoned(rec.projectId)) {
        memoryVectorStore.set(rec.id, rec);
      }
    }
  } catch {
    // Fallback to memoryVectorStore
  }

  const out: StoredChunkVectorRecord[] = [];
  for (const rec of memoryVectorStore.values()) {
    if (rec.projectId !== projectId) continue;
    if (namespaceKeyFilter && rec.namespace.namespaceKey !== namespaceKeyFilter) continue;
    out.push(rec);
  }
  return out;
}

export function loadProjectVectorRecordsSync(
  projectId: string,
  namespaceKeyFilter?: string
): StoredChunkVectorRecord[] {
  if (!projectId || isProjectTombstoned(projectId)) {
    return [];
  }
  const out: StoredChunkVectorRecord[] = [];
  for (const rec of memoryVectorStore.values()) {
    if (rec.projectId !== projectId) continue;
    if (namespaceKeyFilter && rec.namespace.namespaceKey !== namespaceKeyFilter) continue;
    out.push(rec);
  }
  return out;
}

export async function listProjectVectorNamespaces(projectId: string): Promise<VectorNamespaceSummary[]> {
  const records = await loadProjectVectorRecords(projectId);
  const byNamespace = new Map<string, VectorNamespaceSummary>();
  for (const rec of records) {
    const key = rec.namespace.namespaceKey;
    const existing = byNamespace.get(key);
    if (!existing) {
      byNamespace.set(key, {
        namespace: rec.namespace,
        vectorCount: 1,
        lastUpdatedAt: rec.updatedAt,
      });
    } else {
      existing.vectorCount += 1;
      if (rec.updatedAt > existing.lastUpdatedAt) {
        existing.lastUpdatedAt = rec.updatedAt;
      }
    }
  }
  return Array.from(byNamespace.values());
}

export async function deleteProjectVectorsByNamespace(
  projectId: string,
  namespaceKey?: string
): Promise<number> {
  let deletedCount = 0;
  for (const [id, rec] of Array.from(memoryVectorStore.entries())) {
    if (rec.projectId === projectId && (!namespaceKey || rec.namespace.namespaceKey === namespaceKey)) {
      memoryVectorStore.delete(id);
      deletedCount += 1;
    }
  }

  for (const key of Array.from(queryVectorCache.keys())) {
    if (key.startsWith(`${projectId}::`) && (!namespaceKey || key.includes(`::${namespaceKey}::`))) {
      queryVectorCache.delete(key);
    }
  }

  for (const [jobKey, cp] of Array.from(indexingCheckpointStore.entries())) {
    if (
      cp.projectId === projectId &&
      (!namespaceKey || cp.targetNamespaceKeys.includes(namespaceKey) || jobKey.includes(namespaceKey))
    ) {
      indexingCheckpointStore.delete(jobKey);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(`${CHECKPOINT_STORAGE_PREFIX}${jobKey}`);
        }
      } catch {
        // Ignore
      }
    }
  }

  try {
    const db = await getDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(NARRATIVE_VECTOR_STORE, 'readwrite');
      const store = tx.objectStore(NARRATIVE_VECTOR_STORE);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as StoredChunkVectorRecord;
          if (val?.projectId === projectId && (!namespaceKey || val.namespace?.namespaceKey === namespaceKey)) {
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Vector delete aborted'));
    });
  } catch {
    // Ignore in Node test environments
  }

  return deletedCount;
}

export function getCachedQueryVector(
  projectId: string,
  namespaceKey: string,
  queryText: string
): { vector: number[]; namespace: EmbeddingNamespaceDescriptor } | null {
  const key = `${projectId}::${namespaceKey}::${queryText.trim().toLowerCase()}`;
  const entry = queryVectorCache.get(key);
  if (!entry) return null;
  return { vector: entry.vector, namespace: entry.namespace };
}

export function setCachedQueryVector(
  projectId: string,
  namespace: EmbeddingNamespaceDescriptor,
  queryText: string,
  vector: number[]
): void {
  const key = `${projectId}::${namespace.namespaceKey}::${queryText.trim().toLowerCase()}`;
  queryVectorCache.set(key, {
    vector,
    namespace,
    cachedAt: Date.now(),
  });
}

export type EmbedBatchDispatcher = (request: EmbeddingBatchRequest) => Promise<EmbeddingBatchResponse>;

/**
 * Resumable, cancellable semantic vector indexing runner.
 * - Reuses existing vectors ONLY when their `chunkDigest` is stored in the exact target `namespaceKey`
 *   with validated vector dimensionality (`rec.vector.length === rec.namespace.dimensions > 0`).
 * - Persists a durable job cursor and attempt ledger keyed to `(projectId, projectRevision, sourceDigest, namespaceKey)`.
 * - Accurately counts validated vs failed chunks per provider/namespace without assuming `batchChunks.length` succeeded.
 * - Never writes stale vectors if `signal.aborted`, project revision, or provider config epoch changes mid-flight.
 */
export async function runResumableSemanticIndexing(params: {
  indexSnapshot: NarrativeMemoryIndexSnapshot;
  dispatchEmbedBatch: EmbedBatchDispatcher;
  providerId?: EmbeddingProviderId;
  /** Optional explicit target namespace Key(s) expected from the active provider configuration */
  expectedNamespaceKeys?: string[];
  /** Optional configuration/credential epoch supplier for mid-flight fencing */
  getCurrentConfigEpoch?: () => string | number;
  batchSize?: number;
  signal?: AbortSignal;
  getCurrentProjectRevision?: () => number;
  onProgress?: (progress: SemanticIndexingJobProgress) => void;
}): Promise<SemanticIndexingJobProgress> {
  const { indexSnapshot, dispatchEmbedBatch } = params;
  const projectId = indexSnapshot.projectId;
  const targetRevision = indexSnapshot.projectRevision;
  const batchSize = Math.max(1, Math.min(24, params.batchSize ?? 12));
  const initialConfigEpoch = params.getCurrentConfigEpoch ? params.getCurrentConfigEpoch() : null;

  const sourceDigest = `${indexSnapshot.manuscriptVersionId}::c${indexSnapshot.chunks.length}`;
  const existingVectors = await loadProjectVectorRecords(projectId);

  // Map validated chunk digests strictly by full namespaceKey
  const validDigestsByNamespace = new Map<string, Set<string>>();
  const namespacesByProvider = new Map<string, Set<string>>();

  for (const rec of existingVectors) {
    if (
      !rec.namespace?.namespaceKey ||
      !Array.isArray(rec.vector) ||
      rec.vector.length === 0 ||
      rec.vector.length !== rec.namespace.dimensions
    ) {
      continue;
    }
    const nsKey = rec.namespace.namespaceKey;
    let digestSet = validDigestsByNamespace.get(nsKey);
    if (!digestSet) {
      digestSet = new Set<string>();
      validDigestsByNamespace.set(nsKey, digestSet);
    }
    digestSet.add(rec.chunkDigest);

    let provNs = namespacesByProvider.get(rec.namespace.providerId);
    if (!provNs) {
      provNs = new Set<string>();
      namespacesByProvider.set(rec.namespace.providerId, provNs);
    }
    provNs.add(nsKey);
  }

  // Determine the exact target namespace keys to check for reuse
  const targetNamespaceKeys: string[] =
    params.expectedNamespaceKeys && params.expectedNamespaceKeys.length > 0
      ? [...params.expectedNamespaceKeys]
      : params.providerId
        ? Array.from(namespacesByProvider.get(params.providerId) ?? [])
        : [];

  const namespaceFingerprint =
    targetNamespaceKeys.length > 0
      ? targetNamespaceKeys.slice().sort().join('|')
      : params.providerId ?? 'auto';
  const jobKey = buildIndexingJobKey(projectId, targetRevision, sourceDigest, namespaceFingerprint);
  const priorCheckpoint = loadSemanticIndexingJobCheckpoint(jobKey);
  const attemptCount = (priorCheckpoint?.attemptCount ?? 0) + 1;

  const chunksToEmbed: NarrativeChunkRecord[] = [];
  let reusedChunks = 0;

  for (const chunk of indexSnapshot.chunks) {
    const isReusedAcrossAllTargetNamespaces =
      targetNamespaceKeys.length > 0 &&
      targetNamespaceKeys.every((nsKey) => validDigestsByNamespace.get(nsKey)?.has(chunk.digest));

    if (isReusedAcrossAllTargetNamespaces) {
      reusedChunks += 1;
      continue;
    }
    chunksToEmbed.push(chunk);
  }

  const activeNamespaceSet = new Set<string>(targetNamespaceKeys);

  const progress: SemanticIndexingJobProgress = {
    projectId,
    projectRevision: targetRevision,
    status: 'running',
    totalChunks: indexSnapshot.chunks.length,
    completedChunks: reusedChunks,
    reusedChunks,
    failedChunks: 0,
    consumedRequests: 0,
    activeNamespaces: Array.from(activeNamespaceSet),
    persistenceMode: lastVectorPersistenceMode,
    attemptCount,
  };

  const completedChunkDigestsByNamespace: Record<string, string[]> = {};
  for (const nsKey of targetNamespaceKeys) {
    completedChunkDigestsByNamespace[nsKey] = Array.from(validDigestsByNamespace.get(nsKey) ?? []);
  }
  const failedChunkIdsByNamespace: Record<string, string[]> = {};

  const persistCheckpoint = (lastBatchOffset: number) => {
    saveSemanticIndexingJobCheckpoint({
      jobKey,
      projectId,
      projectRevision: targetRevision,
      sourceDigest,
      targetNamespaceKeys: Array.from(activeNamespaceSet),
      completedChunkDigestsByNamespace,
      failedChunkIdsByNamespace,
      attemptCount,
      consumedRequests: progress.consumedRequests,
      lastBatchOffset,
      updatedAt: Date.now(),
    });
  };

  params.onProgress?.({ ...progress });

  if (chunksToEmbed.length === 0) {
    progress.status = 'completed';
    progress.message = `All ${indexSnapshot.chunks.length} chunks are already indexed in the active vector namespace (${targetNamespaceKeys.join(', ') || 'exact match'}).`;
    persistCheckpoint(0);
    params.onProgress?.({ ...progress });
    return progress;
  }

  for (let offset = 0; offset < chunksToEmbed.length; offset += batchSize) {
    if (params.signal?.aborted || isProjectTombstoned(projectId)) {
      progress.status = 'cancelled';
      progress.message = `Cancelled after ${progress.completedChunks}/${progress.totalChunks} chunks.`;
      persistCheckpoint(offset);
      params.onProgress?.({ ...progress });
      return progress;
    }

    if (params.getCurrentProjectRevision && params.getCurrentProjectRevision() !== targetRevision) {
      progress.status = 'cancelled';
      progress.message = 'Project revision advanced during indexing; stopped stale semantic indexing job.';
      persistCheckpoint(offset);
      params.onProgress?.({ ...progress });
      return progress;
    }

    if (
      initialConfigEpoch !== null &&
      params.getCurrentConfigEpoch &&
      params.getCurrentConfigEpoch() !== initialConfigEpoch
    ) {
      progress.status = 'cancelled';
      progress.message = 'Embedding provider configuration changed during indexing; stopped stale job.';
      persistCheckpoint(offset);
      params.onProgress?.({ ...progress });
      return progress;
    }

    const batchChunks = chunksToEmbed.slice(offset, offset + batchSize);
    const response = await dispatchEmbedBatch({
      projectId,
      projectRevision: targetRevision,
      taskType: 'passage',
      taskInstruction: 'narrative-passage',
      providerId: params.providerId,
      items: batchChunks.map((c) => ({
        id: c.id,
        chunkDigest: c.digest,
        text: `${c.sectionTitle ? `${c.sectionTitle}\n` : ''}${c.text}`.slice(0, 7500),
      })),
    });

    progress.consumedRequests += 1;

    // Post-dispatch / pre-commit fencing
    if (params.signal?.aborted || isProjectTombstoned(projectId)) {
      progress.status = 'cancelled';
      progress.message = 'Indexing cancelled before vector commit.';
      persistCheckpoint(offset);
      params.onProgress?.({ ...progress });
      return progress;
    }

    if (params.getCurrentProjectRevision && params.getCurrentProjectRevision() !== targetRevision) {
      progress.status = 'cancelled';
      progress.message = 'Project revision advanced while embedding batch was in flight; discarded stale vectors.';
      persistCheckpoint(offset);
      params.onProgress?.({ ...progress });
      return progress;
    }

    if (
      initialConfigEpoch !== null &&
      params.getCurrentConfigEpoch &&
      params.getCurrentConfigEpoch() !== initialConfigEpoch
    ) {
      progress.status = 'cancelled';
      progress.message = 'Embedding provider configuration changed while batch was in flight; discarded stale vectors.';
      persistCheckpoint(offset);
      params.onProgress?.({ ...progress });
      return progress;
    }

    const okResults = response.results.filter((r) => r.status === 'ok' && r.namespace && r.vectors);
    const errorOrFailedResults = response.results.filter((r) => r.status === 'error');
    if (okResults.length === 0) {
      const firstError =
        errorOrFailedResults[0]?.reason ||
        response.results.find((r) => r.status === 'skipped')?.reason ||
        'No eligible embedding provider returned vectors.';
      progress.failedChunks += batchChunks.length;
      progress.status = progress.completedChunks > reusedChunks ? 'partial' : 'error';
      progress.message = firstError;
      persistCheckpoint(offset);
      params.onProgress?.({ ...progress });
      return progress;
    }

    const recordsToSave: StoredChunkVectorRecord[] = [];
    const chunkById = new Map(batchChunks.map((c) => [c.id, c]));
    const validatedChunkIdsByProvider = new Map<string, Set<string>>();

    for (const res of okResults) {
      const ns = res.namespace!;
      activeNamespaceSet.add(ns.namespaceKey);
      if (!completedChunkDigestsByNamespace[ns.namespaceKey]) {
        completedChunkDigestsByNamespace[ns.namespaceKey] = [];
      }
      const validIdsForThisNamespace = new Set<string>();
      validatedChunkIdsByProvider.set(ns.namespaceKey, validIdsForThisNamespace);

      for (const vecEntry of res.vectors!) {
        const chunk = chunkById.get(vecEntry.id);
        if (!chunk) continue;
        if (!Array.isArray(vecEntry.vector) || vecEntry.vector.length !== ns.dimensions || ns.dimensions <= 0) {
          continue;
        }
        validIdsForThisNamespace.add(chunk.id);
        if (!completedChunkDigestsByNamespace[ns.namespaceKey].includes(chunk.digest)) {
          completedChunkDigestsByNamespace[ns.namespaceKey].push(chunk.digest);
        }
        recordsToSave.push({
          id: buildVectorRecordId(projectId, ns.namespaceKey, chunk.digest),
          projectId,
          projectRevision: targetRevision,
          sourceKind: chunk.sourceKind,
          sourceId: chunk.sourceId,
          sectionId: chunk.sectionId,
          chunkId: chunk.id,
          chunkDigest: chunk.digest,
          namespace: ns,
          credentialEpoch: res.credentialEpoch,
          vector: vecEntry.vector,
          updatedAt: Date.now(),
        });
      }

      // Record any chunk in the batch that did not receive a valid vector for this namespace
      for (const batchChunk of batchChunks) {
        if (!validIdsForThisNamespace.has(batchChunk.id)) {
          if (!failedChunkIdsByNamespace[ns.namespaceKey]) {
            failedChunkIdsByNamespace[ns.namespaceKey] = [];
          }
          if (!failedChunkIdsByNamespace[ns.namespaceKey].includes(batchChunk.id)) {
            failedChunkIdsByNamespace[ns.namespaceKey].push(batchChunk.id);
          }
        }
      }
    }

    // Count a batch chunk as completed only if it received valid vectors across all okResults namespaces (and no provider errored)
    let batchCompletedCount = 0;
    let batchFailedCount = 0;
    for (const batchChunk of batchChunks) {
      const validInAllReturned =
        validatedChunkIdsByProvider.size > 0 &&
        Array.from(validatedChunkIdsByProvider.values()).every((set) => set.has(batchChunk.id));
      if (validInAllReturned && errorOrFailedResults.length === 0) {
        batchCompletedCount += 1;
      } else {
        batchFailedCount += 1;
      }
    }

    await saveChunkVectorRecords(recordsToSave);
    progress.persistenceMode = lastVectorPersistenceMode;
    progress.completedChunks += batchCompletedCount;
    progress.failedChunks += batchFailedCount;
    progress.activeNamespaces = Array.from(activeNamespaceSet);
    persistCheckpoint(offset + batchChunks.length);
    params.onProgress?.({ ...progress });
  }

  progress.status = progress.failedChunks > 0 ? 'partial' : 'completed';
  const persistenceNote =
    progress.persistenceMode === 'indexeddb' ? 'IndexedDB durable' : 'In-memory session fallback';
  progress.message =
    progress.failedChunks > 0
      ? `Partially indexed ${progress.completedChunks}/${progress.totalChunks} chunks (${progress.reusedChunks} reused, ${progress.failedChunks} failed/incomplete) across ${progress.activeNamespaces.length} vector namespace(s) [${persistenceNote}].`
      : `Indexed ${progress.completedChunks}/${progress.totalChunks} chunks (${progress.reusedChunks} reused) across ${progress.activeNamespaces.length} vector namespace(s) [${persistenceNote}].`;
  persistCheckpoint(chunksToEmbed.length);
  params.onProgress?.({ ...progress });
  return progress;
}

export function clearVectorStoreForTests(): void {
  memoryVectorStore.clear();
  queryVectorCache.clear();
  indexingCheckpointStore.clear();
  lastVectorPersistenceMode = 'memory-only';
}

