import { buildEntityMentionRegex } from '../consistencyChecker.ts';
import type { CreativeProject, Entity, Relationship, StoryBible } from '../../shared/types.ts';
import type { ManuscriptSection, QaHistoryEntry } from '../../shared/narrativeTypes.ts';
import type { CreativeSession } from '../../shared/creativeSessionTypes.ts';
import type { PinnedStoryElement } from '../../shared/storyLabTypes.ts';
import { isTextBoundary } from './evidenceRegistry.ts';
import { manuscriptSections } from './manuscriptModel.ts';
import { buildDualTrackChronology } from './intelligence/chronologyEngine.ts';

/**
 * WP04 C4 — Reader Perspective & Dual-Axis As-Of Engine.
 *
 * Separates:
 * 1) Reader Position Axis (manuscript presentation position: chapter/scene + UTF-16 char cutoff)
 * 2) Story-World-Time Axis (optional independent filter over story-world chronology)
 *
 * Conservative pre-retrieval & UI gating: filters sections, claims, attributes,
 * entities, relationships, Story Bible summaries, prior Q&A/Studio history, and search candidates
 * BEFORE retrieval, ranking, prompt construction, or rendering.
 */

export interface ReaderPerspectiveState {
  mode: 'author' | 'reader';
  readerCutoffSectionId: string | null;
  readerCutoffOrder: number | null; // 1-based presentation order
  readerCutoffCharOffset: number | null; // UTF-16 offset inside cutoff section
  worldTimeFilter: 'all' | 'sync-to-reader' | string;
}

export function filterPinnedStoryElementsForReaderScope(
  pins: readonly PinnedStoryElement[],
  permittedSectionIds: ReadonlySet<string>,
  permittedEntityIds: ReadonlySet<string>
): PinnedStoryElement[] {
  return pins.filter((pin) => {
    if (pin.kind === 'section') return permittedSectionIds.has(pin.targetId);
    if (pin.kind === 'entity') return permittedEntityIds.has(pin.targetId);
    return false;
  });
}

export function getPinnedStoryElementDisplayLabel(
  pin: PinnedStoryElement,
  readerScoped: boolean
): string {
  if (!readerScoped) return pin.label;
  if (pin.kind === 'section') return 'Pinned section';
  if (pin.kind === 'entity') return 'Pinned entity';
  return 'Pinned item';
}

export const DEFAULT_READER_PERSPECTIVE_STATE: ReaderPerspectiveState = {
  mode: 'author',
  readerCutoffSectionId: null,
  readerCutoffOrder: null,
  readerCutoffCharOffset: null,
  worldTimeFilter: 'all',
};

/** Start a switched project at its first passage; never reuse another project's offsets. */
export function resetReaderBoundaryForProject(
  project: CreativeProject,
  current: ReaderPerspectiveState
): ReaderPerspectiveState {
  if (current.mode !== 'reader') return DEFAULT_READER_PERSPECTIVE_STATE;
  const firstSection = manuscriptSections(project)[0];
  return {
    mode: 'reader',
    readerCutoffSectionId: firstSection?.id ?? null,
    readerCutoffOrder: 1,
    readerCutoffCharOffset: 0,
    worldTimeFilter: 'all',
  };
}

export interface ReaderScopedProjection {
  state: ReaderPerspectiveState;
  scopedDigestKey: string;
  isReaderScoped: boolean;
  isWorldTimeFiltered: boolean;
  cutoffSectionTitle: string | null;
  permittedSections: ManuscriptSection[];
  permittedSectionIds: Set<string>;
  hiddenSectionCount: number;
  permittedEntities: Entity[];
  permittedEntityIds: Set<string>;
  hiddenEntityCount: number;
  hiddenAttributeCount: number;
  permittedRelationships: Relationship[];
  hiddenRelationshipCount: number;
  permittedStoryBible: Record<string, string>;
  withheldStoryBibleNotice: string | null;
  activeWorldTimeMatchesCount: number;
  unsupportedPathNotice: string | null;
}

function clampToBoundary(text: string, offset: number): string {
  let end = Math.max(0, Math.min(text.length, offset));
  while (end > 0 && !isTextBoundary(text, end)) end -= 1;
  return text.slice(0, end);
}

