/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CreativeProject } from '../../../shared/types.ts';
import {
  backupManifestV2Schema,
  MAX_BACKUP_PAYLOAD_BYTES,
  type BackupCollectionCounts,
  type ProjectBackupV2,
  type SourceCompleteness,
} from '../../../shared/recoveryAndR2Types.ts';
import { makeStableId } from '../../canonicalModel.ts';
import { migrateProjectPayload } from '../../storageEngine.ts';
import { validateNarrativeRecords } from '../evidenceRegistry.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { computeProjectBaseSnapshotDigest } from '../proposals/unifiedProposalEngine.ts';
import { countMultilingualWords } from '../projects/projectOverviewEngine.ts';
import type { ProjectBackup } from '../recovery.ts';

export const BACKUP_EXCLUSIONS: readonly string[] = [
  'provider-credentials',
  'encryption-passphrases-and-keys',
  'active-in-flight-jobs',
  'derived-lexical-and-vector-caches',
];

const BACKUP_STORAGE_PREFIX = 'pcc-narrative-backup:';

async function sha256Hex(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const hash = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function computeBackupCollectionCounts(project: CreativeProject): BackupCollectionCounts {
  const n = project.narrative;
  const sources = n?.sources ?? [];
  const retainedOriginalSources = sources.filter(
    (s) => s.retention === 'original-and-extracted' && Boolean(s.originalBytesBase64)
  ).length;
  const extractedOnlySources = sources.length - retainedOriginalSources;

  return {
    sections: manuscriptSections(project).length,
    entities: project.snapshot.entities.length,
    relationships: project.snapshot.relationships.length,
    revisions: project.revisions.length,
    artifacts: project.artifacts.length,
    sources: sources.length,
    retainedOriginalSources,
    extractedOnlySources,
    creativeSessions: n?.creativeSessions?.length ?? 0,
    creativeIdeas: n?.creativeIdeas?.length ?? 0,
    readingMarginNotes: n?.readingMarginNotes?.length ?? 0,
    creativeLocks: n?.creativeLocks?.length ?? 0,
    unifiedProposals: n?.unifiedProposals?.length ?? 0,
    appliedProposalReceipts: n?.appliedProposalReceipts?.length ?? 0,
    storyLabSandboxes: n?.storyLabSandboxes?.length ?? 0,
    chronologyRecords: n?.chronologyRecords?.length ?? 0,
    epistemicAssertions: n?.epistemicAssertions?.length ?? 0,
    narrativeThreads: n?.narrativeThreads?.length ?? 0,
    qaHistory: n?.qaHistory?.length ?? 0,
    analysisRuns: n?.analysisRuns?.length ?? 0,
    developmentSessions: n?.developmentSessions?.length ?? 0,
    transferReceipts: n?.transferReceipts?.length ?? 0,
  };
}

export function deriveSourceCompleteness(counts: BackupCollectionCounts): SourceCompleteness {
  if (counts.sources === 0) return 'no-sources';
  if (counts.extractedOnlySources === 0) return 'all-retained';
  if (counts.retainedOriginalSources === 0) return 'extracted-only';
  return 'partial-extracted-only';
}

export async function verifyRetainedSourcesStrictly(project: CreativeProject): Promise<void> {
  for (const source of project.narrative?.sources ?? []) {
    if (source.retention === 'original-and-extracted' && !source.originalBytesBase64) {
      throw new Error(
        `Source "${source.filename ?? source.id}" declares retained original bytes, but originalBytesBase64 is missing.`
      );
    }
    if (!source.originalBytesBase64) continue;
    let bytes: Uint8Array;
    try {
      const binary = atob(source.originalBytesBase64);
      bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    } catch {
      throw new Error(`Retained source bytes for "${source.filename ?? source.id}" are invalid base64.`);
    }
    if (bytes.byteLength !== source.byteLength) {
      throw new Error(`Retained source byte length mismatch for "${source.filename ?? source.id}".`);
    }
    const digest = await sha256Hex(bytes);
    if (digest !== source.digest) {
      throw new Error(`Retained source SHA-256 checksum mismatch for "${source.filename ?? source.id}".`);
    }
  }
}

/**
 * Strips any accidental non-allowlisted transient/secret keys and validates full narrative records
 * before creating a v2 full-fidelity project backup manifest.
 */
export async function createFullFidelityBackup(
  project: CreativeProject,
  label: string,
  pinned = false
): Promise<ProjectBackupV2> {
  validateNarrativeRecords(project);
  await verifyRetainedSourcesStrictly(project);

  // Explicit allowlisted serialization of project authorities (no credentials, keys, or derived caches)
  const sanitizedProject: CreativeProject = {
    schemaVersion: project.schemaVersion,
    revision: project.revision,
    persistedRevision: project.persistedRevision,
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    snapshot: structuredClone(project.snapshot),
    artifacts: structuredClone(project.artifacts),
    revisions: structuredClone(project.revisions),
    ...(project.undoHistory ? { undoHistory: structuredClone(project.undoHistory) } : {}),
    ...(project.narrative ? { narrative: structuredClone(project.narrative) } : {}),
  };

  const payload = JSON.stringify(sanitizedProject, null, 2);
  const encoded = new TextEncoder().encode(payload);
  if (encoded.byteLength > MAX_BACKUP_PAYLOAD_BYTES) {
    throw new Error(
      `Project backup payload (${encoded.byteLength} bytes) exceeds the ${MAX_BACKUP_PAYLOAD_BYTES} byte safety ceiling.`
    );
  }

  const collectionCounts = computeBackupCollectionCounts(sanitizedProject);
  const manifest: ProjectBackupV2 = {
    format: 'pcc-project-backup',
    version: 2,
    id: crypto.randomUUID(),
    projectId: sanitizedProject.id,
    projectName: sanitizedProject.name,
    revision: sanitizedProject.revision,
    ...(typeof sanitizedProject.persistedRevision === 'number'
      ? { persistedRevision: sanitizedProject.persistedRevision }
      : {}),
    schemaVersion: sanitizedProject.schemaVersion,
    baseSnapshotDigest: computeProjectBaseSnapshotDigest(sanitizedProject),
    label: label.trim().slice(0, 200) || 'Manual full-fidelity backup',
    createdAt: Date.now(),
    bytes: encoded.byteLength,
    sha256: await sha256Hex(encoded),
    completeness: 'project',
    sourceCompleteness: deriveSourceCompleteness(collectionCounts),
    collectionCounts,
    excludedItems: [...BACKUP_EXCLUSIONS],
    includesDerivedCaches: false,
    integrityNotice:
      'SHA-256 verifies byte integrity only; use client-side AES-256-GCM encryption for authenticated confidentiality.',
    pinned,
    payload,
  };

  return backupManifestV2Schema.parse(manifest);
}

export interface VerifiedBackupInspectionResult {
  project: CreativeProject;
  formatVersion: 1 | 2 | 'raw-json';
  manifestId: string | null;
  sha256: string;
  bytes: number;
  sourceCompleteness: SourceCompleteness;
  collectionCounts: BackupCollectionCounts;
  warnings: string[];
}

export async function inspectAndVerifyBackupPayload(
  rawInput: string | ProjectBackup | ProjectBackupV2
): Promise<VerifiedBackupInspectionResult> {
  if (typeof rawInput === 'string' && rawInput.length > MAX_BACKUP_PAYLOAD_BYTES + 64 * 1024) {
    throw new Error('Backup file exceeds the 32 MiB verification limit.');
  }

  const parsed: unknown = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup payload is not a valid JSON object.');
  }

  const warnings: string[] = [];

  if ('format' in parsed && (parsed as { format?: unknown }).format === 'pcc-project-backup') {
    const version = (parsed as { version?: unknown }).version;
    if (version === 2) {
      const manifest = backupManifestV2Schema.parse(parsed);
      const data = new TextEncoder().encode(manifest.payload);
      if (data.byteLength !== manifest.bytes || (await sha256Hex(data)) !== manifest.sha256) {
        throw new Error('Backup v2 SHA-256 checksum or byte length differs from manifest.');
      }
      const project = migrateProjectPayload(JSON.parse(manifest.payload));
      validateNarrativeRecords(project);
      await verifyRetainedSourcesStrictly(project);
      if (
        project.id !== manifest.projectId ||
        project.revision !== manifest.revision ||
        project.schemaVersion !== manifest.schemaVersion
      ) {
        throw new Error('Backup v2 manifest metadata does not match stored project.');
      }
      const counts = computeBackupCollectionCounts(project);
      const completeness = deriveSourceCompleteness(counts);
      if (completeness === 'extracted-only' || completeness === 'partial-extracted-only') {
        warnings.push(
          `${counts.extractedOnlySources} imported source(s) use extracted-only text without original binary bytes.`
        );
      }
      return {
        project,
        formatVersion: 2,
        manifestId: manifest.id,
        sha256: manifest.sha256,
        bytes: manifest.bytes,
        sourceCompleteness: completeness,
        collectionCounts: counts,
        warnings,
      };
    }

    if (version === 1) {
      const v1 = parsed as ProjectBackup;
      if (v1.completeness !== 'project' || typeof v1.payload !== 'string' || !v1.id) {
        throw new Error('Unsupported legacy v1 backup manifest.');
      }
      const data = new TextEncoder().encode(v1.payload);
      if (data.byteLength !== v1.bytes || (await sha256Hex(data)) !== v1.sha256) {
        throw new Error('Legacy v1 backup checksum or byte length differs from manifest.');
      }
      const project = migrateProjectPayload(JSON.parse(v1.payload));
      validateNarrativeRecords(project);
      await verifyRetainedSourcesStrictly(project);
      if (project.id !== v1.projectId || project.revision !== v1.revision || project.schemaVersion !== v1.schemaVersion) {
        throw new Error('Legacy v1 backup metadata differs from stored project.');
      }
      const counts = computeBackupCollectionCounts(project);
      warnings.push('Legacy pcc-project-backup v1 format verified and upgraded in memory.');
      return {
        project,
        formatVersion: 1,
        manifestId: v1.id,
        sha256: v1.sha256,
        bytes: v1.bytes,
        sourceCompleteness: deriveSourceCompleteness(counts),
        collectionCounts: counts,
        warnings,
      };
    }

    throw new Error(`Unsupported backup manifest version: ${String(version)}.`);
  }

  // Raw project JSON fallback (backward compatible import)
  const rawStr = typeof rawInput === 'string' ? rawInput : JSON.stringify(parsed);
  const rawBytes = new TextEncoder().encode(rawStr);
  const project = migrateProjectPayload(parsed);
  validateNarrativeRecords(project);
  await verifyRetainedSourcesStrictly(project);
  const counts = computeBackupCollectionCounts(project);
  warnings.push('Imported raw project JSON (no outer backup manifest wrapper).');
  return {
    project,
    formatVersion: 'raw-json',
    manifestId: null,
    sha256: await sha256Hex(rawBytes),
    bytes: rawBytes.byteLength,
    sourceCompleteness: deriveSourceCompleteness(counts),
    collectionCounts: counts,
    warnings,
  };
}

