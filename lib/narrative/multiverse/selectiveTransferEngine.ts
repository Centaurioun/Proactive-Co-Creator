import type { CreativeProject, StoryBibleFields } from '../../../shared/types.ts';
import type {
  UnifiedManuscriptHunk,
  UnifiedModelOperation,
  UnifiedProposal,
} from '../../../shared/unifiedProposalTypes.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { normalizeUnicodeText } from '../memory/textNormalization.ts';
import {
  compileUnifiedProposalPreview,
  createUnifiedProposalEnvelope,
  type CompiledProposalPreviewResult,
} from '../proposals/unifiedProposalEngine.ts';
import { guardActionUnderReaderScope, type ReaderPerspectiveState } from '../readerScope.ts';

/**
 * PCC-EV-WP05 D6 — Selective Transfer / Merge Between Alternative Projects (`CE-05.5`).
 *
 * Guarantees:
 * - Never auto-merges by display name alone! When no stable lineage ID map links a source item
 *   to a target item, same-name collisions are flagged `matchConfidence: 'ambiguous-name-only'`
 *   requiring explicit author resolution (`map-to-existing` | `create-new` | `skip`).
 * - Resolves dependencies (e.g., relationship transfer requires endpoint entities).
 * - Compiles strictly into a TARGET-ONLY E3 `UnifiedProposal` (`originOperation: 'selective-transfer'`)
 *   so target project Hard Creative Locks, Visual Change Map (V7), CAS revision checks, and
 *   Selective Revert receipts all enforce safety without mutating the source project.
 * - Author-only when Reader Mode is active (`D-18`).
 */

export type TransferItemKind = 'section-text' | 'entity' | 'relationship' | 'story-bible-field';
export type TransferMatchConfidence = 'lineage-matched' | 'ambiguous-name-only' | 'new-in-target';
export type TransferResolutionAction = 'map-to-existing' | 'create-new' | 'skip';

export interface SelectiveTransferCandidate {
  id: string;
  kind: TransferItemKind;
  sourceId: string;
  sourceLabel: string;
  sourceSummary: string;
  matchConfidence: TransferMatchConfidence;
  matchedTargetId?: string;
  matchedTargetLabel?: string;
  /** Default resolution: safe for lineage-matched or new; forces explicit choice for ambiguous name-only */
  recommendedAction: TransferResolutionAction;
  requiresExplicitDisambiguation: boolean;
  dependencyCandidateIds: string[];
  payload: {
    sectionText?: string;
    entityCategory?: 'character' | 'location' | 'object' | 'event' | 'group' | 'scene';
    entityDescription?: string;
    sourceEntityName?: string;
    targetEntityName?: string;
    relationshipLabel?: string;
    storyField?: keyof StoryBibleFields;
    storyValue?: string;
  };
}

export interface SelectiveTransferDecision {
  candidateId: string;
  selected: boolean;
  resolution: TransferResolutionAction;
  explicitTargetId?: string;
}

export interface SelectiveTransferPlan {
  sourceProjectId: string;
  sourceProjectName: string;
  sourceRevision: number;
  targetProjectId: string;
  targetProjectName: string;
  targetRevision: number;
  candidates: SelectiveTransferCandidate[];
}

function resolveLineageEntityMatch(
  sourceProject: CreativeProject,
  targetProject: CreativeProject,
  sourceEntityId: string
): string | undefined {
  const srcLineage = sourceProject.narrative?.alternativeLineage;
  const tgtLineage = targetProject.narrative?.alternativeLineage;

  // Case 1: source is child of target -> reverse lookup srcLineage.entityIdMap (parent -> child)
  if (srcLineage?.parentProjectId === targetProject.id) {
    for (const [parentEntId, childEntId] of Object.entries(srcLineage.entityIdMap)) {
      if (childEntId === sourceEntityId) return parentEntId;
    }
  }
  // Case 2: target is child of source -> direct lookup tgtLineage.entityIdMap (parent -> child)
  if (tgtLineage?.parentProjectId === sourceProject.id) {
    return tgtLineage.entityIdMap[sourceEntityId];
  }
  // Case 3: siblings sharing same parent
  if (
    srcLineage?.parentProjectId &&
    tgtLineage?.parentProjectId &&
    srcLineage.parentProjectId === tgtLineage.parentProjectId
  ) {
    for (const [parentEntId, childEntId] of Object.entries(srcLineage.entityIdMap)) {
      if (childEntId === sourceEntityId) {
        return tgtLineage.entityIdMap[parentEntId];
      }
    }
  }
  return undefined;
}

