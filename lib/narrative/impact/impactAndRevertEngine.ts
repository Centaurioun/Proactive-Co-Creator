import type { CreativeProject } from '../../../shared/types.ts';
import type {
  ProposalSpeculativeImpact,
  UnifiedManuscriptHunk,
  UnifiedModelOperation,
  UnifiedProposal,
} from '../../../shared/unifiedProposalTypes.ts';
import {
  appliedProposalReceiptSchema,
  type AppliedProposalReceipt,
} from '../../../shared/storyLabTypes.ts';
import {
  compileUnifiedProposalPreview,
  computeProjectBaseSnapshotDigest,
  createUnifiedProposalEnvelope,
  type CompiledProposalPreviewResult,
} from '../proposals/unifiedProposalEngine.ts';
import {
  buildVisualChangeMap,
  type VisualChangeMapProjection,
} from '../proposals/changeMapProjector.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import { normalizeUnicodeText } from '../memory/textNormalization.ts';

/**
 * PCC-EV-WP05 D5 — Narrative Impact Analysis (V7), Aggregate Multi-Proposal Compiler,
 * and Safe Selective Revert Engine.
 *
 * Guarantees:
 * - Strictly separates (1) deterministic direct patch changes, (2) deterministic structurally
 *   affected references, and (3) non-binding speculative AI downstream impacts.
 * - Multi-idea / multi-proposal compilation flags overlapping spans, duplicate/contradictory
 *   mutations, stale bases, unmet dependencies, and hard locks before apply.
 * - Safe Selective Revert operates strictly on the target applied receipt, preserving all
 *   unrelated later edits and refusing ambiguous/overwritten spans honestly instead of
 *   rolling back entire historical snapshots.
 */

export interface StructuralReferenceImpact {
  id: string;
  referenceKind: 'unmodified-scene' | 'relationship' | 'chronology' | 'thread' | 'epistemic';
  targetLabel: string;
  linkedChangeLabel: string;
  reason: string;
}

export interface NarrativeImpactAnalysisReport {
  patchDigest: string;
  compiledPreview: CompiledProposalPreviewResult;
  visualChangeMap: VisualChangeMapProjection;
  directChanges: {
    manuscriptHunks: UnifiedManuscriptHunk[];
    modelOperations: UnifiedModelOperation[];
  };
  structurallyAffectedReferences: StructuralReferenceImpact[];
  speculativeImpacts: ProposalSpeculativeImpact[];
}

