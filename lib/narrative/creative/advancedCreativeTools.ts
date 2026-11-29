import type { CreativeProject, Entity } from '../../../shared/types.ts';
import type { UnifiedManuscriptHunk, UnifiedModelOperation, UnifiedProposal } from '../../../shared/unifiedProposalTypes.ts';
import {
  connectionHypothesisRecordSchema,
  foreshadowingPlanRecordSchema,
  mysteryBoardItemSchema,
  storySeedRecordSchema,
  type ConnectionHypothesisRecord,
  type ConnectionLinkCategory,
  type ForeshadowingPlanRecord,
  type MysteryBoardItem,
  type StorySeedRecord,
  type TensionBeatAnnotation,
  type TensionQualitativeLevel,
} from '../../../shared/storyLabTypes.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { createUnifiedProposalEnvelope } from '../proposals/unifiedProposalEngine.ts';
import { normalizeUnicodeText } from '../memory/textNormalization.ts';

/**
 * PCC-EV-WP05 D2 & D3 — Advanced Creative Exploration Tools (Pure Deterministic Engines):
 * - Connection Discovery (multi-select seemingly unrelated story elements -> labeled hypotheses)
 * - Story Seeds (bounded underused-detail scan with explicit coverage disclosure)
 * - Foreshadowing Architect (forward from clue / reverse from ending or twist)
 * - Mystery Builder (suspects, motives, clues, red herrings, reveal timing reusing WP04 threads/epistemics)
 * - Character Intelligence / Hidden Motivation & Perspective Switcher (analytical, NO roleplay interview)
 * - What Happens Next / Crossroads, Theme Weaver, Narrative Tension Map (measured/qualitative only — ZERO quality scores),
 *   and Creative Cross-Pollination (explicitly labeled Fictional Inspiration / Unverified Reference).
 */

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface SelectableStoryElement {
  id: string;
  kind: 'entity' | 'section' | 'relationship' | 'thread';
  label: string;
  subtitle: string;
  excerpt: string;
}

export function listSelectableStoryElements(project: CreativeProject): SelectableStoryElement[] {
  const items: SelectableStoryElement[] = [];

  for (const entity of project.snapshot.entities ?? []) {
    if (entity.excluded || entity.category === 'scene') continue;
    items.push({
      id: entity.id ?? entity.name,
      kind: 'entity',
      label: entity.name,
      subtitle: `${entity.category ?? 'character'}${entity.description ? ` · ${entity.description.slice(0, 60)}` : ''}`,
      excerpt: entity.description || entity.name,
    });
  }

  for (const sec of manuscriptSections(project)) {
    items.push({
      id: sec.id,
      kind: 'section',
      label: sec.title || `Untitled ${sec.kind}`,
      subtitle: `${sec.kind} · ${(sec.text.match(/\S+/gu) ?? []).length} words`,
      excerpt: sec.text.slice(0, 180),
    });
  }

  for (const rel of project.snapshot.relationships ?? []) {
    items.push({
      id: rel.id ?? `${rel.source}__${rel.target}`,
      kind: 'relationship',
      label: `${rel.source} → ${rel.target} (${rel.label})`,
      subtitle: 'relationship',
      excerpt: rel.evidenceExcerpt || `${rel.source} ${rel.label} ${rel.target}`,
    });
  }

  for (const thread of project.narrative?.narrativeThreads ?? []) {
    items.push({
      id: thread.id,
      kind: 'thread',
      label: thread.title,
      subtitle: `thread · ${thread.kind} · ${thread.status}`,
      excerpt: thread.description || thread.title,
    });
  }

  return items;
}

/**
 * Connection Discovery (`CE-07.2`):
 * Takes 2+ author-selected story elements and produces grounded structural hypotheses across
 * causal, temporal, psychological, scientific, mystical, or symbolic bridges.
 * Output is strictly labeled `epistemicLabel: 'hypothesis'` until staged and applied via E3.
 */
