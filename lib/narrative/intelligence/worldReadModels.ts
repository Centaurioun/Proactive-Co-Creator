import type { CreativeProject, Entity, Relationship } from '../../../shared/types.ts';
import type { ExplicitCausalEdge } from '../../../shared/narrativeTypes.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { buildDualTrackChronology, type DualTrackChronologyProjection } from './chronologyEngine.ts';
import { buildEpistemicMatrixProjection, type EpistemicMatrixProjection } from './epistemicMatrix.ts';
import { buildSpatialMindMapProjection, type MindMapProjection } from './mindMapEngine.ts';
import { buildThreadsAndPromisesProjection, type ThreadsAndPromisesProjection } from './threadTracker.ts';

/**
 * WP04 C2/C3 — Shared Unified World Intelligence Read Models (V1–V6).
 *
 * Powers World views from canonical project records + optional Reader boundary
 * without duplicating canon or imposing silent 80/100 truncation caps.
 */

export interface MultigraphRelationshipEdge {
  relationship: Relationship;
  canonicalId: string;
  sourceEntityId: string;
  targetEntityId: string;
  parallelIndex: number;
  parallelTotal: number;
  hasReverseEdge: boolean;
  curveOffset: number; // px perpendicular curve offset for parallel/reverse edges
  epistemicDisplay: 'confirmed' | 'belief' | 'reported' | 'inferred' | 'proposed';
}

export interface CausalityGraphProjection {
  nodes: Array<{
    id: string;
    label: string;
    kind: 'scene' | 'event' | 'entity' | 'custom';
    sectionId?: string;
    inCycle: boolean;
    hasCausalLinks: boolean;
  }>;
  edges: ExplicitCausalEdge[];
  unlinkedNodes: Array<{
    id: string;
    label: string;
    kind: 'scene' | 'event' | 'entity' | 'custom';
    sectionId?: string;
  }>;
  cycles: Array<{
    id: string;
    nodeIds: string[];
    description: string;
  }>;
}

export interface WorldIntelligenceBundle {
  mindMap: MindMapProjection;
  storyMap: {
    entities: Entity[];
    multigraphEdges: MultigraphRelationshipEdge[];
    totalEntityCount: number;
    totalRelationshipCount: number;
  };
  causality: CausalityGraphProjection;
  chronology: DualTrackChronologyProjection;
  epistemicMatrix: EpistemicMatrixProjection;
  threads: ThreadsAndPromisesProjection;
}

export function buildRelationshipMultigraph(
  entities: readonly Entity[],
  relationships: readonly Relationship[]
): MultigraphRelationshipEdge[] {
  const byId = new Map<string, Entity>();
  const byLowerName = new Map<string, Entity>();
  for (const e of entities) {
    const cid = e.id ?? e.name;
    byId.set(cid, e);
    byLowerName.set(e.name.toLowerCase(), e);
  }

  const resolved: Array<{
    relationship: Relationship;
    canonicalId: string;
    sourceEntityId: string;
    targetEntityId: string;
    unorderedPairKey: string;
    directedPairKey: string;
  }> = [];

  relationships.forEach((rel, index) => {
    const src =
      (rel.sourceId ? byId.get(rel.sourceId) : undefined) ??
      byLowerName.get(rel.source.toLowerCase());
    const tgt =
      (rel.targetId ? byId.get(rel.targetId) : undefined) ??
      byLowerName.get(rel.target.toLowerCase());
    if (!src || !tgt) return;
    const srcId = src.id ?? src.name;
    const tgtId = tgt.id ?? tgt.name;
    const sortedPair = [srcId, tgtId].sort();
    resolved.push({
      relationship: rel,
      canonicalId: rel.id ?? `rel_${srcId}_${tgtId}_${index}`,
      sourceEntityId: srcId,
      targetEntityId: tgtId,
      unorderedPairKey: `${sortedPair[0]}::${sortedPair[1]}`,
      directedPairKey: `${srcId}->${tgtId}`,
    });
  });

  const pairGroups = new Map<string, typeof resolved>();
  for (const item of resolved) {
    const arr = pairGroups.get(item.unorderedPairKey) ?? [];
    arr.push(item);
    pairGroups.set(item.unorderedPairKey, arr);
  }

  return resolved.map((item) => {
    const group = pairGroups.get(item.unorderedPairKey) ?? [item];
    const idx = group.indexOf(item);
    const total = group.length;
    const reverseKey = `${item.targetEntityId}->${item.sourceEntityId}`;
    const hasReverseEdge = group.some((other) => other.directedPairKey === reverseKey);

    let curveOffset = 0;
    if (total > 1 || hasReverseEdge) {
      const centered = idx - (total - 1) / 2;
      curveOffset = centered === 0 && hasReverseEdge ? 26 : centered * 32;
    }

    const rel = item.relationship;
    let epistemicDisplay: MultigraphRelationshipEdge['epistemicDisplay'] = 'confirmed';
    if (rel.epistemicKind === 'belief') epistemicDisplay = 'belief';
    else if (rel.epistemicKind === 'reported') epistemicDisplay = 'reported';
    else if (rel.status === 'pending') epistemicDisplay = 'proposed';
    else if (rel.provenance === 'ai-inferred') epistemicDisplay = 'inferred';

    return {
      relationship: rel,
      canonicalId: item.canonicalId,
      sourceEntityId: item.sourceEntityId,
      targetEntityId: item.targetEntityId,
      parallelIndex: idx,
      parallelTotal: total,
      hasReverseEdge,
      curveOffset,
      epistemicDisplay,
    };
  });
}