export function buildNarrativeImpactAnalysis(
  project: CreativeProject,
  proposal: UnifiedProposal
): NarrativeImpactAnalysisReport {
  const compiledPreview = compileUnifiedProposalPreview(project, proposal);
  const visualChangeMap = buildVisualChangeMap(project, proposal, compiledPreview);

  const selectedSet = new Set(proposal.selectedIds);
  const selectedHunks = proposal.manuscriptHunks.filter((h) => selectedSet.has(h.id));
  const selectedModelOps = proposal.modelOperations.filter((op) => selectedSet.has(op.id));

  const touchedSectionIds = new Set(selectedHunks.map((h) => h.sectionId));
  const touchedEntityLabels = new Set<string>();
  const touchedEntityIds = new Set<string>();
  for (const op of selectedModelOps) {
    if (op.targetType === 'entity' || op.targetType === 'attribute') {
      touchedEntityIds.add(op.targetId);
      touchedEntityLabels.add(normalizeUnicodeText(op.targetLabel));
    }
  }

  const structurallyAffectedReferences: StructuralReferenceImpact[] = [];

  // 1. Unmodified scenes mentioning modified entities
  const sections = manuscriptSections(project);
  for (const sec of sections) {
    if (touchedSectionIds.has(sec.id)) continue;
    const normSec = normalizeUnicodeText(sec.text);
    for (const label of touchedEntityLabels) {
      if (label.length >= 2 && normSec.includes(label)) {
        structurallyAffectedReferences.push({
          id: `sref_sec_${sec.id}_${label}`,
          referenceKind: 'unmodified-scene',
          targetLabel: sec.title || sec.id,
          linkedChangeLabel: label,
          reason: `Unmodified scene mentions changed entity "${label}".`,
        });
      }
    }
  }

  // 2. Relationships referencing changed entities
  for (const rel of project.snapshot.relationships ?? []) {
    const touchesSource =
      (rel.sourceId && touchedEntityIds.has(rel.sourceId)) ||
      touchedEntityLabels.has(normalizeUnicodeText(rel.source));
    const touchesTarget =
      (rel.targetId && touchedEntityIds.has(rel.targetId)) ||
      touchedEntityLabels.has(normalizeUnicodeText(rel.target));
    if (touchesSource || touchesTarget) {
      structurallyAffectedReferences.push({
        id: `sref_rel_${rel.id ?? `${rel.source}_${rel.target}`}`,
        referenceKind: 'relationship',
        targetLabel: `${rel.source} → ${rel.target} (${rel.label})`,
        linkedChangeLabel: touchesSource ? rel.source : rel.target,
        reason: `Canonical relationship endpoint is modified by this proposal.`,
      });
    }
  }

  // 3. Chronology records & causal edges anchored to modified scenes
  for (const chrono of project.narrative?.chronologyRecords ?? []) {
    if (touchedSectionIds.has(chrono.sectionId)) {
      structurallyAffectedReferences.push({
        id: `sref_chrono_${chrono.sectionId}`,
        referenceKind: 'chronology',
        targetLabel: chrono.displayLabel || chrono.sectionId,
        linkedChangeLabel: chrono.sectionId,
        reason: `Scene chronology marker (${chrono.precision}) is anchored to a modified scene.`,
      });
    }
  }

  // 4. Narrative threads anchored to modified scenes or entities
  for (const thread of project.narrative?.narrativeThreads ?? []) {
    const allAnchors = [
      ...(thread.setupAnchors ?? []),
      ...(thread.reminderAnchors ?? []),
      ...(thread.payoffAnchors ?? []),
    ];
    const linkedSec = allAnchors.some((a) => a.sectionId && touchedSectionIds.has(a.sectionId));
    const linkedEnt = Boolean(
      thread.characterEntityId && touchedEntityIds.has(thread.characterEntityId)
    );
    if (linkedSec || linkedEnt) {
      structurallyAffectedReferences.push({
        id: `sref_thread_${thread.id}`,
        referenceKind: 'thread',
        targetLabel: `${thread.title} (${thread.kind})`,
        linkedChangeLabel: linkedSec ? 'Modified scene' : 'Modified entity',
        reason: `Tracked narrative thread (${thread.status}) spans a target changed by this proposal.`,
      });
    }
  }

  // 5. Epistemic assertions anchored to modified scenes or holders
  for (const assertion of project.narrative?.epistemicAssertions ?? []) {
    const hitScene = Boolean(
      (assertion.sectionId && touchedSectionIds.has(assertion.sectionId)) ||
      (assertion.asOfSectionId && touchedSectionIds.has(assertion.asOfSectionId))
    );
    const hitHolder =
      touchedEntityIds.has(assertion.holderId) ||
      touchedEntityLabels.has(normalizeUnicodeText(assertion.holderName));
    if (hitScene || hitHolder) {
      const claimPreview = (assertion.claimLabel || assertion.claimText || '').slice(0, 60);
      structurallyAffectedReferences.push({
        id: `sref_epi_${assertion.id}`,
        referenceKind: 'epistemic',
        targetLabel: `${assertion.holderName}: ${claimPreview}`,
        linkedChangeLabel: hitHolder
          ? assertion.holderName
          : assertion.sectionId ?? assertion.asOfSectionId ?? 'scene',
        reason: `Character knowledge state (${assertion.state}) references a modified target.`,
      });
    }
  }

  return {
    patchDigest: compiledPreview.patchDigest,
    compiledPreview,
    visualChangeMap,
    directChanges: {
      manuscriptHunks: selectedHunks,
      modelOperations: selectedModelOps,
    },
    structurallyAffectedReferences,
    speculativeImpacts: proposal.speculativeImpacts ?? [],
  };
}

export interface AggregateProposalCompileResult {
  combinedProposal: UnifiedProposal;
  compiledPreview: CompiledProposalPreviewResult;
  staleSourceProposalIds: string[];
  duplicateOperationWarnings: string[];
}

