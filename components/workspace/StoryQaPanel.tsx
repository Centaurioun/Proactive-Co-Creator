import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import type { QaEvidencePacketItem, QaHistoryEntry } from '../../shared/narrativeTypes';
import type { CitationAnchorInput } from '../../lib/narrative/context/citationAnchorResolver';
import {
  buildPermittedQaEvidencePacket,
  executeRemoteStoryQa,
  runLocalStoryQaLookup,
} from '../../lib/narrative/qa/storyQaEngine';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  buildReaderScopedProjection,
  filterQaHistoryForReaderScope,
  type ReaderScopedProjection,
} from '../../lib/narrative/readerScope';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_SELECT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface StoryQaPanelProps {
  project: CreativeProject;
  aiConfigured?: boolean;
  initialQuestion?: string;
  readerProjection?: ReaderScopedProjection;
  selectedExcerpt?: {
    sectionId: string;
    startOffset: number;
    endOffset: number;
    text: string;
  } | null;
  onSaveQaHistory?: (entries: QaHistoryEntry[]) => void;
  onJumpToSection?: (sectionId: string) => void;
  onInspectCitation?: (anchor: CitationAnchorInput) => void;
  onTurnInsightIntoStudioDraft?: (payload: {
    question: string;
    answer: string;
    suggestedDirection: string;
    citedSourceIds: string[];
  }) => void;
  onTurnInsightIntoDevelop?: (payload: {
    question: string;
    answer: string;
    suggestedDirection: string;
    citedSourceIds: string[];
  }) => void;
  onResetReaderBoundary?: () => void;
  onClose?: () => void;
}

