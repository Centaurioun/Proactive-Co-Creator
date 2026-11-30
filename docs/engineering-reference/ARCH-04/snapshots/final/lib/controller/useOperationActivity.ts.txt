/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { InFlightTicketsMap } from '../projectController';

export type OperationActivityCategory =
  | 'ai'
  | 'backup'
  | 'recovery'
  | 'r2'
  | 'import'
  | 'index';

export type OperationActivityPhase =
  | 'waiting'
  | 'running'
  | 'cancel-requested'
  | 'completed'
  | 'partial'
  | 'cancelled'
  | 'interrupted'
  | 'uncertain'
  | 'failed';

export interface OperationActivityRecord {
  id: string;
  label: string;
  category?: OperationActivityCategory;
  projectId: string;
  projectName?: string;
  revision: number;
  phase: OperationActivityPhase;
  startedAt: number;
  updatedAt: number;
  completedUnits?: number;
  totalUnits?: number;
  unitLabel?: string;
  detail?: string;
  estimatedTokens?: number;
  reportedTokens?: number;
  durableSaved?: boolean;
  recoveryHint?: string;
  cancellable: boolean;
}

export interface OperationReportPayload {
  id: string;
  projectId: string;
  revision: number;
  label: string;
  category: OperationActivityCategory;
  phase: OperationActivityPhase;
  detail?: string;
  durableSaved?: boolean;
  recoveryHint?: string;
}

export interface ProjectActivityPayload {
  projectId: string;
  revision: number;
  summary: string;
}

export function bindOperationReportToProject(
  report: Omit<OperationReportPayload, 'projectId' | 'revision'>,
  projectId: string,
  revision: number
): OperationReportPayload {
  return { ...report, projectId, revision };
}

export function bindProjectActivityToProject(
  summary: string,
  projectId: string,
  revision: number
): ProjectActivityPayload {
  return { projectId, revision, summary };
}

export function mergeReportedOperationActivity(
  report: OperationReportPayload,
  existing: OperationActivityRecord | undefined,
  now: number
): OperationActivityRecord {
  const sameOperation = existing?.id === report.id && existing.projectId === report.projectId;
  return {
    id: report.id,
    projectId: report.projectId,
    revision: report.revision,
    label: report.label,
    category: report.category,
    phase: report.phase,
    detail: report.detail,
    cancellable: false,
    startedAt: sameOperation ? existing.startedAt : now,
    updatedAt: now,
    durableSaved: report.durableSaved ?? (sameOperation ? existing.durableSaved : undefined),
    recoveryHint: report.recoveryHint,
  };
}

export type OperationActivityAction =
  | {
      type: 'START';
      record: Omit<OperationActivityRecord, 'updatedAt'>;
    }
  | {
      type: 'UPDATE_PROGRESS';
      id: string;
      phase?: 'waiting' | 'running';
      completedUnits?: number;
      totalUnits?: number;
      unitLabel?: string;
      detail?: string;
      now: number;
    }
  | {
      type: 'REQUEST_CANCEL';
      id: string;
      now: number;
    }
  | {
      type: 'SETTLE';
      id: string;
      phase: 'completed' | 'partial' | 'cancelled' | 'interrupted' | 'uncertain' | 'failed';
      detail?: string;
      completedUnits?: number;
      totalUnits?: number;
      durableSaved?: boolean;
      recoveryHint?: string;
      reportedTokens?: number;
      now: number;
    }
  | {
      type: 'DISMISS';
      id: string;
    };

