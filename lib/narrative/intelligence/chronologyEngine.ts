import type { CreativeProject } from '../../../shared/types.ts';
import type {
  ManuscriptSection,
  RelativeTemporalEdge,
  SceneChronologyRecord,
} from '../../../shared/narrativeTypes.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { extractTemporalCandidates, parseComparableIsoKey } from './dateHelper.ts';

/**
 * WP04 C2/C3 (V4) — Dual-Track Chronology Engine.
 *
 * Strictly separates Presentation Order (manuscript reading sequence) from Story-World Time.
 * Never sorts chronology notes alphabetically via localeCompare and never invents missing dates.
 * Resolves comparable ISO dates + relative DAG edges with explicit cycle/conflict detection.
 */

export interface ChronologyTimelineNode {
  recordId: string;
  sectionId: string;
  sectionTitle: string;
  sectionKind: 'chapter' | 'scene';
  presentationIndex: number; // 1-based reading position
  eventLabel: string;
  worldTimeKind: SceneChronologyRecord['worldTimeKind'];
  isoStart?: string;
  isoEnd?: string;
  displayLabel: string;
  precision: SceneChronologyRecord['precision'];
  calendar?: string;
  isFlashback: boolean;
  isFlashforward: boolean;
  confirmedByAuthor: boolean;
  provenance: SceneChronologyRecord['provenance'] | 'unrecorded';
  comparableKey: number | null;
  worldOrderRank: number | null; // 1-based rank among ordered world events, null if undated/ambiguous/conflicted
  inConflictCycle: boolean;
  conflictReasons: string[];
}

export interface TemporalConflictItem {
  id: string;
  nodeIds: string[];
  edgeIds: string[];
  kind: 'relative-cycle' | 'date-order-contradiction';
  description: string;
}

export interface NonLinearCrossLink {
  id: string;
  recordId: string;
  sectionId: string;
  presentationIndex: number;
  worldOrderRank: number;
  kind: 'flashback' | 'flashforward' | 'reordered';
  label: string;
}

export interface DualTrackChronologyProjection {
  presentationTrack: ChronologyTimelineNode[];
  chronologicalTrack: ChronologyTimelineNode[];
  undatedOrAmbiguousLane: ChronologyTimelineNode[];
  relativeEdges: RelativeTemporalEdge[];
  nonLinearLinks: NonLinearCrossLink[];
  conflicts: TemporalConflictItem[];
}

const TR_EN_FLASHBACK_CUE_RX =
  /\b(flashback|earlier|prior|years?\s+ago|before|memory|prologue|önce|evvel|geçmişe\s+dönüş|yıllar\s+önce|dün\s+gece)\b/iu;
const TR_EN_FLASHFORWARD_CUE_RX =
  /\b(flashforward|years?\s+later|epilogue|decades?\s+later|yıllar\s+sonra|ileriye\s+dönüş)\b/iu;
const TR_EN_UNCERTAIN_CUE_RX =
  /\b(uncertain|unknown|approx|maybe|tbd|belirsiz|yaklaşık|tahminen|bilinmiyor)\b|\?/iu;

