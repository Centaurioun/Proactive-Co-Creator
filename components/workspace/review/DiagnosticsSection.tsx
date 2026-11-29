/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { ConsistencyIssue, ConsistencyIssueTarget, CreativeProject } from '../../../shared/types';
import type { ManuscriptSection, NarrativeIssue } from '../../../shared/narrativeTypes';
import type { DiagnosticFixAlternative } from '../../../shared/narrativeAiSchemas';
import type { ClientBudgetDisclosure } from '../../../lib/narrative/aiBudgetClient';
import type { ReadinessItem } from '../../../lib/narrative/diagnostics/engine';
import type { CitationAnchorInput } from '../../../lib/narrative/context/citationAnchorResolver';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_QUIET,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../../ui/AtelierPrimitives';
import ProposalReviewPanel from './ProposalReviewPanel';
import {
  isProposalReviewContextCurrent,
  type PendingProposalReview,
  type ProposalReviewContext,
} from './proposalReviewContext';

export interface IssueFixEntry {
  context: ProposalReviewContext;
  source: 'local' | 'ai';
  alternatives: DiagnosticFixAlternative[];
}

interface SemanticAnalysisPanelProps {
  project: CreativeProject;
  sections: ManuscriptSection[];
  aiConfigured: boolean;
  diagScope: 'full' | 'scene' | 'entity' | 'changed';
  setDiagScope: (scope: 'full' | 'scene' | 'entity' | 'changed') => void;
  diagTargetId: string;
  setDiagTargetId: (id: string) => void;
  diagSegmentIndex?: number;
  setDiagSegmentIndex?: (index: number) => void;
  diagSegmentCount?: number;
  diagCoverageSummary?: string;
  diagOmittedCount?: number;
  diagBusy: boolean;
  diagBudget: ClientBudgetDisclosure;
  diagError: string;
  diagMessage: string;
  onResetDiagnosticScope: () => void;
  onRunSemanticDiagnostics: () => void;
  onCancelSemanticDiagnostics?: () => void;
}