export function discoverLocalConnections(
  project: CreativeProject,
  selectedTargetIds: string[],
  preferredCategories?: ConnectionLinkCategory[]
): ConnectionHypothesisRecord[] {
  const allElements = listSelectableStoryElements(project);
  const selected = allElements.filter((el) => selectedTargetIds.includes(el.id));
  if (selected.length < 2) return [];

  const sections = manuscriptSections(project);
  const now = new Date().toISOString();
  const categories: ConnectionLinkCategory[] =
    preferredCategories && preferredCategories.length > 0
      ? preferredCategories
      : ['causal', 'temporal', 'psychological', 'symbolic'];

  const labels = selected.map((s) => s.label);
  const ids = selected.map((s) => s.id);

  // Detect shared scenes or time/numeric tokens across selected items
  const sharedTokens: string[] = [];
  const tokenSets = selected.map((el) => {
    const raw = `${el.label} ${el.excerpt}`;
    const matches = raw.match(/\b(?:\d{1,2}:\d{2}|\d{4}|[\p{L}]{5,})\b/gu) ?? [];
    return new Set(matches.map((m) => normalizeUnicodeText(m)));
  });

  if (tokenSets.length >= 2) {
    for (const token of tokenSets[0]) {
      if (tokenSets.slice(1).some((s) => s.has(token))) {
        sharedTokens.push(token);
      }
    }
  }

  // Also check if two selected elements appear in distinct scenes (distant chapter link)
  const mentionedSceneIndices = selected.map((el) => {
    const norm = normalizeUnicodeText(el.label);
    return sections
      .map((s, idx) => ({ id: s.id, idx, title: s.title, text: s.text }))
      .filter((s) => s.id === el.id || (norm.length >= 3 && normalizeUnicodeText(s.text).includes(norm)));
  });

  const sourceRefs = Array.from(
    new Set([
      ...ids,
      ...mentionedSceneIndices.flat().map((s) => s.id),
    ])
  ).slice(0, 10);

  const primary = labels[0];
  const secondary = labels[1];
  const extras = labels.slice(2).join(', ');
  const pairLabel = extras ? `${primary}, ${secondary}, and ${extras}` : `${primary} & ${secondary}`;
  const bridgeNote =
    sharedTokens.length > 0
      ? `Shared textual resonance detected (${sharedTokens.slice(0, 3).join(', ')}).`
      : 'No explicit canonical edge links these elements yet — strong opportunity for a deliberate reveal.';

  return categories.slice(0, 4).map((category) => {
    let title: string;
    let explanation: string;
    switch (category) {
      case 'causal':
        title = `Causal Trigger: ${primary} sets ${secondary} in motion`;
        explanation = `Hypothesis: An unseen consequence tied to "${primary}" directly precipitates or constrains "${secondary}". ${bridgeNote} Staging this link adds a traceable setup without altering existing prose until reviewed.`;
        break;
      case 'temporal':
        title = `Temporal Echo: ${pairLabel} share a synchronized moment`;
        explanation = `Hypothesis: "${primary}" and "${secondary}" occur at the exact same story-world timestamp or mark parallel turning points across chapters. ${bridgeNote}`;
        break;
      case 'psychological':
        title = `Hidden Motive Bridge: ${primary} explains the emotional stake behind ${secondary}`;
        explanation = `Hypothesis: A character's reaction to "${secondary}" is secretly shaped by guilt, memory, or loyalty rooted in "${primary}". ${bridgeNote}`;
        break;
      case 'scientific':
        title = `Mechanistic Link: ${primary} and ${secondary} obey the same physical/technical system`;
        explanation = `Hypothesis (Fictional Speculation): A single apparatus, signal protocol, or environmental rule accounts for both "${primary}" and "${secondary}". ${bridgeNote}`;
        break;
      case 'mystical':
        title = `Mythic / Uncanny Resonance: ${pairLabel} mirror an older pattern`;
        explanation = `Hypothesis (Fictional Speculation): Treat "${primary}" and "${secondary}" as twin manifestations of an unresolved omen or world rule. ${bridgeNote}`;
        break;
      case 'symbolic':
      default:
        title = `Symbolic Mirror: ${primary} foreshadows the emotional meaning of ${secondary}`;
        explanation = `Hypothesis: Keep "${primary}" and "${secondary}" causally independent on the surface while echoing sensory imagery so the reader senses thematic unity. ${bridgeNote}`;
        break;
    }

    return connectionHypothesisRecordSchema.parse({
      id: makeId('conn'),
      selectedTargetIds: ids,
      selectedTargetLabels: labels,
      linkCategory: category,
      title: title.slice(0, 240),
      explanation: explanation.slice(0, 2000),
      sourceRefs,
      epistemicLabel: 'hypothesis',
      status: 'draft',
      createdAt: now,
    });
  });
}

