import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSampleProject } from '../lib/canonicalModel.ts';
import {
  manuscriptSections,
  narrativeBase,
  prepareManuscriptChange,
} from '../lib/narrative/manuscriptModel.ts';
import { createUndoRedoState } from '../lib/historyEngine.ts';
import { validateNarrativeRecords } from '../lib/narrative/evidenceRegistry.ts';
import { createBackup, verifyBackup } from '../lib/narrative/recovery.ts';
import { createCreativeLockRecord } from '../lib/narrative/proposals/creativeLocks.ts';
import {
  createUnifiedProposalEnvelope,
  prepareUnifiedProposalAtomicCommit,
} from '../lib/narrative/proposals/unifiedProposalEngine.ts';
import { createStoryLabSandbox, relaxLockInSandbox } from '../lib/narrative/storyLab/storyLabEngine.ts';
import {
  buildSafeSelectiveRevertProposal,
  createAppliedProposalReceipt,
} from '../lib/narrative/impact/impactAndRevertEngine.ts';
import {
  buildStoryMultiverseGraph,
  cloneProjectAsIndependentAlternative,
  compareProjectsLocally,
} from '../lib/narrative/multiverse/alternativeProjectEngine.ts';
import {
  buildSelectiveTransferPlan,
  compileSelectiveTransferProposal,
  type SelectiveTransferDecision,
} from '../lib/narrative/multiverse/selectiveTransferEngine.ts';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  type ReaderPerspectiveState,
} from '../lib/narrative/readerScope.ts';
import type { CreativeProject } from '../shared/types.ts';

