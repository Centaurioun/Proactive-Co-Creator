import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  FlaskConical,
  GitBranch,
  GitFork,
  History,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from './StoryLabIcons';
import type { CreativeProject } from '../../shared/types';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes';
import type { StoryLabSandbox, StoryLabWorkflowKind } from '../../shared/storyLabTypes';
import {
  STORY_LAB_WORKFLOW_META,
  addStoryLabScenarioVersion,
  branchStoryLabSandbox,
  buildWorkflowOperationsForSandbox,
  createStoryLabSandbox,
  evaluateStoryLabSandbox,
  getActiveSandboxVersion,
  relaxLockInSandbox,
  resolveSandboxTargetSection,
  restoreLockInSandbox,
  selectStoryLabVersion,
  setStoryLabSandboxStatus,
} from '../../lib/narrative/storyLab/storyLabEngine';
import {
  buildCreativeGuidancePacket,
  getProjectCreativeCompass,
  readGeneralCreativeDna,
} from '../../lib/narrative/creative/creativePreferencesEngine';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { guardActionUnderReaderScope, type ReaderPerspectiveState } from '../../lib/narrative/readerScope';
import { isAbortError, requestStoryLabSimulation } from '../../services/apiClient';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  AtelierAsyncBanner,
  AtelierEmptyState,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface StoryLabWorkspaceProps {
  project: CreativeProject;
  readerPerspectiveState: ReaderPerspectiveState;
  onExitReaderMode: () => void;
  onSaveSandboxes: (sandboxes: StoryLabSandbox[]) => void;
  onStageProposalForReview: (proposal: UnifiedProposal) => void;
  onSaveAsAlternativeProject: (
    proposal: UnifiedProposal,
    newName: string,
    originSandbox: StoryLabSandbox
  ) => Promise<{ ok: boolean; error?: string; alternativeProjectName?: string; alternativeProjectId?: string }>;
  onOpenAlternativeProject?: (projectId: string) => void;
  onOpenOriginalCompanion?: () => void;
  initialPremise?: string;
}

const WORKFLOW_KINDS: StoryLabWorkflowKind[] = [
  'what-if',
  'butterfly-effect',
  'scene-simulator',
  'alternative-endings',
  'reverse-plotting',
  'creative-crossroads',
];