export function buildScopedDigestKey(
  project: Pick<CreativeProject, 'id' | 'revision'>,
  state: ReaderPerspectiveState
): string {
  return `${project.id}:r${project.revision}:${state.mode}:${state.readerCutoffOrder ?? 'full'}:${state.readerCutoffCharOffset ?? 'end'}:${state.worldTimeFilter}`;
}

function entityMentionedInText(entity: Entity, text: string): boolean {
  if (!text.trim()) return false;
  const names = [entity.name, ...(entity.aliases ?? [])].filter((n) => n.trim().length > 0);
  return names.some((name) => buildEntityMentionRegex(name).test(text));
}

function textAppearsIn(value: string, haystack: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length < 3) return false;
  return haystack.toLowerCase().includes(trimmed.toLowerCase());
}

export function buildReaderScopedProjection(
  project: CreativeProject,
  state: ReaderPerspectiveState
): ReaderScopedProjection {
  const allSections = manuscriptSections(project);
  const allNonSceneEntities = project.snapshot.entities.filter((e) => e.category !== 'scene');

  const isReaderScoped = state.mode === 'reader' && state.readerCutoffOrder !== null;
  const cutoffOrder = isReaderScoped
    ? Math.max(1, Math.min(allSections.length || 1, state.readerCutoffOrder!))
    : allSections.length;

  // 1. Reader-position section & UTF-16 passage boundary filtering
  const readerPermittedSections: ManuscriptSection[] = [];
  let cutoffSectionTitle: string | null = null;

  allSections.forEach((section, idx) => {
    const order = idx + 1;
    if (isReaderScoped && order > cutoffOrder) return;

    if (isReaderScoped && order === cutoffOrder) {
      cutoffSectionTitle = section.title || `Untitled ${section.kind}`;
      if (
        state.readerCutoffCharOffset !== null &&
        state.readerCutoffCharOffset >= 0 &&
        state.readerCutoffCharOffset < section.text.length
      ) {
        // Strict UTF-16 slice + withhold ending-bearing section synopsis/notes on partial cutoff
        readerPermittedSections.push({
          ...section,
          text: clampToBoundary(section.text, state.readerCutoffCharOffset),
          synopsis: undefined,
          purpose: undefined,
        });
        return;
      }
    }
    readerPermittedSections.push(section);
  });

  // 2. Optional independent Story-World-Time axis filter
  let finalPermittedSections = readerPermittedSections;
  const partialReaderCutoff =
    isReaderScoped && state.readerCutoffCharOffset !== null;
  const isWorldTimeFiltered =
    state.worldTimeFilter !== 'all' &&
    state.worldTimeFilter !== '' &&
    !(state.worldTimeFilter === 'sync-to-reader' && (!isReaderScoped || partialReaderCutoff));

  if (isWorldTimeFiltered) {
    const chrono = buildDualTrackChronology(project, {
      allowedSectionIds: new Set(readerPermittedSections.map((s) => s.id)),
    });
    if (state.worldTimeFilter === 'sync-to-reader' && isReaderScoped) {
      const cutoffNode = chrono.presentationTrack.find((n) => n.sectionId === readerPermittedSections[readerPermittedSections.length - 1]?.id);
      if (cutoffNode?.comparableKey !== null && cutoffNode?.comparableKey !== undefined) {
        const limitKey = cutoffNode.comparableKey;
        const matchingIds = new Set(
          chrono.chronologicalTrack
            .filter((n) => n.comparableKey !== null && n.comparableKey <= limitKey)
            .map((n) => n.sectionId)
        );
        finalPermittedSections = readerPermittedSections.filter((s) => matchingIds.has(s.id));
      }
    } else {
      const query = state.worldTimeFilter.toLowerCase();
      const matchingIds = new Set(
        [...chrono.chronologicalTrack, ...chrono.undatedOrAmbiguousLane]
          .filter(
            (n) =>
              (n.displayLabel && n.displayLabel.toLowerCase().includes(query)) ||
              (n.isoStart && n.isoStart.toLowerCase().includes(query))
          )
          .map((n) => n.sectionId)
      );
      finalPermittedSections = readerPermittedSections.filter((s) => matchingIds.has(s.id));
    }
  }

  const permittedSectionIds = new Set(finalPermittedSections.map((s) => s.id));
  const hiddenSectionCount = Math.max(0, allSections.length - finalPermittedSections.length);

  // Full permitted prose text across permitted sections BEFORE any post-cutoff reveal
  const permittedProse = finalPermittedSections.map((s) => `${s.title}\n${s.text}`).join('\n\n');
  const fullProse = allSections.map((s) => `${s.title}\n${s.text}`).join('\n\n');
  const laterOnlyProse = isReaderScoped
    ? allSections
        .slice(cutoffOrder)
        .map((s) => `${s.title}\n${s.text}`)
        .join('\n\n')
    : '';

  if (!isReaderScoped && !isWorldTimeFiltered) {
    const fullStoryBible: Record<string, string> = {};
    for (const [k, v] of Object.entries(project.snapshot.storyBible as StoryBible)) {
      if (v?.value?.trim()) fullStoryBible[k] = v.value.trim();
    }
    return {
      state,
      scopedDigestKey: buildScopedDigestKey(project, state),
      isReaderScoped: false,
      isWorldTimeFiltered: false,
      cutoffSectionTitle: null,
      permittedSections: finalPermittedSections,
      permittedSectionIds,
      hiddenSectionCount: 0,
      permittedEntities: allNonSceneEntities,
      permittedEntityIds: new Set(allNonSceneEntities.map((e) => e.id ?? e.name)),
      hiddenEntityCount: 0,
      hiddenAttributeCount: 0,
      permittedRelationships: project.snapshot.relationships,
      hiddenRelationshipCount: 0,
      permittedStoryBible: fullStoryBible,
      withheldStoryBibleNotice: null,
      activeWorldTimeMatchesCount: finalPermittedSections.length,
      unsupportedPathNotice: null,
    };
  }

  // 3. Conservative Entity & Attribute Filtering
  const permittedEntities: Entity[] = [];
  let hiddenEntityCount = 0;
  let hiddenAttributeCount = 0;

  // Map claims anchored to imported sources; if source text segment maps after cutoff, exclude
  const laterEntityHints = new Set<string>();
  const allEpistemic = project.narrative?.epistemicAssertions ?? [];

  for (const entity of allNonSceneEntities) {
    if (entity.excluded) {
      hiddenEntityCount += 1;
      continue;
    }
    const eid = entity.id ?? entity.name;
    const mentionedBeforeCutoff = entityMentionedInText(entity, permittedProse);
    const hasEarlyAssertion = allEpistemic.some(
      (a) =>
        a.holderId === eid &&
        (a.asOfPresentationOrder ?? (a.sectionId ? allSections.findIndex((s) => s.id === a.sectionId) + 1 : Number.MAX_SAFE_INTEGER)) <= cutoffOrder
    );

    // Conservative gate: unanchored entities (neither mentioned before cutoff nor asserted before cutoff) are hidden in Reader mode!
    if (isReaderScoped && !mentionedBeforeCutoff && !hasEarlyAssertion) {
      hiddenEntityCount += 1;
      laterEntityHints.add(eid);
      continue;
    }
    if (isWorldTimeFiltered && !mentionedBeforeCutoff && !hasEarlyAssertion) {
      hiddenEntityCount += 1;
      continue;
    }

    // Filter attributes conservatively: strip later-learned attributes whose values only appear in post-cutoff prose
    const filteredAttributes = entity.attributes.filter((attr) => {
      const val = (attr.confirmedValue ?? attr.value[0]?.name ?? '').trim();
      if (!val) return true;
      if (!isReaderScoped) return true;
      const inPermitted = textAppearsIn(val, permittedProse);
      const inLaterOnly = !inPermitted && textAppearsIn(val, laterOnlyProse);
      const isGlobalExtractedSecret =
        !inPermitted &&
        (attr.provenance === 'imported' || attr.sourceBacked === true) &&
        fullProse.length > permittedProse.length;

      if (inLaterOnly || isGlobalExtractedSecret) {
        hiddenAttributeCount += 1;
        return false;
      }
      return true;
    });

    // Guard entity.description if it directly cites text from after cutoff not present before cutoff
    let safeDescription = entity.description ?? '';
    if (isReaderScoped && safeDescription.trim() && fullProse.length > permittedProse.length) {
      const tokens = safeDescription.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 16);
      const hasLaterLeak = tokens.some(
        (sentence) =>
          !textAppearsIn(sentence.slice(0, 24), permittedProse) &&
          textAppearsIn(sentence.slice(0, 24), laterOnlyProse)
      );
      if (hasLaterLeak) {
        safeDescription = '[Detailed summary withheld under Reader Boundary to prevent later reveal leaks]';
      }
    }

    permittedEntities.push({
      ...entity,
      description: safeDescription,
      attributes: filteredAttributes,
    });
  }

  const permittedEntityIds = new Set(permittedEntities.map((e) => e.id ?? e.name));
  const permittedNamesLower = new Set(permittedEntities.map((e) => e.name.toLowerCase()));

  // 4. Filter Relationships (both endpoints must be permitted, and relationship evidence cannot solely exist after cutoff)
  const permittedRelationships: Relationship[] = [];
  let hiddenRelationshipCount = 0;
  for (const rel of project.snapshot.relationships) {
    const srcOk =
      (rel.sourceId ? permittedEntityIds.has(rel.sourceId) : false) ||
      permittedNamesLower.has(rel.source.toLowerCase());
    const tgtOk =
      (rel.targetId ? permittedEntityIds.has(rel.targetId) : false) ||
      permittedNamesLower.has(rel.target.toLowerCase());
    if (!srcOk || !tgtOk) {
      hiddenRelationshipCount += 1;
      continue;
    }
    if (
      isReaderScoped &&
      rel.evidenceExcerpt &&
      !textAppearsIn(rel.evidenceExcerpt.slice(0, 32), permittedProse) &&
      textAppearsIn(rel.evidenceExcerpt.slice(0, 32), laterOnlyProse)
    ) {
      hiddenRelationshipCount += 1;
      continue;
    }
    permittedRelationships.push(rel);
  }

  // 5. Filter Story Bible strictly in Reader mode so global plot/ending/twist fields don't leak spoilers
  const SAFE_STYLE_ONLY_FIELDS = new Set(['genre', 'tone', 'narrativePerspective', 'intendedAudience', 'visualStyle']);
  const permittedStoryBible: Record<string, string> = {};
  let withheldCount = 0;
  for (const [key, field] of Object.entries(project.snapshot.storyBible)) {
    const val = field?.value?.trim();
    if (!val) continue;
    if (!isReaderScoped || SAFE_STYLE_ONLY_FIELDS.has(key)) {
      permittedStoryBible[key] = val;
    } else {
      withheldCount += 1;
    }
  }

  return {
    state,
    scopedDigestKey: buildScopedDigestKey(project, state),
    isReaderScoped,
    isWorldTimeFiltered,
    cutoffSectionTitle,
    permittedSections: finalPermittedSections,
    permittedSectionIds,
    hiddenSectionCount,
    permittedEntities,
    permittedEntityIds,
    hiddenEntityCount,
    hiddenAttributeCount,
    permittedRelationships,
    hiddenRelationshipCount,
    permittedStoryBible,
    withheldStoryBibleNotice:
      withheldCount > 0
        ? 'Author-only Story Bible details are hidden in Reader Perspective.'
        : null,
    activeWorldTimeMatchesCount: finalPermittedSections.length,
    unsupportedPathNotice: isReaderScoped
      ? 'Reader mode enforces conservative pre-retrieval scoping. Generative AI answers cannot be mathematically guaranteed spoiler-free if your question itself mentions future plot points.'
      : null,
  };
}

