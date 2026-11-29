/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProjectOverview,
  countMultilingualWords,
  deriveProjectLibraryUiState,
  filterAndSortProjectLibrary,
  isSampleStoryProject,
} from '../lib/narrative/projects/projectOverviewEngine.ts';
import {
  appendProjectLocalActivity,
  readLaunchBehaviorPreference,
  readProjectLocalActivity,
  validateResumeBreadcrumbAgainstProject,
  writeLaunchBehaviorPreference,
  type WorkspacePreferenceStorage,
} from '../lib/workspacePreference.ts';
import { createSaltLedgerSampleProject, SALT_LEDGER_SAMPLE_TITLE } from '../lib/narrative/sample/saltLedgerSample.ts';
import {
  compareProjectWithBackup,
  createFullFidelityBackup,
  inspectAndVerifyBackupPayload,
  prepareFullFidelityRestoreCopy,
  validateReplacementConfirmation,
} from '../lib/narrative/recovery/fullFidelityRecovery.ts';
import { guardActionUnderReaderScope } from '../lib/narrative/readerScope.ts';
import { validateNarrativeRecords } from '../lib/narrative/evidenceRegistry.ts';
import { createSampleProject } from '../lib/canonicalModel.ts';
import { manuscriptSections } from '../lib/narrative/manuscriptModel.ts';

function createMemoryStorage(): WorkspacePreferenceStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

test('E1: countMultilingualWords handles English and Turkish diacritics accurately', () => {
  assert.equal(countMultilingualWords(''), 0);
  assert.equal(countMultilingualWords('Işık, fırtına ve tuz defteri 1954 yılında kayboldu.'), 8);
  assert.equal(countMultilingualWords("Harbor's storm-lantern burned cleanly."), 4);
});

test('E1 & E3: Salt Ledger sample passes strict schema, has valid source SHA-256, and computes factual overview', async () => {
  const sample = await createSaltLedgerSampleProject();
  assert.equal(sample.name, SALT_LEDGER_SAMPLE_TITLE);
  assert.equal(isSampleStoryProject(sample), true);
  assert.doesNotThrow(() => validateNarrativeRecords(sample));

  // Verify collision-safe ID when creating a second sample copy
  const sample2 = await createSaltLedgerSampleProject(new Set([sample.id]));
  assert.notEqual(sample2.id, sample.id);
  assert.equal(isSampleStoryProject(sample2), true);

  const normal = createSampleProject();
  assert.equal(isSampleStoryProject(normal), false);

  const overview = computeProjectOverview({
    project: sample,
    allProjects: [sample, normal],
    browserBackups: [{ revision: sample.revision, createdAt: Date.now() }],
    browserCorruptCount: 0,
    r2Enabled: false,
    r2Receipts: [],
    recentActivity: [],
  });

  assert.equal(overview.isSampleProject, true);
  assert.ok(overview.estimatedWordCount > 80);
  assert.equal(overview.chapterCount, 2);
  assert.equal(overview.sceneCount, 1);
  assert.ok(overview.characterCount >= 2);
  assert.equal(overview.hardLockCount, 1);
  assert.equal(overview.openReviewIssueCount, 1);
  assert.equal(overview.deliberateMysteryCount, 1);
  assert.equal(overview.savedIdeaCount, 1);
  assert.equal(overview.activeCreativeSessionCount, 1);
  assert.equal(overview.developmentSessionCount, 1);
  assert.equal(overview.activeSandboxCount, 1);
  assert.equal(overview.pendingProposalCount, 1);
  assert.equal(overview.retainedOriginalSourceCount, 1);
  assert.equal(overview.backupStatus.hasVerifiedBackupForCurrentRevision, true);
  assert.equal(overview.backupStatus.r2Enabled, false);

  // Hydration parity: localStorage mirror roundtrip must match IndexedDB snapshot/narrative identically
  const { migrateProjectPayload } = await import('../lib/storage/migration.ts');
  const { isSnapshotSemanticallyEqual } = await import('../lib/historyEngine.ts');
  const { areStableValuesEqual } = await import('../lib/storage/casPolicy.ts');
  const localMirror = migrateProjectPayload(JSON.parse(JSON.stringify(sample)));
  assert.equal(isSnapshotSemanticallyEqual(localMirror.snapshot, sample.snapshot), true);
  assert.equal(areStableValuesEqual(localMirror.narrative, sample.narrative), true);
});

