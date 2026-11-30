import type { CreativeProject } from '../../../shared/types.ts';
import type {
  DevelopmentLensFamily,
  DevelopmentOperationHunk,
  DevelopmentPreservationPolicy,
  ManuscriptSection,
  StoryDevelopmentSession,
  StoryDevelopmentVersion,
  WholeStoryExpansionSegmentPlan,
} from '../../../shared/narrativeTypes.ts';
import type {
  StoryDevelopRequest,
  StoryDevelopResponse,
} from '../../../shared/narrativeAiSchemas.ts';
import type { CreativeLock, UnifiedManuscriptHunk, UnifiedModelOperation, UnifiedProposal } from '../../../shared/unifiedProposalTypes.ts';
import type { CreativeSession } from '../../../shared/creativeSessionTypes.ts';
import { requestStoryDevelopment } from '../../../services/apiClient.ts';
import { buildEntityMentionRegex } from '../../consistencyChecker.ts';
import {
  assembleOperationContext,
  transitionContextInspectorReportStage,
} from '../context/contextAssembler.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { computeDeterministicDigest, isValidUtf16Boundary } from '../memory/textNormalization.ts';
import { createUnifiedProposalEnvelope } from '../proposals/unifiedProposalEngine.ts';
import { createCreativeSession } from '../sessions/creativeSessionEngine.ts';
import type { ReaderScopedProjection } from '../readerScope.ts';

/**
 * WP04 C1 / K1 — Full Story Development Engine.
 *
 * Implements all 5 lens families + 21 subactions across all scopes:
 * - passage / selection
 * - single scene
 * - multi-scene (ordered author selection)
 * - chapter (resolves chapter to its constituent scenes)
 * - multi-chapter (ordered chapters resolved to constituent scenes)
 * - entity-centric scope
 * - whole-story / long-horizon expansion (e.g., 3 pages to 20 pages, editable per-segment targets,
 *   coherent combined preview, and individual or combined E3 proposal staging)
 *
 * Enforces strict scope validation (never falling back to sectionIds[0] on out-of-scope or ambiguous
 * targets), synchronizes edited prose and hunk-level edits/selections, and maintains strict D-14/D-15
 * fail-closed provenance.
 */

export interface DevelopmentSubActionMeta {
  id: string;
  label: string;
  description: string;
  prefersReplacementHunk: boolean;
}

export interface DevelopmentLensFamilyMeta {
  id: DevelopmentLensFamily;
  label: string;
  tagline: string;
  subActions: DevelopmentSubActionMeta[];
}

export const DEVELOPMENT_LENS_CATALOG: readonly DevelopmentLensFamilyMeta[] = [
  {
    id: 'expand-continue',
    label: 'Expand & Continue',
    tagline: 'Elaborate existing beats, develop chapters, plan full-story expansions, or continue from the end.',
    subActions: [
      { id: 'expand-passage', label: 'Expand Selected Passage', description: 'Deepen sensory detail and beat weight within the selected span (replacement hunk).', prefersReplacementHunk: true },
      { id: 'expand-scene', label: 'Expand Scene', description: 'Flesh out beats in the scene while respecting preservation constraints.', prefersReplacementHunk: false },
      { id: 'develop-chapter', label: 'Develop Chapters', description: 'Build chapter beats and drafted scenes within bounded scope.', prefersReplacementHunk: false },
      { id: 'whole-story-expand', label: 'Whole-Story Bounded Plan', description: 'Plan all beats & target lengths segment-by-segment before drafting.', prefersReplacementHunk: false },
      { id: 'continue-from-end', label: 'Continue Draft', description: 'Draft immediate continuation after the selected passage or scene end.', prefersReplacementHunk: false },
    ],
  },
  {
    id: 'character-depth',
    label: 'Character Depth',
    tagline: 'Sharpen motivation, relationship tension, internal conflict, POV specificity, and voice subtext without inventing contradicting facts.',
    subActions: [
      { id: 'deepen-motivation', label: 'Motivation & Stakes', description: 'Clarify character desire, cost, and immediate choices in the scene.', prefersReplacementHunk: true },
      { id: 'internal-conflict', label: 'Internal Conflict & Subtext', description: 'Surface inner contradiction without melodrama or contradicting canon.', prefersReplacementHunk: true },
      { id: 'relationship-tension', label: 'Relationship Dynamics', description: 'Heighten friction and mutual history based on established ties.', prefersReplacementHunk: true },
      { id: 'scene-pov', label: 'Scene-Specific POV Focus', description: 'Anchor perception and vocabulary to the viewpoint character.', prefersReplacementHunk: true },
    ],
  },
  {
    id: 'scene-dialogue',
    label: 'Scene & Dialogue',
    tagline: 'Rewrite passages, draft dialogue alternatives, layer nonverbal subtext, and improve clarity while keeping dialogue intent.',
    subActions: [
      { id: 'rewrite-scene', label: 'Rewrite Scene / Passage', description: 'Replace the selected span directly rather than appending.', prefersReplacementHunk: true },
      { id: 'dialogue-alternatives', label: 'Dialogue Alternatives', description: 'Offer tighter or more loaded spoken turns anchored to the passage.', prefersReplacementHunk: true },
      { id: 'nonverbal-subtext', label: 'Nonverbal & Blocking Beats', description: 'Weave physical action, silence, and subtext into existing lines.', prefersReplacementHunk: true },
      { id: 'clarity-flow', label: 'Clarity & Flow', description: 'Smooth transitions and spatial staging without altering plot outcome.', prefersReplacementHunk: true },
    ],
  },
  {
    id: 'pacing-structure',
    label: 'Pacing & Structure',
    tagline: 'Shape beat sequences, scene transitions, setup/payoff links, and restructuring options without silently reordering events.',
    subActions: [
      { id: 'beat-pacing', label: 'Sequence & Beat Pacing', description: 'Diagnose beat acceleration/deceleration and adjust beat tension.', prefersReplacementHunk: false },
      { id: 'transitions', label: 'Scene Transitions', description: 'Refine entry hook and exit turn between adjacent scenes.', prefersReplacementHunk: true },
      { id: 'setup-payoff', label: 'Setup & Payoff Links', description: 'Strengthen early planted detail or payoff echo without inventing canon.', prefersReplacementHunk: true },
      { id: 'restructure-options', label: 'Restructuring Options', description: 'Outline explicit ordering alternatives for author decision (no auto-reorder).', prefersReplacementHunk: false },
    ],
  },
  {
    id: 'voice-tighten',
    label: 'Voice & Tighten',
    tagline: 'Compress prose and trim accidental redundancy while guarding deliberate motifs, key clues, and author register.',
    subActions: [
      { id: 'tighten-prose', label: 'Tighten & Compress', description: 'Condense wording directly in place via exact replacement hunks.', prefersReplacementHunk: true },
      { id: 'trim-redundancy', label: 'Remove Accidental Repetition', description: 'Trim unintentional echoes while protecting deliberate motifs and setups.', prefersReplacementHunk: true },
      { id: 'preserve-style', label: 'Register & Voice Polish', description: 'Align cadence and diction with Story Bible voice notes without claiming mathematical style proof.', prefersReplacementHunk: true },
    ],
  },
] as const;

export const DEFAULT_PRESERVATION_POLICY: DevelopmentPreservationPolicy = {
  preservePlotBeats: true,
  preserveCharacterMotives: true,
  preserveEnding: true,
  preserveTimeline: true,
  preserveRelationships: true,
  preservePov: true,
  preserveVoice: true,
  preserveGenreTone: true,
  preserveWorldRules: true,
  allowNewSubplots: false,
  allowReorderEvents: false,
  targetLengthRange: 'match',
  customConstraints: [],
};