export interface CorruptBrowserBackupRecord {
  storageKey: string;
  id?: string;
  label?: string;
  rawBytes: number;
  reason: string;
}

export interface BrowserBackupDiagnosticsResult {
  verified: Array<ProjectBackup | ProjectBackupV2>;
  corrupt: CorruptBrowserBackupRecord[];
}

/**
 * Lists verified v1/v2 browser backups for a project AND explicitly surfaces corrupt/unreadable entries
 * instead of silently dropping them (WP06 E4 / D-23).
 */
export async function listBrowserBackupsWithDiagnostics(
  projectId: string
): Promise<BrowserBackupDiagnosticsResult> {
  const verified: Array<ProjectBackup | ProjectBackupV2> = [];
  const corrupt: CorruptBrowserBackupRecord[] = [];
  if (typeof localStorage === 'undefined') return { verified, corrupt };

  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(
    (k): k is string => Boolean(k?.startsWith(BACKUP_STORAGE_PREFIX))
  );

  for (const key of keys) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    let parsed: { id?: string; projectId?: string; label?: string } | null;
    try {
      parsed = JSON.parse(raw) as { id?: string; projectId?: string; label?: string } | null;
    } catch {
      corrupt.push({
        storageKey: key,
        rawBytes: raw.length,
        reason: 'Malformed JSON in browser backup storage.',
      });
      continue;
    }

    if (!parsed || typeof parsed !== 'object') {
      corrupt.push({
        storageKey: key,
        rawBytes: raw.length,
        reason: 'Browser backup record is not a valid object.',
      });
      continue;
    }

    // Only include entries belonging to this project (or entries missing projectId)
    if (parsed.projectId && parsed.projectId !== projectId) continue;

    if (BACKUP_STORAGE_PREFIX + String(parsed.id ?? '') !== key) {
      corrupt.push({
        storageKey: key,
        id: parsed.id,
        label: parsed.label,
        rawBytes: raw.length,
        reason: 'Storage key does not match backup manifest ID.',
      });
      continue;
    }

    try {
      await inspectAndVerifyBackupPayload(parsed as ProjectBackup | ProjectBackupV2);
      verified.push(parsed as ProjectBackup | ProjectBackupV2);
    } catch (err) {
      corrupt.push({
        storageKey: key,
        id: parsed.id,
        label: parsed.label,
        rawBytes: raw.length,
        reason: err instanceof Error ? err.message : 'Backup verification failed.',
      });
    }
  }

  verified.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  return { verified, corrupt };
}

