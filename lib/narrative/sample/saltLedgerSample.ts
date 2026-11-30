/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CreativeProject } from '../../../shared/types.ts';
import { createEmptyStoryBible, makeStableId } from '../../canonicalModel.ts';
import { createUndoRedoState } from '../../historyEngine.ts';
import { narrativeBase, prepareManuscriptChange } from '../manuscriptModel.ts';
import {
  computeProjectBaseSnapshotDigest,
  createUnifiedProposalEnvelope,
} from '../proposals/unifiedProposalEngine.ts';
import { validateNarrativeRecords } from '../evidenceRegistry.ts';
import { migrateProjectPayload } from '../../storage/migration.ts';

export const SALT_LEDGER_SAMPLE_TITLE = 'The Salt Ledger / Tuz Defteri (Sample)';

const SAMPLE_SOURCE_TEXT = `Harbor Gazette Archive — Excerpt (14 Ağustos 1954)
The salt barge "Marmara III" anchored off the old lighthouse two hours before storm warning.
Watchman Kerem recorded a shipment of 40 crates in the salt ledger, but Harbor Master Halit countersigned only 28.
In the 1961 winter gale, the Fresnel lantern lens shattered completely and was never replaced.
Defne kept the brass ledger key hidden inside the salt cellar until the autumn inquiry.`;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Builds a deterministic, isolated, clearly labeled bilingual-compatible sample story
 * ("The Salt Ledger / Tuz Defteri") accessible ONLY via explicit user action ("Explore Sample").
 * Validated against strict narrativeSchemas before returning. Zero fabricated AI usage.
 */
