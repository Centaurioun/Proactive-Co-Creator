import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CreativeProject } from '../../shared/types';
import {
  CitationAnchorInput,
  CitationDiffCardModel,
  resolveCitationDiffCard,
} from '../../lib/narrative/context/citationAnchorResolver';
import {
  assembleOperationContext,
  ContextInspectorReport,
  ContextOperationIntent,
  getLatestOperationContextReport,
} from '../../lib/narrative/context/contextAssembler';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import type { ReaderScopedProjection } from '../../lib/narrative/readerScope';
import {
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface ContextInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: CreativeProject;
  initialOperationIntent?: ContextOperationIntent;
  activeSectionId?: string;
  initialReport?: ContextInspectorReport | null;
  readerProjection?: ReaderScopedProjection;
  initialFilterTab?: 'planned' | 'omitted' | 'citations';
  focusCitationAnchor?: CitationAnchorInput | null;
  onOpenLocksManager?: () => void;
}

export const ContextInspectorModal: React.FC<ContextInspectorModalProps> = ({
  isOpen,
  onClose,
  project,
  initialOperationIntent = 'writing-assist',
  activeSectionId,
  initialReport,
  readerProjection,
  initialFilterTab = 'planned',
  focusCitationAnchor = null,
  onOpenLocksManager,
}) => {
  const [operationIntent, setOperationIntent] = useState<ContextOperationIntent>(
    initialReport?.operationIntent ?? initialOperationIntent
  );
  const [scope, setScope] = useState<'scene' | 'changed' | 'full'>('full');
  const [tokenBudget, setTokenBudget] = useState<number>(initialReport?.tokenBudget ?? 6000);
  const [filterTab, setFilterTab] = useState<'planned' | 'omitted' | 'citations'>(
    focusCitationAnchor ? 'citations' : initialFilterTab
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(activeSectionId || '');
  const [preferLiveReport, _setPreferLiveReport] = useState<boolean>(true);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  const sections = useMemo(
    () => (readerProjection ? readerProjection.permittedSections : manuscriptSections(project)),
    [project, readerProjection]
  );

  const maxPresentationOrder =
    readerProjection?.isReaderScoped && readerProjection.state.readerCutoffOrder !== null
      ? Math.max(0, readerProjection.state.readerCutoffOrder - 1)
      : undefined;

  const latestLiveReport = useMemo(() => {
    const live = getLatestOperationContextReport(project.id, operationIntent);
    if (!live) return null;
    if (live.projectRevision !== (project.revision ?? 1)) return null;
    if (live.maxPresentationOrder !== maxPresentationOrder) return null;
    return live;
  }, [project.id, project.revision, operationIntent, maxPresentationOrder]);

  const report: ContextInspectorReport = useMemo(() => {
    if (
      initialReport &&
      initialReport.operationIntent === operationIntent &&
      initialReport.tokenBudget === tokenBudget &&
      initialReport.maxPresentationOrder === maxPresentationOrder
    ) {
      return initialReport;
    }
    if (preferLiveReport && latestLiveReport) {
      return latestLiveReport;
    }
    return assembleOperationContext(project, {
      operationIntent,
      activeSectionId: selectedSectionId || activeSectionId || sections[0]?.id,
      scope,
      maxPresentationOrder,
      tokenBudget,
    });
  }, [
    initialReport,
    preferLiveReport,
    latestLiveReport,
    project,
    operationIntent,
    selectedSectionId,
    activeSectionId,
    sections,
    scope,
    maxPresentationOrder,
    tokenBudget,
  ]);

  const citationCards: CitationDiffCardModel[] = useMemo(() => {
    const anchors: CitationAnchorInput[] = [];
    const allSections = manuscriptSections(project);
    const allSectionIdSet = new Set(allSections.map((s) => s.id));
    const permittedSectionSet = readerProjection?.permittedSectionIds;

    if (
      focusCitationAnchor &&
      (!permittedSectionSet ||
        focusCitationAnchor.sourceKind !== 'manuscript' ||
        permittedSectionSet.has(focusCitationAnchor.targetId))
    ) {
      anchors.push(focusCitationAnchor);
    }

    for (const claim of readerProjection?.isReaderScoped ? [] : project.narrative?.claims ?? []) {
      for (let i = 0; i < (claim.anchors ?? []).length; i += 1) {
        const a = claim.anchors[i];
        const targetId = a.sourceId;
        if (!targetId) continue;
        const isManuscript = allSectionIdSet.has(targetId);
        if (permittedSectionSet && isManuscript && !permittedSectionSet.has(targetId)) continue;
        const parsedRev = Number(a.version);
        anchors.push({
          id: `claim_${claim.id}_${i}`,
          label: `Claim (${claim.targetId}): ${claim.rationale}`,
          sourceKind: isManuscript ? 'manuscript' : 'immutable-source',
          targetId,
          anchoredRevision: Number.isFinite(parsedRev) ? parsedRev : undefined,
          startOffset: a.start,
          endOffset: a.end,
          archivedQuote: a.excerpt,
        });
      }
    }

    for (const issue of readerProjection?.isReaderScoped ? [] : project.narrative?.issues ?? []) {
      for (let i = 0; i < (issue.anchors ?? []).length; i += 1) {
        const a = issue.anchors[i];
        const targetId = a.sourceId;
        if (!targetId) continue;
        const isManuscript = allSectionIdSet.has(targetId);
        if (permittedSectionSet && isManuscript && !permittedSectionSet.has(targetId)) continue;
        const parsedRev = Number(a.version);
        anchors.push({
          id: `issue_${issue.id}_${i}`,
          label: `Issue (${issue.title})`,
          sourceKind: isManuscript ? 'manuscript' : 'immutable-source',
          targetId,
          anchoredRevision: Number.isFinite(parsedRev) ? parsedRev : undefined,
          startOffset: a.start,
          endOffset: a.end,
          archivedQuote: a.excerpt,
        });
      }
    }

    return anchors.map((a) => resolveCitationDiffCard(project, a));
  }, [project, readerProjection, focusCitationAnchor]);

  if (!isOpen) return null;

  const plannedItems = report.items.filter((i) => i.disposition !== 'omitted');
  const omittedItems = report.items.filter((i) => i.disposition === 'omitted');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="context-inspector-modal-title"
      data-testid="context-inspector-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-pcc-line bg-pcc-surface text-pcc-ink shadow-2xl dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pcc-line px-5 py-4 dark:border-pcc-dark-line sm:px-6">
          <div className="min-w-0 flex-1">
            <h2
              id="context-inspector-modal-title"
              className="font-display text-lg font-bold text-pcc-ink dark:text-pcc-dark-ink pcc-headline-balance"
            >
              Context Inspector &amp; Visual Scope Curtain (UIC-01 / UIC-02)
            </h2>
            <p className="mt-0.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Transparent preflight breakdown of planned, included, and omitted narrative memory spans, creative locks, and citation diff anchors. Opening this inspector never dispatches an AI request.
            </p>
            {readerProjection?.isReaderScoped && (
              <p className="mt-1.5 text-xs font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                ◐ Reader Boundary Active: sections, entities, and citations after{' '}
                {readerProjection.cutoffSectionTitle ?? `Scene #${readerProjection.state.readerCutoffOrder}`} are omitted.
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {onOpenLocksManager && (
              <button
                type="button"
                data-testid="inspector-open-locks-btn"
                onClick={onOpenLocksManager}
                className="min-h-9 rounded-md border border-pcc-stale-ink/40 bg-pcc-stale px-2.5 py-1 text-xs font-semibold text-pcc-stale-ink hover:opacity-90 dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
              >
                Creative Locks ({report.activeLocks.length})
              </button>
            )}
            <button
              ref={closeButtonRef}
              type="button"
              data-testid="close-context-inspector-btn"
              onClick={onClose}
              className={ATELIER_BTN_SECONDARY}
            >
              Close
            </button>
          </div>
        </div>

        {/* Scope & Operation Controls */}
        <div className="grid gap-3 border-b border-pcc-line bg-pcc-mat px-5 py-3.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat sm:grid-cols-4 sm:px-6">
          <div>
            <label htmlFor="ctx-intent-select" className="block text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Operation Intent
            </label>
            <select
              id="ctx-intent-select"
              data-testid="context-intent-select"
              value={operationIntent}
              onChange={(e) => setOperationIntent(e.target.value as ContextOperationIntent)}
              className={`mt-1 w-full ${ATELIER_SELECT}`}
            >
              <option value="writing-assist">Writing Assistant</option>
              <option value="story-development">Story Development</option>
              <option value="story-qa">Story Q&amp;A</option>
              <option value="diagnostics">Consistency Diagnostics</option>
              <option value="narrative-sync">Narrative Sync</option>
              <option value="plan-bridge">Plan ↔ Manuscript Bridge</option>
              <option value="batch-edit">Batch Edit</option>
            </select>
          </div>

          <div>
            <label htmlFor="ctx-scope-select" className="block text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Scope Window
            </label>
            <select
              id="ctx-scope-select"
              data-testid="context-scope-select"
              value={scope}
              onChange={(e) => setScope(e.target.value as 'scene' | 'changed' | 'full')}
              className={`mt-1 w-full ${ATELIER_SELECT}`}
            >
              <option value="full">Full Permitted Memory</option>
              <option value="scene">Focused Scene Only</option>
              <option value="changed">Changed Sections</option>
            </select>
          </div>

          <div>
            <label htmlFor="ctx-section-select" className="block text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Focused Scene
            </label>
            <select
              id="ctx-section-select"
              value={selectedSectionId || activeSectionId || sections[0]?.id || ''}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className={`mt-1 w-full ${ATELIER_SELECT}`}
            >
              {sections.map((sec, idx) => (
                <option key={sec.id} value={sec.id}>
                  #{idx + 1}: {sec.title || sec.id}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ctx-budget-input" className="block text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Token Budget
            </label>
            <input
              id="ctx-budget-input"
              type="number"
              min={500}
              max={32000}
              step={500}
              value={tokenBudget}
              onChange={(e) => setTokenBudget(Math.max(500, Number(e.target.value) || 4000))}
              className={`mt-1 min-h-9 py-1 font-mono pcc-tabular ${ATELIER_INPUT}`}
            />
          </div>
        </div>

        {/* Accounting Summary Bar */}
        <div
          data-testid="context-inspector-accounting-bar"
          className="grid grid-cols-3 gap-2 border-b border-pcc-line bg-pcc-canvas px-5 py-3 text-center text-xs sm:grid-cols-7 sm:px-6 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
        >
          <div className="pcc-canon-surface rounded-lg p-2">
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Requested</div>
            <div className="font-mono text-sm font-bold pcc-tabular text-pcc-ink dark:text-pcc-dark-ink">{report.counts.requested}</div>
          </div>
          <div className="pcc-canon-surface rounded-lg p-2">
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Eligible</div>
            <div className="font-mono text-sm font-bold pcc-tabular text-pcc-action dark:text-pcc-dark-action">{report.counts.eligible}</div>
          </div>
          <div className="pcc-canon-surface rounded-lg p-2">
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Planned</div>
            <div className="font-mono text-sm font-bold pcc-tabular text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">{report.counts.planned}</div>
          </div>
          <div className="pcc-canon-surface rounded-lg p-2" data-testid="context-inspector-sent-completed">
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Sent / Done</div>
            <div className="font-mono text-sm font-bold pcc-tabular text-pcc-ink dark:text-pcc-dark-ink">
              {report.counts.sent} / {report.counts.completed}
            </div>
          </div>
          <div className="pcc-canon-surface rounded-lg p-2">
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Omitted</div>
            <div className="font-mono text-sm font-bold pcc-tabular text-pcc-stale-ink dark:text-pcc-dark-stale-ink">{readerProjection?.isReaderScoped ? '—' : report.counts.omitted}</div>
          </div>
          <div className="pcc-canon-surface rounded-lg p-2">
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Est. Tokens</div>
            <div className="font-mono text-sm font-bold pcc-tabular text-pcc-ink dark:text-pcc-dark-ink">
              {report.estimatedPlannedTokens} / {report.tokenBudget}
            </div>
          </div>
          <div className="pcc-canon-surface rounded-lg p-2">
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Active Locks</div>
            <div className="font-mono text-sm font-bold pcc-tabular text-pcc-stale-ink dark:text-pcc-dark-stale-ink">{report.activeLocks.length}</div>
          </div>
        </div>
        {!readerProjection?.isReaderScoped && report.historyWindow && report.historyWindow.omittedMessages > 0 && (
          <div
            data-testid="context-inspector-history-cap-banner"
            className="border-b border-pcc-line bg-pcc-stale/40 px-5 py-2 text-xs text-pcc-stale-ink dark:border-pcc-dark-line dark:bg-pcc-dark-stale/40 dark:text-pcc-dark-stale-ink sm:px-6"
          >
            ◐ History Window Disclosure: showing latest {report.historyWindow.includedMessages} of{' '}
            {report.historyWindow.totalMessages} session turns ({report.historyWindow.omittedMessages} earlier turns omitted by server {report.historyWindow.maxHistoryMessages}-message cap).
          </div>
        )}

        {/* View Tabs */}
        <div className="border-b border-pcc-line px-5 py-2.5 text-xs dark:border-pcc-dark-line sm:px-6">
          <div className={ATELIER_SEGMENT_GROUP} role="tablist" aria-label="Context inspector breakdown">
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === 'planned'}
              data-testid="ctx-tab-planned"
              onClick={() => setFilterTab('planned')}
              className={ATELIER_SEGMENT_TAB(filterTab === 'planned')}
            >
              Planned / Included ({plannedItems.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === 'omitted'}
              data-testid="ctx-tab-omitted"
              onClick={() => setFilterTab('omitted')}
              className={ATELIER_SEGMENT_TAB(filterTab === 'omitted')}
            >
              Omitted &amp; Reasons{readerProjection?.isReaderScoped ? '' : ` (${omittedItems.length})`}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === 'citations'}
              data-testid="ctx-tab-citations"
              onClick={() => setFilterTab('citations')}
              className={ATELIER_SEGMENT_TAB(filterTab === 'citations')}
            >
              Citation Diff Cards (UIC-02){readerProjection?.isReaderScoped ? '' : ` (${citationCards.length})`}
            </button>
          </div>
        </div>

        {/* Content List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto bg-pcc-canvas p-5 dark:bg-pcc-dark-canvas sm:p-6">
          {filterTab === 'planned' &&
            (plannedItems.length > 0 ? (
              plannedItems.map((item) => (
                <div
                  key={item.id}
                  data-testid="context-planned-item"
                  className="pcc-canon-surface space-y-1.5 rounded-xl p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-pcc-secondary dark:text-pcc-dark-secondary">
                      <span className="font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">● {item.kind}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{item.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{item.subtitle}</span>
                    </div>
                    <span className="font-mono text-[11px] pcc-tabular text-pcc-muted dark:text-pcc-dark-muted">
                      ~{item.estimatedTokens} tokens · {item.disposition}
                    </span>
                  </div>
                  <p className="line-clamp-3 whitespace-pre-wrap text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    {item.excerpt}
                  </p>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
                No items planned for this scope.
              </div>
            ))}

          {filterTab === 'omitted' && readerProjection?.isReaderScoped && (
            <div className="py-8 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
              Some context is withheld while Reader Boundary is active.
            </div>
          )}

          {filterTab === 'omitted' && !readerProjection?.isReaderScoped &&
            (omittedItems.length > 0 ? (
              omittedItems.map((item) => (
                <div
                  key={item.id}
                  data-testid="context-omitted-item"
                  className="pcc-reference-surface space-y-1.5 rounded-xl p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-pcc-secondary dark:text-pcc-dark-secondary">
                      <span className="font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                        ◐ Omitted: {item.omissionReason}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{item.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{item.subtitle}</span>
                    </div>
                    <span className="font-mono text-[11px] pcc-tabular text-pcc-muted dark:text-pcc-dark-muted">
                      ~{item.estimatedTokens} tokens saved
                    </span>
                  </div>
                  <p className="line-clamp-2 whitespace-pre-wrap text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    {item.omissionReason === 'spoiler-boundary'
                      ? '(Hidden while Reader Boundary is active)'
                      : item.excerpt}
                  </p>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
                Zero items were omitted under the current scope and token budget.
              </div>
            ))}

          {filterTab === 'citations' && readerProjection?.isReaderScoped && (
            <div className="py-8 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
              Citation details are available in Author Perspective.
            </div>
          )}

          {filterTab === 'citations' && !readerProjection?.isReaderScoped &&
            (citationCards.length > 0 ? (
              citationCards.map((card) => (
                <div
                  key={card.anchorId}
                  data-testid="citation-diff-card"
                  className="pcc-canon-surface space-y-2 rounded-xl p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">{card.label}</div>
                    <AtelierStatusBadge
                      tone={
                        card.status === 'verified-exact'
                          ? 'canon'
                          : card.status === 'reanchored-unique'
                            ? 'action'
                            : 'danger'
                      }
                      label={`${card.status}${card.requiresAuthorReview ? ' · Author Review Required' : ''}`}
                    />
                  </div>
                  <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{card.explanation}</p>
                  <div className="grid gap-2 text-xs sm:grid-cols-2">
                    <div className="pcc-reference-surface rounded-lg p-2.5">
                      <div className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
                        Archived Quote ([{card.archivedSpan.startOffset}..{card.archivedSpan.endOffset}])
                      </div>
                      <div className="mt-1 whitespace-pre-wrap font-serif text-pcc-ink dark:text-pcc-dark-ink">
                        {card.archivedSpan.quote}
                      </div>
                    </div>
                    <div className="pcc-canon-surface rounded-lg p-2.5">
                      <div className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
                        Current Resolution (r{card.currentRevision})
                      </div>
                      <div className="mt-1 whitespace-pre-wrap font-serif text-pcc-ink dark:text-pcc-dark-ink">
                        {card.resolvedSpan
                          ? `${card.resolvedSpan.excerpt} ([${card.resolvedSpan.startOffset}..${card.resolvedSpan.endOffset}])`
                          : card.currentSliceAtOriginalOffsets || '(No exact single match)'}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
                No evidence or issue citation anchors recorded yet for this project.
              </div>
            ))}
        </div>
      </div>
    </div>
  );
};
