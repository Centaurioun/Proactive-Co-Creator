import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSampleProject } from '../lib/canonicalModel';
import { loadProjectsFromIndexedDbDetailed, persistProjectDurably, reloadLatestProjectsFromStorage, simulateBrowserProcessRestartForTesting } from '../lib/storageEngine';
import { createUndoRedoState } from '../lib/historyEngine';
import {
  manuscriptSections,
  narrativeBase,
  prepareManuscriptChange,
} from '../lib/narrative/manuscriptModel';
import {
  buildLocalCraftGuidanceVersion,
  buildCombinedWholeStoryPreview,
  buildUnifiedProposalFromWholeStorySegments,
  buildUnifiedProposalFromDevelopmentVersion,
  createDevelopmentSession,
  createWholeStoryExpansionPlan,
  DEVELOPMENT_LENS_CATALOG,
  executeRemoteStoryDevelopment,
  getWholeStorySessionStalenessReason,
  resolveValidatedDevelopmentHunks,
  updateWholeStoryExpansionSegment,
} from '../lib/narrative/development/storyDevelopmentEngine';
import {
  buildPermittedQaEvidencePacket,
  executeRemoteStoryQa,
  runLocalStoryQaLookup,
  validateQaResponseClaims,
} from '../lib/narrative/qa/storyQaEngine';
import {
  createDiagnosticRunCheckpoint,
  deriveRunStatus,
  findNextPendingSegmentIndex,
  reconcileRunFindingsLocally,
  updateSegmentCheckpoint,
} from '../lib/narrative/review/analysisRunEngine';
import {
  buildReaderScopedProjection,
  DEFAULT_READER_PERSPECTIVE_STATE,
} from '../lib/narrative/readerScope';
import { computeLocalSceneInsights } from '../components/manuscript/LocalWritingInsightsBar';
import {
  applyCreativeWorkspaceMetadataToProject,
} from '../lib/narrative/sessions/creativeSessionEngine';
import { createCreativeLockRecord } from '../lib/narrative/proposals/creativeLocks';
import { compileUnifiedProposalPreview } from '../lib/narrative/proposals/unifiedProposalEngine';
import {
  DiagnosticsReconcileRequestSchema,
  StoryDevelopRequestSchema,
  StoryQaAskRequestSchema,
} from '../shared/narrativeAiSchemas';
import { narrativeSchema } from '../shared/narrativeSchemas';
import type { CreativeProject } from '../shared/types';
import type { ManuscriptSection } from '../shared/narrativeTypes';
import { FakeIndexedDB, MockLocalStorage } from './helpers/mockBrowserStorage';

const ROOT = path.resolve(process.cwd());

function withSections(project: CreativeProject, sections: ManuscriptSection[]): CreativeProject {
  const undo = createUndoRedoState(project.snapshot, project.revisions, project.undoHistory);
  const res = prepareManuscriptChange(project, undo, narrativeBase(project), sections);
  return res ? res.project : project;
}

function makeProseProject(): CreativeProject {
  const base = createSampleProject();
  const sections: ManuscriptSection[] = [
    {
      id: 'sec-1',
      kind: 'scene',
      title: 'Chapter 1: Pier Seven',
      text: 'Defne stepped onto the slick pier and unfolded the damp harbour chart carefully in silence. The fog rolled inward over the timber pilings.',
      chronology: 'Day 1 Morning',
      synopsis: 'Defne examines the chart on Pier Seven.',
    },
    {
      id: 'sec-2',
      kind: 'scene',
      title: 'Chapter 2: Manifest Vault',
      text: '— Bu defteri neden sakladın Arda?\n— Çünkü fırtına başlamadan kimsenin limandan çıkmasını istemedim.\nArda kapıyı kilitledi.',
      chronology: 'Day 2 Night',
      synopsis: 'Arda locks the hidden manifest.',
    },
  ];
  const withManuscript = withSections(base, sections);

  return {
    ...withManuscript,
    revision: 4,
    snapshot: {
      ...withManuscript.snapshot,
      entities: [
        {
          id: 'c-defne',
          name: 'Defne',
          category: 'character',
          presence_in_prompt: true,
          alternatives: null,
          description: 'Cartographer seeking lost harbour charts.',
          attributes: [],
        },
        {
          id: 'c-arda',
          name: 'Arda',
          category: 'character',
          presence_in_prompt: true,
          alternatives: null,
          description: 'Harbourmaster hiding the real manifest.',
          attributes: [],
        },
      ],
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
      issues: [
        {
          id: 'iss-1',
          fingerprint: 'fp-iss-1',
          category: 'continuity',
          severity: 'medium',
          certainty: 'likely',
          title: 'Manifest seal discrepancy',
          reason: 'Seal count differs between Pier Seven and Vault.',
          affectedTargetIds: ['c-arda', 'sec-1'],
          anchors: [
            {
              sourceId: 'sec-1',
              version: 'v1',
              digest: 'd1',
              start: 0,
              end: 40,
              excerpt: 'Defne stepped onto the slick pier',
            },
          ],
          disposition: 'open',
          freshness: 'current',
          source: 'local',
          history: [],
        },
        {
          id: 'iss-2',
          fingerprint: 'fp-iss-2',
          category: 'timeline',
          severity: 'info',
          certainty: 'possible',
          title: 'Night tide alignment',
          reason: 'Tide table shifts in Chapter 2.',
          affectedTargetIds: ['c-arda', 'sec-2'],
          anchors: [
            {
              sourceId: 'sec-2',
              version: 'v1',
              digest: 'd2',
              start: 0,
              end: 36,
              excerpt: 'Bu defteri neden sakladın Arda?',
            },
          ],
          disposition: 'open',
          freshness: 'current',
          source: 'local',
          history: [],
        },
      ],
    },
  };
}

