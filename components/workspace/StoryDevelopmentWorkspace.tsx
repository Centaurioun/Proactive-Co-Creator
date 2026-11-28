import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import type { CreativeIdeaCard, CreativeSession } from '../../shared/creativeSessionTypes';
import type {
  DevelopmentLensFamily,
  DevelopmentPreservationPolicy,
  StoryDevelopmentSession,
  StoryDevelopmentVersion,
  WholeStoryExpansionSegmentPlan,
} from '../../shared/narrativeTypes';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes';
import {
  buildLocalCraftGuidanceVersion,
  buildUnifiedProposalFromDevelopmentVersion,
  createDevelopmentSession,
  createStudioSessionFromDevelopment,
  createWholeStoryExpansionPlan,
  DEVELOPMENT_LENS_CATALOG,
  executeRemoteStoryDevelopment,
} from '../../lib/narrative/development/storyDevelopmentEngine';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { listProjectCreativeLocks } from '../../lib/narrative/proposals/creativeLocks';
import {
  guardActionUnderReaderScope,
  type ReaderScopedProjection,
} from '../../lib/narrative/readerScope';
import type { WorkspaceDisclosureMode } from '../../lib/workspacePreference';

export interface PassageFocusAnchor {
  sectionId: string;
  startOffset: number;
  endOffset: number;
  excerpt: string;
}

interface StoryDevelopmentWorkspaceProps {
  project: CreativeProject;
  aiConfigured?: boolean;
  disclosureMode?: WorkspaceDisclosureMode;
  readerProjection?: ReaderScopedProjection;
  initialSectionId?: string;
  initialPassageSelection?: PassageFocusAnchor | null;
  onSaveDevelopmentSessions?: (sessions: StoryDevelopmentSession[]) => void;
  onReviewUnifiedProposal: (proposal: UnifiedProposal) => void;
  onOpenCreativeLocks: () => void;
  onOpenContextInspector?: () => void;
  onJumpToSection?: (sectionId: string) => void;
  onOpenInCreativeStudio?: (session: CreativeSession, card?: CreativeIdeaCard) => void;
  onResetReaderBoundary?: () => void;
}

const PRESERVATION_TOGGLES: ReadonlyArray<{
  key: keyof Pick<
    DevelopmentPreservationPolicy,
    | 'preservePlotBeats'
    | 'preserveCharacterMotives'
    | 'preserveEnding'
    | 'preserveTimeline'
    | 'preserveRelationships'
    | 'preservePov'
    | 'preserveVoice'
    | 'preserveGenreTone'
    | 'preserveWorldRules'
    | 'allowNewSubplots'
    | 'allowReorderEvents'
  >;
  label: string;
}> = [
  { key: 'preservePlotBeats', label: 'Preserve Plot Beats' },
  { key: 'preserveCharacterMotives', label: 'Preserve Character Motives' },
  { key: 'preserveEnding', label: 'Preserve Ending' },
  { key: 'preserveTimeline', label: 'Preserve Timeline' },
  { key: 'preserveRelationships', label: 'Preserve Relationships' },
  { key: 'preservePov', label: 'Preserve POV' },
  { key: 'preserveVoice', label: 'Preserve Voice' },
  { key: 'preserveGenreTone', label: 'Preserve Genre & Tone' },
  { key: 'preserveWorldRules', label: 'Preserve World Rules' },
  { key: 'allowNewSubplots', label: 'Allow New Subplots' },
  { key: 'allowReorderEvents', label: 'Allow Reorder Events' },
];

