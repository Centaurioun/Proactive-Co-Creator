import React, { useMemo, useState } from 'react';
import type { CreativeProject, Entity, StoryBibleFields } from '../../shared/types';
import type { MindMapEdgeRecord, MindMapNodeRecord, MindMapState } from '../../shared/narrativeTypes';
import {
  buildSpatialMindMapProjection,
  type SpatialMindMapNode,
} from '../../lib/narrative/intelligence/mindMapEngine';

export interface MindMapWorkspaceV1Props {
  project: CreativeProject;
  allowedEntityIds?: ReadonlySet<string>;
  readOnly?: boolean;
  onSaveMindMapState?: (next: MindMapState) => void;
  onSelectEntity?: (entity: Entity) => void;
  onInspectStoryField?: (field: keyof StoryBibleFields) => void;
  onJumpToSection?: (sectionId: string) => void;
  onSendNodeToStudio?: (node: SpatialMindMapNode) => void;
}

const NODE_KIND_COLORS: Record<MindMapNodeRecord['nodeKind'], string> = {
  root: 'border-pcc-action bg-pcc-draft text-pcc-ink dark:border-pcc-dark-action dark:bg-pcc-dark-draft dark:text-pcc-dark-ink',
  theme: 'border-pcc-stale-ink/60 bg-pcc-stale text-pcc-stale-ink dark:border-pcc-dark-stale-ink/60 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink',
  plot: 'border-pcc-action/60 bg-pcc-surface text-pcc-ink dark:border-pcc-dark-action/60 dark:bg-pcc-dark-surface dark:text-pcc-dark-ink',
  character: 'border-pcc-evidence-ink/60 bg-pcc-evidence text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/60 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink',
  setting: 'border-pcc-control bg-pcc-mat text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-mat dark:text-pcc-dark-ink',
  rule: 'border-pcc-danger-ink/60 bg-pcc-danger text-pcc-danger-ink dark:border-pcc-dark-danger-ink/60 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink',
  idea: 'border-pcc-inference-ink/60 bg-pcc-inference text-pcc-inference-ink dark:border-pcc-dark-inference-ink/60 dark:bg-pcc-dark-inference dark:text-pcc-dark-inference-ink',
  note: 'border-pcc-line bg-pcc-surface text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink',
};

