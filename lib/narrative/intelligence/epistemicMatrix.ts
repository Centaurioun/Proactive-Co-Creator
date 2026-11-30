import type { CreativeProject, Entity } from '../../../shared/types.ts';
import type {
  EpistemicKnowledgeState,
  EpistemicStateAssertion,
  ManuscriptSection,
} from '../../../shared/narrativeTypes.ts';
import { manuscriptSections } from '../manuscriptModel.ts';

/**
 * WP04 C2/C3/C4 (V5) — Character & Reader Epistemic Knowledge & Belief Matrix.
 *
 * Separates world canon from character beliefs/reports/suspicions/explicit ignorance/unrecorded.
 * Keeps a distinct `Reader` row determined strictly by manuscript presentation position.
 * Never leaks post-cutoff claims or labels in Reader Perspective mode.
 */

export interface EpistemicMatrixColumn {
  claimKey: string;
  claimLabel: string;
  claimText: string;
  canonStatus: 'confirmed' | 'hypothesized' | 'belief-only' | 'unrecorded';
  firstRevealedOrder?: number;
}

export interface EpistemicMatrixCell {
  holderId: string; // entityId or 'reader'
  holderName: string;
  claimKey: string;
  state: EpistemicKnowledgeState;
  isFalseBelief: boolean;
  contradictsCanonText?: string;
  evidenceQuote?: string;
  sectionId?: string;
  asOfPresentationOrder?: number;
  asOfWorldTime?: string;
  assertionId?: string;
  confirmedByAuthor: boolean;
}

export interface EpistemicMatrixRow {
  holderId: string;
  holderName: string;
  isReaderRow: boolean;
  cellsByClaimKey: Record<string, EpistemicMatrixCell>;
}

export interface EpistemicMatrixProjection {
  readerRow: EpistemicMatrixRow;
  characterRows: EpistemicMatrixRow[];
  columns: EpistemicMatrixColumn[];
  hiddenAssertionsCount: number;
}

function buildSectionOrderMap(sections: readonly ManuscriptSection[]): Map<string, number> {
  const map = new Map<string, number>();
  sections.forEach((s, idx) => map.set(s.id, idx + 1));
  return map;
}

function assertionAllowedAtReaderBoundary(
  assertion: EpistemicStateAssertion,
  sectionOrderById: ReadonlyMap<string, number>,
  readerCutoffOrder: number | null,
  readerCutoffCharOffset: number | null
): boolean {
  if (readerCutoffOrder === null) return true;
  const order =
    assertion.asOfPresentationOrder ??
    (assertion.asOfSectionId ? sectionOrderById.get(assertion.asOfSectionId) : undefined) ??
    (assertion.sectionId ? sectionOrderById.get(assertion.sectionId) : undefined);
  // Conservative rule: unanchored assertions are hidden in Reader mode to avoid spoiler leaks
  if (order === undefined) return false;
  if (order > readerCutoffOrder) return false;
  if (
    order === readerCutoffOrder &&
    readerCutoffCharOffset !== null &&
    assertion.asOfCharOffset !== undefined &&
    assertion.asOfCharOffset > readerCutoffCharOffset
  ) {
    return false;
  }
  return true;
}

