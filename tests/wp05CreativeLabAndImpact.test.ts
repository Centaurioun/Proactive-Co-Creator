import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createSampleProject } from '../lib/canonicalModel.ts';
import {
  manuscriptSections,
  narrativeBase,
  prepareManuscriptChange,
} from '../lib/narrative/manuscriptModel.ts';
import { createUndoRedoState } from '../lib/historyEngine.ts';
import { createCreativeLockRecord } from '../lib/narrative/proposals/creativeLocks.ts';
import {
  createUnifiedProposalEnvelope,
  prepareUnifiedProposalAtomicCommit,
} from '../lib/narrative/proposals/unifiedProposalEngine.ts';
import {
  addCreativeConstraintRow,
  buildCreativeGuidancePacket,
  createDefaultCreativeDna,
  exportCreativeDnaJson,
  getProjectCreativeCompass,
  importCreativeDnaJson,
  promoteConstraintRowToHardLock,
  resolveEffectiveCreativeDna,
  updateCreativeCompass,
} from '../lib/narrative/creative/creativePreferencesEngine.ts';
import {
  buildCharacterPerspectiveAnalysis,
  buildConnectionHypothesisProposal,
  buildCrossPollinationSeeds,
  buildForeshadowingPlan,
  buildMysteryBoardSnapshot,
  buildThemeWeaverAnalysis,
  computeNarrativeTensionMap,
  discoverLocalConnections,
  listSelectableStoryElements,
  scanLocalStorySeeds,
  setStorySeedStatus,
  stageForeshadowingPlanAsProposal,
} from '../lib/narrative/creative/advancedCreativeTools.ts';
import {
  addStoryLabScenarioVersion,
  branchStoryLabSandbox,
  createStoryLabSandbox,
  evaluateStoryLabSandbox,
  relaxLockInSandbox,
  restoreLockInSandbox,
  selectStoryLabVersion,
  setStoryLabSandboxStatus,
} from '../lib/narrative/storyLab/storyLabEngine.ts';
import {
  buildNarrativeImpactAnalysis,
  buildSafeSelectiveRevertProposal,
  compileAggregateProposals,
  createAppliedProposalReceipt,
} from '../lib/narrative/impact/impactAndRevertEngine.ts';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  guardActionUnderReaderScope,
  type ReaderPerspectiveState,
} from '../lib/narrative/readerScope.ts';
import { AppApiError } from '../server/errors.ts';
import { createApiRouter, type AiServiceHandlers } from '../server/routes.ts';
import type { CreativeProject } from '../shared/types.ts';