function resolveLineageSectionMatch(
  sourceProject: CreativeProject,
  targetProject: CreativeProject,
  sourceSectionId: string
): string | undefined {
  const srcLineage = sourceProject.narrative?.alternativeLineage;
  const tgtLineage = targetProject.narrative?.alternativeLineage;

  if (srcLineage?.parentProjectId === targetProject.id) {
    for (const [parentSecId, childSecId] of Object.entries(srcLineage.sectionIdMap)) {
      if (childSecId === sourceSectionId) return parentSecId;
    }
  }
  if (tgtLineage?.parentProjectId === sourceProject.id) {
    return tgtLineage.sectionIdMap[sourceSectionId];
  }
  if (
    srcLineage?.parentProjectId &&
    tgtLineage?.parentProjectId &&
    srcLineage.parentProjectId === tgtLineage.parentProjectId
  ) {
    for (const [parentSecId, childSecId] of Object.entries(srcLineage.sectionIdMap)) {
      if (childSecId === sourceSectionId) {
        return tgtLineage.sectionIdMap[parentSecId];
      }
    }
  }
  return undefined;
}

/**
 * Inspects differences between `sourceProject` and `targetProject` and builds a list of
 * selectively transferable items with explicit lineage vs name-only ambiguity classification.
 */
export function buildSelectiveTransferPlan(
  sourceProject: CreativeProject,
  targetProject: CreativeProject
): SelectiveTransferPlan {
  const candidates: SelectiveTransferCandidate[] = [];
  const targetSections = manuscriptSections(targetProject);
  const targetEntities = (targetProject.snapshot.entities ?? []).filter(
    (e) => !e.excluded && e.category !== 'scene'
  );

  // 1. Manuscript Sections (only include differing sections)
  for (const srcSec of manuscriptSections(sourceProject)) {
    const lineageTargetId = resolveLineageSectionMatch(sourceProject, targetProject, srcSec.id);
    const lineageTarget = lineageTargetId
      ? targetSections.find((s) => s.id === lineageTargetId)
      : undefined;
    const nameMatchedTarget = !lineageTarget
      ? targetSections.find(
          (s) => normalizeUnicodeText(s.title) === normalizeUnicodeText(srcSec.title)
        )
      : undefined;

    if (lineageTarget && lineageTarget.text === srcSec.text) continue;

    if (lineageTarget) {
      candidates.push({
        id: `xfer_sec_${srcSec.id}`,
        kind: 'section-text',
        sourceId: srcSec.id,
        sourceLabel: srcSec.title || srcSec.id,
        sourceSummary: `Replace/update matched scene (${srcSec.text.length} chars vs target ${lineageTarget.text.length} chars).`,
        matchConfidence: 'lineage-matched',
        matchedTargetId: lineageTarget.id,
        matchedTargetLabel: lineageTarget.title || lineageTarget.id,
        recommendedAction: 'map-to-existing',
        requiresExplicitDisambiguation: false,
        dependencyCandidateIds: [],
        payload: { sectionText: srcSec.text },
      });
    } else if (nameMatchedTarget) {
      if (nameMatchedTarget.text === srcSec.text) continue;
      candidates.push({
        id: `xfer_sec_${srcSec.id}`,
        kind: 'section-text',
        sourceId: srcSec.id,
        sourceLabel: srcSec.title || srcSec.id,
        sourceSummary: `Same-title scene exists in target without shared lineage. Choose whether to map onto "${nameMatchedTarget.title}" or skip.`,
        matchConfidence: 'ambiguous-name-only',
        matchedTargetId: nameMatchedTarget.id,
        matchedTargetLabel: nameMatchedTarget.title || nameMatchedTarget.id,
        recommendedAction: 'skip',
        requiresExplicitDisambiguation: true,
        dependencyCandidateIds: [],
        payload: { sectionText: srcSec.text },
      });
    }
  }

  // 2. Entities
  const entityCandidateIdByName = new Map<string, string>();
  for (const srcEnt of sourceProject.snapshot.entities ?? []) {
    if (srcEnt.excluded || srcEnt.category === 'scene') continue;
    const srcId = srcEnt.id ?? srcEnt.name;
    const lineageTargetId = resolveLineageEntityMatch(sourceProject, targetProject, srcId);
    const lineageTarget = lineageTargetId
      ? targetEntities.find((e) => e.id === lineageTargetId)
      : undefined;
    const nameTarget = !lineageTarget
      ? targetEntities.find(
          (e) => normalizeUnicodeText(e.name) === normalizeUnicodeText(srcEnt.name)
        )
      : undefined;

    const candId = `xfer_ent_${srcId}`;
    entityCandidateIdByName.set(normalizeUnicodeText(srcEnt.name), candId);

    if (lineageTarget) {
      if (lineageTarget.description === srcEnt.description && lineageTarget.name === srcEnt.name) {
        continue;
      }
      candidates.push({
        id: candId,
        kind: 'entity',
        sourceId: srcId,
        sourceLabel: srcEnt.name,
        sourceSummary: srcEnt.description.slice(0, 140) || `Updated ${srcEnt.category ?? 'character'}.`,
        matchConfidence: 'lineage-matched',
        matchedTargetId: lineageTarget.id ?? lineageTarget.name,
        matchedTargetLabel: lineageTarget.name,
        recommendedAction: 'map-to-existing',
        requiresExplicitDisambiguation: false,
        dependencyCandidateIds: [],
        payload: {
          entityCategory: srcEnt.category ?? 'character',
          entityDescription: srcEnt.description,
        },
      });
    } else if (nameTarget) {
      candidates.push({
        id: candId,
        kind: 'entity',
        sourceId: srcId,
        sourceLabel: srcEnt.name,
        sourceSummary: `Name collision with target entity "${nameTarget.name}" (no shared lineage ID). Explicitly choose Map, Create Duplicate, or Skip.`,
        matchConfidence: 'ambiguous-name-only',
        matchedTargetId: nameTarget.id ?? nameTarget.name,
        matchedTargetLabel: nameTarget.name,
        recommendedAction: 'skip',
        requiresExplicitDisambiguation: true,
        dependencyCandidateIds: [],
        payload: {
          entityCategory: srcEnt.category ?? 'character',
          entityDescription: srcEnt.description,
        },
      });
    } else {
      candidates.push({
        id: candId,
        kind: 'entity',
        sourceId: srcId,
        sourceLabel: srcEnt.name,
        sourceSummary: srcEnt.description.slice(0, 140) || `New ${srcEnt.category ?? 'character'} from "${sourceProject.name}".`,
        matchConfidence: 'new-in-target',
        recommendedAction: 'create-new',
        requiresExplicitDisambiguation: false,
        dependencyCandidateIds: [],
        payload: {
          entityCategory: srcEnt.category ?? 'character',
          entityDescription: srcEnt.description,
        },
      });
    }
  }

  // 3. Relationships
  for (const srcRel of sourceProject.snapshot.relationships ?? []) {
    const existingTargetRel = (targetProject.snapshot.relationships ?? []).find(
      (r) =>
        normalizeUnicodeText(r.source) === normalizeUnicodeText(srcRel.source) &&
        normalizeUnicodeText(r.target) === normalizeUnicodeText(srcRel.target) &&
        r.label === srcRel.label
    );
    if (existingTargetRel) continue;

    const deps: string[] = [];
    const srcEntInTarget = targetEntities.some(
      (e) => normalizeUnicodeText(e.name) === normalizeUnicodeText(srcRel.source)
    );
    const tgtEntInTarget = targetEntities.some(
      (e) => normalizeUnicodeText(e.name) === normalizeUnicodeText(srcRel.target)
    );
    if (!srcEntInTarget) {
      const depId = entityCandidateIdByName.get(normalizeUnicodeText(srcRel.source));
      if (depId) deps.push(depId);
    }
    if (!tgtEntInTarget) {
      const depId = entityCandidateIdByName.get(normalizeUnicodeText(srcRel.target));
      if (depId) deps.push(depId);
    }

    candidates.push({
      id: `xfer_rel_${srcRel.id ?? `${srcRel.source}_${srcRel.target}`}`,
      kind: 'relationship',
      sourceId: srcRel.id ?? `${srcRel.source}__${srcRel.target}`,
      sourceLabel: `${srcRel.source} → ${srcRel.target} (${srcRel.label})`,
      sourceSummary: `Relationship "${srcRel.label}"${deps.length > 0 ? ` (depends on ${deps.length} entity transfer(s))` : ''}.`,
      matchConfidence: 'new-in-target',
      recommendedAction: 'create-new',
      requiresExplicitDisambiguation: false,
      dependencyCandidateIds: deps,
      payload: {
        sourceEntityName: srcRel.source,
        targetEntityName: srcRel.target,
        relationshipLabel: srcRel.label,
      },
    });
  }

  // 4. Story Bible Rules
  for (const [field, srcEntry] of Object.entries(sourceProject.snapshot.storyBible)) {
    const key = field as keyof StoryBibleFields;
    const tgtVal = targetProject.snapshot.storyBible[key]?.value ?? '';
    const srcVal = srcEntry?.value ?? '';
    if (!srcVal.trim() || srcVal === tgtVal) continue;
    candidates.push({
      id: `xfer_sb_${key}`,
      kind: 'story-bible-field',
      sourceId: key,
      sourceLabel: `Story Bible: ${key}`,
      sourceSummary: `"${srcVal.slice(0, 120)}"`,
      matchConfidence: 'lineage-matched',
      matchedTargetId: key,
      matchedTargetLabel: `Story Bible: ${key}`,
      recommendedAction: 'map-to-existing',
      requiresExplicitDisambiguation: false,
      dependencyCandidateIds: [],
      payload: {
        storyField: key,
        storyValue: srcVal,
      },
    });
  }

  return {
    sourceProjectId: sourceProject.id,
    sourceProjectName: sourceProject.name,
    sourceRevision: sourceProject.revision ?? 1,
    targetProjectId: targetProject.id,
    targetProjectName: targetProject.name,
    targetRevision: targetProject.revision ?? 1,
    candidates,
  };
}