export function buildDualTrackChronology(
  project: CreativeProject,
  options?: {
    allowedSectionIds?: ReadonlySet<string>;
  }
): DualTrackChronologyProjection {
  const allSections = manuscriptSections(project);
  const filteredSections = options?.allowedSectionIds
    ? allSections.filter((s) => options.allowedSectionIds!.has(s.id))
    : allSections;

  const authoredRecords = project.narrative?.chronologyRecords ?? [];
  const relativeEdges = (project.narrative?.relativeTemporalEdges ?? []).filter((edge) => {
    if (!options?.allowedSectionIds) return true;
    const srcSec = resolveSectionIdForRecord(edge.sourceRecordId, authoredRecords, allSections);
    const tgtSec = resolveSectionIdForRecord(edge.targetRecordId, authoredRecords, allSections);
    return (
      (!srcSec || options.allowedSectionIds.has(srcSec)) &&
      (!tgtSec || options.allowedSectionIds.has(tgtSec))
    );
  });

  const nodes: ChronologyTimelineNode[] = [];

  filteredSections.forEach((section, idx) => {
    const presentationIndex = idx + 1;
    const sectionRecords = authoredRecords.filter((rec) => rec.sectionId === section.id);

    if (sectionRecords.length > 0) {
      for (const rec of sectionRecords) {
        const comparableKey =
          rec.worldTimeKind === 'absolute' || rec.worldTimeKind === 'interval'
            ? parseComparableIsoKey(rec.isoStart)
            : null;
        nodes.push({
          recordId: rec.id,
          sectionId: section.id,
          sectionTitle: section.title || `Untitled ${section.kind}`,
          sectionKind: section.kind,
          presentationIndex,
          eventLabel: rec.eventLabel?.trim() || section.title || `Untitled ${section.kind}`,
          worldTimeKind: rec.worldTimeKind,
          isoStart: rec.isoStart,
          isoEnd: rec.isoEnd,
          displayLabel: rec.displayLabel.trim() || rec.isoStart || section.chronology?.trim() || '',
          precision: rec.precision,
          calendar: rec.calendar,
          isFlashback: rec.isFlashback,
          isFlashforward: rec.isFlashforward,
          confirmedByAuthor: rec.confirmedByAuthor,
          provenance: rec.provenance,
          comparableKey,
          worldOrderRank: null,
          inConflictCycle: false,
          conflictReasons: [],
        });
      }
      return;
    }

    // Derive conservative unconfirmed view from section.chronology if present (never invent ISO dates on its own unless valid exact ISO string)
    const rawNote = section.chronology?.trim() ?? '';
    let derivedKind: SceneChronologyRecord['worldTimeKind'] = 'unknown';
    let derivedPrecision: SceneChronologyRecord['precision'] = 'unknown';
    let derivedIsoStart: string | undefined;
    let derivedIsoEnd: string | undefined;

    if (rawNote) {
      const exactKey = parseComparableIsoKey(rawNote);
      if (exactKey !== null) {
        derivedKind = 'absolute';
        derivedIsoStart = rawNote;
        derivedPrecision = rawNote.length >= 10 ? 'day' : rawNote.length >= 7 ? 'month' : 'year';
      } else {
        const candidates = extractTemporalCandidates(rawNote, section.id, 3);
        const primary = candidates[0];
        if (primary) {
          derivedKind = primary.suggestedKind;
          derivedPrecision = primary.suggestedPrecision;
          derivedIsoStart = primary.suggestedIsoStart;
          derivedIsoEnd = primary.suggestedIsoEnd;
        } else {
          derivedKind = TR_EN_UNCERTAIN_CUE_RX.test(rawNote) ? 'uncertain' : 'relative';
          derivedPrecision = derivedKind === 'uncertain' ? 'unknown' : 'relative';
        }
      }
    }

    const comparableKey =
      derivedKind === 'absolute' || derivedKind === 'interval'
        ? parseComparableIsoKey(derivedIsoStart)
        : null;

    nodes.push({
      recordId: `sec_${section.id}`,
      sectionId: section.id,
      sectionTitle: section.title || `Untitled ${section.kind}`,
      sectionKind: section.kind,
      presentationIndex,
      eventLabel: section.title || `Untitled ${section.kind}`,
      worldTimeKind: derivedKind,
      isoStart: derivedIsoStart,
      isoEnd: derivedIsoEnd,
      displayLabel: rawNote,
      precision: derivedPrecision,
      isFlashback: TR_EN_FLASHBACK_CUE_RX.test(rawNote),
      isFlashforward: TR_EN_FLASHFORWARD_CUE_RX.test(rawNote),
      confirmedByAuthor: false,
      provenance: rawNote ? 'derived' : 'unrecorded',
      comparableKey,
      worldOrderRank: null,
      inConflictCycle: false,
      conflictReasons: [],
    });
  });

  // Presentation Track strictly preserves reading order
  const presentationTrack = [...nodes].sort((a, b) => a.presentationIndex - b.presentationIndex);

  // Build DAG adjacency for relative + comparable temporal ordering
  const nodeById = new Map(nodes.map((n) => [n.recordId, n]));
  const conflicts: TemporalConflictItem[] = [];

  // Identify nodes participating in topological ordering: any node with comparableKey OR involved in a relativeTemporalEdge
  const nodesInEdges = new Set<string>();
  for (const edge of relativeEdges) {
    if (nodeById.has(edge.sourceRecordId) && nodeById.has(edge.targetRecordId)) {
      nodesInEdges.add(edge.sourceRecordId);
      nodesInEdges.add(edge.targetRecordId);
    }
  }

  const orderedPool = nodes.filter(
    (n) => n.comparableKey !== null || nodesInEdges.has(n.recordId)
  );
  const undatedOrAmbiguousLane = nodes.filter(
    (n) => n.comparableKey === null && !nodesInEdges.has(n.recordId)
  );

  // Directed edges: source -> target means source precedes target
  const adj = new Map<string, Set<string>>();
  const inDegree = new Map<string, number>();
  for (const n of orderedPool) {
    adj.set(n.recordId, new Set());
    inDegree.set(n.recordId, 0);
  }

  const addDirectedEdge = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const neighbors = adj.get(fromId);
    if (!neighbors || neighbors.has(toId)) return;
    neighbors.add(toId);
    inDegree.set(toId, (inDegree.get(toId) ?? 0) + 1);
  };

  for (const edge of relativeEdges) {
    const src = nodeById.get(edge.sourceRecordId);
    const tgt = nodeById.get(edge.targetRecordId);
    if (!src || !tgt) continue;
    if (edge.relation === 'before') {
      // Check against explicit ISO dates for immediate contradiction
      if (src.comparableKey !== null && tgt.comparableKey !== null && src.comparableKey > tgt.comparableKey) {
        const msg = `Contradiction: "${src.eventLabel}" (${src.displayLabel}) is marked BEFORE "${tgt.eventLabel}" (${tgt.displayLabel}) despite later date.`;
        src.inConflictCycle = true;
        tgt.inConflictCycle = true;
        src.conflictReasons.push(msg);
        tgt.conflictReasons.push(msg);
        conflicts.push({
          id: `tconf_${edge.id}`,
          nodeIds: [src.recordId, tgt.recordId],
          edgeIds: [edge.id],
          kind: 'date-order-contradiction',
          description: msg,
        });
      }
      addDirectedEdge(src.recordId, tgt.recordId);
    } else if (edge.relation === 'after') {
      if (src.comparableKey !== null && tgt.comparableKey !== null && src.comparableKey < tgt.comparableKey) {
        const msg = `Contradiction: "${src.eventLabel}" (${src.displayLabel}) is marked AFTER "${tgt.eventLabel}" (${tgt.displayLabel}) despite earlier date.`;
        src.inConflictCycle = true;
        tgt.inConflictCycle = true;
        src.conflictReasons.push(msg);
        tgt.conflictReasons.push(msg);
        conflicts.push({
          id: `tconf_${edge.id}`,
          nodeIds: [src.recordId, tgt.recordId],
          edgeIds: [edge.id],
          kind: 'date-order-contradiction',
          description: msg,
        });
      }
      addDirectedEdge(tgt.recordId, src.recordId);
    }
  }

  // Add implicit strict ordering edges only between nodes that BOTH have strictly ordered comparable ISO keys
  const datedNodes = orderedPool
    .filter((n) => n.comparableKey !== null)
    .sort((a, b) => (a.comparableKey as number) - (b.comparableKey as number));
  for (let i = 0; i < datedNodes.length; i += 1) {
    for (let j = i + 1; j < datedNodes.length; j += 1) {
      if ((datedNodes[i].comparableKey as number) < (datedNodes[j].comparableKey as number)) {
        addDirectedEdge(datedNodes[i].recordId, datedNodes[j].recordId);
      }
    }
  }

  // Kahn's topological sort breaking ties by comparableKey then presentationIndex
  const ready: ChronologyTimelineNode[] = orderedPool.filter(
    (n) => (inDegree.get(n.recordId) ?? 0) === 0
  );
  const sortReady = () => {
    ready.sort((a, b) => {
      if (a.comparableKey !== null && b.comparableKey !== null && a.comparableKey !== b.comparableKey) {
        return a.comparableKey - b.comparableKey;
      }
      if (a.comparableKey !== null && b.comparableKey === null) return -1;
      if (a.comparableKey === null && b.comparableKey !== null) return 1;
      return a.presentationIndex - b.presentationIndex;
    });
  };
  sortReady();

  const sortedChronology: ChronologyTimelineNode[] = [];
  const visitedIds = new Set<string>();

  while (ready.length > 0) {
    const current = ready.shift()!;
    visitedIds.add(current.recordId);
    sortedChronology.push(current);
    for (const nextId of adj.get(current.recordId) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        const nextNode = nodeById.get(nextId);
        if (nextNode) ready.push(nextNode);
      }
    }
    sortReady();
  }

  // Detect unresolved cycle nodes cleanly instead of silently dropping them
  const remainingCycleNodes = orderedPool.filter((n) => !visitedIds.has(n.recordId));
  if (remainingCycleNodes.length > 0) {
    const cycleLabels = remainingCycleNodes.map((n) => `"${n.eventLabel}"`).join(', ');
    const cycleMsg = `Temporal ordering cycle or contradictory constraints involving: ${cycleLabels}. Resolution requires author review.`;
    conflicts.push({
      id: `tconf_cycle_${remainingCycleNodes.map((n) => n.recordId).join('_').slice(0, 48)}`,
      nodeIds: remainingCycleNodes.map((n) => n.recordId),
      edgeIds: relativeEdges
        .filter((e) => remainingCycleNodes.some((n) => n.recordId === e.sourceRecordId || n.recordId === e.targetRecordId))
        .map((e) => e.id),
      kind: 'relative-cycle',
      description: cycleMsg,
    });
    for (const cycleNode of remainingCycleNodes) {
      cycleNode.inConflictCycle = true;
      cycleNode.conflictReasons.push(cycleMsg);
    }
  }

  // Assign deterministic 1-based worldOrderRank for acyclic ordered items
  sortedChronology.forEach((node, index) => {
    node.worldOrderRank = index + 1;
  });

  // Compute non-linear flashback / flashforward cross-links
  const nonLinearLinks: NonLinearCrossLink[] = [];
  for (let i = 0; i < sortedChronology.length; i += 1) {
    const curr = sortedChronology[i];
    const earlierInPresentationLaterInWorld = sortedChronology.some(
      (other) => other.presentationIndex < curr.presentationIndex && (other.worldOrderRank ?? 0) > (curr.worldOrderRank ?? 0)
    );
    const laterInPresentationEarlierInWorld = sortedChronology.some(
      (other) => other.presentationIndex > curr.presentationIndex && (other.worldOrderRank ?? 0) < (curr.worldOrderRank ?? 0)
    );
    if (curr.isFlashback || earlierInPresentationLaterInWorld) {
      nonLinearLinks.push({
        id: `nll_${curr.recordId}`,
        recordId: curr.recordId,
        sectionId: curr.sectionId,
        presentationIndex: curr.presentationIndex,
        worldOrderRank: curr.worldOrderRank ?? i + 1,
        kind: 'flashback',
        label: `Narrative #${curr.presentationIndex} → World #${curr.worldOrderRank ?? i + 1}`,
      });
    } else if (curr.isFlashforward || laterInPresentationEarlierInWorld) {
      nonLinearLinks.push({
        id: `nll_${curr.recordId}`,
        recordId: curr.recordId,
        sectionId: curr.sectionId,
        presentationIndex: curr.presentationIndex,
        worldOrderRank: curr.worldOrderRank ?? i + 1,
        kind: 'flashforward',
        label: `Narrative #${curr.presentationIndex} → World #${curr.worldOrderRank ?? i + 1}`,
      });
    }
  }

  return {
    presentationTrack,
    chronologicalTrack: sortedChronology,
    undatedOrAmbiguousLane: [
      ...remainingCycleNodes,
      ...undatedOrAmbiguousLane,
    ],
    relativeEdges,
    nonLinearLinks,
    conflicts,
  };
}

function resolveSectionIdForRecord(
  recordId: string,
  records: readonly SceneChronologyRecord[],
  sections: readonly ManuscriptSection[]
): string | null {
  const rec = records.find((r) => r.id === recordId);
  if (rec) return rec.sectionId;
  if (recordId.startsWith('sec_')) {
    const stripped = recordId.slice(4);
    if (sections.some((s) => s.id === stripped)) return stripped;
  }
  if (sections.some((s) => s.id === recordId)) return recordId;
  return null;
}
