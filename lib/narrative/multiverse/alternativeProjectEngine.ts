import type { CreativeProject, Entity, ProjectSnapshot, Relationship } from '../../../shared/types.ts';
import type { NarrativeRecords } from '../../../shared/narrativeTypes.ts';
import type { UnifiedManuscriptHunk, UnifiedModelOperation, UnifiedProposal } from '../../../shared/unifiedProposalTypes.ts';
import {
  alternativeProjectLineageSchema,
  type AlternativeProjectLineage,
  type StoryLabSandbox,
} from '../../../shared/storyLabTypes.ts';
import { createUndoRedoState } from '../../historyEngine.ts';
import { makeStableId } from '../../canonicalModel.ts';
import { NARRATIVE_SCHEMA_VERSION } from '../../storageEngine.ts';
import { validateNarrativeRecords } from '../evidenceRegistry.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { computeDeterministicDigest, normalizeUnicodeText } from '../memory/textNormalization.ts';
import {
  computeProjectBaseSnapshotDigest,
  createUnifiedProposalEnvelope,
  prepareUnifiedProposalAtomicCommit,
} from '../proposals/unifiedProposalEngine.ts';
import { createAppliedProposalReceipt } from '../impact/impactAndRevertEngine.ts';
import { guardActionUnderReaderScope, type ReaderPerspectiveState } from '../readerScope.ts';

/**
 * PCC-EV-WP05 D6 — Independent Alternative Project Cloner, Story Multiverse Graph,
 * and Local Exact Project Comparison Engine.
 *
 * Hard Guardrails (`CE-05.1–4`, `D-18`, `D-21`):
 * - Complete independent durable clone with exhaustive ID remapping across EVERY
 *   reference-bearing collection (`entities`, `relationships`, `versions`, `sectionVersions`,
 *   `sources`, `claims`, `issues`, `creativeLocks`, `chronologyRecords`, `relativeTemporalEdges`,
 *   `causalEdges`, `epistemicAssertions`, `narrativeThreads`, `mindMapState`, `writingMotifs`,
 *   `creativeCompass`, `connectionHypotheses`, `storySeeds`, `foreshadowingPlans`, `mysteryBoard`,
 *   `tensionAnnotations`, `pinnedElements`).
 * - Immutable retained source bytes (`originalBytesBase64`, `byteLength`, `digest`) stay intact.
 * - Transient/historical workspace logs (`creativeSessions`, `creativeIdeas`, `readingMarginNotes`,
 *   `unifiedProposals`, `storyLabSandboxes`, `qaHistory`, `analysisRuns`, `developmentSessions`,
 *   `appliedProposalReceipts`) are cleanly reset in the new independent project and explicitly
 *   disclosed in `alternativeLineage.excludedCollections` so zero dangling old IDs remain.
 * - Source project is NEVER mutated.
 * - Idempotency key guards duplicate clicks / retries against creating duplicate clones.
 * - Story Multiverse handles deleted parents cleanly using preserved lineage provenance.
 * - Local exact comparison never invents arbitrary numeric quality scores.
 */

export interface CreateAlternativeProjectOptions {
  newName: string;
  /** Optional staged E3 proposal (from Studio, Story Lab, or Development) to apply inside the NEW clone */
  stagedProposal?: UnifiedProposal | null;
  /** Optional Story Lab sandbox provenance (including UIC-05 relaxed lock IDs for variant policy) */
  originSandbox?: StoryLabSandbox | null;
  originSessionId?: string;
  /** Caller-supplied idempotency key to prevent duplicate clone creation on double-click/retry */
  idempotencyKey?: string;
  /** Existing saved projects to check for idempotency hit or name uniqueness */
  existingProjects?: readonly CreativeProject[];
  readerState?: ReaderPerspectiveState;
}

export type CreateAlternativeProjectResult =
  | {
      ok: true;
      project: CreativeProject;
      idempotentHit: boolean;
      appliedPatchSummary: string;
      excludedCollections: string[];
    }
  | {
      ok: false;
      error: string;
    };

function mapId(map: Map<string, string>, oldId: string | undefined): string | undefined {
  if (!oldId) return undefined;
  return map.get(oldId) ?? oldId;
}

function remapSnapshotIds(
  snapshot: ProjectSnapshot,
  entityIdMap: Map<string, string>,
  relIdMap: Map<string, string>,
  versionIdMap: Map<string, string>
): ProjectSnapshot {
  const clonedEntities: Entity[] = (snapshot.entities ?? []).map((ent) => {
    const oldId = ent.id ?? ent.name;
    const newId = makeStableId('ent');
    entityIdMap.set(oldId, newId);
    if (ent.name) entityIdMap.set(ent.name, newId);
    return {
      ...structuredClone(ent),
      id: newId,
      attributes: (ent.attributes ?? []).map((attr) => ({
        ...structuredClone(attr),
        id: makeStableId('attr'),
      })),
    };
  });

  // Remap groupId references after all entities have new IDs
  for (const ent of clonedEntities) {
    if (ent.groupId && entityIdMap.has(ent.groupId)) {
      ent.groupId = entityIdMap.get(ent.groupId);
    }
  }

  const clonedRelationships: Relationship[] = (snapshot.relationships ?? []).map((rel) => {
    const oldId = rel.id ?? `${rel.source}__${rel.target}`;
    const newId = makeStableId('rel');
    relIdMap.set(oldId, newId);
    return {
      ...structuredClone(rel),
      id: newId,
      sourceId: mapId(entityIdMap, rel.sourceId),
      targetId: mapId(entityIdMap, rel.targetId),
    };
  });

  const clonedClarifications = (snapshot.clarifications ?? []).map((c) => ({
    ...structuredClone(c),
    id: makeStableId('clar'),
    target: c.target
      ? {
          ...structuredClone(c.target),
          entityId: mapId(entityIdMap, c.target.entityId),
          relationshipId: mapId(relIdMap, c.target.relationshipId),
        }
      : undefined,
  }));

  const clonedDecisions = (snapshot.decisions ?? []).map((d) => ({
    ...structuredClone(d),
    id: makeStableId('dec'),
    targetEntityId: mapId(entityIdMap, d.targetEntityId),
    targetRelationshipId: mapId(relIdMap, d.targetRelationshipId),
  }));

  return {
    ...structuredClone(snapshot),
    manuscriptVersionId: snapshot.manuscriptVersionId
      ? mapId(versionIdMap, snapshot.manuscriptVersionId)
      : undefined,
    entities: clonedEntities,
    relationships: clonedRelationships,
    clarifications: clonedClarifications,
    decisions: clonedDecisions,
  };
}

