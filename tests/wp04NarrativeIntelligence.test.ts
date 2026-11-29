import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSampleProject } from '../lib/canonicalModel';
import { createUndoRedoState } from '../lib/historyEngine';
import {
  narrativeBase,
  prepareManuscriptChange,
} from '../lib/narrative/manuscriptModel';
import { extractTemporalCandidates } from '../lib/narrative/intelligence/dateHelper';
import { buildDualTrackChronology } from '../lib/narrative/intelligence/chronologyEngine';
import {
  buildCausalityProjection,
  buildRelationshipMultigraph,
} from '../lib/narrative/intelligence/worldReadModels';
import { buildSpatialMindMapProjection } from '../lib/narrative/intelligence/mindMapEngine';
import { buildEpistemicMatrixProjection } from '../lib/narrative/intelligence/epistemicMatrix';
import { buildThreadsAndPromisesProjection } from '../lib/narrative/intelligence/threadTracker';
import {
  buildReaderScopedProjection,
  filterCreativeSessionsForReaderScope,
  filterQaHistoryForReaderScope,
  guardActionUnderReaderScope,
} from '../lib/narrative/readerScope';
import { createCreativeSession } from '../lib/narrative/sessions/creativeSessionEngine';
import type { CreativeProject, Entity, Relationship } from '../shared/types';
import type { ManuscriptSection, QaHistoryEntry } from '../shared/narrativeTypes';

const ROOT = path.resolve(process.cwd());

function withSections(project: CreativeProject, sections: ManuscriptSection[]): CreativeProject {
  const undo = createUndoRedoState(project.snapshot, project.revisions, project.undoHistory);
  const res = prepareManuscriptChange(project, undo, narrativeBase(project), sections);
  return res ? res.project : project;
}

