import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  FolderGit2,
  GitCompare,
  GitFork,
  RefreshCw,
  Sparkles,
  XCircle,
} from './StoryLabIcons';
import type { CreativeProject } from '../../shared/types';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes';
import type { AlternativeCompareResponse } from '../../shared/narrativeAiSchemas';
import {
  buildStoryMultiverseGraph,
  compareProjectsLocally,
} from '../../lib/narrative/multiverse/alternativeProjectEngine';
import {
  buildSelectiveTransferPlan,
  compileSelectiveTransferProposal,
  type SelectiveTransferDecision,
  type TransferResolutionAction,
} from '../../lib/narrative/multiverse/selectiveTransferEngine';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { guardActionUnderReaderScope, type ReaderPerspectiveState } from '../../lib/narrative/readerScope';
import { isAbortError, requestAlternativeProjectsComparison } from '../../services/apiClient';

interface StoryMultiversePanelProps {
  projects: CreativeProject[];
  activeProjectId: string | null;
  readerPerspectiveState: ReaderPerspectiveState;
  onExitReaderMode: () => void;
  onOpenProject: (projectId: string) => void;
  onCreateBlankAlternative: (sourceProject: CreativeProject, newName: string) => Promise<{
    ok: boolean;
    error?: string;
    alternativeProjectName?: string;
    alternativeProjectId?: string;
  }>;
  onStageTransferProposalForTarget: (
    targetProject: CreativeProject,
    proposal: UnifiedProposal
  ) => void;
}

type MultiverseTab = 'lineage' | 'compare' | 'transfer';

