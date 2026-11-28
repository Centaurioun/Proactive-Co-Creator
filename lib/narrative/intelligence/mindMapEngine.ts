import type { CreativeProject, Entity, StoryBibleFields } from '../../../shared/types.ts';
import type {
  MindMapEdgeRecord,
  MindMapNodeRecord,
} from '../../../shared/narrativeTypes.ts';

/**
 * WP04 C2/C3 (V1) — Spatial Associative Mind Map Projection.
 *
 * Combines Story Bible branches, canon entities, and author exploratory MindMapState notes/nodes
 * into a deterministic radial/branch spatial layout.
 * Strictly associative (adjacency != causality). Separates accepted (`●`) vs exploratory (`◌`).
 */

export interface SpatialMindMapNode {
  id: string;
  label: string;
  nodeKind: MindMapNodeRecord['nodeKind'];
  parentId?: string;
  epistemicStatus: 'accepted' | 'exploratory';
  detail: string;
  linkedEntityId?: string;
  linkedStoryField?: keyof StoryBibleFields | string;
  linkedSectionId?: string;
  x: number;
  y: number;
  collapsed: boolean;
  childCount: number;
  hasCustomRecord: boolean;
}

export interface SpatialMindMapEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  epistemicStatus: 'accepted' | 'exploratory';
}

export interface MindMapProjection {
  nodes: SpatialMindMapNode[];
  edges: SpatialMindMapEdge[];
  collapsedBranchIds: string[];
  focusedBranchId: string | null;
}

const BRANCH_ROOTS: Array<{
  id: string;
  label: string;
  nodeKind: MindMapNodeRecord['nodeKind'];
  fields: Array<keyof StoryBibleFields>;
  angleDeg: number;
}> = [
  { id: 'mm_branch_themes', label: 'Themes & Tone', nodeKind: 'theme', fields: ['themes', 'genre', 'tone'], angleDeg: -135 },
  { id: 'mm_branch_plot', label: 'Plot & Stakes', nodeKind: 'plot', fields: ['centralConflict', 'pacing', 'narrativePerspective'], angleDeg: -45 },
  { id: 'mm_branch_world', label: 'Setting & Rules', nodeKind: 'setting', fields: ['setting', 'continuityRules', 'explicitExclusions'], angleDeg: 45 },
  { id: 'mm_branch_characters', label: 'Characters & Cast', nodeKind: 'character', fields: [], angleDeg: 135 },
  { id: 'mm_branch_exploratory', label: 'Exploratory Notes', nodeKind: 'idea', fields: [], angleDeg: 180 },
];