function remapNarrativeRecords(params: {
  sourceNarrative: NarrativeRecords;
  newProjectId: string;
  entityIdMap: Map<string, string>;
  relIdMap: Map<string, string>;
  sectionIdMap: Map<string, string>;
  versionIdMap: Map<string, string>;
  relaxedLockIds: ReadonlySet<string>;
  lineage: AlternativeProjectLineage;
}): NarrativeRecords {
  const {
    sourceNarrative,
    newProjectId,
    entityIdMap,
    relIdMap,
    sectionIdMap,
    versionIdMap,
    relaxedLockIds,
    lineage,
  } = params;

  const sectionVersionIdMap = new Map<string, string>();
  const sourceIdMap = new Map<string, string>();
  const threadIdMap = new Map<string, string>();
  const lockIdMap = new Map<string, string>();
  const claimIdMap = new Map<string, string>();

  // 1. Remap sections & sectionVersions
  for (const sv of sourceNarrative.sectionVersions) {
    if (!sectionIdMap.has(sv.section.id)) {
      sectionIdMap.set(sv.section.id, makeStableId('sec'));
    }
    sectionVersionIdMap.set(sv.id, makeStableId('secv'));
  }

  const nextSectionVersions = sourceNarrative.sectionVersions.map((sv) => {
    const newSecId = sectionIdMap.get(sv.section.id)!;
    return {
      id: sectionVersionIdMap.get(sv.id)!,
      section: {
        ...structuredClone(sv.section),
        id: newSecId,
        chapterId: sv.section.chapterId ? mapId(sectionIdMap, sv.section.chapterId) : undefined,
        derivedFrom: sv.section.derivedFrom?.map((d) => mapId(sectionIdMap, d) ?? d),
      },
    };
  });

  // 2. Remap manuscript versions & styleProfile (preserve pre-populated versionIdMap entries!)
  for (const v of sourceNarrative.versions) {
    if (!versionIdMap.has(v.id)) {
      versionIdMap.set(v.id, makeStableId('mver'));
    }
  }

  // 3. Remap immutable sources (preserving originalBytesBase64, byteLength, digest 100% verbatim!)
  const nextSources = sourceNarrative.sources.map((src) => {
    const newSourceId = makeStableId('src');
    sourceIdMap.set(src.id, newSourceId);
    return {
      ...structuredClone(src),
      id: newSourceId,
      blocks: src.blocks.map((b) => ({ ...structuredClone(b), id: makeStableId('blk') })),
    };
  });

  const remapEvidence = (ev: NarrativeRecords['claims'][number]['anchors'][number]) => ({
    ...structuredClone(ev),
    sourceId: sourceIdMap.get(ev.sourceId) ?? ev.sourceId,
  });

  const nextVersions = sourceNarrative.versions.map((v) => ({
    id: versionIdMap.get(v.id)!,
    sectionVersionIds: v.sectionVersionIds.map((svid) => sectionVersionIdMap.get(svid) ?? svid),
    ...(v.styleProfile
      ? {
          styleProfile: {
            projectId: newProjectId,
            observations: v.styleProfile.observations.map((obs) => ({
              ...structuredClone(obs),
              id: makeStableId('style'),
              scope:
                obs.scope.kind === 'section'
                  ? { kind: 'section' as const, sectionId: mapId(sectionIdMap, obs.scope.sectionId) ?? obs.scope.sectionId }
                  : { kind: 'manuscript' as const },
              evidence: {
                ...structuredClone(obs.evidence),
                recordId: sourceIdMap.get(obs.evidence.recordId) ?? obs.evidence.recordId,
              },
            })),
          },
        }
      : {}),
  }));

  // 4. Remap claims & issues (with remapped anchors & target IDs)
  for (const c of sourceNarrative.claims) {
    claimIdMap.set(c.id, makeStableId('claim'));
  }
  const remapAnyTargetId = (oldTarget: string): string =>
    entityIdMap.get(oldTarget) ??
    sectionIdMap.get(oldTarget) ??
    relIdMap.get(oldTarget) ??
    sourceIdMap.get(oldTarget) ??
    oldTarget;

  const nextClaims = sourceNarrative.claims.map((c) => ({
    ...structuredClone(c),
    id: claimIdMap.get(c.id)!,
    targetId: remapAnyTargetId(c.targetId),
    supersedesClaimId: c.supersedesClaimId ? claimIdMap.get(c.supersedesClaimId) : undefined,
    anchors: c.anchors.map(remapEvidence),
  }));

  const nextIssues = sourceNarrative.issues.map((iss) => ({
    ...structuredClone(iss),
    id: makeStableId('issue'),
    anchors: iss.anchors.map(remapEvidence),
    affectedTargetIds: iss.affectedTargetIds.map(remapAnyTargetId),
  }));

  // 5. Remap Creative Locks (handling sandbox-relaxed locks explicitly per UIC-05 variant policy)
  const nextCreativeLocks = (sourceNarrative.creativeLocks ?? []).map((lock) => {
    const newLockId = makeStableId('lock');
    lockIdMap.set(lock.id, newLockId);
    const wasRelaxedInSandbox = relaxedLockIds.has(lock.id);
    return {
      ...structuredClone(lock),
      id: newLockId,
      projectId: newProjectId,
      sessionId: undefined,
      targetId: lock.targetId ? remapAnyTargetId(lock.targetId) : undefined,
      active: wasRelaxedInSandbox ? false : lock.active,
      ruleText: wasRelaxedInSandbox
        ? `${lock.ruleText} [Relaxed in this Alternative Project variant]`
        : lock.ruleText,
    };
  });

  // 6. Remap WP04 Narrative Intelligence collections
  const chronoIdMap = new Map<string, string>();
  const remapSpanRef = (span: {
    sectionId: string;
    startOffset?: number;
    endOffset?: number;
    excerpt?: string;
    sourceId?: string;
  }) => ({
    ...structuredClone(span),
    sectionId: sectionIdMap.get(span.sectionId) ?? span.sectionId,
    ...(span.sourceId ? { sourceId: sourceIdMap.get(span.sourceId) ?? span.sourceId } : {}),
  });

  for (const rec of sourceNarrative.chronologyRecords ?? []) {
    chronoIdMap.set(rec.id, makeStableId('chr'));
  }
  const nextChronology = (sourceNarrative.chronologyRecords ?? []).map((rec) => ({
    ...structuredClone(rec),
    id: chronoIdMap.get(rec.id)!,
    sectionId: sectionIdMap.get(rec.sectionId) ?? rec.sectionId,
    sourceAnchors: (rec.sourceAnchors ?? []).map(remapSpanRef),
  }));

  const nextRelTempEdges = (sourceNarrative.relativeTemporalEdges ?? []).map((e) => ({
    ...structuredClone(e),
    id: makeStableId('tedge'),
    sourceRecordId: chronoIdMap.get(e.sourceRecordId) ?? sectionIdMap.get(e.sourceRecordId) ?? e.sourceRecordId,
    targetRecordId: chronoIdMap.get(e.targetRecordId) ?? sectionIdMap.get(e.targetRecordId) ?? e.targetRecordId,
  }));

  const nextCausalEdges = (sourceNarrative.causalEdges ?? []).map((e) => ({
    ...structuredClone(e),
    id: makeStableId('cedge'),
    causeId: remapAnyTargetId(e.causeId),
    effectId: remapAnyTargetId(e.effectId),
    sectionId: e.sectionId ? sectionIdMap.get(e.sectionId) ?? e.sectionId : undefined,
  }));

  const nextEpistemic = (sourceNarrative.epistemicAssertions ?? []).map((a) => ({
    ...structuredClone(a),
    id: makeStableId('epi'),
    holderId: entityIdMap.get(a.holderId) ?? a.holderId,
    sectionId: a.sectionId ? sectionIdMap.get(a.sectionId) ?? a.sectionId : undefined,
    asOfSectionId: a.asOfSectionId ? sectionIdMap.get(a.asOfSectionId) ?? a.asOfSectionId : undefined,
    contradictsCanonClaimId: a.contradictsCanonClaimId
      ? claimIdMap.get(a.contradictsCanonClaimId) ?? a.contradictsCanonClaimId
      : undefined,
  }));

  for (const t of sourceNarrative.narrativeThreads ?? []) {
    threadIdMap.set(t.id, makeStableId('thr'));
  }
  const nextThreads = (sourceNarrative.narrativeThreads ?? []).map((t) => ({
    ...structuredClone(t),
    id: threadIdMap.get(t.id)!,
    characterEntityId: t.characterEntityId
      ? entityIdMap.get(t.characterEntityId) ?? t.characterEntityId
      : undefined,
    setupAnchors: (t.setupAnchors ?? []).map(remapSpanRef),
    reminderAnchors: (t.reminderAnchors ?? []).map(remapSpanRef),
    payoffAnchors: (t.payoffAnchors ?? []).map(remapSpanRef),
  }));

  const nextMindMap = sourceNarrative.mindMapState
    ? (() => {
        const nodeIdMap = new Map<string, string>();
        for (const n of sourceNarrative.mindMapState.customNodes ?? []) {
          nodeIdMap.set(n.id, makeStableId('mmn'));
        }
        const nextPositions: Record<string, { x: number; y: number }> = {};
        for (const [k, pos] of Object.entries(sourceNarrative.mindMapState.positionsByNodeId ?? {})) {
          nextPositions[nodeIdMap.get(k) ?? remapAnyTargetId(k)] = { ...pos };
        }
        return {
          ...structuredClone(sourceNarrative.mindMapState),
          customNodes: (sourceNarrative.mindMapState.customNodes ?? []).map((n) => ({
            ...structuredClone(n),
            id: nodeIdMap.get(n.id)!,
            parentId: n.parentId ? nodeIdMap.get(n.parentId) ?? remapAnyTargetId(n.parentId) : undefined,
            linkedEntityId: n.linkedEntityId ? entityIdMap.get(n.linkedEntityId) ?? n.linkedEntityId : undefined,
            linkedSectionId: n.linkedSectionId ? sectionIdMap.get(n.linkedSectionId) ?? n.linkedSectionId : undefined,
          })),
          customEdges: (sourceNarrative.mindMapState.customEdges ?? []).map((e) => ({
            ...structuredClone(e),
            id: makeStableId('mme'),
            sourceNodeId: nodeIdMap.get(e.sourceNodeId) ?? remapAnyTargetId(e.sourceNodeId),
            targetNodeId: nodeIdMap.get(e.targetNodeId) ?? remapAnyTargetId(e.targetNodeId),
          })),
          collapsedBranchIds: (sourceNarrative.mindMapState.collapsedBranchIds ?? []).map(
            (bid) => nodeIdMap.get(bid) ?? remapAnyTargetId(bid)
          ),
          positionsByNodeId: nextPositions,
        };
      })()
    : undefined;

  const nextMotifs = (sourceNarrative.writingMotifs ?? []).map((m) => ({
    ...structuredClone(m),
    id: makeStableId('motif'),
    sectionId: m.sectionId ? sectionIdMap.get(m.sectionId) ?? m.sectionId : undefined,
  }));

  // 7. Remap WP05 Creative Compass, Toolbelt, and Pinned Elements
  const nextCompass = sourceNarrative.creativeCompass
    ? {
        ...structuredClone(sourceNarrative.creativeCompass),
        constraints: sourceNarrative.creativeCompass.constraints.map((c) => ({
          ...structuredClone(c),
          id: makeStableId('cconst'),
          linkedLockId: c.linkedLockId ? lockIdMap.get(c.linkedLockId) : undefined,
        })),
      }
    : undefined;

  const nextConnections = (sourceNarrative.connectionHypotheses ?? []).map((ch) => ({
    ...structuredClone(ch),
    id: makeStableId('conn'),
    selectedTargetIds: ch.selectedTargetIds.map(remapAnyTargetId),
    sourceRefs: ch.sourceRefs.map(remapAnyTargetId),
  }));

  const nextSeeds = (sourceNarrative.storySeeds ?? []).map((s) => ({
    ...structuredClone(s),
    id: makeStableId('seed'),
    sectionId: sectionIdMap.get(s.sectionId) ?? s.sectionId,
  }));

  const nextForeshadowing = (sourceNarrative.foreshadowingPlans ?? []).map((f) => ({
    ...structuredClone(f),
    id: makeStableId('fplan'),
    linkedThreadId: f.linkedThreadId ? threadIdMap.get(f.linkedThreadId) : undefined,
  }));

  const nextMystery = (sourceNarrative.mysteryBoard ?? []).map((m) => ({
    ...structuredClone(m),
    id: makeStableId('myst'),
    linkedEntityId: m.linkedEntityId ? entityIdMap.get(m.linkedEntityId) : undefined,
    linkedSectionId: m.linkedSectionId ? sectionIdMap.get(m.linkedSectionId) : undefined,
    linkedThreadId: m.linkedThreadId ? threadIdMap.get(m.linkedThreadId) : undefined,
  }));

  const nextTension = (sourceNarrative.tensionAnnotations ?? []).map((t) => ({
    ...structuredClone(t),
    sectionId: sectionIdMap.get(t.sectionId) ?? t.sectionId,
  }));

  const nextPinned = (sourceNarrative.pinnedElements ?? [])
    .filter((p) => p.kind !== 'session' && p.kind !== 'sandbox')
    .map((p) => ({
      ...structuredClone(p),
      id: makeStableId('pin'),
      targetId:
        p.kind === 'section'
          ? sectionIdMap.get(p.targetId) ?? p.targetId
          : p.kind === 'entity'
            ? entityIdMap.get(p.targetId) ?? p.targetId
            : p.kind === 'relationship'
              ? relIdMap.get(p.targetId) ?? p.targetId
              : p.kind === 'thread'
                ? threadIdMap.get(p.targetId) ?? p.targetId
                : p.targetId,
    }));

  // Store clean parent->clone ID maps on lineage for deterministic Selective Transfer ancestry matching
  const finalEntityRecord: Record<string, string> = {};
  for (const [oldId, newId] of entityIdMap.entries()) {
    // Only record true entity IDs (avoid duplicating display name aliases)
    if (oldId.startsWith('ent') || !Array.from(entityIdMap.values()).includes(oldId)) {
      finalEntityRecord[oldId] = newId;
    }
  }
  const finalSectionRecord: Record<string, string> = {};
  for (const [oldId, newId] of sectionIdMap.entries()) {
    finalSectionRecord[oldId] = newId;
  }

  const finalLineage = alternativeProjectLineageSchema.parse({
    ...lineage,
    entityIdMap: finalEntityRecord,
    sectionIdMap: finalSectionRecord,
  });

  return {
    versions: nextVersions,
    sectionVersions: nextSectionVersions,
    sources: nextSources,
    claims: nextClaims,
    issues: nextIssues,
    audit: [
      {
        id: makeStableId('aud'),
        action: 'adopt',
        time: Date.now(),
        baseRevision: 1,
        resultRevision: 1,
        reason: `Created independent Alternative Project branched from "${lineage.parentProjectName}" (r${lineage.parentBaseRevision}).`,
      },
    ],
    ...(sourceNarrative.automationPreferences
      ? { automationPreferences: structuredClone(sourceNarrative.automationPreferences) }
      : {}),
    creativeLocks: nextCreativeLocks,
    chronologyRecords: nextChronology,
    relativeTemporalEdges: nextRelTempEdges,
    causalEdges: nextCausalEdges,
    epistemicAssertions: nextEpistemic,
    narrativeThreads: nextThreads,
    ...(nextMindMap ? { mindMapState: nextMindMap } : {}),
    writingMotifs: nextMotifs,
    ...(nextCompass ? { creativeCompass: nextCompass } : {}),
    connectionHypotheses: nextConnections,
    storySeeds: nextSeeds,
    foreshadowingPlans: nextForeshadowing,
    mysteryBoard: nextMystery,
    tensionAnnotations: nextTension,
    pinnedElements: nextPinned,
    alternativeLineage: finalLineage,
    // Cleanly reset transient/historical workspace logs so zero dangling parent IDs exist (`D-21`)
    unifiedProposals: [],
    creativeSessions: [],
    creativeIdeas: [],
    readingMarginNotes: [],
    qaHistory: [],
    analysisRuns: [],
    developmentSessions: [],
    storyLabSandboxes: [],
    appliedProposalReceipts: [],
  };
}