function buildRichWp05Project(): CreativeProject {
  const base = { ...createSampleProject(), name: 'Clockwork Signal' };
  const sec1 = {
    id: 'sec_ch1',
    kind: 'scene' as const,
    title: 'Chapter 1: The Broken Watch',
    text: 'Aria inspected the broken pocket watch frozen at 03:17 beside the station door. Captain Voss insisted the harbor fog had swallowed every ferry before midnight, yet a faint metallic hum trembled beneath the floorboards.',
    status: 'draft' as const,
  };
  const sec2 = {
    id: 'sec_ch4',
    kind: 'scene' as const,
    title: 'Chapter 4: Quiet Archive',
    text: 'In the silent archive, Aria compared the old maintenance ledger with Voss’s logbook. A missing key hung on no hook, and the barometer needle never moved.',
    status: 'draft' as const,
  };
  const sec3 = {
    id: 'sec_ch7',
    kind: 'scene' as const,
    title: 'Chapter 7: The Radio Signal',
    text: 'At precisely 03:17, the coastal relay crackled alive with an encrypted radio signal repeating three brass chimes. Aria shouted for Voss, realizing the tower had never been abandoned.',
    status: 'draft' as const,
  };
  const withMs = prepareManuscriptChange(
    base,
    createUndoRedoState(base.snapshot),
    narrativeBase(base),
    [sec1, sec2, sec3]
  );
  const seeded = withMs ? withMs.project : base;
  const nowIso = new Date().toISOString();

  return {
    ...seeded,
    revision: 3,
    persistedRevision: 3,
    snapshot: {
      ...seeded.snapshot,
      originalIdea: 'A coastal archivist uncovers a conspiracy tied to a frozen 03:17 signal.',
      storyBible: {
        ...seeded.snapshot.storyBible,
        themes: {
          value: 'Memory versus deliberate erasure',
          status: 'confirmed',
          provenance: 'user-edit',
          updatedAt: Date.now(),
        },
        tone: {
          value: 'Atmospheric mystery with taut restraint',
          status: 'confirmed',
          provenance: 'user-edit',
          updatedAt: Date.now(),
        },
      },
      entities: [
        {
          id: 'ent_aria',
          name: 'Aria',
          category: 'character',
          presence_in_prompt: true,
          description: 'Archivist who refuses to accept rewritten harbor logs.',
          alternatives: null,
          attributes: [
            { id: 'attr_aria_status', name: 'Status', presence_in_prompt: true, confirmedValue: 'Alive', value: [{ name: 'Alive' }] },
            { id: 'attr_aria_role', name: 'Role', presence_in_prompt: true, confirmedValue: 'Archivist', value: [{ name: 'Archivist' }] },
          ],
        },
        {
          id: 'ent_voss',
          name: 'Captain Voss',
          category: 'character',
          presence_in_prompt: true,
          description: 'Harbor master guarding the coastal relay schedule.',
          alternatives: null,
          attributes: [
            { id: 'attr_voss_role', name: 'Role', presence_in_prompt: true, confirmedValue: 'Harbor Master', value: [{ name: 'Harbor Master' }] },
          ],
        },
        {
          id: 'ent_watch',
          name: 'Broken Pocket Watch (03:17)',
          category: 'object',
          presence_in_prompt: true,
          description: 'A brass pocket watch frozen at 03:17 discovered in Chapter 1.',
          alternatives: null,
          attributes: [],
        },
        {
          id: 'ent_radio',
          name: 'Encrypted Radio Signal',
          category: 'event',
          presence_in_prompt: true,
          description: 'A repeating broadcast transmitted from the coastal relay in Chapter 7.',
          alternatives: null,
          attributes: [],
        },
      ],
      relationships: [
        {
          id: 'rel_aria_voss',
          source: 'Aria',
          sourceId: 'ent_aria',
          target: 'Captain Voss',
          targetId: 'ent_voss',
          label: 'distrusts',
        },
      ],
    },
    narrative: {
      ...(seeded.narrative ?? {
        versions: [],
        sectionVersions: [],
        sources: [],
        claims: [],
        issues: [],
        audit: [],
      }),
      creativeLocks: [
        createCreativeLockRecord({
          projectId: base.id,
          hardness: 'hard-structural',
          targetKind: 'entity',
          targetId: 'ent_aria',
          targetLabel: 'Aria',
          attributeKey: 'Status',
          expectedValue: 'Alive',
          ruleText: 'Aria must remain alive throughout Act I–III.',
        }),
      ],
      narrativeThreads: [
        {
          id: 'thr_watch',
          kind: 'promise',
          title: 'Why the watch stopped at 03:17',
          description: 'Aria finds the watch frozen at 03:17 in Chapter 1.',
          status: 'open',
          characterEntityId: 'ent_aria',
          setupAnchors: [{ sectionId: 'sec_ch1', excerpt: 'broken pocket watch frozen at 03:17' }],
          reminderAnchors: [],
          payoffAnchors: [{ sectionId: 'sec_ch7', excerpt: 'At precisely 03:17, the coastal relay crackled alive' }],
          updatedAt: nowIso,
        },
      ],
      epistemicAssertions: [
        {
          id: 'epi_1',
          holderId: 'ent_aria',
          holderName: 'Aria',
          claimKey: 'relay_tower_status',
          claimLabel: 'Coastal Relay Tower status',
          claimText: 'Aria believes the coastal relay tower was decommissioned years ago.',
          state: 'believes',
          sectionId: 'sec_ch1',
          asOfPresentationOrder: 1,
          confirmedByAuthor: true,
          updatedAt: nowIso,
        },
      ],
    },
  };
}