export function operationActivityReducer(
  state: readonly OperationActivityRecord[],
  action: OperationActivityAction
): OperationActivityRecord[] {
  switch (action.type) {
    case 'START': {
      const next: OperationActivityRecord = {
        ...action.record,
        updatedAt: action.record.startedAt,
      };
      return [...state.filter((item) => item.id !== next.id), next];
    }
    case 'UPDATE_PROGRESS':
      return state.map((item) => {
        if (item.id !== action.id) return item;
        if (
          item.phase === 'completed' ||
          item.phase === 'partial' ||
          item.phase === 'cancelled' ||
          item.phase === 'interrupted' ||
          item.phase === 'uncertain' ||
          item.phase === 'failed'
        ) {
          return item;
        }
        return {
          ...item,
          phase: item.phase === 'cancel-requested' ? 'cancel-requested' : (action.phase ?? item.phase),
          completedUnits: action.completedUnits ?? item.completedUnits,
          totalUnits: action.totalUnits ?? item.totalUnits,
          unitLabel: action.unitLabel ?? item.unitLabel,
          detail: action.detail ?? item.detail,
          updatedAt: action.now,
        };
      });
    case 'REQUEST_CANCEL':
      return state.map((item) => {
        if (item.id !== action.id) return item;
        if (item.phase !== 'waiting' && item.phase !== 'running') return item;
        return {
          ...item,
          phase: 'cancel-requested',
          detail: 'Cancel requested — waiting for active request to settle.',
          updatedAt: action.now,
        };
      });
    case 'SETTLE':
      return state.map((item) => {
        if (item.id !== action.id) return item;
        return {
          ...item,
          phase: action.phase,
          detail: action.detail ?? item.detail,
          completedUnits: action.completedUnits ?? item.completedUnits,
          totalUnits: action.totalUnits ?? item.totalUnits,
          durableSaved: action.durableSaved ?? item.durableSaved,
          recoveryHint: action.recoveryHint ?? item.recoveryHint,
          reportedTokens: action.reportedTokens ?? item.reportedTokens,
          cancellable: false,
          updatedAt: action.now,
        };
      });
    case 'DISMISS':
      return state.filter((item) => item.id !== action.id);
    default:
      return [...state];
  }
}

/**
 * Formats truthful operation progress using ONLY measured units (when known)
 * and real elapsed wall-clock seconds. Never fabricates percentage or ETA.
 */
export function formatOperationProgress(
  record: OperationActivityRecord,
  nowMs: number = Date.now()
): string {
  const elapsedSec = Math.max(0, Math.floor((nowMs - record.startedAt) / 1000));
  const elapsedText = `${elapsedSec}s elapsed`;

  if (record.phase === 'cancel-requested') {
    return `Cancel requested · ${elapsedText}`;
  }
  if (record.phase === 'cancelled') {
    return record.detail || 'Cancelled';
  }
  if (record.phase === 'interrupted') {
    return record.detail || 'Interrupted across reload — not automatically replayed';
  }
  if (record.phase === 'uncertain') {
    return record.detail || 'Uncertain remote state — reconcile before retrying';
  }
  if (record.phase === 'failed') {
    return record.detail || 'Failed';
  }
  if (record.phase === 'partial') {
    const unitPart =
      typeof record.completedUnits === 'number' &&
      typeof record.totalUnits === 'number' &&
      record.totalUnits > 0
        ? `${record.completedUnits}/${record.totalUnits} ${record.unitLabel ?? 'items'} completed · `
        : '';
    return `${unitPart}${record.detail || 'Partial results preserved'}`;
  }
  if (record.phase === 'completed') {
    return record.detail || `Completed in ${elapsedSec}s`;
  }

  const phasePrefix = record.phase === 'waiting' ? 'Waiting' : 'Running';
  if (
    typeof record.completedUnits === 'number' &&
    typeof record.totalUnits === 'number' &&
    record.totalUnits > 0
  ) {
    return `${phasePrefix} (${record.completedUnits}/${record.totalUnits} ${record.unitLabel ?? 'items'}) · ${elapsedText}`;
  }
  return `${phasePrefix} · ${elapsedText}`;
}

export function filterOperationsForProject(
  records: readonly OperationActivityRecord[],
  projectId: string
): OperationActivityRecord[] {
  return records.filter((item) => item.projectId === projectId);
}

export const OPERATION_CENTER_STORAGE_KEY = 'pcc-operation-center-history-v1';
const MAX_PERSISTED_OPERATIONS = 30;