function remapProposalForClonedProject(
  clonedProject: CreativeProject,
  sourceProposal: UnifiedProposal,
  sectionIdMap: Map<string, string>,
  entityIdMap: Map<string, string>,
  relIdMap: Map<string, string>
): UnifiedProposal {
  const selectedSet = new Set(sourceProposal.selectedIds);
  const remappedHunks: UnifiedManuscriptHunk[] = sourceProposal.manuscriptHunks
    .filter((h) => selectedSet.has(h.id))
    .map((h) => ({
      ...structuredClone(h),
      id: `alt_${h.id}`,
      sectionId: sectionIdMap.get(h.sectionId) ?? h.sectionId,
    }));

  const remappedModelOps: UnifiedModelOperation[] = sourceProposal.modelOperations
    .filter((op) => selectedSet.has(op.id))
    .map((op) => ({
      ...structuredClone(op),
      id: `alt_${op.id}`,
      targetId:
        op.targetType === 'relationship'
          ? relIdMap.get(op.targetId) ?? op.targetId
          : op.targetType === 'story_bible'
            ? op.targetId
            : entityIdMap.get(op.targetId) ?? op.targetId,
      sourceEntityId: op.sourceEntityId ? entityIdMap.get(op.sourceEntityId) ?? op.sourceEntityId : undefined,
      targetEntityId: op.targetEntityId ? entityIdMap.get(op.targetEntityId) ?? op.targetEntityId : undefined,
      evidenceSectionId: op.evidenceSectionId
        ? sectionIdMap.get(op.evidenceSectionId) ?? op.evidenceSectionId
        : undefined,
      dependencyIds: op.dependencyIds.map((d) => `alt_${d}`),
    }));

  return createUnifiedProposalEnvelope({
    project: clonedProject,
    originOperation: sourceProposal.originOperation,
    title: sourceProposal.title,
    rationale: sourceProposal.rationale,
    manuscriptHunks: remappedHunks,
    modelOperations: remappedModelOps,
    speculativeImpacts: sourceProposal.speculativeImpacts,
  });
}