export interface ManuscriptChapterGroup {
  chapterId: string;
  title: string;
  sectionIds: string[];
  sectionTitles: string[];
  totalWords: number;
}

function countWordsSimple(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * Resolves a manuscript's sections into ordered Chapter Groups (`K1`).
 * - When explicit `kind === 'chapter'` sections or `section.chapterId` links exist, groups scenes under their chapter.
 * - When a manuscript only contains scenes without chapter headers or `chapterId`, treats each scene (or inferred chapter prefix)
 *   as an addressable chapter group so `chapter` and `multi-chapter` scopes always resolve to valid constituent sections.
 */
export function listManuscriptChapterGroups(
  sections: readonly ManuscriptSection[]
): ManuscriptChapterGroup[] {
  if (sections.length === 0) return [];

  const hasExplicitChapters = sections.some(
    (s) => s.kind === 'chapter' || Boolean(s.chapterId)
  );

  if (hasExplicitChapters) {
    const groups: ManuscriptChapterGroup[] = [];
    const groupById = new Map<string, ManuscriptChapterGroup>();
    let currentChapterGroup: ManuscriptChapterGroup | null = null;

    for (const sec of sections) {
      if (sec.kind === 'chapter') {
        let grp = groupById.get(sec.id);
        if (!grp) {
          grp = {
            chapterId: sec.id,
            title: sec.title || `Chapter (${sec.id})`,
            sectionIds: [],
            sectionTitles: [],
            totalWords: 0,
          };
          groupById.set(sec.id, grp);
          groups.push(grp);
        }
        grp.sectionIds.push(sec.id);
        grp.sectionTitles.push(sec.title || sec.kind);
        grp.totalWords += countWordsSimple(sec.text);
        currentChapterGroup = grp;
      } else if (sec.chapterId) {
        let grp = groupById.get(sec.chapterId);
        if (!grp) {
          const headerSec = sections.find((s) => s.id === sec.chapterId);
          grp = {
            chapterId: sec.chapterId,
            title: headerSec?.title || `Chapter (${sec.chapterId})`,
            sectionIds: [],
            sectionTitles: [],
            totalWords: 0,
          };
          groupById.set(sec.chapterId, grp);
          groups.push(grp);
        }
        if (!grp.sectionIds.includes(sec.id)) {
          grp.sectionIds.push(sec.id);
          grp.sectionTitles.push(sec.title || sec.kind);
          grp.totalWords += countWordsSimple(sec.text);
        }
      } else if (currentChapterGroup) {
        currentChapterGroup.sectionIds.push(sec.id);
        currentChapterGroup.sectionTitles.push(sec.title || sec.kind);
        currentChapterGroup.totalWords += countWordsSimple(sec.text);
      } else {
        // Standalone scene before any chapter header
        const grp: ManuscriptChapterGroup = {
          chapterId: sec.id,
          title: sec.title || `Chapter 1 (${sec.kind})`,
          sectionIds: [sec.id],
          sectionTitles: [sec.title || sec.kind],
          totalWords: countWordsSimple(sec.text),
        };
        groupById.set(sec.id, grp);
        groups.push(grp);
      }
    }
    return groups;
  }

  // Fallback when all sections are flat scenes: group every 2 adjacent scenes into a chapter unit OR expose each scene as a chapter group
  return sections.map((sec, idx) => ({
    chapterId: sec.id,
    title: sec.title ? `Ch. ${idx + 1}: ${sec.title}` : `Chapter ${idx + 1}`,
    sectionIds: [sec.id],
    sectionTitles: [sec.title || sec.kind],
    totalWords: countWordsSimple(sec.text),
  }));
}

/**
 * Resolves one or more chapter IDs to their ordered constituent manuscript section IDs.
 */
export function resolveChapterConstituentSectionIds(
  sections: readonly ManuscriptSection[],
  chapterIds: readonly string[]
): string[] {
  const groups = listManuscriptChapterGroups(sections);
  const groupById = new Map(groups.map((g) => [g.chapterId, g]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const resolved: string[] = [];

  for (const chId of chapterIds) {
    const grp = groupById.get(chId);
    if (grp) {
      for (const sid of grp.sectionIds) {
        if (!seen.has(sid) && sectionById.has(sid)) {
          seen.add(sid);
          resolved.push(sid);
        }
      }
    } else if (sectionById.has(chId) && !seen.has(chId)) {
      seen.add(chId);
      resolved.push(chId);
    }
  }
  return resolved;
}

/**
 * Resolves the exact ordered ManuscriptSection[] in scope for a StoryDevelopmentSession (`K1`).
 * Never silently falls back to `sections.slice(0, 4)` when the scope has no valid targets.
 */
export function resolveDevelopmentScopeSections(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  projection?: ReaderScopedProjection
): ManuscriptSection[] {
  const sections = projection ? projection.permittedSections : manuscriptSections(project);
  const sectionById = new Map(sections.map((s) => [s.id, s]));

  if (session.scopeKind === 'passage' || session.scopeKind === 'scene') {
    const targetId = session.sectionIds[0];
    const found = targetId ? sectionById.get(targetId) : undefined;
    return found ? [found] : [];
  }

  if (session.scopeKind === 'multi-scene') {
    // Preserve exact author-chosen ordering in session.sectionIds
    return session.sectionIds
      .map((id) => sectionById.get(id))
      .filter((s): s is ManuscriptSection => Boolean(s));
  }

  if (session.scopeKind === 'chapter') {
    const chId = session.chapterId || session.chapterIds?.[0] || session.sectionIds[0];
    if (!chId) return [];
    const constituentIds = resolveChapterConstituentSectionIds(sections, [chId]);
    // If session.sectionIds is a non-empty subset of constituentIds, preserve it; otherwise use all constituent sections
    const chosenIds =
      session.sectionIds.length > 0 &&
      session.sectionIds.every((id) => constituentIds.includes(id))
        ? session.sectionIds
        : constituentIds;
    return chosenIds
      .map((id) => sectionById.get(id))
      .filter((s): s is ManuscriptSection => Boolean(s));
  }

  if (session.scopeKind === 'multi-chapter') {
    const chIds =
      session.chapterIds && session.chapterIds.length > 0
        ? session.chapterIds
        : session.chapterId
          ? [session.chapterId]
          : session.sectionIds;
    if (chIds.length === 0) return [];
    const constituentIds = resolveChapterConstituentSectionIds(sections, chIds);
    return constituentIds
      .map((id) => sectionById.get(id))
      .filter((s): s is ManuscriptSection => Boolean(s));
  }

  if (session.scopeKind === 'entity') {
    if (session.entityId) {
      const entity = project.snapshot.entities.find(
        (e) => e.id === session.entityId || e.name === session.entityId
      );
      if (entity) {
        const names = [entity.name, ...(entity.aliases ?? [])].filter((n) => n.trim().length > 0);
        const matchers = names.map((n) => buildEntityMentionRegex(n));
        const matched = sections.filter((sec) => {
          const haystack = `${sec.title}\n${sec.characters ?? ''}\n${sec.synopsis ?? ''}\n${sec.text}`;
          return matchers.some((rx) => rx.test(haystack));
        });
        if (matched.length > 0) return matched;
      }
    }
    return session.sectionIds
      .map((id) => sectionById.get(id))
      .filter((s): s is ManuscriptSection => Boolean(s));
  }

  // whole-story
  if (session.sectionIds.length > 0) {
    const explicit = session.sectionIds
      .map((id) => sectionById.get(id))
      .filter((s): s is ManuscriptSection => Boolean(s));
    if (explicit.length > 0) return explicit;
  }
  return [...sections];
}

export function createWholeStoryExpansionPlan(
  sections: readonly ManuscriptSection[],
  targetTotalWords = 6000
): WholeStoryExpansionSegmentPlan[] {
  if (sections.length === 0) {
    return [
      {
        segmentIndex: 0,
        title: 'Opening Act & Inciting Setup',
        sectionIds: [],
        beatOutline: 'Establish core character need, world pressure, and opening hook.',
        targetWordCount: Math.max(400, Math.round(targetTotalWords * 0.35)),
        actualWordCount: 0,
        status: 'planned',
        draftText: '',
      },
      {
        segmentIndex: 1,
        title: 'Escalation & Complication',
        sectionIds: [],
        beatOutline: 'Deepen conflict, reveal cost, and escalate opposing stakes.',
        targetWordCount: Math.max(400, Math.round(targetTotalWords * 0.35)),
        actualWordCount: 0,
        status: 'planned',
        draftText: '',
      },
      {
        segmentIndex: 2,
        title: 'Climax & Resolution',
        sectionIds: [],
        beatOutline: 'Resolve central confrontation consistent with Preservation Policy.',
        targetWordCount: Math.max(400, targetTotalWords - Math.round(targetTotalWords * 0.7)),
        actualWordCount: 0,
        status: 'planned',
        draftText: '',
      },
    ];
  }

  const perSegmentCount = Math.max(1, Math.min(3, Math.ceil(sections.length / 4)));
  const buckets: ManuscriptSection[][] = [];
  for (let i = 0; i < sections.length; i += perSegmentCount) {
    buckets.push(sections.slice(i, i + perSegmentCount));
  }
  const perBucketTarget = Math.max(250, Math.round(targetTotalWords / buckets.length));

  return buckets.map((bucket, idx) => ({
    segmentIndex: idx,
    title:
      bucket.length === 1
        ? bucket[0].title || `Section ${idx + 1}`
        : `${bucket[0].title || `Part ${idx + 1}`} — ${bucket[bucket.length - 1].title || 'Segment'}`,
    sectionIds: bucket.map((s) => s.id),
    beatOutline: bucket
      .map((s) => (s.synopsis?.trim() ? s.synopsis.trim() : `${s.title || s.kind}: ${s.text.slice(0, 90).trim()}...`))
      .join(' | '),
    targetWordCount: perBucketTarget,
    actualWordCount: bucket.reduce((sum, s) => sum + countWordsSimple(s.text), 0),
    status: 'planned',
    draftText: '',
  }));
}

/**
 * Updates a single segment in a Whole-Story / Multi-Chapter Expansion plan (`K1`),
 * preserving all other segments and drafted prose.
 */
export function updateWholeStoryExpansionSegment(
  plan: readonly WholeStoryExpansionSegmentPlan[],
  segmentIndex: number,
  patch: Partial<Pick<WholeStoryExpansionSegmentPlan, 'title' | 'beatOutline' | 'targetWordCount' | 'sectionIds' | 'draftText' | 'status'>>
): WholeStoryExpansionSegmentPlan[] {
  return plan.map((seg) => {
    if (seg.segmentIndex !== segmentIndex) return seg;
    const nextDraft = patch.draftText !== undefined ? patch.draftText : seg.draftText;
    const nextActualWords =
      patch.draftText !== undefined
        ? countWordsSimple(nextDraft)
        : seg.actualWordCount;
    return {
      ...seg,
      ...patch,
      ...(patch.title !== undefined ? { title: patch.title.slice(0, 240) || `Segment ${segmentIndex + 1}` } : {}),
      ...(patch.beatOutline !== undefined ? { beatOutline: patch.beatOutline.slice(0, 800) } : {}),
      ...(patch.targetWordCount !== undefined ? { targetWordCount: Math.max(50, Math.round(patch.targetWordCount)) } : {}),
      actualWordCount: nextActualWords,
    };
  });
}

export interface CombinedWholeStoryPreview {
  combinedProse: string;
  draftedSegmentsCount: number;
  totalSegmentsCount: number;
  totalTargetWords: number;
  totalActualWords: number;
  segmentPreviews: Array<{
    segmentIndex: number;
    title: string;
    sectionIds: string[];
    status: WholeStoryExpansionSegmentPlan['status'];
    targetWordCount: number;
    actualWordCount: number;
    text: string;
    isDrafted: boolean;
  }>;
}

/**
 * Builds a coherent combined preview across all segments in a Whole-Story / Multi-Chapter expansion plan (`K1`).
 */
export function buildCombinedWholeStoryPreview(
  sections: readonly ManuscriptSection[],
  plan: readonly WholeStoryExpansionSegmentPlan[]
): CombinedWholeStoryPreview {
  const safeSections: readonly ManuscriptSection[] = Array.isArray(sections) ? sections : [];
  const safePlan: readonly WholeStoryExpansionSegmentPlan[] = Array.isArray(plan) ? plan : [];
  const sectionById = new Map(safeSections.map((s) => [s.id, s]));
  let totalTargetWords = 0;
  let totalActualWords = 0;
  let draftedSegmentsCount = 0;

  const segmentPreviews = safePlan.map((seg) => {
    const isDrafted = Boolean(seg.draftText.trim());
    if (isDrafted) draftedSegmentsCount += 1;
    const fallbackOriginal = seg.sectionIds
      .map((id: string) => sectionById.get(id)?.text ?? '')
      .filter(Boolean)
      .join('\n\n');
    const text = isDrafted ? seg.draftText.trim() : fallbackOriginal;
    const actualWords = countWordsSimple(text);
    totalTargetWords += seg.targetWordCount;
    totalActualWords += actualWords;
    return {
      segmentIndex: seg.segmentIndex,
      title: seg.title,
      sectionIds: seg.sectionIds,
      status: seg.status,
      targetWordCount: seg.targetWordCount,
      actualWordCount: actualWords,
      text,
      isDrafted,
    };
  });

  const combinedProse = segmentPreviews
    .map(
      (sp) =>
        `### Segment #${sp.segmentIndex + 1}: ${sp.title} (${sp.isDrafted ? 'Drafted Expansion' : 'Baseline Manuscript'} · ${sp.actualWordCount}/${sp.targetWordCount} words)\n\n${sp.text || '(No prose drafted yet for this segment)'}`
    )
    .join('\n\n---\n\n');

  return {
    combinedProse,
    draftedSegmentsCount,
    totalSegmentsCount: safePlan.length,
    totalTargetWords,
    totalActualWords,
    segmentPreviews,
  };
}

/**
 * Stages one or all drafted segments from a Whole-Story / Multi-Chapter expansion plan into an E3 UnifiedProposal (`K1`).
 */
export function getWholeStorySessionStalenessReason(
  project: CreativeProject,
  session: StoryDevelopmentSession
): string | null {
  if (session.projectId !== project.id) return 'This development session belongs to a different project.';
  if (session.baseRevision !== (project.revision ?? 1)) {
    return 'This saved draft is based on an earlier project revision. Your draft is retained; review the current manuscript, then create a new development session to revalidate before staging.';
  }

  if (session.sectionDigest !== undefined) {
    const anchorId = session.sectionIds[0];
    const anchor = anchorId ? manuscriptSections(project).find((section) => section.id === anchorId) : undefined;
    if (!anchor || computeDeterministicDigest(anchor.text) !== session.sectionDigest) {
      return 'The source section for this session changed. Your draft is retained; review the current manuscript, then create a new development session to revalidate before staging.';
    }
  }

  return null;
}

export function buildUnifiedProposalFromWholeStorySegments(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  segmentIndices?: readonly number[]
): UnifiedProposal | null {
  if (getWholeStorySessionStalenessReason(project, session)) return null;

  const sections = manuscriptSections(project);
  const sectionById = new Map(sections.map((s) => [s.id, s]));

  const segmentByIndex = new Map<number, WholeStoryExpansionSegmentPlan>();
  for (const segment of session.wholeStoryPlan) {
    if (!Number.isInteger(segment.segmentIndex) || segment.segmentIndex < 0 || segmentByIndex.has(segment.segmentIndex)) {
      return null;
    }
    segmentByIndex.set(segment.segmentIndex, segment);
  }

  let targetSegments: WholeStoryExpansionSegmentPlan[];
  if (segmentIndices !== undefined) {
    const selectedIndices = new Set(segmentIndices);
    if (
      segmentIndices.length === 0 ||
      selectedIndices.size !== segmentIndices.length ||
      segmentIndices.some((index) => !Number.isInteger(index) || index < 0 || !segmentByIndex.has(index))
    ) {
      return null;
    }
    targetSegments = segmentIndices.map((index) => segmentByIndex.get(index)!);
    if (targetSegments.some((segment) => !segment.draftText.trim())) return null;
  } else {
    targetSegments = session.wholeStoryPlan.filter((segment) => Boolean(segment.draftText.trim()));
  }
  if (targetSegments.length === 0) return null;

  // A segment draft is one undivided prose block. Until the author can review
  // an exact per-section split, never apply that block to only its first section.
  if (targetSegments.some((segment) => segment.sectionIds.length !== 1)) return null;
  const scopedSectionIds = new Set(session.sectionIds);
  const targetSectionIds = new Set<string>();
  for (const segment of targetSegments) {
    const sectionId = segment.sectionIds[0];
    if (!sectionId || !scopedSectionIds.has(sectionId) || targetSectionIds.has(sectionId) || !sectionById.has(sectionId)) {
      return null;
    }
    targetSectionIds.add(sectionId);
  }

  const manuscriptHunks: UnifiedManuscriptHunk[] = [];
  for (const seg of targetSegments) {
    const primarySectionId = seg.sectionIds[0];
    const sec = primarySectionId ? sectionById.get(primarySectionId) : undefined;
    if (!sec) return null;

    // Replace the primary section text (or insert if empty) with the segment's drafted expansion prose
    manuscriptHunks.push({
      id: `hunk_ws_${session.id}_seg_${seg.segmentIndex}`,
      sectionId: sec.id,
      sectionTitle: sec.title || sec.kind,
      operation: sec.text.length > 0 ? 'replace' : 'insert',
      startOffset: 0,
      endOffset: sec.text.length,
      expectedText: sec.text,
      replacementText: seg.draftText.trim(),
      rationale: `Whole-Story Expansion Segment #${seg.segmentIndex + 1} (${seg.title}): target ${seg.targetWordCount} words.`,
      dependencyIds: [],
    });
  }

  if (manuscriptHunks.length === 0) return null;

  return createUnifiedProposalEnvelope({
    project,
    originOperation: 'story-development',
    title:
      targetSegments.length === 1
        ? `${session.title} — Segment #${targetSegments[0].segmentIndex + 1}: ${targetSegments[0].title}`
        : `${session.title} — Combined Expansion (${targetSegments.length} segments)`,
    rationale: `Stages ${targetSegments.length} drafted expansion segment(s) into the Unified Proposal Engine (E3).`,
    manuscriptHunks,
    modelOperations: [],
    provenance: {
      sessionId: session.id,
      sourceAnchorIds: Array.from(new Set(targetSegments.flatMap((s) => s.sectionIds))),
    },
  });
}

export function createDevelopmentSession(
  project: CreativeProject,
  params: {
    lensFamily?: DevelopmentLensFamily;
    subAction?: string;
    scopeKind?: StoryDevelopmentSession['scopeKind'];
    sectionIds?: string[];
    chapterId?: string;
    chapterIds?: string[];
    entityId?: string;
    passageSelection?: {
      sectionId: string;
      startOffset: number;
      endOffset: number;
      excerpt: string;
    };
    customInstruction?: string;
  }
): StoryDevelopmentSession {
  const sections = manuscriptSections(project);
  const chapterGroups = listManuscriptChapterGroups(sections);
  const firstSection = sections[0];
  const lensFamily = params.lensFamily ?? 'scene-dialogue';
  const lensMeta = DEVELOPMENT_LENS_CATALOG.find((l) => l.id === lensFamily) ?? DEVELOPMENT_LENS_CATALOG[0];
  const subAction = params.subAction ?? lensMeta.subActions[0].id;
  const scopeKind = params.scopeKind ?? (params.passageSelection ? 'passage' : firstSection ? 'scene' : 'whole-story');

  const chapterId = params.chapterId ?? chapterGroups[0]?.chapterId;
  const chapterIds =
    params.chapterIds && params.chapterIds.length > 0
      ? params.chapterIds
      : chapterId
        ? [chapterId]
        : [];

  let sectionIds: string[];
  if (params.sectionIds && params.sectionIds.length > 0) {
    sectionIds = params.sectionIds;
  } else if (params.passageSelection) {
    sectionIds = [params.passageSelection.sectionId];
  } else if (scopeKind === 'chapter' && chapterId) {
    sectionIds = resolveChapterConstituentSectionIds(sections, [chapterId]);
  } else if (scopeKind === 'multi-chapter' && chapterIds.length > 0) {
    sectionIds = resolveChapterConstituentSectionIds(sections, chapterIds);
  } else if (scopeKind === 'whole-story') {
    sectionIds = sections.map((s) => s.id);
  } else if (firstSection) {
    sectionIds = [firstSection.id];
  } else {
    sectionIds = [];
  }

  const targetSection = sections.find((s) => s.id === sectionIds[0]);
  const now = new Date().toISOString();

  return {
    id: `devsess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: project.id,
    title: `${lensMeta.label} · ${targetSection?.title || scopeKind}`,
    lensFamily,
    subAction,
    scopeKind,
    sectionIds,
    chapterId,
    chapterIds,
    entityId: params.entityId,
    passageStartOffset: params.passageSelection?.startOffset,
    passageEndOffset: params.passageSelection?.endOffset,
    passageExcerpt: params.passageSelection?.excerpt,
    sectionDigest: targetSection ? computeDeterministicDigest(targetSection.text) : undefined,
    baseRevision: project.revision ?? 1,
    customInstruction: params.customInstruction ?? '',
    preservationPolicy: { ...DEFAULT_PRESERVATION_POLICY },
    wholeStoryPlan:
      scopeKind === 'whole-story' || scopeKind === 'multi-chapter' || subAction === 'whole-story-expand'
        ? createWholeStoryExpansionPlan(
            sections.filter((s) => sectionIds.includes(s.id)).length > 0
              ? sections.filter((s) => sectionIds.includes(s.id))
              : sections
          )
        : [],
    versions: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Validates model-returned operation hunks strictly against the chosen scope & UTF-16 boundaries (`K1`, `D-15`).
 * - Never silently falls back to `session.sectionIds[0]` when `op.sectionId` is outside the chosen scope or ambiguous.
 * - Tighten/rewrite operations map to valid `replace` or `delete` hunks when targeting existing prose.
 * - Unanchored/incompatible spans are cleanly flagged rather than silently forcing `append-section`.
 */
export function resolveValidatedDevelopmentHunks(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  rawOps: StoryDevelopResponse['operations'],
  proposedProse: string
): DevelopmentOperationHunk[] {
  const allSections = manuscriptSections(project);
  const scopeSections = resolveDevelopmentScopeSections(project, session);
  const allowedSectionById = new Map(scopeSections.map((s) => [s.id, s]));
  const allSectionById = new Map(allSections.map((s) => [s.id, s]));

  const subMeta = DEVELOPMENT_LENS_CATALOG.find((l) => l.id === session.lensFamily)?.subActions.find(
    (s) => s.id === session.subAction
  );
  const requiresReplacement = Boolean(subMeta?.prefersReplacementHunk || session.lensFamily === 'voice-tighten');

  // If the AI produced rewritten prose for a single-section or passage scope without emitting an explicit hunk,
  // synthesize a strictly validated hunk when the target section is unambiguous.
  const opsToValidate = [...rawOps];
  if (opsToValidate.length === 0 && proposedProse.trim()) {
    const primarySection = scopeSections.length === 1 ? scopeSections[0] : undefined;
    if (
      requiresReplacement &&
      session.scopeKind === 'passage' &&
      primarySection &&
      session.passageStartOffset !== undefined &&
      session.passageEndOffset !== undefined &&
      session.passageExcerpt
    ) {
      opsToValidate.push({
        id: `dev_hunk_${Date.now()}`,
        kind: 'replace',
        sectionId: primarySection.id,
        sectionTitle: primarySection.title || primarySection.kind,
        beforeText: session.passageExcerpt,
        afterText: proposedProse.trim(),
        rationale: `${session.lensFamily} (${session.subAction}) direct passage replacement.`,
      });
    } else if (
      requiresReplacement &&
      session.scopeKind === 'scene' &&
      primarySection &&
      primarySection.text.trim()
    ) {
      opsToValidate.push({
        id: `dev_hunk_${Date.now()}`,
        kind: 'replace',
        sectionId: primarySection.id,
        sectionTitle: primarySection.title || primarySection.kind,
        beforeText: primarySection.text,
        afterText: proposedProse.trim(),
        rationale: `${session.lensFamily} (${session.subAction}) full scene replacement.`,
      });
    } else if (
      !requiresReplacement &&
      (session.subAction === 'continue-from-end' || session.subAction === 'expand-scene') &&
      primarySection
    ) {
      opsToValidate.push({
        id: `dev_hunk_${Date.now()}`,
        kind: 'insert',
        sectionId: primarySection.id,
        sectionTitle: primarySection.title || primarySection.kind,
        beforeText: '',
        afterText: proposedProse.trim(),
        rationale: 'Continuation appended strictly to target scene end.',
      });
    }
  }

  return opsToValidate.map((op, index) => {
    const id = op.id || `dev_op_${index + 1}`;
    if (op.kind === 'model') {
      return {
        id,
        kind: 'model',
        sectionId: op.sectionId,
        sectionTitle: op.sectionTitle,
        beforeText: op.beforeText,
        afterText: op.afterText,
        rationale: op.rationale,
        targetEntityName: op.targetEntityName,
        compatible: Boolean(op.afterText.trim()),
        selected: Boolean(op.afterText.trim()),
        ...(!op.afterText.trim() ? { incompatibilityReason: 'Missing model update text.' } : {}),
      };
    }

    // Strict Scope Resolution: NEVER silently fall back to session.sectionIds[0] on out-of-scope or ambiguous targets!
    let sec: ManuscriptSection | undefined;
    if (op.sectionId) {
      if (!allowedSectionById.has(op.sectionId)) {
        const existsOutsideScope = allSectionById.has(op.sectionId);
        return {
          id,
          kind: op.kind,
          sectionId: op.sectionId,
          sectionTitle: op.sectionTitle,
          beforeText: op.beforeText,
          afterText: op.afterText,
          rationale: op.rationale,
          compatible: false,
          selected: false,
          incompatibilityReason: existsOutsideScope
            ? `Section "${op.sectionTitle || op.sectionId}" is outside the chosen ${session.scopeKind} scope.`
            : 'Target manuscript section no longer exists in current revision.',
        };
      }
      sec = allowedSectionById.get(op.sectionId);
    } else if (scopeSections.length === 1) {
      sec = scopeSections[0];
    } else if (op.beforeText && op.beforeText.trim()) {
      // In a multi-section scope, only bind if beforeText matches uniquely in exactly ONE scoped section
      const matchingSections = scopeSections.filter((s) => s.text.includes(op.beforeText));
      if (matchingSections.length === 1) {
        sec = matchingSections[0];
      } else {
        return {
          id,
          kind: op.kind,
          sectionId: undefined,
          sectionTitle: op.sectionTitle,
          beforeText: op.beforeText,
          afterText: op.afterText,
          rationale: op.rationale,
          compatible: false,
          selected: false,
          incompatibilityReason:
            matchingSections.length === 0
              ? 'Operation omitted sectionId and excerpt was not found in any section within the selected scope.'
              : 'Operation omitted sectionId and excerpt matched multiple sections in scope; disambiguate target section.',
        };
      }
    } else {
      return {
        id,
        kind: op.kind,
        sectionId: undefined,
        sectionTitle: op.sectionTitle,
        beforeText: op.beforeText,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        selected: false,
        incompatibilityReason: `Operation omitted sectionId in a multi-section (${session.scopeKind}) scope; refusing to guess primary section.`,
      };
    }

    if (!sec) {
      return {
        id,
        kind: op.kind,
        sectionId: op.sectionId,
        sectionTitle: op.sectionTitle,
        beforeText: op.beforeText,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        selected: false,
        incompatibilityReason: 'Target manuscript section could not be resolved within the selected scope.',
      };
    }

    // D-15 safeguard: reject forced append/insert when lens strictly requires replacing selected span
    if (
      requiresReplacement &&
      op.kind === 'insert' &&
      session.scopeKind === 'passage' &&
      session.passageExcerpt
    ) {
      const spanMatches = Boolean(
        session.passageStartOffset !== undefined &&
          session.passageEndOffset !== undefined &&
          sec.text.slice(session.passageStartOffset, session.passageEndOffset) === session.passageExcerpt
      );
      return {
        id,
        kind: 'replace',
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        startOffset: session.passageStartOffset,
        endOffset: session.passageEndOffset,
        beforeText: session.passageExcerpt,
        afterText: op.afterText,
        rationale: op.rationale,
        validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
        compatible: spanMatches,
        selected: spanMatches,
        incompatibilityReason: spanMatches
          ? undefined
          : 'Selected passage span shifted in section; inspect draft manually.',
      };
    }

    if (op.kind === 'insert') {
      const offset = sec.text.length;
      const valid = Boolean(op.afterText.trim());
      return {
        id,
        kind: 'insert',
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        startOffset: offset,
        endOffset: offset,
        beforeText: '',
        afterText: op.afterText,
        rationale: op.rationale,
        validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
        compatible: valid,
        selected: valid,
        ...(!valid ? { incompatibilityReason: 'Empty insertion text.' } : {}),
      };
    }

    // replace or delete: must locate exact UTF-16 occurrence cleanly
    const searchTarget = op.beforeText || (session.scopeKind === 'passage' ? session.passageExcerpt ?? '' : '');
    if (!searchTarget) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: '',
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        selected: false,
        incompatibilityReason: 'Replacement/delete hunk omitted original excerpt; preserved as readable draft note rather than unsafe append.',
      };
    }

    // Prefer exact selected offsets when valid
    if (
      session.passageStartOffset !== undefined &&
      session.passageEndOffset !== undefined &&
      sec.id === session.sectionIds[0] &&
      sec.text.slice(session.passageStartOffset, session.passageEndOffset) === searchTarget &&
      isValidUtf16Boundary(sec.text, session.passageStartOffset) &&
      isValidUtf16Boundary(sec.text, session.passageEndOffset)
    ) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        startOffset: session.passageStartOffset,
        endOffset: session.passageEndOffset,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
        compatible: true,
        selected: true,
      };
    }

    const firstIdx = sec.text.indexOf(searchTarget);
    const secondIdx = firstIdx >= 0 ? sec.text.indexOf(searchTarget, firstIdx + 1) : -1;
    if (firstIdx === -1) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        selected: false,
        incompatibilityReason: 'Original excerpt could not be matched verbatim in current scene; review manually before applying.',
      };
    }
    if (secondIdx !== -1) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        selected: false,
        incompatibilityReason: 'Matched multiple identical spans in this scene; disambiguate selection before applying.',
      };
    }
    const endIdx = firstIdx + searchTarget.length;
    if (!isValidUtf16Boundary(sec.text, firstIdx) || !isValidUtf16Boundary(sec.text, endIdx)) {
      return {
        id,
        kind: op.kind,
        sectionId: sec.id,
        sectionTitle: sec.title || sec.kind,
        beforeText: searchTarget,
        afterText: op.afterText,
        rationale: op.rationale,
        compatible: false,
        selected: false,
        incompatibilityReason: 'Span falls inside a UTF-16 surrogate pair boundary.',
      };
    }

    return {
      id,
      kind: op.kind,
      sectionId: sec.id,
      sectionTitle: sec.title || sec.kind,
      startOffset: firstIdx,
      endOffset: endIdx,
      beforeText: searchTarget,
      afterText: op.afterText,
      rationale: op.rationale,
      validatedAgainstSectionDigest: computeDeterministicDigest(sec.text),
      compatible: true,
      selected: true,
    };
  });
}

/**
 * Synchronizes a StoryDevelopmentVersion's validated hunk operations when the author edits `proposedProse` (`K1`).
 * Never leaves stale initial hunks when draft prose is edited.
 */
export function synchronizeDevelopmentVersionProseAndHunks(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  version: StoryDevelopmentVersion,
  newProposedProse: string
): StoryDevelopmentVersion {
  if (version.executionKind === 'local-guidance' && !newProposedProse.trim()) {
    return {
      ...version,
      proposedProse: newProposedProse,
      editedByAuthor: true,
    };
  }

  let updatedRawOps: StoryDevelopResponse['operations'];
  const manuscriptOpIndices = version.operations
    .map((op, idx) => (op.kind !== 'model' ? idx : -1))
    .filter((idx) => idx >= 0);

  if (manuscriptOpIndices.length === 1) {
    const targetIdx = manuscriptOpIndices[0];
    updatedRawOps = version.operations.map((op, idx) => ({
      id: op.id,
      kind: op.kind,
      sectionId: op.sectionId,
      sectionTitle: op.sectionTitle,
      beforeText: op.beforeText,
      afterText: idx === targetIdx ? newProposedProse : op.afterText,
      rationale: op.rationale,
      targetEntityName: op.targetEntityName,
    }));
  } else if (manuscriptOpIndices.length === 0) {
    updatedRawOps = version.operations.map((op) => ({
      id: op.id,
      kind: op.kind,
      sectionId: op.sectionId,
      sectionTitle: op.sectionTitle,
      beforeText: op.beforeText,
      afterText: op.afterText,
      rationale: op.rationale,
      targetEntityName: op.targetEntityName,
    }));
  } else {
    // Multiple manuscript hunks exist: preserve individual hunks and update any hunk whose previous afterText matched old proposedProse
    updatedRawOps = version.operations.map((op) => ({
      id: op.id,
      kind: op.kind,
      sectionId: op.sectionId,
      sectionTitle: op.sectionTitle,
      beforeText: op.beforeText,
      afterText: op.afterText === version.proposedProse ? newProposedProse : op.afterText,
      rationale: op.rationale,
      targetEntityName: op.targetEntityName,
    }));
  }

  const revalidated = resolveValidatedDevelopmentHunks(
    project,
    session,
    updatedRawOps,
    newProposedProse
  ).map((hunk) => {
    const prev = version.operations.find((o) => o.id === hunk.id);
    return prev ? { ...hunk, selected: prev.selected ?? hunk.compatible } : hunk;
  });

  return {
    ...version,
    proposedProse: newProposedProse,
    operations: revalidated,
    editedByAuthor: true,
  };
}

/**
 * Updates an individual hunk's `afterText`, `beforeText`, or `selected` flag on a StoryDevelopmentVersion (`K1`),
 * re-validating against the manuscript and keeping `proposedProse` synchronized.
 */
export function updateDevelopmentVersionHunk(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  version: StoryDevelopmentVersion,
  hunkId: string,
  patch: { afterText?: string; beforeText?: string; selected?: boolean }
): StoryDevelopmentVersion {
  const nextRawOps: StoryDevelopResponse['operations'] = version.operations.map((op) => {
    if (op.id !== hunkId) {
      return {
        id: op.id,
        kind: op.kind,
        sectionId: op.sectionId,
        sectionTitle: op.sectionTitle,
        beforeText: op.beforeText,
        afterText: op.afterText,
        rationale: op.rationale,
        targetEntityName: op.targetEntityName,
      };
    }
    return {
      id: op.id,
      kind: op.kind,
      sectionId: op.sectionId,
      sectionTitle: op.sectionTitle,
      beforeText: patch.beforeText !== undefined ? patch.beforeText : op.beforeText,
      afterText: patch.afterText !== undefined ? patch.afterText : op.afterText,
      rationale: op.rationale,
      targetEntityName: op.targetEntityName,
    };
  });

  const revalidated = resolveValidatedDevelopmentHunks(
    project,
    session,
    nextRawOps,
    version.proposedProse
  ).map((hunk) => {
    const prev = version.operations.find((o) => o.id === hunk.id);
    if (hunk.id === hunkId && patch.selected !== undefined) {
      return { ...hunk, selected: patch.selected && hunk.compatible };
    }
    return prev ? { ...hunk, selected: (prev.selected ?? true) && hunk.compatible } : hunk;
  });

  const activeManuscriptHunks = revalidated.filter(
    (h) => h.kind !== 'model' && (h.selected ?? true)
  );
  const nextProposedProse =
    patch.afterText !== undefined && activeManuscriptHunks.length > 0
      ? activeManuscriptHunks.map((h) => h.afterText).join('\n\n')
      : version.proposedProse;

  return {
    ...version,
    proposedProse: nextProposedProse,
    operations: revalidated,
    editedByAuthor: true,
  };
}

/**
 * Generates an explicit transparent LOCAL craft guidance note/checklist when AI is unavailable or user selects Local Guidance.
 * Explicitly labeled `executionKind: 'local-guidance'` and NEVER writes prompts/placeholders into `proposedProse` (`D-15`).
 */
export function buildLocalCraftGuidanceVersion(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  projection?: ReaderScopedProjection
): StoryDevelopmentVersion {
  const targetSections = resolveDevelopmentScopeSections(project, session, projection);
  const primarySection = targetSections[0];
  const sourceText =
    session.scopeKind === 'passage' && session.passageExcerpt
      ? session.passageExcerpt
      : targetSections.map((s) => s.text).join('\n\n');
  const words = countWordsSimple(sourceText);
  const hardLocks = (project.narrative?.creativeLocks ?? []).filter(
    (l) => l.active && l.hardness === 'hard-structural'
  );

  const craftNotes = [
    `[Local Craft Guidance · Not AI Rewriting] Lens: ${session.lensFamily} (${session.subAction}) · Scope: ${session.scopeKind}.`,
    `Target span stats: ${words} word(s), ${sourceText.length} characters across ${targetSections.length} resolved section(s) (${targetSections.map((s) => s.title || s.kind).join(', ') || 'none'}).`,
    `Active Preservation Policy: ${session.preservationPolicy.preservePlotBeats ? 'Plot beats kept' : 'Plot open'}, ${session.preservationPolicy.preservePov ? 'POV kept' : 'POV flexible'}, ${session.preservationPolicy.preserveVoice ? 'Voice kept' : 'Voice flexible'}, target length: ${session.preservationPolicy.targetLengthRange}${session.preservationPolicy.targetWordCount ? ` (${session.preservationPolicy.targetWordCount} words)` : ''}.`,
    hardLocks.length > 0
      ? `Protected by ${hardLocks.length} E3 Hard Structural Lock(s): ${hardLocks.slice(0, 4).map((l) => l.targetLabel).join(', ')}.`
      : 'No Tier 1 Hard Structural Locks currently active.',
  ].join('\n');

  const hypotheses: string[] = [];
  if (session.lensFamily === 'voice-tighten') {
    hypotheses.push('Check passive/filter verbs (saw, felt, seemed) and repeated transitional adverbs.');
    hypotheses.push('Verify intentional motifs in Writing Insights before trimming recurring phrases.');
  } else if (session.lensFamily === 'character-depth') {
    hypotheses.push('Test what the viewpoint character avoids saying out loud in this beat.');
  } else if (session.lensFamily === 'pacing-structure') {
    hypotheses.push('Compare scene entry delay vs exit turn; confirm temporal continuity before reordering.');
  } else if (session.lensFamily === 'scene-dialogue') {
    hypotheses.push('Check whether dialogue lines carry conflicting goals rather than pure exposition.');
  } else {
    hypotheses.push('Expand sensory anchoring (sound, temperature, physical obstacle) tied to established facts.');
  }

  return {
    versionId: `devver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    versionNumber: (session.versions[session.versions.length - 1]?.versionNumber ?? 0) + 1,
    lensFamily: session.lensFamily,
    subAction: session.subAction,
    executionKind: 'local-guidance',
    providerLabel: 'Local Craft Heuristics (No AI)',
    beforeSnapshotExcerpt: (session.passageExcerpt || primarySection?.text || '').slice(0, 1800),
    craftAdvice: craftNotes,
    hypotheses,
    sceneOutline: '',
    proposedProse: '', // Strictly empty in local heuristic mode — author edits or triggers AI explicitly
    assumptions: ['Local craft inspection only; prose was not rewritten automatically.'],
    operations: [],
    coverageNote: `Inspected ${targetSections.length} resolved section(s) locally without network calls.`,
    sourceRefs: targetSections.map((s) => ({
      sourceId: s.id,
      label: s.title || s.kind,
      excerpt: s.text.slice(0, 240),
    })),
    editedByAuthor: false,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Executes remote Story Development AI action cleanly (`K1`, `D-14`, `D-15`).
 * - Resolves real scope sections (chapter -> constituent scenes, multi-scene -> ordered selection, multi-chapter -> ordered constituent scenes).
 * - Fails closed if the selected scope resolves to zero valid sections.
 * - Supports bounded segment windowing when a scope has > 10 sections and discloses exact coverage.
 * - Strict D-14 adherence: throws on failure rather than silently returning fake local output.
 */
export async function executeRemoteStoryDevelopment(params: {
  project: CreativeProject;
  session: StoryDevelopmentSession;
  projection?: ReaderScopedProjection;
  wholeStorySegmentIndex?: number;
  wholeStorySegmentTitle?: string;
  scopeBatchIndex?: number;
  language?: 'en' | 'tr';
  signal?: AbortSignal;
}): Promise<StoryDevelopmentVersion> {
  const { project, session, projection } = params;
  const allScopeSections = resolveDevelopmentScopeSections(project, session, projection);

  // If dispatching a specific Whole-Story / Multi-Chapter segment, scope to that segment's sections
  const targetSegment =
    params.wholeStorySegmentIndex !== undefined
      ? session.wholeStoryPlan.find((s) => s.segmentIndex === params.wholeStorySegmentIndex)
      : params.wholeStorySegmentTitle
        ? session.wholeStoryPlan.find((s) => s.title === params.wholeStorySegmentTitle)
        : undefined;

  const segmentScopedSections =
    targetSegment && targetSegment.sectionIds.length > 0
      ? allScopeSections.filter((s) => targetSegment.sectionIds.includes(s.id))
      : allScopeSections;

  if (segmentScopedSections.length === 0) {
    throw new Error(
      `Selected ${session.scopeKind} scope contains no valid manuscript sections. Select at least one scene or chapter before running Story Development.`
    );
  }

  // Bounded batch windowing (up to 10 sections per request per StoryDevelopRequestSchema)
  const batchIdx = Math.max(0, params.scopeBatchIndex ?? 0);
  const totalBatches = Math.max(1, Math.ceil(segmentScopedSections.length / 10));
  const safeBatchIdx = Math.min(batchIdx, totalBatches - 1);
  const selectedSections = segmentScopedSections.slice(
    safeBatchIdx * 10,
    safeBatchIdx * 10 + 10
  );

  const entities = projection
    ? projection.permittedEntities
    : project.snapshot.entities.filter((e) => e.category !== 'scene');
  const storyBible = projection
    ? projection.permittedStoryBible
    : Object.fromEntries(
        Object.entries(project.snapshot.storyBible)
          .filter(([, f]) => f.value.trim())
          .map(([k, f]) => [k, f.value.trim().slice(0, 600)])
      );

  const hardLocks = (project.narrative?.creativeLocks ?? [])
    .filter((l: CreativeLock) => l.active && l.hardness === 'hard-structural')
    .slice(0, 30)
    .map((l) => ({
      targetLabel: l.targetLabel,
      lockType: l.targetKind,
      scopeLabel: l.ruleText.slice(0, 200),
    }));

  const effectiveInstruction = [
    session.customInstruction.trim(),
    targetSegment
      ? `[Expansion Segment #${targetSegment.segmentIndex + 1}: "${targetSegment.title}" · Target Word Count: ${targetSegment.targetWordCount} words · Beat Outline: ${targetSegment.beatOutline}]`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1200);

  const effectivePreservationPolicy: DevelopmentPreservationPolicy = targetSegment
    ? {
        ...session.preservationPolicy,
        targetLengthRange:
          session.preservationPolicy.targetLengthRange === 'match'
            ? 'full-expansion'
            : session.preservationPolicy.targetLengthRange,
        targetWordCount: targetSegment.targetWordCount,
      }
    : session.preservationPolicy;

  const requestPayload: StoryDevelopRequest = {
    projectId: project.id,
    baseRevision: Math.max(1, project.revision ?? 1),
    lensFamily: session.lensFamily,
    subAction: session.subAction,
    scopeKind: session.scopeKind,
    sections: selectedSections.map((s) => ({
      id: s.id,
      title: s.title || s.kind,
      kind: s.kind,
      text: s.text.slice(0, 10_000),
    })),
    ...(session.scopeKind === 'passage' && session.passageExcerpt && selectedSections[0]
      ? {
          selectedPassage: {
            sectionId: selectedSections[0].id,
            sectionTitle: selectedSections[0].title || 'Selected Passage',
            startOffset: session.passageStartOffset ?? 0,
            endOffset: session.passageEndOffset ?? session.passageExcerpt.length,
            text: session.passageExcerpt.slice(0, 8_000),
          },
        }
      : {}),
    preservationPolicy: effectivePreservationPolicy,
    hardLocks,
    customInstruction: effectiveInstruction,
    confirmedEntities: entities
      .filter((e) => !e.excluded)
      .slice(0, 30)
      .map((e) => ({
        id: e.id ?? e.name,
        name: e.name,
        summary: (e.description || '').slice(0, 360),
      })),
    confirmedStoryBible: storyBible,
    ...(targetSegment
      ? { wholeStorySegmentTitle: targetSegment.title }
      : params.wholeStorySegmentTitle
        ? { wholeStorySegmentTitle: params.wholeStorySegmentTitle }
        : {}),
    language: params.language ?? 'en',
  };

  const maxPresentationOrder =
    projection?.isReaderScoped && projection.state.readerCutoffOrder !== null
      ? Math.max(0, projection.state.readerCutoffOrder - 1)
      : undefined;

  const plannedReport = assembleOperationContext(project, {
    operationIntent: 'story-development',
    activeSectionId: selectedSections[0]?.id,
    scope:
      session.scopeKind === 'scene' || session.scopeKind === 'passage'
        ? 'scene'
        : session.scopeKind === 'whole-story'
          ? 'full'
          : 'changed',
    changedSectionIds: segmentScopedSections.map((s) => s.id),
    queryHint: effectiveInstruction,
    maxPresentationOrder,
    executionStage: 'planned',
  });

  const sentReport = transitionContextInspectorReportStage(
    plannedReport,
    'sent',
    undefined,
    {
      dispatchedSectionIds: new Set(selectedSections.map((s) => s.id)),
    }
  );

  // Remote call intentionally NOT caught & replaced with mock/local fallback (D-14).
  const response = await requestStoryDevelopment(requestPayload, params.signal);
  transitionContextInspectorReportStage(
    sentReport,
    'completed',
    response.usage?.providerInputTokens ?? response.usage?.actualPromptTokens
  );

  // Scope validation uses the active segment or batch sections
  const validationSession: StoryDevelopmentSession = {
    ...session,
    sectionIds: selectedSections.map((s) => s.id),
  };
  const validatedOps = resolveValidatedDevelopmentHunks(
    project,
    validationSession,
    response.operations,
    response.proposedProse
  );

  const batchCoveragePrefix =
    totalBatches > 1
      ? `[Scope Window ${safeBatchIdx + 1}/${totalBatches}: ${selectedSections.length} of ${segmentScopedSections.length} section(s) in scope] `
      : `[Scope: ${session.scopeKind} · ${selectedSections.length} section(s)] `;

  const primaryText =
    session.scopeKind === 'passage' && session.passageExcerpt
      ? session.passageExcerpt
      : selectedSections.map((s) => s.text).join('\n\n');

  return {
    versionId: `devver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    versionNumber: (session.versions[session.versions.length - 1]?.versionNumber ?? 0) + 1,
    lensFamily: session.lensFamily,
    subAction: session.subAction,
    executionKind: 'ai',
    providerLabel: response.usage ? `${response.usage.model}` : 'Configured AI Provider',
    beforeSnapshotExcerpt: primaryText.slice(0, 1800),
    craftAdvice: response.craftAdvice,
    hypotheses: response.hypotheses,
    sceneOutline: response.sceneOutline,
    proposedProse: response.proposedProse,
    assumptions: response.assumptions,
    operations: validatedOps,
    coverageNote: `${batchCoveragePrefix}${response.coverageNote}`.slice(0, 600),
    sourceRefs: selectedSections.map((s) => ({
      sourceId: s.id,
      label: s.title || s.kind,
      excerpt: s.text.slice(0, 240),
    })),
    editedByAuthor: false,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Converts selected & compatible hunks from a StoryDevelopmentVersion into an E3 UnifiedProposal
 * with full conflict diagnostics, lock checks, and partial hunk selection (`K1`).
 * Never stages `local-guidance` notes or incompatible hunks as manuscript prose.
 */
export function buildUnifiedProposalFromDevelopmentVersion(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  version: StoryDevelopmentVersion
): UnifiedProposal | null {
  if (version.executionKind === 'local-guidance' && !version.editedByAuthor) {
    return null;
  }
  const eligibleOps = version.operations.filter(
    (op) => op.compatible && (op.selected ?? true)
  );
  const manuscriptHunks: UnifiedManuscriptHunk[] = [];
  const modelOperations: UnifiedModelOperation[] = [];

  for (const op of eligibleOps) {
    if (op.kind === 'model') {
      modelOperations.push({
        id: op.id,
        targetType: 'entity',
        action: 'update',
        targetId: op.targetEntityName || op.id,
        targetLabel: op.targetEntityName || 'Model note',
        beforeValue: op.beforeText,
        afterValue: op.afterText,
        rationale: op.rationale,
        dependencyIds: [],
      });
      continue;
    }
    if (
      !op.sectionId ||
      op.startOffset === undefined ||
      op.endOffset === undefined
    ) {
      continue;
    }
    manuscriptHunks.push({
      id: op.id,
      sectionId: op.sectionId,
      sectionTitle: op.sectionTitle || op.sectionId,
      operation: op.kind,
      startOffset: op.startOffset,
      endOffset: op.endOffset,
      expectedText: op.beforeText,
      replacementText: op.afterText,
      rationale: op.rationale || `${version.lensFamily} (${version.subAction})`,
      dependencyIds: [],
    });
  }

  if (manuscriptHunks.length === 0 && modelOperations.length === 0) {
    return null;
  }

  return createUnifiedProposalEnvelope({
    project,
    originOperation: 'story-development',
    title: `${session.title} (v${version.versionNumber})`,
    rationale: version.craftAdvice.slice(0, 800) || `Story Development (${version.lensFamily})`,
    manuscriptHunks,
    modelOperations,
    provenance: {
      sessionId: session.id,
      sourceAnchorIds: session.sectionIds,
    },
  });
}

export function createStudioSessionFromDevelopment(
  project: CreativeProject,
  session: StoryDevelopmentSession,
  activeVersion?: StoryDevelopmentVersion
): CreativeSession {
  const scopeSections = resolveDevelopmentScopeSections(project, session);
  const resolvedSectionIds =
    scopeSections.length > 0 ? scopeSections.map((s) => s.id) : session.sectionIds;
  const created = createCreativeSession(project, {
    mode: 'focused',
    title: `Explore from Develop: ${session.title}`,
    scope: {
      kind:
        session.scopeKind === 'passage'
          ? 'passage'
          : resolvedSectionIds.length > 0
            ? 'section'
            : 'project',
      sectionIds: resolvedSectionIds,
      entityIds: session.entityId ? [session.entityId] : [],
      relationshipIds: [],
      eventIds: [],
      seedPrompt: activeVersion?.craftAdvice || session.customInstruction || session.title,
      focusSummary: `Handoff from Story Development (${session.lensFamily} · ${session.scopeKind})`,
    },
    goal: `Explore alternative story directions after working in ${session.lensFamily}`,
    customInstruction: session.customInstruction,
  });
  return created;
}