function buildMultiSceneProject(): CreativeProject {
  const base = createSampleProject();
  const s1Id = 'sec-ch1';
  const s2Id = 'sec-ch2-flashback';
  const s3Id = 'sec-ch3';

  const sections: ManuscriptSection[] = [
    {
      id: s1Id,
      kind: 'scene',
      title: '1. Harbour Arrival',
      text: '14 Ağustos 1954 tarihinde Selim rıhtıma indi. Elinde mühürlü bir mektup vardı.',
      chronology: '1954-08-14',
      synopsis: 'Selim arrives at the pier with a sealed letter.',
    },
    {
      id: s2Id,
      kind: 'scene',
      title: '2. Flashback in Konya',
      text: 'Üç yıl önce, 1951 sonbaharında Nehir gizli kasayı açmıştı. Selim bunu henüz bilmiyordu.',
      chronology: '1951-10',
      synopsis: 'Nehir opens the secret safe years earlier.',
    },
    {
      id: s3Id,
      kind: 'scene',
      title: '3. Late Betrayal Reveal',
      text: 'Zeynep mahzende gizli antlaşmayı imzaladı and revealed the Crimson Seal traitor.',
      chronology: '1954-08-16',
      synopsis: 'Zeynep reveals the betrayal in the cellar.',
    },
  ];

  const entities: Entity[] = [
    {
      id: 'char-selim',
      name: 'Selim',
      category: 'character',
      presence_in_prompt: true,
      alternatives: null,
      description: 'Investigator arriving at the pier.',
      attributes: [
        { name: 'Affiliation', presence_in_prompt: true, value: [{ name: 'Harbour Guild' }], epistemicKind: 'user-authored' },
      ],
    },
    {
      id: 'char-nehir',
      name: 'Nehir',
      category: 'character',
      presence_in_prompt: true,
      alternatives: null,
      description: 'Archivist who opened the safe earlier.',
      attributes: [
        { name: 'Knowledge', presence_in_prompt: true, value: [{ name: 'Knows vault code' }], epistemicKind: 'belief' },
      ],
    },
    {
      id: 'char-zeynep',
      name: 'Zeynep',
      category: 'character',
      presence_in_prompt: true,
      alternatives: null,
      description: 'Late-introduced conspirator with the Crimson Seal.',
      attributes: [
        { name: 'True Role', presence_in_prompt: true, value: [{ name: 'Secret courier of the Crimson Seal' }], epistemicKind: 'reported' },
      ],
    },
    {
      id: 'loc-mahzen',
      name: 'Mahzen',
      category: 'location',
      presence_in_prompt: true,
      alternatives: null,
      description: 'Underground vault beneath the clocktower.',
      attributes: [],
    },
  ];

  const relationships: Relationship[] = [
    {
      id: 'rel-1',
      source: 'Selim',
      target: 'Nehir',
      sourceId: 'char-selim',
      targetId: 'char-nehir',
      label: 'trusts',
      status: 'confirmed',
    },
    {
      id: 'rel-2',
      source: 'Nehir',
      target: 'Selim',
      sourceId: 'char-nehir',
      targetId: 'char-selim',
      label: 'suspects',
      status: 'confirmed',
      epistemicKind: 'belief',
    },
    {
      id: 'rel-3',
      source: 'Selim',
      target: 'Zeynep',
      sourceId: 'char-selim',
      targetId: 'char-zeynep',
      label: 'betrayed by',
      status: 'confirmed',
    },
  ];

  const withManuscript = withSections(base, sections);

  return {
    ...withManuscript,
    revision: 7,
    snapshot: {
      ...withManuscript.snapshot,
      entities,
      relationships,
      storyBible: {
        ...withManuscript.snapshot.storyBible,
        themes: { value: 'Trust vs Secrets; Memory', status: 'confirmed', provenance: 'user-edit', updatedAt: Date.now() },
        centralConflict: { value: 'Zeynep betrays Selim over the Crimson Seal', status: 'confirmed', provenance: 'user-edit', updatedAt: Date.now() },
      },
    },
    narrative: {
      ...(withManuscript.narrative ?? {
        versions: [],
        sectionVersions: [],
        sources: [],
        claims: [],
        issues: [],
        audit: [],
      }),
      chronologyRecords: [
        {
          id: 'chr-1',
          sectionId: s1Id,
          eventLabel: 'Harbour Arrival',
          worldTimeKind: 'absolute',
          isoStart: '1954-08-14',
          displayLabel: '14 Ağustos 1954',
          precision: 'day',
          isFlashback: false,
          isFlashforward: false,
          epistemicKind: 'explicit',
          provenance: 'authored',
          confirmedByAuthor: true,
          sourceAnchors: [],
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'chr-2',
          sectionId: s2Id,
          eventLabel: 'Vault Opening Flashback',
          worldTimeKind: 'absolute',
          isoStart: '1951-10',
          displayLabel: '1951 Sonbahar',
          precision: 'month',
          isFlashback: true,
          isFlashforward: false,
          epistemicKind: 'explicit',
          provenance: 'authored',
          confirmedByAuthor: true,
          sourceAnchors: [],
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'chr-3',
          sectionId: s3Id,
          eventLabel: 'Cellar Betrayal',
          worldTimeKind: 'absolute',
          isoStart: '1954-08-16',
          displayLabel: '16 Ağustos 1954',
          precision: 'day',
          isFlashback: false,
          isFlashforward: false,
          epistemicKind: 'explicit',
          provenance: 'authored',
          confirmedByAuthor: true,
          sourceAnchors: [],
          updatedAt: new Date().toISOString(),
        },
      ],
    },
  };
}

test('UIC-03 dateHelper handles Turkish, English, ISO, relative expressions without coercing fictional calendars', () => {
  const prose = [
    '14 Ağustos 1954 sabahı yola çıktık.',
    'Üç yıl önce, on March 3, 1951, everything began.',
    'On the 12th Sun of Ashfall in Year 412 of the Brass Era, the bells tolled.',
  ].join(' ');

  const candidates = extractTemporalCandidates(prose, 'sec-1');
  assert.ok(candidates.some((c) => c.suggestedIsoStart === '1954-08-14' && c.language === 'tr'));
  assert.ok(candidates.some((c) => c.suggestedIsoStart === '1951-03-03' && c.language === 'en'));
  assert.ok(candidates.some((c) => c.isRelativePhrase && c.language === 'tr'));

  const fictionalOnly = extractTemporalCandidates('4th Moon of Emberfall, Cycle 918');
  assert.ok(fictionalOnly.every((c) => !c.suggestedIsoStart || c.suggestedKind !== 'absolute'));
});