/**
 * Clones `sourceProject` into a completely independent Alternative Project (`CE-05.1–3`, `D-21`).
 * Never mutates `sourceProject`. Does NOT auto-switch the workspace (caller enforces default stay-on-current).
 */
export function cloneProjectAsIndependentAlternative(
  sourceProject: CreativeProject,
  options: CreateAlternativeProjectOptions
): CreateAlternativeProjectResult {
  if (options.readerState) {
    const guard = guardActionUnderReaderScope('alternative-project', options.readerState);
    if (!guard.allowed) {
      return { ok: false, error: guard.reason ?? 'Exit Reader Mode before creating an Alternative Project.' };
    }
  }

  const cleanName = options.newName.trim();
  if (!cleanName) {
    return { ok: false, error: 'Provide a non-empty name for the new Alternative Project.' };
  }

  const baseDigest = computeProjectBaseSnapshotDigest(sourceProject);
  const patchKey = options.stagedProposal?.patchDigest ?? 'bare-clone';
  const idempotencyKey =
    options.idempotencyKey?.trim() ||
    `alt_${sourceProject.id}_r${sourceProject.revision}_${computeDeterministicDigest(`${cleanName}|${patchKey}|${options.originSandbox?.id ?? ''}`)}`;

  // Idempotency check against existing saved projects so double-clicks / retries never duplicate clones!
  const existingHit = (options.existingProjects ?? []).find(
    (p) => p.narrative?.alternativeLineage?.idempotencyKey === idempotencyKey
  );
  if (existingHit) {
    return {
      ok: true,
      project: existingHit,
      idempotentHit: true,
      appliedPatchSummary: existingHit.narrative?.alternativeLineage?.appliedPatchSummary ?? '',
      excludedCollections: existingHit.narrative?.alternativeLineage?.excludedCollections ?? [],
    };
  }

  const now = Date.now();
  const newProjectId = makeStableId('proj_alt');
  const entityIdMap = new Map<string, string>();
  const relIdMap = new Map<string, string>();
  const sectionIdMap = new Map<string, string>();
  const versionIdMap = new Map<string, string>();

  const excludedCollections = [
    'creativeSessions',
    'creativeIdeas',
    'readingMarginNotes',
    'unifiedProposals',
    'storyLabSandboxes',
    'qaHistory',
    'analysisRuns',
    'developmentSessions',
    'appliedProposalReceipts',
  ];

  const relaxedLockIds = new Set(
    (options.originSandbox?.relaxedLocks ?? []).map((r) => r.lockId)
  );
  const variantLockPolicyNote =
    relaxedLockIds.size > 0
      ? `Copied canonical locks independently; ${relaxedLockIds.size} sandbox-relaxed lock(s) were deactivated only in this alternative variant (original project locks untouched).`
      : 'Copied canonical project locks independently.';

  const appliedPatchSummary = options.stagedProposal
    ? `Applied staged proposal "${options.stagedProposal.title}" (${options.stagedProposal.selectedIds.length} op(s)) in new alternative branch.`
    : 'Independent branch cloned directly from base revision without additional staged patch.';

  const baseLineage: AlternativeProjectLineage = {
    parentProjectId: sourceProject.id,
    parentProjectName: sourceProject.name,
    parentBaseRevision: sourceProject.revision ?? 1,
    parentBaseDigest: baseDigest,
    originSessionId: options.originSessionId,
    originSandboxId: options.originSandbox?.id,
    originProposalId: options.stagedProposal?.id,
    appliedPatchSummary,
    copyPolicy: 'full-independent-clone',
    excludedCollections,
    idempotencyKey,
    variantLockPolicyNote,
    entityIdMap: {},
    sectionIdMap: {},
    createdAt: new Date(now).toISOString(),
  };

  // Pre-build versionIdMap before snapshot remapping so snapshot.manuscriptVersionId remaps cleanly
  const sourceNarrative: NarrativeRecords = sourceProject.narrative ?? {
    versions: [],
    sectionVersions: [],
    sources: [],
    claims: [],
    issues: [],
    audit: [],
  };
  for (const v of sourceNarrative.versions) {
    versionIdMap.set(v.id, makeStableId('mver'));
  }

  const clonedSnapshot = remapSnapshotIds(
    sourceProject.snapshot,
    entityIdMap,
    relIdMap,
    versionIdMap
  );

  const clonedNarrative = remapNarrativeRecords({
    sourceNarrative,
    newProjectId,
    entityIdMap,
    relIdMap,
    sectionIdMap,
    versionIdMap,
    relaxedLockIds,
    lineage: baseLineage,
  });

  // Update exact entityIdMap (using only original entity IDs)
  const exactEntityIdMap: Record<string, string> = {};
  for (const origEnt of sourceProject.snapshot.entities ?? []) {
    const key = origEnt.id ?? origEnt.name;
    const mapped = entityIdMap.get(key);
    if (mapped) exactEntityIdMap[key] = mapped;
  }
  if (clonedNarrative.alternativeLineage) {
    clonedNarrative.alternativeLineage.entityIdMap = exactEntityIdMap;
  }

  let clonedProject: CreativeProject = {
    schemaVersion: NARRATIVE_SCHEMA_VERSION,
    id: newProjectId,
    name: cleanName,
    revision: 1,
    persistedRevision: undefined, // Fresh create-only write (`expectedBaseProject: null`)
    createdAt: now,
    updatedAt: now,
    snapshot: clonedSnapshot,
    artifacts: (sourceProject.artifacts ?? []).map((a) => ({
      ...structuredClone(a),
      id: makeStableId('art'),
      projectId: newProjectId,
    })),
    revisions: [
      {
        id: makeStableId('rev'),
        revisionNumber: 1,
        timestamp: now,
        label: 'Created Alternative Project',
        summary: `Branched from "${sourceProject.name}" at revision r${sourceProject.revision}.`,
        changeCount: 0,
        snapshot: structuredClone(clonedSnapshot),
      },
    ],
    narrative: clonedNarrative,
  };

  // Apply staged proposal cleanly inside the newly created independent clone
  if (options.stagedProposal && options.stagedProposal.selectedIds.length > 0) {
    const remappedProposal = remapProposalForClonedProject(
      clonedProject,
      options.stagedProposal,
      sectionIdMap,
      entityIdMap,
      relIdMap
    );
    const undo = createUndoRedoState(clonedProject.snapshot, clonedProject.revisions);
    const commitRes = prepareUnifiedProposalAtomicCommit(clonedProject, undo, remappedProposal);
    if (!commitRes.ok) {
      return {
        ok: false,
        error: `Could not apply staged proposal inside the new Alternative Project: ${commitRes.message}`,
      };
    }
    const receipt = createAppliedProposalReceipt({
      appliedProposal: commitRes.appliedProposal,
      inverseProposal: commitRes.inverseProposal,
    });
    clonedProject = {
      ...commitRes.project,
      persistedRevision: undefined, // Still brand-new durable create
      narrative: {
        ...commitRes.project.narrative!,
        appliedProposalReceipts: [receipt],
      },
    };
  }

  try {
    validateNarrativeRecords(clonedProject);
  } catch (err) {
    return {
      ok: false,
      error: `Alternative Project validation failed: ${err instanceof Error ? err.message : 'Invalid schema.'}`,
    };
  }

  return {
    ok: true,
    project: clonedProject,
    idempotentHit: false,
    appliedPatchSummary,
    excludedCollections,
  };
}

