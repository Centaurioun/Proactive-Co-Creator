import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CreativeProject } from '../../shared/types';
import {
  CreativeLock,
  CreativeLockHardness,
  CreativeLockTargetKind,
  UnifiedProposal,
} from '../../shared/unifiedProposalTypes';
import {
  buildVisualChangeMap,
  ChangeMapDiffState,
} from '../../lib/narrative/proposals/changeMapProjector';
import {
  createCreativeLockRecord,
  listProjectCreativeLocks,
} from '../../lib/narrative/proposals/creativeLocks';
import {
  compileUnifiedProposalPreview,
  createUnifiedProposalEnvelope,
  updateUnifiedProposalSelectionOrEdits,
} from '../../lib/narrative/proposals/unifiedProposalEngine';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import {
  buildNarrativeImpactAnalysis,
  buildSafeSelectiveRevertProposal,
} from '../../lib/narrative/impact/impactAndRevertEngine';
import { isAbortError, requestSpeculativeImpactAnalysis } from '../../services/apiClient';
import type { SpeculativeImpactItem } from '../../shared/narrativeAiSchemas';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface UnifiedProposalReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: CreativeProject;
  proposal: UnifiedProposal | null;
  lastUndoProposal?: UnifiedProposal | null;
  targetProjectLabel?: string;
  onApplyProposal: (proposal: UnifiedProposal) => Promise<{ ok: boolean; message?: string }>;
  onSaveProposalDraft?: (proposal: UnifiedProposal) => boolean | Promise<boolean> | void;
  onDeleteProposalDraft?: (proposalId: string) => boolean | Promise<boolean> | void;
  onClearRevertedReceipts?: () => boolean | Promise<boolean> | void;
  onSaveLocks?: (locks: CreativeLock[]) => boolean | Promise<boolean> | void;
  onSaveAsAlternativeProject?: (
    proposal: UnifiedProposal,
    newName: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    alternativeProjectName?: string;
    alternativeProjectId?: string;
  }>;
  onOpenAlternativeProject?: (projectId: string) => void;
  initialTab?: 'diff' | 'changemap' | 'locks' | 'receipts';
}