/**
 * Filters persisted Q&A history entries so wider/author-level Q&A answers
 * are hidden when Reader Boundary is narrower than the recorded Q&A scope.
 */
export function filterQaHistoryForReaderScope(
  history: readonly QaHistoryEntry[],
  state: ReaderPerspectiveState,
  currentRevision: number
): QaHistoryEntry[] {
  if (state.mode === 'author' || state.readerCutoffOrder === null) {
    return [...history];
  }
  const activeCutoff = state.readerCutoffOrder;
  const activeChar = state.readerCutoffCharOffset;
  return history.filter((entry) => {
    if (entry.readerCutoffOrder === null) return false; // Hide full Author-mode answers completely in Reader mode
    if (entry.readerCutoffOrder > activeCutoff) return false;
    if (
      entry.readerCutoffOrder === activeCutoff &&
      activeChar !== null &&
      (entry.readerCutoffCharOffset === null || entry.readerCutoffCharOffset > activeChar)
    ) {
      return false;
    }
    return entry.baseRevision <= currentRevision;
  });
}

/**
 * Filters Studio sessions in Reader mode so sessions anchored strictly beyond cutoff are hidden.
 */
export function filterCreativeSessionsForReaderScope(
  sessions: readonly CreativeSession[],
  projection: ReaderScopedProjection
): CreativeSession[] {
  if (!projection.isReaderScoped) return [...sessions];
  const cutoffChar = projection.state.readerCutoffCharOffset;
  const cutoffSectionId =
    projection.permittedSections[projection.permittedSections.length - 1]?.id ?? null;

  return sessions.filter((session) => {
    if (session.scope.passage?.sectionId) {
      if (!projection.permittedSectionIds.has(session.scope.passage.sectionId)) {
        return false;
      }
      if (
        cutoffChar !== null &&
        cutoffSectionId &&
        session.scope.passage.sectionId === cutoffSectionId &&
        session.scope.passage.endOffset > cutoffChar
      ) {
        return false;
      }
      return true;
    }
    if (session.scope.sectionIds.length > 0) {
      return session.scope.sectionIds.every((id) => projection.permittedSectionIds.has(id));
    }
    if (session.scope.entityIds.length > 0) {
      return session.scope.entityIds.every((id) => projection.permittedEntityIds.has(id));
    }
    // Whole-project author sessions are conservatively hidden in Reader mode
    return false;
  });
}

