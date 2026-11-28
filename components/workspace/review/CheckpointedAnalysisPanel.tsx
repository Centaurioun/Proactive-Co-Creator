import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../../shared/types';
import type { AnalysisRunCheckpoint } from '../../../shared/narrativeTypes';
import type {
  DiagnosticsAnalyzeRequest,
  DiagnosticsAnalyzeResponse,
  DiagnosticsReconcileResponse,
} from '../../../shared/narrativeAiSchemas';
import { manuscriptSections } from '../../../lib/narrative/manuscriptModel';
import { computeSnapshotDigest } from '../../../lib/historyEngine';
import {
  createDiagnosticRunCheckpoint,
  deriveRunStatus,
  findNextPendingSegmentIndex,
  reconcileRunFindingsLocally,
  updateSegmentCheckpoint,
} from '../../../lib/narrative/review/analysisRunEngine';
import { buildReviewModelPayload, buildScopedDiagnosticPlan } from '../../../lib/narrative/review/scopedContextBuilder';
import { requestDiagnosticsReconcile } from '../../../services/apiClient';

interface CheckpointedAnalysisPanelProps {
  project: CreativeProject;
  aiConfigured: boolean;
  runs: AnalysisRunCheckpoint[];
  onSaveRuns?: (runs: AnalysisRunCheckpoint[]) => void;
  onRunSemanticDiagnostics?: (
    payload: DiagnosticsAnalyzeRequest,
    context: { manuscriptVersionId?: string; snapshotDigest: string; scopeLabel: string },
    signal: AbortSignal
  ) => Promise<DiagnosticsAnalyzeResponse | null>;
}