export const StoryMultiversePanel: React.FC<StoryMultiversePanelProps> = ({
  projects,
  activeProjectId,
  readerPerspectiveState,
  onExitReaderMode,
  onOpenProject,
  onCreateBlankAlternative,
  onStageTransferProposalForTarget,
}) => {
  const [tab, setTab] = useState<MultiverseTab>('lineage');
  const readerGuard = guardActionUnderReaderScope('alternative-compare', readerPerspectiveState);

  const nodes = useMemo(() => buildStoryMultiverseGraph(projects), [projects]);

  // Quick branch creation state (never auto-switches!)
  const [branchSourceId, setBranchSourceId] = useState<string>(
    activeProjectId || projects[0]?.id || ''
  );
  const [branchName, setBranchName] = useState('');
  const [branchFeedback, setBranchFeedback] = useState<{
    ok: boolean;
    message: string;
    createdId?: string;
  } | null>(null);

  // Compare state
  const [leftId, setLeftId] = useState<string>(activeProjectId || projects[0]?.id || '');
  const [rightId, setRightId] = useState<string>(
    projects.find((p) => p.id !== (activeProjectId || projects[0]?.id))?.id || projects[0]?.id || ''
  );
  const [aiCompareLoading, setAiCompareLoading] = useState(false);
  const [aiCompareError, setAiCompareError] = useState<string | null>(null);
  const [aiCompareResult, setAiCompareResult] = useState<AlternativeCompareResponse | null>(null);
  const compareAbortRef = useRef<AbortController | null>(null);

  // Selective Transfer state
  const [transferSourceId, setTransferSourceId] = useState<string>(
    projects.find((p) => p.id !== (activeProjectId || projects[0]?.id))?.id || projects[0]?.id || ''
  );
  const [transferTargetId, setTransferTargetId] = useState<string>(
    activeProjectId || projects[0]?.id || ''
  );
  const [decisionMap, setDecisionMap] = useState<Record<string, SelectiveTransferDecision>>({});
  const [transferErrors, setTransferErrors] = useState<string[]>([]);

  const leftProject = projects.find((p) => p.id === leftId) ?? null;
  const rightProject = projects.find((p) => p.id === rightId) ?? null;
  const localComparison = useMemo(
    () =>
      leftProject && rightProject && leftProject.id !== rightProject.id
        ? compareProjectsLocally(leftProject, rightProject)
        : null,
    [leftProject, rightProject]
  );

  const transferSource = projects.find((p) => p.id === transferSourceId) ?? null;
  const transferTarget = projects.find((p) => p.id === transferTargetId) ?? null;
  const transferPlan = useMemo(
    () =>
      transferSource && transferTarget && transferSource.id !== transferTarget.id
        ? buildSelectiveTransferPlan(transferSource, transferTarget)
        : null,
    [transferSource, transferTarget]
  );

  if (!readerGuard.allowed) {
    return (
      <div
        className="rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-950"
        data-testid="multiverse-reader-mode-gate"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">
              Reader Mode Active — Story Multiverse &amp; Selective Transfer Require Author Mode
            </h3>
            <p className="text-xs leading-relaxed text-amber-900">{readerGuard.reason}</p>
            <button
              type="button"
              onClick={onExitReaderMode}
              className="rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800"
            >
              Exit Reader Mode
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleBranchProject = async () => {
    const src = projects.find((p) => p.id === branchSourceId);
    if (!src) return;
    const cleanName = branchName.trim() || `${src.name} (Alternative Branch)`;
    const res = await onCreateBlankAlternative(src, cleanName);
    if (res.ok) {
      setBranchName('');
      setBranchFeedback({
        ok: true,
        message: `Created independent branch "${res.alternativeProjectName}". Stayed on current project.`,
        createdId: res.alternativeProjectId,
      });
    } else {
      setBranchFeedback({
        ok: false,
        message: res.error || 'Could not create alternative branch.',
      });
    }
  };

  const handleRunAiQualitativeCompare = async () => {
    if (!leftProject || !rightProject || !localComparison) return;
    setAiCompareError(null);
    setAiCompareLoading(true);
    const controller = new AbortController();
    compareAbortRef.current = controller;

    try {
      const toSummary = (p: CreativeProject) => ({
        sectionSnippets: manuscriptSections(p)
          .slice(0, 6)
          .map((s) => ({ title: s.title || s.id, excerpt: s.text.slice(0, 1500) })),
        entities: (p.snapshot.entities ?? [])
          .filter((e) => !e.excluded && e.category !== 'scene')
          .slice(0, 20)
          .map((e) => `${e.name}: ${e.description.slice(0, 120)}`),
        storyBible: Object.fromEntries(
          Object.entries(p.snapshot.storyBible)
            .filter(([, v]) => Boolean(v?.value))
            .map(([k, v]) => [k, (v?.value ?? '').slice(0, 400)])
        ),
      });

      const res = await requestAlternativeProjectsComparison(
        {
          leftProjectName: leftProject.name,
          rightProjectName: rightProject.name,
          leftSummary: toSummary(leftProject),
          rightSummary: toSummary(rightProject),
          localDiffSummary: `Modified sections: ${localComparison.summaryCounts.modifiedSections}, Changed entities: ${localComparison.summaryCounts.changedEntities}, Story Bible diffs: ${localComparison.summaryCounts.changedStoryBibleFields}.`,
          language: 'en',
        },
        controller.signal
      );
      setAiCompareResult(res);
    } catch (err) {
      if (isAbortError(err)) {
        setAiCompareError('AI qualitative comparison cancelled.');
      } else {
        setAiCompareError(
          err instanceof Error
            ? `Remote AI comparison failed (no fake fallback generated): ${err.message}`
            : 'Remote AI comparison failed.'
        );
      }
    } finally {
      setAiCompareLoading(false);
      compareAbortRef.current = null;
    }
  };

  const getDecisionFor = (candidateId: string, defaultAction: TransferResolutionAction) =>
    decisionMap[candidateId] ?? {
      candidateId,
      selected: false,
      resolution: defaultAction,
    };

  const updateDecision = (
    candidateId: string,
    defaultAction: TransferResolutionAction,
    patch: Partial<SelectiveTransferDecision>
  ) => {
    setTransferErrors([]);
    setDecisionMap((prev) => {
      const base = prev[candidateId] ?? {
        candidateId,
        selected: false,
        resolution: defaultAction,
      };
      return {
        ...prev,
        [candidateId]: { ...base, ...patch },
      };
    });
  };

  const handlePreviewTransfer = () => {
    if (!transferSource || !transferTarget || !transferPlan) return;
    const decisions = transferPlan.candidates.map((c) =>
      getDecisionFor(c.id, c.recommendedAction)
    );
    const compiled = compileSelectiveTransferProposal({
      sourceProject: transferSource,
      targetProject: transferTarget,
      plan: transferPlan,
      decisions,
      readerState: readerPerspectiveState,
    });
    if (!compiled.proposal) {
      setTransferErrors(compiled.errors);
      return;
    }
    setTransferErrors(compiled.errors);
    onStageTransferProposalForTarget(transferTarget, compiled.proposal);
  };

  return (
    <div className="space-y-4" data-testid="story-multiverse-panel">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'lineage', label: 'Story Multiverse Lineage', icon: FolderGit2 },
              { id: 'compare', label: 'Compare Alternatives', icon: GitCompare },
              { id: 'transfer', label: 'Selective Transfer / Merge', icon: ArrowRightLeft },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  active
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {item.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-stone-500">
          {projects.length} independent project(s) · Zero silent auto-switching
        </span>
      </div>

      {/* TAB 1: Story Multiverse Lineage */}
      {tab === 'lineage' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              Branch an Independent Alternative Project
            </h3>
            <div className="mt-2 grid gap-2 md:grid-cols-12">
              <select
                value={branchSourceId}
                onChange={(e) => setBranchSourceId(e.target.value)}
                aria-label="Source project to branch"
                className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs md:col-span-4"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="New independent project name..."
                aria-label="New independent branch name"
                className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs md:col-span-5"
              />
              <button
                type="button"
                onClick={handleBranchProject}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-900 md:col-span-3"
              >
                <GitFork className="h-3.5 w-3.5" /> Create Alternative
              </button>
            </div>
            {branchFeedback && (
              <div
                className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  branchFeedback.ok
                    ? 'border-teal-200 bg-teal-50 text-teal-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                <span>{branchFeedback.message}</span>
                {branchFeedback.ok && branchFeedback.createdId && (
                  <button
                    type="button"
                    onClick={() => onOpenProject(branchFeedback.createdId!)}
                    className="rounded border border-teal-700 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-900 hover:bg-teal-100"
                  >
                    Open Alternative
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {nodes.map((node) => {
              const isCurrent = node.project.id === activeProjectId;
              return (
                <div
                  key={node.project.id}
                  className={`rounded-xl border p-4 ${
                    isCurrent
                      ? 'border-amber-600 bg-amber-50/40'
                      : 'border-stone-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-sm font-semibold text-stone-900">
                          {node.project.name}
                        </h4>
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                          r{node.project.revision}
                        </span>
                        {isCurrent && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                            Active Project
                          </span>
                        )}
                        {node.isAlternative && (
                          <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                            Alternative Branch
                          </span>
                        )}
                      </div>
                      {node.parentProjectName && (
                        <p className="mt-1 text-[11px] text-stone-600">
                          Branched from <strong>{node.parentProjectName}</strong> (r
                          {node.parentBaseRevision})
                          {node.parentDeleted && (
                            <span className="ml-1.5 font-medium text-amber-800">
                              — Original parent deleted; independent branch intact
                            </span>
                          )}
                        </p>
                      )}
                      {node.appliedPatchSummary && (
                        <p className="mt-1 text-[11px] text-stone-500">
                          {node.appliedPatchSummary}
                        </p>
                      )}
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onOpenProject(node.project.id)}
                        className="shrink-0 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-800 hover:bg-stone-50"
                      >
                        Open
                      </button>
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-stone-500">
                    <span>{manuscriptSections(node.project).length} scene(s)</span>
                    <span>{node.childProjectIds.length} child branch(es)</span>
                    <span>{node.sandboxCount} active Story Lab sandbox(es)</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Alternative Comparison */}
      {tab === 'compare' && (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 md:grid-cols-12">
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-stone-700">Base / Left Project</span>
              <select
                value={leftId}
                onChange={(e) => {
                  setLeftId(e.target.value);
                  setAiCompareResult(null);
                }}
                className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-stone-700">Alternative / Right Project</span>
              <select
                value={rightId}
                onChange={(e) => {
                  setRightId(e.target.value);
                  setAiCompareResult(null);
                }}
                className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end md:col-span-2">
              {aiCompareLoading ? (
                <button
                  type="button"
                  onClick={() => compareAbortRef.current?.abort()}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-800"
                >
                  <XCircle className="h-3.5 w-3.5" /> Cancel
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!localComparison}
                  onClick={handleRunAiQualitativeCompare}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" /> AI Compare
                </button>
              )}
            </div>
          </div>

          {aiCompareError && (
            <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
              <span>{aiCompareError}</span>
              <button
                type="button"
                onClick={handleRunAiQualitativeCompare}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <RefreshCw className="h-3 w-3" /> Retry
              </button>
            </div>
          )}

          {!localComparison ? (
            <p className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500">
              Select two distinct projects above to view exact local structural and manuscript
              differences.
            </p>
          ) : (
            <>
              {/* Summary Strip (Measured counts only — ZERO quality scores) */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-stone-200 bg-white p-3">
                  <p className="text-[11px] text-stone-500">Lineage</p>
                  <p className="text-sm font-semibold capitalize text-stone-900">
                    {localComparison.lineageRelation}
                  </p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-white p-3">
                  <p className="text-[11px] text-stone-500">Scenes Changed / Added</p>
                  <p className="text-sm font-semibold tabular-nums text-stone-900">
                    {localComparison.summaryCounts.modifiedSections} /{' '}
                    {localComparison.summaryCounts.addedSections}
                  </p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-white p-3">
                  <p className="text-[11px] text-stone-500">Entities Changed</p>
                  <p className="text-sm font-semibold tabular-nums text-stone-900">
                    {localComparison.summaryCounts.changedEntities}
                  </p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-white p-3">
                  <p className="text-[11px] text-stone-500">Story Bible Diffs</p>
                  <p className="text-sm font-semibold tabular-nums text-stone-900">
                    {localComparison.summaryCounts.changedStoryBibleFields}
                  </p>
                </div>
              </div>

              {/* Exact Local Section Diffs */}
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-600">
                  Deterministic Manuscript &amp; Canon Differences
                </h4>
                <div className="space-y-2">
                  {localComparison.sectionDiffs.map((sd) => (
                    <div
                      key={sd.key}
                      className="rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-stone-900">{sd.title}</span>
                        <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-800">
                          {sd.status} ({sd.charDelta >= 0 ? `+${sd.charDelta}` : sd.charDelta}{' '}
                          chars)
                        </span>
                      </div>
                      {sd.status !== 'unchanged' && (
                        <div className="mt-2 grid gap-2 md:grid-cols-2">
                          <div className="rounded border border-stone-200 bg-white p-2 text-[11px] text-stone-600">
                            <p className="font-semibold text-stone-800">
                              {localComparison.baseProjectName}
                            </p>
                            <p className="mt-0.5">{sd.baseExcerpt || '(absent)'}</p>
                          </div>
                          <div className="rounded border border-teal-200 bg-white p-2 text-[11px] text-stone-700">
                            <p className="font-semibold text-teal-900">
                              {localComparison.altProjectName}
                            </p>
                            <p className="mt-0.5">{sd.altExcerpt || '(absent)'}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Bounded Qualitative AI Comparison (when requested) */}
              {aiCompareResult && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-xs">
                  <h4 className="font-semibold text-teal-950">
                    Qualitative AI Branch Comparison (No Numeric Quality Scores)
                  </h4>
                  <p className="mt-1.5 leading-relaxed text-stone-800">
                    {aiCompareResult.narrativeDivergenceSummary}
                  </p>
                  {aiCompareResult.thematicTradeoffs.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-stone-700">
                      {aiCompareResult.thematicTradeoffs.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-[11px] text-teal-800">{aiCompareResult.coverageNote}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: Selective Transfer / Merge */}
      {tab === 'transfer' && (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 md:grid-cols-12">
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-stone-700">Transfer FROM (Source, Read-Only)</span>
              <select
                value={transferSourceId}
                onChange={(e) => {
                  setTransferSourceId(e.target.value);
                  setDecisionMap({});
                  setTransferErrors([]);
                }}
                className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-stone-700">
                Transfer INTO (Target, Reviewed via E3)
              </span>
              <select
                value={transferTargetId}
                onChange={(e) => {
                  setTransferTargetId(e.target.value);
                  setDecisionMap({});
                  setTransferErrors([]);
                }}
                className="w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end md:col-span-2">
              <button
                type="button"
                disabled={!transferPlan || transferPlan.candidates.length === 0}
                onClick={handlePreviewTransfer}
                className="w-full rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40"
              >
                Preview in E3
              </button>
            </div>
          </div>

          {transferErrors.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
              <ul className="list-disc space-y-1 pl-4">
                {transferErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {!transferPlan ? (
            <p className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500">
              Choose two different projects to inspect transferable scenes, entities, relationships,
              and Story Bible rules.
            </p>
          ) : transferPlan.candidates.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500">
              No differing transferable items detected between “{transferPlan.sourceProjectName}”
              and “{transferPlan.targetProjectName}”.
            </p>
          ) : (
            <div className="space-y-2">
              {transferPlan.candidates.map((cand) => {
                const dec = getDecisionFor(cand.id, cand.recommendedAction);
                return (
                  <div
                    key={cand.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          checked={dec.selected}
                          onChange={(e) =>
                            updateDecision(cand.id, cand.recommendedAction, {
                              selected: e.target.checked,
                              resolution:
                                e.target.checked && dec.resolution === 'skip'
                                  ? cand.matchConfidence === 'ambiguous-name-only'
                                    ? 'create-new'
                                    : cand.recommendedAction
                                  : dec.resolution,
                            })
                          }
                          aria-label={`Select transfer item ${cand.sourceLabel}`}
                        />
                        <span className="font-semibold text-stone-900">{cand.sourceLabel}</span>
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] uppercase text-stone-600">
                          {cand.kind}
                        </span>
                        {cand.matchConfidence === 'lineage-matched' && (
                          <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                            Lineage Matched
                          </span>
                        )}
                        {cand.matchConfidence === 'ambiguous-name-only' && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                            Ambiguous Name Collision — Choose Explicitly
                          </span>
                        )}
                        {cand.matchConfidence === 'new-in-target' && (
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-900">
                            New in Target
                          </span>
                        )}
                      </div>
                      <p className="mt-1 pl-5 text-[11px] text-stone-600">{cand.sourceSummary}</p>
                    </div>

                    <select
                      value={dec.resolution}
                      onChange={(e) => {
                        const nextRes = e.target.value as TransferResolutionAction;
                        updateDecision(cand.id, cand.recommendedAction, {
                          resolution: nextRes,
                          selected: nextRes !== 'skip',
                          explicitTargetId: nextRes === 'map-to-existing' ? cand.matchedTargetId : undefined,
                        });
                      }}
                      aria-label={`Resolution action for ${cand.sourceLabel}`}
                      className="rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs"
                    >
                      {cand.matchedTargetId && (
                        <option value="map-to-existing">
                          Map onto “{cand.matchedTargetLabel}”
                        </option>
                      )}
                      {cand.kind !== 'section-text' && cand.kind !== 'story-bible-field' && (
                        <option value="create-new">Create New in Target</option>
                      )}
                      <option value="skip">Skip</option>
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