export function buildConnectionHypothesisProposal(
  project: CreativeProject,
  hypothesis: ConnectionHypothesisRecord
): UnifiedProposal {
  const entities = project.snapshot.entities ?? [];
  const matchedEntities = hypothesis.selectedTargetIds
    .map((id) => entities.find((e) => e.id === id || e.name === id))
    .filter((e): e is Entity => Boolean(e && !e.excluded));

  const modelOperations: UnifiedModelOperation[] = [];
  if (matchedEntities.length >= 2) {
    modelOperations.push({
      id: `mop_conn_${hypothesis.id}`,
      targetType: 'relationship',
      action: 'create',
      targetId: `rel_${hypothesis.id}`,
      targetLabel: `${matchedEntities[0].name} → ${matchedEntities[1].name}`,
      sourceEntityId: matchedEntities[0].id ?? matchedEntities[0].name,
      targetEntityId: matchedEntities[1].id ?? matchedEntities[1].name,
      relationshipType: `${hypothesis.linkCategory} link`,
      beforeValue: '',
      afterValue: `${hypothesis.linkCategory}: ${hypothesis.title.slice(0, 120)}`,
      rationale: hypothesis.explanation,
      dependencyIds: [],
    });
  } else {
    const existingContinuity = project.snapshot.storyBible.continuityRules?.value ?? '';
    const nextContinuity = existingContinuity
      ? `${existingContinuity}\n- [${hypothesis.linkCategory}] ${hypothesis.title}`
      : `- [${hypothesis.linkCategory}] ${hypothesis.title}`;
    modelOperations.push({
      id: `mop_conn_sb_${hypothesis.id}`,
      targetType: 'story_bible',
      action: 'update',
      targetId: 'continuityRules',
      targetLabel: 'Story Bible: continuityRules',
      field: 'continuityRules',
      beforeValue: existingContinuity,
      afterValue: nextContinuity,
      rationale: hypothesis.explanation,
      dependencyIds: [],
    });
  }

  return createUnifiedProposalEnvelope({
    project,
    originOperation: 'creative-session',
    title: `Connection Hypothesis: ${hypothesis.title.slice(0, 90)}`,
    rationale: hypothesis.explanation,
    manuscriptHunks: [],
    modelOperations,
    speculativeImpacts: [
      {
        id: `spec_conn_${hypothesis.id}`,
        targetLabel: hypothesis.selectedTargetLabels.join(' + '),
        targetKind: 'continuity',
        summary: `New ${hypothesis.linkCategory} link may invite a subtle callback scene between connected chapters.`,
        epistemicKind: 'speculative-ripple',
      },
    ],
  });
}

/**
 * Story Seeds (`CE-07.3`):
 * Scans the manuscript sections and entities for underused details, objects, timestamps,
 * or single-mention motifs, explicitly reporting exact scan coverage.
 */