function formatChangeMapSvgLabel(text: string, maxChars = 24): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1)}…`;
}

function diffStateColor(state: ChangeMapDiffState): {
  stroke: string;
  fill: string;
  badge: string;
} {
  if (state === 'added') {
    return {
      stroke: 'var(--accent-canon)',
      fill: 'var(--accent-canon-tint)',
      badge: 'border-pcc-evidence-ink/40 bg-pcc-evidence text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink',
    };
  }
  if (state === 'modified') {
    return {
      stroke: 'var(--accent-belief)',
      fill: 'var(--accent-belief-tint)',
      badge: 'border-pcc-stale-ink/40 bg-pcc-stale text-pcc-stale-ink dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink',
    };
  }
  if (state === 'removed') {
    return {
      stroke: 'var(--accent-danger)',
      fill: 'var(--accent-danger-tint)',
      badge: 'border-pcc-danger-ink/40 bg-pcc-danger text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink',
    };
  }
  return {
    stroke: 'var(--border-control)',
    fill: 'var(--bg-mat)',
    badge: 'border-pcc-line bg-pcc-mat text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary',
  };
}

export const UnifiedProposalReviewModal: React.FC<UnifiedProposalReviewModalProps> = ({
  isOpen,
  onClose,
  project,
  proposal,
  lastUndoProposal,
  targetProjectLabel,
  onApplyProposal,
  onSaveProposalDraft,
  onDeleteProposalDraft,
  onClearRevertedReceipts,
  onSaveLocks,
  onSaveAsAlternativeProject,
  onOpenAlternativeProject,
  initialTab = 'diff',
}) => {
  const [workingProposal, setWorkingProposal] = useState<UnifiedProposal | null>(proposal);
  const [prevProposal, setPrevProposal] = useState<UnifiedProposal | null>(proposal);
  const [activeTab, setActiveTab] = useState<'diff' | 'changemap' | 'locks' | 'receipts'>(initialTab);
  const [prevOpenTabKey, setPrevOpenTabKey] = useState<string>(`${isOpen}:${initialTab}`);
  const [editingHunkId, setEditingHunkId] = useState<string | null>(null);
  const [editingModelOpId, setEditingModelOpId] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // V7 Change Map display filter + optional AI speculative impact analysis (D5)
  const [changeMapMode, setChangeMapMode] = useState<'after' | 'before' | 'changes-only'>('after');
  const [speculativeRunning, setSpeculativeRunning] = useState(false);
  const [speculativeError, setSpeculativeError] = useState<string | null>(null);
  const [speculativeItems, setSpeculativeItems] = useState<SpeculativeImpactItem[]>([]);
  const speculativeAbortRef = React.useRef<AbortController | null>(null);

  // Save as Alternative Project inline state (never auto-switches!)
  const [altPromptOpen, setAltPromptOpen] = useState(false);
  const [altProjectName, setAltProjectName] = useState('');
  const [creatingAlt, setCreatingAlt] = useState(false);
  const [createdAltResult, setCreatedAltResult] = useState<{ id: string; name: string } | null>(null);

  // Creative Lock creation form state (`+ Add lock`)
  const [newLockHardness, setNewLockHardness] = useState<CreativeLockHardness>('hard-structural');
  const [newLockTargetKind, setNewLockTargetKind] = useState<CreativeLockTargetKind>('entity');
  const [newLockTargetLabel, setNewLockTargetLabel] = useState('');
  const [newLockAttributeKey, setNewLockAttributeKey] = useState('');
  const [newLockExpectedValue, setNewLockExpectedValue] = useState('');
  const [newLockRuleText, setNewLockRuleText] = useState('');

  if (proposal !== prevProposal) {
    const transitionedToApplied = Boolean(
      proposal &&
        prevProposal &&
        proposal.id === prevProposal.id &&
        proposal.status === 'applied'
    );
    setPrevProposal(proposal);
    setWorkingProposal(proposal);
    if (!transitionedToApplied) {
      setFeedback(null);
    }
    setEditingHunkId(null);
    setEditingModelOpId(null);
  }

  const openTabKey = `${isOpen}:${initialTab}`;
  if (openTabKey !== prevOpenTabKey) {
    setPrevOpenTabKey(openTabKey);
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }

  const activeLocks = useMemo(() => listProjectCreativeLocks(project), [project]);
  const appliedReceipts = useMemo(
    () => [...(project.narrative?.appliedProposalReceipts ?? [])].reverse(),
    [project.narrative?.appliedProposalReceipts]
  );

  const compiledPreview = useMemo(() => {
    if (!workingProposal) return null;
    return compileUnifiedProposalPreview(project, workingProposal);
  }, [project, workingProposal]);

  const changeMap = useMemo(() => {
    if (!workingProposal || !compiledPreview) return null;
    return buildVisualChangeMap(project, workingProposal, compiledPreview);
  }, [project, workingProposal, compiledPreview]);

  const impactReport = useMemo(() => {
    if (!workingProposal) return null;
    return buildNarrativeImpactAnalysis(project, workingProposal);
  }, [project, workingProposal]);

  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !applying) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, applying, onClose]);

  if (!isOpen) return null;

  const handleRunSpeculativeImpact = async () => {
    if (!workingProposal) return;
    speculativeAbortRef.current?.abort();
    const controller = new AbortController();
    speculativeAbortRef.current = controller;
    setSpeculativeRunning(true);
    setSpeculativeError(null);
    try {
      const directChangesSummary = [
        ...workingProposal.manuscriptHunks
          .filter((h) => workingProposal.selectedIds.includes(h.id))
          .map((h) => `${h.sectionTitle}: ${h.rationale}`),
        ...workingProposal.modelOperations
          .filter((op) => workingProposal.selectedIds.includes(op.id))
          .map((op) => `${op.action} ${op.targetType} ${op.targetLabel}`),
      ].slice(0, 18);
      const result = await requestSpeculativeImpactAnalysis(
        {
          projectId: project.id,
          baseRevision: project.revision ?? 1,
          proposalTitle: workingProposal.title,
          directChangesSummary:
            directChangesSummary.length > 0
              ? directChangesSummary
              : [workingProposal.rationale || workingProposal.title],
          affectedSections: manuscriptSections(project)
            .slice(0, 8)
            .map((s) => ({
              id: s.id,
              title: s.title || s.id,
              excerpt: s.text.slice(0, 650),
            })),
          affectedEntities: project.snapshot.entities.slice(0, 20).map((e) => e.name),
          language: 'en',
        },
        controller.signal
      );
      setSpeculativeItems(result.speculativeImpacts);
    } catch (err) {
      if (isAbortError(err)) {
        setSpeculativeError('Speculative ripple check cancelled.');
      } else {
        setSpeculativeError(
          err instanceof Error
            ? err.message
            : 'Remote speculative impact request failed (no fabricated fallback).'
        );
      }
    } finally {
      setSpeculativeRunning(false);
      speculativeAbortRef.current = null;
    }
  };

  const handleCreateAlternativeFromModal = async () => {
    if (!workingProposal || !onSaveAsAlternativeProject) return;
    const trimmed = altProjectName.trim() || `${project.name} — ${workingProposal.title.slice(0, 28)}`;
    setCreatingAlt(true);
    setFeedback(null);
    try {
      const res = await onSaveAsAlternativeProject(workingProposal, trimmed);
      if (res.ok && res.alternativeProjectId && res.alternativeProjectName) {
        setCreatedAltResult({
          id: res.alternativeProjectId,
          name: res.alternativeProjectName,
        });
        setAltPromptOpen(false);
        setAltProjectName('');
      } else {
        setFeedback({
          type: 'err',
          text: res.error || 'Could not create Alternative Project.',
        });
      }
    } finally {
      setCreatingAlt(false);
    }
  };

  const selectedSet = new Set(workingProposal?.selectedIds ?? []);

  const handleToggleItemSelection = (itemId: string) => {
    if (!workingProposal) return;
    const nextSelected = new Set(workingProposal.selectedIds);
    if (nextSelected.has(itemId)) {
      nextSelected.delete(itemId);
    } else {
      nextSelected.add(itemId);
    }
    const updated = updateUnifiedProposalSelectionOrEdits(workingProposal, {
      selectedIds: Array.from(nextSelected),
    });
    setWorkingProposal(updated);
    onSaveProposalDraft?.(updated);
  };

  const handleInlineEditHunkReplacement = (hunkId: string, newReplacementText: string) => {
    if (!workingProposal) return;
    const nextHunks = workingProposal.manuscriptHunks.map((h) =>
      h.id === hunkId ? { ...h, replacementText: newReplacementText } : h
    );
    const updated = updateUnifiedProposalSelectionOrEdits(workingProposal, {
      manuscriptHunks: nextHunks,
    });
    setWorkingProposal(updated);
    onSaveProposalDraft?.(updated);
  };

  const handleInlineEditModelOpValue = (opId: string, newAfterValue: string) => {
    if (!workingProposal) return;
    const nextOps = workingProposal.modelOperations.map((op) =>
      op.id === opId ? { ...op, afterValue: newAfterValue } : op
    );
    const updated = updateUnifiedProposalSelectionOrEdits(workingProposal, {
      modelOperations: nextOps,
    });
    setWorkingProposal(updated);
    onSaveProposalDraft?.(updated);
  };

  const handleAddCreativeLock = () => {
    if (!newLockTargetLabel.trim() && !newLockRuleText.trim()) return;
    const created = createCreativeLockRecord({
      projectId: project.id,
      hardness: newLockHardness,
      targetKind: newLockTargetKind,
      targetLabel: newLockTargetLabel.trim() || 'Custom Rule',
      attributeKey: newLockAttributeKey.trim() || undefined,
      expectedValue: newLockExpectedValue.trim() || undefined,
      ruleText:
        newLockRuleText.trim() ||
        `Protect ${newLockTargetLabel.trim() || 'target'} (${newLockHardness})`,
    });
    const nextLocks = [...activeLocks, created];
    const saved = onSaveLocks?.(nextLocks);
    if (!saved) {
      setFeedback({
        type: 'err',
        text: 'Could not save Creative Lock while workspace writes are blocked.',
      });
      return;
    }
    setNewLockTargetLabel('');
    setNewLockAttributeKey('');
    setNewLockExpectedValue('');
    setNewLockRuleText('');
    if (typeof saved === 'object' && 'then' in saved) {
      setFeedback({
        type: 'ok',
        text: `Staging ${created.hardness} Creative Lock "${created.targetLabel}" in memory (pending durable storage)…`,
      });
      void saved.then(
        (persisted) => {
          if (persisted === true) {
            setFeedback({
              type: 'ok',
              text: `Added ${created.hardness} Creative Lock "${created.targetLabel}".`,
            });
          } else {
            setFeedback({
              type: 'err',
              text: `Creative Lock "${created.targetLabel}" is active in memory, but durable storage failed. Retry storage or export a backup.`,
            });
          }
        },
        () => {
          setFeedback({
            type: 'err',
            text: `Creative Lock "${created.targetLabel}" is active in memory, but durable storage failed. Retry storage or export a backup.`,
          });
        }
      );
      return;
    }
    setFeedback({
      type: 'ok',
      text: `Added ${created.hardness} Creative Lock "${created.targetLabel}".`,
    });
  };

  const handleRemoveLock = (lockId: string) => {
    const nextLocks = activeLocks.filter((l) => l.id !== lockId);
    onSaveLocks?.(nextLocks);
  };

  const handleToggleLockActive = (lockId: string) => {
    const nextLocks = activeLocks.map((l) =>
      l.id === lockId ? { ...l, active: !l.active, updatedAt: Date.now() } : l
    );
    onSaveLocks?.(nextLocks);
  };

  const handleApplySelected = async (targetProposal: UnifiedProposal | null = workingProposal) => {
    if (!targetProposal) return;
    setApplying(true);
    setFeedback(null);
    try {
      const res = await onApplyProposal(targetProposal);
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: res.message || `Applied "${targetProposal.title}" durably.`,
        });
      } else {
        setFeedback({
          type: 'err',
          text: res.message || 'Proposal apply blocked by validation or conflict check.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Proposal apply failed.',
      });
    } finally {
      setApplying(false);
    }
  };

  const nodeMap = new Map((changeMap?.nodes ?? []).map((n) => [n.id, n]));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pcc-ink/55 p-4 backdrop-blur-xs dark:bg-pcc-dark-mat/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unified-proposal-modal-title"
      data-testid="unified-proposal-review-modal"
      onClick={(event) => {
        if (event.target === event.currentTarget && !applying) {
          onClose();
        }
      }}
    >
      <div
        ref={modalContainerRef}
        className="pcc-canon-surface flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pcc-line px-6 py-4 dark:border-pcc-dark-line">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="unified-proposal-modal-title" className="pcc-editorial text-lg font-bold text-pcc-ink dark:text-pcc-dark-ink">
                {workingProposal ? workingProposal.title : 'Creative Locks & Unified Proposal Engine (E3)'}
              </h2>
              {workingProposal && (
                <span className="rounded border border-pcc-line bg-pcc-mat px-2 py-0.5 font-mono text-[11px] text-pcc-action pcc-tabular dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-action">
                  Base r{workingProposal.baseRevision} · Patch {compiledPreview?.patchDigest.slice(0, 8)}
                </span>
              )}
              {targetProjectLabel && (
                <span
                  data-testid="e3-target-project-badge"
                  className="rounded border border-pcc-action/40 bg-pcc-draft px-2 py-0.5 font-mono text-[11px] text-pcc-action dark:border-pcc-dark-action/40 dark:bg-pcc-dark-draft dark:text-pcc-dark-action"
                >
                  Target Project: {targetProjectLabel}
                </span>
              )}
              {workingProposal?.provenance?.sessionId && (
                <span
                  data-testid="e3-provenance-badge"
                  className="rounded border border-pcc-evidence-ink/40 bg-pcc-evidence px-2 py-0.5 font-mono text-[11px] text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink"
                >
                  Origin: {workingProposal.originOperation} · Session {workingProposal.provenance.sessionId.slice(0, 12)}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              {workingProposal
                ? workingProposal.rationale
                : 'Manage Hard Structural Locks and Soft Advisory Constraints, or undo the last applied proposal.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="e3-stage-sample-proposal-btn"
              disabled={applying}
              onClick={() => {
                const sections = manuscriptSections(project);
                const firstSec = sections[0];
                const hunks = firstSec
                  ? [
                      {
                        id: 'sample-hunk-1',
                        sectionId: firstSec.id,
                        sectionTitle: firstSec.title || 'Opening Scene',
                        operation: 'insert' as const,
                        startOffset: firstSec.text.length,
                        endOffset: firstSec.text.length,
                        expectedText: '',
                        replacementText:
                          '\n\n[Draft Continuity Note: The brass astrolabe hummed softly against the stone archive table.]',
                        rationale: 'Add sensory continuity detail anchored to the current scene end.',
                        dependencyIds: [],
                      },
                    ]
                  : [];
                const firstEntity = project.snapshot.entities[0];
                const modelOps = firstEntity
                  ? [
                      {
                        id: 'sample-op-1',
                        targetType: 'attribute' as const,
                        action: 'update' as const,
                        targetId: firstEntity.id ?? firstEntity.name,
                        targetLabel: firstEntity.name,
                        field: 'Current Focus',
                        beforeValue:
                          firstEntity.attributes.find((a) => a.name === 'Current Focus')?.confirmedValue ?? '(unset)',
                        afterValue: 'Investigating the archive resonance',
                        rationale: 'Align character focus attribute with scene continuity.',
                        dependencyIds: [],
                      },
                    ]
                  : [];
                const sample = createUnifiedProposalEnvelope({
                  project,
                  originOperation: 'manual',
                  title: 'Sample Unified Continuity Proposal',
                  rationale:
                    'Demonstrates coordinated manuscript hunk and Story World model attribute update in a single atomic transaction.',
                  manuscriptHunks: hunks,
                  modelOperations: modelOps,
                });
                setWorkingProposal(sample);
                onSaveProposalDraft?.(sample);
                setActiveTab('diff');
                setFeedback(null);
              }}
              className={ATELIER_BTN_SECONDARY}
            >
              Stage Sample Proposal
            </button>
            {lastUndoProposal && (
              <button
                type="button"
                data-testid="e3-undo-last-proposal-btn"
                disabled={applying}
                onClick={() => void handleApplySelected(lastUndoProposal)}
                className={ATELIER_BTN_SECONDARY}
              >
                Undo Last Applied Proposal
              </button>
            )}
            <button
              type="button"
              data-testid="close-unified-proposal-modal-btn"
              onClick={onClose}
              className={ATELIER_BTN_SECONDARY}
            >
              Close
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-line bg-pcc-mat/60 px-6 py-2.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat/60">
          <div className={`${ATELIER_SEGMENT_GROUP} flex-wrap`}>
            {workingProposal && (
              <>
                <button
                  type="button"
                  data-testid="e3-tab-diff"
                  onClick={() => setActiveTab('diff')}
                  className={ATELIER_SEGMENT_TAB(activeTab === 'diff')}
                >
                  Exact Before / After Diff ({compiledPreview?.selectedHunkCount ?? 0} Hunks,{' '}
                  {compiledPreview?.selectedModelOpCount ?? 0} Model Ops)
                </button>
                <button
                  type="button"
                  data-testid="e3-tab-changemap"
                  onClick={() => setActiveTab('changemap')}
                  className={ATELIER_SEGMENT_TAB(activeTab === 'changemap')}
                >
                  Visual Change Map (V7) ({changeMap?.nodes.length ?? 0} Nodes, {changeMap?.edges.length ?? 0} Edges)
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="e3-tab-locks"
              onClick={() => setActiveTab('locks')}
              className={ATELIER_SEGMENT_TAB(activeTab === 'locks' || (!workingProposal && activeTab !== 'receipts'))}
            >
              Creative Locks ({activeLocks.filter((l) => l.active).length} Active)
            </button>
            <button
              type="button"
              data-testid="e3-tab-receipts"
              onClick={() => setActiveTab('receipts')}
              className={ATELIER_SEGMENT_TAB(activeTab === 'receipts')}
            >
              Applied Receipts &amp; Selective Revert ({appliedReceipts.length})
            </button>
          </div>

          {workingProposal?.status === 'applied' ? (
            <div className="flex items-center gap-2">
              <span data-testid="e3-applied-badge">
                <AtelierStatusBadge tone="canon" label="Applied Atomically" />
              </span>
            </div>
          ) : (
            compiledPreview && (
              <div className="flex items-center gap-2">
                {compiledPreview.hardBlockCount > 0 ? (
                  <span data-testid="e3-hard-block-badge">
                    <AtelierStatusBadge
                      tone="danger"
                      label={`${compiledPreview.hardBlockCount} Hard Block(s) — Apply Disabled`}
                    />
                  </span>
                ) : (
                  <span data-testid="e3-ready-badge">
                    <AtelierStatusBadge
                      tone="canon"
                      label="Validated & Ready to Apply"
                    />
                  </span>
                )}
              </div>
            )
          )}
        </div>

        {/* Feedback & Conflict Diagnostics */}
        {feedback && (
          <div data-testid="e3-feedback-banner" className="mx-6 mt-3">
            <AtelierAsyncBanner
              tone={feedback.type === 'ok' ? 'canon' : 'danger'}
              role={feedback.type === 'ok' ? 'status' : 'alert'}
              phaseLabel={feedback.text}
            />
          </div>
        )}

        {compiledPreview &&
          compiledPreview.diagnostics.length > 0 &&
          workingProposal?.status !== 'applied' && (
          <div
            data-testid="e3-diagnostics-list"
            className="mx-6 mt-3 space-y-1.5 rounded-xl border border-pcc-line bg-pcc-canvas/70 p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70"
          >
            {compiledPreview.diagnostics.map((diag) => (
              <div
                key={diag.id}
                data-testid={`e3-diagnostic-${diag.code}`}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${
                  diag.severity === 'hard-block'
                    ? 'border-pcc-danger-ink/35 bg-pcc-danger text-pcc-danger-ink dark:border-pcc-dark-danger-ink/35 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink'
                    : 'border-pcc-stale-ink/35 bg-pcc-stale text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink'
                }`}
              >
                <span className="rounded border border-current/25 bg-pcc-surface/70 px-1.5 py-0.5 font-mono text-[10px] uppercase dark:bg-pcc-dark-surface/70">
                  {diag.severity} · {diag.code}
                </span>
                <span>{diag.message}</span>
              </div>
            ))}
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* TAB 1: EXACT BEFORE / AFTER DIFF */}
          {activeTab === 'diff' && workingProposal && (
            <div className="space-y-4">
              {/* Manuscript Hunks */}
              {workingProposal.manuscriptHunks.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-pcc-muted dark:text-pcc-dark-muted">
                    Manuscript Diff Hunks ({workingProposal.manuscriptHunks.length})
                  </h3>
                  {workingProposal.manuscriptHunks.map((hunk) => {
                    const isSelected = selectedSet.has(hunk.id);
                    const isEditing = editingHunkId === hunk.id;
                    return (
                      <div
                        key={hunk.id}
                        data-testid={`e3-manuscript-hunk-${hunk.id}`}
                        className={`rounded-xl border p-4 space-y-3 transition-opacity ${
                          isSelected
                            ? 'border-pcc-action/45 bg-pcc-canvas/55 dark:border-pcc-dark-action/45 dark:bg-pcc-dark-canvas/55'
                            : 'border-pcc-line bg-pcc-mat/40 opacity-65 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                            <input
                              type="checkbox"
                              data-testid={`e3-select-hunk-${hunk.id}`}
                              checked={isSelected}
                              onChange={() => handleToggleItemSelection(hunk.id)}
                              className="h-4 w-4 rounded border-pcc-control dark:border-pcc-dark-control"
                            />
                            <span className="pcc-tabular">
                              {hunk.sectionTitle} · {hunk.operation.toUpperCase()} UTF-16 [{hunk.startOffset}..
                              {hunk.endOffset}]
                            </span>
                          </label>
                          <button
                            type="button"
                            data-testid={`e3-inline-edit-hunk-btn-${hunk.id}`}
                            onClick={() => setEditingHunkId(isEditing ? null : hunk.id)}
                            className={ATELIER_BTN_SECONDARY}
                          >
                            {isEditing ? 'Done Editing' : 'Edit Staged Text'}
                          </button>
                        </div>

                        <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{hunk.rationale}</p>

                        <div className="grid gap-3 text-xs sm:grid-cols-2">
                          <div className="rounded-lg border border-pcc-danger-ink/30 bg-pcc-danger p-3 dark:border-pcc-dark-danger-ink/30 dark:bg-pcc-dark-danger">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-pcc-danger-ink dark:text-pcc-dark-danger-ink pcc-tabular">
                              Before (Base r{workingProposal.baseRevision})
                            </div>
                            <div className="pcc-editorial mt-1.5 whitespace-pre-wrap text-sm text-pcc-ink dark:text-pcc-dark-ink">
                              {hunk.expectedText || '(Insertion point — empty span)'}
                            </div>
                          </div>

                          <div className="rounded-lg border border-pcc-evidence-ink/30 bg-pcc-evidence p-3 dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                              After (Staged Replacement)
                            </div>
                            {isEditing ? (
                              <textarea
                                data-testid={`e3-hunk-textarea-${hunk.id}`}
                                value={hunk.replacementText}
                                onChange={(e) => handleInlineEditHunkReplacement(hunk.id, e.target.value)}
                                rows={4}
                                className={`${ATELIER_INPUT} pcc-editorial mt-1.5 w-full text-sm`}
                              />
                            ) : (
                              <div className="pcc-editorial mt-1.5 whitespace-pre-wrap text-sm text-pcc-ink dark:text-pcc-dark-ink">
                                {hunk.replacementText || '(Deleted span)'}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Story Model Operations */}
              {workingProposal.modelOperations.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-pcc-muted dark:text-pcc-dark-muted">
                    Canonical Story Model Operations ({workingProposal.modelOperations.length})
                  </h3>
                  {workingProposal.modelOperations.map((op) => {
                    const isSelected = selectedSet.has(op.id);
                    const isEditing = editingModelOpId === op.id;
                    return (
                      <div
                        key={op.id}
                        data-testid={`e3-model-op-${op.id}`}
                        className={`rounded-xl border p-4 space-y-2.5 transition-opacity ${
                          isSelected
                            ? 'border-pcc-action/45 bg-pcc-canvas/55 dark:border-pcc-dark-action/45 dark:bg-pcc-dark-canvas/55'
                            : 'border-pcc-line bg-pcc-mat/40 opacity-65 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                            <input
                              type="checkbox"
                              data-testid={`e3-select-op-${op.id}`}
                              checked={isSelected}
                              onChange={() => handleToggleItemSelection(op.id)}
                              className="h-4 w-4 rounded border-pcc-control dark:border-pcc-dark-control"
                            />
                            <AtelierStatusBadge tone="action" label={`${op.action} ${op.targetType}`} />
                            <span>
                              {op.targetLabel}
                              {op.field ? ` · ${op.field}` : ''}
                            </span>
                          </label>
                          <div className="flex items-center gap-2">
                            {op.dependencyIds.length > 0 && (
                              <span className="rounded border border-pcc-line bg-pcc-mat px-2 py-0.5 text-[10px] text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-muted">
                                Depends on: {op.dependencyIds.join(', ')}
                              </span>
                            )}
                            {op.action !== 'delete' && (
                              <button
                                type="button"
                                data-testid={`e3-inline-edit-op-btn-${op.id}`}
                                onClick={() => setEditingModelOpId(isEditing ? null : op.id)}
                                className={ATELIER_BTN_SECONDARY}
                              >
                                {isEditing ? 'Done Editing' : 'Edit Value'}
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{op.rationale}</p>

                        <div className="grid gap-3 text-xs sm:grid-cols-2">
                          <div className="pcc-reference-surface rounded-lg p-2.5">
                            <div className="text-[10px] uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                              Before Value
                            </div>
                            <div className="mt-1 text-pcc-secondary dark:text-pcc-dark-secondary">
                              {op.beforeValue || '(None)'}
                            </div>
                          </div>
                          <div className="rounded-lg border border-pcc-evidence-ink/30 bg-pcc-evidence p-2.5 dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence">
                            <div className="text-[10px] uppercase tracking-wide text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                              Proposed Value
                            </div>
                            {isEditing ? (
                              <input
                                type="text"
                                data-testid={`e3-op-input-${op.id}`}
                                value={op.afterValue ?? ''}
                                onChange={(e) => handleInlineEditModelOpValue(op.id, e.target.value)}
                                className={`${ATELIER_INPUT} mt-1 w-full py-1 text-xs`}
                              />
                            ) : (
                              <div className="mt-1 font-medium text-pcc-ink dark:text-pcc-dark-ink">
                                {op.afterValue || (op.action === 'delete' ? '(Deleted / Excluded)' : '(Empty)')}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {/* Speculative Creative Consequences (explicitly separate from deterministic diff/model ops) */}
              {workingProposal.speculativeImpacts && workingProposal.speculativeImpacts.length > 0 && (
                <div
                  data-testid="e3-speculative-impacts-panel"
                  className="pcc-draft-surface space-y-2 rounded-xl p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold uppercase tracking-wider text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                      Speculative Creative Consequences (Non-Binding · Author Review)
                    </span>
                    <AtelierStatusBadge tone="belief" label="Does not mutate canon directly" />
                  </div>
                  <ul className="list-disc space-y-1 pl-5 text-pcc-ink dark:text-pcc-dark-ink">
                    {workingProposal.speculativeImpacts.map((impact) => (
                      <li key={impact.id}>
                        <strong>{impact.targetLabel}</strong> ({impact.targetKind}): {impact.summary}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: V7 VISUAL CHANGE MAP (SVG + ACCESSIBLE TABLE) */}
          {activeTab === 'changemap' && changeMap && (
            <div className="space-y-4" data-testid="v7-visual-change-map">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    Deterministic Visual Change Map (V7)
                  </h3>
                  <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    Computed strictly from <code className="font-mono text-pcc-ink dark:text-pcc-dark-ink">base + validated patch + current selection</code>. Toggle any operation in the Diff tab to watch this projection re-compile live.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <div className={ATELIER_SEGMENT_GROUP}>
                    {([
                      ['before', 'Before'],
                      ['after', 'After'],
                      ['changes-only', 'Changes-Only'],
                    ] as const).map(([mKey, mLabel]) => (
                      <button
                        key={mKey}
                        type="button"
                        data-testid={`v7-mode-${mKey}`}
                        onClick={() => setChangeMapMode(mKey)}
                        className={ATELIER_SEGMENT_TAB(changeMapMode === mKey)}
                      >
                        {mLabel}
                      </button>
                    ))}
                  </div>
                  <AtelierStatusBadge
                    tone="canon"
                    label={`+${changeMap.summaryCounts.addedNodes} Nodes / +${changeMap.summaryCounts.addedEdges} Edges`}
                  />
                  <AtelierStatusBadge
                    tone="belief"
                    label={`~${changeMap.summaryCounts.modifiedNodes} Nodes / ~${changeMap.summaryCounts.modifiedEdges} Edges`}
                  />
                  <AtelierStatusBadge
                    tone="danger"
                    label={`-${changeMap.summaryCounts.removedNodes} Nodes / -${changeMap.summaryCounts.removedEdges} Edges`}
                  />
                </div>
              </div>

              {/* SVG Graph Projection */}
              <div className="overflow-x-auto rounded-xl border border-pcc-line bg-pcc-canvas p-4 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                {(() => {
                  const visibleNodes = changeMap.nodes.filter((n) => {
                    if (changeMapMode === 'changes-only') return n.diffState !== 'unchanged';
                    if (changeMapMode === 'before') return n.diffState !== 'added';
                    return n.diffState !== 'removed';
                  });
                  const visibleNodeIds = new Set(visibleNodes.map((n) => n.id));
                  const visibleEdges = changeMap.edges.filter((e) => {
                    if (!visibleNodeIds.has(e.sourceNodeId) || !visibleNodeIds.has(e.targetNodeId)) return false;
                    if (changeMapMode === 'changes-only') return e.diffState !== 'unchanged';
                    if (changeMapMode === 'before') return e.diffState !== 'added';
                    return e.diffState !== 'removed';
                  });
                  return (
                    <svg
                      viewBox="0 0 680 320"
                      className="mx-auto h-72 w-full max-w-[680px]"
                      role="img"
                      aria-label="Visual Change Map SVG projection of affected narrative nodes and relationships"
                      data-testid="v7-change-map-svg"
                    >
                      {/* Directed Edges */}
                      {visibleEdges.map((edge) => {
                        const src = nodeMap.get(edge.sourceNodeId);
                        const tgt = nodeMap.get(edge.targetNodeId);
                        if (!src || !tgt) return null;
                        const colors = diffStateColor(edge.diffState);
                        const midX = (src.x + tgt.x) / 2;
                        const midY = (src.y + tgt.y) / 2;
                        return (
                          <g key={edge.id}>
                            <title>{edge.label}</title>
                            <line
                              x1={src.x}
                              y1={src.y}
                              x2={tgt.x}
                              y2={tgt.y}
                              stroke={colors.stroke}
                              strokeWidth={2.5}
                              strokeDasharray={edge.diffState === 'removed' ? '6 4' : undefined}
                            />
                            <rect
                              x={midX - 78}
                              y={midY - 11}
                              width={156}
                              height={20}
                              rx={5}
                              fill="var(--bg-sheet)"
                              stroke={colors.stroke}
                              strokeWidth={1}
                            />
                            <text
                              x={midX}
                              y={midY + 3}
                              textAnchor="middle"
                              fill="var(--text-primary)"
                              fontSize={10}
                            >
                              {formatChangeMapSvgLabel(edge.label, 24)}
                            </text>
                          </g>
                        );
                      })}

                      {/* Nodes */}
                      {visibleNodes.map((node) => {
                        const colors = diffStateColor(node.diffState);
                        return (
                          <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                            <title>{node.label}</title>
                            <rect
                              x={-92}
                              y={-22}
                              width={184}
                              height={44}
                              rx={10}
                              fill={colors.fill}
                              stroke={colors.stroke}
                              strokeWidth={2}
                            />
                            <text
                              x={0}
                              y={-4}
                              textAnchor="middle"
                              fill="var(--text-primary)"
                              fontSize={11}
                              fontWeight="bold"
                            >
                              {formatChangeMapSvgLabel(node.label, 26)}
                            </text>
                            <text
                              x={0}
                              y={12}
                              textAnchor="middle"
                              fill="var(--text-secondary)"
                              fontSize={9}
                            >
                              {node.diffState.toUpperCase()} · {node.category}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()}
              </div>

              {/* Accessible Tabular Fallback */}
              <div className="overflow-x-auto rounded-xl border border-pcc-line bg-pcc-canvas/50 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50">
                <table
                  data-testid="v7-change-map-table"
                  className="w-full text-left text-xs text-pcc-ink dark:text-pcc-dark-ink"
                >
                  <thead className="border-b border-pcc-line bg-pcc-mat text-[10px] uppercase text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">Target</th>
                      <th className="px-3.5 py-2 font-semibold">Kind</th>
                      <th className="px-3.5 py-2 font-semibold">Diff State</th>
                      <th className="px-3.5 py-2 font-semibold">Before</th>
                      <th className="px-3.5 py-2 font-semibold">After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pcc-line/70 dark:divide-pcc-dark-line/70">
                    {changeMap.nodes
                      .filter((n) =>
                        changeMapMode === 'changes-only'
                          ? n.diffState !== 'unchanged'
                          : changeMapMode === 'before'
                            ? n.diffState !== 'added'
                            : n.diffState !== 'removed'
                      )
                      .map((n) => (
                      <tr key={n.id}>
                        <td className="px-3.5 py-2 font-semibold text-pcc-ink dark:text-pcc-dark-ink">{n.label}</td>
                        <td className="px-3.5 py-2 text-pcc-muted dark:text-pcc-dark-muted">{n.category}</td>
                        <td className="px-3.5 py-2">
                          <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${diffStateColor(n.diffState).badge}`}>
                            {n.diffState}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 text-pcc-secondary dark:text-pcc-dark-secondary">{n.beforeSummary}</td>
                        <td className="px-3.5 py-2 text-pcc-ink dark:text-pcc-dark-ink">{n.afterSummary}</td>
                      </tr>
                    ))}
                    {changeMap.edges
                      .filter((e) =>
                        changeMapMode === 'changes-only'
                          ? e.diffState !== 'unchanged'
                          : changeMapMode === 'before'
                            ? e.diffState !== 'added'
                            : e.diffState !== 'removed'
                      )
                      .map((e) => (
                      <tr key={e.id}>
                        <td className="px-3.5 py-2 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          {e.sourceLabel} → {e.targetLabel}
                        </td>
                        <td className="px-3.5 py-2 text-pcc-muted dark:text-pcc-dark-muted">relationship</td>
                        <td className="px-3.5 py-2">
                          <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${diffStateColor(e.diffState).badge}`}>
                            {e.diffState}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 text-pcc-secondary dark:text-pcc-dark-secondary">{e.beforeLabel || '(None)'}</td>
                        <td className="px-3.5 py-2 text-pcc-ink dark:text-pcc-dark-ink">{e.afterLabel || '(Removed)'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Deterministic Structurally Affected References (D5) */}
              {impactReport && (
                <div
                  data-testid="v7-structural-impact-panel"
                  className="pcc-reference-surface rounded-xl p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-pcc-action dark:text-pcc-dark-action">
                        Deterministic Narrative Impact Analysis (Direct vs. Structurally Affected)
                      </div>
                      <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
                        Direct changes:{' '}
                        {impactReport.directChanges.manuscriptHunks.length +
                          impactReport.directChanges.modelOperations.length}{' '}
                        · Unmodified referencing scenes/records:{' '}
                        {impactReport.structurallyAffectedReferences.length}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {speculativeRunning ? (
                        <button
                          type="button"
                          onClick={() => speculativeAbortRef.current?.abort()}
                          className={ATELIER_BTN_DANGER}
                        >
                          Cancel AI Check
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid="v7-run-ai-speculative-btn"
                          onClick={() => void handleRunSpeculativeImpact()}
                          className={ATELIER_BTN_SECONDARY}
                        >
                          Run AI Speculative Ripple Check
                        </button>
                      )}
                    </div>
                  </div>

                  {impactReport.structurallyAffectedReferences.length === 0 ? (
                    <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                      No unmodified scenes, relationships, threads, or epistemic records reference the selected targets.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {impactReport.structurallyAffectedReferences.slice(0, 12).map((ref) => (
                        <div
                          key={ref.id}
                          className="pcc-canon-surface flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-[11px]"
                        >
                          <div>
                            <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{ref.targetLabel}</span>{' '}
                            <span className="text-pcc-muted dark:text-pcc-dark-muted">({ref.referenceKind})</span> —{' '}
                            <span className="text-pcc-secondary dark:text-pcc-dark-secondary">{ref.reason}</span>
                          </div>
                          <AtelierStatusBadge tone="action" label={ref.linkedChangeLabel} />
                        </div>
                      ))}
                    </div>
                  )}

                  {speculativeError && (
                    <div data-testid="v7-speculative-error">
                      <AtelierAsyncBanner
                        tone="danger"
                        role="alert"
                        phaseLabel={speculativeError}
                        actions={
                          <button
                            type="button"
                            onClick={() => void handleRunSpeculativeImpact()}
                            className={ATELIER_BTN_SECONDARY}
                          >
                            Retry
                          </button>
                        }
                      />
                    </div>
                  )}

                  {speculativeItems.length > 0 && (
                    <div
                      data-testid="v7-ai-speculative-list"
                      className="pcc-draft-surface space-y-1.5 rounded-lg p-3"
                    >
                      <div className="font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                        AI Speculative Downstream Ripples (Non-Binding · Does Not Mutate Canon)
                      </div>
                      {speculativeItems.map((item, idx) => (
                        <div key={`${item.id}-${idx}`} className="text-[11px] text-pcc-ink dark:text-pcc-dark-ink">
                          • <strong>{item.targetLabel}</strong> ({item.targetKind} · {item.severity}): {item.rationale}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {changeMap.speculativeDownstreamNotes.length > 0 && (
                <div className="pcc-draft-surface space-y-1.5 rounded-xl p-3.5 text-xs">
                  <div className="font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                    Speculative Downstream Review Hints (Non-Binding)
                  </div>
                  {changeMap.speculativeDownstreamNotes.map((note) => (
                    <div key={note.id} className="text-pcc-ink dark:text-pcc-dark-ink">
                      • <strong>{note.targetLabel}:</strong> {note.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: APPLIED PROPOSAL RECEIPTS & SAFE SELECTIVE REVERT (`CE-04.5`, `D5`) */}
          {activeTab === 'receipts' && (
            <div className="space-y-3" data-testid="e3-applied-receipts-panel">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    Applied Proposal History &amp; Safe Selective Revert
                  </h3>
                  <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    Revert an earlier applied proposal without undoing unrelated later edits. If a later edit overwrote the same span or attribute, Selective Revert refuses safely with diagnostics instead of clobbering your work.
                  </p>
                </div>
                {onClearRevertedReceipts &&
                  appliedReceipts.some(
                    (r) => Boolean(r.revertedByRevision) || r.originOperation === 'selective-revert'
                  ) && (
                    <button
                      type="button"
                      data-testid="e3-clear-reverted-receipts-btn"
                      onClick={() => {
                        const cleared = onClearRevertedReceipts();
                        if (!cleared) {
                          setFeedback({
                            type: 'err',
                            text: 'Could not clear reverted proposal receipts while workspace writes are blocked.',
                          });
                          return;
                        }
                        if (typeof cleared === 'object' && 'then' in cleared) {
                          setFeedback({
                            type: 'ok',
                            text: 'Clearing reverted proposal receipts in memory (pending durable storage)…',
                          });
                          void cleared.then(
                            (persisted) => {
                              if (persisted === true) {
                                setFeedback({
                                  type: 'ok',
                                  text: 'Cleared reverted proposal receipts to free receipt slots.',
                                });
                              } else {
                                setFeedback({
                                  type: 'err',
                                  text: 'Reverted proposal receipts were cleared in memory, but durable storage failed. Retry storage or export a backup.',
                                });
                              }
                            },
                            () => {
                              setFeedback({
                                type: 'err',
                                text: 'Reverted proposal receipts were cleared in memory, but durable storage failed. Retry storage or export a backup.',
                              });
                            }
                          );
                          return;
                        }
                        setFeedback({
                          type: 'ok',
                          text: 'Cleared reverted proposal receipts to free receipt slots.',
                        });
                      }}
                      className={ATELIER_BTN_SECONDARY}
                    >
                      Clear Reverted Receipts
                    </button>
                  )}
              </div>
              {onDeleteProposalDraft && (project.narrative?.unifiedProposals?.length ?? 0) > 0 && (
                <div
                  data-testid="e3-saved-proposal-drafts-list"
                  className="rounded-xl border border-pcc-line bg-pcc-mat/40 p-3 text-xs space-y-2 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/40"
                >
                  <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    Saved Proposal Drafts ({project.narrative?.unifiedProposals?.length ?? 0} / 20)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(project.narrative?.unifiedProposals ?? []).map((draft) => (
                      <div
                        key={draft.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-pcc-line bg-pcc-surface px-2.5 py-1 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setWorkingProposal(draft);
                            setActiveTab('diff');
                          }}
                          className="font-medium text-pcc-ink hover:text-pcc-action dark:text-pcc-dark-ink dark:hover:text-pcc-dark-action"
                        >
                          {draft.title}
                        </button>
                        <button
                          type="button"
                          data-testid={`remove-proposal-draft-${draft.id}`}
                          aria-label={`Remove saved proposal draft ${draft.title}`}
                          onClick={() => {
                            const removed = onDeleteProposalDraft(draft.id);
                            if (!removed) {
                              setFeedback({
                                type: 'err',
                                text: `Could not remove saved proposal draft "${draft.title}" while workspace writes are blocked.`,
                              });
                              return;
                            }
                            if (typeof removed === 'object' && 'then' in removed) {
                              setFeedback({
                                type: 'ok',
                                text: `Removing saved proposal draft "${draft.title}" in memory (pending durable storage)…`,
                              });
                              void removed.then(
                                (persisted) => {
                                  if (persisted === true) {
                                    setFeedback({
                                      type: 'ok',
                                      text: `Removed saved proposal draft "${draft.title}".`,
                                    });
                                  } else {
                                    setFeedback({
                                      type: 'err',
                                      text: `Removed "${draft.title}" in memory, but durable storage failed. Retry storage or export a backup.`,
                                    });
                                  }
                                },
                                () => {
                                  setFeedback({
                                    type: 'err',
                                    text: `Removed "${draft.title}" in memory, but durable storage failed. Retry storage or export a backup.`,
                                  });
                                }
                              );
                              return;
                            }
                            setFeedback({
                              type: 'ok',
                              text: `Removed saved proposal draft "${draft.title}".`,
                            });
                          }}
                          className="text-pcc-muted hover:text-pcc-danger-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-danger-ink"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {appliedReceipts.length === 0 ? (
                <div className="pcc-reference-surface rounded-xl p-6 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
                  No applied Unified Proposals recorded on this project yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {appliedReceipts.map((receipt) => (
                    <div
                      key={receipt.id}
                      data-testid={`applied-receipt-${receipt.id}`}
                      className="rounded-xl border border-pcc-line bg-pcc-canvas/55 p-4 text-xs space-y-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/55"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{receipt.title}</div>
                          <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">
                            Applied r{receipt.baseRevision} → r{receipt.appliedAtRevision} · {receipt.originOperation} · {receipt.appliedManuscriptHunks.length} hunk(s), {receipt.appliedModelOperations.length} model op(s)
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {receipt.revertedByRevision ? (
                            <AtelierStatusBadge tone="neutral" label={`Reverted at r${receipt.revertedByRevision}`} />
                          ) : (
                            <button
                              type="button"
                              data-testid={`selective-revert-btn-${receipt.id}`}
                              onClick={() => {
                                const plan = buildSafeSelectiveRevertProposal(project, receipt);
                                if (!plan.ok || !plan.proposal) {
                                  setFeedback({
                                    type: 'err',
                                    text: `Safe Selective Revert blocked: ${
                                      plan.conflicts.length > 0
                                        ? plan.conflicts.map((c) => c.message).join(' | ')
                                        : plan.summary
                                    }`,
                                  });
                                  return;
                                }
                                setWorkingProposal(plan.proposal);
                                onSaveProposalDraft?.(plan.proposal);
                                setActiveTab('diff');
                                setFeedback({
                                  type: 'ok',
                                  text: `${plan.summary} Review and apply to commit.`,
                                });
                              }}
                              className={ATELIER_BTN_SECONDARY}
                            >
                              Preview Selective Revert in E3
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CREATIVE LOCKS MANAGER (`CE-06.5/06.6`, `OD-06`, `S-01`) */}
          {(activeTab === 'locks' || (!workingProposal && activeTab !== 'receipts')) && (
            <div className="space-y-4" data-testid="creative-locks-manager">
              <div>
                <h3 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Creative Locks &amp; Constraints (Hard Structural vs. Soft Advisory)
                </h3>
                <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  <strong className="text-pcc-danger-ink dark:text-pcc-dark-danger-ink">Hard Structural Locks</strong> deterministically block any proposal hunk or model operation that deletes or alters the locked target.{' '}
                  <strong className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">Soft Advisory Constraints</strong> inject into AI context and show non-blocking review warnings.
                </p>
              </div>

              {/* Repeatable + Add Lock Builder */}
              <div className="rounded-xl border border-pcc-line bg-pcc-canvas/60 p-4 space-y-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/60">
                <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  + Add Creative Lock or Custom Rule Row
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <select
                    aria-label="Lock hardness"
                    data-testid="new-lock-hardness-select"
                    value={newLockHardness}
                    onChange={(e) => setNewLockHardness(e.target.value as CreativeLockHardness)}
                    className={`${ATELIER_SELECT} text-xs`}
                  >
                    <option value="hard-structural">Hard Structural Lock (Blocks Apply)</option>
                    <option value="soft-advisory">Soft Advisory Constraint (Warning Only)</option>
                  </select>

                  <select
                    aria-label="Lock target kind"
                    data-testid="new-lock-kind-select"
                    value={newLockTargetKind}
                    onChange={(e) => setNewLockTargetKind(e.target.value as CreativeLockTargetKind)}
                    className={`${ATELIER_SELECT} text-xs`}
                  >
                    <option value="entity">Character / Entity</option>
                    <option value="attribute">Entity Attribute</option>
                    <option value="relationship">Relationship</option>
                    <option value="story_bible">Story Bible Field</option>
                    <option value="section">Manuscript Scene / Section</option>
                    <option value="custom-rule">Custom Text Constraint Row</option>
                  </select>

                  <input
                    type="text"
                    data-testid="new-lock-target-input"
                    placeholder="Target name (e.g. Arya, tone, Scene 1)"
                    value={newLockTargetLabel}
                    onChange={(e) => setNewLockTargetLabel(e.target.value)}
                    className={`${ATELIER_INPUT} text-xs`}
                  />
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    data-testid="new-lock-attr-input"
                    placeholder="Attribute / Field (optional, e.g. Role)"
                    value={newLockAttributeKey}
                    onChange={(e) => setNewLockAttributeKey(e.target.value)}
                    className={`${ATELIER_INPUT} text-xs`}
                  />
                  <input
                    type="text"
                    data-testid="new-lock-expected-input"
                    placeholder="Required value / phrase (optional)"
                    value={newLockExpectedValue}
                    onChange={(e) => setNewLockExpectedValue(e.target.value)}
                    className={`${ATELIER_INPUT} text-xs`}
                  />
                  <input
                    type="text"
                    data-testid="new-lock-rule-input"
                    placeholder="Rule rationale (e.g. Must remain alive through Act II)"
                    value={newLockRuleText}
                    onChange={(e) => setNewLockRuleText(e.target.value)}
                    className={`${ATELIER_INPUT} text-xs`}
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="add-creative-lock-btn"
                    onClick={handleAddCreativeLock}
                    className={ATELIER_BTN_PRIMARY}
                  >
                    + Add Lock
                  </button>
                </div>
              </div>

              {/* Active Locks Table */}
              {activeLocks.length > 0 ? (
                <div className="space-y-2">
                  {activeLocks.map((lock) => (
                    <div
                      key={lock.id}
                      data-testid="creative-lock-row"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pcc-line bg-pcc-canvas/55 px-4 py-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/55"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <AtelierStatusBadge
                            tone={lock.hardness === 'hard-structural' ? 'danger' : 'belief'}
                            label={lock.hardness}
                          />
                          <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                            {lock.targetLabel}
                            {lock.attributeKey ? `.${lock.attributeKey}` : ''}
                          </span>
                          {lock.expectedValue && (
                            <span className="font-mono text-[11px] text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                              = &ldquo;{lock.expectedValue}&rdquo;
                            </span>
                          )}
                          <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted pcc-tabular">v{lock.version}</span>
                        </div>
                        <div className="text-pcc-secondary dark:text-pcc-dark-secondary">{lock.ruleText}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                          <input
                            type="checkbox"
                            checked={lock.active}
                            onChange={() => handleToggleLockActive(lock.id)}
                            className="h-3.5 w-3.5 rounded border-pcc-control dark:border-pcc-dark-control"
                          />
                          Active
                        </label>
                        <button
                          type="button"
                          data-testid={`remove-lock-${lock.id}`}
                          onClick={() => handleRemoveLock(lock.id)}
                          className={ATELIER_BTN_DANGER}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="pcc-reference-surface rounded-xl p-6 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
                  No Creative Locks defined yet. Add a hard structural lock or soft advisory constraint above.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Commit Bar — All 4 Explicit Preview Outcomes (`CE-04.6`, `CE-05.1`) */}
        {workingProposal && (
          <div className="border-t border-pcc-line bg-pcc-mat/70 px-6 py-4 text-xs space-y-3 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/70">
            {createdAltResult && (
              <div
                data-testid="e3-alt-created-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-evidence-ink/35 bg-pcc-evidence px-3 py-2 text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/35 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink"
              >
                <span>
                  Created independent Alternative Project <strong>“{createdAltResult.name}”</strong>. Your current project remains active and unmodified.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="e3-continue-current-btn"
                    onClick={() => setCreatedAltResult(null)}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    Continue Current Project
                  </button>
                  {onOpenAlternativeProject && (
                    <button
                      type="button"
                      data-testid="e3-open-alt-project-btn"
                      onClick={() => {
                        onOpenAlternativeProject(createdAltResult.id);
                        onClose();
                      }}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Open Alternative
                    </button>
                  )}
                </div>
              </div>
            )}

            {altPromptOpen && onSaveAsAlternativeProject && (
              <div className="pcc-draft-surface flex flex-wrap items-center gap-2 rounded-lg p-2.5">
                <input
                  type="text"
                  data-testid="e3-alt-name-input"
                  value={altProjectName}
                  onChange={(e) => setAltProjectName(e.target.value)}
                  placeholder={`${project.name} — Alternative`}
                  className={`${ATELIER_INPUT} min-w-[220px] flex-1 py-1.5 text-xs`}
                />
                <button
                  type="button"
                  data-testid="e3-confirm-save-alt-btn"
                  disabled={creatingAlt}
                  onClick={() => void handleCreateAlternativeFromModal()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  {creatingAlt ? 'Cloning Independently…' : 'Create Independent Alternative'}
                </button>
                <button
                  type="button"
                  onClick={() => setAltPromptOpen(false)}
                  className={ATELIER_BTN_SECONDARY}
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-pcc-secondary dark:text-pcc-dark-secondary pcc-tabular">
                Selected:{' '}
                <strong className="text-pcc-ink dark:text-pcc-dark-ink">
                  {(compiledPreview?.selectedHunkCount ?? 0) + (compiledPreview?.selectedModelOpCount ?? 0)}
                </strong>{' '}
                operation(s) · Target Base:{' '}
                <strong className="text-pcc-ink dark:text-pcc-dark-ink">r{workingProposal.baseRevision}</strong>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="e3-continue-exploring-btn"
                  onClick={onClose}
                  className={ATELIER_BTN_SECONDARY}
                >
                  Continue Exploring
                </button>
                {onSaveProposalDraft && (
                  <button
                    type="button"
                    data-testid="e3-save-draft-btn"
                    onClick={() => {
                      const saved = onSaveProposalDraft(workingProposal);
                      if (!saved) {
                        setFeedback({
                          type: 'err',
                          text: `Could not save "${workingProposal.title}" as a proposal draft. Check the workspace banner or remove an existing draft first.`,
                        });
                        return;
                      }
                      if (typeof saved === 'object' && 'then' in saved) {
                        setFeedback({
                          type: 'ok',
                          text: `Staging "${workingProposal.title}" in memory (pending durable storage)…`,
                        });
                        void saved.then(
                          (persisted) => {
                            if (persisted === true) {
                              setFeedback({
                                type: 'ok',
                                text: `Saved "${workingProposal.title}" as a non-canonical proposal draft.`,
                              });
                            } else {
                              setFeedback({
                                type: 'err',
                                text: `Draft "${workingProposal.title}" is staged in memory, but durable storage failed. Retry storage or export a backup.`,
                              });
                            }
                          },
                          () => {
                            setFeedback({
                              type: 'err',
                              text: `Draft "${workingProposal.title}" is staged in memory, but durable storage failed. Retry storage or export a backup.`,
                            });
                          }
                        );
                        return;
                      }
                      setFeedback({
                        type: 'ok',
                        text: `Saved "${workingProposal.title}" as a non-canonical proposal draft.`,
                      });
                    }}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    Save as Draft
                  </button>
                )}
                {onSaveAsAlternativeProject && (
                  <button
                    type="button"
                    data-testid="e3-save-as-alternative-btn"
                    onClick={() => setAltPromptOpen((prev) => !prev)}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    Save as Alternative Project
                  </button>
                )}
                <button
                  type="button"
                  data-testid="e3-apply-selected-changes-btn"
                  disabled={!compiledPreview?.canApply || applying}
                  onClick={() => void handleApplySelected(workingProposal)}
                  className={ATELIER_BTN_PRIMARY}
                >
                  {applying ? 'Committing Atomically…' : 'Apply to Current Project'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