test('C2/V4 DualTrackChronology separates presentation order vs story-world time, links flashbacks, detects cycles, and never sorts alphabetically', () => {
  const project = buildMultiSceneProject();
  const chrono = buildDualTrackChronology(project);

  // Presentation order: sec-ch1 -> sec-ch2-flashback -> sec-ch3
  assert.deepEqual(
    chrono.presentationTrack.map((n) => n.sectionId),
    ['sec-ch1', 'sec-ch2-flashback', 'sec-ch3']
  );

  // World-time order: 1951-10 (flashback) -> 1954-08-14 -> 1954-08-16
  assert.deepEqual(
    chrono.chronologicalTrack.map((n) => n.sectionId),
    ['sec-ch2-flashback', 'sec-ch1', 'sec-ch3']
  );

  // Flashback cross-link generated
  assert.ok(chrono.nonLinearLinks.some((link) => link.sectionId === 'sec-ch2-flashback' && link.kind === 'flashback'));

  // Add contradictory relative cycle (chr-3 before chr-2, while chr-2 < chr-3)
  project.narrative!.relativeTemporalEdges = [
    {
      id: 'edge-contra',
      sourceRecordId: 'chr-3',
      targetRecordId: 'chr-2',
      relation: 'before',
      evidence: 'Contradictory temporal test edge',
      epistemicKind: 'explicit',
      confirmedByAuthor: true,
      updatedAt: new Date().toISOString(),
    },
  ];
  const conflicted = buildDualTrackChronology(project);
  assert.ok(conflicted.conflicts.length >= 1);
});

test('D-16/V1-V6 World projections render >120 entities and relationships without silent 80/100 caps and compute curved multigraph offsets', () => {
  const base = createSampleProject();
  const manyEntities: Entity[] = Array.from({ length: 125 }, (_, i) => ({
    id: `ent-${i}`,
    name: `Entity ${i}`,
    category: i % 3 === 0 ? 'character' : i % 3 === 1 ? 'location' : 'object',
    presence_in_prompt: true,
    alternatives: null,
    description: `Bio ${i}`,
    attributes: [],
  }));
  const manyRels: Relationship[] = [
    ...Array.from({ length: 120 }, (_, i) => ({
      id: `rel-${i}`,
      source: `Entity ${i}`,
      target: `Entity ${(i + 1) % 125}`,
      sourceId: `ent-${i}`,
      targetId: `ent-${(i + 1) % 125}`,
      label: 'allied',
      status: 'confirmed' as const,
    })),
    {
      id: 'rel-parallel',
      source: 'Entity 0',
      target: 'Entity 1',
      sourceId: 'ent-0',
      targetId: 'ent-1',
      label: 'rivals in secret',
      status: 'confirmed',
      epistemicKind: 'belief',
    },
    {
      id: 'rel-reverse',
      source: 'Entity 1',
      target: 'Entity 0',
      sourceId: 'ent-1',
      targetId: 'ent-0',
      label: 'monitors',
      status: 'confirmed',
    },
  ];

  const bigProject: CreativeProject = {
    ...base,
    snapshot: {
      ...base.snapshot,
      entities: manyEntities,
      relationships: manyRels,
    },
  };

  const multigraph = buildRelationshipMultigraph(manyEntities, manyRels);
  assert.equal(multigraph.length, 122, 'Must preserve all 122 relationships with zero 80/100 truncation');
  const pair01 = multigraph.filter((m) => m.canonicalId === 'rel-0' || m.canonicalId === 'rel-parallel' || m.canonicalId === 'rel-reverse');
  assert.equal(pair01.length, 3);
  assert.ok(new Set(pair01.map((m) => m.curveOffset)).size === 3, 'Parallel and reverse edges receive distinct curve offsets');

  const mindMap = buildSpatialMindMapProjection(bigProject);
  const castNodes = mindMap.nodes.filter((n) => n.linkedEntityId);
  assert.equal(castNodes.length, 125, 'Mind Map must include all 125 canonical entities without truncation');
});