export function scanLocalStorySeeds(project: CreativeProject): {
  seeds: StorySeedRecord[];
  coverageScope: string;
} {
  const sections = manuscriptSections(project);
  const totalWords = sections.reduce(
    (sum, s) => sum + (s.text.match(/\S+/gu)?.length ?? 0),
    0
  );
  const coverageScope = `Scanned ${sections.length} of ${sections.length} manuscript section(s) (${totalWords} words) and ${(project.snapshot.entities ?? []).filter((e) => !e.excluded).length} active entities.`;
  const now = new Date().toISOString();
  const seeds: StorySeedRecord[] = [];
  const seenLabels = new Set<string>();

  // 1. Entities that appear in only 0 or 1 section (underused characters/objects/locations)
  for (const entity of project.snapshot.entities ?? []) {
    if (entity.excluded || entity.category === 'scene') continue;
    const normName = normalizeUnicodeText(entity.name);
    if (normName.length < 2) continue;
    const matchedSections = sections.filter((s) =>
      normalizeUnicodeText(s.text).includes(normName)
    );
    if (matchedSections.length === 1) {
      const sec = matchedSections[0];
      const idx = normalizeUnicodeText(sec.text).indexOf(normName);
      const excerpt = sec.text.slice(Math.max(0, idx - 40), Math.min(sec.text.length, idx + 120)).trim();
      seenLabels.add(normName);
      seeds.push(
        storySeedRecordSchema.parse({
          id: makeId('seed'),
          sectionId: sec.id,
          sectionTitle: sec.title || 'Untitled Scene',
          excerpt: excerpt || sec.text.slice(0, 140),
          detailLabel: `${entity.name} (${entity.category ?? 'element'})`,
          reason: `Mentioned in only 1 section ("${sec.title || sec.id}") with no later callback yet.`,
          coverageScope,
          status: 'open',
          createdAt: now,
        })
      );
    }
  }

  // 2. Distinctive timestamps (e.g., 03:17), quoted clues, or rare capitalized multi-word motifs appearing only once
  const detailRegex = /(?:\b\d{1,2}:\d{2}\b|"[^"]{4,48}"|«[^»]{4,48}»|\b(?:watch|clock|saat|radio|radyo|signal|sinyal|key|anahtar|letter|mektup|diary|günlük|map|harita|seal|mühür|astrolabe|compass|pusula)\b)/giu;
  const fullNormalized = sections.map((s) => ({
    section: s,
    matches: Array.from(s.text.matchAll(detailRegex)).map((m) => ({
      token: m[0],
      index: m.index ?? 0,
    })),
  }));

  const tokenCount = new Map<string, number>();
  for (const entry of fullNormalized) {
    for (const m of entry.matches) {
      const k = normalizeUnicodeText(m.token);
      tokenCount.set(k, (tokenCount.get(k) ?? 0) + 1);
    }
  }

  for (const entry of fullNormalized) {
    for (const m of entry.matches) {
      const k = normalizeUnicodeText(m.token);
      if ((tokenCount.get(k) ?? 0) === 1 && !seenLabels.has(k) && seeds.length < 10) {
        seenLabels.add(k);
        const start = Math.max(0, m.index - 45);
        const end = Math.min(entry.section.text.length, m.index + m.token.length + 75);
        seeds.push(
          storySeedRecordSchema.parse({
            id: makeId('seed'),
            sectionId: entry.section.id,
            sectionTitle: entry.section.title || 'Untitled Scene',
            excerpt: entry.section.text.slice(start, end).trim(),
            detailLabel: m.token,
            reason: `Concrete detail "${m.token}" appears once in "${entry.section.title || entry.section.id}" and is currently an untapped Story Seed.`,
            coverageScope,
            status: 'open',
            createdAt: now,
          })
        );
      }
    }
  }

  return { seeds, coverageScope };
}

export function setStorySeedStatus(
  seeds: readonly StorySeedRecord[],
  seedId: string,
  status: StorySeedRecord['status']
): StorySeedRecord[] {
  return seeds.map((s) => (s.id === seedId ? { ...s, status } : s));
}

/**
 * Foreshadowing Architect (`CE-07.4`, `C-04`):
 * Supports BOTH forward planning (starting from an existing clue/seed) and reverse planning
 * (starting from a planned twist or ending and working backward to setup, reminder, misdirection, payoff).
 */