/**
 * Multi-Idea / Multi-Proposal Aggregate Compiler (`CE-02.11`, `IR-04`):
 * Merges 2+ staged proposals into a single conflict-checked E3 `UnifiedProposal`,
 * preserving every individual operation ID so overlapping spans, contradictory model
 * mutations, stale base revisions, and hard locks are deterministically surfaced.
 */
export function compileAggregateProposals(
  project: CreativeProject,
  proposals: readonly UnifiedProposal[],
  title?: string
): AggregateProposalCompileResult {
  const currentRev = project.revision ?? 1;
  const currentDigest = computeProjectBaseSnapshotDigest(project);

  const staleSourceProposalIds: string[] = [];
  const duplicateOperationWarnings: string[] = [];
  const combinedHunks: UnifiedManuscriptHunk[] = [];
  const combinedModelOps: UnifiedModelOperation[] = [];
  const combinedSpeculative: ProposalSpeculativeImpact[] = [];
  const seenHunkFingerprints = new Set<string>();
  const seenModelFingerprints = new Set<string>();

  proposals.forEach((prop, idx) => {
    if (
      prop.projectId !== project.id ||
      prop.baseRevision !== currentRev ||
      prop.baseSnapshotDigest !== currentDigest
    ) {
      staleSourceProposalIds.push(prop.id);
    }

    const selected = new Set(prop.selectedIds);
    for (const h of prop.manuscriptHunks) {
      if (!selected.has(h.id)) continue;
      const fp = `${h.sectionId}:${h.operation}:${h.startOffset}:${h.endOffset}:${h.replacementText}`;
      if (seenHunkFingerprints.has(fp)) {
        duplicateOperationWarnings.push(
          `Deduplicated identical manuscript hunk in "${h.sectionTitle}" from "${prop.title}".`
        );
        continue;
      }
      seenHunkFingerprints.add(fp);
      combinedHunks.push({
        ...h,
        id: `agg_${idx + 1}_${h.id}`,
      });
    }

    for (const op of prop.modelOperations) {
      if (!selected.has(op.id)) continue;
      const fp = `${op.targetType}:${op.action}:${op.targetId}:${op.field ?? ''}:${op.afterValue ?? ''}`;
      if (seenModelFingerprints.has(fp)) {
        duplicateOperationWarnings.push(
          `Deduplicated identical model operation on "${op.targetLabel}" from "${prop.title}".`
        );
        continue;
      }
      seenModelFingerprints.add(fp);
      combinedModelOps.push({
        ...op,
        id: `agg_${idx + 1}_${op.id}`,
        dependencyIds: op.dependencyIds.map((d) => `agg_${idx + 1}_${d}`),
      });
    }

    combinedSpeculative.push(...(prop.speculativeImpacts ?? []));
  });

  const combinedProposal = createUnifiedProposalEnvelope({
    project,
    originOperation: proposals[0]?.originOperation ?? 'creative-session',
    title:
      title?.trim() ||
      `Aggregate Proposal (${proposals.length} staged items)`.slice(0, 320),
    rationale: `Combined ${proposals.length} proposals: ${proposals.map((p) => p.title).join('; ').slice(0, 1200)}`,
    manuscriptHunks: combinedHunks,
    modelOperations: combinedModelOps,
    speculativeImpacts: combinedSpeculative.slice(0, 12),
  });

  // If any source proposal was stale, downgrade the aggregate baseRevision to force honest hard-block
  const guardedProposal: UnifiedProposal =
    staleSourceProposalIds.length > 0
      ? {
          ...combinedProposal,
          baseRevision: Math.max(
            1,
            Math.min(...proposals.map((p) => p.baseRevision), currentRev - 1)
          ),
        }
      : combinedProposal;

  const compiledPreview = compileUnifiedProposalPreview(project, guardedProposal);

  return {
    combinedProposal: guardedProposal,
    compiledPreview,
    staleSourceProposalIds,
    duplicateOperationWarnings,
  };
}

/**
 * Creates a durable revision receipt when an E3 proposal is applied (`CE-04.5`).
 */