describe('WP05 D1: Creative Compass, Intensity & Project vs Opt-In General DNA', () => {
  it('keeps Project DNA isolated from General DNA until explicit opt-in and supports follow/challenge/blend + JSON roundtrip', () => {
    const project = buildRichWp05Project();
    let compass = getProjectCreativeCompass(project);
    assert.equal(compass.useGeneralDnaOptIn, false);

    const generalDna = {
      ...createDefaultCreativeDna(),
      favoriteThemes: ['Forbidden technology'],
      toneKeywords: ['Dry noir wit'],
      avoidTropes: ['Amnesia twist'],
    };

    compass = updateCreativeCompass(compass, {
      intensity: 'bold',
      projectDna: {
        favoriteThemes: ['Memory vs erasure'],
        avoidTropes: ['Chosen one'],
        preferenceMode: 'challenge',
      },
    });

    // Without opt-in, general DNA MUST NOT bleed in
    const isolated = resolveEffectiveCreativeDna(compass, generalDna);
    assert.equal(isolated.usedGeneralOptIn, false);
    assert.deepEqual(isolated.effective.favoriteThemes, ['Memory vs erasure']);
    assert.equal(isolated.effective.toneKeywords.length, 0);

    // With explicit opt-in, project DNA takes precedence on filled lists while General DNA supplements empty lists & avoidTropes
    const optedInCompass = updateCreativeCompass(compass, { useGeneralDnaOptIn: true });
    const merged = resolveEffectiveCreativeDna(optedInCompass, generalDna);
    assert.equal(merged.usedGeneralOptIn, true);
    assert.deepEqual(merged.effective.favoriteThemes, ['Memory vs erasure']); // Project overrides General
    assert.ok(merged.effective.toneKeywords.includes('Dry noir wit')); // General fallback for empty project field
    assert.ok(merged.effective.avoidTropes.includes('Amnesia twist'));
    assert.ok(merged.effective.avoidTropes.includes('Chosen one'));

    // Guidance packet expresses Creative Intensity as literary risk, never temperature/reasoning
    const packet = buildCreativeGuidancePacket({
      compass: optedInCompass,
      generalDna,
      projectLocks: project.narrative?.creativeLocks ?? [],
    });
    assert.equal(packet.intensityDescriptor.level, 'bold');
    assert.equal(packet.dnaResolution.preferenceMode, 'challenge');
    assert.ok(!/temperature|top_p|reasoning_effort/iu.test(packet.compassSummary));
    assert.ok(packet.hardLockLines.length >= 1);

    // Export/import roundtrip
    const rawJson = exportCreativeDnaJson(generalDna);
    const imported = importCreativeDnaJson(rawJson);
    assert.deepEqual(imported.favoriteThemes, ['Forbidden technology']);
    assert.deepEqual(imported.avoidTropes, ['Amnesia twist']);
  });

  it('adds repeatable constraint rows and promotes them cleanly to Hard Structural Locks', () => {
    const project = buildRichWp05Project();
    let compass = getProjectCreativeCompass(project);
    compass = addCreativeConstraintRow(compass, {
      kind: 'advisory',
      label: 'Harbor tower stays concealed until Ch7',
      detail: 'Keep the relay secret until Chapter 7.',
      targetEntityOrSection: 'tone',
    });
    assert.equal(compass.constraints.length, 1);

    const promoted = promoteConstraintRowToHardLock(project, compass, compass.constraints[0].id, {
      targetKind: 'story_bible',
      expectedValue: 'restrained',
    });
    assert.ok(promoted);
    assert.equal(promoted.createdLock.hardness, 'hard-structural');
    assert.equal(promoted.createdLock.targetLabel, 'tone');
    assert.equal(promoted.compass.constraints[0].linkedLockId, promoted.createdLock.id);
  });
});