export async function createSaltLedgerSampleProject(
  existingProjectIds: ReadonlySet<string> = new Set()
): Promise<CreativeProject> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  let projectId = 'sample_salt_ledger_v1';
  let suffix = 2;
  while (existingProjectIds.has(projectId)) {
    projectId = `sample_salt_ledger_v1_${suffix++}`;
  }

  const entKeremId = makeStableId('ent_kerem');
  const entDefneId = makeStableId('ent_defne');
  const entHalitId = makeStableId('ent_halit');
  const entLensId = makeStableId('ent_lens');
  const entLedgerId = makeStableId('ent_ledger');

  const relKeremDefneId = makeStableId('rel_kd');
  const relKeremHalitId = makeStableId('rel_kh');

  const sourceBytes = new TextEncoder().encode(SAMPLE_SOURCE_TEXT);
  const sourceDigest = await sha256Hex(sourceBytes);
  const sourceId = makeStableId('src_salt');
  const sourceVersion = '1';

  const storyBible = createEmptyStoryBible(now);
  storyBible.genre = {
    value: 'Coastal Historical Mystery (Bilingual EN/TR Sample)',
    status: 'confirmed',
    provenance: 'user-edit',
    updatedAt: now,
  };
  storyBible.setting = {
    value: 'Ayvalık & Marmara Lighthouse Pier, 1954–1968',
    status: 'confirmed',
    provenance: 'user-edit',
    updatedAt: now,
  };
  storyBible.themes = {
    value: 'Fourteen years after a missing cargo entry in the Tuz Defteri, Defne reopens her late uncle Kerem’s ledger.',
    status: 'confirmed',
    provenance: 'user-edit',
    updatedAt: now,
  };
  storyBible.tone = {
    value: 'Quietly atmospheric, grounded, investigative',
    status: 'confirmed',
    provenance: 'user-edit',
    updatedAt: now,
  };
  storyBible.centralConflict = {
    value: 'Uncovering why twelve salt crates vanished in 1954 without endangering the lighthouse witnesses.',
    status: 'confirmed',
    provenance: 'user-edit',
    updatedAt: now,
  };

  const baseSnap: CreativeProject['snapshot'] = {
    mode: 'story',
    originalIdea:
      'Synthetic sample project: The Salt Ledger / Tuz Defteri — coastal harbor mystery spanning 1954 and 1968.',
    refinedPrompt:
      'A grounded historical mystery set around a coastal salt warehouse and a shattered 1961 lighthouse Fresnel lens.',
    freeformNotes:
      'Bilingual English/Turkish synthetic sample story for exploring Story Development, Story Lab, and Backup/Recovery safely.',
    entities: [
      {
        id: entKeremId,
        name: 'Kerem',
        category: 'character',
        presence_in_prompt: true,
        alternatives: null,
        status: 'confirmed',
        description: 'Former harbor watchman who recorded the original 40-crate salt entry on 14 Ağustos 1954.',
        attributes: [
          {
            name: 'Role',
            presence_in_prompt: true,
            value: [{ name: 'Harbor Watchman' }],
            confirmedValue: 'Harbor Watchman',
            status: 'confirmed',
          },
          {
            name: 'Secret',
            presence_in_prompt: true,
            value: [{ name: 'Kept a duplicate salt tally page' }],
            confirmedValue: 'Kept a duplicate salt tally page',
            status: 'confirmed',
          },
        ],
      },
      {
        id: entDefneId,
        name: 'Defne',
        category: 'character',
        presence_in_prompt: true,
        alternatives: null,
        status: 'confirmed',
        description: 'Archivist and Kerem’s niece investigating the discrepancy in 1968.',
        attributes: [
          {
            name: 'Role',
            presence_in_prompt: true,
            value: [{ name: 'Archivist' }],
            confirmedValue: 'Archivist',
            status: 'confirmed',
          },
          {
            name: 'Possession',
            presence_in_prompt: true,
            value: [{ name: 'Brass ledger key' }],
            confirmedValue: 'Brass ledger key',
            status: 'confirmed',
          },
        ],
      },
      {
        id: entHalitId,
        name: 'Harbor Master Halit',
        category: 'character',
        presence_in_prompt: true,
        alternatives: null,
        status: 'confirmed',
        description: 'Port authority official who countersigned only 28 crates during the 1954 storm.',
        attributes: [
          {
            name: 'Role',
            presence_in_prompt: true,
            value: [{ name: 'Harbor Master' }],
            confirmedValue: 'Harbor Master',
            status: 'confirmed',
          },
          {
            name: 'Stance',
            presence_in_prompt: true,
            value: [{ name: 'Insists the missing 12 crates were lost to sea spray' }],
            confirmedValue: 'Insists the missing 12 crates were lost to sea spray',
            status: 'confirmed',
          },
        ],
      },
      {
        id: entLensId,
        name: 'Fresnel Lantern Lens',
        category: 'object',
        presence_in_prompt: true,
        alternatives: null,
        status: 'confirmed',
        description: 'Old lighthouse prism lens shattered during the 1961 winter gale.',
        attributes: [
          {
            name: 'Condition',
            presence_in_prompt: true,
            value: [{ name: 'Shattered in 1961 winter gale' }],
            confirmedValue: 'Shattered in 1961 winter gale',
            status: 'confirmed',
          },
        ],
      },
      {
        id: entLedgerId,
        name: 'The Salt Ledger (Tuz Defteri)',
        category: 'object',
        presence_in_prompt: true,
        alternatives: null,
        status: 'confirmed',
        description: 'Canvas-bound port register containing the altered 14 Ağustos 1954 shipping totals.',
        attributes: [
          {
            name: 'Discrepancy',
            presence_in_prompt: true,
            value: [{ name: '40 crates recorded vs 28 countersigned' }],
            confirmedValue: '40 crates recorded vs 28 countersigned',
            status: 'confirmed',
          },
        ],
      },
    ],
    relationships: [
      {
        id: relKeremDefneId,
        source: 'Kerem',
        target: 'Defne',
        sourceId: entKeremId,
        targetId: entDefneId,
        status: 'confirmed',
        label: 'uncle-and-confidante',
        evidenceExcerpt: 'Kerem entrusted the brass ledger key to Defne before his illness.',
      },
      {
        id: relKeremHalitId,
        source: 'Kerem',
        target: 'Harbor Master Halit',
        sourceId: entKeremId,
        targetId: entHalitId,
        status: 'confirmed',
        label: 'disputed-manifest',
        evidenceExcerpt: 'Kerem challenged Halit’s reduced count of 28 crates.',
      },
    ],
    storyBible,
    clarifications: [],
    decisions: [],
    answeredQuestions: [],
    skippedQuestions: [],
  };

  let proj: CreativeProject = {
    schemaVersion: 3,
    revision: 1,
    persistedRevision: undefined,
    id: projectId,
    name: existingProjectIds.has('sample_salt_ledger_v1')
      ? `${SALT_LEDGER_SAMPLE_TITLE} #${suffix - 1}`
      : SALT_LEDGER_SAMPLE_TITLE,
    createdAt: now,
    updatedAt: now,
    snapshot: baseSnap,
    artifacts: [],
    revisions: [
      {
        id: makeStableId('rev'),
        revisionNumber: 1,
        timestamp: now,
        label: 'Seeded Sample Project',
        summary: 'Created isolated synthetic sample story "The Salt Ledger / Tuz Defteri".',
        changeCount: 0,
        snapshot: structuredClone(baseSnap),
      },
    ],
  };

  const ch1Id = makeStableId('sec_ch1');
  const ch2Id = makeStableId('sec_ch2');
  const ch3Id = makeStableId('sec_ch3');

  const ch1Text =
    'Defne unlocked the damp harbor registry before dawn. Beside the cracked inkwell lay the canvas-bound Tuz Defteri, its salt-stiff pages still smelling of pine resin. Under the torn margin of 1968, someone had penciled a single date: 14 Ağustos 1954.';
  const ch2Text =
    '— On iki sandık denize düşmedi, dedi Kerem fenerin merdiveninde durarak.\nFlashback — 14 Ağustos 1954: Rain lashed the pier as Marmara III rocked against the pilings. Harbor Master Halit folded the wet manifest into his wool coat without looking up at the tower.';
  const ch3Text =
    'Up in the dark lantern gallery, the Fresnel lens lay in grey splinters behind its iron frame, broken ever since the 1961 winter gale. Defne turned the brass key between her fingers and wondered why Halit still kept the lighthouse log locked.';

  const prepared = prepareManuscriptChange(
    proj,
    createUndoRedoState(proj.snapshot, proj.revisions),
    narrativeBase(proj),
    [
      {
        id: ch1Id,
        kind: 'chapter',
        title: 'Chapter 1: The Brass Key (1968)',
        text: ch1Text,
        chronology: '1968-10-04',
        characters: 'Defne',
        location: 'Harbor Registry',
        status: 'draft',
      },
      {
        id: ch2Id,
        kind: 'scene',
        title: 'Scene 2: Flashback — 14 Ağustos 1954',
        text: ch2Text,
        chapterId: ch1Id,
        chronology: '1954-08-14',
        characters: 'Kerem, Harbor Master Halit',
        location: 'Lighthouse Pier',
        status: 'draft',
      },
      {
        id: ch3Id,
        kind: 'chapter',
        title: 'Chapter 2: The Dark Lantern Gallery (1968)',
        text: ch3Text,
        chronology: '1968-10-05',
        characters: 'Defne',
        location: 'Marmara Lighthouse',
        status: 'draft',
      },
    ]
  );
  if (prepared) {
    proj = {
      ...prepared.project,
      persistedRevision: undefined,
    };
  }

  const lockId = makeStableId('lock_lens');
  const chrono1Id = makeStableId('chr_1954');
  const chrono2Id = makeStableId('chr_1968');
  const threadMysteryId = makeStableId('thr_crates');
  const threadClueId = makeStableId('thr_key');
  const sessionId = makeStableId('csess_sample');
  const ideaId = makeStableId('cidea_sample');
  const sandboxId = makeStableId('slab_sample');
  const sandboxVersionId = makeStableId('sver_sample');
  const devSessionId = makeStableId('dev_sample');
  const qaId = makeStableId('qa_sample');
  const issueId = makeStableId('iss_sample');

  const baseDigest = computeProjectBaseSnapshotDigest(proj);
  const lensQuote = 'In the 1961 winter gale, the Fresnel lantern lens shattered completely and was never replaced.';
  const lensQuoteStart = SAMPLE_SOURCE_TEXT.indexOf(lensQuote);
  const lensQuoteEnd = lensQuoteStart + lensQuote.length;

  const sampleProposal = createUnifiedProposalEnvelope({
    project: proj,
    originOperation: 'creative-session',
    title: 'Sample Proposal: Tighten Chapter 1 opening line',
    rationale:
      'Seeded unreviewed E3 proposal showing exact offset targeting before author approval.',
    manuscriptHunks: [
      {
        id: makeStableId('hunk'),
        sectionId: ch1Id,
        sectionTitle: 'Chapter 1: The Brass Key (1968)',
        operation: 'replace',
        startOffset: 0,
        endOffset: 52,
        expectedText: ch1Text.slice(0, 52),
        replacementText: 'Defne unlocked the damp harbor registry at first light.',
        rationale: 'Illustrative unreviewed line edit (seeded sample — never auto-applied).',
        dependencyIds: [],
      },
    ],
    modelOperations: [],
  });

  proj = {
    ...proj,
    narrative: {
      ...(proj.narrative ?? {
        versions: [],
        sectionVersions: [],
        sources: [],
        claims: [],
        issues: [],
        audit: [],
      }),
      sources: [
        {
          id: sourceId,
          version: sourceVersion,
          digest: sourceDigest,
          filename: 'harbor-gazette-1954-sample.txt',
          mediaType: 'text/plain',
          byteLength: sourceBytes.byteLength,
          retention: 'original-and-extracted',
          originalBytesBase64: bytesToBase64(sourceBytes),
          parserVersion: 'sample-fixture-v1',
          createdAt: now,
          text: SAMPLE_SOURCE_TEXT,
          blocks: [
            {
              id: makeStableId('blk'),
              start: 0,
              end: SAMPLE_SOURCE_TEXT.length,
              kind: 'paragraph',
              label: 'Harbor Gazette Sample Excerpt',
            },
          ],
        },
      ],
      creativeLocks: [
        {
          id: lockId,
          projectId,
          scope: 'project',
          hardness: 'hard-structural',
          targetKind: 'attribute',
          targetId: entLensId,
          targetLabel: 'Fresnel Lantern Lens',
          attributeKey: 'Condition',
          expectedValue: 'Shattered in 1961 winter gale',
          forbidMutation: true,
          ruleText:
            'The Fresnel lens shattered in the 1961 winter gale and cannot shine intact in 1968.',
          active: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
        },
      ],
      chronologyRecords: [
        {
          id: chrono1Id,
          sectionId: ch2Id,
          eventLabel: 'Marmara III 40-vs-28 Crate Dispute',
          worldTimeKind: 'absolute',
          isoStart: '1954-08-14',
          displayLabel: '14 Ağustos 1954',
          precision: 'day',
          isFlashback: true,
          isFlashforward: false,
          epistemicKind: 'explicit',
          provenance: 'authored',
          confirmedByAuthor: true,
          sourceAnchors: [
            {
              sectionId: ch2Id,
              startOffset: 0,
              endOffset: 72,
              excerpt: '14 Ağustos 1954',
              sourceId,
            },
          ],
          updatedAt: nowIso,
        },
        {
          id: chrono2Id,
          sectionId: ch1Id,
          eventLabel: 'Defne Reopens the Salt Ledger',
          worldTimeKind: 'absolute',
          isoStart: '1968-10-04',
          displayLabel: '4 October 1968',
          precision: 'day',
          isFlashback: false,
          isFlashforward: false,
          epistemicKind: 'explicit',
          provenance: 'authored',
          confirmedByAuthor: true,
          sourceAnchors: [],
          updatedAt: nowIso,
        },
      ],
      relativeTemporalEdges: [
        {
          id: makeStableId('tedge'),
          sourceRecordId: chrono1Id,
          targetRecordId: chrono2Id,
          relation: 'before',
          evidence: 'The 1954 harbor discrepancy precedes Defne’s 1968 investigation by 14 years.',
          epistemicKind: 'explicit',
          confirmedByAuthor: true,
          updatedAt: nowIso,
        },
      ],
      causalEdges: [
        {
          id: makeStableId('cedge'),
          causeId: ch2Id,
          causeLabel: 'Halit countersigns 28 instead of 40 crates',
          effectId: ch1Id,
          effectLabel: 'Defne inherits the brass key and opens the ledger in 1968',
          relationKind: 'causes',
          epistemicKind: 'explicit',
          sectionId: ch2Id,
          confirmedByAuthor: true,
          updatedAt: nowIso,
        },
      ],
      epistemicAssertions: [
        {
          id: makeStableId('epi_1'),
          holderId: entDefneId,
          holderName: 'Defne',
          claimKey: 'missing-12-salt-crates',
          claimLabel: 'Missing 12 salt crates',
          claimText:
            'Defne suspects the 1954 ledger discrepancy was intentional, but does not yet know where the 12 crates went.',
          state: 'suspects',
          asOfPresentationOrder: 1,
          asOfSectionId: ch1Id,
          evidenceQuote: 'someone had penciled a single date: 14 Ağustos 1954.',
          sectionId: ch1Id,
          confirmedByAuthor: true,
          updatedAt: nowIso,
        },
      ],
      narrativeThreads: [
        {
          id: threadMysteryId,
          kind: 'promise',
          title: 'What was inside the 12 uncounted salt crates?',
          description: 'Deliberate central mystery anchored in 14 Ağustos 1954.',
          status: 'deliberate-mystery',
          characterEntityId: entHalitId,
          setupAnchors: [
            {
              sectionId: ch2Id,
              excerpt: 'On iki sandık denize düşmedi',
            },
          ],
          reminderAnchors: [],
          payoffAnchors: [],
          updatedAt: nowIso,
        },
        {
          id: threadClueId,
          kind: 'thread',
          title: 'Why is the lighthouse log still locked in 1968?',
          description: 'Clue linking the brass ledger key to the lantern gallery.',
          status: 'open',
          characterEntityId: entDefneId,
          setupAnchors: [
            {
              sectionId: ch3Id,
              excerpt: 'kept the lighthouse log locked',
            },
          ],
          reminderAnchors: [],
          payoffAnchors: [],
          updatedAt: nowIso,
        },
      ],
      creativeSessions: [
        {
          id: sessionId,
          projectId,
          title: 'Sample Brainstorm: Harbor Witness Angle',
          mode: 'discover',
          interviewMode: 'explore',
          status: 'active',
          intensity: 'balanced',
          baseRevision: proj.revision,
          baseSnapshotDigest: baseDigest,
          scope: {
            kind: 'multi-target',
            seedPrompt: 'Explore why Kerem kept a duplicate tally without telling Halit.',
            sectionIds: [ch1Id, ch2Id],
            entityIds: [entDefneId, entHalitId],
            relationshipIds: [relKeremHalitId],
            eventIds: [],
            focusSummary: 'Chapter 1 & Scene 2 (1954/1968)',
          },
          goal: 'Keep the 1961 shattered lens lock intact while deepening why Halit altered the manifest.',
          customInstruction: '',
          compassSummary: 'Grounded literary mystery & witness tension',
          preservationConstraints: ['Preserve 1961 shattered Fresnel lens canon lock.'],
          sessionLocks: [],
          activeBranchId: `${sessionId}_branch_main`,
          branches: [
            {
              id: `${sessionId}_branch_main`,
              label: 'Main Branch',
              createdAt: nowIso,
            },
          ],
          directions: [],
          ideaCardIds: [ideaId],
          questions: [],
          draftSketch: { nodes: [], edges: [] },
          stagedProposalIds: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      creativeIdeas: [
        {
          id: ideaId,
          sessionId,
          projectId,
          branchId: `${sessionId}_branch_main`,
          status: 'in-collection',
          activeVersionId: makeStableId('iver'),
          versions: [],
          combinedFromIdeaIds: [],
          tags: ['sample', 'clue'],
          notes: '',
          baseRevision: proj.revision,
          baseSnapshotDigest: baseDigest,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      developmentSessions: [
        {
          id: devSessionId,
          projectId,
          title: 'Sample Pacing Note: Flashback Transition',
          lensFamily: 'pacing-structure',
          subAction: 'pacing-check',
          scopeKind: 'scene',
          sectionIds: [ch2Id],
          chapterIds: [],
          baseRevision: proj.revision,
          customInstruction:
            'Seeded sample note: check transition clarity between 1968 dawn scene and 14 Ağustos 1954 Turkish dialogue.',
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
          wholeStoryPlan: [],
          versions: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      storyLabSandboxes: [
        {
          id: sandboxId,
          projectId,
          title: 'Sample What-If: What if the Fresnel lens survived 1961?',
          workflowKind: 'what-if',
          targetEntityIds: [],
          status: 'active',
          baseRevision: proj.revision,
          baseSnapshotDigest: baseDigest,
          baseManuscriptVersionId: proj.snapshot.manuscriptVersionId ?? makeStableId('mver'),
          activeVersionId: sandboxVersionId,
          versions: [
            {
              versionId: sandboxVersionId,
              versionNumber: 1,
              label: 'Seeded Hypothesis v1',
              premise:
                'Explore an alternate timeline where the lantern still operates in 1968 (requires relaxing the 1961 lens Hard Lock inside sandbox only).',
              hypothesisSummary:
                'Seeded non-destructive sandbox note: original canon remains untouched.',
              branchDecisions: ['Keep canonical 1961 shattered lens lock intact in Main project.'],
              manuscriptHunks: [],
              modelOperations: [],
              speculativeConsequences: [],
              createdAt: nowIso,
            },
          ],
          relaxedLocks: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      unifiedProposals: [sampleProposal],
      qaHistory: [
        {
          id: qaId,
          projectId,
          question: 'When did the Fresnel lantern lens break according to the archive?',
          mode: 'local',
          scopeKind: 'project',
          scopeLabel: 'Sample Full Project',
          readerCutoffOrder: null,
          readerCutoffCharOffset: null,
          worldTimeFilter: null,
          baseRevision: proj.revision,
          answerSummary:
            'According to Chapter 2 and the retained Harbor Gazette sample excerpt, the Fresnel lantern lens shattered during the 1961 winter gale.',
          claims: [
            {
              statement: 'The Fresnel lantern lens shattered in the 1961 winter gale.',
              supportingSourceIds: [ch3Id],
              unverifiedSourceIds: [],
              epistemicStatus: 'grounded-fact',
            },
          ],
          openGaps: ['Who ordered the missing 12 crates removed from the 1954 manifest remains open.'],
          conflictingAccounts: [],
          coverageNote: 'Seeded local sample fixture evidence (no live AI provider call).',
          omittedCount: 0,
          providerLabel: 'Seeded Local Sample Fixture',
          evidencePacket: [
            {
              sourceId: ch3Id,
              sourceKind: 'manuscript-section',
              label: 'Chapter 2: Lantern Gallery Notes (1968)',
              sectionId: ch3Id,
              excerpt: lensQuote,
            },
          ],
          suggestedStudioDirection: '',
          createdAt: nowIso,
        },
      ],
      issues: [
        {
          id: issueId,
          fingerprint: 'sample-flashback-date-marker',
          title: 'Sample Review Check: Verify 1954 vs 1968 date marker visibility',
          disposition: 'open',
          freshness: 'current',
          reason:
            'Seeded sample issue: confirm the reader clearly distinguishes the 14 Ağustos 1954 flashback from the 1968 frame.',
          anchors: [
            {
              sourceId,
              version: sourceVersion,
              digest: sourceDigest,
              start: Math.max(0, lensQuoteStart),
              end: Math.max(1, lensQuoteEnd),
              excerpt: lensQuote,
            },
          ],
          affectedTargetIds: [ch2Id, entLensId],
          severity: 'low',
          certainty: 'possible',
          source: 'local',
          category: 'chronology',
          detectedAtRevision: proj.revision,
          scopeLabel: 'Scene 2: Flashback — 14 Ağustos 1954',
          updatedAt: now,
          history: [],
        },
      ],
      audit: [
        ...(proj.narrative?.audit ?? []),
        {
          id: makeStableId('aud'),
          action: 'write',
          time: now,
          baseRevision: 1,
          resultRevision: proj.revision,
          reason:
            '[sample-story:salt-ledger] Seeded isolated synthetic sample project "The Salt Ledger / Tuz Defteri" (no AI requests executed).',
        },
      ],
    },
  };

  // Populate the single version entry inside the seeded creative idea card so it validates cleanly
  const firstIdea = proj.narrative?.creativeIdeas?.[0];
  if (firstIdea) {
    firstIdea.versions = [
      {
        versionId: firstIdea.activeVersionId,
        versionNumber: 1,
        title: 'Seeded Idea: Customs seal hidden under the salt cellar floorboards',
        summary:
          'Non-canonical seeded example idea showing how Studio ideas wait for explicit author review.',
        rationale: 'Connects the brass key to an earlier 1954 witness clue without breaking the 1961 lens lock.',
        directionIds: [],
        epistemicStatus: 'hypothesis',
        sourceRefs: [
          {
            sourceId: ch1Id,
            sourceKind: 'manuscript-section',
            label: 'Chapter 1: The Brass Key (1968)',
            excerpt: 'Under the torn margin of 1968, someone had penciled a single date: 14 Ağustos 1954.',
          },
        ],
        assumptions: ['Assumes Kerem had private access to the salt cellar before 1961.'],
        possibleConsequences: ['Raises tension between Defne and Harbor Master Halit.'],
        isOutdated: false,
        createdAt: nowIso,
      },
    ];
  }

  // Reach fixed-point canonical migration parity so IndexedDB and localStorage mirror agree identically on reload
  const normalized = migrateProjectPayload(migrateProjectPayload(proj));
  const finalProj: CreativeProject = {
    ...normalized,
    persistedRevision: undefined,
  };

  // Self-validate strictly against canonical narrativeSchemas so sample is guaranteed sound
  validateNarrativeRecords(finalProj);
  return finalProj;
}