test('C3/V3/V5/V6 Causality cycle detection, Epistemic Matrix Reader row + false-belief contradictions, and Threads distinction', () => {
  const project = buildMultiSceneProject();
  project.narrative!.causalEdges = [
    {
      id: 'c1',
      causeId: 'section:sec-ch1',
      causeLabel: 'Harbour Arrival',
      effectId: 'section:sec-ch2-flashback',
      effectLabel: 'Vault Opening',
      relationKind: 'enables',
      epistemicKind: 'confirmed-fact',
      confirmedByAuthor: true,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'c2',
      causeId: 'section:sec-ch2-flashback',
      causeLabel: 'Vault Opening',
      effectId: 'section:sec-ch1',
      effectLabel: 'Harbour Arrival',
      relationKind: 'causes',
      epistemicKind: 'hypothesis',
      confirmedByAuthor: true,
      updatedAt: new Date().toISOString(),
    },
  ];
  const causality = buildCausalityProjection(project);
  assert.ok(causality.cycles.length >= 1, 'Causal loop should be explicitly flagged');
  assert.ok(causality.unlinkedNodes.some((n) => n.sectionId === 'sec-ch3'), 'Unlinked scenes surface in separate shelf');

  project.narrative!.claims = [
    {
      id: 'claim-canon-zeynep',
      targetId: 'sec-ch3',
      authoredText: 'Zeynep signed the Crimson Seal treaty in Scene 3',
      rationale: 'Direct scene canon event.',
      approval: 'confirmed',
      epistemicKind: 'user-authored',
      freshness: 'current',
      anchors: [],
    },
  ];
  project.narrative!.epistemicAssertions = [
    {
      id: 'ep-1',
      holderId: 'char-selim',
      holderName: 'Selim',
      claimKey: 'vault-thief',
      claimLabel: 'Konya Safe Opener',
      claimText: 'Someone opened the Konya safe in 1951',
      state: 'explicit-nonknowledge',
      asOfSectionId: 'sec-ch2-flashback',
      asOfPresentationOrder: 2,
      confirmedByAuthor: true,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'ep-2',
      holderId: 'char-selim',
      holderName: 'Selim',
      claimKey: 'zeynep-loyalty',
      claimLabel: 'Zeynep Forgery Belief',
      claimText: 'Zeynep forged the Crimson Seal treaty',
      state: 'believes',
      contradictsCanonClaimId: 'claim-canon-zeynep',
      asOfSectionId: 'sec-ch3',
      asOfPresentationOrder: 3,
      confirmedByAuthor: true,
      updatedAt: new Date().toISOString(),
    },
  ];

  // Cutoff at scene 2 hides ep-2 (order 3) from Reader Perspective and epistemic matrix!
  const matrixAt2 = buildEpistemicMatrixProjection(project, { readerCutoffOrder: 2 });
  assert.ok(matrixAt2.readerRow.isReaderRow);
  assert.equal(matrixAt2.hiddenAssertionsCount, 1);
  assert.ok(!matrixAt2.columns.some((c) => c.claimKey === 'zeynep-loyalty'));

  // Author mode (cutoff null) flags false belief vs canon
  const matrixFull = buildEpistemicMatrixProjection(project, { readerCutoffOrder: null });
  const falseBeliefCell = matrixFull.characterRows
    .find((r) => r.holderId === 'char-selim')
    ?.cellsByClaimKey['zeynep-loyalty'];
  assert.equal(falseBeliefCell?.isFalseBelief, true);

  // V6 Threads: deliberate mystery vs open promise
  project.narrative!.narrativeThreads = [
    {
      id: 'thr-1',
      kind: 'promise',
      title: 'Sealed Letter Recipient',
      description: 'Who does the sealed letter belong to?',
      status: 'open',
      setupAnchors: [{ sectionId: 'sec-ch1', excerpt: 'mühürlü bir mektup' }],
      reminderAnchors: [],
      payoffAnchors: [],
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'thr-2',
      kind: 'thread',
      title: 'Crimson Seal Origin',
      description: 'Deliberately unresolved across Book 1.',
      status: 'deliberate-mystery',
      setupAnchors: [{ sectionId: 'sec-ch1' }],
      reminderAnchors: [],
      payoffAnchors: [],
      updatedAt: new Date().toISOString(),
    },
  ];
  const threads = buildThreadsAndPromisesProjection(project);
  assert.equal(threads.summary.openPromises, 1);
  assert.equal(threads.summary.deliberateMysteries, 1);
  assert.equal(threads.threads[0].openGapCount, 1);
  assert.equal(threads.threads[1].openGapCount, 0);
});