describe('WP05 D2 & D3: Connection Discovery, Story Seeds, Foreshadowing, Mystery & Toolbelt', () => {
  it('discovers labeled hypothesis connections between Watch 03:17 (Ch1) and Radio Signal (Ch7) and stages them into E3', () => {
    const project = buildRichWp05Project();
    const elements = listSelectableStoryElements(project);
    const watchEl = elements.find((e) => e.label.includes('Watch'));
    const radioEl = elements.find((e) => e.label.includes('Radio Signal'));
    assert.ok(watchEl && radioEl);

    const hypotheses = discoverLocalConnections(
      project,
      [watchEl.id, radioEl.id],
      ['causal', 'temporal', 'symbolic']
    );
    assert.ok(hypotheses.length >= 2);
    for (const hyp of hypotheses) {
      assert.equal(hyp.epistemicLabel, 'hypothesis');
      assert.equal(hyp.selectedTargetIds.length, 2);
      assert.ok(hyp.explanation.includes(watchEl.label));
      assert.ok(hyp.explanation.includes(radioEl.label));
    }

    const proposal = buildConnectionHypothesisProposal(project, hypotheses[0]);
    assert.equal(proposal.baseRevision, project.revision);
    assert.ok(proposal.modelOperations.length >= 1);
  });

  it('scans Story Seeds with explicit coverage disclosure and supports Foreshadowing forward/reverse + Mystery Board', () => {
    const project = buildRichWp05Project();
    const scan = scanLocalStorySeeds(project);
    assert.ok(scan.coverageScope.includes('3 of 3'));
    assert.ok(scan.seeds.length >= 1);

    const updatedSeeds = setStorySeedStatus(scan.seeds, scan.seeds[0].id, 'intentional');
    assert.equal(updatedSeeds[0].status, 'intentional');

    // Forward & reverse foreshadowing plans
    const forward = buildForeshadowingPlan(project, {
      direction: 'forward-from-clue',
      anchorLabel: 'Broken Pocket Watch (03:17)',
      setupSectionId: 'sec_ch1',
      payoffSectionId: 'sec_ch7',
    });
    assert.equal(forward.direction, 'forward-from-clue');
    assert.ok(forward.setupStep.includes('Broken Pocket Watch'));
    assert.ok(forward.reminderSteps.length >= 1);
    const stagedFore = stageForeshadowingPlanAsProposal(project, forward);
    assert.ok(stagedFore.manuscriptHunks.length >= 1);

    const reverse = buildForeshadowingPlan(project, {
      direction: 'reverse-from-ending',
      anchorLabel: 'Voss built the coastal relay himself',
      payoffSectionId: 'sec_ch7',
    });
    assert.equal(reverse.direction, 'reverse-from-ending');
    assert.ok(reverse.setupStep.includes('Backward-planted'));

    // Mystery board reuses WP04 threads & epistemic assertions
    const mystery = buildMysteryBoardSnapshot(project);
    assert.ok(mystery.unansweredMysteryThreads.length >= 1);
    assert.ok(mystery.clueHolders.length >= 1);
  });

  it('provides analytical Character Perspectives, measured/qualitative Tension Map (zero numeric scores), Theme Weaver & labeled Cross-Pollination', () => {
    const project = buildRichWp05Project();
    const persp = buildCharacterPerspectiveAnalysis(project, 'ent_aria');
    assert.ok(persp);
    assert.equal(persp.entityName, 'Aria');
    assert.ok(persp.blindSpotsOrFalseBeliefs.length >= 1);

    const tension = computeNarrativeTensionMap(project);
    assert.equal(tension.length, 3);
    for (const point of tension) {
      assert.ok(['calm', 'rising', 'tense', 'climax', 'aftermath'].includes(point.tensionLevel));
      assert.equal(typeof point.measuredWordCount, 'number');
      assert.equal('qualityScore' in point, false);
    }

    const theme = buildThemeWeaverAnalysis(project);
    assert.ok(theme.length >= 1);
    assert.ok(theme[0].themeLabel.includes('Memory'));
    assert.equal(theme[0].sectionCoverage.length, 3);

    const cross = buildCrossPollinationSeeds('history', 'Maritime cartography');
    assert.ok(cross.length >= 2);
    for (const seed of cross) {
      assert.equal(
        seed.epistemicDisclaimer,
        'Fictional Inspiration / Unverified Reference — Not Factual Verification'
      );
    }
  });
});