export function buildEpistemicMatrixProjection(
  project: CreativeProject,
  options?: {
    readerCutoffOrder?: number | null;
    readerCutoffCharOffset?: number | null;
    allowedEntityIds?: ReadonlySet<string>;
    stateFilter?: 'all' | EpistemicKnowledgeState | 'false-belief';
  }
): EpistemicMatrixProjection {
  const sections = manuscriptSections(project);
  const sectionOrderById = buildSectionOrderMap(sections);
  const cutoffOrder = options?.readerCutoffOrder ?? null;
  const cutoffChar = options?.readerCutoffCharOffset ?? null;

  const allAssertions = project.narrative?.epistemicAssertions ?? [];
  const permittedAssertions = allAssertions.filter((a) =>
    assertionAllowedAtReaderBoundary(a, sectionOrderById, cutoffOrder, cutoffChar)
  );
  const hiddenAssertionsCount = allAssertions.length - permittedAssertions.length;

  const characters = project.snapshot.entities.filter((entity: Entity) => {
    if (entity.category !== 'character' || entity.excluded) return false;
    if (options?.allowedEntityIds && entity.id && !options.allowedEntityIds.has(entity.id)) {
      return false;
    }
    return true;
  });

  // Collect canonical belief/reported attributes as supplementary epistemic assertions if no explicit override exists
  const derivedAssertions: EpistemicStateAssertion[] = [];
  for (const char of characters) {
    const charId = char.id ?? char.name;
    for (const attr of char.attributes) {
      if (attr.epistemicKind !== 'belief' && attr.epistemicKind !== 'reported') continue;
      // In reader cutoff mode, skip unanchored attributes unless character has an explicit permitted assertion
      if (cutoffOrder !== null) continue;
      const claimKey = `attr_${attr.name.toLowerCase().replace(/\s+/g, '_')}`;
      const val = attr.confirmedValue ?? attr.value[0]?.name ?? '';
      if (!val.trim()) continue;
      derivedAssertions.push({
        id: `ep_attr_${charId}_${attr.name}`,
        holderId: charId,
        holderName: char.name,
        claimKey,
        claimLabel: `${attr.name.replace(/_/g, ' ')}`,
        claimText: `${char.name}: ${val}`,
        state: attr.epistemicKind === 'belief' ? 'believes' : 'reported',
        confirmedByAuthor: attr.status === 'confirmed',
        updatedAt: new Date(attr.updatedAt ?? project.updatedAt).toISOString(),
      });
    }
  }

  const combinedAssertions = [...permittedAssertions, ...derivedAssertions];

  // Index canon claims visible in scope for conservative false-belief corroboration
  const canonClaimsById = new Map<string, string>();
  for (const claim of project.narrative?.claims ?? []) {
    if (claim.approval !== 'confirmed' || claim.epistemicKind === 'belief' || claim.epistemicKind === 'reported') {
      continue;
    }
    if (cutoffOrder !== null) {
      const anchors = claim.anchors ?? [];
      if (anchors.length === 0) continue;
      const allAnchorsWithinCutoff = anchors.every((anchor) => {
        const order = sectionOrderById.get(anchor.sourceId);
        if (order === undefined || order > cutoffOrder) return false;
        if (order === cutoffOrder && cutoffChar !== null) {
          if (anchor.end > cutoffChar) return false;
          if (anchor.start >= cutoffChar) return false;
        }
        return true;
      });
      if (!allAnchorsWithinCutoff) continue;
    }
    canonClaimsById.set(claim.id, claim.authoredText ?? claim.rationale);
  }

  // Build unique columns ordered cleanly by first revealed presentation position
  const columnMap = new Map<string, EpistemicMatrixColumn>();
  for (const a of combinedAssertions) {
    const existing = columnMap.get(a.claimKey);
    const revOrder =
      a.asOfPresentationOrder ??
      (a.sectionId ? sectionOrderById.get(a.sectionId) : undefined);
    const isCanonKnown = a.holderId === 'reader' ? false : a.state === 'knows' && a.confirmedByAuthor;
    if (!existing) {
      columnMap.set(a.claimKey, {
        claimKey: a.claimKey,
        claimLabel: a.claimLabel || a.claimText || a.claimKey,
        claimText: a.claimText || a.claimLabel || a.claimKey,
        canonStatus: isCanonKnown
          ? 'confirmed'
          : a.state === 'believes' || a.state === 'reported'
            ? 'belief-only'
            : 'unrecorded',
        firstRevealedOrder: a.holderId === 'reader' ? revOrder : undefined,
      });
    } else {
      if (a.holderId === 'reader' && revOrder !== undefined) {
        existing.firstRevealedOrder =
          existing.firstRevealedOrder === undefined
            ? revOrder
            : Math.min(existing.firstRevealedOrder, revOrder);
      }
      if (isCanonKnown) existing.canonStatus = 'confirmed';
    }
  }

  let columns = Array.from(columnMap.values()).sort((a, b) => {
    const oa = a.firstRevealedOrder ?? Number.MAX_SAFE_INTEGER;
    const ob = b.firstRevealedOrder ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return (a.claimLabel || a.claimKey).localeCompare(b.claimLabel || b.claimKey);
  });

  const buildRow = (holderId: string, holderName: string, isReaderRow: boolean): EpistemicMatrixRow => {
    const cellsByClaimKey: Record<string, EpistemicMatrixCell> = {};
    for (const col of columns) {
      // Pick the latest permitted assertion for this (holder, claimKey)
      const matching = combinedAssertions.filter(
        (a) => a.holderId === holderId && a.claimKey === col.claimKey
      );
      if (matching.length === 0) {
        cellsByClaimKey[col.claimKey] = {
          holderId,
          holderName,
          claimKey: col.claimKey,
          state: 'unrecorded',
          isFalseBelief: false,
          confirmedByAuthor: false,
        };
        continue;
      }
      const latest = matching[matching.length - 1];
      const contradictedText = latest.contradictsCanonClaimId
        ? canonClaimsById.get(latest.contradictsCanonClaimId)
        : undefined;
      // False belief ONLY when explicitly corroborated by contradicting confirmed canon visible in scope
      const isFalseBelief = Boolean(
        (latest.state === 'believes' || latest.state === 'reported' || latest.state === 'suspects') &&
          contradictedText
      );
      cellsByClaimKey[col.claimKey] = {
        holderId,
        holderName,
        claimKey: col.claimKey,
        state: latest.state,
        isFalseBelief,
        ...(contradictedText ? { contradictsCanonText: contradictedText } : {}),
        evidenceQuote: latest.evidenceQuote,
        sectionId: latest.sectionId ?? latest.asOfSectionId,
        asOfPresentationOrder:
          latest.asOfPresentationOrder ??
          (latest.sectionId ? sectionOrderById.get(latest.sectionId) : undefined),
        asOfWorldTime: latest.asOfWorldTime,
        assertionId: latest.id,
        confirmedByAuthor: latest.confirmedByAuthor,
      };
    }
    return { holderId, holderName, isReaderRow, cellsByClaimKey };
  };

  const readerRow = buildRow('reader', 'Reader (Presentation Knowledge)', true);
  let characterRows = characters.map((char) =>
    buildRow(char.id ?? char.name, char.name, false)
  );

  // Include non-entity holders recorded in assertions (e.g., narrator) cleanly
  const knownCharIds = new Set(characters.map((c) => c.id ?? c.name));
  for (const a of combinedAssertions) {
    if (a.holderId !== 'reader' && !knownCharIds.has(a.holderId)) {
      knownCharIds.add(a.holderId);
      characterRows.push(buildRow(a.holderId, a.holderName, false));
    }
  }

  if (options?.stateFilter && options.stateFilter !== 'all') {
    const targetFilter = options.stateFilter;
    const matchesCell = (cell: EpistemicMatrixCell) =>
      targetFilter === 'false-belief' ? cell.isFalseBelief : cell.state === targetFilter;

    columns = columns.filter(
      (col) =>
        matchesCell(readerRow.cellsByClaimKey[col.claimKey]) ||
        characterRows.some((row) => matchesCell(row.cellsByClaimKey[col.claimKey]))
    );
    characterRows = characterRows.filter((row) =>
      columns.some((col) => matchesCell(row.cellsByClaimKey[col.claimKey]))
    );
  }

  return {
    readerRow,
    characterRows,
    columns,
    hiddenAssertionsCount,
  };
}