export function createAppliedProposalReceipt(params: {
  appliedProposal: UnifiedProposal;
  inverseProposal: UnifiedProposal;
}): AppliedProposalReceipt {
  const { appliedProposal, inverseProposal } = params;
  const selectedSet = new Set(appliedProposal.selectedIds);
  return appliedProposalReceiptSchema.parse({
    id: `rcpt_${appliedProposal.id}_r${appliedProposal.appliedAtRevision ?? appliedProposal.baseRevision + 1}`,
    proposalId: appliedProposal.id,
    title: appliedProposal.title,
    originOperation: appliedProposal.originOperation,
    baseRevision: appliedProposal.baseRevision,
    appliedAtRevision: appliedProposal.appliedAtRevision ?? appliedProposal.baseRevision + 1,
    appliedAt: appliedProposal.appliedAt ?? Date.now(),
    patchDigest: appliedProposal.patchDigest,
    appliedManuscriptHunks: appliedProposal.manuscriptHunks.filter((h) => selectedSet.has(h.id)),
    appliedModelOperations: appliedProposal.modelOperations.filter((op) => selectedSet.has(op.id)),
    inverseManuscriptHunks: inverseProposal.manuscriptHunks,
    inverseModelOperations: inverseProposal.modelOperations,
    sourceTransferFromProjectId: appliedProposal.provenance?.sourceProjectId,
    sourceTransferFromProjectName: appliedProposal.provenance?.sourceProjectName,
  });
}

export interface SelectiveRevertConflict {
  operationId: string;
  targetLabel: string;
  code: 'TARGET_MISSING' | 'OVERWRITTEN_BY_LATER_EDIT' | 'AMBIGUOUS_SPAN_MATCH' | 'ALREADY_REVERTED';
  message: string;
}

export interface SelectiveRevertBuildResult {
  ok: boolean;
  proposal: UnifiedProposal | null;
  conflicts: SelectiveRevertConflict[];
  preservedLaterEditsCount: number;
  summary: string;
}

/**
 * Safe Selective Revert (`CE-04.5`):
 * Builds a reviewed E3 inverse `UnifiedProposal` against the CURRENT project revision that reverts
 * ONLY the operations from `receipt` while preserving unrelated later edits.
 *
 * - If a later edit occurred in a DIFFERENT section or DIFFERENT offset/entity/attribute,
 *   we relocate exact applied spans cleanly and preserve all unrelated later edits.
 * - If a later edit overwrote or ambiguously duplicated the exact reverted span or model field,
 *   we fail closed with explicit `SelectiveRevertConflict[]` diagnostics instead of rolling back
 *   whole historical snapshots or corrupting later work!
 */