test('C1 Story Development covers all 5 lens families / 18 subactions, plans bounded whole-story segments, and emits verbatim D-15 replacement hunks into E3', () => {
  assert.equal(DEVELOPMENT_LENS_CATALOG.length, 5);
  const totalSubactions = DEVELOPMENT_LENS_CATALOG.reduce((acc, f) => acc + f.subActions.length, 0);
  assert.ok(totalSubactions >= 18);

  const project = makeProseProject();
  const plan = createWholeStoryExpansionPlan(manuscriptSections(project), 4000);
  assert.equal(plan.length, 2);
  assert.ok(plan.every((seg) => seg.targetWordCount >= 400));

  const session = createDevelopmentSession(project, {
    lensFamily: 'voice-tighten',
    subAction: 'tighten-prose',
    scopeKind: 'passage',
    sectionIds: ['sec-1'],
    passageSelection: {
      sectionId: 'sec-1',
      startOffset: 0,
      endOffset: 90,
      excerpt: 'Defne stepped onto the slick pier and unfolded the damp harbour chart carefully in silence.',
    },
  });

  // Explicit Local Guidance never writes placeholder prompt prose into proposedProse
  const localVersion = buildLocalCraftGuidanceVersion(project, session);
  assert.equal(localVersion.executionKind, 'local-guidance');
  assert.equal(localVersion.proposedProse, '');

  // If AI returns tightened prose without explicit op array, resolveValidatedDevelopmentHunks creates a replacement hunk (NOT append-section!)
  const hunks = resolveValidatedDevelopmentHunks(
    project,
    session,
    [],
    'Defne stepped onto the slick pier and silently unfolded the damp harbour chart.'
  );
  assert.equal(hunks.length, 1);
  assert.equal(hunks[0].kind, 'replace');
  assert.equal(hunks[0].compatible, true);
  assert.equal(hunks[0].startOffset, 0);

  const proposal = buildUnifiedProposalFromDevelopmentVersion(project, session, {
    ...localVersion,
    executionKind: 'ai',
    operations: hunks,
  });
  assert.ok(proposal);
  assert.equal(proposal.manuscriptHunks[0].operation, 'replace');
});