/**
 * Full-fidelity restore-as-new-copy (fixes D-22 and D-23!).
 * Preserves ALL four authorities and ALL WP01-WP05 historical records (creativeSessions, creativeIdeas,
 * readingMarginNotes, unifiedProposals, appliedProposalReceipts, storyLabSandboxes, qaHistory,
 * analysisRuns, developmentSessions, connectionHypotheses, storySeeds, foreshadowingPlans, mysteryBoard,
 * tensionAnnotations, alternativeLineage, transferReceipts, chronology/epistemic/threads/mindMap/motifs, retained sources)
 * while cleanly remapping every project-scoped projectId reference to a fresh collision-free ID.
 * Fails closed if strict validation fails rather than silently dropping records.
 */
export function prepareFullFidelityRestoreCopy(
  backupProject: CreativeProject,
  existingProjectIds: ReadonlySet<string> = new Set(),
  customCopyName?: string
): CreativeProject {
  const oldProjectId = backupProject.id;
  let newProjectId = makeStableId('proj_restored');
  let counter = 1;
  while (existingProjectIds.has(newProjectId) || newProjectId === oldProjectId) {
    newProjectId = `${makeStableId('proj_restored')}_${counter++}`;
  }

  const now = Date.now();
  const cloned = structuredClone(backupProject);

  // Remap project-level identity on artifacts
  const remappedArtifacts = cloned.artifacts.map((art) => ({
    ...art,
    projectId: art.projectId === oldProjectId ? newProjectId : art.projectId,
  }));

  let remappedNarrative = cloned.narrative;
  if (remappedNarrative) {
    const remapPid = (pid: string) => (pid === oldProjectId ? newProjectId : pid);

    remappedNarrative = {
      ...remappedNarrative,
      versions: remappedNarrative.versions.map((v) =>
        v.styleProfile
          ? {
              ...v,
              styleProfile: {
                ...v.styleProfile,
                projectId: remapPid(v.styleProfile.projectId),
              },
            }
          : v
      ),
      opportunities: remappedNarrative.opportunities?.map((o) => ({
        ...o,
        projectId: remapPid(o.projectId),
      })),
      creativeSessions: remappedNarrative.creativeSessions?.map((s) => ({
        ...s,
        projectId: remapPid(s.projectId),
      })),
      creativeIdeas: remappedNarrative.creativeIdeas?.map((idea) => ({
        ...idea,
        projectId: remapPid(idea.projectId),
      })),
      readingMarginNotes: remappedNarrative.readingMarginNotes?.map((note) => ({
        ...note,
        projectId: remapPid(note.projectId),
      })),
      unifiedProposals: remappedNarrative.unifiedProposals?.map((prop) => {
        const expectedDigest = computeProjectBaseSnapshotDigest(cloned);
        const isDigestMatched = prop.baseSnapshotDigest === expectedDigest;
        const nextStatus =
          (prop.status === 'draft' || prop.status === 'ready') && !isDigestMatched
            ? 'stale'
            : prop.status;
        return {
          ...prop,
          projectId: remapPid(prop.projectId),
          status: nextStatus,
        };
      }),
      appliedProposalReceipts: remappedNarrative.appliedProposalReceipts?.map((receipt) => ({
        ...receipt,
      })),
      analysisRuns: remappedNarrative.analysisRuns?.map((run) => ({
        ...run,
        projectId: remapPid(run.projectId),
        // Never restore an active in-progress job from a backup; preserve checkpoint safely as paused
        status: run.status === 'in-progress' ? 'paused' : run.status,
      })),
      developmentSessions: remappedNarrative.developmentSessions?.map((ds) => ({
        ...ds,
        projectId: remapPid(ds.projectId),
      })),
      storyLabSandboxes: remappedNarrative.storyLabSandboxes?.map((sb) => ({
        ...sb,
        projectId: remapPid(sb.projectId),
      })),
      creativeLocks: remappedNarrative.creativeLocks?.map((lock) => ({
        ...lock,
        projectId: remapPid(lock.projectId),
      })),
      ...(remappedNarrative.qaHistory
        ? {
            qaHistory: remappedNarrative.qaHistory.map((entry) => ({
              ...entry,
              projectId: remapPid(entry.projectId),
            })),
          }
        : {}),
      ...(remappedNarrative.connectionHypotheses
        ? {
            connectionHypotheses: remappedNarrative.connectionHypotheses.map((ch) => ({
              ...ch,
              projectId: remapPid(ch.projectId),
            })),
          }
        : {}),
      ...(remappedNarrative.storySeeds
        ? {
            storySeeds: remappedNarrative.storySeeds.map((ss) => ({
              ...ss,
              projectId: remapPid(ss.projectId),
            })),
          }
        : {}),
      ...(remappedNarrative.foreshadowingPlans
        ? {
            foreshadowingPlans: remappedNarrative.foreshadowingPlans.map((fp) => ({
              ...fp,
              projectId: remapPid(fp.projectId),
            })),
          }
        : {}),
      ...(remappedNarrative.mysteryBoard
        ? {
            mysteryBoard: remappedNarrative.mysteryBoard.map((mb) => ({
              ...mb,
              projectId: remapPid(mb.projectId),
            })),
          }
        : {}),
      ...(remappedNarrative.tensionAnnotations
        ? {
            tensionAnnotations: remappedNarrative.tensionAnnotations.map((ta) => ({
              ...ta,
              projectId: remapPid(ta.projectId),
            })),
          }
        : {}),
      ...(remappedNarrative.alternativeLineage
        ? {
            alternativeLineage: {
              ...remappedNarrative.alternativeLineage,
              projectId: remapPid(remappedNarrative.alternativeLineage.projectId),
            },
          }
        : {}),
      audit: [
        ...remappedNarrative.audit,
        {
          id: makeStableId('aud'),
          action: 'restore',
          time: now,
          baseRevision: cloned.revision,
          resultRevision: cloned.revision,
          reason: `Full-fidelity restore as independent copy from original project ${oldProjectId} (revision #${cloned.revision}). All historical sessions, proposals, receipts, sandboxes, and retained sources preserved.`,
        },
      ],
    };
  }

  const restored: CreativeProject = {
    ...cloned,
    id: newProjectId,
    name: (customCopyName?.trim() || `${cloned.name} (Restored Copy)`).slice(0, 120),
    updatedAt: now,
    persistedRevision: undefined,
    artifacts: remappedArtifacts,
    ...(remappedNarrative ? { narrative: remappedNarrative } : {}),
  };

  // Fail closed if any remapped narrative record violates strict narrative schemas
  if (restored.narrative) {
    validateNarrativeRecords(restored);
  }
  return restored;
}