// --- Story Multiverse Lineage Graph (`CE-05.3`) ---

export interface MultiverseProjectNode {
  project: CreativeProject;
  parentProjectId: string | null;
  parentProjectName: string | null;
  parentBaseRevision: number | null;
  parentDeleted: boolean;
  childProjectIds: string[];
  sandboxCount: number;
  isAlternative: boolean;
  appliedPatchSummary: string;
}

export function buildStoryMultiverseGraph(
  projects: readonly CreativeProject[]
): MultiverseProjectNode[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const childrenMap = new Map<string, string[]>();

  for (const p of projects) {
    const parentId = p.narrative?.alternativeLineage?.parentProjectId;
    if (parentId && byId.has(parentId)) {
      const list = childrenMap.get(parentId) ?? [];
      list.push(p.id);
      childrenMap.set(parentId, list);
    }
  }

  return projects.map((project) => {
    const lineage = project.narrative?.alternativeLineage;
    const parentId = lineage?.parentProjectId ?? null;
    const parentExists = parentId ? byId.has(parentId) : false;
    return {
      project,
      parentProjectId: parentId,
      parentProjectName: lineage?.parentProjectName ?? null,
      parentBaseRevision: lineage?.parentBaseRevision ?? null,
      parentDeleted: Boolean(parentId && !parentExists),
      childProjectIds: childrenMap.get(project.id) ?? [],
      sandboxCount: (project.narrative?.storyLabSandboxes ?? []).filter((s) => s.status === 'active').length,
      isAlternative: Boolean(lineage),
      appliedPatchSummary: lineage?.appliedPatchSummary ?? '',
    };
  });
}