export const StoryDevelopmentWorkspace: React.FC<StoryDevelopmentWorkspaceProps> = ({
  project,
  aiConfigured = false,
  readerProjection,
  initialSectionId,
  initialPassageSelection = null,
  onSaveDevelopmentSessions,
  onReviewUnifiedProposal,
  onOpenCreativeLocks,
  onOpenContextInspector,
  onJumpToSection,
  onOpenInCreativeStudio,
  onResetReaderBoundary,
}) => {
  const sections = useMemo(
    () => (readerProjection ? readerProjection.permittedSections : manuscriptSections(project)),
    [project, readerProjection]
  );
  const entities = useMemo(
    () =>
      (readerProjection ? readerProjection.permittedEntities : project.snapshot.entities).filter(
        (e) => e.category !== 'scene' && !e.excluded
      ),
    [project.snapshot.entities, readerProjection]
  );

  const savedSessions = useMemo(
    () => project.narrative?.developmentSessions ?? [],
    [project.narrative?.developmentSessions]
  );

  const activeLocks = useMemo(() => listProjectCreativeLocks(project), [project]);
  const hardLocks = useMemo(
    () => activeLocks.filter((l) => l.active && l.hardness === 'hard-structural'),
    [activeLocks]
  );

  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    () => savedSessions[0]?.id ?? null
  );
  const [draftSession, setDraftSession] = useState<StoryDevelopmentSession>(() =>
    createDevelopmentSession(project, {
      lensFamily: 'scene-dialogue',
      subAction: 'rewrite-scene',
      scopeKind: initialPassageSelection ? 'passage' : sections.length > 0 ? 'scene' : 'whole-story',
      sectionIds: initialPassageSelection
        ? [initialPassageSelection.sectionId]
        : initialSectionId
          ? [initialSectionId]
          : sections[0]
            ? [sections[0].id]
            : [],
      passageSelection: initialPassageSelection ?? undefined,
    })
  );

  const activeSession = useMemo(
    () => savedSessions.find((s) => s.id === activeSessionId) ?? draftSession,
    [savedSessions, activeSessionId, draftSession]
  );

  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [newConstraintInput, setNewConstraintInput] = useState('');
  const [wholeStoryTargetWords, setWholeStoryTargetWords] = useState(6000);
  const [pendingMode, setPendingMode] = useState<'local' | 'ai' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const persistSessionUpdate = (updated: StoryDevelopmentSession) => {
    const withTime: StoryDevelopmentSession = {
      ...updated,
      updatedAt: new Date().toISOString(),
    };
    setDraftSession(withTime);
    setActiveSessionId(withTime.id);
    if (onSaveDevelopmentSessions) {
      const others = savedSessions.filter((s) => s.id !== withTime.id);
      onSaveDevelopmentSessions([withTime, ...others].slice(0, 30));
    }
  };

  const currentLensMeta = useMemo(
    () =>
      DEVELOPMENT_LENS_CATALOG.find((l) => l.id === activeSession.lensFamily) ??
      DEVELOPMENT_LENS_CATALOG[0],
    [activeSession.lensFamily]
  );

  const activeVersion: StoryDevelopmentVersion | undefined = useMemo(
    () =>
      activeSession.versions.find((v) => v.versionId === selectedVersionId) ??
      activeSession.versions[activeSession.versions.length - 1],
    [activeSession.versions, selectedVersionId]
  );

  const primarySection = useMemo(
    () => sections.find((s) => s.id === activeSession.sectionIds[0]) ?? sections[0],
    [sections, activeSession.sectionIds]
  );

  const wholeStoryGuard = useMemo(
    () =>
      readerProjection
        ? guardActionUnderReaderScope('full-story-develop', readerProjection.state)
        : { allowed: true },
    [readerProjection]
  );

  const handleSelectLensFamily = (family: DevelopmentLensFamily) => {
    const meta = DEVELOPMENT_LENS_CATALOG.find((l) => l.id === family) ?? DEVELOPMENT_LENS_CATALOG[0];
    setAiError(null);
    persistSessionUpdate({
      ...activeSession,
      lensFamily: family,
      subAction: meta.subActions[0].id,
      title: `${meta.label} · ${primarySection?.title || activeSession.scopeKind}`,
    });
  };

  const handleScopeChange = (scopeKind: StoryDevelopmentSession['scopeKind']) => {
    setAiError(null);
    const nextPlan: WholeStoryExpansionSegmentPlan[] =
      scopeKind === 'whole-story'
        ? activeSession.wholeStoryPlan.length > 0
          ? activeSession.wholeStoryPlan
          : createWholeStoryExpansionPlan(sections, wholeStoryTargetWords)
        : activeSession.wholeStoryPlan;

    persistSessionUpdate({
      ...activeSession,
      scopeKind,
      wholeStoryPlan: nextPlan,
    });
  };

  const handleCreateNewSession = () => {
    setAiError(null);
    const created = createDevelopmentSession(project, {
      lensFamily: activeSession.lensFamily,
      subAction: activeSession.subAction,
      scopeKind: initialPassageSelection ? 'passage' : primarySection ? 'scene' : 'whole-story',
      sectionIds: primarySection ? [primarySection.id] : [],
      passageSelection: initialPassageSelection ?? undefined,
    });
    setSelectedVersionId(null);
    persistSessionUpdate(created);
  };

  const handleRunLocalCraft = () => {
    setAiError(null);
    setPendingMode('local');
    try {
      const nextVersion = buildLocalCraftGuidanceVersion(project, activeSession, readerProjection);
      const updated: StoryDevelopmentSession = {
        ...activeSession,
        versions: [...activeSession.versions, nextVersion],
      };
      persistSessionUpdate(updated);
      setSelectedVersionId(nextVersion.versionId);
    } finally {
      setPendingMode(null);
    }
  };

  const handleRunRemoteAi = async (segmentOverride?: WholeStoryExpansionSegmentPlan) => {
    if (activeSession.scopeKind === 'whole-story' && !wholeStoryGuard.allowed) {
      setAiError(wholeStoryGuard.reason ?? 'Reader Boundary blocks whole-story development.');
      return;
    }
    setAiError(null);
    setPendingMode('ai');
    try {
      const targetSession = segmentOverride
        ? {
            ...activeSession,
            sectionIds:
              segmentOverride.sectionIds.length > 0
                ? segmentOverride.sectionIds
                : activeSession.sectionIds,
            customInstruction: `${activeSession.customInstruction ? `${activeSession.customInstruction} ` : ''}Segment Beat: ${segmentOverride.title} — ${segmentOverride.beatOutline} (Target ~${segmentOverride.targetWordCount} words)`.trim(),
          }
        : activeSession;

      const nextVersion = await executeRemoteStoryDevelopment({
        project,
        session: targetSession,
        projection: readerProjection,
        wholeStorySegmentTitle: segmentOverride?.title,
      });

      const nextWholePlan = segmentOverride
        ? activeSession.wholeStoryPlan.map((seg) =>
            seg.segmentIndex === segmentOverride.segmentIndex
              ? {
                  ...seg,
                  status: 'drafted' as const,
                  draftText: nextVersion.proposedProse,
                  actualWordCount: nextVersion.proposedProse.trim()
                    ? nextVersion.proposedProse.trim().split(/\s+/).length
                    : seg.actualWordCount,
                }
              : seg
          )
        : activeSession.wholeStoryPlan;

      const updated: StoryDevelopmentSession = {
        ...activeSession,
        wholeStoryPlan: nextWholePlan,
        versions: [...activeSession.versions, nextVersion],
      };
      persistSessionUpdate(updated);
      setSelectedVersionId(nextVersion.versionId);
    } catch (err) {
      // Strict D-14 fail-closed: surface actionable error directly; NEVER substitute fake local prose
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Story Development request failed. Check AI Settings and retry.'
      );
    } finally {
      setPendingMode(null);
    }
  };

  const handleEditVersionProse = (proseText: string) => {
    if (!activeVersion) return;
    const updatedVersions = activeSession.versions.map((v) =>
      v.versionId === activeVersion.versionId
        ? {
            ...v,
            proposedProse: proseText,
            editedByAuthor: true,
          }
        : v
    );
    persistSessionUpdate({
      ...activeSession,
      versions: updatedVersions,
    });
  };

  const compatibleHunkCount = activeVersion
    ? activeVersion.operations.filter((o) => o.compatible).length
    : 0;

  return (
    <section
      aria-label="Story Development workspace"
      data-testid="story-development-workspace"
      className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-pcc-canvas p-4 text-xs text-pcc-ink dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink space-y-4"
    >
      {/* Header */}
      <header className="pcc-canon-surface flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg font-bold tracking-tight">Story Development</h1>
            <span className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
              5 Craft Lenses · Preservation Policy · Bounded Hunk Review
            </span>
          </div>
          <p className="mt-0.5 text-xs text-pcc-muted dark:text-pcc-dark-muted">
            Develop passages, scenes, chapters, characters, or bounded whole-story plans against E3 Locks and stage validated hunks without unapproved edits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenContextInspector && (
            <button
              type="button"
              onClick={onOpenContextInspector}
              className="whitespace-nowrap rounded-lg border border-pcc-line bg-pcc-surface px-3 py-1.5 font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
            >
              Context Inspector
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCreativeLocks}
            className="whitespace-nowrap rounded-lg border border-amber-500/40 bg-amber-950/10 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-950/20 dark:text-amber-300"
          >
            Hard Locks ({hardLocks.length})
          </button>
          <button
            type="button"
            data-testid="story-dev-new-session-btn"
            onClick={handleCreateNewSession}
            className="whitespace-nowrap rounded-lg bg-pcc-action px-3 py-1.5 font-semibold text-white hover:bg-pcc-action-hover"
          >
            + New Dev Session
          </button>
        </div>
      </header>

      {/* Main 3-Zone Responsive Layout */}
      <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]">
        {/* Left Column: Persistent E2 Development Sessions + 5 Lens Families */}
        <aside className="space-y-4">
          <div className="pcc-canon-surface rounded-xl border p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-pcc-muted">
                5 Craft Lens Families
              </h2>
            </div>
            <div className="space-y-1.5" role="group" aria-label="Story development lens families">
              {DEVELOPMENT_LENS_CATALOG.map((fam) => {
                const isSelected = activeSession.lensFamily === fam.id;
                return (
                  <button
                    key={fam.id}
                    type="button"
                    data-testid={`story-dev-family-${fam.id}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectLensFamily(fam.id)}
                    className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-pcc-action bg-pcc-surface text-pcc-ink dark:border-blue-500 dark:bg-pcc-dark-surface'
                        : 'border-pcc-line bg-pcc-canvas text-pcc-muted hover:text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-canvas'
                    }`}
                  >
                    <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      {fam.label}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-pcc-muted dark:text-pcc-dark-muted">
                      {fam.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pcc-canon-surface rounded-xl border p-3.5 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-pcc-muted">
              Saved Dev Sessions ({savedSessions.length})
            </h2>
            {savedSessions.length === 0 ? (
              <p className="text-[11px] text-pcc-muted">
                Run local guidance or Live AI to save this session durably.
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto">
                {savedSessions.map((sess) => (
                  <button
                    key={sess.id}
                    type="button"
                    onClick={() => {
                      setActiveSessionId(sess.id);
                      setSelectedVersionId(
                        sess.versions[sess.versions.length - 1]?.versionId ?? null
                      );
                      setAiError(null);
                    }}
                    className={`w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      activeSession.id === sess.id
                        ? 'border-pcc-action bg-pcc-surface'
                        : 'border-pcc-line bg-pcc-canvas hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-canvas'
                    }`}
                  >
                    <div className="truncate font-semibold">{sess.title}</div>
                    <div className="text-[11px] text-pcc-muted tabular-nums">
                      {sess.scopeKind} · {sess.versions.length} ver · r{sess.baseRevision}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Center Column: Scope Selector, Subaction, Policy, Explicit Actions, Output */}
        <div className="min-w-0 space-y-4">
          <div className="pcc-canon-surface rounded-xl border p-4 space-y-4">
            {/* Subaction segmented picker inside selected lens family */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted">
                Sub-Action ({currentLensMeta.label})
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Craft sub-action">
                {currentLensMeta.subActions.map((sub) => {
                  const active = activeSession.subAction === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      data-testid={`story-dev-sub-${sub.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        persistSessionUpdate({
                          ...activeSession,
                          subAction: sub.id,
                        })
                      }
                      className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-pcc-action bg-pcc-action text-white'
                          : 'border-pcc-line bg-pcc-canvas text-pcc-ink hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink'
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-pcc-muted">
                {currentLensMeta.subActions.find((s) => s.id === activeSession.subAction)?.description}
              </p>
            </div>

            {/* Scope Selector */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                  Development Scope
                </label>
                <select
                  aria-label="Development scope kind"
                  data-testid="story-dev-scope-select"
                  value={activeSession.scopeKind}
                  onChange={(e) =>
                    handleScopeChange(e.target.value as StoryDevelopmentSession['scopeKind'])
                  }
                  className="mt-1 w-full rounded-md border border-pcc-line bg-pcc-canvas px-2.5 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="passage" disabled={!activeSession.passageExcerpt}>
                    Selected Passage {activeSession.passageExcerpt ? `(${activeSession.passageExcerpt.length} chars)` : '(Select prose in Write)'}
                  </option>
                  <option value="scene">Single Scene</option>
                  <option value="chapter">Chapter / Multi-Scene</option>
                  <option value="multi-scene">Multi-Scene Span</option>
                  <option value="entity" disabled={entities.length === 0}>Entity Arc</option>
                  <option value="whole-story">Whole-Story Bounded Plan</option>
                </select>
              </div>

              {activeSession.scopeKind === 'entity' ? (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                    Target Character / Entity
                  </label>
                  <select
                    aria-label="Target entity"
                    value={activeSession.entityId ?? entities[0]?.id ?? ''}
                    onChange={(e) =>
                      persistSessionUpdate({
                        ...activeSession,
                        entityId: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-md border border-pcc-line bg-pcc-canvas px-2.5 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  >
                    {entities.map((ent) => (
                      <option key={ent.id ?? ent.name} value={ent.id ?? ent.name}>
                        {ent.name} ({ent.category})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                    Target Scene / Section
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <select
                      aria-label="Target scene"
                      data-testid="story-dev-scene-select"
                      value={activeSession.sectionIds[0] ?? ''}
                      onChange={(e) =>
                        persistSessionUpdate({
                          ...activeSession,
                          sectionIds: e.target.value ? [e.target.value] : [],
                          passageExcerpt: undefined,
                          passageStartOffset: undefined,
                          passageEndOffset: undefined,
                        })
                      }
                      className="w-full rounded-md border border-pcc-line bg-pcc-canvas px-2.5 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                    >
                      {sections.length === 0 ? (
                        <option value="">No manuscript scenes yet</option>
                      ) : (
                        sections.map((s, idx) => (
                          <option key={s.id} value={s.id}>
                            #{idx + 1} · {s.title.trim() || `Scene ${idx + 1}`}
                          </option>
                        ))
                      )}
                    </select>
                    {primarySection && onJumpToSection && (
                      <button
                        type="button"
                        onClick={() => onJumpToSection(primarySection.id)}
                        className="shrink-0 whitespace-nowrap rounded-md border border-pcc-line px-2.5 py-1.5 font-medium hover:bg-pcc-surface dark:border-pcc-dark-line"
                      >
                        Open in Write
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {activeSession.scopeKind === 'whole-story' && !wholeStoryGuard.allowed && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/15 px-3 py-2 text-amber-900 dark:text-amber-200"
              >
                <span>{wholeStoryGuard.reason}</span>
                {onResetReaderBoundary && (
                  <button
                    type="button"
                    onClick={onResetReaderBoundary}
                    className="whitespace-nowrap rounded border border-amber-500/50 bg-pcc-surface px-2.5 py-1 text-[11px] font-semibold"
                  >
                    Switch to Author Mode
                  </button>
                )}
              </div>
            )}

            {/* Whole-Story Bounded Segment Planner */}
            {activeSession.scopeKind === 'whole-story' && (
              <div
                data-testid="whole-story-planner-panel"
                className="rounded-xl border border-pcc-line bg-pcc-canvas p-3.5 space-y-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">Whole-Story Bounded Expansion Plan</div>
                    <div className="text-[11px] text-pcc-muted">
                      Explicitly partitions beats &amp; word targets into bounded segments before any prose call.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px]">
                      <span>Target Words:</span>
                      <input
                        type="number"
                        min={1000}
                        max={120000}
                        step={500}
                        value={wholeStoryTargetWords}
                        onChange={(e) => setWholeStoryTargetWords(Math.max(1000, Number(e.target.value) || 6000))}
                        className="w-20 rounded border border-pcc-line bg-pcc-surface px-1.5 py-0.5 font-mono tabular-nums dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        persistSessionUpdate({
                          ...activeSession,
                          wholeStoryPlan: createWholeStoryExpansionPlan(sections, wholeStoryTargetWords),
                        })
                      }
                      className="whitespace-nowrap rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-semibold hover:bg-pcc-canvas dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      Rebuild Plan
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {activeSession.wholeStoryPlan.map((seg) => (
                    <div
                      key={seg.segmentIndex}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-surface px-3 py-2 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">
                          Segment {seg.segmentIndex + 1}: {seg.title}{' '}
                          <span className="font-mono text-[11px] tabular-nums text-pcc-muted">
                            ({seg.actualWordCount} / {seg.targetWordCount} words · {seg.status})
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-pcc-muted">{seg.beatOutline}</div>
                      </div>
                      <button
                        type="button"
                        disabled={!aiConfigured || pendingMode !== null || !wholeStoryGuard.allowed}
                        onClick={() => void handleRunRemoteAi(seg)}
                        className="whitespace-nowrap rounded bg-pcc-action px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-pcc-action-hover disabled:opacity-45"
                      >
                        Draft Segment {seg.segmentIndex + 1} (AI)
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Specific Craft Goal */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                Specific Craft Instruction
              </label>
              <textarea
                data-testid="story-dev-instruction-input"
                rows={2}
                value={activeSession.customInstruction}
                onChange={(e) =>
                  persistSessionUpdate({
                    ...activeSession,
                    customInstruction: e.target.value,
                  })
                }
                placeholder="e.g. Tighten dialogue subtext and preserve the lantern clue verbatim..."
                className="mt-1 w-full rounded-md border border-pcc-line bg-pcc-canvas px-2.5 py-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
            </div>

            {/* Editable Preservation Policy */}
            <details open className="rounded-xl border border-pcc-line bg-pcc-canvas p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
              <summary className="cursor-pointer font-semibold">
                Preservation Policy (Editable Craft Constraints · Distinct from Tier-1 Hard Locks)
              </summary>
              <div className="mt-2.5 space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {PRESERVATION_TOGGLES.map((item) => (
                    <label key={item.key} className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={Boolean(activeSession.preservationPolicy[item.key])}
                        onChange={(e) =>
                          persistSessionUpdate({
                            ...activeSession,
                            preservationPolicy: {
                              ...activeSession.preservationPolicy,
                              [item.key]: e.target.checked,
                            },
                          })
                        }
                        className="h-3.5 w-3.5 rounded"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-semibold">Target Length:</span>
                    <select
                      value={activeSession.preservationPolicy.targetLengthRange}
                      onChange={(e) =>
                        persistSessionUpdate({
                          ...activeSession,
                          preservationPolicy: {
                            ...activeSession.preservationPolicy,
                            targetLengthRange: e.target.value as DevelopmentPreservationPolicy['targetLengthRange'],
                          },
                        })
                      }
                      className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      <option value="tighter">Tighter / More Compressed</option>
                      <option value="match">Match Current Length</option>
                      <option value="expanded">Expanded / Deeper Detail</option>
                      <option value="chapter-target">Bounded Chapter Target</option>
                    </select>
                  </label>

                  <div className="flex flex-1 items-center gap-1.5 min-w-[200px]">
                    <input
                      type="text"
                      value={newConstraintInput}
                      onChange={(e) => setNewConstraintInput(e.target.value)}
                      placeholder="Add custom preservation rule..."
                      className="flex-1 rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    />
                    <button
                      type="button"
                      disabled={!newConstraintInput.trim()}
                      onClick={() => {
                        const val = newConstraintInput.trim();
                        if (!val) return;
                        setNewConstraintInput('');
                        persistSessionUpdate({
                          ...activeSession,
                          preservationPolicy: {
                            ...activeSession.preservationPolicy,
                            customConstraints: [
                              ...activeSession.preservationPolicy.customConstraints,
                              val,
                            ],
                          },
                        });
                      }}
                      className="whitespace-nowrap rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-semibold disabled:opacity-45 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      Add Rule
                    </button>
                  </div>
                </div>

                {activeSession.preservationPolicy.customConstraints.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {activeSession.preservationPolicy.customConstraints.map((rule, idx) => (
                      <span
                        key={`${rule}_${idx}`}
                        className="inline-flex items-center gap-1 rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      >
                        <span>{rule}</span>
                        <button
                          type="button"
                          aria-label={`Remove rule ${rule}`}
                          onClick={() =>
                            persistSessionUpdate({
                              ...activeSession,
                              preservationPolicy: {
                                ...activeSession.preservationPolicy,
                                customConstraints: activeSession.preservationPolicy.customConstraints.filter(
                                  (_, i) => i !== idx
                                ),
                              },
                            })
                          }
                          className="text-pcc-muted hover:text-rose-600"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </details>

            {/* Explicit Dual Action Buttons: Local Guidance vs Live AI (D-14) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="story-dev-run-local-btn"
                  disabled={pendingMode !== null}
                  onClick={handleRunLocalCraft}
                  className="whitespace-nowrap rounded-lg border border-pcc-line bg-pcc-surface px-3.5 py-2 font-semibold hover:bg-pcc-canvas disabled:opacity-45 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                >
                  {pendingMode === 'local' ? 'Inspecting…' : 'Run Local Craft Guidance'}
                </button>
                <button
                  type="button"
                  data-testid="story-dev-run-ai-btn"
                  disabled={
                    pendingMode !== null ||
                    !aiConfigured ||
                    (activeSession.scopeKind === 'whole-story' && !wholeStoryGuard.allowed)
                  }
                  onClick={() => void handleRunRemoteAi()}
                  className="whitespace-nowrap rounded-lg bg-pcc-action px-3.5 py-2 font-semibold text-white hover:bg-pcc-action-hover disabled:opacity-45"
                >
                  {pendingMode === 'ai' ? 'Generating Draft…' : 'Generate with Live AI'}
                </button>
              </div>
              {!aiConfigured && (
                <span className="text-[11px] text-pcc-muted">
                  AI provider not configured — Local Craft Guidance works offline without synthetic prose.
                </span>
              )}
            </div>

            {aiError && (
              <div
                role="alert"
                data-testid="story-dev-ai-error-banner"
                className="rounded-lg border border-rose-500/40 bg-rose-950/15 p-3 text-rose-800 dark:text-rose-200"
              >
                <div className="font-semibold">Live AI Story Development Failed (D-14)</div>
                <p className="mt-0.5 text-[11px]">{aiError}</p>
              </div>
            )}
          </div>

          {/* Version Output, Compare & Validated Hunk Review */}
          {activeVersion && (
            <div
              data-testid="story-dev-version-card"
              className="pcc-draft-surface rounded-xl border p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm">
                    Version v{activeVersion.versionNumber} · {activeVersion.providerLabel}
                  </span>
                  <span className="text-[11px] text-pcc-muted">
                    {activeVersion.executionKind === 'local-guidance'
                      ? 'Local Craft Checklist (Prose unchanged)'
                      : 'AI-Assisted Draft'}
                    {activeVersion.editedByAuthor ? ' · Edited by author' : ''}
                  </span>
                </div>

                {activeSession.versions.length > 1 && (
                  <select
                    aria-label="Compare development versions"
                    value={activeVersion.versionId}
                    onChange={(e) => setSelectedVersionId(e.target.value)}
                    className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                  >
                    {activeSession.versions.map((v) => (
                      <option key={v.versionId} value={v.versionId}>
                        v{v.versionNumber} ({v.executionKind} · {v.subAction})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Craft Advice & Hypotheses */}
              <div className="rounded-lg border border-pcc-line bg-pcc-canvas p-3 space-y-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted">
                  Craft Advice &amp; Framing
                </div>
                <div className="whitespace-pre-wrap text-xs">{activeVersion.craftAdvice}</div>
                {activeVersion.hypotheses.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-[11px] text-pcc-muted space-y-0.5">
                    {activeVersion.hypotheses.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
                <div className="pt-1 text-[11px] text-pcc-muted">{activeVersion.coverageNote}</div>
              </div>

              {/* Before vs Editable Draft Prose */}
              {(activeVersion.beforeSnapshotExcerpt || activeVersion.proposedProse) && (
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-pcc-line bg-pcc-canvas p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                      Before Snapshot (Read-Only)
                    </div>
                    <div className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-wrap font-serif text-xs">
                      {activeVersion.beforeSnapshotExcerpt || '(Empty section)'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                      Proposed Prose Draft (Editable Before E3)
                    </div>
                    {activeVersion.executionKind === 'local-guidance' && !activeVersion.proposedProse ? (
                      <p className="mt-2 text-[11px] text-pcc-muted">
                        Local heuristic mode intentionally leaves Proposed Prose empty so prompt instructions are never injected into manuscript text. Use Live AI or type directly below.
                      </p>
                    ) : null}
                    <textarea
                      rows={6}
                      data-testid="story-dev-editable-prose"
                      value={activeVersion.proposedProse}
                      onChange={(e) => handleEditVersionProse(e.target.value)}
                      placeholder="Author draft or AI-proposed prose..."
                      className="mt-1.5 w-full rounded border border-pcc-line bg-pcc-canvas p-2 font-serif text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                    />
                  </div>
                </div>
              )}

              {/* Validated Hunks (`replace | insert | delete | model`) */}
              {activeVersion.operations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted">
                    Validated Operation Hunks ({compatibleHunkCount}/{activeVersion.operations.length} compatible)
                  </div>
                  {activeVersion.operations.map((op) => (
                    <div
                      key={op.id}
                      data-testid={`story-dev-hunk-${op.kind}`}
                      className="rounded-lg border border-pcc-line bg-pcc-surface p-2.5 space-y-1 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-bold uppercase">
                          {op.kind} · {op.sectionTitle || op.targetEntityName || 'Target'}
                          {op.startOffset !== undefined && op.endOffset !== undefined
                            ? ` [${op.startOffset}..${op.endOffset}]`
                            : ''}
                        </span>
                        <span
                          className={`font-semibold ${
                            op.compatible ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {op.compatible ? 'Compatible with E3' : 'Draft Review Needed'}
                        </span>
                      </div>
                      {op.incompatibilityReason && (
                        <p className="text-[11px] text-amber-800 dark:text-amber-300">
                          {op.incompatibilityReason}
                        </p>
                      )}
                      {op.beforeText && (
                        <div className="text-[11px] text-pcc-muted line-through">
                          {op.beforeText.slice(0, 180)}
                        </div>
                      )}
                      <div className="font-serif text-xs whitespace-pre-wrap">
                        {op.afterText}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="story-dev-open-e3-btn"
                  disabled={compatibleHunkCount === 0}
                  onClick={() => {
                    const proposal = buildUnifiedProposalFromDevelopmentVersion(
                      project,
                      activeSession,
                      activeVersion
                    );
                    if (proposal) onReviewUnifiedProposal(proposal);
                  }}
                  className="whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-2 font-bold text-white hover:bg-emerald-500 disabled:opacity-45"
                >
                  Stage {compatibleHunkCount} Compatible Hunk(s) in E3 →
                </button>
                {onOpenInCreativeStudio && (
                  <button
                    type="button"
                    data-testid="story-dev-send-to-studio-btn"
                    onClick={() => {
                      const studioSess = createStudioSessionFromDevelopment(
                        project,
                        activeSession,
                        activeVersion
                      );
                      onOpenInCreativeStudio(studioSess);
                    }}
                    className="whitespace-nowrap rounded-lg border border-pcc-line bg-pcc-surface px-3.5 py-2 font-semibold hover:bg-pcc-canvas dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                  >
                    Send to Creative Studio
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Canonical Source Reference + Hard Structural Locks */}
        <aside className="space-y-3">
          {activeSession.passageExcerpt ? (
            <div className="pcc-reference-surface rounded-xl border p-3.5 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-evidence-ink dark:text-emerald-300">
                Selected Passage Reference ([{activeSession.passageStartOffset ?? 0}..{activeSession.passageEndOffset ?? 0}])
              </div>
              <div className="max-h-56 overflow-y-auto whitespace-pre-wrap font-serif text-xs leading-relaxed">
                {activeSession.passageExcerpt}
              </div>
            </div>
          ) : primarySection ? (
            <div className="pcc-reference-surface rounded-xl border p-3.5 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-evidence-ink dark:text-emerald-300">
                Canonical Scene Reference (Read-Only)
              </div>
              <div className="font-semibold">{primarySection.title || 'Untitled Scene'}</div>
              <div className="max-h-60 overflow-y-auto whitespace-pre-wrap font-serif text-xs leading-relaxed text-pcc-muted">
                {primarySection.text || '(Empty scene)'}
              </div>
            </div>
          ) : null}

          <div className="pcc-canon-surface rounded-xl border p-3.5 space-y-2">
            <div className="font-bold">Active Tier-1 Hard Locks ({hardLocks.length})</div>
            {hardLocks.length === 0 ? (
              <p className="text-[11px] text-pcc-muted">
                No Tier-1 Hard Structural Locks enabled. Only editable Preservation Policy constraints apply.
              </p>
            ) : (
              <ul className="space-y-1 text-[11px]">
                {hardLocks.slice(0, 8).map((lock) => (
                  <li key={lock.id} className="rounded border border-amber-500/30 bg-amber-950/10 px-2 py-1">
                    <strong>{lock.targetLabel}</strong>: {lock.ruleText}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
};