describe('WP05 D4: Story Lab Sandboxes, UIC-05 Lock Relaxation & D-18 Reader Mode Gate', () => {
  it('supports durable versioning, branching, stale-base honesty, and UIC-05 sandbox-only lock relaxation', () => {
    const project = buildRichWp05Project();
    const ariaLock = project.narrative!.creativeLocks![0];

    let sandbox = createStoryLabSandbox(project, {
      title: 'What if Aria falls in Chapter 4?',
      workflowKind: 'what-if',
      premise: 'Aria disappears after uncovering Voss’s relay log.',
      manuscriptHunks: [
        {
          id: 'lab_hunk_1',
          sectionId: 'sec_ch4',
          sectionTitle: 'Chapter 4: Quiet Archive',
          operation: 'insert',
          startOffset: 10,
          endOffset: 10,
          expectedText: '',
          replacementText: ' [Sandbox beat: Aria vanishes from the archive.] ',
          rationale: 'Explore disappearance branch.',
          dependencyIds: [],
        },
      ],
      modelOperations: [
        {
          id: 'lab_op_kill_aria',
          targetType: 'attribute',
          action: 'update',
          targetId: 'ent_aria',
          targetLabel: 'Aria',
          field: 'Status',
          beforeValue: 'Alive',
          afterValue: 'Missing / Presumed Dead',
          rationale: 'Test fatal stakes in sandbox.',
          dependencyIds: [],
        },
      ],
    });

    // Version switching & branching
    sandbox = addStoryLabScenarioVersion(sandbox, {
      label: 'v2: Escapes instead',
      premise: 'Aria fakes her disappearance.',
      hypothesisSummary: 'Alternate twist version.',
      manuscriptHunks: sandbox.versions[0].manuscriptHunks,
      modelOperations: sandbox.versions[0].modelOperations,
      speculativeConsequences: [],
    });
    assert.equal(sandbox.versions.length, 2);
    sandbox = selectStoryLabVersion(sandbox, sandbox.versions[0].versionId);
    assert.equal(sandbox.activeVersionId, sandbox.versions[0].versionId);

    const branched = branchStoryLabSandbox(project, sandbox, 'Darker Branch');
    assert.equal(branched.parentSandboxId, sandbox.id);

    const archived = setStoryLabSandboxStatus(branched, 'archived');
    assert.equal(archived.status, 'archived');

    // UIC-05: Relax hard lock ONLY inside sandbox
    const relaxed = relaxLockInSandbox(sandbox, ariaLock, 'Testing fatal twist in sandbox only.');
    assert.equal(relaxed.relaxedLocks.length, 1);
    assert.equal(relaxed.relaxedLocks[0].lockId, ariaLock.id);
    // Canonical project lock is COMPLETELY UNTOUCHED!
    assert.equal(project.narrative!.creativeLocks![0].active, true);
    assert.equal(project.narrative!.creativeLocks![0].hardness, 'hard-structural');

    const evalRelaxed = evaluateStoryLabSandbox(project, relaxed);
    assert.equal(evalRelaxed.freshness.isFresh, true);
    assert.equal(evalRelaxed.canExploreInSandbox, true);
    assert.equal(evalRelaxed.canApplyToCurrentProject, false);
    assert.equal(evalRelaxed.canSaveAsAlternativeProject, true);
    assert.equal(evalRelaxed.relaxedLockViolationsBlockingCanonicalApply.length, 1);

    // Restoring lock clears relaxation cleanly
    const restored = restoreLockInSandbox(relaxed, ariaLock.id);
    assert.deepEqual(restored.relaxedLocks, []);

    // Stale base revision detection (honest refusal, no silent rebase)
    const advancedProject: CreativeProject = { ...project, revision: project.revision + 1 };
    const evalStale = evaluateStoryLabSandbox(advancedProject, sandbox);
    assert.equal(evalStale.freshness.isFresh, false);
    assert.equal(evalStale.canApplyToCurrentProject, false);
    assert.ok(evalStale.freshness.reason?.includes('r3'));
  });

  it('refuses WP05 advanced creative/sandbox/multiverse actions while Reader Mode is active (D-18)', () => {
    const readerActive: ReaderPerspectiveState = {
      ...DEFAULT_READER_PERSPECTIVE_STATE,
      mode: 'reader',
      readerCutoffOrder: 1,
    };
    for (const action of [
      'story-lab',
      'alternative-project',
      'alternative-compare',
      'selective-transfer',
      'advanced-creative-toolbelt',
    ] as const) {
      const guard = guardActionUnderReaderScope(action, readerActive);
      assert.equal(guard.allowed, false, `Expected ${action} to be blocked in Reader Mode`);
      assert.ok(
        /Author|Reader Mode/i.test(guard.reason ?? ''),
        `Expected explicit Author/Reader guidance, got: ${guard.reason}`
      );
    }
  });
});