// --- Local Exact Alternative Comparison (`CE-05.4`) ---

export interface SectionComparisonItem {
  key: string;
  baseSectionId?: string;
  altSectionId?: string;
  title: string;
  status: 'unchanged' | 'modified' | 'added-in-alt' | 'removed-in-alt';
  baseCharCount: number;
  altCharCount: number;
  charDelta: number;
  baseExcerpt: string;
  altExcerpt: string;
}

export interface EntityComparisonItem {
  key: string;
  name: string;
  category: string;
  status: 'unchanged' | 'modified' | 'added-in-alt' | 'removed-in-alt';
  diffDetail: string;
}

export interface StoryBibleComparisonItem {
  field: string;
  baseValue: string;
  altValue: string;
}

export interface LocalProjectComparisonReport {
  baseProjectId: string;
  baseProjectName: string;
  baseRevision: number;
  altProjectId: string;
  altProjectName: string;
  altRevision: number;
  lineageRelation: 'parent-child' | 'siblings' | 'independent';
  sectionDiffs: SectionComparisonItem[];
  entityDiffs: EntityComparisonItem[];
  relationshipDiffs: Array<{ label: string; status: 'added-in-alt' | 'removed-in-alt' | 'modified' }>;
  storyBibleDiffs: StoryBibleComparisonItem[];
  summaryCounts: {
    modifiedSections: number;
    addedSections: number;
    removedSections: number;
    changedEntities: number;
    changedRelationships: number;
    changedStoryBibleFields: number;
  };
}

