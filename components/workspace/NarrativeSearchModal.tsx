import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmbeddingBatchResponse } from '../../shared/embeddingSchema';
import { NarrativeMemoryIndexSnapshot } from '../../shared/narrativeMemoryTypes';
import { CreativeProject } from '../../shared/types';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import {
  executeHybridNarrativeSearch,
  HybridSearchResponse,
  HybridSearchResultItem,
  HybridSearchScopeFilter,
  QueryVectorInput,
} from '../../lib/narrative/memory/hybridSearch';
import { buildNarrativeMemoryIndex } from '../../lib/narrative/memory/indexBuilder';
import { ensureFreshNarrativeMemoryIndex } from '../../lib/narrative/memory/indexRepository';
import {
  getCachedQueryVector,
  loadProjectVectorRecords,
  setCachedQueryVector,
  StoredChunkVectorRecord,
} from '../../lib/narrative/memory/vectorRepository';
import {
  buildReaderScopedProjectView,
  type ReaderScopedProjection,
} from '../../lib/narrative/readerScope';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface NarrativeSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: CreativeProject;
  readerProjection?: ReaderScopedProjection;
  onJumpToSection?: (sectionId: string) => void;
  onOpenAiSettings?: () => void;
}

export const NarrativeSearchModal: React.FC<NarrativeSearchModalProps> = ({
  isOpen,
  onClose,
  project,
  readerProjection,
  onJumpToSection,
  onOpenAiSettings,
}) => {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<HybridSearchScopeFilter>('all');
  const [spoilerBoundary, setSpoilerBoundary] = useState<number | 'all'>('all');
  const [indexSnapshot, setIndexSnapshot] = useState<NarrativeMemoryIndexSnapshot | null>(null);
  const [storedVectors, setStoredVectors] = useState<StoredChunkVectorRecord[]>([]);
  const [queryVectors, setQueryVectors] = useState<QueryVectorInput[]>([]);
  const [semanticStatus, setSemanticStatus] = useState<string | null>(null);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [peekItem, setPeekItem] = useState<HybridSearchResultItem | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const semanticAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => inputRef.current?.focus());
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

  const effectiveMaxPresentationOrder =
    readerProjection?.isReaderScoped && readerProjection.state.readerCutoffOrder !== null
      ? Math.max(0, readerProjection.state.readerCutoffOrder - 1)
      : spoilerBoundary === 'all'
        ? undefined
        : spoilerBoundary;

  const activeCutoffSectionId =
    readerProjection?.isReaderScoped
      ? readerProjection.permittedSections[readerProjection.permittedSections.length - 1]?.id ?? null
      : null;

  const activeReaderCutoffCharOffset =
    readerProjection?.isReaderScoped
      ? readerProjection.state.readerCutoffCharOffset
      : null;

  const effectiveScope: HybridSearchScopeFilter =
    readerProjection?.isReaderScoped && scope === 'immutable-source' ? 'all' : scope;

  // Fence and clear semantic query vectors / abort in-flight embedding requests when boundary or revision changes
  const semanticFenceKey = `${project.id}-${project.revision}-${readerProjection?.scopedDigestKey ?? ''}-${effectiveMaxPresentationOrder ?? ''}`;
  const [prevSemanticFenceKey, setPrevSemanticFenceKey] = useState(semanticFenceKey);
  if (prevSemanticFenceKey !== semanticFenceKey) {
    setPrevSemanticFenceKey(semanticFenceKey);
    setQueryVectors([]);
    setSemanticStatus(null);
    setSemanticLoading(false);
  }

  useEffect(() => {
    if (semanticAbortRef.current) {
      semanticAbortRef.current.abort();
      semanticAbortRef.current = null;
    }
  }, [
    project.id,
    project.revision,
    readerProjection?.scopedDigestKey,
    effectiveMaxPresentationOrder,
  ]);

  useEffect(() => {
    return () => {
      semanticAbortRef.current?.abort();
    };
  }, []);

  const sortedSections = useMemo(() => manuscriptSections(project), [project]);

  const refreshLocalIndex = useCallback(async () => {
    if (readerProjection?.isReaderScoped || readerProjection?.isWorldTimeFiltered) {
      const scopedProject = buildReaderScopedProjectView(project, readerProjection);
      const snap = buildNarrativeMemoryIndex(scopedProject);
      setIndexSnapshot(snap);
    } else {
      const snap = await ensureFreshNarrativeMemoryIndex(project);
      setIndexSnapshot(snap);
    }
    const vecs = await loadProjectVectorRecords(project.id);
    setStoredVectors(vecs);
  }, [project, readerProjection]);

  useEffect(() => {
    if (!isOpen) return;
    void Promise.resolve().then(() => refreshLocalIndex());
  }, [isOpen, refreshLocalIndex]);

  const searchResponse: HybridSearchResponse | null = useMemo(() => {
    if (!indexSnapshot || !query.trim()) return null;
    return executeHybridNarrativeSearch(indexSnapshot, {
      query,
      scope: effectiveScope,
      maxPresentationOrder: effectiveMaxPresentationOrder,
      readerModeActive: Boolean(readerProjection?.isReaderScoped),
      cutoffSectionId: activeCutoffSectionId,
      readerCutoffCharOffset: activeReaderCutoffCharOffset,
      permittedSectionIds:
        readerProjection?.isReaderScoped || readerProjection?.isWorldTimeFiltered
          ? readerProjection.permittedSectionIds
          : undefined,
      permittedEntityIds:
        readerProjection?.isReaderScoped || readerProjection?.isWorldTimeFiltered
          ? readerProjection.permittedEntityIds
          : undefined,
      queryVectors,
      storedVectors,
      limit: 30,
    });
  }, [
    indexSnapshot,
    query,
    effectiveScope,
    effectiveMaxPresentationOrder,
    activeCutoffSectionId,
    activeReaderCutoffCharOffset,
    queryVectors,
    storedVectors,
    readerProjection,
  ]);

  const handleRunSemanticFusion = async () => {
    const trimmed = query.trim();
    if (!trimmed || !indexSnapshot) return;
    semanticAbortRef.current?.abort();
    const controller = new AbortController();
    semanticAbortRef.current = controller;
    const expectedDigestKey = readerProjection?.scopedDigestKey ?? String(effectiveMaxPresentationOrder ?? 'full');
    const expectedRevision = project.revision;
    const cacheQueryKey = `${trimmed}::${expectedDigestKey}:r${expectedRevision}`;

    setSemanticLoading(true);
    setSemanticStatus(null);

    try {
      const distinctNamespaces = Array.from(
        new Map(storedVectors.map((v) => [v.namespace.namespaceKey, v.namespace])).values()
      );
      const cachedInputs: QueryVectorInput[] = [];
      for (const ns of distinctNamespaces) {
        const cached = getCachedQueryVector(project.id, ns.namespaceKey, cacheQueryKey);
        if (cached) {
          cachedInputs.push(cached);
        }
      }

      if (cachedInputs.length > 0 && cachedInputs.length === distinctNamespaces.length) {
        setQueryVectors(cachedInputs);
        setSemanticStatus(`Fused cached semantic query vector(s) across ${cachedInputs.length} namespace(s).`);
        setSemanticLoading(false);
        return;
      }

      const res = await fetch('/api/ai/embeddings/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          projectId: project.id,
          projectRevision: indexSnapshot.projectRevision,
          taskType: 'query',
          taskInstruction: 'narrative-passage',
          items: [
            {
              id: 'search_query',
              chunkDigest: 'query',
              text: trimmed,
            },
          ],
        }),
      });
      const payload = (await res.json()) as EmbeddingBatchResponse & { error?: string };
      if (
        controller.signal.aborted ||
        (readerProjection?.scopedDigestKey ?? String(effectiveMaxPresentationOrder ?? 'full')) !== expectedDigestKey ||
        project.revision !== expectedRevision
      ) {
        return;
      }
      if (!res.ok) {
        setSemanticStatus(payload.error || 'Semantic query request failed. Showing local lexical & structured results.');
        setSemanticLoading(false);
        return;
      }

      const nextQueryVectors: QueryVectorInput[] = [];
      const skippedReasons: string[] = [];
      for (const r of payload.results ?? []) {
        if (r.status === 'ok' && r.namespace && r.vectors?.[0]?.vector) {
          setCachedQueryVector(project.id, r.namespace, cacheQueryKey, r.vectors[0].vector);
          nextQueryVectors.push({
            namespace: r.namespace,
            vector: r.vectors[0].vector,
          });
        } else if (r.reason) {
          skippedReasons.push(`${r.providerId}: ${r.reason}`);
        }
      }

      setQueryVectors(nextQueryVectors);
      if (nextQueryVectors.length > 0) {
        setSemanticStatus(
          `Semantic RRF fusion active across ${nextQueryVectors.length} namespace(s).${
            skippedReasons.length > 0 ? ` (Skipped: ${skippedReasons.join('; ')})` : ''
          }`
        );
      } else {
        setSemanticStatus(
          skippedReasons.length > 0
            ? `No semantic vectors returned (${skippedReasons.join('; ')}). Showing local BM25 & structured results.`
            : 'Semantic embeddings are currently Off in AI Settings. Showing 100% local BM25 & structured results.'
        );
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setSemanticStatus(
        err instanceof Error
          ? `${err.message}. Showing local BM25 & structured results.`
          : 'Semantic query unavailable. Showing local results.'
      );
    } finally {
      if (semanticAbortRef.current === controller) {
        semanticAbortRef.current = null;
        setSemanticLoading(false);
      }
    }
  };

  if (!isOpen) return null;

  const renderHighlightedExcerpt = (item: HybridSearchResultItem) => {
    const text = item.excerpt;
    const span = item.highlightSpan;
    if (!span || span.start < 0 || span.end > text.length || span.start >= span.end) {
      return <span>{text}</span>;
    }
    return (
      <>
        <span>{text.slice(0, span.start)}</span>
        <mark className="rounded bg-[var(--selection-bg)] px-1 text-pcc-ink dark:text-pcc-dark-ink">
          {text.slice(span.start, span.end)}
        </mark>
        <span>{text.slice(span.end)}</span>
      </>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="narrative-search-modal-title"
      data-testid="narrative-search-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-pcc-line bg-pcc-surface text-pcc-ink shadow-2xl dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-line px-5 py-4 dark:border-pcc-dark-line sm:px-6">
          <div>
            <h2
              id="narrative-search-modal-title"
              className="font-display text-lg font-bold text-pcc-ink dark:text-pcc-dark-ink pcc-headline-balance"
            >
              Search &amp; Narrative Memory (E1 Hybrid Retrieval)
            </h2>
            <p className="mt-0.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Combines exact structured lookup, Turkish-aware lexical BM25, and optional namespace-isolated semantic RRF fusion.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenAiSettings && (
              <button
                type="button"
                onClick={onOpenAiSettings}
                className={ATELIER_BTN_SECONDARY}
              >
                Embeddings Settings
              </button>
            )}
            <button
              type="button"
              data-testid="close-narrative-search-btn"
              onClick={onClose}
              className={ATELIER_BTN_SECONDARY}
            >
              Close
            </button>
          </div>
        </div>

        {/* Search Input & Controls */}
        <div className="space-y-3 border-b border-pcc-line bg-pcc-mat px-5 py-4 dark:border-pcc-dark-line dark:bg-pcc-dark-mat sm:px-6">
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputRef}
              type="search"
              data-testid="narrative-search-input"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setQueryVectors([]);
                setSemanticStatus(null);
              }}
              placeholder="Search characters, aliases, Turkish/English prose, relationships, or scenes…"
              className={`min-w-[240px] flex-1 ${ATELIER_INPUT}`}
            />
            <button
              type="button"
              data-testid="run-semantic-search-btn"
              disabled={!query.trim() || semanticLoading}
              onClick={() => void handleRunSemanticFusion()}
              className={ATELIER_BTN_SECONDARY}
            >
              {semanticLoading ? 'Embedding Query…' : 'Fuse Semantic Vectors (Explicit)'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            {/* Scope Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Scope:</span>
              <div className={ATELIER_SEGMENT_GROUP} role="group" aria-label="Search scope filter">
                {(
                  [
                    { id: 'all', label: 'All Memory' },
                    { id: 'manuscript', label: 'Working Manuscript' },
                    { id: 'immutable-source', label: 'Immutable Source' },
                    { id: 'story-model', label: 'Entities & Relationships' },
                  ] as const
                ).map((tab) => {
                  const isDisabledInReader =
                    tab.id === 'immutable-source' && Boolean(readerProjection?.isReaderScoped);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      disabled={isDisabledInReader}
                      title={
                        isDisabledInReader
                          ? 'Immutable imported sources are withheld in Reader Mode to prevent spoiler boundary leaks.'
                          : undefined
                      }
                      data-testid={`search-scope-${tab.id}`}
                      onClick={() => setScope(tab.id)}
                      className={`${ATELIER_SEGMENT_TAB(effectiveScope === tab.id)} ${
                        isDisabledInReader ? 'cursor-not-allowed opacity-45' : ''
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Reader Spoiler Boundary */}
            <div className="flex items-center gap-2">
              <label htmlFor="spoiler-boundary-select" className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                Reader Boundary:
              </label>
              {readerProjection?.isReaderScoped ? (
                <AtelierStatusBadge
                  tone="belief"
                  label={`Locked to Global Reader As-Of: Scene #${readerProjection.state.readerCutoffOrder ?? 1}`}
                  className="px-2 py-1"
                />
              ) : (
                <select
                  id="spoiler-boundary-select"
                  data-testid="spoiler-boundary-select"
                  value={spoilerBoundary === 'all' ? 'all' : String(spoilerBoundary)}
                  onChange={(e) =>
                    setSpoilerBoundary(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className={ATELIER_SELECT}
                >
                  <option value="all">Full Author View (No Spoiler Filter)</option>
                  {sortedSections.map((sec, idx) => (
                    <option key={sec.id} value={String(idx)}>
                      Up to Scene #{idx + 1}: {sec.title || `Section ${idx + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Index Coverage & Semantic Diagnostics Bar */}
          {indexSnapshot && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
              <span>
                Local Index <strong className="text-pcc-ink dark:text-pcc-dark-ink">r{indexSnapshot.projectRevision}</strong> ·{' '}
                {indexSnapshot.coverage.totalChunks} chunks · {indexSnapshot.coverage.activeEntities} entities ·{' '}
                {storedVectors.length} stored vector(s)
              </span>
              {searchResponse && searchResponse.spoilerFilteredCount > 0 && (
                <span data-testid="spoiler-filtered-badge">
                  <AtelierStatusBadge
                    tone="belief"
                    label={`Spoiler Filter: hid ${searchResponse.spoilerFilteredCount} later/unverified item(s)`}
                  />
                </span>
              )}
            </div>
          )}

          {semanticStatus && (
            <div
              data-testid="semantic-search-status"
              className="rounded-lg border border-pcc-action/35 bg-pcc-surface px-3 py-1.5 text-xs text-pcc-ink dark:border-pcc-dark-action/35 dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
            >
              {semanticStatus}
            </div>
          )}
        </div>

        {/* Results Body */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-pcc-canvas p-5 dark:bg-pcc-dark-canvas sm:p-6">
          {!query.trim() ? (
            <div className="pcc-canon-surface rounded-xl p-6 text-center text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Enter a search query above to search across your working manuscript, immutable imported source snapshots, character entities, aliases, attributes, and relationships.
            </div>
          ) : searchResponse && searchResponse.results.length > 0 ? (
            searchResponse.results.map((item) => (
              <div
                key={item.anchorKey}
                data-testid="narrative-search-result-card"
                className="pcc-canon-surface space-y-2 rounded-xl p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{item.title}</span>
                    <span aria-hidden="true" className="text-pcc-muted">·</span>
                    <span className="font-mono text-[11px] pcc-tabular text-pcc-muted dark:text-pcc-dark-muted">
                      r{item.projectRevision}
                    </span>
                    <span aria-hidden="true" className="text-pcc-muted">·</span>
                    <span className="text-pcc-secondary dark:text-pcc-dark-secondary">{item.subtitle}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.channels.map((ch) => (
                      <AtelierStatusBadge
                        key={`${ch.channel}_${ch.namespaceKey ?? ''}`}
                        tone={
                          ch.channel === 'structured-exact'
                            ? 'canon'
                            : ch.channel === 'lexical-bm25'
                              ? 'action'
                              : 'inference'
                        }
                        label={`${ch.label} #${ch.rank}`}
                      />
                    ))}
                    <span className="font-mono text-[11px] pcc-tabular text-pcc-muted dark:text-pcc-dark-muted">
                      RRF {item.rrfScore.toFixed(4)}
                    </span>
                  </div>
                </div>

                <p className="whitespace-pre-wrap text-xs leading-relaxed text-pcc-ink dark:text-pcc-dark-ink">
                  {renderHighlightedExcerpt(item)}
                </p>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="search-result-peek-btn"
                    onClick={() => setPeekItem(peekItem?.anchorKey === item.anchorKey ? null : item)}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    {peekItem?.anchorKey === item.anchorKey ? 'Hide Source Peek' : 'Source Peek'}
                  </button>
                  {item.sourceKind === 'manuscript' && item.sectionId && onJumpToSection && (
                    <button
                      type="button"
                      data-testid="search-result-jump-btn"
                      onClick={() => {
                        onJumpToSection(item.sectionId!);
                        onClose();
                      }}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Open Scene in Write
                    </button>
                  )}
                </div>

                {peekItem?.anchorKey === item.anchorKey && (
                  <div
                    data-testid="search-result-source-peek"
                    className="pcc-reference-surface mt-2 space-y-1.5 rounded-lg p-3 text-xs"
                  >
                    <div className="font-semibold text-pcc-action dark:text-pcc-dark-action">
                      ◌ Provenance &amp; Anchor Verification
                    </div>
                    <div className="font-mono text-[11px] pcc-tabular text-pcc-secondary dark:text-pcc-dark-secondary">
                      Anchor: {item.anchorKey} · Revision: r{item.projectRevision}
                      {item.startOffset !== undefined && item.endOffset !== undefined
                        ? ` · Exact UTF-16 Span: [${item.startOffset}..${item.endOffset}] (${item.endOffset - item.startOffset} code units)`
                        : ''}
                    </div>
                    <div className="pcc-canon-surface whitespace-pre-wrap rounded-md p-2.5 font-serif text-xs text-pcc-ink dark:text-pcc-dark-ink">
                      {item.excerpt}
                    </div>
                  </div>
                )}
              </div>
            ))
          ) : (
            <div
              data-testid="narrative-search-empty-results"
              className="pcc-canon-surface rounded-xl p-6 text-center text-xs text-pcc-secondary dark:text-pcc-dark-secondary"
            >
              No matching passages, entities, or relationships found for &ldquo;{query}&rdquo; under the selected scope and reader boundary.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