test('FQ01 Story Development preview has one typed contract and multi-section drafts cannot stage destructively', () => {
  const project = makeProseProject();
  const sections = manuscriptSections(project);
  const emptyPreview = buildCombinedWholeStoryPreview([], []);
  assert.equal(emptyPreview.combinedProse, '');
  assert.equal(emptyPreview.draftedSegmentsCount, 0);
  assert.equal(emptyPreview.totalSegmentsCount, 0);

  const plan = createWholeStoryExpansionPlan(sections, 4000);
  const editedPlan = updateWholeStoryExpansionSegment(plan, 0, {
    title: 'Edited segment',
    draftText: 'A new scene draft with several carefully chosen words.',
  });
  assert.equal(editedPlan[0].title, 'Edited segment');
  assert.equal(editedPlan[0].actualWordCount, 9);
  assert.equal(editedPlan[1].title, plan[1].title);

  const preview = buildCombinedWholeStoryPreview(sections, editedPlan);
  assert.equal(preview.draftedSegmentsCount, 1);
  assert.equal(preview.totalSegmentsCount, 2);
  assert.equal(preview.segmentPreviews[0].text, editedPlan[0].draftText);

  const session = createDevelopmentSession(project, {
    lensFamily: 'expand-continue',
    subAction: 'expand-chapter',
    scopeKind: 'whole-story',
  });
  const multiSectionDraft = {
    ...session,
    wholeStoryPlan: [{
      ...editedPlan[0],
      sectionIds: ['sec-1', 'sec-2'],
    }],
  };
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, multiSectionDraft),
    null,
    'a combined segment draft must not replace just its first manuscript section'
  );

  const singleSectionDraft = {
    ...session,
    wholeStoryPlan: [{ ...editedPlan[0], sectionIds: ['sec-1'] }],
  };
  const proposal = buildUnifiedProposalFromWholeStorySegments(project, singleSectionDraft);
  assert.ok(proposal);
  assert.equal(proposal.manuscriptHunks.length, 1);
  assert.equal(proposal.manuscriptHunks[0].sectionId, 'sec-1');
  assert.equal(proposal.manuscriptHunks[0].expectedText, sections[0].text);
  assert.equal(proposal.manuscriptHunks[0].replacementText, editedPlan[0].draftText);

  const exactTargetsSession = {
    ...session,
    wholeStoryPlan: [
      { ...editedPlan[0], segmentIndex: 0, sectionIds: ['sec-1'], draftText: 'Draft for section one.' },
      { ...editedPlan[1], segmentIndex: 1, sectionIds: ['sec-2'], draftText: 'Draft for section two.' },
    ],
  };
  const exactTargetsProposal = buildUnifiedProposalFromWholeStorySegments(project, exactTargetsSession);
  assert.ok(exactTargetsProposal);
  assert.deepEqual(
    exactTargetsProposal.manuscriptHunks.map((hunk) => [hunk.sectionId, hunk.replacementText]),
    [['sec-1', 'Draft for section one.'], ['sec-2', 'Draft for section two.']],
    'each Story Development draft must retain its selected section target'
  );
  assert.deepEqual(exactTargetsProposal.provenance?.sourceAnchorIds, ['sec-1', 'sec-2']);
  assert.equal(manuscriptSections(project)[0].text, sections[0].text, 'proposal preview must not mutate canonical prose');

  const stalePreview = compileUnifiedProposalPreview(
    { ...project, revision: project.revision + 1 },
    exactTargetsProposal
  );
  assert.equal(stalePreview.canApply, false);
  assert.ok(stalePreview.diagnostics.some((diagnostic) => diagnostic.code === 'STALE_BASE_REVISION'));

  const lockedProject = applyCreativeWorkspaceMetadataToProject(project, {
    creativeLocks: [createCreativeLockRecord({
      projectId: project.id,
      hardness: 'hard-structural',
      targetKind: 'section',
      targetId: 'sec-1',
      targetLabel: 'Section One',
      ruleText: 'Preserve the first section.',
    })],
  });
  const lockedPreview = compileUnifiedProposalPreview(lockedProject, exactTargetsProposal);
  assert.equal(lockedPreview.canApply, false);
  assert.ok(lockedPreview.diagnostics.some((diagnostic) => diagnostic.code === 'HARD_CREATIVE_LOCK_VIOLATION'));
});