export function buildForeshadowingPlan(
  project: CreativeProject,
  input: {
    direction: 'forward-from-clue' | 'reverse-from-ending';
    anchorLabel: string;
    setupSectionId?: string;
    payoffSectionId?: string;
    linkedThreadId?: string;
  }
): ForeshadowingPlanRecord {
  const sections = manuscriptSections(project);
  const firstSection =
    sections.find((s) => s.id === input.setupSectionId) ?? sections[0];
  const lastSection =
    sections.find((s) => s.id === input.payoffSectionId) ??
    sections[Math.max(0, sections.length - 1)];
  const midSection =
    sections.length >= 3 ? sections[Math.floor(sections.length / 2)] : firstSection;

  const anchor = input.anchorLabel.trim() || 'Key Climax Clue';
  const now = new Date().toISOString();

  if (input.direction === 'forward-from-clue') {
    return foreshadowingPlanRecordSchema.parse({
      id: makeId('fplan'),
      direction: 'forward-from-clue',
      anchorLabel: anchor,
      setupStep: `Plant "${anchor}" casually inside "${firstSection?.title || 'Opening Scene'}" as an ordinary sensory or logistical detail.`,
      reminderSteps: [
        `Midpoint callback in "${midSection?.title || 'Middle Scene'}": let a secondary character react to "${anchor}" without explaining why.`,
        `Pre-climax echo: pair "${anchor}" with a contrasting assumption to raise reader curiosity.`,
      ],
      misdirectionStep: `Frame "${anchor}" initially as a minor habit or coincidence so the reader registers it without guessing the true cause.`,
      payoffStep: `Pay off "${anchor}" in "${lastSection?.title || 'Climax Scene'}" as the decisive turning point that reframes earlier scenes.`,
      linkedThreadId: input.linkedThreadId,
      status: 'draft',
      createdAt: now,
    });
  }

  return foreshadowingPlanRecordSchema.parse({
    id: makeId('fplan'),
    direction: 'reverse-from-ending',
    anchorLabel: anchor,
    setupStep: `Backward-planted Setup in "${firstSection?.title || 'Opening Scene'}": introduce the physical prerequisite needed for "${anchor}" to feel earned.`,
    reminderSteps: [
      `Midpoint Reinforcement in "${midSection?.title || 'Middle Scene'}": show the rule or flaw behind "${anchor}" operating at smaller scale.`,
      `Pre-Reveal Clue: leave one verifiable discrepancy that points directly back to "${anchor}" upon rereading.`,
    ],
    misdirectionStep: `Provide a plausible surface explanation before "${lastSection?.title || 'Final Scene'}" so "${anchor}" surprises without cheating the reader.`,
    payoffStep: `Target Twist / Ending in "${lastSection?.title || 'Final Scene'}": "${anchor}" resolves the planted chain cleanly.`,
    linkedThreadId: input.linkedThreadId,
    status: 'draft',
    createdAt: now,
  });
}

export function stageForeshadowingPlanAsProposal(
  project: CreativeProject,
  plan: ForeshadowingPlanRecord
): UnifiedProposal {
  const sections = manuscriptSections(project);
  const firstSec = sections[0];
  const existingContinuity = project.snapshot.storyBible.continuityRules?.value ?? '';
  const planNote = `[Foreshadowing · ${plan.direction}] ${plan.anchorLabel}: Setup -> ${plan.setupStep} | Payoff -> ${plan.payoffStep}`;
  const nextContinuity = existingContinuity ? `${existingContinuity}\n${planNote}` : planNote;

  const modelOperations: UnifiedModelOperation[] = [
    {
      id: `mop_fplan_${plan.id}`,
      targetType: 'story_bible',
      action: 'update',
      targetId: 'continuityRules',
      targetLabel: 'Story Bible: continuityRules',
      field: 'continuityRules',
      beforeValue: existingContinuity,
      afterValue: nextContinuity,
      rationale: `Record ${plan.direction} foreshadowing architecture for "${plan.anchorLabel}".`,
      dependencyIds: [],
    },
  ];

  const manuscriptHunks: UnifiedManuscriptHunk[] = firstSec
    ? [
        {
          id: `hunk_fplan_${plan.id}`,
          sectionId: firstSec.id,
          sectionTitle: firstSec.title || 'Opening Scene',
          operation: 'insert',
          startOffset: firstSec.text.length,
          endOffset: firstSec.text.length,
          expectedText: '',
          replacementText: `\n\n[Foreshadowing Setup — ${plan.anchorLabel}: ${plan.setupStep}]`,
          rationale: `Optional staged setup beat for "${plan.anchorLabel}" (edit or unselect before applying).`,
          dependencyIds: [],
        },
      ]
    : [];

  return createUnifiedProposalEnvelope({
    project,
    originOperation: 'creative-session',
    title: `Foreshadowing Plan: ${plan.anchorLabel.slice(0, 80)}`,
    rationale: `${plan.direction === 'reverse-from-ending' ? 'Reverse-engineered from ending/twist' : 'Forward-planned from clue'}: ${plan.payoffStep}`,
    manuscriptHunks,
    modelOperations,
  });
}

/**
 * Mystery Builder (`CE-07.5`):
 * Combines existing WP04 mystery/foreshadowing/question threads & epistemic assertions
 * with author-maintained Mystery Board items (suspects, motives, clues, red herrings, reveal windows).
 */
