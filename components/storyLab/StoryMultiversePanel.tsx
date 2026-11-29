import React, { useMemo, useRef, useState } from 'react';
import {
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
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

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
      <div data-testid="multiverse-reader-mode-gate">
        <AtelierAsyncBanner
          tone="belief"
          phaseLabel="Reader Mode Active — Story Multiverse & Selective Transfer Require Author Mode"
          detail={readerGuard.reason}
          actions={
            <button type="button" onClick={onExitReaderMode} className={ATELIER_BTN_PRIMARY}>
              Exit Reader Mode
            </button>
          }
          className="p-5"
        />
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
    <div className="space-y-4 text-pcc-ink dark:text-pcc-dark-ink" data-testid="story-multiverse-panel">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
        <div className={ATELIER_SEGMENT_GROUP}>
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
                className={ATELIER_SEGMENT_TAB(active)}
              >
                <Icon className="h-3.5 w-3.5" /> {item.label}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
          {projects.length} independent project(s) · Zero silent auto-switching
        </span>
      </div>

      {/* TAB 1: Story Multiverse Lineage */}
      {tab === 'lineage' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface rounded-xl p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-pcc-secondary dark:text-pcc-dark-secondary">
              Branch an Independent Alternative Project
            </h3>
            <div className="mt-2 grid gap-2 md:grid-cols-12">
              <select
                value={branchSourceId}
                onChange={(e) => setBranchSourceId(e.target.value)}
                aria-label="Source project to branch"
                className={`${ATELIER_SELECT} text-xs md:col-span-4`}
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
                className={`${ATELIER_INPUT} py-1.5 text-xs md:col-span-5`}
              />
              <button
                type="button"
                onClick={handleBranchProject}
                className={`${ATELIER_BTN_PRIMARY} md:col-span-3`}
              >
                <GitFork className="h-3.5 w-3.5" /> Create Alternative
              </button>
            </div>
            {branchFeedback && (
              <div className="mt-3">
                <AtelierAsyncBanner
                  tone={branchFeedback.ok ? 'canon' : 'danger'}
                  phaseLabel={branchFeedback.message}
                  actions={
                    branchFeedback.ok && branchFeedback.createdId ? (
                      <button
                        type="button"
                        onClick={() => onOpenProject(branchFeedback.createdId!)}
                        className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
                      >
                        Open Alternative
                      </button>
                    ) : undefined
                  }
                />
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
                      ? 'border-pcc-action bg-pcc-action/8 dark:border-pcc-dark-action dark:bg-pcc-dark-action/12'
                      : 'border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-surface'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          {node.project.name}
                        </h4>
                        <AtelierStatusBadge
                          tone="neutral"
                          hideGlyph
                          label={`r${node.project.revision}`}
                          className="font-mono text-[10px]"
                        />
                        {isCurrent && (
                          <AtelierStatusBadge tone="action" label="Active Project" />
                        )}
                        {node.isAlternative && (
                          <AtelierStatusBadge tone="inference" label="Alternative Branch" />
                        )}
                      </div>
                      {node.parentProjectName && (
                        <p className="mt-1 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                          Branched from <strong>{node.parentProjectName}</strong> (r
                          {node.parentBaseRevision})
                          {node.parentDeleted && (
                            <span className="ml-1.5 font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                              — Original parent deleted; independent branch intact
                            </span>
                          )}
                        </p>
                      )}
                      {node.appliedPatchSummary && (
                        <p className="mt-1 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                          {node.appliedPatchSummary}
                        </p>
                      )}
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onOpenProject(node.project.id)}
                        className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
                      >
                        Open
                      </button>
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-pcc-muted dark:text-pcc-dark-muted tabular-nums">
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
          <div className="pcc-reference-surface grid gap-3 rounded-xl p-4 md:grid-cols-12">
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                Base / Left Project
              </span>
              <select
                value={leftId}
                onChange={(e) => {
                  setLeftId(e.target.value);
                  setAiCompareResult(null);
                }}
                className={`${ATELIER_SELECT} w-full text-xs`}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                Alternative / Right Project
              </span>
              <select
                value={rightId}
                onChange={(e) => {
                  setRightId(e.target.value);
                  setAiCompareResult(null);
                }}
                className={`${ATELIER_SELECT} w-full text-xs`}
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
                  className={`${ATELIER_BTN_DANGER} w-full`}
                >
                  <XCircle className="h-3.5 w-3.5" /> Cancel
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!localComparison}
                  onClick={handleRunAiQualitativeCompare}
                  className={`${ATELIER_BTN_PRIMARY} w-full`}
                >
                  <Sparkles className="h-3.5 w-3.5" /> AI Compare
                </button>
              )}
            </div>
          </div>

          {aiCompareError && (
            <AtelierAsyncBanner
              tone="danger"
              role="alert"
              phaseLabel={aiCompareError}
              actions={
                <button
                  type="button"
                  onClick={handleRunAiQualitativeCompare}
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  <RefreshCw className="h-3 w-3" /> Retry
                </button>
              }
            />
          )}

          {!localComparison ? (
            <p className="rounded-xl border border-dashed border-pcc-control p-6 text-center text-xs text-pcc-muted dark:border-pcc-dark-control dark:text-pcc-dark-muted">
              Select two distinct projects above to view exact local structural and manuscript
              differences.
            </p>
          ) : (
            <>
              {/* Summary Strip (Measured counts only — ZERO quality scores) */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Lineage</p>
                  <p className="text-sm font-semibold capitalize text-pcc-ink dark:text-pcc-dark-ink">
                    {localComparison.lineageRelation}
                  </p>
                </div>
                <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    Scenes Changed / Added
                  </p>
                  <p className="text-sm font-semibold tabular-nums text-pcc-ink dark:text-pcc-dark-ink">
                    {localComparison.summaryCounts.modifiedSections} /{' '}
                    {localComparison.summaryCounts.addedSections}
                  </p>
                </div>
                <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    Entities Changed
                  </p>
                  <p className="text-sm font-semibold tabular-nums text-pcc-ink dark:text-pcc-dark-ink">
                    {localComparison.summaryCounts.changedEntities}
                  </p>
                </div>
                <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    Story Bible Diffs
                  </p>
                  <p className="text-sm font-semibold tabular-nums text-pcc-ink dark:text-pcc-dark-ink">
                    {localComparison.summaryCounts.changedStoryBibleFields}
                  </p>
                </div>
              </div>

              {/* Exact Local Section Diffs */}
              <div className="pcc-reference-surface rounded-xl p-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-pcc-secondary dark:text-pcc-dark-secondary">
                  Deterministic Manuscript &amp; Canon Differences
                </h4>
                <div className="space-y-2">
                  {localComparison.sectionDiffs.map((sd) => (
                    <div
                      key={sd.key}
                      className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          {sd.title}
                        </span>
                        <AtelierStatusBadge
                          tone={sd.status === 'unchanged' ? 'neutral' : 'action'}
                          hideGlyph
                          label={`${sd.status} (${sd.charDelta >= 0 ? `+${sd.charDelta}` : sd.charDelta} chars)`}
                          className="font-mono text-[10px] uppercase tabular-nums"
                        />
                      </div>
                      {sd.status !== 'unchanged' && (
                        <div className="mt-2 grid gap-2 md:grid-cols-2">
                          <div className="rounded-md border border-pcc-line bg-pcc-mat p-2 text-[11px] text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary">
                            <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                              {localComparison.baseProjectName}
                            </p>
                            <p className="mt-0.5 font-serif">{sd.baseExcerpt || '(absent)'}</p>
                          </div>
                          <div className="rounded-md border border-pcc-action/40 bg-pcc-action/6 p-2 text-[11px] text-pcc-ink dark:border-pcc-dark-action/40 dark:bg-pcc-dark-action/10 dark:text-pcc-dark-ink">
                            <p className="font-semibold text-pcc-action dark:text-pcc-dark-action">
                              {localComparison.altProjectName}
                            </p>
                            <p className="mt-0.5 font-serif">{sd.altExcerpt || '(absent)'}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Bounded Qualitative AI Comparison (when requested) */}
              {aiCompareResult && (
                <div className="pcc-draft-surface rounded-xl p-4 text-xs">
                  <h4 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    Qualitative AI Branch Comparison (No Numeric Quality Scores)
                  </h4>
                  <p className="mt-1.5 leading-relaxed text-pcc-ink dark:text-pcc-dark-ink">
                    {aiCompareResult.narrativeDivergenceSummary}
                  </p>
                  {aiCompareResult.thematicTradeoffs.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-pcc-secondary dark:text-pcc-dark-secondary">
                      {aiCompareResult.thematicTradeoffs.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    {aiCompareResult.coverageNote}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: Selective Transfer / Merge */}
      {tab === 'transfer' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface grid gap-3 rounded-xl p-4 md:grid-cols-12">
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                Transfer FROM (Source, Read-Only)
              </span>
              <select
                value={transferSourceId}
                onChange={(e) => {
                  setTransferSourceId(e.target.value);
                  setDecisionMap({});
                  setTransferErrors([]);
                }}
                className={`${ATELIER_SELECT} w-full text-xs`}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (r{p.revision})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs md:col-span-5">
              <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                Transfer INTO (Target, Reviewed via E3)
              </span>
              <select
                value={transferTargetId}
                onChange={(e) => {
                  setTransferTargetId(e.target.value);
                  setDecisionMap({});
                  setTransferErrors([]);
                }}
                className={`${ATELIER_SELECT} w-full text-xs`}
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
                className={`${ATELIER_BTN_PRIMARY} w-full`}
              >
                Preview in E3
              </button>
            </div>
          </div>

          {transferErrors.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-pcc-danger-ink/35 bg-pcc-danger p-3 text-xs text-pcc-danger-ink dark:border-pcc-dark-danger-ink/35 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
            >
              <ul className="list-disc space-y-1 pl-4">
                {transferErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {!transferPlan ? (
            <p className="rounded-xl border border-dashed border-pcc-control p-6 text-center text-xs text-pcc-muted dark:border-pcc-dark-control dark:text-pcc-dark-muted">
              Choose two different projects to inspect transferable scenes, entities, relationships,
              and Story Bible rules.
            </p>
          ) : transferPlan.candidates.length === 0 ? (
            <p className="rounded-xl border border-dashed border-pcc-control p-6 text-center text-xs text-pcc-muted dark:border-pcc-dark-control dark:text-pcc-dark-muted">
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
                    className="pcc-canon-surface flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 text-xs"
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
                        <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          {cand.sourceLabel}
                        </span>
                        <AtelierStatusBadge
                          tone="neutral"
                          hideGlyph
                          label={cand.kind}
                          className="text-[10px] uppercase"
                        />
                        {cand.matchConfidence === 'lineage-matched' && (
                          <AtelierStatusBadge tone="canon" label="Lineage Matched" />
                        )}
                        {cand.matchConfidence === 'ambiguous-name-only' && (
                          <AtelierStatusBadge
                            tone="belief"
                            label="Ambiguous Name Collision — Choose Explicitly"
                          />
                        )}
                        {cand.matchConfidence === 'new-in-target' && (
                          <AtelierStatusBadge tone="action" label="New in Target" />
                        )}
                      </div>
                      <p className="mt-1 pl-5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                        {cand.sourceSummary}
                      </p>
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
                      className={`${ATELIER_SELECT} text-xs`}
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