export const CheckpointedAnalysisPanel: React.FC<CheckpointedAnalysisPanelProps> = ({
  project,
  aiConfigured,
  runs,
  onSaveRuns,
  onRunSemanticDiagnostics,
}) => {
  const [scope, setScope] = useState<'full' | 'changed'>('full');
  const [executionMode, setExecutionMode] = useState<'manual-step' | 'bounded-batch'>('manual-step');
  const [maxCallsBudget, setMaxCallsBudget] = useState(3);
  const [maxTokensBudget, setMaxTokensBudget] = useState(12_000);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [reconcileResult, setReconcileResult] = useState<DiagnosticsReconcileResponse | null>(null);
  const [abortCtrl, setAbortCtrl] = useState<AbortController | null>(null);

  const activeRun = useMemo(
    () => runs.find((r) => r.mode === 'diagnostics') ?? null,
    [runs]
  );

  const effectiveStatus = activeRun ? deriveRunStatus(activeRun, project.revision) : null;
  const isStale = effectiveStatus === 'stale';
  const nextPendingIdx = activeRun ? findNextPendingSegmentIndex(activeRun) : null;

  const upsertRun = (nextRun: AnalysisRunCheckpoint) => {
    if (!onSaveRuns) return;
    const filtered = runs.filter((r) => r.id !== nextRun.id);
    onSaveRuns([nextRun, ...filtered].slice(0, 12));
  };

  const handlePlanRun = () => {
    setErrorMessage('');
    setReconcileResult(null);
    const { run } = createDiagnosticRunCheckpoint({
      project,
      scope,
      executionMode,
      providerLabel: aiConfigured ? 'Configured AI Provider' : 'Local / Planning Only',
      maxCallsBudget,
      maxTokensBudget,
    });
    upsertRun(run);
    setStatusMessage(
      `Created checkpointed ${scope} run plan (${run.segments.length} segment(s), ~${run.tokensEstimatedTotal.toLocaleString()} est. tokens).`
    );
  };

  const executeSegments = async (mode: 'single' | 'batch') => {
    if (!activeRun || !onRunSemanticDiagnostics || !aiConfigured) {
      setErrorMessage('Configure an AI provider in AI Settings to execute semantic diagnostic segments.');
      return;
    }
    if (isStale) {
      setErrorMessage('Manuscript revision changed since this plan was created. Create a fresh plan to inspect updated sections.');
      return;
    }
    setErrorMessage('');
    setStatusMessage('');
    setBusy(true);

    const ctrl = new AbortController();
    setAbortCtrl(ctrl);
    const sections = manuscriptSections(project);
    const compactModel = buildReviewModelPayload(project);
    const plan = buildScopedDiagnosticPlan({
      project,
      sections,
      scope: activeRun.scope,
      scopeTargetId: activeRun.scopeTargetId,
      compactModel,
    });

    let workingRun = activeRun;
    const maxLoops =
      mode === 'single'
        ? 1
        : Math.max(1, workingRun.maxCallsBudget - workingRun.callsExecuted);

    try {
      for (let step = 0; step < maxLoops; step++) {
        if (ctrl.signal.aborted) break;
        const targetIdx = findNextPendingSegmentIndex(workingRun);
        if (targetIdx === null) break;
        const planSegment = plan.segments[targetIdx];
        if (!planSegment) break;

        const segCheckpoint = workingRun.segments[targetIdx];
        if (segCheckpoint.status === 'completed') continue;

        const nextAttempts = segCheckpoint.attemptCount + 1;
        workingRun = updateSegmentCheckpoint(workingRun, targetIdx, project.revision, {
          status: 'running',
          attemptCount: nextAttempts,
          startedAt: new Date().toISOString(),
        });
        upsertRun(workingRun);

        try {
          const resp = await onRunSemanticDiagnostics(
            planSegment.payload,
            {
              manuscriptVersionId: project.snapshot.manuscriptVersionId,
              snapshotDigest: computeSnapshotDigest(project.snapshot),
              scopeLabel: `Complete-Scope (${workingRun.scope} · seg ${targetIdx + 1}/${workingRun.segments.length})`,
            },
            ctrl.signal
          );
          const findingsCount = resp?.findings?.length ?? 0;
          workingRun = updateSegmentCheckpoint(workingRun, targetIdx, project.revision, {
            status: 'completed',
            findingsCount,
            completedAt: new Date().toISOString(),
          });
          upsertRun(workingRun);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Segment analysis failed.';
          const cancelled = ctrl.signal.aborted;
          workingRun = updateSegmentCheckpoint(workingRun, targetIdx, project.revision, {
            status: cancelled ? 'cancelled' : 'failed',
            errorMessage: msg,
          });
          upsertRun(workingRun);
          setErrorMessage(msg);
          break;
        }
      }
      setStatusMessage(
        `Checkpointed run status: ${workingRun.status} (${workingRun.segments.filter((s) => s.status === 'completed').length}/${workingRun.segments.length} segments completed).`
      );
    } finally {
      setBusy(false);
      setAbortCtrl(null);
    }
  };

  const handlePauseCancel = () => {
    abortCtrl?.abort();
  };

  const handleReconcileLocal = () => {
    if (!activeRun) return;
    const summary = reconcileRunFindingsLocally(project, activeRun);
    const updated: AnalysisRunCheckpoint = {
      ...activeRun,
      reconciliationSummary: summary.reconciliationSummary,
      crossSegmentLinks: summary.crossSegmentLinks,
      uncoveredNotes: summary.uncoveredNotes,
      updatedAt: new Date().toISOString(),
    };
    upsertRun(updated);
    setReconcileResult({
      reconciliationSummary: summary.reconciliationSummary,
      crossSegmentLinks: summary.crossSegmentLinks,
      deduplicatedPairNotes: [],
    });
    setStatusMessage('Cross-segment local reconciliation updated.');
  };

  const handleReconcileAi = async () => {
    if (!activeRun) return;
    if (!aiConfigured) {
      setErrorMessage('No AI provider configured; use Local Reconciliation or configure AI Settings.');
      return;
    }
    setBusy(true);
    setErrorMessage('');
    try {
      const issues = project.narrative?.issues ?? [];
      const segmentSummaries = activeRun.segments.slice(0, 20).map((seg) => ({
        segmentIndex: seg.segmentIndex,
        sectionTitles: seg.sectionTitles.slice(0, 20),
        findings: issues
          .filter((issue) => seg.findingIds.includes(issue.id))
          .slice(0, 20)
          .map((issue) => ({
            title: issue.title,
            category: issue.category,
            sectionId: issue.anchors[0]?.sourceId,
            targetId: issue.affectedTargetIds?.[0],
            description: issue.reason.slice(0, 800),
          })),
      }));
      const resp = await requestDiagnosticsReconcile({
        projectId: project.id,
        baseRevision: activeRun.baseRevision,
        scopeLabel: `${activeRun.scope} (${activeRun.segments.length} segments)`,
        segmentSummaries,
        uncoveredNotes: activeRun.uncoveredNotes.slice(0, 10),
      });
      setReconcileResult(resp);
      upsertRun({
        ...activeRun,
        reconciliationSummary: resp.reconciliationSummary,
        crossSegmentLinks: resp.crossSegmentLinks,
        updatedAt: new Date().toISOString(),
      });
      setStatusMessage('Live AI cross-segment reconciliation complete.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Cross-segment AI reconciliation failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="checkpointed-analysis-panel"
      className="space-y-3 rounded-lg border border-pcc-line bg-pcc-surface p-3.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Checkpointed Complete-Scope Analysis Plan
          </h3>
          <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
            Explicit segment plan with cost/token disclosure, manual step or bounded batch execution, resume-from-checkpoint, and honest partial coverage tracking.
          </p>
        </div>
      </div>

      {/* Plan Configuration Row */}
      <div className="flex flex-wrap items-end gap-2 rounded border border-pcc-line/70 bg-pcc-canvas/60 p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/60">
        <label className="space-y-1">
          <span className="block text-[11px] font-medium">Run Scope</span>
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as 'full' | 'changed')}
            className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
          >
            <option value="full">Complete Manuscript</option>
            <option value="changed">Changed Scope Since Baseline</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-medium">Execution Mode</span>
          <select
            value={executionMode}
            onChange={(e) =>
              setExecutionMode(e.target.value as 'manual-step' | 'bounded-batch')
            }
            className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
          >
            <option value="manual-step">Manual Step (1 segment / click)</option>
            <option value="bounded-batch">Bounded Batch (Opt-in cap)</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-medium">Max Calls Cap</span>
          <input
            type="number"
            min={1}
            max={20}
            value={maxCallsBudget}
            onChange={(e) => setMaxCallsBudget(Number(e.target.value) || 1)}
            className="w-20 rounded border border-pcc-line bg-pcc-surface px-2 py-1 font-mono text-xs tabular-nums dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-medium">Token Ceiling</span>
          <input
            type="number"
            min={500}
            max={40_000}
            step={500}
            value={maxTokensBudget}
            onChange={(e) => setMaxTokensBudget(Number(e.target.value) || 1000)}
            className="w-24 rounded border border-pcc-line bg-pcc-surface px-2 py-1 font-mono text-xs tabular-nums dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
          />
        </label>
        <button
          type="button"
          data-testid="create-checkpoint-plan-btn"
          onClick={handlePlanRun}
          className="rounded bg-pcc-action px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Plan Checkpointed Run
        </button>
      </div>

      {activeRun && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="tabular-nums">
              <strong>Status:</strong>{' '}
              <span className="font-mono uppercase">{effectiveStatus}</span> · Base rev r{activeRun.baseRevision} ·{' '}
              {activeRun.callsExecuted}/{activeRun.maxCallsBudget} calls used · ~{activeRun.tokensEstimatedTotal.toLocaleString()} est. tokens total
            </div>
            <div className="flex flex-wrap gap-1.5">
              {!busy && nextPendingIdx !== null && !isStale && aiConfigured && onRunSemanticDiagnostics && (
                <>
                  <button
                    type="button"
                    data-testid="run-next-segment-btn"
                    onClick={() => void executeSegments('single')}
                    className="rounded bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                  >
                    Run Next Pending Segment (#{nextPendingIdx + 1})
                  </button>
                  {activeRun.executionMode === 'bounded-batch' && (
                    <button
                      type="button"
                      data-testid="run-bounded-batch-btn"
                      onClick={() => void executeSegments('batch')}
                      className="rounded border border-indigo-500 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-200 dark:hover:bg-indigo-950/40"
                    >
                      Run Bounded Batch
                    </button>
                  )}
                </>
              )}
              {busy && (
                <button
                  type="button"
                  onClick={handlePauseCancel}
                  className="rounded border border-red-400 px-2.5 py-1 font-semibold text-red-700 dark:text-red-300"
                >
                  Pause / Cancel
                </button>
              )}
              <button
                type="button"
                data-testid="reconcile-local-btn"
                onClick={handleReconcileLocal}
                className="rounded border border-pcc-line px-2.5 py-1 font-semibold hover:bg-pcc-canvas dark:border-pcc-dark-line dark:hover:bg-pcc-dark-canvas"
              >
                Reconcile Findings (Local)
              </button>
              {aiConfigured && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReconcileAi()}
                  className="rounded border border-indigo-400/60 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-45 dark:text-indigo-300"
                >
                  Reconcile with AI
                </button>
              )}
            </div>
          </div>

          {isStale && (
            <div
              role="alert"
              data-testid="checkpoint-stale-banner"
              className="rounded border border-amber-400/60 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <strong>Stale Revision Freeze:</strong> Manuscript changed from r{activeRun.baseRevision} to r{project.revision}. Existing findings remain preserved; create a fresh plan before scanning more segments.
            </div>
          )}

          {/* Segment Table */}
          <div className="overflow-x-auto rounded border border-pcc-line dark:border-pcc-dark-line">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="bg-pcc-canvas text-pcc-muted dark:bg-pcc-dark-canvas dark:text-pcc-dark-muted">
                <tr>
                  <th className="px-2 py-1.5">Seg</th>
                  <th className="px-2 py-1.5">Sections</th>
                  <th className="px-2 py-1.5">Status</th>
                  <th className="px-2 py-1.5 tabular-nums">Chars / Est. Tokens</th>
                  <th className="px-2 py-1.5">Attempt Key</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pcc-line/50 dark:divide-pcc-dark-line/50">
                {activeRun.segments.map((seg) => (
                  <tr key={seg.attemptKey}>
                    <td className="px-2 py-1.5 font-mono tabular-nums">#{seg.segmentIndex + 1}</td>
                    <td className="px-2 py-1.5">{seg.sectionTitles.join(', ') || 'Model / Empty'}</td>
                    <td className="px-2 py-1.5 font-semibold uppercase">
                      {seg.status}
                      {seg.errorMessage ? ` — ${seg.errorMessage}` : ''}
                    </td>
                    <td className="px-2 py-1.5 tabular-nums">
                      {seg.inputChars.toLocaleString()} / ~{seg.estimatedTokens.toLocaleString()}
                    </td>
                    <td className="px-2 py-1.5 font-mono text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
                      {seg.attemptKey}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(reconcileResult || activeRun.reconciliationSummary) && (
            <div className="space-y-1 rounded border border-pcc-line bg-pcc-canvas p-2.5 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
              <div className="font-semibold">Cross-Segment Reconciliation &amp; Coverage</div>
              <p>{reconcileResult?.reconciliationSummary ?? activeRun.reconciliationSummary}</p>
              {(reconcileResult?.crossSegmentLinks ?? activeRun.crossSegmentLinks).length > 0 && (
                <ul className="list-disc pl-4">
                  {(reconcileResult?.crossSegmentLinks ?? activeRun.crossSegmentLinks).map((link, idx) => (
                    <li key={idx}>{link}</li>
                  ))}
                </ul>
              )}
              {activeRun.uncoveredNotes.length > 0 && (
                <p className="text-amber-800 dark:text-amber-200">
                  Coverage Caveats: {activeRun.uncoveredNotes.join(' ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {errorMessage && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {errorMessage}
        </p>
      )}
      {statusMessage && (
        <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">
          {statusMessage}
        </p>
      )}
    </div>
  );
};