describe('WP05 D5: Narrative Impact Analysis, Aggregate Compiler & Safe Selective Revert', () => {
  it('separates direct changes, structurally affected references, and speculative impacts', () => {
    const project = buildRichWp05Project();
    const proposal = createUnifiedProposalEnvelope({
      project,
      originOperation: 'creative-session',
      title: 'Reveal Voss as Relay Architect',
      rationale: 'Updates Captain Voss role in canon without touching Chapter 1 directly.',
      manuscriptHunks: [],
      modelOperations: [
        {
          id: 'op_voss_role',
          targetType: 'attribute',
          action: 'update',
          targetId: 'ent_voss',
          targetLabel: 'Captain Voss',
          field: 'Role',
          beforeValue: 'Harbor Master',
          afterValue: 'Relay Architect',
          rationale: 'Reveal true role.',
          dependencyIds: [],
        },
      ],
      speculativeImpacts: [
        {
          id: 'spec_1',
          targetKind: 'continuity',
          targetLabel: 'Harbor Evacuation',
          summary: 'Townspeople may question earlier ferry cancellations.',
          epistemicKind: 'speculative-ripple',
        },
      ],
    });

    const report = buildNarrativeImpactAnalysis(project, proposal);
    assert.equal(report.directChanges.modelOperations.length, 1);
    assert.ok(
      report.structurallyAffectedReferences.some((r) => r.referenceKind === 'unmodified-scene')
    );
    assert.ok(
      report.structurallyAffectedReferences.some((r) => r.referenceKind === 'relationship')
    );
    assert.equal(report.speculativeImpacts.length, 1);
  });

  it('detects overlapping manuscript spans and contradictory model ops in multi-proposal aggregate compilation', () => {
    const project = buildRichWp05Project();
    const p1 = createUnifiedProposalEnvelope({
      project,
      originOperation: 'creative-session',
      title: 'Edit A',
      rationale: 'First edit',
      manuscriptHunks: [
        {
          id: 'h1',
          sectionId: 'sec_ch1',
          sectionTitle: 'Chapter 1: The Broken Watch',
          operation: 'replace',
          startOffset: 0,
          endOffset: 15,
          expectedText: 'Aria inspected ',
          replacementText: 'Aria examined ',
          rationale: 'Word choice A',
          dependencyIds: [],
        },
      ],
      modelOperations: [
        {
          id: 'm1',
          targetType: 'attribute',
          action: 'update',
          targetId: 'ent_voss',
          targetLabel: 'Captain Voss',
          field: 'Role',
          beforeValue: 'Harbor Master',
          afterValue: 'Smuggler',
          rationale: 'Direction A',
          dependencyIds: [],
        },
      ],
    });
    const p2 = createUnifiedProposalEnvelope({
      project,
      originOperation: 'creative-session',
      title: 'Edit B',
      rationale: 'Second edit',
      manuscriptHunks: [
        {
          id: 'h2',
          sectionId: 'sec_ch1',
          sectionTitle: 'Chapter 1: The Broken Watch',
          operation: 'replace',
          startOffset: 5,
          endOffset: 20,
          expectedText: 'inspected the b',
          replacementText: 'studied the old',
          rationale: 'Word choice B',
          dependencyIds: [],
        },
      ],
      modelOperations: [
        {
          id: 'm2',
          targetType: 'attribute',
          action: 'update',
          targetId: 'ent_voss',
          targetLabel: 'Captain Voss',
          field: 'Role',
          beforeValue: 'Harbor Master',
          afterValue: 'Double Agent',
          rationale: 'Direction B',
          dependencyIds: [],
        },
      ],
    });

    const agg = compileAggregateProposals(project, [p1, p2]);
    assert.equal(agg.compiledPreview.canApply, false);
    assert.ok(
      agg.compiledPreview.diagnostics.some((d) => d.code === 'OVERLAPPING_MANUSCRIPT_HUNKS')
    );
    assert.ok(
      agg.compiledPreview.diagnostics.some((d) => d.code === 'CONTRADICTORY_MODEL_MUTATION')
    );
  });

  it('performs Safe Selective Revert preserving unrelated later edits and refuses overwritten spans honestly', () => {
    const project = buildRichWp05Project();
    const sec1Text = manuscriptSections(project)[0].text;

    // Apply Proposal A near the end of Chapter 1
    const propA = createUnifiedProposalEnvelope({
      project,
      originOperation: 'creative-session',
      title: 'Insert Brass Clue',
      rationale: 'Add brass key clue at end of Ch1.',
      manuscriptHunks: [
        {
          id: 'h_clue',
          sectionId: 'sec_ch1',
          sectionTitle: 'Chapter 1: The Broken Watch',
          operation: 'insert',
          startOffset: sec1Text.length,
          endOffset: sec1Text.length,
          expectedText: '',
          replacementText: ' A tarnished brass key lay wedged under the door.',
          rationale: 'Plant clue.',
          dependencyIds: [],
        },
      ],
      modelOperations: [],
    });
    const commitA = prepareUnifiedProposalAtomicCommit(
      project,
      createUndoRedoState(project.snapshot),
      propA
    );
    assert.equal(commitA.ok, true);
    if (!commitA.ok) return;

    const receiptA = createAppliedProposalReceipt({
      appliedProposal: commitA.appliedProposal,
      inverseProposal: commitA.inverseProposal,
    });

    // Now simulate an UNRELATED LATER EDIT at the START of Chapter 1 (shifting offsets!)
    const propLater = createUnifiedProposalEnvelope({
      project: commitA.project,
      originOperation: 'manual',
      title: 'Add Opening Weather Line',
      rationale: 'Later unrelated author edit at start of Ch1.',
      manuscriptHunks: [
        {
          id: 'h_open',
          sectionId: 'sec_ch1',
          sectionTitle: 'Chapter 1: The Broken Watch',
          operation: 'insert',
          startOffset: 0,
          endOffset: 0,
          expectedText: '',
          replacementText: 'Rain lashed the pier. ',
          rationale: 'Atmosphere.',
          dependencyIds: [],
        },
      ],
      modelOperations: [],
    });
    const commitLater = prepareUnifiedProposalAtomicCommit(
      commitA.project,
      commitA.undoHistory,
      propLater
    );
    assert.equal(commitLater.ok, true);
    if (!commitLater.ok) return;

    // Safe Selective Revert of Proposal A MUST relocate the shifted span AND preserve "Rain lashed the pier. "
    const revertPlan = buildSafeSelectiveRevertProposal(commitLater.project, receiptA);
    assert.equal(revertPlan.ok, true);
    assert.ok(revertPlan.proposal);

    const commitRevert = prepareUnifiedProposalAtomicCommit(
      commitLater.project,
      commitLater.undoHistory,
      revertPlan.proposal!
    );
    assert.equal(commitRevert.ok, true);
    if (!commitRevert.ok) return;

    const finalText = manuscriptSections(commitRevert.project)[0].text;
    assert.ok(finalText.startsWith('Rain lashed the pier. '));
    assert.ok(!finalText.includes('tarnished brass key'));

    // Now test conflict refusal when the applied span was overwritten by a later edit
    const overwrittenProject: CreativeProject = structuredClone(commitLater.project);
    const latestVer = overwrittenProject.narrative!.versions.find(
      (v) => v.id === overwrittenProject.snapshot.manuscriptVersionId
    )!;
    const sec1VerId = latestVer.sectionVersionIds[0];
    const sec1Ver = overwrittenProject.narrative!.sectionVersions.find(
      (sv) => sv.id === sec1VerId
    )!;
    sec1Ver.section.text = sec1Ver.section.text.replace('tarnished brass key', 'silver compass');
    const blockedPlan = buildSafeSelectiveRevertProposal(overwrittenProject, receiptA);
    assert.equal(blockedPlan.ok, false);
    assert.ok(blockedPlan.conflicts.length >= 1);
  });
});