export const MindMapWorkspaceV1: React.FC<MindMapWorkspaceV1Props> = ({
  project,
  allowedEntityIds,
  readOnly = false,
  onSaveMindMapState,
  onSelectEntity,
  onInspectStoryField,
  onJumpToSection,
  onSendNodeToStudio,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'accepted' | 'exploratory'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedBranchId, setFocusedBranchId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('mm_root');
  const [viewMode, setViewMode] = useState<'canvas' | 'outline'>('canvas');
  const [zoom, setZoom] = useState(0.85);

  const [newLabel, setNewLabel] = useState('');
  const [newParentId, setNewParentId] = useState('mm_branch_exploratory');
  const [newKind, setNewKind] = useState<MindMapNodeRecord['nodeKind']>('idea');
  const [newStatus, setNewStatus] = useState<'accepted' | 'exploratory'>('exploratory');
  const [newNote, setNewNote] = useState('');

  const [edgeTargetId, setEdgeTargetId] = useState('');
  const [edgeLabel, setEdgeLabel] = useState('associates with');

  const currentState: MindMapState = useMemo(
    () =>
      project.narrative?.mindMapState ?? {
        customNodes: [],
        customEdges: [],
        collapsedBranchIds: [],
        positionsByNodeId: {},
      },
    [project.narrative?.mindMapState]
  );

  const projection = useMemo(
    () =>
      buildSpatialMindMapProjection(project, {
        statusFilter,
        searchQuery,
        focusedBranchId,
        allowedEntityIds,
      }),
    [project, statusFilter, searchQuery, focusedBranchId, allowedEntityIds]
  );

  const nodeById = useMemo(
    () => new Map(projection.nodes.map((node) => [node.id, node])),
    [projection.nodes]
  );

  const selectedNode = nodeById.get(selectedNodeId) ?? projection.nodes[0] ?? null;

  const commitState = (next: MindMapState) => {
    if (readOnly || !onSaveMindMapState) return;
    onSaveMindMapState({
      ...next,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleCollapse = (branchId: string) => {
    const exists = currentState.collapsedBranchIds.includes(branchId);
    const collapsedBranchIds = exists
      ? currentState.collapsedBranchIds.filter((id) => id !== branchId)
      : [...currentState.collapsedBranchIds, branchId];
    commitState({ ...currentState, collapsedBranchIds });
  };

  const handleAddNode = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label || readOnly) return;
    const node: MindMapNodeRecord = {
      id: `mm_node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      nodeKind: newKind,
      parentId: newParentId || 'mm_branch_exploratory',
      epistemicStatus: newStatus,
      note: newNote.trim(),
      collapsed: false,
      updatedAt: new Date().toISOString(),
    };
    commitState({
      ...currentState,
      customNodes: [...currentState.customNodes, node],
    });
    setSelectedNodeId(node.id);
    setNewLabel('');
    setNewNote('');
  };

  const handleToggleCustomNodeStatus = (nodeId: string) => {
    const existing = currentState.customNodes.find((n) => n.id === nodeId);
    if (!existing) return;
    commitState({
      ...currentState,
      customNodes: currentState.customNodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              epistemicStatus: n.epistemicStatus === 'accepted' ? 'exploratory' : 'accepted',
              updatedAt: new Date().toISOString(),
            }
          : n
      ),
    });
  };

  const handleRemoveCustomNode = (nodeId: string) => {
    commitState({
      ...currentState,
      customNodes: currentState.customNodes.filter((n) => n.id !== nodeId),
      customEdges: currentState.customEdges.filter(
        (e) => e.sourceNodeId !== nodeId && e.targetNodeId !== nodeId
      ),
    });
    if (selectedNodeId === nodeId) setSelectedNodeId('mm_root');
  };

  const handleAddCustomEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNode || !edgeTargetId || edgeTargetId === selectedNode.id || readOnly) return;
    const edge: MindMapEdgeRecord = {
      id: `mm_edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sourceNodeId: selectedNode.id,
      targetNodeId: edgeTargetId,
      label: edgeLabel.trim() || 'associates with',
      epistemicStatus: 'exploratory',
    };
    commitState({
      ...currentState,
      customEdges: [...currentState.customEdges, edge],
    });
    setEdgeTargetId('');
  };

  const canvasBounds = useMemo(() => {
    let minX = 0;
    let minY = 0;
    let maxX = 1100;
    let maxY = 720;
    for (const n of projection.nodes) {
      minX = Math.min(minX, n.x - 160);
      minY = Math.min(minY, n.y - 100);
      maxX = Math.max(maxX, n.x + 180);
      maxY = Math.max(maxY, n.y + 120);
    }
    return {
      minX,
      minY,
      width: Math.max(960, maxX - minX),
      height: Math.max(640, maxY - minY),
    };
  }, [projection.nodes]);

  const branchTargets = projection.nodes.filter(
    (n) => n.nodeKind === 'root' || n.id.startsWith('mm_branch_')
  );

  return (
    <div data-testid="world-mind-map-v1" className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-mat/70 px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat/70">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter branches, entities, or ideas..."
            aria-label="Filter spatial mind map"
            className="w-48 rounded border border-pcc-control/70 bg-pcc-surface px-2.5 py-1 text-xs text-pcc-ink dark:border-pcc-dark-control/70 dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
          />
          <div role="group" aria-label="Mind map status filter" className="flex rounded border border-pcc-line bg-pcc-surface p-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
            {(
              [
                ['all', 'All'],
                ['accepted', '● Accepted'],
                ['exploratory', '◌ Exploratory'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  statusFilter === key
                    ? 'bg-pcc-action text-pcc-action-contrast dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                    : 'text-pcc-muted hover:text-pcc-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {focusedBranchId && (
            <button
              type="button"
              onClick={() => setFocusedBranchId(null)}
              className="rounded border border-pcc-action/45 bg-pcc-draft px-2 py-0.5 text-[11px] font-semibold text-pcc-action dark:border-pcc-dark-action/45 dark:bg-pcc-dark-draft dark:text-pcc-dark-action"
            >
              Show All Branches
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {viewMode === 'canvas' && (
            <div className="flex items-center gap-1 text-[11px] tabular-nums">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
                className="rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                aria-label="Zoom out mind map"
              >
                −
              </button>
              <span className="min-w-10 text-center">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
                className="rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                aria-label="Zoom in mind map"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setZoom(0.85)}
                className="rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
              >
                Fit
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'canvas' ? 'outline' : 'canvas'))}
            className="rounded border border-pcc-line bg-pcc-surface px-2.5 py-1 text-[11px] font-semibold text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
          >
            {viewMode === 'canvas' ? 'Outline List View' : 'Spatial Canvas View'}
          </button>
        </div>
      </div>

      <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
        <strong>Spatial Mind Map (V1):</strong> Spatial adjacency shows thematic association only, never causation.
        Solid nodes (●) reflect accepted canon; dashed nodes (◌) mark exploratory ideas.
      </p>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(240px,0.9fr)]">
        {/* Main Spatial Canvas OR Accessible Outline */}
        <div className="min-h-[340px] flex-1 overflow-auto rounded-lg border border-pcc-line bg-pcc-canvas/50 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50">
          {viewMode === 'outline' ? (
            <ul className="space-y-1.5 p-3 text-xs" aria-label="Spatial mind map outline">
              {projection.nodes.map((node) => (
                <li key={node.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-pcc-line bg-pcc-surface px-2.5 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(node.id)}
                    className="text-left font-medium text-pcc-ink hover:underline dark:text-pcc-dark-ink"
                  >
                    <span aria-hidden="true">{node.epistemicStatus === 'accepted' ? '● ' : '◌ '}</span>
                    {node.label}
                  </button>
                  <span className="text-[10px] uppercase text-pcc-muted dark:text-pcc-dark-muted">
                    {node.nodeKind} · {node.epistemicStatus}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div
              className="relative"
              style={{
                width: canvasBounds.width * zoom,
                height: canvasBounds.height * zoom,
              }}
            >
              <svg
                width={canvasBounds.width * zoom}
                height={canvasBounds.height * zoom}
                viewBox={`${canvasBounds.minX} ${canvasBounds.minY} ${canvasBounds.width} ${canvasBounds.height}`}
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                {projection.edges.map((edge) => {
                  const src = nodeById.get(edge.sourceId);
                  const tgt = nodeById.get(edge.targetId);
                  if (!src || !tgt) return null;
                  const midX = (src.x + tgt.x) / 2;
                  const midY = (src.y + tgt.y) / 2;
                  const isExp = edge.epistemicStatus === 'exploratory';
                  return (
                    <g key={edge.id}>
                      <path
                        d={`M ${src.x} ${src.y} Q ${midX} ${src.y} ${tgt.x} ${tgt.y}`}
                        fill="none"
                        stroke={isExp ? 'var(--accent-inference)' : 'var(--border-control)'}
                        strokeWidth={isExp ? 1.5 : 1.75}
                        strokeDasharray={isExp ? '5 4' : undefined}
                        opacity={0.78}
                      />
                      {edge.label && (
                        <text
                          x={midX}
                          y={midY - 4}
                          textAnchor="middle"
                          fontSize="10"
                          fill="var(--text-muted)"
                        >
                          {edge.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {projection.nodes.map((node) => {
                const left = (node.x - canvasBounds.minX) * zoom;
                const top = (node.y - canvasBounds.minY) * zoom;
                const isSelected = node.id === selectedNodeId;
                const isDashed = node.epistemicStatus === 'exploratory';
                return (
                  <div
                    key={node.id}
                    style={{
                      left,
                      top,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className={`absolute max-w-[175px] rounded-lg border px-2.5 py-1.5 text-left text-xs shadow-sm transition ${
                      isDashed ? 'border-dashed' : 'border-solid'
                    } ${NODE_KIND_COLORS[node.nodeKind]} ${
                      isSelected ? 'ring-2 ring-pcc-focus dark:ring-pcc-dark-focus' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedNodeId(node.id)}
                      className="w-full text-left"
                    >
                      <div className="truncate font-semibold">
                        <span aria-hidden="true">
                          {node.epistemicStatus === 'accepted' ? '● ' : '◌ '}
                        </span>
                        {node.label}
                      </div>
                      {node.detail && (
                        <div className="mt-0.5 line-clamp-2 text-[10px] opacity-80">
                          {node.detail}
                        </div>
                      )}
                    </button>
                    {node.id.startsWith('mm_branch_') && (
                      <div className="mt-1 flex items-center gap-1 border-t border-current/15 pt-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() => handleToggleCollapse(node.id)}
                          className="underline"
                        >
                          {node.collapsed ? `Expand (${node.childCount})` : 'Collapse'}
                        </button>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() =>
                            setFocusedBranchId((prev) => (prev === node.id ? null : node.id))
                          }
                          className="underline"
                        >
                          {focusedBranchId === node.id ? 'Unfocus' : 'Focus'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Side Panel: Selected Node Details + Add Exploratory Node / Link */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
          {selectedNode && (
            <div className="space-y-2 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                    {selectedNode.nodeKind} · {selectedNode.epistemicStatus}
                  </div>
                  <h3 className="text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
                    {selectedNode.label}
                  </h3>
                </div>
              </div>
              {selectedNode.detail && (
                <p className="whitespace-pre-wrap text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                  {selectedNode.detail}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedNode.linkedEntityId && onSelectEntity && (
                  <button
                    type="button"
                    onClick={() => {
                      const found = project.snapshot.entities.find(
                        (e) => (e.id ?? e.name) === selectedNode.linkedEntityId
                      );
                      if (found) onSelectEntity(found);
                    }}
                    className="rounded border border-pcc-line px-2 py-1 text-[11px] font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line dark:hover:bg-pcc-dark-canvas"
                  >
                    Inspect Entity →
                  </button>
                )}
                {selectedNode.linkedStoryField && onInspectStoryField && (
                  <button
                    type="button"
                    onClick={() =>
                      onInspectStoryField(selectedNode.linkedStoryField as keyof StoryBibleFields)
                    }
                    className="rounded border border-pcc-line px-2 py-1 text-[11px] font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line dark:hover:bg-pcc-dark-canvas"
                  >
                    Open Story Bible →
                  </button>
                )}
                {selectedNode.linkedSectionId && onJumpToSection && (
                  <button
                    type="button"
                    onClick={() => onJumpToSection(selectedNode.linkedSectionId!)}
                    className="rounded border border-pcc-line px-2 py-1 text-[11px] font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line dark:hover:bg-pcc-dark-canvas"
                  >
                    Jump to Scene →
                  </button>
                )}
                {onSendNodeToStudio && (
                  <button
                    type="button"
                    onClick={() => onSendNodeToStudio(selectedNode)}
                    className="rounded border border-pcc-action/45 bg-pcc-draft px-2 py-1 text-[11px] font-semibold text-pcc-action hover:opacity-90 dark:border-pcc-dark-action/45 dark:bg-pcc-dark-draft dark:text-pcc-dark-action"
                  >
                    Explore in Studio →
                  </button>
                )}
                {!readOnly && selectedNode.hasCustomRecord && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleToggleCustomNodeStatus(selectedNode.id)}
                      className="rounded border border-pcc-evidence-ink/40 bg-pcc-evidence px-2 py-1 text-[11px] font-medium text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink"
                    >
                      Mark {selectedNode.epistemicStatus === 'accepted' ? 'Exploratory' : 'Accepted'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomNode(selectedNode.id)}
                      className="rounded border border-pcc-danger-ink/40 bg-pcc-danger px-2 py-1 text-[11px] text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
                    >
                      Remove Node
                    </button>
                  </>
                )}
              </div>

              {!readOnly && onSaveMindMapState && (
                <form onSubmit={handleAddCustomEdge} className="mt-2 space-y-1.5 border-t border-pcc-line pt-2 dark:border-pcc-dark-line">
                  <div className="text-[11px] font-semibold">Add Associative Link from Here</div>
                  <select
                    aria-label="Target mind map node"
                    value={edgeTargetId}
                    onChange={(e) => setEdgeTargetId(e.target.value)}
                    className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                  >
                    <option value="">Select target node…</option>
                    {projection.nodes
                      .filter((n) => n.id !== selectedNode.id)
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                  </select>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={edgeLabel}
                      onChange={(e) => setEdgeLabel(e.target.value)}
                      placeholder="Link label (e.g., mirrors)"
                      className="min-w-0 flex-1 rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                    />
                    <button
                      type="submit"
                      disabled={!edgeTargetId}
                      className="rounded bg-pcc-action px-2.5 py-1 text-[11px] font-semibold text-pcc-action-contrast disabled:opacity-45 dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast"
                    >
                      Link
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {!readOnly && onSaveMindMapState && (
            <form onSubmit={handleAddNode} className="space-y-2">
              <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Add Mind Map Node
              </div>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Idea, motif, or question label…"
                className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1.5 text-xs dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Parent branch"
                  value={newParentId}
                  onChange={(e) => setNewParentId(e.target.value)}
                  className="rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                >
                  {branchTargets.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Node epistemic status"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as 'accepted' | 'exploratory')}
                  className="rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                >
                  <option value="exploratory">◌ Exploratory</option>
                  <option value="accepted">● Accepted</option>
                </select>
              </div>
              <select
                aria-label="Node kind"
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as MindMapNodeRecord['nodeKind'])}
                className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
              >
                <option value="idea">Idea / Question</option>
                <option value="theme">Theme</option>
                <option value="plot">Plot Beat</option>
                <option value="character">Character Note</option>
                <option value="setting">Setting / World</option>
                <option value="rule">World Rule</option>
                <option value="note">General Note</option>
              </select>
              <textarea
                rows={2}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Optional note or quote…"
                className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
              />
              <button
                type="submit"
                disabled={!newLabel.trim()}
                className="w-full rounded bg-pcc-action px-3 py-1.5 text-xs font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover disabled:opacity-45 dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
              >
                Add Node to Mind Map
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
};