export const StoryQaPanel: React.FC<StoryQaPanelProps> = ({
  project,
  aiConfigured = false,
  initialQuestion = '',
  readerProjection,
  selectedExcerpt = null,
  onSaveQaHistory,
  onJumpToSection,
  onInspectCitation,
  onTurnInsightIntoStudioDraft,
  onTurnInsightIntoDevelop,
  onResetReaderBoundary,
  onClose,
}) => {
  const effectiveProjection = useMemo(
    () =>
      readerProjection ??
      buildReaderScopedProjection(project, DEFAULT_READER_PERSPECTIVE_STATE),
    [project, readerProjection]
  );

  const [question, setQuestion] = useState(initialQuestion);
  const [scopeKind, setScopeKind] = useState<'project' | 'scene' | 'entity' | 'selection'>(() =>
    selectedExcerpt ? 'selection' : 'project'
  );
  const [scopeTargetId, setScopeTargetId] = useState<string>('');
  const [loadingMode, setLoadingMode] = useState<'local' | 'ai' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const qaAbortRef = useRef<AbortController | null>(null);

  // Abort any in-flight AI Q&A request and fence state if project revision, Reader boundary, or scope changes
  const qaFenceKey = `${project.id}-${project.revision}-${effectiveProjection.scopedDigestKey}-${scopeKind}-${scopeTargetId}`;
  const [prevQaFenceKey, setPrevQaFenceKey] = useState(qaFenceKey);
  if (prevQaFenceKey !== qaFenceKey) {
    setPrevQaFenceKey(qaFenceKey);
    setLoadingMode(null);
    setErrorMsg(null);
  }

  useEffect(() => {
    if (qaAbortRef.current) {
      qaAbortRef.current.abort();
      qaAbortRef.current = null;
    }
  }, [
    project.id,
    project.revision,
    effectiveProjection.scopedDigestKey,
    scopeKind,
    scopeTargetId,
  ]);

  useEffect(() => {
    return () => {
      qaAbortRef.current?.abort();
    };
  }, []);

  const rawHistory = useMemo(
    () => project.narrative?.qaHistory ?? [],
    [project.narrative?.qaHistory]
  );

  const visibleHistory = useMemo(
    () =>
      filterQaHistoryForReaderScope(
        rawHistory,
        effectiveProjection.state,
        project.revision ?? 1
      ),
    [rawHistory, effectiveProjection.state, project.revision]
  );

  const activeEntry = useMemo(
    () => visibleHistory.find((h) => h.id === activeEntryId) ?? visibleHistory[0] ?? null,
    [visibleHistory, activeEntryId]
  );

  const persistEntry = (entry: QaHistoryEntry) => {
    setActiveEntryId(entry.id);
    if (onSaveQaHistory) {
      const next = [entry, ...rawHistory.filter((h) => h.id !== entry.id)];
      onSaveQaHistory(next);
    }
  };

  const buildPacketForCurrentQuery = (q: string) =>
    buildPermittedQaEvidencePacket({
      project,
      projection: effectiveProjection,
      question: q,
      scopeKind,
      scopeTargetId: scopeTargetId || undefined,
      selectedExcerpt: selectedExcerpt ?? undefined,
    });

  const handleRunLocal = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    setLoadingMode('local');
    try {
      const packet = buildPacketForCurrentQuery(trimmed);
      const entry = runLocalStoryQaLookup({
        project,
        question: trimmed,
        packet,
        projection: effectiveProjection,
      });
      persistEntry(entry);
    } finally {
      setLoadingMode(null);
    }
  };

  const handleRunLiveAi = async () => {
    const trimmed = question.trim();
    if (!trimmed) return;
    qaAbortRef.current?.abort();
    const controller = new AbortController();
    qaAbortRef.current = controller;
    const expectedDigestKey = effectiveProjection.scopedDigestKey;
    const expectedRevision = project.revision;
    setErrorMsg(null);
    setLoadingMode('ai');
    try {
      const packet = buildPacketForCurrentQuery(trimmed);
      const entry = await executeRemoteStoryQa({
        project,
        question: trimmed,
        packet,
        projection: effectiveProjection,
        signal: controller.signal,
      });
      if (
        controller.signal.aborted ||
        effectiveProjection.scopedDigestKey !== expectedDigestKey ||
        project.revision !== expectedRevision
      ) {
        return;
      }
      persistEntry(entry);
    } catch (err) {
      if (controller.signal.aborted) return;
      // Strict D-14 fail-closed error surface
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Live AI Story Q&A request failed. Check AI Settings or run Local Canon Search.'
      );
    } finally {
      if (qaAbortRef.current === controller) {
        qaAbortRef.current = null;
        setLoadingMode(null);
      }
    }
  };

  const handleClickInspectCitation = (item: QaEvidencePacketItem, baseRev: number) => {
    if (onInspectCitation) {
      onInspectCitation({
        id: `qa_cit_${item.sourceId}`,
        label: item.label,
        sourceKind: item.sectionId ? 'manuscript' : 'immutable-source',
        targetId: item.sectionId || item.sourceId,
        anchoredRevision: baseRev,
        startOffset: item.startOffset ?? 0,
        endOffset: item.endOffset ?? item.excerpt.length,
        archivedQuote: item.excerpt,
      });
      return;
    }
    if (item.sectionId && onJumpToSection) {
      onJumpToSection(item.sectionId);
    }
  };

  return (
    <div
      className="flex h-full flex-col gap-3 bg-pcc-surface p-3.5 text-xs text-pcc-ink dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
      data-testid="story-qa-panel"
    >
      <div className="flex items-start justify-between gap-2 border-b border-pcc-line pb-2.5 dark:border-pcc-dark-line">
        <div>
          <h3 className="font-display text-sm font-bold">
            Story Q&amp;A (Grounded &amp; Scoped)
          </h3>
          <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
            Per-claim verified citations across permitted manuscript, world canon, and chronology.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap rounded border border-pcc-line px-2 py-1 text-[11px] hover:bg-pcc-canvas dark:border-pcc-dark-line"
          >
            Close
          </button>
        )}
      </div>

      {/* Reader Boundary Active Disclosure */}
      {effectiveProjection.isReaderScoped && (
        <div
          data-testid="qa-reader-boundary-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-stale-ink/35 bg-pcc-stale px-2.5 py-2 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
        >
          <span>
            Reader Boundary active ({effectiveProjection.cutoffSectionTitle ?? `Scene #${effectiveProjection.state.readerCutoffOrder}`}): later scenes, global spoilers, and wider Q&amp;A history hidden.
          </span>
          {onResetReaderBoundary && (
            <button
              type="button"
              onClick={onResetReaderBoundary}
              className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2 py-0.5 text-[11px]`}
            >
              Reset to Author
            </button>
          )}
        </div>
      )}

      {/* Scope Picker */}
      <form onSubmit={handleRunLocal} className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Q&A Scope"
            data-testid="story-qa-scope-select"
            value={scopeKind}
            onChange={(e) => {
              setScopeKind(e.target.value as typeof scopeKind);
              setScopeTargetId('');
            }}
            className={`${ATELIER_SELECT} min-h-8 text-[11px]`}
          >
            <option value="project">Permitted Project</option>
            <option value="scene">Specific Scene</option>
            <option value="entity">Specific Entity</option>
            <option value="selection" disabled={!selectedExcerpt}>
              Selected Passage {selectedExcerpt ? '(Active)' : '(Select in Write)'}
            </option>
          </select>

          {scopeKind === 'scene' && (
            <select
              aria-label="Select Q&A Scene"
              value={scopeTargetId || effectiveProjection.permittedSections[0]?.id || ''}
              onChange={(e) => setScopeTargetId(e.target.value)}
              className={`${ATELIER_SELECT} min-h-8 max-w-[165px] truncate text-[11px]`}
            >
              {effectiveProjection.permittedSections.map((sec, idx) => (
                <option key={sec.id} value={sec.id}>
                  #{idx + 1} · {sec.title || sec.id}
                </option>
              ))}
            </select>
          )}

          {scopeKind === 'entity' && (
            <select
              aria-label="Select Q&A Entity"
              value={scopeTargetId || effectiveProjection.permittedEntities[0]?.id || ''}
              onChange={(e) => setScopeTargetId(e.target.value)}
              className={`${ATELIER_SELECT} min-h-8 max-w-[165px] truncate text-[11px]`}
            >
              {effectiveProjection.permittedEntities.map((ent) => (
                <option key={ent.id ?? ent.name} value={ent.id ?? ent.name}>
                  {ent.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <textarea
          data-testid="story-qa-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={2}
          placeholder="Ask about events, character knowledge, timeline dates, or motives…"
          className="w-full rounded-lg border border-pcc-control bg-pcc-canvas px-2.5 py-2 text-xs text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:focus-visible:ring-pcc-dark-focus"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            data-testid="story-qa-submit-btn"
            disabled={!question.trim() || loadingMode !== null}
            className={`${ATELIER_BTN_SECONDARY} min-h-8 px-2.5 py-1 text-[11px]`}
          >
            {loadingMode === 'local' ? 'Searching…' : 'Search Local Canon'}
          </button>

          <button
            type="button"
            data-testid="story-qa-ai-btn"
            disabled={!question.trim() || !aiConfigured || loadingMode !== null}
            onClick={() => void handleRunLiveAi()}
            className={`${ATELIER_BTN_PRIMARY} min-h-8 px-3 py-1 text-[11px]`}
          >
            {loadingMode === 'ai' ? 'Asking AI…' : 'Ask Live AI'}
          </button>
        </div>
      </form>

      {errorMsg && (
        <div
          role="alert"
          data-testid="story-qa-ai-error"
          className="rounded-lg border border-pcc-danger-ink/35 bg-pcc-danger p-2.5 text-[11px] text-pcc-danger-ink dark:border-pcc-dark-danger-ink/35 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
        >
          <div className="font-semibold">Live AI Q&amp;A Failed (D-14)</div>
          <p className="mt-0.5">{errorMsg}</p>
        </div>
      )}

      {/* Active Q&A Entry */}
      {activeEntry ? (
        <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
          <div
            data-testid="story-qa-answer-box"
            className="pcc-reference-surface rounded-xl p-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                {activeEntry.providerLabel} · r{activeEntry.baseRevision}
              </span>
              {activeEntry.baseRevision !== project.revision && (
                <AtelierStatusBadge
                  tone="belief"
                  label={`Canon updated (now r${project.revision})`}
                />
              )}
            </div>

            <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{activeEntry.question}</div>
            <div className="whitespace-pre-wrap text-xs leading-relaxed text-pcc-ink dark:text-pcc-dark-ink">
              {activeEntry.answerSummary}
            </div>
            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{activeEntry.coverageNote}</div>

            {/* Per-claim verification */}
            <div className="space-y-1.5 pt-1">
              {activeEntry.claims.map((claim, i) => (
                <div
                  key={i}
                  data-testid="qa-verified-claim"
                  className="rounded-lg border border-pcc-line bg-pcc-surface p-2 space-y-1 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-semibold uppercase">
                    <AtelierStatusBadge
                      tone={
                        claim.epistemicStatus === 'grounded-fact'
                          ? 'canon'
                          : claim.epistemicStatus === 'reported-or-belief'
                            ? 'inference'
                            : claim.epistemicStatus === 'unverified'
                              ? 'danger'
                              : 'belief'
                      }
                      label={claim.epistemicStatus.replace(/-/g, ' ')}
                      className="text-[10px] uppercase"
                    />
                    <span className="font-mono text-pcc-muted dark:text-pcc-dark-muted">
                      {claim.supportingSourceIds.length} verified citation(s)
                    </span>
                  </div>
                  <p className="text-xs text-pcc-ink dark:text-pcc-dark-ink">{claim.statement}</p>
                  {claim.uncertaintyNote && (
                    <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{claim.uncertaintyNote}</p>
                  )}
                </div>
              ))}
            </div>

            {activeEntry.openGaps.length > 0 && (
              <div className="rounded-lg border border-pcc-stale-ink/35 bg-pcc-stale p-2 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
                <div className="font-semibold">
                  Open Narrative Gaps &amp; Boundaries:
                </div>
                {activeEntry.openGaps.map((g, i) => (
                  <div key={i}>• {g}</div>
                ))}
              </div>
            )}

            {activeEntry.conflictingAccounts.length > 0 && (
              <div className="rounded-lg border border-pcc-danger-ink/35 bg-pcc-danger p-2 text-[11px] text-pcc-danger-ink dark:border-pcc-dark-danger-ink/35 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink">
                <div className="font-semibold">
                  Conflicting Accounts:
                </div>
                {activeEntry.conflictingAccounts.map((c, i) => (
                  <div key={i}>• {c}</div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1.5 sm:flex-row">
              {onTurnInsightIntoStudioDraft && (
                <button
                  type="button"
                  data-testid="story-qa-turn-into-studio-btn"
                  onClick={() =>
                    onTurnInsightIntoStudioDraft({
                      question: activeEntry.question,
                      answer: activeEntry.answerSummary,
                      suggestedDirection:
                        activeEntry.suggestedStudioDirection ||
                        `Explore follow-up for "${activeEntry.question.slice(0, 60)}"`,
                      citedSourceIds: activeEntry.evidencePacket.map((i) => i.sourceId),
                    })
                  }
                  className="flex-1 rounded-lg border border-pcc-action/45 bg-pcc-action/10 px-3 py-2 text-left text-xs font-semibold text-pcc-action hover:bg-pcc-action/15 dark:border-pcc-dark-action/45 dark:bg-pcc-dark-action/15 dark:text-pcc-dark-action"
                >
                  Turn into Studio Draft →
                </button>
              )}
              {onTurnInsightIntoDevelop && (
                <button
                  type="button"
                  data-testid="story-qa-turn-into-develop-btn"
                  onClick={() =>
                    onTurnInsightIntoDevelop({
                      question: activeEntry.question,
                      answer: activeEntry.answerSummary,
                      suggestedDirection:
                        activeEntry.suggestedStudioDirection ||
                        `Develop scene addressing "${activeEntry.question.slice(0, 60)}"`,
                      citedSourceIds: activeEntry.evidencePacket.map((i) => i.sourceId),
                    })
                  }
                  className="flex-1 rounded-lg border border-pcc-line bg-pcc-surface px-3 py-2 text-left text-xs font-semibold text-pcc-ink hover:bg-pcc-canvas dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-canvas"
                >
                  Develop in Manuscript →
                </button>
              )}
            </div>
          </div>

          {/* Grounded Citations */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
              Verified Context Blocks ({activeEntry.evidencePacket.length})
            </div>
            {activeEntry.evidencePacket.map((item) => (
              <div
                key={item.sourceId}
                data-testid={`qa-citation-${item.sourceId}`}
                className="rounded-lg border border-pcc-line bg-pcc-canvas p-2.5 space-y-1 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-semibold">{item.label}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`qa-inspect-citation-${item.sourceId}`}
                      onClick={() => handleClickInspectCitation(item, activeEntry.baseRevision)}
                      className="whitespace-nowrap rounded border border-pcc-action/40 px-1.5 py-0.5 text-[10px] font-semibold text-pcc-action hover:bg-pcc-action/10 dark:border-pcc-dark-action/40 dark:text-pcc-dark-action dark:hover:bg-pcc-dark-action/15"
                    >
                      Verify Citation Diff (UIC-02)
                    </button>
                    {item.sectionId && onJumpToSection && (
                      <button
                        type="button"
                        onClick={() => onJumpToSection(item.sectionId!)}
                        className="whitespace-nowrap rounded border border-pcc-line px-1.5 py-0.5 text-[10px] font-medium hover:bg-pcc-surface dark:border-pcc-dark-line dark:hover:bg-pcc-dark-surface"
                      >
                        Jump to Scene
                      </button>
                    )}
                  </div>
                </div>
                <p className="font-serif text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                  “{item.excerpt.slice(0, 180)}”
                </p>
              </div>
            ))}
          </div>

          {/* Saved Q&A History Drawer */}
          {visibleHistory.length > 1 && (
            <details className="rounded-lg border border-pcc-line bg-pcc-canvas p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
              <summary className="cursor-pointer font-semibold">
                Permitted Q&amp;A History ({visibleHistory.length})
              </summary>
              <div className="mt-2 space-y-1">
                {visibleHistory.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setActiveEntryId(h.id)}
                    className={`w-full rounded px-2 py-1 text-left text-[11px] ${
                      h.id === activeEntry.id
                        ? 'bg-pcc-action text-pcc-action-contrast dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                        : 'hover:bg-pcc-surface dark:hover:bg-pcc-dark-surface'
                    }`}
                  >
                    <div className="truncate font-semibold">{h.question}</div>
                    <div className="text-[10px] opacity-80">
                      {h.mode} · {h.scopeKind} · r{h.baseRevision}
                    </div>
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-pcc-line bg-pcc-canvas p-4 text-center text-[11px] text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
          Quick prompts:{' '}
          <button
            type="button"
            onClick={() => setQuestion('What continuity facts are already established in this scene?')}
            className="underline hover:text-pcc-ink"
          >
            Opening scene facts
          </button>{' '}
          ·{' '}
          <button
            type="button"
            onClick={() => setQuestion('What dates or time markers exist so far?')}
            className="underline hover:text-pcc-ink"
          >
            Chronology &amp; dates
          </button>
        </div>
      )}
    </div>
  );
};