/**
 * Guards operations/paths that cannot safely enforce Reader-only isolation (fail-closed + explicit exit).
 * Covers WP04 full-manuscript actions and WP05 author-only operations (`D-18`).
 */
export function guardActionUnderReaderScope(
  actionKind:
    | 'author-workspace-write'
    | 'full-story-develop'
    | 'full-project-diagnostics'
    | 'project-export'
    | 'scoped-qa'
    | 'scene-edit'
    | 'story-lab'
    | 'alternative-project'
    | 'alternative-compare'
    | 'selective-transfer'
    | 'advanced-creative-toolbelt'
    | 'project-overview'
    | 'recovery-assistant',
  state: ReaderPerspectiveState
): { allowed: boolean; reason?: string } {
  if (state.mode !== 'reader') return { allowed: true };
  if (actionKind === 'author-workspace-write') {
    return {
      allowed: false,
      reason: 'Switch to Author Perspective before saving author workspace changes.',
    };
  }
  if (actionKind === 'full-story-develop') {
    return {
      allowed: false,
      reason: 'Whole-story expansion requires full manuscript scope. Switch Reader Scrubber back to Author (Full Manuscript) first.',
    };
  }
  if (actionKind === 'full-project-diagnostics') {
    return {
      allowed: false,
      reason: 'Full-manuscript diagnostics and canon sync require Author Mode to compare all scenes accurately.',
    };
  }
  if (actionKind === 'story-lab') {
    return {
      allowed: false,
      reason: 'Story Lab simulations inspect the full story canon and causal graph. Exit Reader Mode to Author (Full Manuscript) before running or applying Story Lab scenarios.',
    };
  }
  if (actionKind === 'alternative-project') {
    return {
      allowed: false,
      reason: 'Creating an independent Alternative Project clones the complete manuscript and canon. Exit Reader Mode to Author (Full Manuscript) first.',
    };
  }
  if (actionKind === 'alternative-compare' || actionKind === 'selective-transfer') {
    return {
      allowed: false,
      reason: 'Comparing alternative projects or selectively transferring elements requires full Author Mode access across both projects.',
    };
  }
  if (actionKind === 'advanced-creative-toolbelt') {
    return {
      allowed: false,
      reason: 'Cross-manuscript Connection Discovery, Story Seeds, Foreshadowing, and Mystery tools inspect full canon. Exit Reader Mode to Author Mode to avoid spoiler-boundary mismatch.',
    };
  }
  if (actionKind === 'project-overview') {
    return {
      allowed: false,
      reason: 'Full Project Overview summarizes all chapters, locks, threads, and alternatives across the entire manuscript. Exit Reader Mode to Author Mode to inspect full project metrics.',
    };
  }
  if (actionKind === 'project-export') {
    return {
      allowed: false,
      reason: 'Project exports include material outside the current Reader boundary. Switch to Author Perspective before exporting.',
    };
  }
  if (actionKind === 'recovery-assistant') {
    return {
      allowed: false,
      reason: 'Recovery Assistant and full-project encrypted backups inspect and package complete manuscript revisions. Exit Reader Mode to Author Mode first.',
    };
  }
  return { allowed: true };
}