test('C4 ReaderScope enforces anti-leak across sections, partial UTF-16 char cutoff, later entities/Story Bible, Q&A history, and Studio sessions', () => {
  const project = buildMultiSceneProject();

  // Partial cutoff at section 1, character offset 36 ("14 Ağustos 1954 tarihinde Selim" -> omits Nehir/Zeynep/Mahzen!)
  const partialReader = buildReaderScopedProjection(project, {
    mode: 'reader',
    readerCutoffSectionId: 'sec-ch1',
    readerCutoffOrder: 1,
    readerCutoffCharOffset: 36,
    worldTimeFilter: 'all',
  });

  assert.equal(partialReader.permittedSections.length, 1);
  assert.equal(partialReader.permittedSections[0].text.length <= 36, true);
  assert.ok(partialReader.permittedEntityIds.has('char-selim'));
  assert.ok(!partialReader.permittedEntityIds.has('char-zeynep'), 'Late villain must NOT appear before cutoff');
  assert.ok(!partialReader.permittedRelationships.some((r) => r.targetId === 'char-zeynep'));
  assert.ok(!partialReader.permittedStoryBible['centralConflict'], 'Spoiler Story Bible field naming Zeynep must be withheld');

  // Guard refuses full-story-develop under Reader mode
  const guard = guardActionUnderReaderScope('full-story-develop', partialReader.state);
  assert.equal(guard.allowed, false);

  // Q&A history filtering hides Author-full entries & post-cutoff entries
  const qaEntries: QaHistoryEntry[] = [
    {
      id: 'qa-author',
      projectId: project.id,
      question: 'Who is the traitor?',
      mode: 'local',
      scopeKind: 'project',
      scopeLabel: 'Full',
      readerCutoffOrder: null,
      readerCutoffCharOffset: null,
      worldTimeFilter: null,
      baseRevision: 7,
      answerSummary: 'Zeynep forged the seal.',
      claims: [],
      openGaps: [],
      conflictingAccounts: [],
      coverageNote: '',
      omittedCount: 0,
      providerLabel: 'Local',
      evidencePacket: [],
      suggestedStudioDirection: '',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'qa-reader-early',
      projectId: project.id,
      question: 'Where is Selim?',
      mode: 'local',
      scopeKind: 'scene',
      scopeLabel: 'Harbour',
      readerCutoffOrder: 1,
      readerCutoffCharOffset: 30,
      worldTimeFilter: null,
      baseRevision: 7,
      answerSummary: 'At the pier.',
      claims: [],
      openGaps: [],
      conflictingAccounts: [],
      coverageNote: '',
      omittedCount: 0,
      providerLabel: 'Local',
      evidencePacket: [],
      suggestedStudioDirection: '',
      createdAt: new Date().toISOString(),
    },
  ];
  const visibleQa = filterQaHistoryForReaderScope(qaEntries, partialReader.state, 7);
  assert.deepEqual(visibleQa.map((q) => q.id), ['qa-reader-early']);

  // Creative session filtering hides post-cutoff sessions
  const earlySession = createCreativeSession(project, {
    title: 'Early Pier Beat',
    scope: { kind: 'section', sectionIds: ['sec-ch1'], entityIds: [] },
  });
  const lateSession = createCreativeSession(project, {
    title: 'Late Betrayal Beat',
    scope: { kind: 'section', sectionIds: ['sec-ch3'], entityIds: [] },
  });
  const visibleSessions = filterCreativeSessionsForReaderScope([earlySession, lateSession], partialReader);
  assert.deepEqual(visibleSessions.map((s) => s.id), [earlySession.id]);
});

test('D-16 Cluster wording cleanup: GraphToolbar never shows guest/hotel domain copy', () => {
  const toolbar = fs.readFileSync(path.join(ROOT, 'components/graph/GraphToolbar.tsx'), 'utf8');
  assert.equal(/Guests/i.test(toolbar), false);
});

test('Chronology timeline panel uses buildDualTrackChronology instead of alphabetical localeCompare sorting', () => {
  const timelinePanel = fs.readFileSync(path.join(ROOT, 'components/inspector/TimelinePanel.tsx'), 'utf8');
  assert.ok(timelinePanel.includes('buildDualTrackChronology'));
  assert.equal(timelinePanel.includes('.localeCompare('), false);
});
