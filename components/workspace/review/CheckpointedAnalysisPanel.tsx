import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../../shared/types';
import type { AnalysisRunCheckpoint } from '../../../shared/narrativeTypes';
import type {
  DiagnosticsAnalyzeRequest,
  DiagnosticsAnalyzeResponse,
  DiagnosticsReconcileResponse,
  SyncManuscriptPatch,
  SyncModelProposal,
} from '../../../shared/narrativeAiSchemas';
import type { UnifiedProposal } from '../../../shared/unifiedProposalTypes';
import { manuscriptSections } from '../../../lib/narrative/manuscriptModel';
import { computeSnapshotDigest } from '../../../lib/historyEngine';
import {
  createDiagnosticRunCheckpoint,
  createSyncRunCheckpoint,
  deriveRunStatus,
  findNextPendingSegmentIndex,
  reconcileRunFindingsLocally,
  updateSegmentCheckpoint,
} from '../../../lib/narrative/review/analysisRunEngine';
import {
  buildReviewModelPayload,
  buildScopedDiagnosticPlan,
  buildScopedSyncPlan,
} from '../../../lib/narrative/review/scopedContextBuilder';
import { buildUnifiedProposalFromSyncItems } from '../../../lib/narrative/proposals/unifiedProposalEngine';
import {
  requestDiagnosticsReconcile,
  requestNarrativeSyncAnalysis,
} from '../../../services/apiClient';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../../ui/AtelierPrimitives';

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
  onRecordSyncCheckpoint?: (
    direction: 'manuscript-to-model' | 'model-to-manuscript',
    coverageNote: string
  ) => void;
  onReviewUnifiedProposal?: (proposal: UnifiedProposal) => void;
}

