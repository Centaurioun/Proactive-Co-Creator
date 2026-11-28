import type { CreativeProject, Entity } from '../../../shared/types.ts';
import type { ManuscriptSection, NarrativeThreadRecord } from '../../../shared/narrativeTypes.ts';
import { manuscriptSections } from '../manuscriptModel.ts';

/**
 * WP04 C2/C3 (V6) — Themes, Narrative Promises, Plot Threads, Motifs & Character Goals.
 *
 * Tracks setup -> reminders -> payoff across manuscript presentation positions.
 * Distinguishes open promises and deliberate mysteries from continuity issues.
 * Provides transparent descriptive pacing/cadence measurements — never invented quality scores.
 */

export interface ThreadTimelineStage {
  stage: 'setup' | 'reminder' | 'payoff';
  sectionId: string;
  sectionTitle: string;
  presentationOrder: number;
  excerpt?: string;
}

export interface TrackedNarrativeThread {
  record: NarrativeThreadRecord;
  stages: ThreadTimelineStage[];
  characterName?: string;
  openGapCount: number; // e.g., setup recorded but payoff missing while not marked deliberate-mystery
}

export interface DescriptiveSceneCadence {
  sectionId: string;
  sectionTitle: string;
  presentationOrder: number;
  wordCount: number;
  dialogueRatio: number; // 0..1 fraction of dialogue characters / lines
  activeThreadCount: number;
  authoredPacingNote?: string;
  pacingLabel: string; // Strictly descriptive: e.g., 'Compact scene', 'Dialogue-heavy', 'Long narrative passage'
}

export interface ThreadsAndPromisesProjection {
  threads: TrackedNarrativeThread[];
  storyBibleThemes: string[];
  storyBibleConflict: string;
  storyBiblePacing: string;
  sceneCadence: DescriptiveSceneCadence[];
  summary: {
    openPromises: number;
    paidOffOrResolved: number;
    deliberateMysteries: number;
    abandoned: number;
    themesAndMotifs: number;
  };
}