export const StoryLabWorkspace: React.FC<StoryLabWorkspaceProps> = ({
  project,
  readerPerspectiveState,
  onExitReaderMode,
  onSaveSandboxes,
  onStageProposalForReview,
  onSaveAsAlternativeProject,
  onOpenAlternativeProject,
  onOpenOriginalCompanion,
  initialPremise,
}) => {
  const readerGuard = guardActionUnderReaderScope('story-lab', readerPerspectiveState);
  const sections = useMemo(() => manuscriptSections(project), [project]);
  const characterEntities = useMemo(
    () =>
      (project.snapshot.entities ?? []).filter(
        (e) => !e.excluded && e.category !== 'scene'
      ),
    [project.snapshot.entities]
  );

  const sandboxes = useMemo(
    () => project.narrative?.storyLabSandboxes ?? [],
    [project.narrative?.storyLabSandboxes]
  );
  const [showArchivedSandboxes, setShowArchivedSandboxes] = useState(false);
  const visibleSandboxes = useMemo(
    () =>
      showArchivedSandboxes
        ? sandboxes
        : sandboxes.filter((s) => s.status === 'active'),
    [sandboxes, showArchivedSandboxes]
  );

  const [selectedSandboxId, setSelectedSandboxId] = useState<string>(
    visibleSandboxes[0]?.id ?? ''
  );
  const [newWorkflowKind, setNewWorkflowKind] = useState<StoryLabWorkflowKind>('what-if');
  const [newTitle, setNewTitle] = useState('');
  const [newPremise, setNewPremise] = useState(
    initialPremise || STORY_LAB_WORKFLOW_META['what-if'].examplePremise
  );
  const [newTargetSectionId, setNewTargetSectionId] = useState<string>(
    sections[0]?.id ?? ''
  );
  const [newTargetEntityIds, setNewTargetEntityIds] = useState<string[]>([]);

  // Iteration editor inside active sandbox
  const [draftIterationSummary, setDraftIterationSummary] = useState('');
  const [draftDecisionLine, setDraftDecisionLine] = useState('');
  const [relaxReason, setRelaxReason] = useState(
    'Testing alternate plot trajectory inside Story Lab sandbox only.'
  );

  // Explicit Remote AI simulation state (D-14 fail-closed!)
  const [simulatingAi, setSimulatingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Save as Alternative Project inline dialog (never auto-switches!)
  const [altModalOpen, setAltModalOpen] = useState(false);
  const [altProjectName, setAltProjectName] = useState('');
  const [altSaving, setAltSaving] = useState(false);
  const [altResult, setAltResult] = useState<{
    ok: boolean;
    error?: string;
    alternativeProjectId?: string;
    alternativeProjectName?: string;
  } | null>(null);

  const selectedSandbox = useMemo(
    () => sandboxes.find((s) => s.id === selectedSandboxId) ?? visibleSandboxes[0] ?? null,
    [sandboxes, visibleSandboxes, selectedSandboxId]
  );

  const evaluation = useMemo(
    () =>
      selectedSandbox
        ? evaluateStoryLabSandbox(project, selectedSandbox, readerPerspectiveState)
        : null,
    [project, selectedSandbox, readerPerspectiveState]
  );

  const canonicalHardLocks = useMemo(
    () =>
      (project.narrative?.creativeLocks ?? []).filter(
        (l) => l.active && l.hardness === 'hard-structural'
      ),
    [project.narrative?.creativeLocks]
  );

  if (!readerGuard.allowed) {
    return (
      <AtelierAsyncBanner
        tone="belief"
        phaseLabel="Reader Mode Active — Story Lab Sandbox Requires Author Mode"
        detail={readerGuard.reason}
        actions={
          <button type="button" onClick={onExitReaderMode} className={ATELIER_BTN_PRIMARY}>
            Exit Reader Mode
          </button>
        }
        className="p-5"
      />
    );
  }

  const replaceSandbox = (updated: StoryLabSandbox) => {
    onSaveSandboxes(sandboxes.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleSelectNewWorkflow = (kind: StoryLabWorkflowKind) => {
    setNewWorkflowKind(kind);
    setNewPremise(STORY_LAB_WORKFLOW_META[kind].examplePremise);
    const defaultSec = resolveSandboxTargetSection(project, kind);
    if (defaultSec) {
      setNewTargetSectionId(defaultSec.id);
    }
  };

  const handleCreateSandbox = () => {
    const cleanPremise = newPremise.trim() || STORY_LAB_WORKFLOW_META[newWorkflowKind].examplePremise;
    const created = createStoryLabSandbox(project, {
      title: newTitle.trim() || `${STORY_LAB_WORKFLOW_META[newWorkflowKind].label}: ${cleanPremise.slice(0, 48)}`,
      workflowKind: newWorkflowKind,
      premise: cleanPremise,
      targetSectionId: newTargetSectionId || undefined,
      targetEntityIds: newTargetEntityIds,
      hypothesisSummary: `Sandbox hypothesis (${STORY_LAB_WORKFLOW_META[newWorkflowKind].label}): ${cleanPremise}`,
    });
    onSaveSandboxes([created, ...sandboxes]);
    setSelectedSandboxId(created.id);
    setNewTitle('');
    setAltResult(null);
  };

  const handleSaveManualIteration = () => {
    if (!selectedSandbox) return;
    const activeVer = getActiveSandboxVersion(selectedSandbox);
    const nextSummary = draftIterationSummary.trim() || activeVer.hypothesisSummary;
    const nextDecisions = draftDecisionLine.trim()
      ? [...activeVer.branchDecisions, draftDecisionLine.trim()]
      : activeVer.branchDecisions;

    const derived = buildWorkflowOperationsForSandbox({
      project,
      workflowKind: selectedSandbox.workflowKind,
      premise: activeVer.premise,
      hypothesisSummary: nextSummary,
      branchDecisions: nextDecisions,
      targetSectionId: selectedSandbox.targetSectionId,
      targetEntityIds: selectedSandbox.targetEntityIds,
    });

    const updated = addStoryLabScenarioVersion(selectedSandbox, {
      label: `v${selectedSandbox.versions.length + 1} — Author Iteration`,
      hypothesisSummary: nextSummary,
      branchDecisions: derived.branchDecisions,
      manuscriptHunks: derived.manuscriptHunks,
      modelOperations: derived.modelOperations,
      speculativeConsequences:
        derived.speculativeConsequences.length > 0
          ? derived.speculativeConsequences
          : activeVer.speculativeConsequences,
    });
    replaceSandbox(updated);
    setDraftIterationSummary('');
    setDraftDecisionLine('');
  };

  const handleRunRemoteAiSimulation = async () => {
    if (!selectedSandbox) return;
    setAiError(null);
    setSimulatingAi(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const compass = getProjectCreativeCompass(project);
      const guidance = buildCreativeGuidancePacket({
        compass,
        generalDna: readGeneralCreativeDna(),
        projectLocks: project.narrative?.creativeLocks ?? [],
      });
      const activeVer = getActiveSandboxVersion(selectedSandbox);
      const targetSec = resolveSandboxTargetSection(
        project,
        selectedSandbox.workflowKind,
        selectedSandbox.targetSectionId
      );

      // Prioritize targetSection first in context so AI grounds simulation on the chosen workflow target
      const orderedSections = [
        ...(targetSec ? [targetSec] : []),
        ...sections.filter((s) => s.id !== targetSec?.id),
      ]
        .slice(0, 6)
        .map((s) => ({
          id: s.id,
          title: s.title || s.id,
          text: s.text.slice(0, 4000),
        }));

      const targetEntitiesFirst = [
        ...characterEntities.filter((e) =>
          (selectedSandbox.targetEntityIds ?? []).includes(e.id ?? e.name)
        ),
        ...characterEntities.filter(
          (e) => !(selectedSandbox.targetEntityIds ?? []).includes(e.id ?? e.name)
        ),
      ]
        .slice(0, 20)
        .map((e) => ({
          id: e.id ?? e.name,
          name: e.name,
          summary: e.description.slice(0, 300) || e.category || 'character',
        }));

      const res = await requestStoryLabSimulation(
        {
          projectId: project.id,
          baseRevision: project.revision ?? 1,
          sandboxId: selectedSandbox.id,
          workflowKind: selectedSandbox.workflowKind,
          premise: activeVer.premise,
          intensity: compass.intensity,
          compassSummary: guidance.compassSummary,
          dnaSummary: `Mode: ${guidance.dnaResolution.preferenceMode}; Themes: ${guidance.dnaResolution.effective.favoriteThemes.join(', ')}`,
          relaxedLockLabels: selectedSandbox.relaxedLocks.map((r) => r.lockLabel),
          activeLockLabels: guidance.hardLockLines,
          sections: orderedSections,
          entities: targetEntitiesFirst,
          language: 'en',
        },
        controller.signal
      );

      const derived = buildWorkflowOperationsForSandbox({
        project,
        workflowKind: selectedSandbox.workflowKind,
        premise: activeVer.premise,
        hypothesisSummary: res.hypothesisSummary,
        proposedProse: res.proposedProse,
        branchDecisions: res.branchDecisions,
        speculativeConsequences: res.speculativeConsequences,
        targetSectionId: selectedSandbox.targetSectionId,
        targetEntityIds: selectedSandbox.targetEntityIds,
      });

      const updated = addStoryLabScenarioVersion(selectedSandbox, {
        label: `v${selectedSandbox.versions.length + 1} — AI Simulation`,
        hypothesisSummary: res.hypothesisSummary,
        branchDecisions: derived.branchDecisions,
        manuscriptHunks:
          derived.manuscriptHunks.length > 0
            ? derived.manuscriptHunks
            : activeVer.manuscriptHunks,
        modelOperations:
          derived.modelOperations.length > 0
            ? derived.modelOperations
            : activeVer.modelOperations,
        speculativeConsequences: derived.speculativeConsequences,
      });
      replaceSandbox(updated);
    } catch (err) {
      // Strict D-14 fail-closed: surface honest error without fabricating local fallback!
      if (isAbortError(err)) {
        setAiError('AI Story Lab simulation was cancelled.');
      } else {
        setAiError(
          err instanceof Error
            ? `Remote AI simulation failed (no fake fallback generated): ${err.message}`
            : 'Remote AI simulation failed.'
        );
      }
    } finally {
      setSimulatingAi(false);
      abortRef.current = null;
    }
  };

  const handleConfirmSaveAsAlternative = async () => {
    if (!selectedSandbox || !evaluation) return;
    const cleanName = altProjectName.trim() || `${project.name} — ${selectedSandbox.title}`;
    setAltSaving(true);
    setAltResult(null);
    const res = await onSaveAsAlternativeProject(
      evaluation.proposal,
      cleanName,
      selectedSandbox
    );
    setAltSaving(false);
    setAltResult(res);
    if (res.ok) {
      setAltModalOpen(false);
    }
  };

  return (
    <div className="space-y-5 text-pcc-ink dark:text-pcc-dark-ink" data-testid="story-lab-workspace">
      {/* Header & Original Safety Banner */}
      <div className="pcc-canon-surface flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
        <div className="flex items-start gap-2.5">
          <FlaskConical className="mt-0.5 h-5 w-5 text-pcc-action dark:text-pcc-dark-action" />
          <div>
            <h2 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Story Lab — Non-Destructive Creative Sandbox
            </h2>
            <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Explore What-Ifs, Butterfly Effects, Scene Simulations, Alternative Endings,
              Reverse Plotting, and Creative Crossroads without mutating your original project (r{project.revision}).
            </p>
          </div>
        </div>
        {onOpenOriginalCompanion && (
          <button
            type="button"
            onClick={onOpenOriginalCompanion}
            className={ATELIER_BTN_SECONDARY}
          >
            <BookOpen className="h-3.5 w-3.5" /> Open Original Story Side-by-Side
          </button>
        )}
      </div>

      {/* Post-Create Alternative Project Non-Auto-Switch Notice */}
      {altResult && (
        <div
          className={`rounded-xl border p-4 text-xs ${
            altResult.ok
              ? 'border-pcc-evidence-ink/40 bg-pcc-evidence text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink'
              : 'border-pcc-danger-ink/40 bg-pcc-danger text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink'
          }`}
          data-testid="story-lab-alternative-created-banner"
        >
          {altResult.ok ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">
                  Independent Alternative Project Created: “{altResult.alternativeProjectName}”
                </p>
                <p className="mt-0.5 opacity-90">
                  Your workspace stayed safely on “{project.name}” (no automatic switch). Original
                  locks and source files remain intact.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAltResult(null)}
                  className={ATELIER_BTN_PRIMARY}
                >
                  Continue Current Project
                </button>
                {altResult.alternativeProjectId && onOpenAlternativeProject && (
                  <button
                    type="button"
                    onClick={() => onOpenAlternativeProject(altResult.alternativeProjectId!)}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    Open Alternative
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p>{altResult.error}</p>
          )}
        </div>
      )}

      {/* New Sandbox Launcher */}
      <section className="pcc-draft-surface rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-pcc-secondary dark:text-pcc-dark-secondary">
            Start a New Story Lab Sandbox
          </h3>
          <AtelierStatusBadge tone="inference" label="Non-Canonical Draft Space" />
        </div>
        <div className={`${ATELIER_SEGMENT_GROUP} w-full overflow-x-auto`}>
          {WORKFLOW_KINDS.map((kind) => {
            const active = newWorkflowKind === kind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => handleSelectNewWorkflow(kind)}
                aria-pressed={active}
                className={ATELIER_SEGMENT_TAB(active)}
              >
                {STORY_LAB_WORKFLOW_META[kind].label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
          {STORY_LAB_WORKFLOW_META[newWorkflowKind].shortDescription}
        </p>

        <div className="grid gap-2 md:grid-cols-12">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Sandbox title (optional)"
            aria-label="New sandbox title"
            className={`${ATELIER_INPUT} py-1.5 text-xs md:col-span-4`}
          />
          <input
            type="text"
            value={newPremise}
            onChange={(e) => setNewPremise(e.target.value)}
            placeholder="What-If premise or question..."
            aria-label="New sandbox premise"
            className={`${ATELIER_INPUT} py-1.5 text-xs md:col-span-6`}
          />
          <button
            type="button"
            onClick={handleCreateSandbox}
            className={`${ATELIER_BTN_PRIMARY} md:col-span-2`}
          >
            <Plus className="h-3.5 w-3.5" /> Create Sandbox
          </button>

          {sections.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-pcc-secondary dark:text-pcc-dark-secondary md:col-span-6">
              <span className="whitespace-nowrap font-semibold">
                {newWorkflowKind === 'alternative-endings'
                  ? 'Target Finale Scene:'
                  : newWorkflowKind === 'reverse-plotting'
                    ? 'Target Setup Scene:'
                    : 'Target Scene:'}
              </span>
              <select
                aria-label="New sandbox target scene"
                value={newTargetSectionId}
                onChange={(e) => setNewTargetSectionId(e.target.value)}
                className={`${ATELIER_SELECT} flex-1`}
              >
                {sections.map((s, idx) => (
                  <option key={s.id} value={s.id}>
                    #{idx + 1} · {s.title || `Scene ${idx + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}

          {characterEntities.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs md:col-span-6">
              <span className="font-semibold text-pcc-secondary">Focus Cast:</span>
              {characterEntities.slice(0, 6).map((ent) => {
                const eid = ent.id ?? ent.name;
                const active = newTargetEntityIds.includes(eid);
                return (
                  <button
                    key={eid}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setNewTargetEntityIds((prev) =>
                        prev.includes(eid) ? prev.filter((x) => x !== eid) : [...prev, eid]
                      )
                    }
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      active
                        ? 'border-pcc-action bg-pcc-action/15 text-pcc-action dark:border-pcc-dark-action dark:text-pcc-dark-action'
                        : 'border-pcc-line bg-pcc-surface text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface'
                    }`}
                  >
                    {ent.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Sandbox List + Active Workbench */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Durable Sandboxes List */}
        <aside className="space-y-2 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
              Sandboxes ({visibleSandboxes.length} / {sandboxes.length})
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px]">
              <input
                type="checkbox"
                checked={showArchivedSandboxes}
                onChange={(e) => setShowArchivedSandboxes(e.target.checked)}
              />
              <span>Show Archived</span>
            </label>
          </div>
          {visibleSandboxes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-pcc-control p-4 text-xs text-pcc-muted dark:border-pcc-dark-control dark:text-pcc-dark-muted">
              No active sandboxes yet. Launch one above to experiment safely.
            </p>
          ) : (
            visibleSandboxes.map((sb) => {
              const selected = selectedSandbox?.id === sb.id;
              return (
                <button
                  key={sb.id}
                  type="button"
                  onClick={() => setSelectedSandboxId(sb.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-pcc-action bg-pcc-action/10 dark:border-pcc-dark-action dark:bg-pcc-dark-action/15'
                      : 'border-pcc-line bg-pcc-surface hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      {sb.title}
                    </span>
                    <span className="shrink-0 rounded bg-pcc-mat px-1.5 py-0.5 font-mono text-[10px] text-pcc-secondary dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary">
                      r{sb.baseRevision} · v{sb.versions.length}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    {STORY_LAB_WORKFLOW_META[sb.workflowKind].label}
                    {sb.status !== 'active' ? ` (${sb.status})` : ''}
                    {sb.relaxedLocks.length > 0 && (
                      <span className="ml-1.5 font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                        · {sb.relaxedLocks.length} relaxed lock(s)
                      </span>
                    )}
                  </p>
                </button>
              );
            })
          )}
        </aside>

        {/* Right: Active Sandbox Detail */}
        <div className="space-y-4 lg:col-span-8">
          {!selectedSandbox || !evaluation ? (
            <AtelierEmptyState
              surface="draft"
              title="No sandbox selected"
              description="Select or create a Story Lab sandbox to test scenarios, inspect relaxed-lock rules, and compare outcomes."
            />
          ) : (
            <>
              {/* UIC-05 Sandbox-Only Lock Relaxation Banner */}
              {selectedSandbox.relaxedLocks.length > 0 && (
                <div
                  className="rounded-xl border border-pcc-stale-ink/50 bg-pcc-stale p-3.5 text-xs text-pcc-stale-ink dark:border-pcc-dark-stale-ink/50 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
                  data-testid="uic05-lock-relaxation-banner"
                >
                  <div className="flex items-start gap-2.5">
                    <LockOpen className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        Sandbox Lock Relaxation Active ({selectedSandbox.relaxedLocks.length}) —
                        Original Project Locks Untouched
                      </p>
                      <p className="mt-0.5 opacity-90">
                        Relaxed locks apply ONLY inside this sandbox exploration. Canonical{' '}
                        <strong>Apply to Current Project</strong> remains strictly blocked if any
                        original hard lock is violated. You may still save this divergent branch as
                        an independent <strong>Alternative Project</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Stale Base Warning (never silent rebase!) */}
              {!evaluation.freshness.isFresh && (
                <AtelierAsyncBanner
                  tone="danger"
                  role="alert"
                  phaseLabel="Stale Sandbox Base Detected"
                  detail={evaluation.freshness.reason}
                  actions={
                    <button
                      type="button"
                      onClick={() => {
                        const freshBranch = branchStoryLabSandbox(
                          project,
                          selectedSandbox,
                          `${selectedSandbox.title} (Re-anchored r${project.revision})`
                        );
                        onSaveSandboxes([freshBranch, ...sandboxes]);
                        setSelectedSandboxId(freshBranch.id);
                      }}
                      className={ATELIER_BTN_DANGER}
                    >
                      Branch Fresh at r{project.revision}
                    </button>
                  }
                />
              )}

              {/* Active Sandbox Card */}
              <div className="pcc-draft-surface rounded-xl p-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
                  <div>
                    <AtelierStatusBadge
                      tone="inference"
                      hideGlyph
                      label={`${STORY_LAB_WORKFLOW_META[selectedSandbox.workflowKind].label} · Base r${selectedSandbox.baseRevision}`}
                      className="uppercase"
                    />
                    <h3 className="mt-1.5 font-display text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      {selectedSandbox.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {sections.length > 0 && (
                      <select
                        aria-label="Target scene for active sandbox"
                        value={
                          selectedSandbox.targetSectionId ??
                          resolveSandboxTargetSection(
                            project,
                            selectedSandbox.workflowKind
                          )?.id ??
                          ''
                        }
                        onChange={(e) => {
                          const nextTargetId = e.target.value || undefined;
                          const activeVer = getActiveSandboxVersion(selectedSandbox);
                          const derived = buildWorkflowOperationsForSandbox({
                            project,
                            workflowKind: selectedSandbox.workflowKind,
                            premise: activeVer.premise,
                            hypothesisSummary: activeVer.hypothesisSummary,
                            branchDecisions: activeVer.branchDecisions,
                            targetSectionId: nextTargetId,
                            targetEntityIds: selectedSandbox.targetEntityIds,
                          });
                          replaceSandbox({
                            ...selectedSandbox,
                            targetSectionId: nextTargetId,
                            versions: selectedSandbox.versions.map((v) =>
                              v.versionId === activeVer.versionId
                                ? {
                                    ...v,
                                    manuscriptHunks: derived.manuscriptHunks,
                                    modelOperations: derived.modelOperations,
                                  }
                                : v
                            ),
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      >
                        {sections.map((s, idx) => (
                          <option key={s.id} value={s.id}>
                            Target: #{idx + 1} · {s.title || `Scene ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const branched = branchStoryLabSandbox(
                          project,
                          selectedSandbox,
                          `${selectedSandbox.title} — Branch`
                        );
                        onSaveSandboxes([branched, ...sandboxes]);
                        setSelectedSandboxId(branched.id);
                      }}
                      className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
                    >
                      <GitBranch className="h-3 w-3" /> Branch
                    </button>
                    {selectedSandbox.status === 'archived' ? (
                      <button
                        type="button"
                        onClick={() =>
                          replaceSandbox(setStoryLabSandboxStatus(selectedSandbox, 'active'))
                        }
                        className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
                      >
                        Restore Active
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          replaceSandbox(setStoryLabSandboxStatus(selectedSandbox, 'archived'))
                        }
                        className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
                      >
                        <Archive className="h-3 w-3" /> Archive
                      </button>
                    )}
                  </div>
                </div>

                {/* Version Selector */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-pcc-muted dark:text-pcc-dark-muted" />
                  {selectedSandbox.versions.map((v) => {
                    const active = v.versionId === selectedSandbox.activeVersionId;
                    return (
                      <button
                        key={v.versionId}
                        type="button"
                        onClick={() =>
                          replaceSandbox(selectStoryLabVersion(selectedSandbox, v.versionId))
                        }
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          active
                            ? 'border-pcc-action bg-pcc-action text-pcc-action-contrast dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                            : 'border-pcc-line bg-pcc-surface text-pcc-secondary hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat'
                        }`}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>

                {/* Active Version Details */}
                {(() => {
                  const ver = getActiveSandboxVersion(selectedSandbox);
                  return (
                    <div className="mt-3 space-y-3">
                      <div className="rounded-lg border border-pcc-line bg-pcc-mat p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
                        <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Premise</p>
                        <p className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">
                          {ver.premise}
                        </p>
                        <p className="mt-2 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          Sandbox Hypothesis (Non-Canonical)
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap text-pcc-secondary dark:text-pcc-dark-secondary">
                          {ver.hypothesisSummary}
                        </p>
                        {ver.branchDecisions.length > 0 && (
                          <div className="mt-2">
                            <p className="font-semibold text-[11px] text-pcc-ink dark:text-pcc-dark-ink">
                              Branch Decisions / Clue Chain
                            </p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-pcc-muted dark:text-pcc-dark-muted">
                              {ver.branchDecisions.map((d, idx) => (
                                <li key={idx}>{d}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {ver.speculativeConsequences.length > 0 && (
                          <div className="mt-2">
                            <p className="font-semibold text-[11px] text-pcc-ink dark:text-pcc-dark-ink">
                              Speculative Ripples ({ver.speculativeConsequences.length})
                            </p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-pcc-muted dark:text-pcc-dark-muted">
                              {ver.speculativeConsequences.map((c) => (
                                <li key={c.id}>
                                  <strong>{c.targetLabel}</strong>: {c.summary}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      {/* Iterate manually or invoke explicit Remote AI simulation */}
                      <div className="space-y-2 rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                        <label className="block text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                          Add Sandbox Iteration Note / Alternate Beat
                        </label>
                        <textarea
                          value={draftIterationSummary}
                          onChange={(e) => setDraftIterationSummary(e.target.value)}
                          rows={2}
                          placeholder="Draft an alternate scene consequence or twist hypothesis..."
                          className={`${ATELIER_INPUT} py-1.5 text-xs`}
                        />
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={draftDecisionLine}
                            onChange={(e) => setDraftDecisionLine(e.target.value)}
                            placeholder="Optional branch decision..."
                            aria-label="Branch decision"
                            className={`${ATELIER_INPUT} flex-1 py-1.5 text-xs`}
                          />
                          <button
                            type="button"
                            onClick={handleSaveManualIteration}
                            className={ATELIER_BTN_PRIMARY}
                          >
                            Save Iteration
                          </button>
                          {simulatingAi ? (
                            <button
                              type="button"
                              onClick={() => abortRef.current?.abort()}
                              className={ATELIER_BTN_DANGER}
                            >
                              <XCircle className="h-3.5 w-3.5" /> Cancel AI Simulation
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleRunRemoteAiSimulation}
                              className={ATELIER_BTN_SECONDARY}
                            >
                              <Sparkles className="h-3.5 w-3.5" /> Run AI Simulation
                            </button>
                          )}
                        </div>
                        {aiError && (
                          <AtelierAsyncBanner
                            tone="danger"
                            role="alert"
                            phaseLabel={aiError}
                            actions={
                              <button
                                type="button"
                                onClick={handleRunRemoteAiSimulation}
                                className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
                              >
                                <RefreshCw className="h-3 w-3" /> Retry
                              </button>
                            }
                          />
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* UIC-05 Canonical Hard Locks vs Sandbox-Only Relaxation Controls */}
                <div className="mt-4 rounded-lg border border-pcc-line bg-pcc-mat p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    <Lock className="h-3.5 w-3.5 text-pcc-secondary dark:text-pcc-dark-secondary" />
                    Canonical Hard Locks ({canonicalHardLocks.length}) — Sandbox-Only Relaxation
                  </div>
                  {canonicalHardLocks.length === 0 ? (
                    <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                      No active Hard Structural Locks on this project. Promote any rule in Creative
                      Compass to protect canonical constraints.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={relaxReason}
                        onChange={(e) => setRelaxReason(e.target.value)}
                        aria-label="Reason for sandbox-only lock relaxation"
                        className={`${ATELIER_INPUT} py-1 text-[11px]`}
                        placeholder="Reason for relaxing lock inside sandbox..."
                      />
                      {canonicalHardLocks.map((lock) => {
                        const isRelaxed = selectedSandbox.relaxedLocks.some(
                          (r) => r.lockId === lock.id
                        );
                        return (
                          <div
                            key={lock.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-pcc-line bg-pcc-surface px-2.5 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                          >
                            <div>
                              <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                                {lock.targetLabel}
                              </span>
                              <span className="ml-2 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                                {lock.ruleText}
                              </span>
                            </div>
                            {isRelaxed ? (
                              <button
                                type="button"
                                onClick={() =>
                                  replaceSandbox(restoreLockInSandbox(selectedSandbox, lock.id))
                                }
                                className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2 py-0.5 text-[11px] text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink`}
                              >
                                Restore Lock in Sandbox
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  replaceSandbox(
                                    relaxLockInSandbox(selectedSandbox, lock, relaxReason)
                                  )
                                }
                                className="min-h-7 rounded-md border border-pcc-stale-ink/40 bg-pcc-stale px-2 py-0.5 text-[11px] font-medium text-pcc-stale-ink hover:opacity-90 dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
                              >
                                Relax in Sandbox Only
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Outcomes Bar: E3 Preview (Canonical Apply blocked on lock violation) OR Save as Alternative Project */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-pcc-line pt-3 dark:border-pcc-dark-line">
                  <div className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                    {evaluation.relaxedLockViolationsBlockingCanonicalApply.length > 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Canonical Apply blocked by original Hard Lock (Save as Alternative Project
                        allowed).
                      </span>
                    ) : evaluation.canApplyToCurrentProject ? (
                      <span className="font-medium text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                        Clean against all canonical locks — ready for E3 Review or Alternative
                        Project branching.
                      </span>
                    ) : (
                      <span className="font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                        Review diagnostics in E3 Preview before applying.
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStageProposalForReview(evaluation.proposal)}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Review in E3 Preview Modal
                    </button>
                    <button
                      type="button"
                      disabled={!evaluation.canSaveAsAlternativeProject}
                      onClick={() => {
                        setAltProjectName(`${project.name} — ${selectedSandbox.title}`);
                        setAltModalOpen(true);
                      }}
                      className={ATELIER_BTN_SECONDARY}
                    >
                      <GitFork className="h-3.5 w-3.5" /> Save as Alternative Project
                    </button>
                  </div>
                </div>

                {/* Inline Alternative Project Name Confirmation */}
                {altModalOpen && (
                  <div className="mt-3 rounded-lg border border-pcc-evidence-ink/35 bg-pcc-evidence p-3 dark:border-pcc-dark-evidence-ink/35 dark:bg-pcc-dark-evidence">
                    <label className="block text-xs font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                      Name Your New Independent Alternative Project
                    </label>
                    <p className="mt-0.5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                      Creates a completely independent project with remapped IDs and preserved
                      original source bytes. Your workspace will stay on “{project.name}” unless you
                      explicitly choose Open Alternative.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={altProjectName}
                        onChange={(e) => setAltProjectName(e.target.value)}
                        aria-label="Alternative project name"
                        className={`${ATELIER_INPUT} flex-1 py-1.5 text-xs`}
                      />
                      <button
                        type="button"
                        onClick={() => setAltModalOpen(false)}
                        className={ATELIER_BTN_SECONDARY}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={altSaving}
                        onClick={handleConfirmSaveAsAlternative}
                        className={ATELIER_BTN_PRIMARY}
                      >
                        {altSaving ? 'Creating...' : 'Create Alternative Project'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