export const CheckpointedAnalysisPanel: React.FC<CheckpointedAnalysisPanelProps> = ({
  project,
  aiConfigured,
  runs,
  onSaveRuns,
  onRunSemanticDiagnostics,
  onRecordSyncCheckpoint,
  onReviewUnifiedProposal,
}) => {
  const [runMode, setRunMode] = useState<'diagnostics' | 'sync'>('diagnostics');
  const [scope, setScope] = useState<'full' | 'changed'>('full');
  const [syncDirection, setSyncDirection] = useState<'manuscript-to-model' | 'model-to-manuscript'>(
    'manuscript-to-model'
  );
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [executionMode, setExecutionMode] = useState<'manual-step' | 'bounded-batch'>('manual-step');
  const [maxCallsBudget, setMaxCallsBudget] = useState(3);
  const [maxTokensBudget, setMaxTokensBudget] = useState(12_000);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [reconcileResult, setReconcileResult] = useState<DiagnosticsReconcileResponse | null>(null);
  const [abortCtrl, setAbortCtrl] = useState<AbortController | null>(null);
  const [syncAccumulatedByRun, setSyncAccumulatedByRun] = useState<
    Record<
      string,
      {
        modelProposals: SyncModelProposal[];
        manuscriptPatches: SyncManuscriptPatch[];
      }
    >
  >({});

  const activeRun = useMemo(() => {
    if (selectedRunId) {
      const explicit = runs.find((r) => r.id === selectedRunId);
      if (explicit) return explicit;
    }
    return runs.find((r) => r.mode === runMode) ?? runs[0] ?? null;
  }, [runs, selectedRunId, runMode]);

  const effectiveStatus = activeRun ? deriveRunStatus(activeRun, project.revision) : null;
  const isStale = effectiveStatus === 'stale';
  const nextPendingIdx = activeRun ? findNextPendingSegmentIndex(activeRun) : null;
  const activeSyncAccumulated = activeRun ? syncAccumulatedByRun[activeRun.id] : undefined;

  const upsertRun = (nextRun: AnalysisRunCheckpoint) => {
    if (!onSaveRuns) return;
    const filtered = runs.filter((r) => r.id !== nextRun.id);
    onSaveRuns([nextRun, ...filtered]);
  };

  const handlePlanRun = () => {
    setErrorMessage('');
    setReconcileResult(null);
    if (runMode === 'sync') {
      const { run } = createSyncRunCheckpoint({
        project,
        direction: syncDirection,
        executionMode,
        providerLabel: aiConfigured ? 'Configured AI Provider' : 'Local / Planning Only',
        maxCallsBudget,
        maxTokensBudget,
      });
      upsertRun(run);
      setSelectedRunId(run.id);
      setStatusMessage(
        `Created checkpointed Sync (${syncDirection}) run plan (${run.segments.length} segment(s), ~${run.tokensEstimatedTotal.toLocaleString()} est. tokens).`
      );
      return;
    }
    const { run } = createDiagnosticRunCheckpoint({
      project,
      scope,
      executionMode,
      providerLabel: aiConfigured ? 'Configured AI Provider' : 'Local / Planning Only',
      maxCallsBudget,
      maxTokensBudget,
    });
    upsertRun(run);
    setSelectedRunId(run.id);
    setStatusMessage(
      `Created checkpointed ${scope} Diagnostics run plan (${run.segments.length} segment(s), ~${run.tokensEstimatedTotal.toLocaleString()} est. tokens).`
    );
  };

  const executeSegments = async (mode: 'single' | 'batch') => {
    if (!activeRun || !aiConfigured) {
      setErrorMessage('Configure an AI provider in AI Settings to execute checkpointed segments.');
      return;
    }
    if (activeRun.mode === 'diagnostics' && !onRunSemanticDiagnostics) {
      setErrorMessage('Semantic diagnostics handler is unavailable.');
      return;
    }
    if (isStale) {
      setErrorMessage(
        'Manuscript revision changed since this plan was created. Create a fresh plan to inspect updated sections.'
      );
      return;
    }
    setErrorMessage('');
    setStatusMessage('');
    setBusy(true);

    const ctrl = new AbortController();
    setAbortCtrl(ctrl);
    const sections = manuscriptSections(project);
    const compactModel = buildReviewModelPayload(project);
    const diagPlan =
      activeRun.mode === 'diagnostics'
        ? buildScopedDiagnosticPlan({
            project,
            sections,
            scope: activeRun.scope,
            scopeTargetId: activeRun.scopeTargetId,
            compactModel,
          })
        : null;
    const syncPlan =
      activeRun.mode === 'sync'
        ? buildScopedSyncPlan({
            project,
            sections,
            direction: activeRun.syncDirection ?? syncDirection,
            compactModel,
          })
        : null;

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

        const segCheckpoint = workingRun.segments[targetIdx];
        if (!segCheckpoint || segCheckpoint.status === 'completed') continue;

        const nextAttempts = segCheckpoint.attemptCount + 1;
        workingRun = updateSegmentCheckpoint(workingRun, targetIdx, project.revision, {
          status: 'running',
          attemptCount: nextAttempts,
          startedAt: new Date().toISOString(),
        });
        upsertRun(workingRun);

        try {
          if (workingRun.mode === 'sync') {
            const syncSeg = syncPlan?.segments[targetIdx];
            if (!syncSeg) break;
            const resp = await requestNarrativeSyncAnalysis(syncSeg.payload, ctrl.signal);
            const findingIds = [
              ...resp.modelProposals.map((p) => p.id),
              ...resp.manuscriptPatches.map((p) => p.id),
            ];
            setSyncAccumulatedByRun((prev) => {
              const current = prev[workingRun.id] ?? {
                modelProposals: [],
                manuscriptPatches: [],
              };
              const seenModels = new Set(current.modelProposals.map((p) => p.id));
              const seenPatches = new Set(current.manuscriptPatches.map((p) => p.id));
              return {
                ...prev,
                [workingRun.id]: {
                  modelProposals: [
                    ...current.modelProposals,
                    ...resp.modelProposals.filter((p) => !seenModels.has(p.id)),
                  ],
                  manuscriptPatches: [
                    ...current.manuscriptPatches,
                    ...resp.manuscriptPatches.filter((p) => !seenPatches.has(p.id)),
                  ],
                },
              };
            });
            workingRun = updateSegmentCheckpoint(workingRun, targetIdx, project.revision, {
              status: 'completed',
              findingsCount: findingIds.length,
              findingIds,
              completedAt: new Date().toISOString(),
            });
            upsertRun(workingRun);
            if (workingRun.status === 'completed') {
              onRecordSyncCheckpoint?.(
                workingRun.syncDirection ?? syncDirection,
                `Completed checkpointed sync across ${workingRun.segments.length} segment(s) at r${workingRun.baseRevision}.`
              );
            }
          } else {
            const planSegment = diagPlan?.segments[targetIdx];
            if (!planSegment || !onRunSemanticDiagnostics) break;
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
          }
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
        `Checkpointed ${workingRun.mode} run status: ${workingRun.status} (${workingRun.segments.filter((s) => s.status === 'completed').length}/${workingRun.segments.length} segments completed).`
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
            category: issue.category ?? 'continuity',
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
      className="pcc-canon-surface space-y-3 rounded-xl p-4 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Checkpointed Complete-Scope Analysis &amp; Sync Plan
          </h3>
          <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
            Explicit segment plan for both Diagnostics and Manuscript ↔ Model Sync with cost/token disclosure, manual step or bounded batch execution, resume-from-checkpoint, and honest partial coverage tracking.
          </p>
        </div>
        {runs.length > 1 && (
          <label className="space-y-1">
            <span className="block text-[10px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Saved Checkpointed Runs ({runs.length})
            </span>
            <select
              data-testid="checkpoint-saved-runs-select"
              value={activeRun?.id ?? ''}
              onChange={(e) => setSelectedRunId(e.target.value)}
              className={`${ATELIER_SELECT} py-1 text-xs`}
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.mode.toUpperCase()} · {r.mode === 'sync' ? r.syncDirection ?? 'manuscript-to-model' : r.scope} · r{r.baseRevision} ({r.status})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Plan Configuration Row */}
      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-pcc-line bg-pcc-canvas/70 p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70">
        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Run Type</span>
          <select
            data-testid="checkpoint-run-mode-select"
            value={runMode}
            onChange={(e) => setRunMode(e.target.value as 'diagnostics' | 'sync')}
            className={`${ATELIER_SELECT} py-1 text-xs`}
          >
            <option value="diagnostics">Diagnostics Scan</option>
            <option value="sync">Manuscript ↔ Model Sync</option>
          </select>
        </label>
        {runMode === 'diagnostics' ? (
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Run Scope</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'full' | 'changed')}
              className={`${ATELIER_SELECT} py-1 text-xs`}
            >
              <option value="full">Complete Manuscript</option>
              <option value="changed">Changed Scope Since Baseline</option>
            </select>
          </label>
        ) : (
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Sync Direction</span>
            <select
              data-testid="checkpoint-sync-direction-select"
              value={syncDirection}
              onChange={(e) =>
                setSyncDirection(
                  e.target.value as 'manuscript-to-model' | 'model-to-manuscript'
                )
              }
              className={`${ATELIER_SELECT} py-1 text-xs`}
            >
              <option value="manuscript-to-model">Manuscript → World Model</option>
              <option value="model-to-manuscript">World Model → Manuscript</option>
            </select>
          </label>
        )}
        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Execution Mode</span>
          <select
            value={executionMode}
            onChange={(e) =>
              setExecutionMode(e.target.value as 'manual-step' | 'bounded-batch')
            }
            className={`${ATELIER_SELECT} py-1 text-xs`}
          >
            <option value="manual-step">Manual Step (1 segment / click)</option>
            <option value="bounded-batch">Bounded Batch (Opt-in cap)</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Max Calls Cap</span>
          <input
            type="number"
            min={1}
            max={20}
            value={maxCallsBudget}
            onChange={(e) => setMaxCallsBudget(Number(e.target.value) || 1)}
            className={`${ATELIER_INPUT} w-20 py-1 font-mono text-xs pcc-tabular`}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Token Ceiling</span>
          <input
            type="number"
            min={500}
            max={40_000}
            step={500}
            value={maxTokensBudget}
            onChange={(e) => setMaxTokensBudget(Number(e.target.value) || 1000)}
            className={`${ATELIER_INPUT} w-24 py-1 font-mono text-xs pcc-tabular`}
          />
        </label>
        <button
          type="button"
          data-testid="create-checkpoint-plan-btn"
          onClick={handlePlanRun}
          className={ATELIER_BTN_PRIMARY}
        >
          Plan Checkpointed {runMode === 'sync' ? 'Sync' : 'Diagnostics'} Run
        </button>
      </div>

      {activeRun && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="pcc-tabular text-pcc-ink dark:text-pcc-dark-ink">
              <strong>Mode:</strong> {activeRun.mode.toUpperCase()}
              {activeRun.mode === 'sync' && activeRun.syncDirection
                ? ` (${activeRun.syncDirection})`
                : ` (${activeRun.scope})`}{' '}
              · <strong>Status:</strong>{' '}
              <AtelierStatusBadge
                tone={isStale ? 'belief' : 'action'}
                label={effectiveStatus ?? 'planned'}
              />{' '}
              · Base rev r{activeRun.baseRevision} ·{' '}
              {activeRun.callsExecuted}/{activeRun.maxCallsBudget} calls used · ~{activeRun.tokensEstimatedTotal.toLocaleString()} est. tokens total
            </div>
            <div className="flex flex-wrap gap-1.5">
              {!busy &&
                nextPendingIdx !== null &&
                !isStale &&
                aiConfigured &&
                (activeRun.mode === 'sync' || Boolean(onRunSemanticDiagnostics)) && (
                <>
                  <button
                    type="button"
                    data-testid="run-next-segment-btn"
                    onClick={() => void executeSegments('single')}
                    className={ATELIER_BTN_PRIMARY}
                  >
                    Run Next Pending Segment (#{nextPendingIdx + 1})
                  </button>
                  {activeRun.executionMode === 'bounded-batch' && (
                    <button
                      type="button"
                      data-testid="run-bounded-batch-btn"
                      onClick={() => void executeSegments('batch')}
                      className={ATELIER_BTN_SECONDARY}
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
                  className={ATELIER_BTN_DANGER}
                >
                  Pause / Cancel
                </button>
              )}
              {onReviewUnifiedProposal &&
                activeSyncAccumulated &&
                (activeSyncAccumulated.modelProposals.length > 0 ||
                  activeSyncAccumulated.manuscriptPatches.length > 0) && (
                  <button
                    type="button"
                    data-testid="stage-checkpoint-sync-e3-btn"
                    onClick={() => {
                      const proposal = buildUnifiedProposalFromSyncItems({
                        project,
                        modelProposals: activeSyncAccumulated.modelProposals,
                        manuscriptPatches: activeSyncAccumulated.manuscriptPatches,
                      });
                      onReviewUnifiedProposal(proposal);
                    }}
                    className={ATELIER_BTN_PRIMARY}
                  >
                    Stage Sync Proposals in E3 ({activeSyncAccumulated.modelProposals.length + activeSyncAccumulated.manuscriptPatches.length})
                  </button>
                )}
              <button
                type="button"
                data-testid="reconcile-local-btn"
                onClick={handleReconcileLocal}
                className={ATELIER_BTN_SECONDARY}
              >
                Reconcile Findings (Local)
              </button>
              {aiConfigured && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReconcileAi()}
                  className={ATELIER_BTN_SECONDARY}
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
              className="rounded-lg border border-pcc-stale-ink/40 bg-pcc-stale p-2.5 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
            >
              <strong>Stale Revision Freeze:</strong> Manuscript changed from r{activeRun.baseRevision} to r{project.revision}. Existing findings remain preserved; create a fresh plan before scanning more segments.
            </div>
          )}

          {/* Segment Table */}
          <div className="overflow-x-auto rounded-lg border border-pcc-line dark:border-pcc-dark-line">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="bg-pcc-mat text-pcc-secondary dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary">
                <tr>
                  <th className="px-2.5 py-1.5 font-semibold">Seg</th>
                  <th className="px-2.5 py-1.5 font-semibold">Sections</th>
                  <th className="px-2.5 py-1.5 font-semibold">Status</th>
                  <th className="px-2.5 py-1.5 font-semibold pcc-tabular">Chars / Est. Tokens</th>
                  <th className="px-2.5 py-1.5 font-semibold">Attempt Key</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pcc-line/70 dark:divide-pcc-dark-line/70">
                {activeRun.segments.map((seg) => (
                  <tr key={seg.attemptKey}>
                    <td className="px-2.5 py-1.5 font-mono pcc-tabular text-pcc-ink dark:text-pcc-dark-ink">
                      #{seg.segmentIndex + 1}
                    </td>
                    <td className="px-2.5 py-1.5 text-pcc-ink dark:text-pcc-dark-ink">
                      {seg.sectionTitles.join(', ') || 'Model / Empty'}
                    </td>
                    <td className="px-2.5 py-1.5 font-semibold uppercase text-pcc-ink dark:text-pcc-dark-ink">
                      {seg.status}
                      {seg.errorMessage ? ` — ${seg.errorMessage}` : ''}
                    </td>
                    <td className="px-2.5 py-1.5 pcc-tabular text-pcc-secondary dark:text-pcc-dark-secondary">
                      {seg.inputChars.toLocaleString()} / ~{seg.estimatedTokens.toLocaleString()}
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
                      {seg.attemptKey}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(reconcileResult || activeRun.reconciliationSummary) && (
            <div className="pcc-reference-surface space-y-1 rounded-lg p-3 text-[11px]">
              <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Cross-Segment Reconciliation &amp; Coverage
              </div>
              <p className="text-pcc-secondary dark:text-pcc-dark-secondary">
                {reconcileResult?.reconciliationSummary ?? activeRun.reconciliationSummary}
              </p>
              {(reconcileResult?.crossSegmentLinks ?? activeRun.crossSegmentLinks).length > 0 && (
                <ul className="list-disc pl-4 text-pcc-secondary dark:text-pcc-dark-secondary">
                  {(reconcileResult?.crossSegmentLinks ?? activeRun.crossSegmentLinks).map((link, idx) => (
                    <li key={idx}>{link}</li>
                  ))}
                </ul>
              )}
              {activeRun.uncoveredNotes.length > 0 && (
                <p className="font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                  Coverage Caveats: {activeRun.uncoveredNotes.join(' ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {errorMessage && (
        <AtelierAsyncBanner tone="danger" role="alert" phaseLabel={errorMessage} />
      )}
      {statusMessage && (
        <AtelierAsyncBanner tone="canon" phaseLabel={statusMessage} />
      )}
    </div>
  );
};