/**
 * Persists bounded non-secret operation summaries. Never stores secrets or raw prose.
 */
export function persistOperationCenterHistory(
  records: readonly OperationActivityRecord[],
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof localStorage !== 'undefined' ? localStorage : null
): void {
  if (!storage) return;
  try {
    const trimmed = records.slice(0, MAX_PERSISTED_OPERATIONS).map((op) => ({
      ...op,
      detail: op.detail?.slice(0, 220),
      recoveryHint: op.recoveryHint?.slice(0, 220),
    }));
    storage.setItem(OPERATION_CENTER_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Non-fatal
  }
}

/**
 * Restores persisted operation summaries after reload.
 * Any previously in-flight ('waiting' | 'running' | 'cancel-requested') operation is NEVER
 * shown as active or auto-replayed — it is explicitly marked 'interrupted' (or 'uncertain' for R2).
 */
export function restoreOperationCenterHistoryOnLaunch(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof localStorage !== 'undefined' ? localStorage : null,
  nowMs = Date.now()
): OperationActivityRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(OPERATION_CENTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: OperationActivityRecord[] = [];
    for (const item of parsed.slice(0, MAX_PERSISTED_OPERATIONS)) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.label !== 'string') {
        continue;
      }
      const rec = item as OperationActivityRecord;
      const wasActive =
        rec.phase === 'waiting' || rec.phase === 'running' || rec.phase === 'cancel-requested';
      if (wasActive) {
        const isR2 = rec.category === 'r2';
        out.push({
          ...rec,
          phase: isR2 ? 'uncertain' : 'interrupted',
          cancellable: false,
          updatedAt: nowMs,
          detail: isR2
            ? 'App reloaded while R2 operation was in flight — remote state is uncertain. Use Reconcile (HEAD) instead of blind retry.'
            : 'App reloaded before operation settled — marked interrupted and NOT automatically replayed.',
        });
      } else {
        out.push({ ...rec, cancellable: false });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Hides full-project/author-only operation entries while Reader Mode is active.
 */
export function filterOperationsForReaderScope(
  records: readonly OperationActivityRecord[],
  readerModeActive: boolean
): OperationActivityRecord[] {
  if (!readerModeActive) return [...records];
  return records.filter(
    (op) => op.category !== 'r2' && op.category !== 'backup' && op.category !== 'recovery'
  );
}

const TICKET_ACTION_LABELS: Record<string, string> = {
  analyze: 'Analyzing story idea',
  clarify: 'Refreshing clarifications',
  batch: 'Preparing batch edit',
  generate: 'Generating output',
  polish: 'Refining prompt',
  diagnostics: 'Running semantic diagnostics',
};

/**
 * Projects active AI tickets bound to the current project into uniform
 * OperationActivityRecord items for the shared activity strip.
 */
export function deriveTicketOperationActivities(
  inFlightTickets: InFlightTicketsMap,
  activeProjectId: string,
  activeRevision: number,
  startedAtByKey: ReadonlyMap<string, number>,
  cancelRequestedKeys: ReadonlySet<string>,
  nowMs: number
): OperationActivityRecord[] {
  const results: OperationActivityRecord[] = [];
  for (const [key, ticket] of Object.entries(inFlightTickets)) {
    if (!ticket || ticket.projectId !== activeProjectId) continue;
    const label = TICKET_ACTION_LABELS[ticket.action] ?? `Running ${ticket.action}`;
    const startedAt = ticket.startedAt ?? startedAtByKey.get(key) ?? nowMs;
    const isCancelRequested = cancelRequestedKeys.has(key);
    results.push({
      id: key,
      label,
      category: 'ai',
      projectId: ticket.projectId,
      revision: ticket.baseRevision ?? activeRevision,
      phase: isCancelRequested ? 'cancel-requested' : 'running',
      startedAt,
      updatedAt: nowMs,
      cancellable: !isCancelRequested,
    });
  }
  return results;
}