export function compareProjectsLocally(
  baseProject: CreativeProject,
  altProject: CreativeProject
): LocalProjectComparisonReport {
  const altLineage = altProject.narrative?.alternativeLineage;
  const baseLineage = baseProject.narrative?.alternativeLineage;

  const isParentChild =
    altLineage?.parentProjectId === baseProject.id ||
    baseLineage?.parentProjectId === altProject.id;
  const isSiblings = Boolean(
    altLineage?.parentProjectId &&
      baseLineage?.parentProjectId &&
      altLineage.parentProjectId === baseLineage.parentProjectId
  );

  // Build section match map (baseSectionId -> altSectionId)
  const baseSections = manuscriptSections(baseProject);
  const altSections = manuscriptSections(altProject);
  const matchedAltSectionIds = new Set<string>();
  const sectionDiffs: SectionComparisonItem[] = [];

  for (const baseSec of baseSections) {
    const mappedAltId = altLineage?.parentProjectId === baseProject.id
      ? altLineage.sectionIdMap[baseSec.id]
      : undefined;
    const altSec =
      (mappedAltId ? altSections.find((s) => s.id === mappedAltId) : undefined) ??
      altSections.find((s) => s.id === baseSec.id) ??
      altSections.find(
        (s) =>
          !matchedAltSectionIds.has(s.id) &&
          normalizeUnicodeText(s.title) === normalizeUnicodeText(baseSec.title)
      );

    if (!altSec) {
      sectionDiffs.push({
        key: baseSec.id,
        baseSectionId: baseSec.id,
        title: baseSec.title || baseSec.id,
        status: 'removed-in-alt',
        baseCharCount: baseSec.text.length,
        altCharCount: 0,
        charDelta: -baseSec.text.length,
        baseExcerpt: baseSec.text.slice(0, 180),
        altExcerpt: '',
      });
    } else {
      matchedAltSectionIds.add(altSec.id);
      const changed = baseSec.text !== altSec.text || baseSec.title !== altSec.title;
      sectionDiffs.push({
        key: `${baseSec.id}__${altSec.id}`,
        baseSectionId: baseSec.id,
        altSectionId: altSec.id,
        title: altSec.title || baseSec.title || baseSec.id,
        status: changed ? 'modified' : 'unchanged',
        baseCharCount: baseSec.text.length,
        altCharCount: altSec.text.length,
        charDelta: altSec.text.length - baseSec.text.length,
        baseExcerpt: baseSec.text.slice(0, 180),
        altExcerpt: altSec.text.slice(0, 180),
      });
    }
  }

  for (const altSec of altSections) {
    if (matchedAltSectionIds.has(altSec.id)) continue;
    sectionDiffs.push({
      key: altSec.id,
      altSectionId: altSec.id,
      title: altSec.title || altSec.id,
      status: 'added-in-alt',
      baseCharCount: 0,
      altCharCount: altSec.text.length,
      charDelta: altSec.text.length,
      baseExcerpt: '',
      altExcerpt: altSec.text.slice(0, 180),
    });
  }

  // Compare Entities
  const baseEntities = (baseProject.snapshot.entities ?? []).filter((e) => !e.excluded && e.category !== 'scene');
  const altEntities = (altProject.snapshot.entities ?? []).filter((e) => !e.excluded && e.category !== 'scene');
  const matchedAltEntityIds = new Set<string>();
  const entityDiffs: EntityComparisonItem[] = [];

  const summarizeAttrs = (e: Entity) =>
    (e.attributes ?? [])
      .map((a) => `${a.name}=${a.confirmedValue ?? a.value?.[0]?.name ?? ''}`)
      .sort()
      .join('; ');

  for (const baseEnt of baseEntities) {
    const mappedId = altLineage?.parentProjectId === baseProject.id
      ? altLineage.entityIdMap[baseEnt.id ?? baseEnt.name]
      : undefined;
    const altEnt =
      (mappedId ? altEntities.find((e) => e.id === mappedId) : undefined) ??
      altEntities.find((e) => e.id && e.id === baseEnt.id) ??
      altEntities.find(
        (e) =>
          !matchedAltEntityIds.has(e.id ?? e.name) &&
          normalizeUnicodeText(e.name) === normalizeUnicodeText(baseEnt.name)
      );

    if (!altEnt) {
      entityDiffs.push({
        key: baseEnt.id ?? baseEnt.name,
        name: baseEnt.name,
        category: baseEnt.category ?? 'character',
        status: 'removed-in-alt',
        diffDetail: 'Present in base project, absent/excluded in alternative.',
      });
    } else {
      matchedAltEntityIds.add(altEnt.id ?? altEnt.name);
      const baseSummary = `${baseEnt.name}|${baseEnt.description}|${summarizeAttrs(baseEnt)}`;
      const altSummary = `${altEnt.name}|${altEnt.description}|${summarizeAttrs(altEnt)}`;
      const changed = baseSummary !== altSummary;
      entityDiffs.push({
        key: `${baseEnt.id ?? baseEnt.name}__${altEnt.id ?? altEnt.name}`,
        name: altEnt.name,
        category: altEnt.category ?? 'character',
        status: changed ? 'modified' : 'unchanged',
        diffDetail: changed
          ? `Base: ${baseEnt.description.slice(0, 80) || summarizeAttrs(baseEnt).slice(0, 80)} -> Alt: ${altEnt.description.slice(0, 80) || summarizeAttrs(altEnt).slice(0, 80)}`
          : 'Identical canon record.',
      });
    }
  }

  for (const altEnt of altEntities) {
    if (matchedAltEntityIds.has(altEnt.id ?? altEnt.name)) continue;
    entityDiffs.push({
      key: altEnt.id ?? altEnt.name,
      name: altEnt.name,
      category: altEnt.category ?? 'character',
      status: 'added-in-alt',
      diffDetail: altEnt.description.slice(0, 120) || 'Added in alternative project.',
    });
  }

  // Compare Relationships by normalized endpoint names
  const relKey = (r: Relationship) =>
    `${normalizeUnicodeText(r.source)}__${normalizeUnicodeText(r.target)}`;
  const baseRelMap = new Map((baseProject.snapshot.relationships ?? []).map((r) => [relKey(r), r]));
  const altRelMap = new Map((altProject.snapshot.relationships ?? []).map((r) => [relKey(r), r]));
  const relationshipDiffs: LocalProjectComparisonReport['relationshipDiffs'] = [];

  for (const [k, altRel] of altRelMap.entries()) {
    const baseRel = baseRelMap.get(k);
    if (!baseRel) {
      relationshipDiffs.push({
        label: `${altRel.source} → ${altRel.target} (${altRel.label})`,
        status: 'added-in-alt',
      });
    } else if (baseRel.label !== altRel.label) {
      relationshipDiffs.push({
        label: `${altRel.source} → ${altRel.target}: "${baseRel.label}" → "${altRel.label}"`,
        status: 'modified',
      });
    }
  }
  for (const [k, baseRel] of baseRelMap.entries()) {
    if (!altRelMap.has(k)) {
      relationshipDiffs.push({
        label: `${baseRel.source} → ${baseRel.target} (${baseRel.label})`,
        status: 'removed-in-alt',
      });
    }
  }

  // Compare Story Bible fields
  const storyBibleDiffs: StoryBibleComparisonItem[] = [];
  for (const [field, baseField] of Object.entries(baseProject.snapshot.storyBible)) {
    const altField = altProject.snapshot.storyBible[field as keyof typeof altProject.snapshot.storyBible];
    const bVal = baseField?.value ?? '';
    const aVal = altField?.value ?? '';
    if (bVal !== aVal) {
      storyBibleDiffs.push({ field, baseValue: bVal, altValue: aVal });
    }
  }

  return {
    baseProjectId: baseProject.id,
    baseProjectName: baseProject.name,
    baseRevision: baseProject.revision ?? 1,
    altProjectId: altProject.id,
    altProjectName: altProject.name,
    altRevision: altProject.revision ?? 1,
    lineageRelation: isParentChild ? 'parent-child' : isSiblings ? 'siblings' : 'independent',
    sectionDiffs,
    entityDiffs,
    relationshipDiffs,
    storyBibleDiffs,
    summaryCounts: {
      modifiedSections: sectionDiffs.filter((s) => s.status === 'modified').length,
      addedSections: sectionDiffs.filter((s) => s.status === 'added-in-alt').length,
      removedSections: sectionDiffs.filter((s) => s.status === 'removed-in-alt').length,
      changedEntities: entityDiffs.filter((e) => e.status !== 'unchanged').length,
      changedRelationships: relationshipDiffs.length,
      changedStoryBibleFields: storyBibleDiffs.length,
    },
  };
}