test('FQ01-R2 Story Development staging rejects stale and ambiguous session targets', () => {
  const project = makeProseProject();
  const session = createDevelopmentSession(project, {
    lensFamily: 'expand-continue',
    subAction: 'whole-story-expand',
    scopeKind: 'whole-story',
  });
  const first = {
    segmentIndex: 0,
    title: 'First draft',
    sectionIds: ['sec-1'],
    draftText: 'A new passage for the first section.',
    targetWordCount: 20,
    actualWordCount: 7,
    beatOutline: '',
    status: 'drafted' as const,
  };
  const second = {
    ...first,
    segmentIndex: 1,
    title: 'Second draft',
    sectionIds: ['sec-2'],
    draftText: 'A separate passage for the second section.',
  };
  const currentSession = { ...session, wholeStoryPlan: [first, second] };

  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(
      { ...project, revision: project.revision + 1 },
      currentSession
    ),
    null,
    'a saved draft cannot acquire a new proposal base after its project revision changes'
  );
  assert.match(
    getWholeStorySessionStalenessReason({ ...project, revision: project.revision + 1 }, currentSession) ?? '',
    /earlier project revision/
  );
  const activeManuscriptVersion = project.narrative?.versions.find(
    (version) => version.id === project.snapshot.manuscriptVersionId
  );
  const firstSectionVersion = project.narrative?.sectionVersions.find(
    (record) => activeManuscriptVersion?.sectionVersionIds.includes(record.id) && record.section.id === 'sec-1'
  );
  assert.ok(firstSectionVersion, 'the fixture exposes the active first-section version');
  const sameRevisionEditedProject: CreativeProject = {
    ...project,
    narrative: {
      ...project.narrative!,
      sectionVersions: project.narrative!.sectionVersions.map((record) =>
        record.id === firstSectionVersion.id
          ? { ...record, section: { ...record.section, text: `${record.section.text} New canonical sentence.` } }
          : record
      ),
    },
  };
  assert.equal(sameRevisionEditedProject.revision, project.revision);
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(sameRevisionEditedProject, {
      ...session,
      wholeStoryPlan: [first],
    }),
    null,
    'the available source-section digest rejects canonical drift even when revision metadata is unchanged'
  );
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, { ...currentSession, projectId: 'another-project' }),
    null,
    'a session belonging to another project cannot stage against this project'
  );
  assert.match(
    getWholeStorySessionStalenessReason(project, { ...currentSession, projectId: 'another-project' }) ?? '',
    /different project/
  );
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, currentSession, [0, 404]),
    null,
    'an aggregate selection with a missing segment identity fails closed'
  );
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, currentSession, [0, 0]),
    null,
    'duplicate selected segment identities fail closed'
  );
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, { ...currentSession, wholeStoryPlan: [first, first] }),
    null,
    'duplicate identities in the saved plan fail closed'
  );
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, {
      ...currentSession,
      wholeStoryPlan: [first, { ...second, sectionIds: ['sec-1'] }],
    }),
    null,
    'Stage All cannot create multiple hunks for the same target section'
  );
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, {
      ...currentSession,
      wholeStoryPlan: [first, { ...second, sectionIds: ['deleted-section'] }],
    }),
    null,
    'Stage All cannot silently omit an unresolved section target'
  );
  assert.equal(
    buildUnifiedProposalFromWholeStorySegments(project, currentSession, [0, -1]),
    null,
    'invalid selected segment identities fail closed'
  );
  assert.deepEqual(currentSession.wholeStoryPlan, [first, second], 'rejected staging preserves saved drafts');
});