export function buildCausalityProjection(
  project: CreativeProject,
  options?: {
    allowedSectionIds?: ReadonlySet<string>;
  }
): CausalityGraphProjection {
  const sections = manuscriptSections(project).filter((s) =>
    options?.allowedSectionIds ? options.allowedSectionIds.has(s.id) : true
  );
  const rawEdges = (project.narrative?.causalEdges ?? []).filter((edge) =>
    options?.allowedSectionIds && edge.sectionId
      ? options.allowedSectionIds.has(edge.sectionId)
      : true
  );

  const nodeMap = new Map<
    string,
    {
      id: string;
      label: string;
      kind: 'scene' | 'event' | 'entity' | 'custom';
      sectionId?: string;
      inCycle: boolean;
      hasCausalLinks: boolean;
    }
  >();

  for (const sec of sections) {
    const nodeId = `section:${sec.id}`;
    nodeMap.set(nodeId, {
      id: nodeId,
      label: sec.title || `Untitled ${sec.kind}`,
      kind: 'scene',
      sectionId: sec.id,
      inCycle: false,
      hasCausalLinks: false,
    });
  }

  for (const edge of rawEdges) {
    if (!nodeMap.has(edge.causeId)) {
      nodeMap.set(edge.causeId, {
        id: edge.causeId,
        label: edge.causeLabel,
        kind: edge.causeId.startsWith('entity:') ? 'entity' : edge.causeId.startsWith('section:') ? 'scene' : 'event',
        sectionId: edge.causeId.startsWith('section:') ? edge.causeId.slice(8) : edge.sectionId,
        inCycle: false,
        hasCausalLinks: true,
      });
    } else {
      nodeMap.get(edge.causeId)!.hasCausalLinks = true;
    }

    if (!nodeMap.has(edge.effectId)) {
      nodeMap.set(edge.effectId, {
        id: edge.effectId,
        label: edge.effectLabel,
        kind: edge.effectId.startsWith('entity:') ? 'entity' : edge.effectId.startsWith('section:') ? 'scene' : 'event',
        sectionId: edge.effectId.startsWith('section:') ? edge.effectId.slice(8) : edge.sectionId,
        inCycle: false,
        hasCausalLinks: true,
      });
    } else {
      nodeMap.get(edge.effectId)!.hasCausalLinks = true;
    }
  }

  // Topological cycle detection on causal edges (cycles may indicate paradoxical causal loops)
  const adj = new Map<string, string[]>();
  const inDeg = new Map<string, number>();
  for (const id of nodeMap.keys()) {
    adj.set(id, []);
    inDeg.set(id, 0);
  }
  for (const edge of rawEdges) {
    adj.get(edge.causeId)?.push(edge.effectId);
    inDeg.set(edge.effectId, (inDeg.get(edge.effectId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDeg.entries()) {
    if (deg === 0) queue.push(id);
  }
  const visited = new Set<string>();
  while (queue.length > 0) {
    const curr = queue.shift()!;
    visited.add(curr);
    for (const nxt of adj.get(curr) ?? []) {
      const nextDeg = (inDeg.get(nxt) ?? 1) - 1;
      inDeg.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }

  const cycleNodes = Array.from(nodeMap.values()).filter(
    (node) => node.hasCausalLinks && !visited.has(node.id)
  );
  const cycles: CausalityGraphProjection['cycles'] = [];
  if (cycleNodes.length > 0) {
    for (const n of cycleNodes) n.inCycle = true;
    cycles.push({
      id: `causal_cycle_${cycleNodes.map((n) => n.id).join('_').slice(0, 40)}`,
      nodeIds: cycleNodes.map((n) => n.id),
      description: `Explicit causal cycle detected across ${cycleNodes.map((n) => n.label).join(' → ')}. Temporal adjacency is never treated as causality.`,
    });
  }

  const allNodes = Array.from(nodeMap.values());
  return {
    nodes: allNodes.filter((n) => n.hasCausalLinks),
    edges: rawEdges,
    unlinkedNodes: allNodes
      .filter((n) => !n.hasCausalLinks)
      .map(({ id, label, kind, sectionId }) => ({ id, label, kind, sectionId })),
    cycles,
  };
}

export function buildWorldIntelligenceReadModels(
  project: CreativeProject,
  options?: {
    allowedSectionIds?: ReadonlySet<string>;
    allowedEntityIds?: ReadonlySet<string>;
    allowedRelationships?: readonly Relationship[];
    readerCutoffOrder?: number | null;
    readerCutoffCharOffset?: number | null;
  }
): WorldIntelligenceBundle {
  const entities = project.snapshot.entities.filter((e) => {
    if (e.category === 'scene') return false;
    if (options?.allowedEntityIds && e.id && !options.allowedEntityIds.has(e.id)) return false;
    return true;
  });
  const relationships = options?.allowedRelationships ?? project.snapshot.relationships;

  return {
    mindMap: buildSpatialMindMapProjection(project, {
      allowedEntityIds: options?.allowedEntityIds,
    }),
    storyMap: {
      entities,
      multigraphEdges: buildRelationshipMultigraph(entities, relationships),
      totalEntityCount: entities.length,
      totalRelationshipCount: relationships.length,
    },
    causality: buildCausalityProjection(project, {
      allowedSectionIds: options?.allowedSectionIds,
    }),
    chronology: buildDualTrackChronology(project, {
      allowedSectionIds: options?.allowedSectionIds,
    }),
    epistemicMatrix: buildEpistemicMatrixProjection(project, {
      readerCutoffOrder: options?.readerCutoffOrder ?? null,
      readerCutoffCharOffset: options?.readerCutoffCharOffset ?? null,
      allowedEntityIds: options?.allowedEntityIds,
    }),
    threads: buildThreadsAndPromisesProjection(project, {
      allowedSectionIds: options?.allowedSectionIds,
      allowedEntityIds: options?.allowedEntityIds,
    }),
  };
}