test('E1: Library filter, sort, UI state derivation, and D-18 Reader Mode gates work strictly', async () => {
  const sample = await createSaltLedgerSampleProject();
  const base = createSampleProject();
  const alt = {
    ...createSampleProject(),
    id: 'alt_proj_1',
    name: 'Alpha Alternative',
    revision: 9,
    updatedAt: base.updatedAt + 1000,
    narrative: {
      versions: [],
      sectionVersions: [],
      sources: [],
      claims: [],
      issues: [],
      audit: [],
      alternativeLineage: {
        parentProjectId: base.id,
        parentProjectName: base.name,
        parentBaseRevision: base.revision,
        parentBaseDigest: 'digest_alt_1',
        appliedPatchSummary: 'Branched test alternative',
        copyPolicy: 'full-independent-clone' as const,
        excludedCollections: [],
        idempotencyKey: 'alt_test_1',
        variantLockPolicyNote: 'Copied canonical project locks independently.',
        entityIdMap: {},
        sectionIdMap: {},
        createdAt: new Date().toISOString(),
      },
    },
  };

  const onlySample = filterAndSortProjectLibrary({
    projects: [base, alt, sample],
    activeProjectId: base.id,
    filter: 'sample',
  });
  assert.deepEqual(onlySample.map((p) => p.id), [sample.id]);

  const onlyAlts = filterAndSortProjectLibrary({
    projects: [base, alt, sample],
    activeProjectId: base.id,
    filter: 'alternatives',
  });
  assert.deepEqual(onlyAlts.map((p) => p.id), [alt.id]);

  const sortedByRev = filterAndSortProjectLibrary({
    projects: [base, alt, sample],
    activeProjectId: base.id,
    sort: 'revision',
  });
  assert.equal(sortedByRev[0].id, base.id); // active always pinned first
  assert.equal(sortedByRev[1].id, alt.id);

  assert.equal(
    deriveProjectLibraryUiState({ hydrationGate: 'pending', projectCount: 0 }),
    'loading'
  );
  assert.equal(
    deriveProjectLibraryUiState({ hydrationGate: 'ready', projectCount: 0 }),
    'empty'
  );
  assert.equal(
    deriveProjectLibraryUiState({ hydrationGate: 'ready', projectCount: 2, hasStorageAlert: true }),
    'error'
  );
  assert.equal(
    deriveProjectLibraryUiState({ hydrationGate: 'ready', projectCount: 2, corruptBackupCount: 1 }),
    'partial'
  );
  assert.equal(
    deriveProjectLibraryUiState({ hydrationGate: 'ready', projectCount: 2, hasUnsavedActiveChanges: true }),
    'stale'
  );
  assert.equal(
    deriveProjectLibraryUiState({ hydrationGate: 'ready', projectCount: 2 }),
    'ready'
  );

  // D-18 Reader Mode gates
  const readerActive = {
    mode: 'reader' as const,
    readerCutoffSectionId: 'sec_1',
    readerCutoffOrder: 1,
    readerCutoffCharOffset: null,
    worldTimeFilter: 'all' as const,
  };
  assert.equal(guardActionUnderReaderScope('project-overview', readerActive).allowed, false);
  assert.equal(guardActionUnderReaderScope('recovery-assistant', readerActive).allowed, false);
  const authorMode = { ...readerActive, mode: 'author' as const };
  assert.equal(guardActionUnderReaderScope('project-overview', authorMode).allowed, true);
  assert.equal(guardActionUnderReaderScope('recovery-assistant', authorMode).allowed, true);
});

test('E2: Launch preference, bounded non-prose local activity, and stale resume target validation', () => {
  const storage = createMemoryStorage();
  assert.equal(readLaunchBehaviorPreference(storage), 'resume-last');
  writeLaunchBehaviorPreference('open-library', storage);
  assert.equal(readLaunchBehaviorPreference(storage), 'open-library');

  for (let i = 0; i < 48; i++) {
    appendProjectLocalActivity(
      {
        projectId: 'proj_a',
        eventType: 'durable-save',
        summary: `Saved revision #${i}`,
        revision: i,
      },
      storage
    );
  }
  const activity = readProjectLocalActivity('proj_a', storage);
  assert.equal(activity.length, 40);
  assert.equal(activity[0].revision, 47);

  const validation = validateResumeBreadcrumbAgainstProject(
    {
      projectId: 'proj_a',
      mode: 'write',
      label: 'Write · Deleted Chapter',
      sectionId: 'sec_deleted',
      entityId: 'ent_valid',
      sessionId: 'sess_deleted',
      timestamp: Date.now(),
    },
    {
      id: 'proj_a',
      sectionIds: new Set(['sec_live']),
      entityIds: new Set(['ent_valid']),
      sessionIds: new Set(['sess_live']),
      sandboxIds: new Set(),
    }
  );
  assert.equal(validation.valid, false);
  assert.equal(validation.resolved?.sectionId, undefined);
  assert.equal(validation.resolved?.sessionId, undefined);
  assert.equal(validation.resolved?.entityId, 'ent_valid');
  assert.equal(validation.staleReasons.length, 2);
});