export interface CompiledSelectiveTransferResult {
  ok: boolean;
  proposal: UnifiedProposal | null;
  compiledPreview: CompiledProposalPreviewResult | null;
  errors: string[];
}

/**
 * Compiles selected transfer decisions into a target-only E3 `UnifiedProposal`
 * with explicit ambiguity refusal, dependency enforcement, and hard-lock validation.
 */
export function compileSelectiveTransferProposal(params: {
  sourceProject: CreativeProject;
  targetProject: CreativeProject;
  plan: SelectiveTransferPlan;
  decisions: readonly SelectiveTransferDecision[];
  readerState?: ReaderPerspectiveState;
}): CompiledSelectiveTransferResult {
  const { sourceProject, targetProject, plan, decisions, readerState } = params;

  if (readerState) {
    const guard = guardActionUnderReaderScope('selective-transfer', readerState);
    if (!guard.allowed) {
      return {
        ok: false,
        proposal: null,
        compiledPreview: null,
        errors: [guard.reason ?? 'Exit Reader Mode before transferring elements between projects.'],
      };
    }
  }

  const errors: string[] = [];
  if (
    sourceProject.id !== plan.sourceProjectId ||
    (sourceProject.revision ?? 1) !== plan.sourceRevision
  ) {
    errors.push(
      `Source project "${sourceProject.name}" changed from r${plan.sourceRevision} to r${sourceProject.revision}. Refresh the transfer plan.`
    );
  }
  if (
    targetProject.id !== plan.targetProjectId ||
    (targetProject.revision ?? 1) !== plan.targetRevision
  ) {
    errors.push(
      `Target project "${targetProject.name}" changed from r${plan.targetRevision} to r${targetProject.revision}. Refresh the transfer plan.`
    );
  }
  if (errors.length > 0) {
    return { ok: false, proposal: null, compiledPreview: null, errors };
  }

  const candidateById = new Map(plan.candidates.map((c) => [c.id, c]));
  const selectedDecisions = decisions.filter((d) => d.selected && d.resolution !== 'skip');
  if (selectedDecisions.length === 0) {
    return {
      ok: false,
      proposal: null,
      compiledPreview: null,
      errors: ['Select at least one non-skipped item to transfer.'],
    };
  }

  const selectedIds = new Set(selectedDecisions.map((d) => d.candidateId));
  const manuscriptHunks: UnifiedManuscriptHunk[] = [];
  const modelOperations: UnifiedModelOperation[] = [];
  const opIdByCandidateId = new Map<string, string>();
  const targetSections = manuscriptSections(targetProject);

  // First pass: check ambiguity & dependency closure
  for (const dec of selectedDecisions) {
    const cand = candidateById.get(dec.candidateId);
    if (!cand) continue;
    if (
      cand.requiresExplicitDisambiguation &&
      dec.resolution === 'map-to-existing' &&
      !dec.explicitTargetId
    ) {
      errors.push(`"${cand.sourceLabel}" is an ambiguous name-only match and requires an explicit target mapping before transfer.`);
    }
    for (const depId of cand.dependencyCandidateIds) {
      if (!selectedIds.has(depId)) {
        const depCand = candidateById.get(depId);
        errors.push(
          `"${cand.sourceLabel}" depends on "${depCand?.sourceLabel ?? depId}". Select both or unselect "${cand.sourceLabel}".`
        );
      }
    }
  }
  if (errors.length > 0) {
    return { ok: false, proposal: null, compiledPreview: null, errors };
  }

  // Second pass: emit typed E3 hunks and model operations
  for (const dec of selectedDecisions) {
    const cand = candidateById.get(dec.candidateId);
    if (!cand) continue;

    if (cand.kind === 'section-text') {
      const targetSecId = dec.explicitTargetId || cand.matchedTargetId;
      const targetSec = targetSections.find((s) => s.id === targetSecId);
      if (!targetSec) {
        errors.push(`Target section for "${cand.sourceLabel}" was not found.`);
        continue;
      }
      const hunkId = `hunk_xfer_${cand.sourceId}`;
      opIdByCandidateId.set(cand.id, hunkId);
      manuscriptHunks.push({
        id: hunkId,
        sectionId: targetSec.id,
        sectionTitle: targetSec.title || targetSec.id,
        operation: 'replace',
        startOffset: 0,
        endOffset: targetSec.text.length,
        expectedText: targetSec.text,
        replacementText: cand.payload.sectionText ?? '',
        rationale: `Transferred from "${sourceProject.name}" (r${sourceProject.revision}) scene "${cand.sourceLabel}".`,
        dependencyIds: [],
      });
    } else if (cand.kind === 'entity') {
      const opId = `mop_xfer_${cand.sourceId}`;
      opIdByCandidateId.set(cand.id, opId);
      if (dec.resolution === 'map-to-existing' && (dec.explicitTargetId || cand.matchedTargetId)) {
        const tgtId = dec.explicitTargetId || cand.matchedTargetId!;
        const tgtEnt = (targetProject.snapshot.entities ?? []).find((e) => (e.id ?? e.name) === tgtId);
        modelOperations.push({
          id: opId,
          targetType: 'entity',
          action: 'update',
          targetId: tgtId,
          targetLabel: tgtEnt?.name ?? cand.matchedTargetLabel ?? cand.sourceLabel,
          entityCategory: cand.payload.entityCategory ?? 'character',
          beforeValue: tgtEnt?.description ?? '',
          afterValue: cand.payload.entityDescription ?? '',
          rationale: `Transferred entity description from "${sourceProject.name}" into matched target "${tgtEnt?.name ?? tgtId}".`,
          dependencyIds: [],
        });
      } else {
        const label =
          cand.matchConfidence === 'ambiguous-name-only'
            ? `${cand.sourceLabel} (from ${sourceProject.name})`
            : cand.sourceLabel;
        modelOperations.push({
          id: opId,
          targetType: 'entity',
          action: 'create',
          targetId: `ent_xfer_${cand.sourceId}`,
          targetLabel: label,
          entityCategory: cand.payload.entityCategory ?? 'character',
          beforeValue: '',
          afterValue: cand.payload.entityDescription ?? '',
          rationale: `Imported new entity from "${sourceProject.name}" (r${sourceProject.revision}).`,
          dependencyIds: [],
        });
      }
    } else if (cand.kind === 'story-bible-field' && cand.payload.storyField) {
      const opId = `mop_xfer_sb_${cand.payload.storyField}`;
      opIdByCandidateId.set(cand.id, opId);
      modelOperations.push({
        id: opId,
        targetType: 'story_bible',
        action: 'update',
        targetId: cand.payload.storyField,
        targetLabel: `Story Bible: ${cand.payload.storyField}`,
        field: cand.payload.storyField,
        beforeValue: targetProject.snapshot.storyBible[cand.payload.storyField]?.value ?? '',
        afterValue: cand.payload.storyValue ?? '',
        rationale: `Transferred Story Bible rule "${cand.payload.storyField}" from "${sourceProject.name}".`,
        dependencyIds: [],
      });
    }
  }

  // Third pass: relationships (with resolved dependency op IDs)
  for (const dec of selectedDecisions) {
    const cand = candidateById.get(dec.candidateId);
    if (!cand || cand.kind !== 'relationship') continue;
    const opId = `mop_xfer_rel_${cand.sourceId}`;
    const deps = cand.dependencyCandidateIds
      .map((d) => opIdByCandidateId.get(d))
      .filter((id): id is string => Boolean(id));
    modelOperations.push({
      id: opId,
      targetType: 'relationship',
      action: 'create',
      targetId: `rel_xfer_${cand.sourceId}`,
      targetLabel: `${cand.payload.sourceEntityName} → ${cand.payload.targetEntityName}`,
      sourceEntityId: cand.payload.sourceEntityName,
      targetEntityId: cand.payload.targetEntityName,
      relationshipType: cand.payload.relationshipLabel ?? 'Connected',
      beforeValue: '',
      afterValue: cand.payload.relationshipLabel ?? 'Connected',
      rationale: `Transferred relationship from "${sourceProject.name}" (r${sourceProject.revision}).`,
      dependencyIds: deps,
    });
  }

  if (errors.length > 0) {
    return { ok: false, proposal: null, compiledPreview: null, errors };
  }

  const proposal = createUnifiedProposalEnvelope({
    project: targetProject,
    originOperation: 'selective-transfer',
    title: `Selective Transfer from "${sourceProject.name}" (${selectedDecisions.length} item(s))`,
    rationale: `Selectively transfers ${selectedDecisions.length} approved element(s) from "${sourceProject.name}" (r${sourceProject.revision}) into "${targetProject.name}" (r${targetProject.revision}).`,
    manuscriptHunks,
    modelOperations,
    provenance: {
      sourceProjectId: sourceProject.id,
      sourceProjectName: sourceProject.name,
      sourceAnchorIds: selectedDecisions.map((d) => d.candidateId),
    },
  });

  const compiledPreview = compileUnifiedProposalPreview(targetProject, proposal);
  return {
    ok: compiledPreview.canApply,
    proposal,
    compiledPreview,
    errors: compiledPreview.diagnostics
      .filter((d) => d.severity === 'hard-block')
      .map((d) => d.message),
  };
}
