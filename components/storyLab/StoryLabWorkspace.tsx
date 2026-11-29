import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
  createStoryLabSandbox,
  evaluateStoryLabSandbox,
  getActiveSandboxVersion,
  relaxLockInSandbox,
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
  const sandboxes = useMemo(
    () => project.narrative?.storyLabSandboxes ?? [],
    [project.narrative?.storyLabSandboxes]
  );
  const activeSandboxes = useMemo(
    () => sandboxes.filter((s) => s.status === 'active'),
    [sandboxes]
  );

  const [selectedSandboxId, setSelectedSandboxId] = useState<string>(
    activeSandboxes[0]?.id ?? ''
  );
  const [newWorkflowKind, setNewWorkflowKind] = useState<StoryLabWorkflowKind>('what-if');
  const [newTitle, setNewTitle] = useState('');
  const [newPremise, setNewPremise] = useState(
    initialPremise || STORY_LAB_WORKFLOW_META['what-if'].examplePremise
  );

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
    () => sandboxes.find((s) => s.id === selectedSandboxId) ?? activeSandboxes[0] ?? null,
    [sandboxes, activeSandboxes, selectedSandboxId]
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
      <div
        className="rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-950"
        data-testid="story-lab-reader-mode-gate"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">
              Reader Mode Active — Story Lab Sandbox Requires Author Mode
            </h3>
            <p className="text-xs leading-relaxed text-amber-900">{readerGuard.reason}</p>
            <button
              type="button"
              onClick={onExitReaderMode}
              className="rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800"
            >
              Exit Reader Mode
            </button>
          </div>
        </div>
      </div>
    );
  }

  const replaceSandbox = (updated: StoryLabSandbox) => {
    onSaveSandboxes(sandboxes.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleCreateSandbox = () => {
    const cleanPremise = newPremise.trim() || STORY_LAB_WORKFLOW_META[newWorkflowKind].examplePremise;
    const created = createStoryLabSandbox(project, {
      title: newTitle.trim() || `${STORY_LAB_WORKFLOW_META[newWorkflowKind].label}: ${cleanPremise.slice(0, 48)}`,
      workflowKind: newWorkflowKind,
      premise: cleanPremise,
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

    const updated = addStoryLabScenarioVersion(selectedSandbox, {
      label: `v${selectedSandbox.versions.length + 1} — Author Iteration`,
      hypothesisSummary: nextSummary,
      branchDecisions: nextDecisions,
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
      const sections = manuscriptSections(project)
        .slice(0, 6)
        .map((s) => ({
          id: s.id,
          title: s.title || s.id,
          text: s.text.slice(0, 4000),
        }));
      const entities = (project.snapshot.entities ?? [])
        .filter((e) => !e.excluded && e.category !== 'scene')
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
          sections,
          entities,
          language: 'en',
        },
        controller.signal
      );

      const firstSec = manuscriptSections(project)[0];
      const nextHunks =
        res.proposedProse.trim() && firstSec
          ? [
              {
                id: `hunk_ai_lab_${Date.now().toString(36)}`,
                sectionId: firstSec.id,
                sectionTitle: firstSec.title || 'Opening Scene',
                operation: 'insert' as const,
                startOffset: firstSec.text.length,
                endOffset: firstSec.text.length,
                expectedText: '',
                replacementText: `\n\n${res.proposedProse.trim()}`,
                rationale: `AI Story Lab (${STORY_LAB_WORKFLOW_META[selectedSandbox.workflowKind].label}): ${res.coverageNote}`,
                dependencyIds: [],
              },
            ]
          : activeVer.manuscriptHunks;

      const updated = addStoryLabScenarioVersion(selectedSandbox, {
        label: `v${selectedSandbox.versions.length + 1} — AI Simulation`,
        hypothesisSummary: res.hypothesisSummary,
        branchDecisions: res.branchDecisions,
        manuscriptHunks: nextHunks,
        speculativeConsequences: res.speculativeConsequences.map((text, idx) => ({
          id: `spec_lab_${idx + 1}`,
          targetLabel: selectedSandbox.title,
          targetKind: 'continuity',
          summary: text,
          epistemicKind: 'speculative-ripple',
        })),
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
    <div className="space-y-5" data-testid="story-lab-workspace">
      {/* Header & Original Safety Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex items-start gap-2.5">
          <FlaskConical className="mt-0.5 h-5 w-5 text-amber-700" />
          <div>
            <h2 className="text-sm font-semibold text-stone-900">
              Story Lab — Non-Destructive Creative Sandbox
            </h2>
            <p className="text-xs text-stone-600">
              Explore What-Ifs, Butterfly Effects, Scene Simulations, Alternative Endings, and
              Reverse Plotting without mutating your original project (r{project.revision}).
            </p>
          </div>
        </div>
        {onOpenOriginalCompanion && (
          <button
            type="button"
            onClick={onOpenOriginalCompanion}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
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
              ? 'border-teal-300 bg-teal-50 text-teal-950'
              : 'border-rose-300 bg-rose-50 text-rose-950'
          }`}
          data-testid="story-lab-alternative-created-banner"
        >
          {altResult.ok ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">
                  Independent Alternative Project Created: “{altResult.alternativeProjectName}”
                </p>
                <p className="mt-0.5 text-teal-800">
                  Your workspace stayed safely on “{project.name}” (no automatic switch). Original
                  locks and source files remain intact.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAltResult(null)}
                  className="rounded-lg bg-teal-900 px-3 py-1.5 font-medium text-white hover:bg-teal-800"
                >
                  Continue Current Project
                </button>
                {altResult.alternativeProjectId && onOpenAlternativeProject && (
                  <button
                    type="button"
                    onClick={() => onOpenAlternativeProject(altResult.alternativeProjectId!)}
                    className="rounded-lg border border-teal-700 bg-white px-3 py-1.5 font-medium text-teal-900 hover:bg-teal-100"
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
      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-stone-600">
          Start a New Story Lab Sandbox
        </h3>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {WORKFLOW_KINDS.map((kind) => {
            const active = newWorkflowKind === kind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  setNewWorkflowKind(kind);
                  setNewPremise(STORY_LAB_WORKFLOW_META[kind].examplePremise);
                }}
                aria-pressed={active}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  active
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-white'
                }`}
              >
                {STORY_LAB_WORKFLOW_META[kind].label}
              </button>
            );
          })}
        </div>

        <p className="mb-2 text-xs text-stone-500">
          {STORY_LAB_WORKFLOW_META[newWorkflowKind].shortDescription}
        </p>

        <div className="grid gap-2 md:grid-cols-12">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Sandbox title (optional)"
            aria-label="New sandbox title"
            className="rounded-lg border border-stone-200 px-3 py-2 text-xs md:col-span-4"
          />
          <input
            type="text"
            value={newPremise}
            onChange={(e) => setNewPremise(e.target.value)}
            placeholder="What-If premise or question..."
            aria-label="New sandbox premise"
            className="rounded-lg border border-stone-200 px-3 py-2 text-xs md:col-span-6"
          />
          <button
            type="button"
            onClick={handleCreateSandbox}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800 md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" /> Create Sandbox
          </button>
        </div>
      </section>

      {/* Sandbox List + Active Workbench */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Durable Sandboxes List */}
        <aside className="space-y-2 lg:col-span-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Active Sandboxes ({activeSandboxes.length})
          </h3>
          {activeSandboxes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-300 p-4 text-xs text-stone-500">
              No active sandboxes yet. Launch one above to experiment safely.
            </p>
          ) : (
            activeSandboxes.map((sb) => {
              const selected = selectedSandbox?.id === sb.id;
              return (
                <button
                  key={sb.id}
                  type="button"
                  onClick={() => setSelectedSandboxId(sb.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-amber-600 bg-amber-50/70'
                      : 'border-stone-200 bg-white hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-stone-900">
                      {sb.title}
                    </span>
                    <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                      r{sb.baseRevision} · v{sb.versions.length}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-stone-500">
                    {STORY_LAB_WORKFLOW_META[sb.workflowKind].label}
                    {sb.relaxedLocks.length > 0 && (
                      <span className="ml-1.5 font-semibold text-amber-800">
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
            <div className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-xs text-stone-500">
              Select or create a Story Lab sandbox to test scenarios, inspect relaxed-lock rules,
              and compare outcomes.
            </div>
          ) : (
            <>
              {/* UIC-05 Sandbox-Only Lock Relaxation Banner */}
              {selectedSandbox.relaxedLocks.length > 0 && (
                <div
                  className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3.5 text-xs text-amber-950"
                  data-testid="uic05-lock-relaxation-banner"
                >
                  <div className="flex items-start gap-2.5">
                    <LockOpen className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    <div>
                      <p className="font-semibold">
                        Sandbox Lock Relaxation Active ({selectedSandbox.relaxedLocks.length}) —
                        Original Project Locks Untouched
                      </p>
                      <p className="mt-0.5 text-amber-900">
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
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">Stale Sandbox Base Detected</p>
                      <p className="mt-0.5">{evaluation.freshness.reason}</p>
                    </div>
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
                      className="shrink-0 rounded-md bg-rose-800 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-rose-900"
                    >
                      Branch Fresh at r{project.revision}
                    </button>
                  </div>
                </div>
              )}

              {/* Active Sandbox Card */}
              <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
                  <div>
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-700">
                      {STORY_LAB_WORKFLOW_META[selectedSandbox.workflowKind].label} · Base r
                      {selectedSandbox.baseRevision}
                    </span>
                    <h3 className="mt-1 text-base font-semibold text-stone-900">
                      {selectedSandbox.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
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
                      className="inline-flex items-center gap-1 rounded-md border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                    >
                      <GitBranch className="h-3 w-3" /> Branch
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        replaceSandbox(setStoryLabSandboxStatus(selectedSandbox, 'archived'))
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2.5 py-1 text-[11px] text-stone-600 hover:bg-stone-50"
                    >
                      <Archive className="h-3 w-3" /> Archive
                    </button>
                  </div>
                </div>

                {/* Version Selector */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-stone-500" />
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
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-200 text-stone-600 hover:bg-stone-50'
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
                      <div className="rounded-lg bg-stone-50 p-3 text-xs">
                        <p className="font-semibold text-stone-800">Premise</p>
                        <p className="mt-0.5 text-stone-700">{ver.premise}</p>
                        <p className="mt-2 font-semibold text-stone-800">
                          Sandbox Hypothesis (Non-Canonical)
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap text-stone-700">
                          {ver.hypothesisSummary}
                        </p>
                        {ver.branchDecisions.length > 0 && (
                          <ul className="mt-2 list-disc space-y-0.5 pl-4 text-stone-600">
                            {ver.branchDecisions.map((d, idx) => (
                              <li key={idx}>{d}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Iterate manually or invoke explicit Remote AI simulation */}
                      <div className="space-y-2 rounded-lg border border-stone-200 p-3">
                        <label className="block text-xs font-medium text-stone-700">
                          Add Sandbox Iteration Note / Alternate Beat
                        </label>
                        <textarea
                          value={draftIterationSummary}
                          onChange={(e) => setDraftIterationSummary(e.target.value)}
                          rows={2}
                          placeholder="Draft an alternate scene consequence or twist hypothesis..."
                          className="w-full rounded-md border border-stone-200 px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={draftDecisionLine}
                            onChange={(e) => setDraftDecisionLine(e.target.value)}
                            placeholder="Optional branch decision..."
                            aria-label="Branch decision"
                            className="flex-1 rounded-md border border-stone-200 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={handleSaveManualIteration}
                            className="rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
                          >
                            Save Iteration
                          </button>
                          {simulatingAi ? (
                            <button
                              type="button"
                              onClick={() => abortRef.current?.abort()}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Cancel AI Simulation
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleRunRemoteAiSimulation}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-600 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                            >
                              <Sparkles className="h-3.5 w-3.5" /> Run AI Simulation
                            </button>
                          )}
                        </div>
                        {aiError && (
                          <div className="flex items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-900">
                            <span>{aiError}</span>
                            <button
                              type="button"
                              onClick={handleRunRemoteAiSimulation}
                              className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
                            >
                              <RefreshCw className="h-3 w-3" /> Retry
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* UIC-05 Canonical Hard Locks vs Sandbox-Only Relaxation Controls */}
                <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                    <Lock className="h-3.5 w-3.5 text-stone-700" />
                    Canonical Hard Locks ({canonicalHardLocks.length}) — Sandbox-Only Relaxation
                  </div>
                  {canonicalHardLocks.length === 0 ? (
                    <p className="text-[11px] text-stone-500">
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
                        className="w-full rounded border border-stone-200 bg-white px-2.5 py-1 text-[11px]"
                        placeholder="Reason for relaxing lock inside sandbox..."
                      />
                      {canonicalHardLocks.map((lock) => {
                        const isRelaxed = selectedSandbox.relaxedLocks.some(
                          (r) => r.lockId === lock.id
                        );
                        return (
                          <div
                            key={lock.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-stone-200 bg-white px-2.5 py-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-stone-900">
                                {lock.targetLabel}
                              </span>
                              <span className="ml-2 text-[11px] text-stone-600">
                                {lock.ruleText}
                              </span>
                            </div>
                            {isRelaxed ? (
                              <button
                                type="button"
                                onClick={() =>
                                  replaceSandbox(restoreLockInSandbox(selectedSandbox, lock.id))
                                }
                                className="rounded border border-teal-300 bg-teal-50 px-2 py-1 text-[11px] font-medium text-teal-900"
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
                                className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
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
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  <div className="text-[11px] text-stone-600">
                    {evaluation.relaxedLockViolationsBlockingCanonicalApply.length > 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-800">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Canonical Apply blocked by original Hard Lock (Save as Alternative Project
                        allowed).
                      </span>
                    ) : evaluation.canApplyToCurrentProject ? (
                      <span className="text-teal-800">
                        Clean against all canonical locks — ready for E3 Review or Alternative
                        Project branching.
                      </span>
                    ) : (
                      <span className="text-amber-800">
                        Review diagnostics in E3 Preview before applying.
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStageProposalForReview(evaluation.proposal)}
                      className="rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-stone-800"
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-40"
                    >
                      <GitFork className="h-3.5 w-3.5" /> Save as Alternative Project
                    </button>
                  </div>
                </div>

                {/* Inline Alternative Project Name Confirmation */}
                {altModalOpen && (
                  <div className="mt-3 rounded-lg border border-teal-300 bg-teal-50/70 p-3">
                    <label className="block text-xs font-semibold text-teal-950">
                      Name Your New Independent Alternative Project
                    </label>
                    <p className="mt-0.5 text-[11px] text-teal-800">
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
                        className="flex-1 rounded-md border border-teal-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setAltModalOpen(false)}
                        className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs text-stone-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={altSaving}
                        onClick={handleConfirmSaveAsAlternative}
                        className="rounded-md bg-teal-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50"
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