function estimateDialogueRatio(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  let quotedChars = 0;
  for (const m of trimmed.matchAll(/["“«][^"”»]{2,500}["”»]/g)) {
    quotedChars += m[0].length;
  }
  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    if (/^\s*[—–-]\s+\S/.test(line)) {
      quotedChars += line.trim().length;
    }
  }
  return Math.min(1, Number((quotedChars / Math.max(1, trimmed.length)).toFixed(2)));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function buildThreadsAndPromisesProjection(
  project: CreativeProject,
  options?: {
    allowedSectionIds?: ReadonlySet<string>;
    allowedEntityIds?: ReadonlySet<string>;
    kindFilter?: 'all' | NarrativeThreadRecord['kind'];
    statusFilter?: 'all' | NarrativeThreadRecord['status'];
  }
): ThreadsAndPromisesProjection {
  const allSections = manuscriptSections(project);
  const sectionOrderById = new Map<string, number>();
  const sectionById = new Map<string, ManuscriptSection>();
  allSections.forEach((sec, idx) => {
    sectionOrderById.set(sec.id, idx + 1);
    sectionById.set(sec.id, sec);
  });

  const entitiesById = new Map<string, Entity>();
  for (const entity of project.snapshot.entities) {
    if (entity.id) entitiesById.set(entity.id, entity);
  }

  const rawThreads = project.narrative?.narrativeThreads ?? [];
  const filteredRawThreads = rawThreads.filter((thread) => {
    if (options?.kindFilter && options.kindFilter !== 'all' && thread.kind !== options.kindFilter) {
      return false;
    }
    if (options?.statusFilter && options.statusFilter !== 'all' && thread.status !== options.statusFilter) {
      return false;
    }
    if (options?.allowedEntityIds && thread.characterEntityId && !options.allowedEntityIds.has(thread.characterEntityId)) {
      return false;
    }
    if (options?.allowedSectionIds) {
      const anchors = [...thread.setupAnchors, ...thread.reminderAnchors, ...thread.payoffAnchors];
      // Conservative in Reader mode: hide threads without any permitted anchor before cutoff
      if (anchors.length === 0) return false;
      const hasPermittedAnchor = anchors.some((a) => options.allowedSectionIds!.has(a.sectionId));
      if (!hasPermittedAnchor) return false;
    }
    return true;
  });

  const threads: TrackedNarrativeThread[] = filteredRawThreads.map((record) => {
    const stages: ThreadTimelineStage[] = [];
    const pushAnchors = (
      anchors: NarrativeThreadRecord['setupAnchors'],
      stage: ThreadTimelineStage['stage']
    ) => {
      for (const anchor of anchors) {
        if (options?.allowedSectionIds && !options.allowedSectionIds.has(anchor.sectionId)) {
          continue;
        }
        const sec = sectionById.get(anchor.sectionId);
        const order = sectionOrderById.get(anchor.sectionId) ?? 0;
        if (!sec) continue;
        stages.push({
          stage,
          sectionId: anchor.sectionId,
          sectionTitle: sec.title || `Untitled ${sec.kind}`,
          presentationOrder: order,
          excerpt: anchor.excerpt,
        });
      }
    };
    pushAnchors(record.setupAnchors, 'setup');
    pushAnchors(record.reminderAnchors, 'reminder');
    pushAnchors(record.payoffAnchors, 'payoff');
    stages.sort((a, b) => a.presentationOrder - b.presentationOrder);

    const hasPayoff = stages.some((s) => s.stage === 'payoff');
    const openGapCount =
      record.status !== 'deliberate-mystery' &&
      record.status !== 'resolved' &&
      record.status !== 'paid-off' &&
      record.status !== 'abandoned' &&
      !hasPayoff
        ? 1
        : 0;

    return {
      record,
      stages,
      characterName: record.characterEntityId
        ? entitiesById.get(record.characterEntityId)?.name
        : undefined,
      openGapCount,
    };
  });

  const visibleSections = options?.allowedSectionIds
    ? allSections.filter((s) => options.allowedSectionIds!.has(s.id))
    : allSections;

  const sceneCadence: DescriptiveSceneCadence[] = visibleSections.map((section, idx) => {
    const wordCount = countWords(section.text);
    const dialogueRatio = estimateDialogueRatio(section.text);
    const activeThreadCount = threads.filter((t) =>
      t.stages.some((s) => s.sectionId === section.id)
    ).length;

    let pacingLabel = 'Balanced passage';
    if (wordCount === 0) pacingLabel = 'Empty / unpopulated scene';
    else if (wordCount < 180) pacingLabel = 'Short beat';
    else if (dialogueRatio >= 0.45) pacingLabel = 'Dialogue-dense scene';
    else if (wordCount >= 1200) pacingLabel = 'Extended narrative scene';

    return {
      sectionId: section.id,
      sectionTitle: section.title || `Untitled ${section.kind}`,
      presentationOrder: sectionOrderById.get(section.id) ?? idx + 1,
      wordCount,
      dialogueRatio,
      activeThreadCount,
      authoredPacingNote: section.purpose?.trim() || undefined,
      pacingLabel,
    };
  });

  const themesRaw = project.snapshot.storyBible.themes?.value ?? '';
  const storyBibleThemes = themesRaw
    .split(/[,\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    threads,
    storyBibleThemes,
    storyBibleConflict: project.snapshot.storyBible.centralConflict?.value?.trim() ?? '',
    storyBiblePacing: project.snapshot.storyBible.pacing?.value?.trim() ?? '',
    sceneCadence,
    summary: {
      openPromises: threads.filter(
        (t) =>
          (t.record.kind === 'promise' || t.record.kind === 'thread' || t.record.kind === 'goal') &&
          (t.record.status === 'open' || t.record.status === 'escalated')
      ).length,
      paidOffOrResolved: threads.filter(
        (t) => t.record.status === 'paid-off' || t.record.status === 'resolved'
      ).length,
      deliberateMysteries: threads.filter((t) => t.record.status === 'deliberate-mystery').length,
      abandoned: threads.filter((t) => t.record.status === 'abandoned').length,
      themesAndMotifs: threads.filter(
        (t) => t.record.kind === 'theme' || t.record.kind === 'motif'
      ).length,
    },
  };
}