export function buildSpatialMindMapProjection(
  project: CreativeProject,
  options?: {
    statusFilter?: 'all' | 'accepted' | 'exploratory';
    searchQuery?: string;
    focusedBranchId?: string | null;
    allowedEntityIds?: ReadonlySet<string>;
  }
): MindMapProjection {
  const state = project.narrative?.mindMapState;
  const collapsedSet = new Set(state?.collapsedBranchIds ?? []);
  const customPositions = state?.positionsByNodeId ?? {};
  const q = options?.searchQuery?.trim().toLowerCase() ?? '';
  const statusFilter = options?.statusFilter ?? 'all';
  const focusId = options?.focusedBranchId ?? null;

  const nodes: SpatialMindMapNode[] = [];
  const edges: SpatialMindMapEdge[] = [];

  const rootPos = customPositions['mm_root'] ?? { x: 520, y: 340 };
  nodes.push({
    id: 'mm_root',
    label: project.name || 'Story Core',
    nodeKind: 'root',
    epistemicStatus: 'accepted',
    detail: project.snapshot.originalIdea.slice(0, 220),
    x: rootPos.x,
    y: rootPos.y,
    collapsed: false,
    childCount: BRANCH_ROOTS.length,
    hasCustomRecord: false,
  });

  const childrenByParent = new Map<string, Omit<SpatialMindMapNode, 'x' | 'y' | 'childCount'>[]>();
  const addChild = (parentId: string, item: Omit<SpatialMindMapNode, 'x' | 'y' | 'childCount'>) => {
    const arr = childrenByParent.get(parentId) ?? [];
    arr.push(item);
    childrenByParent.set(parentId, arr);
  };

  for (const branch of BRANCH_ROOTS) {
    for (const field of branch.fields) {
      const entry = project.snapshot.storyBible[field];
      if (!entry?.value?.trim()) continue;
      const accepted = entry.status === 'confirmed';
      if (statusFilter === 'accepted' && !accepted) continue;
      if (statusFilter === 'exploratory' && accepted) continue;
      const label = field
        .replace(/[A-Z]/g, (ch) => ` ${ch}`)
        .replace(/^./, (ch) => ch.toUpperCase());
      if (q && !label.toLowerCase().includes(q) && !entry.value.toLowerCase().includes(q)) {
        continue;
      }
      addChild(branch.id, {
        id: `mm_sb_${field}`,
        label,
        nodeKind: branch.nodeKind,
        parentId: branch.id,
        epistemicStatus: accepted ? 'accepted' : 'exploratory',
        detail: entry.value.trim(),
        linkedStoryField: field,
        collapsed: collapsedSet.has(`mm_sb_${field}`),
        hasCustomRecord: false,
      });
    }
  }

  // Characters & Locations (all matching entities without artificial 80 cap)
  const visibleEntities = project.snapshot.entities.filter((entity: Entity) => {
    if (entity.category === 'scene' || entity.excluded) return false;
    if (options?.allowedEntityIds && entity.id && !options.allowedEntityIds.has(entity.id)) {
      return false;
    }
    const accepted = (entity.status ?? 'confirmed') === 'confirmed';
    if (statusFilter === 'accepted' && !accepted) return false;
    if (statusFilter === 'exploratory' && accepted) return false;
    if (
      q &&
      !entity.name.toLowerCase().includes(q) &&
      !(entity.description ?? '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  for (const entity of visibleEntities) {
    const entId = entity.id ?? entity.name;
    const parentId =
      entity.category === 'location' || entity.category === 'object'
        ? 'mm_branch_world'
        : 'mm_branch_characters';
    addChild(parentId, {
      id: `mm_ent_${entId}`,
      label: entity.name,
      nodeKind: entity.category === 'location' ? 'setting' : 'character',
      parentId,
      epistemicStatus: (entity.status ?? 'confirmed') === 'confirmed' ? 'accepted' : 'exploratory',
      detail: entity.description?.trim() || `${entity.category ?? 'entity'}`,
      linkedEntityId: entId,
      collapsed: collapsedSet.has(`mm_ent_${entId}`),
      hasCustomRecord: false,
    });
  }

  // Authored custom mind map nodes
  for (const custom of state?.customNodes ?? []) {
    if (statusFilter !== 'all' && custom.epistemicStatus !== statusFilter) continue;
    if (q && !custom.label.toLowerCase().includes(q) && !custom.note.toLowerCase().includes(q)) {
      continue;
    }
    const parentId = custom.parentId || 'mm_branch_exploratory';
    addChild(parentId, {
      id: custom.id,
      label: custom.label,
      nodeKind: custom.nodeKind,
      parentId,
      epistemicStatus: custom.epistemicStatus,
      detail: custom.note,
      linkedEntityId: custom.linkedEntityId,
      linkedSectionId: custom.linkedSectionId,
      linkedStoryField: custom.linkedStoryField,
      collapsed: custom.collapsed || collapsedSet.has(custom.id),
      hasCustomRecord: true,
    });
  }

  // Place branches & visible children spatially
  for (const branch of BRANCH_ROOTS) {
    if (focusId && focusId !== branch.id && focusId !== 'mm_root') {
      continue;
    }
    const branchChildren = childrenByParent.get(branch.id) ?? [];
    const isCollapsed = collapsedSet.has(branch.id);
    const rad = (branch.angleDeg * Math.PI) / 180;
    const branchDist = 200;
    const bx = customPositions[branch.id]?.x ?? Math.round(rootPos.x + Math.cos(rad) * branchDist);
    const by = customPositions[branch.id]?.y ?? Math.round(rootPos.y + Math.sin(rad) * branchDist);

    nodes.push({
      id: branch.id,
      label: branch.label,
      nodeKind: branch.nodeKind,
      parentId: 'mm_root',
      epistemicStatus: branch.id === 'mm_branch_exploratory' ? 'exploratory' : 'accepted',
      detail: `${branchChildren.length} linked item(s)`,
      x: bx,
      y: by,
      collapsed: isCollapsed,
      childCount: branchChildren.length,
      hasCustomRecord: false,
    });
    edges.push({
      id: `mme_root_${branch.id}`,
      sourceId: 'mm_root',
      targetId: branch.id,
      label: 'topic branch',
      epistemicStatus: 'accepted',
    });

    if (isCollapsed) continue;

    const spreadSpan = Math.min(Math.PI * 0.72, Math.max(0.45, branchChildren.length * 0.24));
    branchChildren.forEach((child, idx) => {
      const ratio = branchChildren.length === 1 ? 0 : idx / (branchChildren.length - 1) - 0.5;
      const angle = rad + ratio * spreadSpan;
      const ring = 155 + Math.floor(idx / 5) * 95;
      const cx = customPositions[child.id]?.x ?? Math.round(bx + Math.cos(angle) * ring);
      const cy = customPositions[child.id]?.y ?? Math.round(by + Math.sin(angle) * ring);

      nodes.push({
        ...child,
        x: cx,
        y: cy,
        childCount: (childrenByParent.get(child.id) ?? []).length,
      });
      edges.push({
        id: `mme_${branch.id}_${child.id}`,
        sourceId: branch.id,
        targetId: child.id,
        label: child.epistemicStatus === 'exploratory' ? 'association (exploratory)' : 'association',
        epistemicStatus: child.epistemicStatus,
      });

      // Second-level nested custom children
      if (!child.collapsed) {
        const grandChildren = childrenByParent.get(child.id) ?? [];
        grandChildren.forEach((gc, gIdx) => {
          const gx = customPositions[gc.id]?.x ?? cx + 120;
          const gy = customPositions[gc.id]?.y ?? cy + (gIdx - (grandChildren.length - 1) / 2) * 58;
          nodes.push({ ...gc, x: gx, y: gy, childCount: 0 });
          edges.push({
            id: `mme_${child.id}_${gc.id}`,
            sourceId: child.id,
            targetId: gc.id,
            label: 'sub-note',
            epistemicStatus: gc.epistemicStatus,
          });
        });
      }
    });
  }

  const presentIds = new Set(nodes.map((n) => n.id));
  for (const ce of (state?.customEdges ?? []) as MindMapEdgeRecord[]) {
    if (presentIds.has(ce.sourceNodeId) && presentIds.has(ce.targetNodeId)) {
      edges.push({
        id: ce.id,
        sourceId: ce.sourceNodeId,
        targetId: ce.targetNodeId,
        label: ce.label,
        epistemicStatus: ce.epistemicStatus,
      });
    }
  }

  return {
    nodes,
    edges,
    collapsedBranchIds: Array.from(collapsedSet),
    focusedBranchId: focusId,
  };
}