export function buildMysteryBoardSnapshot(project: CreativeProject): {
  items: MysteryBoardItem[];
  linkedThreadCount: number;
  unansweredMysteryThreads: Array<{ id: string; title: string; status: string }>;
  clueHolders: Array<{ holderName: string; statement: string; epistemicState: string }>;
} {
  const items = project.narrative?.mysteryBoard ?? [];
  const mysteryThreads = (project.narrative?.narrativeThreads ?? []).filter(
    (t) => t.kind === 'promise' || t.kind === 'thread' || t.status === 'deliberate-mystery'
  );
  const unansweredMysteryThreads = mysteryThreads
    .filter((t) => t.status !== 'resolved' && t.status !== 'paid-off' && t.status !== 'abandoned')
    .map((t) => ({ id: t.id, title: t.title, status: t.status }));

  const clueHolders = (project.narrative?.epistemicAssertions ?? [])
    .slice(0, 12)
    .map((a) => ({
      holderName: a.holderName,
      statement: a.claimText || a.claimLabel,
      epistemicState: a.state,
    }));

  return {
    items,
    linkedThreadCount: mysteryThreads.length,
    unansweredMysteryThreads,
    clueHolders,
  };
}

export function createMysteryBoardItem(input: {
  kind: MysteryBoardItem['kind'];
  label: string;
  detail?: string;
  linkedEntityId?: string;
  linkedSectionId?: string;
  linkedThreadId?: string;
  revealTiming?: string;
}): MysteryBoardItem {
  return mysteryBoardItemSchema.parse({
    id: makeId('myst'),
    kind: input.kind,
    label: input.label.trim().slice(0, 200) || 'Mystery Item',
    detail: (input.detail ?? '').trim().slice(0, 1000),
    linkedEntityId: input.linkedEntityId || undefined,
    linkedSectionId: input.linkedSectionId || undefined,
    linkedThreadId: input.linkedThreadId || undefined,
    revealTiming: input.revealTiming?.trim() || 'Unscheduled',
    createdAt: new Date().toISOString(),
  });
}

/**
 * Character Intelligence / Hidden Motivation & Perspective Switcher (`CE-07.8/10/11`):
 * Strictly analytical character viewpoint and hidden motivation profile grounded in canon &
 * WP04 epistemic assertions. Explicitly NOT a fictional live-roleplay Character Interview (`CE-07.9` deferred).
 */
export interface CharacterPerspectiveAnalysis {
  entityId: string;
  entityName: string;
  category: string;
  knownFactsHeld: string[];
  blindSpotsOrFalseBeliefs: string[];
  sceneAppearances: Array<{ sectionId: string; sectionTitle: string }>;
  relationships: Array<{ otherName: string; label: string }>;
  hiddenMotivationQuestions: string[];
  perspectiveRewriteGuidance: string;
}