test('FQ01 Story Development sessions survive durable reload and a failed save leaves canonical records unchanged', async () => {
  const idb = new FakeIndexedDB();
  const local = new MockLocalStorage();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { indexedDB: idb, localStorage: local },
  });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });

  try {
    simulateBrowserProcessRestartForTesting();
    const base = { ...createSampleProject(), id: 'fq01-story-development-durable', schemaVersion: 4, revision: 1, persistedRevision: 1 };
    const initialSave = await persistProjectDurably(base, { forceOverwrite: true });
    assert.equal(initialSave.saved, true);

    const session = createDevelopmentSession(base, {
      lensFamily: 'scene-dialogue',
      subAction: 'rewrite-scene',
      scopeKind: 'whole-story',
      sectionIds: [],
    });
    const sessionProject = applyCreativeWorkspaceMetadataToProject(base, {
      developmentSessions: [session],
    });
    const candidate = { ...sessionProject, revision: base.revision + 1, persistedRevision: base.revision };

    idb.failNextPut = 'Simulated durable write failure';
    const failedSave = await persistProjectDurably(candidate, {
      expectedPersistedRevision: base.revision,
      expectedBaseProject: base,
    });
    assert.equal(failedSave.saved, false);
    assert.deepEqual(
      (idb.records.get(base.id) as CreativeProject).narrative?.developmentSessions ?? [],
      [],
      'failed session save must not alter the authoritative project record'
    );
    assert.equal(base.narrative?.developmentSessions, undefined, 'save failure must not mutate the canonical in-memory base');

    const successfulSave = await persistProjectDurably(candidate, {
      expectedPersistedRevision: base.revision,
      expectedBaseProject: base,
    });
    assert.equal(successfulSave.saved, true);
    simulateBrowserProcessRestartForTesting();
    const indexedDbLoad = await loadProjectsFromIndexedDbDetailed();
    assert.equal(indexedDbLoad.status, 'ok', JSON.stringify(indexedDbLoad.corruptRecordErrors));
    const reloaded = await reloadLatestProjectsFromStorage(base.id, { resolution: 'prefer-idb' });
    assert.equal(reloaded.idbStatus, 'ok', reloaded.idbError ?? 'Expected reloaded IndexedDB project.');
    assert.equal(reloaded.activeProject.narrative?.developmentSessions?.[0]?.id, session.id);
    assert.deepEqual(reloaded.activeProject.narrative?.developmentSessions?.[0]?.sectionIds, []);
  } finally {
    simulateBrowserProcessRestartForTesting();
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousLocalStorage) Object.defineProperty(globalThis, 'localStorage', previousLocalStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('D-14 Story Development & Story Q&A fail closed on remote network/provider error without synthesizing mock success', async () => {
  const project = makeProseProject();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'Upstream provider timeout (504)' }), {
      status: 504,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    const session = createDevelopmentSession(project, {
      lensFamily: 'expand-continue',
      subAction: 'expand-scene',
      scopeKind: 'scene',
      sectionIds: ['sec-1'],
    });
    await assert.rejects(
      () => executeRemoteStoryDevelopment({ project, session }),
      /504|Upstream provider/i
    );

    const projection = buildReaderScopedProjection(project, DEFAULT_READER_PERSPECTIVE_STATE);
    const packet = buildPermittedQaEvidencePacket({
      project,
      projection,
      question: 'Why did Arda lock the door?',
      scopeKind: 'project',
    });
    await assert.rejects(
      () => executeRemoteStoryQa({ project, question: 'Why did Arda lock the door?', packet, projection }),
      /504|Upstream provider/i
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('C5 Story Q&A enforces Reader-scoped evidence packets and downgrades claims citing unverified/masked source IDs', () => {
  const project = makeProseProject();
  const readerAtSec1 = buildReaderScopedProjection(project, {
    mode: 'reader',
    readerCutoffSectionId: 'sec-1',
    readerCutoffOrder: 1,
    readerCutoffCharOffset: null,
    worldTimeFilter: 'all',
  });

  const packet = buildPermittedQaEvidencePacket({
    project,
    projection: readerAtSec1,
    question: 'Does Arda lock the vault manifest?',
    scopeKind: 'project',
  });
  assert.ok(packet.items.some((item) => item.sourceId === 'sec-1'));
  assert.ok(!packet.items.some((item) => item.sectionId === 'sec-2'), 'Reader packet must exclude sec-2');

  const localEntry = runLocalStoryQaLookup({
    project,
    question: 'Does Arda lock the vault manifest?',
    packet,
    projection: readerAtSec1,
  });
  assert.equal(localEntry.readerCutoffOrder, 1);

  const validated = validateQaResponseClaims(
    {
      answerSummary: 'Summary',
      claims: [
        {
          statement: 'Defne unfolded the chart on Pier Seven.',
          supportingSourceIds: ['sec-1'],
          epistemicStatus: 'grounded-fact',
        },
        {
          statement: 'Arda locked the manifest vault in sec-2.',
          supportingSourceIds: ['sec-2'],
          epistemicStatus: 'grounded-fact',
        },
      ],
      openGaps: [],
      conflictingAccounts: [],
      suggestedStudioDirection: '',
      coverageNote: 'Scanned 1 block',
    },
    packet
  );
  assert.equal(validated[0].epistemicStatus, 'grounded-fact');
  assert.equal(validated[1].epistemicStatus, 'unverified');
  assert.deepEqual(validated[1].unverifiedSourceIds, ['sec-2']);
});

test('C6 Checkpointed complete-scope analysis handles manual stepping, attemptKey dedup, partial failure, stale revision freeze, and cross-segment reconciliation', () => {
  const project = makeProseProject();
  const { run: created } = createDiagnosticRunCheckpoint({
    project,
    scope: 'full',
    executionMode: 'manual-step',
    providerLabel: 'Local / Mock',
    maxCallsBudget: 6,
    maxTokensBudget: 20_000,
  });

  assert.ok(created.segments.length >= 1);
  assert.equal(created.status, 'planned');
  assert.equal(findNextPendingSegmentIndex(created), 0);

  // Simulate partial failure when segment fails
  const failedRun = updateSegmentCheckpoint(created, 0, project.revision, {
    status: 'failed',
    attemptCount: 1,
    errorMessage: '429 rate limit',
  });
  assert.equal(failedRun.status, 'partial-failure');
  assert.equal(failedRun.segments[0].attemptKey, `${created.id}:seg0:att1`);

  // Completed segment updates cleanly, stale revision freezes the run
  const completedSeg = updateSegmentCheckpoint(failedRun, 0, project.revision, {
    status: 'completed',
    attemptCount: 2,
    findingIds: ['iss-1', 'iss-2'],
    findingsCount: 2,
  });
  assert.equal(deriveRunStatus(completedSeg, project.revision + 1), 'stale');

  // Reconcile summary when segments split or uncovered remain
  const rec = reconcileRunFindingsLocally(project, completedSeg);
  assert.ok(rec.reconciliationSummary.includes('r4'));
});

test('D-16 LocalWritingInsightsBar counts Turkish dash dialogue, groups stems with caveat, and narrativeSchema persists all WP04 fields', () => {
  const turkishDialogue = [
    '— Kapıyı neden kapattın? diye sordu Defne.',
    '— Rüzgar haritaları uçurmasın diye. Haritalarımız, haritadan ve haritayı saklamak zor.',
  ].join('\n');
  const insights = computeLocalSceneInsights(turkishDialogue);
  assert.ok(
    insights.dialogueRatioPercent > 50,
    `Expected Turkish dialogue dash lines detected, got ${insights.dialogueRatioPercent}%`
  );
  assert.ok(
    insights.repeatedPhrases.some((s) => s.count >= 2 && s.phrase.includes('harita')),
    'Turkish stem grouping should detect harita-* inflections'
  );

  const base = createSampleProject();
  const updated = applyCreativeWorkspaceMetadataToProject(base, {
    writingMotifs: [{ id: 'm1', phrase: 'harita', note: 'Deliberate motif', createdAt: new Date().toISOString() }],
    developmentSessions: [createDevelopmentSession(base, { lensFamily: 'character-depth', subAction: 'deepen-motivation', scopeKind: 'whole-story', sectionIds: [] })],
  });
  const parsed = narrativeSchema.safeParse(updated.narrative);
  assert.equal(parsed.success, true, 'All WP04 narrative fields must validate cleanly against narrativeSchema');
});

test('WP04 API request schemas validate StoryDevelopRequest, StoryQaAskRequest, and DiagnosticsReconcileRequest cleanly', () => {
  const devParse = StoryDevelopRequestSchema.safeParse({
    projectId: 'p1',
    baseRevision: 1,
    lensFamily: 'expand-continue',
    subAction: 'expand-scene',
    scopeKind: 'scene',
    sections: [{ id: 's1', title: 'S1', kind: 'scene', text: 'Opening beat.' }],
    preservationPolicy: {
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
    },
    hardLocks: [],
    customInstruction: '',
    confirmedEntities: [],
    confirmedStoryBible: {},
    language: 'en',
  });
  assert.equal(devParse.success, true);

  const qaParse = StoryQaAskRequestSchema.safeParse({
    projectId: 'p1',
    baseRevision: 1,
    question: 'What did Defne hold?',
    scopeKind: 'project',
    scopeLabel: 'Full Story',
    readerBoundary: { active: false, cutoffOrder: null, cutoffCharOffset: null, worldTimeFilter: null },
    permittedContextBlocks: [{ sourceId: 's1', sourceKind: 'manuscript-section', label: 'S1', excerpt: 'A chart.' }],
    omittedCount: 0,
    language: 'tr',
  });
  assert.equal(qaParse.success, true);

  const recParse = DiagnosticsReconcileRequestSchema.safeParse({
    projectId: 'p1',
    baseRevision: 1,
    scopeLabel: 'Full Manuscript (2 segments)',
    segmentSummaries: [
      {
        segmentIndex: 0,
        sectionTitles: ['S1'],
        findings: [{ title: 'Issue A', category: 'continuity', description: 'Seal mismatch.' }],
      },
    ],
    uncoveredNotes: [],
  });
  assert.equal(recParse.success, true);

  // Confirm server route registration exists for all 3 WP04 endpoints
  const routesFile = fs.readFileSync(path.join(ROOT, 'server/routes.ts'), 'utf8');
  assert.ok(routesFile.includes('/narrative/writing/develop'));
  assert.ok(routesFile.includes('/narrative/qa/ask'));
  assert.ok(routesFile.includes('/narrative/diagnostics/reconcile'));
});