describe('WP05 D7: Real Express Routes Strict Zod Validation & Fail-Closed Remote Errors (D-14)', () => {
  function startTestServer(overrides: Partial<AiServiceHandlers> = {}) {
    const app = express();
    app.use(express.json());
    const handlers: AiServiceHandlers = {
      analyzeBeliefGraph: async () => ({ entities: [], relationships: [] }),
      generateClarificationsList: async () => [],
      refinePromptText: async (p) => p,
      generateStoryText: async () => '',
      generateImagesBatch: async () => ({ images: [], requestedCount: 0, failedCount: 0, warning: null }),
      hasConfiguredGeminiKey: () => false,
      simulateStoryLabScenario: async () => {
        throw new AppApiError('INTERNAL_ERROR', 'Upstream provider unreachable', 503);
      },
      speculateNarrativeImpact: async () => {
        throw new AppApiError('INTERNAL_ERROR', 'Upstream provider unreachable', 503);
      },
      compareAlternativeProjectsAi: async () => ({
        narrativeDivergenceSummary: 'Branch B intensifies personal betrayal.',
        characterArcDifferences: ['Aria acts proactively earlier.'],
        thematicTradeoffs: ['Sharper thriller pacing over slow mystery.'],
        pacingAndToneNotes: ['Voss reveals the relay in Chapter 4 instead of Chapter 7.'],
        coverageNote: 'Qualitative AI comparison — no numeric scores.',
      }),
      ...overrides,
    };
    app.use('/api', createApiRouter(handlers));
    return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
      });
    });
  }

  it('rejects malformed payloads with 400 and fails closed (503) without fabricated fallback on upstream failure', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      // 1. Invalid Story Lab payload -> 400
      const badLab = await fetch(`${baseUrl}/api/narrative/lab/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflowKind: 'invalid-kind', premise: '' }),
      });
      assert.equal(badLab.status, 400);

      // 2. Valid Story Lab payload with unavailable provider -> 503 fail-closed (no fake 200)
      const failLab = await fetch(`${baseUrl}/api/narrative/lab/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: 'proj_1',
          baseRevision: 3,
          sandboxId: 'lab_1',
          workflowKind: 'what-if',
          premise: 'What if Voss destroys the relay before Chapter 7?',
          sections: [{ id: 'sec_ch1', title: 'Ch1', text: 'Aria inspected the watch.' }],
        }),
      });
      assert.equal(failLab.status, 503);

      // 3. Valid Impact Speculate payload with unavailable provider -> 503 fail-closed
      const failImpact = await fetch(`${baseUrl}/api/narrative/impact/speculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: 'proj_1',
          baseRevision: 3,
          proposalTitle: 'Reveal Voss',
          directChangesSummary: ['Update Captain Voss Role to Relay Architect'],
          affectedSections: [],
          affectedEntities: ['Captain Voss'],
        }),
      });
      assert.equal(failImpact.status, 503);

      // 4. Valid Alternative Compare payload -> 200 structured qualitative response
      const okCompare = await fetch(`${baseUrl}/api/narrative/alternatives/compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leftProjectName: 'Original',
          rightProjectName: 'Darker Branch',
          leftSummary: {
            sectionSnippets: [{ title: 'Ch1', excerpt: 'Aria inspected the watch.' }],
            entities: ['Aria', 'Captain Voss'],
            storyBible: { tone: 'Mystery' },
          },
          rightSummary: {
            sectionSnippets: [{ title: 'Ch1', excerpt: 'Aria confronted Voss at the pier.' }],
            entities: ['Aria', 'Captain Voss'],
            storyBible: { tone: 'Thriller' },
          },
          localDiffSummary: 'Ch4 modified; Voss updated.',
        }),
      });
      assert.equal(okCompare.status, 200);
      const body = (await okCompare.json()) as { narrativeDivergenceSummary?: string };
      assert.ok(body.narrativeDivergenceSummary?.includes('betrayal'));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