function buildCompleteOriginProject(): CreativeProject {
  const base = { ...createSampleProject(), name: 'Origin Harbor' };
  const sec1 = {
    id: 'sec_orig_1',
    kind: 'scene' as const,
    title: 'Chapter 1: Fog Pier',
    text: 'Elena unlocked the lighthouse vault and found the silver compass humming in the dark.',
    status: 'draft' as const,
  };
  const sec2 = {
    id: 'sec_orig_2',
    kind: 'scene' as const,
    title: 'Chapter 2: Harbor Council',
    text: 'Marcus warned the Harbor Council that the beacon had flickered out before dawn.',
    status: 'draft' as const,
  };
  const withMs = prepareManuscriptChange(
    base,
    createUndoRedoState(base.snapshot),
    narrativeBase(base),
    [sec1, sec2]
  );
  const seeded = withMs ? withMs.project : base;
  const nowIso = new Date().toISOString();
  const hardLock = createCreativeLockRecord({
    projectId: seeded.id,
    hardness: 'hard-structural',
    targetKind: 'entity',
    targetId: 'ent_elena',
    targetLabel: 'Elena',
    attributeKey: 'Status',
    expectedValue: 'Alive',
    ruleText: 'Elena must survive Act I.',
  });

  const rawBytes = Buffer.from('Original immutable manuscript source bytes', 'utf8');
  const rawBase64 = rawBytes.toString('base64');
  const rawDigest = crypto.createHash('sha256').update(rawBytes).digest('hex');
  const sourceText = `${sec1.text}\n\n${sec2.text}`;

  return {
    ...seeded,
    revision: 4,
    persistedRevision: 4,
    snapshot: {
      ...seeded.snapshot,
      storyBible: {
        ...seeded.snapshot.storyBible,
        setting: {
          value: 'Stormy coastal harbor with an ancient lighthouse vault.',
          status: 'confirmed',
          provenance: 'user-edit',
          updatedAt: Date.now(),
        },
        tone: {
          value: 'Atmospheric suspense',
          status: 'confirmed',
          provenance: 'user-edit',
          updatedAt: Date.now(),
        },
      },
      entities: [
        {
          id: 'ent_elena',
          name: 'Elena',
          category: 'character',
          presence_in_prompt: true,
          description: 'Lighthouse keeper guarding the harbor vault.',
          alternatives: null,
          attributes: [
            { id: 'attr_e1', name: 'Status', presence_in_prompt: true, confirmedValue: 'Alive', value: [{ name: 'Alive' }] },
          ],
        },
        {
          id: 'ent_marcus',
          name: 'Marcus',
          category: 'character',
          presence_in_prompt: true,
          description: 'Harbor engineer loyal to the council.',
          alternatives: null,
          attributes: [],
        },
      ],
      relationships: [
        {
          id: 'rel_elena_marcus',
          source: 'Elena',
          sourceId: 'ent_elena',
          target: 'Marcus',
          targetId: 'ent_marcus',
          label: 'allies with',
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
      sources: [
        {
          id: 'src_orig_1',
          version: 'v1',
          digest: rawDigest,
          text: sourceText,
          filename: 'original-harbor.txt',
          mediaType: 'text/plain',
          byteLength: rawBytes.length,
          retention: 'original-and-extracted',
          originalBytesBase64: rawBase64,
          blocks: [
            { id: 'blk_1', start: 0, end: sec1.text.length, kind: 'paragraph' },
          ],
        },
      ],
      claims: [
        {
          id: 'clm_orig_1',
          targetId: 'ent_elena',
          rationale: 'Elena is introduced unlocking the lighthouse vault.',
          approval: 'confirmed',
          epistemicKind: 'explicit',
          freshness: 'current',
          anchors: [
            {
              sourceId: 'src_orig_1',
              version: 'v1',
              digest: rawDigest,
              start: 0,
              end: 35,
              excerpt: 'Elena unlocked the lighthouse vault',
            },
          ],
        },
      ],
      issues: [],
      audit: [],
      creativeLocks: [hardLock],
      chronologyRecords: [
        {
          id: 'chr_orig_1',
          sectionId: 'sec_orig_1',
          eventLabel: 'Vault opened',
          worldTimeKind: 'relative',
          displayLabel: 'Night 1',
          precision: 'day',
          isFlashback: false,
          isFlashforward: false,
          epistemicKind: 'explicit',
          provenance: 'authored',
          confirmedByAuthor: true,
          sourceAnchors: [{ sectionId: 'sec_orig_1', sourceId: 'src_orig_1', excerpt: 'unlocked the lighthouse vault' }],
          updatedAt: nowIso,
        },
      ],
      causalEdges: [
        {
          id: 'ce_orig_1',
          causeId: 'sec_orig_1',
          causeLabel: 'Chapter 1: Fog Pier',
          effectId: 'sec_orig_2',
          effectLabel: 'Chapter 2: Harbor Council',
          relationKind: 'causes',
          epistemicKind: 'confirmed-fact',
          sectionId: 'sec_orig_1',
          confirmedByAuthor: true,
          updatedAt: nowIso,
        },
      ],
      narrativeThreads: [
        {
          id: 'thr_orig_1',
          kind: 'promise',
          title: 'Silver compass origin',
          description: 'Compass hums in the dark.',
          status: 'open',
          characterEntityId: 'ent_elena',
          setupAnchors: [{ sectionId: 'sec_orig_1', excerpt: 'silver compass humming in the dark' }],
          reminderAnchors: [],
          payoffAnchors: [],
          updatedAt: nowIso,
        },
      ],
      epistemicAssertions: [
        {
          id: 'epi_orig_1',
          holderId: 'ent_marcus',
          holderName: 'Marcus',
          claimKey: 'vault_opened',
          claimLabel: 'Lighthouse vault opened',
          claimText: 'Marcus is unaware Elena already opened the vault.',
          state: 'explicit-nonknowledge',
          sectionId: 'sec_orig_2',
          asOfPresentationOrder: 2,
          confirmedByAuthor: true,
          updatedAt: nowIso,
        },
      ],
      pinnedElements: [
        {
          id: 'pin_orig_1',
          kind: 'section',
          targetId: 'sec_orig_1',
          label: 'Chapter 1: Fog Pier',
          pinnedAt: nowIso,
        },
      ],
    },
  };
}

describe('WP05 D6: Independent Alternative Project Cloner (D-21), UIC-05 Variant Policy & Backup Roundtrip', () => {
  it('remaps every reference-bearing collection cleanly with zero dangling parent IDs, preserves immutable source bytes, and passes backup roundtrip', async () => {
    const origin = buildCompleteOriginProject();
    const originBeforeJson = JSON.stringify(origin);
    const hardLock = origin.narrative!.creativeLocks![0];

    // Create a Story Lab sandbox that relaxes the hard lock (UIC-05) and alters Elena's Status
    let sandbox = createStoryLabSandbox(origin, {
      title: 'Elena Lost at Sea Branch',
      workflowKind: 'alternative-endings',
      premise: 'Elena vanishes into the storm after lighting the beacon.',
      manuscriptHunks: [
        {
          id: 'h_alt_1',
          sectionId: 'sec_orig_1',
          sectionTitle: 'Chapter 1: Fog Pier',
          operation: 'insert',
          startOffset: manuscriptSections(origin)[0].text.length,
          endOffset: manuscriptSections(origin)[0].text.length,
          expectedText: '',
          replacementText: ' She stepped onto the storm-swept jetty and vanished.',
          rationale: 'Branch divergence.',
          dependencyIds: [],
        },
      ],
      modelOperations: [
        {
          id: 'op_alt_status',
          targetType: 'attribute',
          action: 'update',
          targetId: 'ent_elena',
          targetLabel: 'Elena',
          field: 'Status',
          beforeValue: 'Alive',
          afterValue: 'Lost at Sea',
          rationale: 'Apply sandbox relaxed-lock twist only in alternative project.',
          dependencyIds: [],
        },
      ],
    });
    sandbox = relaxLockInSandbox(sandbox, hardLock, 'Allow storm twist inside sandbox.');

    const staged = createUnifiedProposalEnvelope({
      project: origin,
      originOperation: 'story-lab',
      title: sandbox.title,
      rationale: sandbox.versions[0].premise,
      manuscriptHunks: sandbox.versions[0].manuscriptHunks,
      modelOperations: sandbox.versions[0].modelOperations,
    });

    const cloned = cloneProjectAsIndependentAlternative(origin, {
      newName: 'Origin Harbor — Storm Twist',
      stagedProposal: staged,
      originSandbox: sandbox,
      idempotencyKey: 'idem-storm-twist-01',
      existingProjects: [origin],
      readerState: DEFAULT_READER_PERSPECTIVE_STATE,
    });

    assert.equal(cloned.ok, true, cloned.ok ? '' : cloned.error);
    if (!cloned.ok) return;

    const alt = cloned.project;
    // 1. Source project is 100% untouched (including canonical hard lock!)
    assert.equal(JSON.stringify(origin), originBeforeJson);
    assert.equal(origin.narrative!.creativeLocks![0].active, true);

    // 2. Completely independent IDs across project, versions, sections, sources, entities, relationships, threads, chronology, pins
    assert.notEqual(alt.id, origin.id);
    assert.notEqual(alt.snapshot.manuscriptVersionId, origin.snapshot.manuscriptVersionId);

    const oldSectionIds = new Set(manuscriptSections(origin).map((s) => s.id));
    const newSectionIds = new Set(manuscriptSections(alt).map((s) => s.id));
    for (const id of newSectionIds) assert.equal(oldSectionIds.has(id), false);

    const oldEntityIds = new Set(origin.snapshot.entities.map((e) => e.id));
    const newEntityIds = new Set(alt.snapshot.entities.map((e) => e.id));
    for (const id of newEntityIds) assert.equal(oldEntityIds.has(id), false);

    // Verify zero dangling old section/entity/source IDs in remapped collections
    const altNarrative = alt.narrative!;
    assert.ok(newSectionIds.has(altNarrative.chronologyRecords![0].sectionId));
    assert.ok(newSectionIds.has(altNarrative.causalEdges![0].causeId));
    assert.ok(newSectionIds.has(altNarrative.causalEdges![0].effectId));
    assert.ok(newSectionIds.has(altNarrative.narrativeThreads![0].setupAnchors[0].sectionId));
    assert.ok(newEntityIds.has(altNarrative.narrativeThreads![0].characterEntityId!));
    assert.ok(newEntityIds.has(altNarrative.epistemicAssertions![0].holderId));
    assert.ok(newSectionIds.has(altNarrative.pinnedElements![0].targetId));

    // Verify immutable original source bytes & digest preserved identically
    assert.equal(
      altNarrative.sources[0].originalBytesBase64,
      origin.narrative!.sources[0].originalBytesBase64
    );
    assert.equal(altNarrative.sources[0].digest, origin.narrative!.sources[0].digest);
    assert.notEqual(altNarrative.sources[0].id, origin.narrative!.sources[0].id);

    // Verify staged proposal actually applied inside the NEW alternative clone with UIC-05 variant lock relaxed
    const altElena = alt.snapshot.entities.find((e) => e.name === 'Elena');
    assert.equal(
      altElena?.attributes.find((a) => a.name === 'Status')?.confirmedValue,
      'Lost at Sea'
    );
    assert.ok(manuscriptSections(alt)[0].text.includes('storm-swept jetty'));
    assert.equal(altNarrative.creativeLocks![0].active, false);

    // 3. validateNarrativeRecords passes cleanly (throws if any schema or anchor invariant fails)
    assert.doesNotThrow(() => validateNarrativeRecords(alt));

    // 4. Backup & restore roundtrip passes cleanly (verifies SHA-256 + retained source bytes + full narrative schema)
    const backup = await createBackup(alt, 'manual');
    const restoredProject = await verifyBackup(backup);
    assert.equal(restoredProject.id, alt.id);
    assert.equal(
      restoredProject.narrative?.sources[0].originalBytesBase64,
      origin.narrative!.sources[0].originalBytesBase64
    );

    // 5. Idempotency protection on duplicate clicks/retries
    const duplicate = cloneProjectAsIndependentAlternative(origin, {
      newName: 'Origin Harbor — Storm Twist',
      stagedProposal: staged,
      originSandbox: sandbox,
      idempotencyKey: 'idem-storm-twist-01',
      existingProjects: [origin, alt],
      readerState: DEFAULT_READER_PERSPECTIVE_STATE,
    });
    assert.equal(duplicate.ok, true);
    if (duplicate.ok) {
      assert.equal(duplicate.idempotentHit, true);
      assert.equal(duplicate.project.id, alt.id);
    }

    // 6. Reader Mode refusal (D-18)
    const readerState: ReaderPerspectiveState = {
      ...DEFAULT_READER_PERSPECTIVE_STATE,
      mode: 'reader',
      readerCutoffOrder: 1,
    };
    const blockedInReader = cloneProjectAsIndependentAlternative(origin, {
      newName: 'Blocked',
      readerState,
    });
    assert.equal(blockedInReader.ok, false);
  });
});

describe('WP05 D6: Story Multiverse Lineage (Deleted-Parent Resilient), Local Comparison & Selective Transfer', () => {
  it('renders Multiverse graph cleanly even when the parent project is deleted and compares locally without numeric quality scores', () => {
    const origin = buildCompleteOriginProject();
    const branchA = cloneProjectAsIndependentAlternative(origin, {
      newName: 'Origin Harbor — Branch A',
    });
    const branchB = cloneProjectAsIndependentAlternative(origin, {
      newName: 'Origin Harbor — Branch B',
    });
    assert.equal(branchA.ok && branchB.ok, true);
    if (!branchA.ok || !branchB.ok) return;

    // Delete parent from the projects list -> siblings still show lineage + parentDeleted: true
    const graphWithoutParent = buildStoryMultiverseGraph([branchA.project, branchB.project]);
    assert.equal(graphWithoutParent.length, 2);
    for (const node of graphWithoutParent) {
      assert.equal(node.parentDeleted, true);
      assert.equal(node.parentProjectName, origin.name);
      assert.equal(node.parentProjectId, origin.id);
      assert.equal(node.isAlternative, true);
    }

    // Local exact comparison produces zero numeric quality scores
    const diff = compareProjectsLocally(origin, branchA.project);
    assert.equal(diff.summaryCounts.modifiedSections, 0);
    assert.equal('qualityScore' in diff, false);
    assert.equal('qualityScore' in diff.summaryCounts, false);
  });

  it('refuses silent name-only merge, enforces dependency checks, applies Selective Transfer target-only via E3, and supports Safe Selective Revert', () => {
    const origin = buildCompleteOriginProject();
    const cloned = cloneProjectAsIndependentAlternative(origin, {
      newName: 'Origin Harbor — Alternate',
    });
    assert.equal(cloned.ok, true);
    if (!cloned.ok) return;

    let alt = cloned.project;
    // Mutate Chapter 1 & add a brand-new character + relationship inside `alt`
    const altSections = manuscriptSections(alt).map((s, i) =>
      i === 0 ? { ...s, text: `${s.text} Captain Mira arrived with the harbor blueprint.` } : s
    );
    const updatedAltMs = prepareManuscriptChange(
      alt,
      createUndoRedoState(alt.snapshot),
      narrativeBase(alt),
      altSections
    );
    if (updatedAltMs) alt = updatedAltMs.project;
    alt.snapshot.entities.push({
      id: 'ent_mira_alt',
      name: 'Captain Mira',
      category: 'character',
      presence_in_prompt: true,
      description: 'Smuggler captain carrying the original blueprint.',
      alternatives: null,
      attributes: [],
    });
    alt.snapshot.relationships.push({
      id: 'rel_mira_elena_alt',
      source: 'Captain Mira',
      sourceId: 'ent_mira_alt',
      target: 'Elena',
      targetId: alt.snapshot.entities[0].id,
      label: 'mentors',
    });

    // 1. Transfer from lineage-linked Alternative -> Origin
    const plan = buildSelectiveTransferPlan(alt, origin);
    const secCand = plan.candidates.find((c) => c.kind === 'section-text');
    const miraCand = plan.candidates.find(
      (c) => c.kind === 'entity' && c.sourceLabel === 'Captain Mira'
    );
    const relCand = plan.candidates.find(
      (c) => c.kind === 'relationship' && c.sourceLabel.includes('Captain Mira')
    );
    assert.ok(secCand && miraCand && relCand);
    assert.equal(secCand.matchConfidence, 'lineage-matched');
    assert.equal(miraCand.matchConfidence, 'new-in-target');

    // Dependency enforcement: selecting relationship WITHOUT endpoint entity Mira MUST be blocked!
    const missingDepDecisions: SelectiveTransferDecision[] = [
      { candidateId: relCand.id, selected: true, resolution: 'create-new' },
    ];
    const blockedDep = compileSelectiveTransferProposal({
      sourceProject: alt,
      targetProject: origin,
      plan,
      decisions: missingDepDecisions,
    });
    assert.equal(blockedDep.ok, false);
    assert.ok(blockedDep.errors.some((e) => e.includes('depends on')));

    // Selecting Mira + relationship + lineage-matched section succeeds into target-only E3 proposal!
    const validDecisions: SelectiveTransferDecision[] = [
      { candidateId: secCand.id, selected: true, resolution: 'map-to-existing' },
      { candidateId: miraCand.id, selected: true, resolution: 'create-new' },
      { candidateId: relCand.id, selected: true, resolution: 'create-new' },
    ];
    const compiled = compileSelectiveTransferProposal({
      sourceProject: alt,
      targetProject: origin,
      plan,
      decisions: validDecisions,
    });
    assert.equal(compiled.ok, true, compiled.errors.join('; '));
    assert.ok(compiled.proposal);
    assert.equal(compiled.proposal!.originOperation, 'selective-transfer');

    // Commit transfer to Origin via E3 -> Alt stays untouched, Origin receives updates + durable receipt
    const altBeforeJson = JSON.stringify(alt);
    const committed = prepareUnifiedProposalAtomicCommit(
      origin,
      createUndoRedoState(origin.snapshot),
      compiled.proposal!
    );
    assert.equal(committed.ok, true);
    if (!committed.ok) return;
    assert.equal(JSON.stringify(alt), altBeforeJson);
    assert.ok(manuscriptSections(committed.project)[0].text.includes('Captain Mira arrived'));
    assert.ok(committed.project.snapshot.entities.some((e) => e.name === 'Captain Mira'));

    // Safe Selective Revert of the applied transfer works cleanly!
    const receipt = createAppliedProposalReceipt({
      appliedProposal: committed.appliedProposal,
      inverseProposal: committed.inverseProposal,
    });
    const revertPlan = buildSafeSelectiveRevertProposal(committed.project, receipt);
    assert.equal(revertPlan.ok, true, revertPlan.summary);
    assert.ok(revertPlan.proposal);
    const reverted = prepareUnifiedProposalAtomicCommit(
      committed.project,
      committed.undoHistory,
      revertPlan.proposal!
    );
    assert.equal(reverted.ok, true);
    if (!reverted.ok) return;
    assert.ok(!manuscriptSections(reverted.project)[0].text.includes('Captain Mira arrived'));

    // 2. Unrelated projects with same entity name MUST flag 'ambiguous-name-only' and refuse silent auto-merge!
    const unrelatedTarget = { ...createSampleProject(), name: 'Unrelated Novel' };
    unrelatedTarget.snapshot.entities = [
      {
        id: 'ent_unrelated_elena',
        name: 'Elena',
        category: 'character',
        presence_in_prompt: true,
        description: 'A completely different character who shares the name Elena.',
        alternatives: null,
        attributes: [],
      },
    ];
    const unrelatedPlan = buildSelectiveTransferPlan(origin, unrelatedTarget);
    const elenaCandidate = unrelatedPlan.candidates.find(
      (c) => c.kind === 'entity' && c.sourceLabel === 'Elena'
    );
    assert.ok(elenaCandidate);
    assert.equal(elenaCandidate.matchConfidence, 'ambiguous-name-only');
    assert.equal(elenaCandidate.requiresExplicitDisambiguation, true);

    // Selecting ambiguous candidate with 'map-to-existing' without explicitTargetId MUST be rejected!
    const badAmbiguous = compileSelectiveTransferProposal({
      sourceProject: origin,
      targetProject: unrelatedTarget,
      plan: unrelatedPlan,
      decisions: [{ candidateId: elenaCandidate.id, selected: true, resolution: 'map-to-existing' }],
    });
    assert.equal(badAmbiguous.ok, false);
    assert.ok(badAmbiguous.errors.some((e) => e.toLowerCase().includes('ambiguous') || e.toLowerCase().includes('explicit')));

    // Explicit author disambiguation (`create-new`) succeeds cleanly without overwriting unrelated Elena!
    const okAmbiguous = compileSelectiveTransferProposal({
      sourceProject: origin,
      targetProject: unrelatedTarget,
      plan: unrelatedPlan,
      decisions: [{ candidateId: elenaCandidate.id, selected: true, resolution: 'create-new' }],
    });
    assert.equal(okAmbiguous.ok, true, okAmbiguous.errors.join('; '));
  });
});
