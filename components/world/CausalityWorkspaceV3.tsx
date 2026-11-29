import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import type { ExplicitCausalEdge } from '../../shared/narrativeTypes';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { buildCausalityProjection } from '../../lib/narrative/intelligence/worldReadModels';

export interface CausalityWorkspaceV3Props {
  project: CreativeProject;
  allowedSectionIds?: ReadonlySet<string>;
  readOnly?: boolean;
  onSaveCausalEdges?: (next: ExplicitCausalEdge[]) => void;
  onJumpToSection?: (sectionId: string) => void;
}

const RELATION_LABELS: Record<ExplicitCausalEdge['relationKind'], string> = {
  causes: 'causes',
  enables: 'enables',
  blocks: 'blocks',
  motivates: 'motivates',
  hypothesis: 'hypothesis →',
};

export const CausalityWorkspaceV3: React.FC<CausalityWorkspaceV3Props> = ({
  project,
  allowedSectionIds,
  readOnly = false,
  onSaveCausalEdges,
  onJumpToSection,
}) => {
  const [viewMode, setViewMode] = useState<'dag' | 'list'>('dag');
  const [causeChoice, setCauseChoice] = useState('');
  const [customCauseLabel, setCustomCauseLabel] = useState('');
  const [effectChoice, setEffectChoice] = useState('');
  const [customEffectLabel, setCustomEffectLabel] = useState('');
  const [relationKind, setRelationKind] = useState<ExplicitCausalEdge['relationKind']>('causes');
  const [epistemicKind, setEpistemicKind] =
    useState<ExplicitCausalEdge['epistemicKind']>('confirmed-fact');
  const [evidenceQuote, setEvidenceQuote] = useState('');
  const [groundedSectionId, setGroundedSectionId] = useState('');

  const sections = useMemo(
    () =>
      manuscriptSections(project).filter((s) =>
        allowedSectionIds ? allowedSectionIds.has(s.id) : true
      ),
    [project, allowedSectionIds]
  );

  const projection = useMemo(
    () => buildCausalityProjection(project, { allowedSectionIds }),
    [project, allowedSectionIds]
  );

  const storedEdges = project.narrative?.causalEdges ?? [];

  const handleAddEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !onSaveCausalEdges) return;
    const resolveEndpoint = (choice: string, custom: string) => {
      if (choice === '__custom__') {
        const clean = custom.trim();
        return clean
          ? { id: `event_${clean.toLowerCase().replace(/\W+/g, '_').slice(0, 32)}_${Date.now().toString(36)}`, label: clean }
          : null;
      }
      const sec = sections.find((s) => `section:${s.id}` === choice);
      if (sec) return { id: `section:${sec.id}`, label: sec.title || `Untitled ${sec.kind}` };
      const existing = [...projection.nodes, ...projection.unlinkedNodes].find((n) => n.id === choice);
      return existing ? { id: existing.id, label: existing.label } : null;
    };

    const cause = resolveEndpoint(causeChoice, customCauseLabel);
    const effect = resolveEndpoint(effectChoice, customEffectLabel);
    if (!cause || !effect || cause.id === effect.id) return;

    const newEdge: ExplicitCausalEdge = {
      id: `causal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      causeId: cause.id,
      causeLabel: cause.label,
      effectId: effect.id,
      effectLabel: effect.label,
      relationKind,
      epistemicKind,
      evidenceQuote: evidenceQuote.trim() || undefined,
      sectionId:
        groundedSectionId ||
        (cause.id.startsWith('section:') ? cause.id.slice(8) : undefined) ||
        (effect.id.startsWith('section:') ? effect.id.slice(8) : undefined),
      confirmedByAuthor: epistemicKind === 'confirmed-fact' || epistemicKind === 'explicit',
      updatedAt: new Date().toISOString(),
    };
    onSaveCausalEdges([...storedEdges, newEdge]);
    setCustomCauseLabel('');
    setCustomEffectLabel('');
    setEvidenceQuote('');
  };

  const handleDeleteEdge = (edgeId: string) => {
    if (readOnly || !onSaveCausalEdges) return;
    onSaveCausalEdges(storedEdges.filter((edge) => edge.id !== edgeId));
  };

  // Deterministic layered DAG layout coordinates for SVG rendering
  const dagLayout = useMemo(() => {
    const depth = new Map<string, number>();
    for (const node of projection.nodes) depth.set(node.id, 0);
    for (let pass = 0; pass < projection.nodes.length; pass++) {
      for (const edge of projection.edges) {
        const dSrc = depth.get(edge.causeId) ?? 0;
        const dTgt = depth.get(edge.effectId) ?? 0;
        if (dTgt <= dSrc && dSrc + 1 < projection.nodes.length + 2) {
          depth.set(edge.effectId, dSrc + 1);
        }
      }
    }
    const lanes = new Map<number, typeof projection.nodes>();
    for (const node of projection.nodes) {
      const col = depth.get(node.id) ?? 0;
      const arr = lanes.get(col) ?? [];
      arr.push(node);
      lanes.set(col, arr);
    }
    const coords = new Map<string, { x: number; y: number }>();
    const sortedCols = Array.from(lanes.keys()).sort((a, b) => a - b);
    sortedCols.forEach((col, colIdx) => {
      const colNodes = lanes.get(col) ?? [];
      colNodes.forEach((n, rowIdx) => {
        coords.set(n.id, { x: 110 + colIdx * 230, y: 70 + rowIdx * 96 });
      });
    });
    const width = Math.max(760, sortedCols.length * 230 + 180);
    const maxRows = Math.max(1, ...Array.from(lanes.values()).map((a) => a.length));
    const height = Math.max(300, maxRows * 96 + 80);
    return { coords, width, height };
  }, [projection]);

  const endpointOptions = [...projection.nodes, ...projection.unlinkedNodes];

  return (
    <div data-testid="world-causality-v3" className="flex h-full min-h-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-canvas/70 px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70">
        <div>
          <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Explicit Causality &amp; Dependencies (V3)
          </span>
          <span className="ml-2 text-pcc-muted dark:text-pcc-dark-muted">
            Temporal adjacency is never treated as causation. Only explicit causal edges appear here.
          </span>
        </div>
        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'dag' ? 'list' : 'dag'))}
          className="rounded border border-pcc-line bg-pcc-surface px-2.5 py-1 text-[11px] font-semibold dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
        >
          {viewMode === 'dag' ? 'Accessible List View' : 'Causal DAG View'}
        </button>
      </div>

      {projection.cycles.length > 0 && (
        <div
          role="alert"
          data-testid="causal-cycle-alert"
          className="rounded-lg border border-pcc-danger-ink/50 bg-pcc-danger px-3 py-2 text-xs text-pcc-danger-ink dark:border-pcc-dark-danger-ink/50 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
        >
          <strong className="font-semibold">Causal Cycle Detected:</strong>{' '}
          {projection.cycles.map((c) => c.description).join(' ')}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(250px,0.95fr)]">
        <div className="flex min-h-0 flex-col gap-2.5 overflow-auto">
          {/* DAG or List */}
          <div className="min-h-[260px] flex-1 overflow-auto rounded-lg border border-pcc-line bg-pcc-canvas/60 p-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/60">
            {projection.edges.length === 0 ? (
              <div className="flex h-full min-h-[200px] items-center justify-center p-4 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
                No explicit causal dependencies recorded yet. Add a verified or hypothesized causal link using the panel on the right; unlinked scenes remain listed below.
              </div>
            ) : viewMode === 'list' ? (
              <ul className="space-y-2 p-2 text-xs">
                {projection.edges.map((edge) => (
                  <li
                    key={edge.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-surface p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                  >
                    <div className="space-y-1">
                      <div className="font-semibold">
                        <span>{edge.causeLabel}</span>{' '}
                        <span className="font-mono text-[11px] text-pcc-action dark:text-pcc-dark-action">
                          —[{RELATION_LABELS[edge.relationKind]}]→
                        </span>{' '}
                        <span>{edge.effectLabel}</span>
                      </div>
                      <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                        Epistemic: {edge.epistemicKind}
                        {edge.evidenceQuote ? ` · Evidence: “${edge.evidenceQuote}”` : ''}
                      </div>
                    </div>
                    {!readOnly && onSaveCausalEdges && (
                      <button
                        type="button"
                        onClick={() => handleDeleteEdge(edge.id)}
                        className="rounded border border-pcc-danger-ink/40 bg-pcc-danger px-2 py-0.5 text-[11px] text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div
                className="relative"
                style={{ width: dagLayout.width, height: dagLayout.height }}
              >
                <svg
                  width={dagLayout.width}
                  height={dagLayout.height}
                  className="pointer-events-none absolute inset-0"
                  aria-hidden="true"
                >
                  <defs>
                    <marker
                      id="causal-arrow"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto"
                    >
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent-primary)" />
                    </marker>
                  </defs>
                  {projection.edges.map((edge) => {
                    const p1 = dagLayout.coords.get(edge.causeId);
                    const p2 = dagLayout.coords.get(edge.effectId);
                    if (!p1 || !p2) return null;
                    const x1 = p1.x + 84;
                    const y1 = p1.y;
                    const x2 = p2.x - 84;
                    const y2 = p2.y;
                    const midX = (x1 + x2) / 2;
                    const isHyp = edge.relationKind === 'hypothesis' || edge.epistemicKind === 'hypothesis';
                    return (
                      <g key={edge.id}>
                        <path
                          d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                          fill="none"
                          stroke={edge.relationKind === 'blocks' ? 'var(--accent-danger)' : 'var(--accent-primary)'}
                          strokeWidth={1.8}
                          strokeDasharray={isHyp ? '5 4' : undefined}
                          markerEnd="url(#causal-arrow)"
                        />
                        <text
                          x={midX}
                          y={(y1 + y2) / 2 - 5}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                          fill="var(--accent-primary)"
                        >
                          {edge.relationKind}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {projection.nodes.map((node) => {
                  const pos = dagLayout.coords.get(node.id);
                  if (!pos) return null;
                  return (
                    <div
                      key={node.id}
                      style={{ left: pos.x, top: pos.y, transform: 'translate(-50%, -50%)' }}
                      className={`absolute w-[166px] rounded-lg border px-2.5 py-1.5 text-xs shadow-sm ${
                        node.inCycle
                          ? 'border-pcc-danger-ink bg-pcc-danger text-pcc-danger-ink dark:border-pcc-dark-danger-ink dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink'
                          : 'border-pcc-line bg-pcc-surface text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink'
                      }`}
                    >
                      <div className="truncate font-semibold">{node.label}</div>
                      <div className="flex items-center justify-between text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
                        <span>{node.kind}</span>
                        {node.sectionId && onJumpToSection && (
                          <button
                            type="button"
                            onClick={() => onJumpToSection(node.sectionId!)}
                            className="text-pcc-action hover:underline dark:text-pcc-dark-action"
                          >
                            Open →
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unlinked Scenes & Events Shelf */}
          <div className="rounded-lg border border-pcc-line bg-pcc-surface p-2.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
            <div className="mb-1.5 text-[11px] font-semibold text-pcc-muted dark:text-pcc-dark-muted">
              Unlinked Scenes &amp; Events ({projection.unlinkedNodes.length}) — not yet assigned causal edges
            </div>
            <div className="flex flex-wrap gap-1.5">
              {projection.unlinkedNodes.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    if (!causeChoice) setCauseChoice(u.id);
                    else setEffectChoice(u.id);
                  }}
                  className="rounded border border-dashed border-pcc-line bg-pcc-canvas px-2 py-0.5 text-[11px] hover:border-pcc-action dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:hover:border-pcc-dark-action"
                >
                  {u.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Panel: Add Explicit Causal Edge + Active Edges List */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
          {!readOnly && onSaveCausalEdges ? (
            <form onSubmit={handleAddEdge} className="space-y-2 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
              <div className="font-semibold">Record Explicit Causal Link</div>
              <label className="block space-y-1">
                <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Cause</span>
                <select
                  aria-label="Causal source"
                  value={causeChoice}
                  onChange={(e) => setCauseChoice(e.target.value)}
                  className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="">Select cause scene/event…</option>
                  {endpointOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom__">+ Custom Event</option>
                </select>
              </label>
              {causeChoice === '__custom__' && (
                <input
                  type="text"
                  value={customCauseLabel}
                  onChange={(e) => setCustomCauseLabel(e.target.value)}
                  placeholder="Custom cause event label…"
                  className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                />
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Causal relation kind"
                  value={relationKind}
                  onChange={(e) =>
                    setRelationKind(e.target.value as ExplicitCausalEdge['relationKind'])
                  }
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="causes">causes</option>
                  <option value="enables">enables</option>
                  <option value="blocks">blocks</option>
                  <option value="motivates">motivates</option>
                  <option value="hypothesis">hypothesis</option>
                </select>
                <select
                  aria-label="Causal epistemic status"
                  value={epistemicKind}
                  onChange={(e) =>
                    setEpistemicKind(e.target.value as ExplicitCausalEdge['epistemicKind'])
                  }
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="confirmed-fact">Confirmed Canon</option>
                  <option value="explicit">Explicit in Text</option>
                  <option value="hypothesis">Hypothesis</option>
                  <option value="interpretation">Interpretation</option>
                  <option value="reported">Reported by Character</option>
                </select>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Effect</span>
                <select
                  aria-label="Causal effect"
                  value={effectChoice}
                  onChange={(e) => setEffectChoice(e.target.value)}
                  className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="">Select effect scene/event…</option>
                  {endpointOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom__">+ Custom Event</option>
                </select>
              </label>
              {effectChoice === '__custom__' && (
                <input
                  type="text"
                  value={customEffectLabel}
                  onChange={(e) => setCustomEffectLabel(e.target.value)}
                  placeholder="Custom effect event label…"
                  className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                />
              )}

              <select
                aria-label="Grounding section"
                value={groundedSectionId}
                onChange={(e) => setGroundedSectionId(e.target.value)}
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <option value="">Optional grounding scene…</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title || `Untitled ${s.kind}`}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={evidenceQuote}
                onChange={(e) => setEvidenceQuote(e.target.value)}
                placeholder="Evidence quote or rationale…"
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
              <button
                type="submit"
                disabled={!causeChoice || !effectChoice}
                className="w-full rounded bg-pcc-action px-3 py-1.5 text-xs font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover disabled:opacity-45 dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
              >
                Add Causal Dependency
              </button>
            </form>
          ) : (
            <p className="rounded border border-pcc-stale-ink/35 bg-pcc-stale p-2 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
              Causal edge creation is disabled while viewing through the Reader Boundary.
            </p>
          )}

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold">
              Recorded Dependencies ({projection.edges.length})
            </div>
            {projection.edges.map((edge) => (
              <div
                key={edge.id}
                className="rounded border border-pcc-line bg-pcc-canvas p-2 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <div className="font-medium">
                  {edge.causeLabel} → <em>{edge.relationKind}</em> → {edge.effectLabel}
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
                  <span>{edge.epistemicKind}</span>
                  {!readOnly && onSaveCausalEdges && (
                    <button
                      type="button"
                      onClick={() => handleDeleteEdge(edge.id)}
                      className="text-pcc-danger-ink hover:underline dark:text-pcc-dark-danger-ink"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
};