test('E4 & D-22/23: Full-fidelity v2 backup, tamper detection, restore copy preserves ALL WP01-WP05 records & remaps projectId', async () => {
  const sample = await createSaltLedgerSampleProject();
  // Add an in-progress analysisRun to verify restore copy pauses it safely
  const runIso = new Date().toISOString();
  const sampleWithRun = {
    ...sample,
    narrative: {
      ...sample.narrative!,
      analysisRuns: [
        {
          id: 'run_active_1',
          projectId: sample.id,
          mode: 'diagnostics' as const,
          scope: 'full' as const,
          baseRevision: sample.revision,
          baselineRevision: null,
          executionMode: 'manual-step' as const,
          status: 'in-progress' as const,
          providerLabel: 'Synthetic Local Check',
          maxCallsBudget: 2,
          maxTokensBudget: 12_000,
          callsExecuted: 1,
          tokensEstimatedTotal: 500,
          segments: [],
          crossSegmentLinks: [],
          uncoveredNotes: [],
          createdAt: runIso,
          updatedAt: runIso,
        },
      ],
    },
  };

  const backupV2 = await createFullFidelityBackup(sampleWithRun, 'Test v2 full backup');
  assert.equal(backupV2.format, 'pcc-project-backup');
  assert.equal(backupV2.version, 2);
  assert.equal(backupV2.sourceCompleteness, 'all-retained');
  assert.equal(backupV2.collectionCounts.creativeSessions, 1);
  assert.equal(backupV2.collectionCounts.storyLabSandboxes, 1);
  assert.equal(backupV2.collectionCounts.creativeLocks, 1);
  assert.equal(backupV2.collectionCounts.retainedOriginalSources, 1);

  const rawJson = JSON.stringify(backupV2);
  const inspected = await inspectAndVerifyBackupPayload(rawJson);
  assert.equal(inspected.formatVersion, 2);
  assert.equal(inspected.sha256, backupV2.sha256);
  assert.equal(inspected.sourceCompleteness, 'all-retained');

  // Tamper digest -> must fail closed
  const tampered = JSON.stringify({ ...backupV2, sha256: '0'.repeat(64) });
  await assert.rejects(() => inspectAndVerifyBackupPayload(tampered), /checksum|integrity|SHA-256/i);

  // Full-fidelity Restore as Copy (D-22/23 fix!)
  const restoredCopy = prepareFullFidelityRestoreCopy(inspected.project, new Set([sampleWithRun.id]));
  assert.notEqual(restoredCopy.id, sampleWithRun.id);
  assert.doesNotThrow(() => validateNarrativeRecords(restoredCopy));

  // Verify ALL WP01-WP05 collections preserved AND every nested projectId remapped!
  assert.equal(restoredCopy.narrative?.creativeSessions?.length, 1);
  assert.equal(restoredCopy.narrative?.creativeSessions?.[0].projectId, restoredCopy.id);
  assert.equal(restoredCopy.narrative?.creativeIdeas?.length, 1);
  assert.equal(restoredCopy.narrative?.creativeIdeas?.[0].projectId, restoredCopy.id);
  assert.equal(restoredCopy.narrative?.creativeLocks?.length, 1);
  assert.equal(restoredCopy.narrative?.creativeLocks?.[0].projectId, restoredCopy.id);
  assert.equal(restoredCopy.narrative?.developmentSessions?.length, 1);
  assert.equal(restoredCopy.narrative?.developmentSessions?.[0].projectId, restoredCopy.id);
  assert.equal(restoredCopy.narrative?.storyLabSandboxes?.length, 1);
  assert.equal(restoredCopy.narrative?.storyLabSandboxes?.[0].projectId, restoredCopy.id);
  assert.equal(restoredCopy.narrative?.unifiedProposals?.length, 1);
  assert.equal(restoredCopy.narrative?.unifiedProposals?.[0].projectId, restoredCopy.id);
  assert.equal(restoredCopy.narrative?.qaHistory?.length, 1);
  assert.equal(restoredCopy.narrative?.qaHistory?.[0].projectId, restoredCopy.id);
  assert.equal(restoredCopy.narrative?.sources?.[0].originalBytesBase64, sampleWithRun.narrative?.sources?.[0].originalBytesBase64);
  assert.equal(restoredCopy.narrative?.analysisRuns?.[0].status, 'paused');
  assert.equal(restoredCopy.narrative?.analysisRuns?.[0].projectId, restoredCopy.id);
  assert.equal(manuscriptSections(restoredCopy).length, manuscriptSections(sampleWithRun).length);

  // Comparison & replacement confirmation guard
  const diff = compareProjectWithBackup(sampleWithRun, restoredCopy);
  assert.equal(diff.sameProjectId, false);
  assert.equal(diff.wordDelta, 0);

  const badIdReplace = validateReplacementConfirmation(sampleWithRun, restoredCopy, sampleWithRun.name);
  assert.equal(badIdReplace.ok, false);

  const badNameReplace = validateReplacementConfirmation(sampleWithRun, inspected.project, 'Wrong Title');
  assert.equal(badNameReplace.ok, false);

  const validReplace = validateReplacementConfirmation(
    { ...sampleWithRun, persistedRevision: sampleWithRun.revision },
    inspected.project,
    sampleWithRun.name
  );
  assert.equal(validReplace.ok, true);
});