export interface BackupComparisonSummary {
  sameProjectId: boolean;
  currentRevision: number;
  backupRevision: number;
  revisionDelta: number;
  currentWords: number;
  backupWords: number;
  wordDelta: number;
  currentCounts: BackupCollectionCounts;
  backupCounts: BackupCollectionCounts;
  backupSourceCompleteness: SourceCompleteness;
  currentUpdatedAt: number;
  backupUpdatedAt: number;
}

export function compareProjectWithBackup(
  current: CreativeProject,
  backupProject: CreativeProject
): BackupComparisonSummary {
  const currentWords = manuscriptSections(current).reduce(
    (sum, s) => sum + countMultilingualWords(s.text),
    0
  );
  const backupWords = manuscriptSections(backupProject).reduce(
    (sum, s) => sum + countMultilingualWords(s.text),
    0
  );
  const currentCounts = computeBackupCollectionCounts(current);
  const backupCounts = computeBackupCollectionCounts(backupProject);

  return {
    sameProjectId: current.id === backupProject.id,
    currentRevision: current.revision,
    backupRevision: backupProject.revision,
    revisionDelta: backupProject.revision - current.revision,
    currentWords,
    backupWords,
    wordDelta: backupWords - currentWords,
    currentCounts,
    backupCounts,
    backupSourceCompleteness: deriveSourceCompleteness(backupCounts),
    currentUpdatedAt: current.updatedAt,
    backupUpdatedAt: backupProject.updatedAt,
  };
}

export function validateReplacementConfirmation(
  current: CreativeProject,
  backupProject: CreativeProject,
  typedProjectName: string
): { ok: boolean; error?: string } {
  if (current.id !== backupProject.id) {
    return {
      ok: false,
      error: 'Replacement requires a backup from the exact same project identity. Use Restore as New Copy instead.',
    };
  }
  if (backupProject.schemaVersion < current.schemaVersion) {
    return {
      ok: false,
      error: 'This backup uses an older schema version. Restore as New Copy instead of replacing directly.',
    };
  }
  if (current.persistedRevision !== current.revision) {
    return {
      ok: false,
      error: 'Save the active revision durably before replacing so a verified safety checkpoint can be captured first.',
    };
  }
  if (typedProjectName.trim() !== current.name.trim()) {
    return {
      ok: false,
      error: `Type the exact project name "${current.name}" to confirm replacing this project.`,
    };
  }
  return { ok: true };
}