export function buildSafeSelectiveRevertProposal(
  currentProject: CreativeProject,
  receipt: AppliedProposalReceipt
): SelectiveRevertBuildResult {
  const conflicts: SelectiveRevertConflict[] = [];

  if (receipt.revertedByRevision !== undefined) {
    conflicts.push({
      operationId: receipt.id,
      targetLabel: receipt.title,
      code: 'ALREADY_REVERTED',
      message: `Receipt "${receipt.title}" was already selectively reverted at revision r${receipt.revertedByRevision}.`,
    });
    return {
      ok: false,
      proposal: null,
      conflicts,
      preservedLaterEditsCount: 0,
      summary: conflicts[0].message,
    };
  }

  const currentSections = manuscriptSections(currentProject);
  const sectionById = new Map(currentSections.map((s) => [s.id, s]));
  const revertHunks: UnifiedManuscriptHunk[] = [];
  const revertModelOps: UnifiedModelOperation[] = [];
  let preservedLaterEditsCount = Math.max(0, (currentProject.revision ?? 1) - receipt.appliedAtRevision);

  // 1. Relocate & verify each inverse manuscript hunk against current sections
  for (const invHunk of receipt.inverseManuscriptHunks) {
    const sec = sectionById.get(invHunk.sectionId);
    if (!sec) {
      conflicts.push({
        operationId: invHunk.id,
        targetLabel: invHunk.sectionTitle,
        code: 'TARGET_MISSING',
        message: `Section "${invHunk.sectionTitle}" no longer exists in the current project.`,
      });
      continue;
    }

    if (invHunk.operation === 'insert') {
      // Original op was a delete; check that offset is still bounded, else fail safely
      if (invHunk.startOffset <= sec.text.length) {
        revertHunks.push({
          ...invHunk,
          id: `srev_${invHunk.id}`,
          sectionTitle: sec.title || invHunk.sectionTitle,
        });
      } else {
        conflicts.push({
          operationId: invHunk.id,
          targetLabel: sec.title || invHunk.sectionTitle,
          code: 'OVERWRITTEN_BY_LATER_EDIT',
          message: `Later edits shortened "${sec.title || invHunk.sectionTitle}" past the original deletion point [${invHunk.startOffset}]. Manual inspection required.`,
        });
      }
      continue;
    }

    // For inverse 'delete' or 'replace', expectedText is the exact text inserted/replaced by the applied proposal.
    const needle = invHunk.expectedText;
    const directSlice = sec.text.slice(invHunk.startOffset, invHunk.endOffset);
    if (directSlice === needle) {
      revertHunks.push({
        ...invHunk,
        id: `srev_${invHunk.id}`,
        sectionTitle: sec.title || invHunk.sectionTitle,
      });
      continue;
    }

    // Check if an unrelated later edit shifted offsets in the same section while leaving our exact span intact!
    if (needle.length > 0) {
      const firstIdx = sec.text.indexOf(needle);
      const secondIdx = firstIdx !== -1 ? sec.text.indexOf(needle, firstIdx + 1) : -1;
      if (firstIdx !== -1 && secondIdx === -1) {
        preservedLaterEditsCount += 1;
        revertHunks.push({
          ...invHunk,
          id: `srev_${invHunk.id}`,
          sectionTitle: sec.title || invHunk.sectionTitle,
          startOffset: firstIdx,
          endOffset: firstIdx + needle.length,
          rationale: `Selective Revert (offset relocated ${invHunk.startOffset}→${firstIdx}, preserving unrelated edits): ${invHunk.rationale}`,
        });
        continue;
      }
      if (firstIdx !== -1 && secondIdx !== -1) {
        conflicts.push({
          operationId: invHunk.id,
          targetLabel: sec.title || invHunk.sectionTitle,
          code: 'AMBIGUOUS_SPAN_MATCH',
          message: `The applied text now appears multiple times in "${sec.title || invHunk.sectionTitle}"; refusing ambiguous automatic revert.`,
        });
        continue;
      }
    }

    conflicts.push({
      operationId: invHunk.id,
      targetLabel: sec.title || invHunk.sectionTitle,
      code: 'OVERWRITTEN_BY_LATER_EDIT',
      message: `A later edit modified or removed the text applied by "${receipt.title}" in "${sec.title || invHunk.sectionTitle}". Selective revert halted to protect your later edit.`,
    });
  }

  // 2. Verify each inverse model operation against current canonical snapshot
  const entities = currentProject.snapshot.entities ?? [];
  const relationships = currentProject.snapshot.relationships ?? [];
  const storyBible = currentProject.snapshot.storyBible;

  for (const invOp of receipt.inverseModelOperations) {
    if (invOp.targetType === 'story_bible') {
      const fieldKey = (invOp.field || invOp.targetId) as keyof typeof storyBible;
      const currentVal = storyBible[fieldKey]?.value ?? '';
      if (currentVal !== (invOp.beforeValue ?? '')) {
        conflicts.push({
          operationId: invOp.id,
          targetLabel: invOp.targetLabel,
          code: 'OVERWRITTEN_BY_LATER_EDIT',
          message: `Story Bible field "${String(fieldKey)}" was later edited to "${currentVal.slice(0, 60)}". Refusing to overwrite your newer value.`,
        });
        continue;
      }
      revertModelOps.push({ ...invOp, id: `srev_${invOp.id}` });
    } else if (invOp.targetType === 'attribute') {
      const ent = entities.find(
        (e) =>
          e.id === invOp.targetId ||
          normalizeUnicodeText(e.name) === normalizeUnicodeText(invOp.targetLabel)
      );
      if (!ent) {
        conflicts.push({
          operationId: invOp.id,
          targetLabel: invOp.targetLabel,
          code: 'TARGET_MISSING',
          message: `Entity "${invOp.targetLabel}" no longer exists.`,
        });
        continue;
      }
      const attr = ent.attributes.find(
        (a) => normalizeUnicodeText(a.name) === normalizeUnicodeText(invOp.field || '')
      );
      const currentVal = attr ? attr.confirmedValue ?? attr.value[0]?.name ?? '' : '';
      if (invOp.beforeValue !== undefined && currentVal !== invOp.beforeValue) {
        conflicts.push({
          operationId: invOp.id,
          targetLabel: `${invOp.targetLabel}.${invOp.field ?? ''}`,
          code: 'OVERWRITTEN_BY_LATER_EDIT',
          message: `Attribute "${invOp.targetLabel}.${invOp.field ?? ''}" was modified after r${receipt.appliedAtRevision}. Refusing to overwrite the newer value.`,
        });
        continue;
      }
      revertModelOps.push({ ...invOp, id: `srev_${invOp.id}` });
    } else if (invOp.targetType === 'entity') {
      const ent = entities.find(
        (e) =>
          e.id === invOp.targetId ||
          normalizeUnicodeText(e.name) === normalizeUnicodeText(invOp.targetLabel)
      );
      if (invOp.action === 'delete' && !ent) {
        conflicts.push({
          operationId: invOp.id,
          targetLabel: invOp.targetLabel,
          code: 'TARGET_MISSING',
          message: `Created entity "${invOp.targetLabel}" is already absent.`,
        });
        continue;
      }
      if (invOp.action === 'update' && ent) {
        const currentFieldVal = invOp.field === 'name' ? ent.name : ent.description;
        if (invOp.beforeValue !== undefined && currentFieldVal !== invOp.beforeValue) {
          conflicts.push({
            operationId: invOp.id,
            targetLabel: invOp.targetLabel,
            code: 'OVERWRITTEN_BY_LATER_EDIT',
            message: `Entity "${invOp.targetLabel}" was modified by a later edit. Refusing to clobber later changes.`,
          });
          continue;
        }
      }
      revertModelOps.push({ ...invOp, id: `srev_${invOp.id}` });
    } else if (invOp.targetType === 'relationship') {
      const rel = relationships.find((r) => r.id === invOp.targetId);
      if (invOp.action === 'update' && rel && invOp.beforeValue && rel.label !== invOp.beforeValue) {
        conflicts.push({
          operationId: invOp.id,
          targetLabel: invOp.targetLabel,
          code: 'OVERWRITTEN_BY_LATER_EDIT',
          message: `Relationship "${invOp.targetLabel}" was later changed to "${rel.label}".`,
        });
        continue;
      }
      revertModelOps.push({ ...invOp, id: `srev_${invOp.id}` });
    }
  }

  if (conflicts.length > 0 || (revertHunks.length === 0 && revertModelOps.length === 0)) {
    return {
      ok: false,
      proposal: null,
      conflicts,
      preservedLaterEditsCount,
      summary:
        conflicts[0]?.message ||
        `Receipt "${receipt.title}" has no revertible operations remaining.`,
    };
  }

  const proposal = createUnifiedProposalEnvelope({
    id: `selrev_${receipt.id}_r${currentProject.revision}`,
    project: currentProject,
    originOperation: 'selective-revert',
    title: `Selective Revert: ${receipt.title}`,
    rationale: `Selectively reverts "${receipt.title}" (originally applied at r${receipt.appliedAtRevision}) while preserving all unrelated later edits.`,
    manuscriptHunks: revertHunks,
    modelOperations: revertModelOps,
    provenance: {
      revertedReceiptId: receipt.id,
      sourceAnchorIds: [receipt.id, receipt.proposalId],
    },
  });

  return {
    ok: true,
    proposal,
    conflicts: [],
    preservedLaterEditsCount,
    summary: `Prepared conflict-free Selective Revert for "${receipt.title}" (${revertHunks.length} hunk(s), ${revertModelOps.length} model op(s)); unrelated later edits preserved.`,
  };
}