export function buildCharacterPerspectiveAnalysis(
  project: CreativeProject,
  entityId: string
): CharacterPerspectiveAnalysis | null {
  const entity = (project.snapshot.entities ?? []).find(
    (e) => !e.excluded && (e.id === entityId || e.name === entityId)
  );
  if (!entity) return null;

  const eid = entity.id ?? entity.name;
  const sections = manuscriptSections(project);
  const normName = normalizeUnicodeText(entity.name);
  const sceneAppearances = sections
    .filter((s) => normalizeUnicodeText(s.text).includes(normName))
    .map((s) => ({ sectionId: s.id, sectionTitle: s.title || s.id }));

  const assertions = (project.narrative?.epistemicAssertions ?? []).filter(
    (a) => a.holderId === eid || normalizeUnicodeText(a.holderName) === normName
  );
  const knownFactsHeld = assertions
    .filter((a) => a.state === 'knows' || a.state === 'suspects' || a.state === 'reported')
    .map((a) => `[${a.state}] ${a.claimText || a.claimLabel}`);
  const blindSpotsOrFalseBeliefs = assertions
    .filter(
      (a) =>
        a.state === 'explicit-nonknowledge' ||
        a.state === 'unrecorded' ||
        a.state === 'believes'
    )
    .map((a) => `[${a.state}] ${a.claimText || a.claimLabel}`);

  const relationships = (project.snapshot.relationships ?? [])
    .filter(
      (r) =>
        r.sourceId === eid ||
        r.targetId === eid ||
        normalizeUnicodeText(r.source) === normName ||
        normalizeUnicodeText(r.target) === normName
    )
    .map((r) => ({
      otherName:
        normalizeUnicodeText(r.source) === normName ? r.target : r.source,
      label: r.label,
    }));

  const attrs = (entity.attributes ?? [])
    .map((a) => `${a.name}: ${a.confirmedValue ?? a.value?.[0]?.name ?? ''}`)
    .filter((s) => !s.endsWith(': '));

  return {
    entityId: eid,
    entityName: entity.name,
    category: entity.category ?? 'character',
    knownFactsHeld,
    blindSpotsOrFalseBeliefs,
    sceneAppearances,
    relationships,
    hiddenMotivationQuestions: [
      `What personal cost is ${entity.name} hiding from ${relationships[0]?.otherName ?? 'other characters'}?`,
      `How do ${entity.name}'s recorded blind spots (${blindSpotsOrFalseBeliefs.length} tracked) distort their interpretation of the current conflict?`,
      `Which confirmed trait (${attrs[0] ?? 'core flaw'}) could make ${entity.name} act against their own stated goal?`,
    ],
    perspectiveRewriteGuidance: `Filter scene details strictly through what ${entity.name} has witnessed (${sceneAppearances.length} scene(s), ${knownFactsHeld.length} tracked knowledge states) and withhold facts listed under blind spots.`,
  };
}

/**
 * Narrative Tension Map (`CE-07.19`):
 * Strictly combines measured textual structure (word count, dialogue ratio, conflict cue density)
 * with author-selected qualitative tension levels (`calm` / `rising` / `tense` / `climax` / `aftermath`).
 * Explicitly NEVER invents arbitrary artistic quality scores!
 */
export interface NarrativeTensionRow {
  sectionId: string;
  sectionTitle: string;
  presentationOrder: number;
  measuredWordCount: number;
  dialogueRatioPct: number;
  conflictSignalCount: number;
  tensionLevel: TensionQualitativeLevel;
  authorNote: string;
  isAuthorAnnotated: boolean;
}

const CONFLICT_SIGNAL_RE =
  /(?<![\p{L}\p{N}])(?:danger|threat|secret|betray|gun|knife|blood|lie|lied|warning|signal|stop|run|scream|trap|fear|shadow|alarm|tehlike|sır|ihanet|yalan|uyarı|sinyal|korku|tuzak|çığlık|kan|kaç)(?![\p{L}\p{N}])/giu;