const SemanticAnalysisPanel: React.FC<SemanticAnalysisPanelProps> = ({
  project,
  sections,
  aiConfigured,
  diagScope,
  setDiagScope,
  diagTargetId,
  setDiagTargetId,
  diagSegmentIndex = 0,
  setDiagSegmentIndex,
  diagSegmentCount = 1,
  diagCoverageSummary,
  diagBusy,
  diagBudget,
  diagError,
  diagMessage,
  onResetDiagnosticScope,
  onRunSemanticDiagnostics,
  onCancelSemanticDiagnostics,
}) => (
  <div className="space-y-2.5 rounded-xl border border-pcc-line bg-pcc-canvas/70 p-3.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70">
    <h3 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Analyze Consistency (AI Semantic Pass)</h3>
    {!aiConfigured && (
      <AtelierAsyncBanner
        tone="belief"
        phaseLabel="No AI provider is currently connected"
        detail="Configure a provider in AI Settings; local deterministic checks and local fixes remain fully functional."
      />
    )}
    <div className="flex flex-wrap items-end gap-2">
      <label className="space-y-1">
        <span className="block font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Scope</span>
        <select
          value={diagScope}
          onChange={(e) => {
            onResetDiagnosticScope();
            setDiagScope(e.target.value as typeof diagScope);
            setDiagTargetId('');
          }}
          className={`${ATELIER_SELECT} py-1 text-xs`}
        >
          <option value="full">Full Project</option>
          <option value="changed">Changed Scope</option>
          <option value="scene" disabled={sections.length === 0}>Single Scene</option>
          <option value="entity" disabled={project.snapshot.entities.length === 0}>Single Entity</option>
        </select>
      </label>
      {diagScope === 'scene' && (
        <label className="space-y-1">
          <span className="block font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Scene</span>
          <select
            value={diagTargetId}
            onChange={(e) => {
              onResetDiagnosticScope();
              setDiagTargetId(e.target.value);
            }}
            className={`${ATELIER_SELECT} py-1 text-xs`}
          >
            <option value="">Select scene…</option>
            {sections.map((s) => <option key={s.id} value={s.id}>{s.title || s.kind}</option>)}
          </select>
        </label>
      )}
      {diagScope === 'entity' && (
        <label className="space-y-1">
          <span className="block font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Entity</span>
          <select
            value={diagTargetId}
            onChange={(e) => {
              onResetDiagnosticScope();
              setDiagTargetId(e.target.value);
            }}
            className={`${ATELIER_SELECT} py-1 text-xs`}
          >
            <option value="">Select entity…</option>
            {project.snapshot.entities.filter((e) => e.category !== 'scene').map((e) => (
              <option key={e.id ?? e.name} value={e.id ?? e.name}>{e.name}</option>
            ))}
          </select>
        </label>
      )}
      {diagSegmentCount > 1 && setDiagSegmentIndex && (
        <label className="space-y-1">
          <span className="block font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Segment</span>
          <select
            value={diagSegmentIndex}
            onChange={(e) => setDiagSegmentIndex(Number(e.target.value))}
            className={`${ATELIER_SELECT} py-1 text-xs`}
          >
            {Array.from({ length: diagSegmentCount }, (_, i) => (
              <option key={i} value={i}>Segment {i + 1} of {diagSegmentCount}</option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        disabled={diagBusy || !aiConfigured || !diagBudget.withinLimit || ((diagScope === 'scene' || diagScope === 'entity') && !diagTargetId)}
        onClick={onRunSemanticDiagnostics}
        className={ATELIER_BTN_PRIMARY}
      >
        {diagBusy
          ? 'Analyzing…'
          : diagSegmentCount > 1
            ? `Analyze Segment ${diagSegmentIndex + 1}/${diagSegmentCount} with AI`
            : 'Analyze Consistency with AI'}
      </button>
      {diagBusy && onCancelSemanticDiagnostics && (
        <button
          type="button"
          onClick={onCancelSemanticDiagnostics}
          className={ATELIER_BTN_DANGER}
        >
          Cancel
        </button>
      )}
    </div>
    {diagCoverageSummary && (
      <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
        Coverage: {diagCoverageSummary}
      </p>
    )}
    <p className="text-[11px] pcc-tabular text-pcc-muted dark:text-pcc-dark-muted">
      Preflight: {diagBudget.inputChars.toLocaleString()} / {diagBudget.maxInputChars.toLocaleString()} chars · ~{diagBudget.estimatedInputTokens.toLocaleString()} / {diagBudget.maxInputTokens.toLocaleString()} est. tokens.
    </p>
    {diagBudget.warning && <AtelierAsyncBanner tone="belief" phaseLabel={diagBudget.warning} />}
    {diagError && <AtelierAsyncBanner tone="danger" role="alert" phaseLabel={diagError} />}
    {diagMessage && <AtelierAsyncBanner tone="canon" phaseLabel={diagMessage} />}
  </div>
);

const NEXT_DISPOSITIONS = ['deferred', 'needs-clarification', 'intentional', 'resolved', 'dismissed'] as const;

interface IssueRegistryCardProps {
  project: CreativeProject;
  issue: NarrativeIssue;
  aiConfigured: boolean;
  isPanelOpen: boolean;
  isIssueFixLoading: boolean;
  fixEntry: IssueFixEntry | undefined;
  selectedFixId: string | undefined;
  reasonText: string;
  onChangeReason: (value: string) => void;
  onOpenFixesForIssue: (issue: NarrativeIssue) => void;
  onRequestAiFixesForIssue: (issue: NarrativeIssue) => void;
  onCloseFixPanel: () => void;
  onSelectFixId: (fixId: string) => void;
  onApplyDiagnosticFix?: (
    issueId: string,
    alternative: DiagnosticFixAlternative,
    expectedBaseRevision: number
  ) => Promise<{ ok: boolean; message: string }>;
  isCurrentProjectVersion: (context: ProposalReviewContext) => boolean;
  setFixError: (msg: string) => void;
  setFixStatusMessage: (msg: string) => void;
  onIssueDisposition: (issueId: string, disposition: NarrativeIssue['disposition'], reason: string) => void;
  onNavigateTarget?: (target: ConsistencyIssueTarget) => void;
  onNavigateIssueTarget: (targetId: string) => void;
  onInspectCitation?: (anchor: CitationAnchorInput) => void;
  onReturnToWriting?: (target?: ConsistencyIssueTarget, review?: PendingProposalReview) => void;
  openHistory: () => void;
}

const IssueRegistryCard: React.FC<IssueRegistryCardProps> = ({
  project,
  issue,
  aiConfigured,
  isPanelOpen,
  isIssueFixLoading,
  fixEntry,
  selectedFixId,
  reasonText,
  onChangeReason,
  onOpenFixesForIssue,
  onRequestAiFixesForIssue,
  onCloseFixPanel,
  onSelectFixId,
  onApplyDiagnosticFix,
  isCurrentProjectVersion,
  setFixError,
  setFixStatusMessage,
  onIssueDisposition,
  onNavigateTarget,
  onNavigateIssueTarget,
  onInspectCitation,
  onReturnToWriting,
  openHistory,
}) => {
  const fixesStale = Boolean(fixEntry && !isProposalReviewContextCurrent(project, fixEntry.context));
  const selectedFix =
    fixEntry?.alternatives.find((alternative) => alternative.id === selectedFixId) ?? fixEntry?.alternatives[0];
  const isTerminalDisposition = issue.disposition === 'resolved' || issue.disposition === 'dismissed';
  const availableTransitions = isTerminalDisposition
    ? []
    : NEXT_DISPOSITIONS.filter((next) => issue.disposition !== next);

  return (
    <article className="space-y-2.5 rounded-xl border border-pcc-line bg-pcc-canvas/40 p-3.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/40">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">{issue.title}</h4>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
            <AtelierStatusBadge tone="neutral" label={issue.disposition} />
            {issue.severity && <AtelierStatusBadge tone="danger" label={`Severity: ${issue.severity}`} />}
            {issue.certainty && <AtelierStatusBadge tone="belief" label={`Certainty: ${issue.certainty}`} />}
            <AtelierStatusBadge
              tone={issue.source === 'semantic-ai' ? 'inference' : 'action'}
              label={issue.source === 'semantic-ai' ? 'AI Semantic' : 'Local Check'}
            />
            <span className="text-pcc-muted dark:text-pcc-dark-muted">
              {issue.freshness}{issue.scopeLabel ? ` · ${issue.scopeLabel}` : ''}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" aria-expanded={isPanelOpen} className={ATELIER_BTN_SECONDARY} onClick={() => onOpenFixesForIssue(issue)}>
            Suggest Fixes
          </button>
        </div>
      </div>

      <p className="text-pcc-secondary dark:text-pcc-dark-secondary">{issue.reason}</p>

      {issue.affectedTargetIds && issue.affectedTargetIds.length > 0 && onNavigateTarget && (
        <div className="flex flex-wrap gap-1.5">
          {issue.affectedTargetIds.map((tid) => (
            <button
              key={tid}
              type="button"
              onClick={() => onNavigateIssueTarget(tid)}
              className="rounded-md border border-pcc-line bg-pcc-surface px-2.5 py-1 text-[11px] font-semibold text-pcc-action hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-action dark:hover:bg-pcc-dark-mat"
            >
              Jump to {tid.startsWith('story_bible:') ? `Story Bible (${tid.slice(12)})` : tid.slice(0, 18)}
            </button>
          ))}
        </div>
      )}

      {issue.anchors.map((anchor, index) => (
        <blockquote key={index} className="pcc-reference-surface pcc-editorial whitespace-pre-wrap break-words rounded-md p-2.5 text-sm">
          {anchor.excerpt}
          <span className="mt-1.5 flex flex-wrap items-center gap-2 font-sans text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
            <span className="pcc-tabular">Characters {anchor.start}–{anchor.end} · {anchor.sourceId.slice(0, 12)} · {anchor.version}</span>
            {onNavigateTarget && (
              <button
                type="button"
                onClick={() => onNavigateIssueTarget(anchor.sourceId)}
                className="font-semibold text-pcc-action underline hover:opacity-80 dark:text-pcc-dark-action"
              >
                Open excerpt
              </button>
            )}
            {onInspectCitation && (
              <button
                type="button"
                data-testid={`inspect-issue-citation-${issue.id}-${index}`}
                onClick={() => {
                  const isImmutableSource = (project.narrative?.sources ?? []).some(
                    (s) => s.id === anchor.sourceId
                  );
                  onInspectCitation({
                    id: `issue-anchor-${issue.id}-${index}`,
                    label: issue.title,
                    sourceKind: isImmutableSource ? 'immutable-source' : 'manuscript',
                    targetId: anchor.sourceId,
                    anchoredRevision: issue.detectedAtRevision,
                    startOffset: anchor.start,
                    endOffset: anchor.end,
                    archivedQuote: anchor.excerpt,
                    expectedDigest: anchor.digest,
                  });
                }}
                className="font-semibold text-pcc-inference-ink underline hover:opacity-80 dark:text-pcc-dark-inference-ink"
              >
                Inspect Citation Diff
              </button>
            )}
          </span>
        </blockquote>
      ))}

      {isPanelOpen && (
        <div className="pcc-draft-surface space-y-2.5 rounded-xl p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Safe Fix Alternatives (Review Before Applying)
            </h5>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!aiConfigured || isIssueFixLoading}
                onClick={() => onRequestAiFixesForIssue(issue)}
                className={ATELIER_BTN_PRIMARY}
              >
                {isIssueFixLoading ? 'Fetching AI fixes…' : 'Suggest AI Fixes'}
              </button>
              <button type="button" className={ATELIER_BTN_QUIET} onClick={onCloseFixPanel}>
                Close
              </button>
            </div>
          </div>
          {fixesStale && (
            <AtelierAsyncBanner
              tone="belief"
              role="alert"
              phaseLabel="Proposal is stale"
              detail="Project or manuscript revision changed since this proposal was generated. It remains visible for provenance and comparison, but cannot be applied."
            />
          )}
          {!fixEntry || fixEntry.alternatives.length === 0 ? (
            <p className="text-pcc-secondary dark:text-pcc-dark-secondary">
              No automatic deterministic fix matches this issue. Use &ldquo;Suggest AI Fixes&rdquo; (when AI is configured) or resolve manually via the Jump-to-Target link above.
            </p>
          ) : (
            <>
              {fixEntry.alternatives.length > 1 && (
                <label className="block max-w-md space-y-1 text-xs">
                  <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Choose a proposal to inspect</span>
                  <select
                    value={selectedFix?.id ?? ''}
                    onChange={(event) => onSelectFixId(event.target.value)}
                    className={`${ATELIER_SELECT} w-full py-1.5 text-xs`}
                  >
                    {fixEntry.alternatives.map((alternative) => (
                      <option key={alternative.id} value={alternative.id}>{alternative.title}</option>
                    ))}
                  </select>
                </label>
              )}
              {selectedFix && (
                <ProposalReviewPanel
                  project={project}
                  issue={issue}
                  alternative={selectedFix}
                  context={fixEntry.context}
                  source={fixEntry.source}
                  stale={fixesStale}
                  onAccept={
                    onApplyDiagnosticFix && !fixesStale && selectedFix.kind !== 'manual_guidance'
                      ? async () => {
                          if (!isCurrentProjectVersion(fixEntry.context)) {
                            setFixError('The project changed while this proposal was open. It remains unapplied; refresh before trying again.');
                            return;
                          }
                          const res = await onApplyDiagnosticFix(issue.id, selectedFix, fixEntry.context.baseRevision);
                          if (res.ok) {
                            setFixStatusMessage(res.message);
                            setFixError('');
                            onCloseFixPanel();
                          } else {
                            setFixError(res.message);
                          }
                        }
                      : undefined
                  }
                  onKeepCurrent={() =>
                    setFixStatusMessage(
                      `Current text is unchanged. The suggestion remains unapplied and the tracked issue remains ${issue.disposition}.`
                    )
                  }
                  onRefreshLocal={() => onOpenFixesForIssue(issue)}
                  onReturnToWriting={onReturnToWriting}
                  onOpenTarget={onNavigateIssueTarget}
                  onOpenHistory={openHistory}
                />
              )}
            </>
          )}
        </div>
      )}

      <div className="space-y-1.5 border-t border-pcc-line pt-2.5 dark:border-pcc-dark-line">
        <label className="block text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary" htmlFor={`issue-reason-${issue.id}`}>
          Disposition reason
        </label>
        <input
          id={`issue-reason-${issue.id}`}
          className={`${ATELIER_INPUT} w-full py-1 text-xs`}
          value={reasonText}
          placeholder="Required reason for marking intentional, deferred, resolved, or dismissed…"
          onChange={(event) => onChangeReason(event.target.value)}
        />
        <div className="flex flex-wrap gap-1.5">
          {availableTransitions.map((next) => (
            <button
              key={next}
              type="button"
              className={ATELIER_BTN_SECONDARY}
              disabled={!reasonText.trim()}
              onClick={() => onIssueDisposition(issue.id, next, reasonText)}
            >
              {next}
            </button>
          ))}
          {issue.disposition !== 'open' && (
            <button
              type="button"
              className={ATELIER_BTN_SECONDARY}
              onClick={() => onIssueDisposition(issue.id, 'open', reasonText || 'Reopened for review')}
            >
              Reopen
            </button>
          )}
        </div>
        {(issue.history?.length ?? 0) > 0 && (
          <details>
            <summary className="cursor-pointer text-pcc-secondary dark:text-pcc-dark-secondary">
              Disposition history ({issue.history.length})
            </summary>
            <ol className="mt-1 list-disc pl-5 text-pcc-secondary dark:text-pcc-dark-secondary">
              {issue.history.map((event, index) => (
                <li key={`${event.time}-${index}`}>
                  {event.disposition} · {event.reason} · r{event.projectRevision}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </article>
  );
};

interface DiagnosticsSectionProps {
  project: CreativeProject;
  sections: ManuscriptSection[];
  readiness: ReadinessItem[];
  issues: NarrativeIssue[];
  aiConfigured: boolean;
  diagScope: 'full' | 'scene' | 'entity' | 'changed';
  setDiagScope: (scope: 'full' | 'scene' | 'entity' | 'changed') => void;
  diagTargetId: string;
  setDiagTargetId: (id: string) => void;
  diagSegmentIndex?: number;
  setDiagSegmentIndex?: (index: number) => void;
  diagSegmentCount?: number;
  diagCoverageSummary?: string;
  diagOmittedCount?: number;
  diagBusy: boolean;
  diagBudget: ClientBudgetDisclosure;
  diagError: string;
  diagMessage: string;
  setDiagMessage: (msg: string) => void;
  onRunLocalDiagnostics?: () => void;
  onResetDiagnosticScope: () => void;
  onRunSemanticDiagnostics: () => void;
  onCancelSemanticDiagnostics?: () => void;
  dispositionFilter: 'all' | NarrativeIssue['disposition'];
  setDispositionFilter: (filter: 'all' | NarrativeIssue['disposition']) => void;
  fixError: string;
  setFixError: (msg: string) => void;
  fixStatusMessage: string;
  setFixStatusMessage: (msg: string) => void;
  fixPanelIssueId: string | null;
  setFixPanelIssueId: (id: string | null) => void;
  fixAlternativesByIssue: Record<string, IssueFixEntry>;
  selectedFixIds: Record<string, string>;
  setSelectedFixIds: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  fixLoadingIds: Set<string>;
  reasons: Record<string, string>;
  setReasons: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onOpenFixesForIssue: (issue: NarrativeIssue) => void;
  onRequestAiFixesForIssue: (issue: NarrativeIssue) => void;
  onApplyDiagnosticFix?: (
    issueId: string,
    alternative: DiagnosticFixAlternative,
    expectedBaseRevision: number
  ) => Promise<{ ok: boolean; message: string }>;
  isCurrentProjectVersion: (context: ProposalReviewContext) => boolean;
  onIssueDisposition: (issueId: string, disposition: NarrativeIssue['disposition'], reason: string) => void;
  onNavigateTarget?: (target: ConsistencyIssueTarget) => void;
  onNavigateIssueTarget: (targetId: string) => void;
  onInspectCitation?: (anchor: CitationAnchorInput) => void;
  onReturnToWriting?: (target?: ConsistencyIssueTarget, review?: PendingProposalReview) => void;
  openHistory: () => void;
  consistencyIssues?: ConsistencyIssue[];
  checkpointedRunPanel?: React.ReactNode;
}

export const DiagnosticsSection: React.FC<DiagnosticsSectionProps> = ({
  project,
  sections,
  readiness,
  issues,
  aiConfigured,
  diagScope,
  setDiagScope,
  diagTargetId,
  setDiagTargetId,
  diagSegmentIndex,
  setDiagSegmentIndex,
  diagSegmentCount,
  diagCoverageSummary,
  diagOmittedCount,
  diagBusy,
  diagBudget,
  diagError,
  diagMessage,
  setDiagMessage,
  onRunLocalDiagnostics,
  onResetDiagnosticScope,
  onRunSemanticDiagnostics,
  onCancelSemanticDiagnostics,
  dispositionFilter,
  setDispositionFilter,
  fixError,
  setFixError,
  fixStatusMessage,
  setFixStatusMessage,
  fixPanelIssueId,
  setFixPanelIssueId,
  fixAlternativesByIssue,
  selectedFixIds,
  setSelectedFixIds,
  fixLoadingIds,
  reasons,
  setReasons,
  onOpenFixesForIssue,
  onRequestAiFixesForIssue,
  onApplyDiagnosticFix,
  isCurrentProjectVersion,
  onIssueDisposition,
  onNavigateTarget,
  onNavigateIssueTarget,
  onInspectCitation,
  onReturnToWriting,
  openHistory,
  checkpointedRunPanel,
}) => {
  const [categoryFilter, setCategoryFilter] = React.useState<'all' | string>('all');
  const categories = React.useMemo(
    () => Array.from(new Set(issues.map((i) => i.category).filter(Boolean))),
    [issues]
  );

  const filteredIssues = issues.filter(
    (issue) =>
      (dispositionFilter === 'all' || issue.disposition === dispositionFilter) &&
      (categoryFilter === 'all' || issue.category === categoryFilter)
  );

  return (
    <section aria-labelledby="diagnostics-heading" className="pcc-canon-surface space-y-4 rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="diagnostics-heading" className="text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Narrative Diagnostics &amp; Safe Fixes
          </h2>
          <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
            Run local structural checks anytime without network calls, execute bounded checkpointed segments, or run scoped AI semantic analysis.
          </p>
        </div>
        {onRunLocalDiagnostics && (
          <button
            type="button"
            className={ATELIER_BTN_SECONDARY}
            onClick={() => {
              onRunLocalDiagnostics();
              setDiagMessage('Local deterministic checks synced into tracked issues.');
            }}
          >
            Run Local Checks
          </button>
        )}
      </div>

      {readiness.length > 0 && (
        <div className="pcc-reference-surface space-y-1 rounded-lg p-3 text-xs">
          <h3 className="font-semibold text-pcc-action dark:text-pcc-dark-action">
            Project Readiness Checklist ({readiness.length})
          </h3>
          <p className="text-pcc-secondary dark:text-pcc-dark-secondary">
            Optional setup reminders kept separate from actual continuity conflicts.
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-pcc-ink dark:text-pcc-dark-ink">
            {readiness.map((item) => (
              <li key={item.id}>{item.title} — {item.description}</li>
            ))}
          </ul>
        </div>
      )}

      {checkpointedRunPanel}

      <SemanticAnalysisPanel
        project={project}
        sections={sections}
        aiConfigured={aiConfigured}
        diagScope={diagScope}
        setDiagScope={setDiagScope}
        diagTargetId={diagTargetId}
        setDiagTargetId={setDiagTargetId}
        diagSegmentIndex={diagSegmentIndex}
        setDiagSegmentIndex={setDiagSegmentIndex}
        diagSegmentCount={diagSegmentCount}
        diagCoverageSummary={diagCoverageSummary}
        diagOmittedCount={diagOmittedCount}
        diagBusy={diagBusy}
        diagBudget={diagBudget}
        diagError={diagError}
        diagMessage={diagMessage}
        onResetDiagnosticScope={onResetDiagnosticScope}
        onRunSemanticDiagnostics={onRunSemanticDiagnostics}
        onCancelSemanticDiagnostics={onCancelSemanticDiagnostics}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Tracked Continuity Issues ({filteredIssues.length} of {issues.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {categories.length > 0 && (
              <select
                aria-label="Filter tracked issues by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className={`${ATELIER_SELECT} py-1 text-xs`}
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter tracked issues by disposition"
              value={dispositionFilter}
              onChange={(e) => setDispositionFilter(e.target.value as typeof dispositionFilter)}
              className={`${ATELIER_SELECT} py-1 text-xs`}
            >
              <option value="all">All dispositions</option>
              <option value="open">Open</option>
              <option value="deferred">Deferred</option>
              <option value="needs-clarification">Needs clarification</option>
              <option value="intentional">Intentional</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </div>
        </div>

        {fixError && <AtelierAsyncBanner tone="danger" role="alert" phaseLabel={fixError} />}
        {fixStatusMessage && <AtelierAsyncBanner tone="canon" phaseLabel={fixStatusMessage} />}

        {filteredIssues.length === 0 ? (
          <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
            No tracked issues match this filter. Click &ldquo;Run Local Checks&rdquo; to register any current conflicts.
          </p>
        ) : (
          filteredIssues.map((issue) => (
            <IssueRegistryCard
              key={issue.id}
              project={project}
              issue={issue}
              aiConfigured={aiConfigured}
              isPanelOpen={fixPanelIssueId === issue.id}
              isIssueFixLoading={fixLoadingIds.has(issue.id)}
              fixEntry={fixAlternativesByIssue[issue.id]}
              selectedFixId={selectedFixIds[issue.id] ?? fixAlternativesByIssue[issue.id]?.alternatives[0]?.id}
              reasonText={reasons[issue.id] ?? ''}
              onChangeReason={(val) => setReasons((previous) => ({ ...previous, [issue.id]: val }))}
              onOpenFixesForIssue={onOpenFixesForIssue}
              onRequestAiFixesForIssue={onRequestAiFixesForIssue}
              onCloseFixPanel={() => setFixPanelIssueId(null)}
              onSelectFixId={(fixId) => setSelectedFixIds((previous) => ({ ...previous, [issue.id]: fixId }))}
              onApplyDiagnosticFix={onApplyDiagnosticFix}
              isCurrentProjectVersion={isCurrentProjectVersion}
              setFixError={setFixError}
              setFixStatusMessage={setFixStatusMessage}
              onIssueDisposition={onIssueDisposition}
              onNavigateTarget={onNavigateTarget}
              onNavigateIssueTarget={onNavigateIssueTarget}
              onInspectCitation={onInspectCitation}
              onReturnToWriting={onReturnToWriting}
              openHistory={openHistory}
            />
          ))
        )}
      </div>
    </section>
  );
};