/**
 * Builds an allowlisted Reader-scoped CreativeProject view (`D-18`).
 * Never leaves unscoped `narrative` arrays, raw imported sources, revision history,
 * or spoiler `storyBible` fields exposed when Reader Mode or Story-World-Time filtering is active.
 */
export function buildReaderScopedProjectView(
  project: CreativeProject,
  projection: ReaderScopedProjection
): CreativeProject {
  if (!projection.isReaderScoped && !projection.isWorldTimeFiltered) {
    return project;
  }

  const permittedSectionIds = projection.permittedSectionIds;
  const permittedEntityIds = projection.permittedEntityIds;
  const cutoffOrder = projection.state.readerCutoffOrder ?? projection.permittedSections.length;
  const cutoffChar = projection.state.readerCutoffCharOffset;
  const cutoffSection =
    projection.permittedSections[projection.permittedSections.length - 1] ?? null;
  const cutoffSectionId = cutoffSection?.id ?? null;

  const isAnchorWithinReaderCutoff = (
    sectionId: string | undefined,
    endOffset?: number,
    startOffset?: number,
    quote?: string
  ): boolean => {
    if (!sectionId || !permittedSectionIds.has(sectionId)) {
      return false;
    }
    if (
      projection.isReaderScoped &&
      cutoffChar !== null &&
      cutoffSectionId &&
      sectionId === cutoffSectionId
    ) {
      if (endOffset !== undefined && endOffset > cutoffChar) {
        return false;
      }
      if (startOffset !== undefined && startOffset >= cutoffChar) {
        return false;
      }
      if (startOffset === undefined || endOffset === undefined) {
        const excerpt = quote?.trim();
        if (!excerpt || excerpt.length < 3 || !cutoffSection) return false;
        const excerptStart = cutoffSection.text.indexOf(excerpt);
        if (
          excerptStart < 0 ||
          excerptStart + excerpt.length > cutoffChar ||
          cutoffSection.text.indexOf(excerpt, excerptStart + 1) >= 0 ||
          (startOffset !== undefined && startOffset !== excerptStart) ||
          (endOffset !== undefined && endOffset !== excerptStart + excerpt.length)
        ) {
          return false;
        }
      } else if (quote?.trim()) {
        const rangeText = cutoffSection?.text.slice(startOffset, endOffset) ?? '';
        if (!rangeText.includes(quote.trim())) return false;
      }
    }
    return true;
  };

  const scopedStoryBible: StoryBible = { ...project.snapshot.storyBible };
  for (const key of Object.keys(scopedStoryBible) as Array<keyof StoryBible>) {
    const field = scopedStoryBible[key];
    if (!field) continue;
    if (!(key in projection.permittedStoryBible)) {
      scopedStoryBible[key] = {
        ...field,
        value: '',
      };
    }
  }

  const permittedSceneEntities = project.snapshot.entities.filter(
    (e) => e.category === 'scene' && e.id && permittedSectionIds.has(e.id)
  );

  const scopedSessions = filterCreativeSessionsForReaderScope(
    project.narrative?.creativeSessions ?? [],
    projection
  );
  const permittedSessionIds = new Set(scopedSessions.map((s) => s.id));

  const scopedSnapshot = {
    ...project.snapshot,
    storyBible: scopedStoryBible,
    ...(projection.isReaderScoped
      ? { originalIdea: '', refinedPrompt: '', freeformNotes: '', decisions: [] }
      : {}),
    entities: [...projection.permittedEntities, ...permittedSceneEntities],
    relationships: projection.permittedRelationships,
    extractions: [],
    opportunities: [],
    notes: [],
    imports: [],
    activeImportId: undefined,
  };

  const narrative = project.narrative;
  if (!narrative) {
    return {
      ...project,
      artifacts: [],
      revisions: [],
      undoHistory: { past: [], future: [] },
      snapshot: scopedSnapshot,
    };
  }

  const permittedSectionById = new Map(
    projection.permittedSections.map((sec) => [sec.id, sec])
  );

  const scopedSectionVersions = narrative.sectionVersions
    .filter((sv) => permittedSectionById.has(sv.section.id))
    .map((sv) => ({
      ...sv,
      section: permittedSectionById.get(sv.section.id)!,
    }));
  const permittedSectionVersionIds = new Set(scopedSectionVersions.map((sv) => sv.id));

  const scopedVersions = narrative.versions.map((ver) => ({
    ...ver,
    sectionVersionIds: ver.sectionVersionIds.filter((id) =>
      permittedSectionVersionIds.has(id)
    ),
  }));

  const scopedIdeas = (narrative.creativeIdeas ?? []).filter((idea) => {
    if (!permittedSessionIds.has(idea.sessionId)) {
      return false;
    }
    return idea.versions.every((ver) => {
      if (
        ver.patchBlueprint?.targetSectionId &&
        !isAnchorWithinReaderCutoff(
          ver.patchBlueprint.targetSectionId
        )
      ) {
        return false;
      }
      return ver.sourceRefs.every((ref) => {
        if (ref.sourceKind === 'manuscript-section') {
          return isAnchorWithinReaderCutoff(
            ref.sourceId,
            ref.endOffset,
            ref.startOffset,
            ref.excerpt
          );
        }
        if (ref.sourceKind === 'entity') {
          return permittedEntityIds.has(ref.sourceId);
        }
        if (ref.sourceKind === 'immutable-source') {
          return false;
        }
        return true;
      });
    });
  });

  const scopedMarginNotes = (narrative.readingMarginNotes ?? []).filter((note) =>
    isAnchorWithinReaderCutoff(note.sectionId, note.endOffset, note.startOffset)
  );

  const partialCutoffSectionId =
    projection.isReaderScoped && projection.state.readerCutoffCharOffset !== null
      ? projection.state.readerCutoffSectionId
      : null;
  const scopedChronology = (narrative.chronologyRecords ?? []).filter(
    (rec) => permittedSectionIds.has(rec.sectionId) && rec.sectionId !== partialCutoffSectionId
  );
  const scopedChronologyRecordIds = new Set(scopedChronology.map((record) => record.id));
  const scopedRelativeTemporalEdges = (narrative.relativeTemporalEdges ?? []).filter(
    (edge) =>
      scopedChronologyRecordIds.has(edge.sourceRecordId) &&
      scopedChronologyRecordIds.has(edge.targetRecordId)
  );

  const scopedEpistemic = (narrative.epistemicAssertions ?? []).filter((assertion) => {
    if (assertion.sectionId && !permittedSectionIds.has(assertion.sectionId)) {
      return false;
    }
    if (
      assertion.asOfPresentationOrder !== undefined &&
      assertion.asOfPresentationOrder > cutoffOrder
    ) {
      return false;
    }
    if (!permittedEntityIds.has(assertion.holderId)) {
      return false;
    }
    if (
      projection.isReaderScoped &&
      cutoffChar !== null &&
      cutoffSectionId &&
      assertion.sectionId === cutoffSectionId &&
      assertion.evidenceQuote &&
      cutoffSection &&
      !textAppearsIn(assertion.evidenceQuote.slice(0, 32), cutoffSection.text)
    ) {
      return false;
    }
    return true;
  });

  const scopedThreads = (narrative.narrativeThreads ?? [])
    .map((thread) => {
      const setupAnchors = (thread.setupAnchors ?? []).filter((a) =>
        isAnchorWithinReaderCutoff(a.sectionId, a.endOffset, a.startOffset, a.excerpt)
      );
      const reminderAnchors = (thread.reminderAnchors ?? []).filter((a) =>
        isAnchorWithinReaderCutoff(a.sectionId, a.endOffset, a.startOffset, a.excerpt)
      );
      const payoffAnchors = (thread.payoffAnchors ?? []).filter((a) =>
        isAnchorWithinReaderCutoff(a.sectionId, a.endOffset, a.startOffset, a.excerpt)
      );
      if (setupAnchors.length === 0 && reminderAnchors.length === 0 && payoffAnchors.length === 0) {
        return null;
      }
      const hadPayoff = (thread.payoffAnchors ?? []).length > 0;
      const status =
        hadPayoff &&
        payoffAnchors.length === 0 &&
        (thread.status === 'paid-off' || thread.status === 'resolved')
          ? ('open' as const)
          : thread.status;
      return {
        ...thread,
        status,
        setupAnchors,
        reminderAnchors,
        payoffAnchors,
      };
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

  const scopedClaims = (narrative.claims ?? []).filter((claim) => {
    const anchors = claim.anchors ?? [];
    if (anchors.length === 0) return false;
    return anchors.every((a) =>
      isAnchorWithinReaderCutoff(a.sourceId, a.end, a.start, a.excerpt)
    );
  });

  const scopedIssues = (narrative.issues ?? []).filter((issue) => {
    const anchors = issue.anchors ?? [];
    if (anchors.length === 0) return false;
    return anchors.every((a) =>
      isAnchorWithinReaderCutoff(a.sourceId, a.end, a.start, a.excerpt)
    );
  });

  const scopedQaHistory = filterQaHistoryForReaderScope(
    narrative.qaHistory ?? [],
    projection.state,
    project.revision
  );

  const scopedDevelopmentSessions = (narrative.developmentSessions ?? []).filter((ds) => {
    const hasScopedTarget =
      ds.sectionIds.length > 0 || Boolean(ds.chapterId) || Boolean(ds.entityId);
    if (!hasScopedTarget || ds.scopeKind === 'whole-story') {
      return false;
    }
    const sectionsOk = ds.sectionIds.every((id) => permittedSectionIds.has(id));
    const chapterOk = !ds.chapterId || permittedSectionIds.has(ds.chapterId);
    const entityOk = !ds.entityId || permittedEntityIds.has(ds.entityId);
    if (
      projection.isReaderScoped &&
      cutoffChar !== null &&
      cutoffSectionId &&
      ds.sectionIds.includes(cutoffSectionId)
    ) {
      return false;
    }
    return sectionsOk && chapterOk && entityOk;
  });

  const scopedPinnedElements = filterPinnedStoryElementsForReaderScope(
    narrative.pinnedElements ?? [],
    permittedSectionIds,
    permittedEntityIds
  );

  return {
    ...project,
    artifacts: [],
    revisions: [],
    undoHistory: { past: [], future: [] },
    snapshot: scopedSnapshot,
    narrative: {
      ...narrative,
      versions: scopedVersions,
      sectionVersions: scopedSectionVersions,
      claims: scopedClaims,
      issues: scopedIssues,
      creativeSessions: scopedSessions,
      creativeIdeas: scopedIdeas,
      readingMarginNotes: scopedMarginNotes,
      chronologyRecords: scopedChronology,
      relativeTemporalEdges: scopedRelativeTemporalEdges,
      epistemicAssertions: scopedEpistemic,
      narrativeThreads: scopedThreads,
      qaHistory: scopedQaHistory,
      developmentSessions: scopedDevelopmentSessions,
      pinnedElements: scopedPinnedElements,
      unifiedProposals: [],
      creativeLocks: [],
      analysisRuns: [],
      appliedProposalReceipts: [],
      connectionHypotheses: [],
      storySeeds: [],
      foreshadowingPlans: [],
      mysteryBoard: undefined,
      tensionAnnotations: [],
      alternativeLineage: undefined,
      storyLabSandboxes: [],
    },
  };
}