export function computeNarrativeTensionMap(project: CreativeProject): NarrativeTensionRow[] {
  const sections = manuscriptSections(project);
  const annotationBySection = new Map<string, TensionBeatAnnotation>(
    (project.narrative?.tensionAnnotations ?? []).map((a) => [a.sectionId, a])
  );

  return sections.map((sec, idx) => {
    const words = sec.text.match(/\S+/gu) ?? [];
    const wordCount = words.length;
    const quotedChars = (sec.text.match(/["“«][^"”»]*["”»]/gu) ?? []).reduce(
      (sum, q) => sum + q.length,
      0
    );
    const dialogueRatioPct =
      sec.text.length > 0 ? Math.min(100, Math.round((quotedChars / sec.text.length) * 100)) : 0;
    const conflictSignalCount = (sec.text.match(CONFLICT_SIGNAL_RE) ?? []).length;

    const existing = annotationBySection.get(sec.id);
    const inferredQualitative: TensionQualitativeLevel =
      conflictSignalCount >= 4
        ? 'climax'
        : conflictSignalCount >= 2
          ? 'tense'
          : dialogueRatioPct >= 35 || conflictSignalCount >= 1
            ? 'rising'
            : idx === sections.length - 1 && sections.length > 1
              ? 'aftermath'
              : 'calm';

    return {
      sectionId: sec.id,
      sectionTitle: sec.title || `Scene ${idx + 1}`,
      presentationOrder: idx + 1,
      measuredWordCount: wordCount,
      dialogueRatioPct,
      conflictSignalCount,
      tensionLevel: existing?.tensionLevel ?? inferredQualitative,
      authorNote: existing?.authorNote ?? '',
      isAuthorAnnotated: Boolean(existing),
    };
  });
}

export interface ThemeWeaverInsight {
  themeLabel: string;
  sectionCoverage: Array<{ sectionId: string; sectionTitle: string; matched: boolean }>;
  unthreadedSectionCount: number;
  suggestion: string;
}

export function buildThemeWeaverAnalysis(project: CreativeProject): ThemeWeaverInsight[] {
  const rawThemes = project.snapshot.storyBible.themes?.value ?? '';
  const themeTokens = rawThemes
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 6);

  const effectiveThemes = themeTokens.length > 0 ? themeTokens : ['Trust & Secrecy', 'Time & Memory'];
  const sections = manuscriptSections(project);

  return effectiveThemes.map((themeLabel) => {
    const keywords = themeLabel
      .split(/\s+/)
      .map((w) => normalizeUnicodeText(w))
      .filter((w) => w.length >= 3);

    const sectionCoverage = sections.map((sec) => {
      const normText = normalizeUnicodeText(`${sec.title} ${sec.text}`);
      const matched = keywords.some((kw) => normText.includes(kw));
      return {
        sectionId: sec.id,
        sectionTitle: sec.title || sec.id,
        matched,
      };
    });

    const unthreadedSectionCount = sectionCoverage.filter((c) => !c.matched).length;
    return {
      themeLabel,
      sectionCoverage,
      unthreadedSectionCount,
      suggestion:
        unthreadedSectionCount > 0
          ? `Echo "${themeLabel}" indirectly through a physical object or dialogue pause in ${unthreadedSectionCount} currently unthreaded scene(s).`
          : `"${themeLabel}" already resonates across all ${sections.length} scene(s); test a counterpoint beat to avoid repetition.`,
    };
  });
}

export interface CrossPollinationSeed {
  id: string;
  domain: 'science' | 'mythology' | 'psychology' | 'history';
  title: string;
  fictionalInspirationPrompt: string;
  epistemicDisclaimer: 'Fictional Inspiration / Unverified Reference — Not Factual Verification';
}

export function buildCrossPollinationSeeds(
  domain: CrossPollinationSeed['domain'],
  storyFocus: string
): CrossPollinationSeed[] {
  const focus = storyFocus.trim() || 'your central conflict';
  const disclaimer = 'Fictional Inspiration / Unverified Reference — Not Factual Verification' as const;

  const bank: Record<CrossPollinationSeed['domain'], Array<{ title: string; prompt: string }>> = {
    science: [
      {
        title: 'Phase-Locking & Delayed Echo',
        prompt: `Use the metaphor of a delayed signal or harmonic drift to mirror how "${focus}" surfaces after a long silence.`,
      },
      {
        title: 'Observer Effect',
        prompt: `Structure a scene around "${focus}" where the very act of investigating alters what the witness remembers or reveals.`,
      },
    ],
    mythology: [
      {
        title: 'The Threshold Guardian',
        prompt: `Cast an ordinary intermediary around "${focus}" as a quiet gatekeeper who demands an emotional toll before granting passage.`,
      },
      {
        title: 'The Broken Oath Token',
        prompt: `Bind "${focus}" to a split physical token whose missing half forces an unwanted reunion.`,
      },
    ],
    psychology: [
      {
        title: 'Motivated Blindness',
        prompt: `Show how a character confronting "${focus}" misreads an obvious clue because accepting it would shatter their self-image.`,
      },
      {
        title: 'Sunk-Cost Loyalty',
        prompt: `Escalate "${focus}" by having an ally double down on a flawed secret rather than admit an early mistake.`,
      },
    ],
    history: [
      {
        title: 'Palimpsest Archive',
        prompt: `Layer "${focus}" like a parchment scraped and overwritten—traces of the earlier version still bleed through.`,
      },
      {
        title: 'Diplomatic Back-Channel',
        prompt: `Introduce a quiet private courier or coded ledger behind "${focus}" that contradicts the public narrative.`,
      },
    ],
  };

  return bank[domain].map((entry, idx) => ({
    id: `xpol_${domain}_${idx + 1}`,
    domain,
    title: entry.title,
    fictionalInspirationPrompt: entry.prompt,
    epistemicDisclaimer: disclaimer,
  }));
}
