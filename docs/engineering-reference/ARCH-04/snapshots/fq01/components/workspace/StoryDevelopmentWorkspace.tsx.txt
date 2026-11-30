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
  buildCombinedWholeStoryPreview,
  buildLocalCraftGuidanceVersion,
  buildUnifiedProposalFromDevelopmentVersion,
  buildUnifiedProposalFromWholeStorySegments,
  createDevelopmentSession,
  createStudioSessionFromDevelopment,
  createWholeStoryExpansionPlan,
  DEVELOPMENT_LENS_CATALOG,
  executeRemoteStoryDevelopment,
  getWholeStorySessionStalenessReason,
  listManuscriptChapterGroups,
  resolveChapterConstituentSectionIds,
  resolveDevelopmentScopeSections,
  synchronizeDevelopmentVersionProseAndHunks,
  updateDevelopmentVersionHunk,
  updateWholeStoryExpansionSegment,
} from '../../lib/narrative/development/storyDevelopmentEngine';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { listProjectCreativeLocks } from '../../lib/narrative/proposals/creativeLocks';
import {
  guardActionUnderReaderScope,
  type ReaderScopedProjection,
} from '../../lib/narrative/readerScope';
import type { WorkspaceDisclosureMode } from '../../lib/workspacePreference';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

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
  const chapterGroups = useMemo(() => listManuscriptChapterGroups(sections), [sections]);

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
  const wholeStorySessionStalenessReason = useMemo(
    () => getWholeStorySessionStalenessReason(project, activeSession),
    [project, activeSession]
  );
  const [wholeStoryStageMessage, setWholeStoryStageMessage] = useState<string | null>(null);

  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [newConstraintInput, setNewConstraintInput] = useState('');
  const [wholeStoryTargetWords, setWholeStoryTargetWords] = useState(6000);
  const [scopeBatchIndex, setScopeBatchIndex] = useState(0);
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
      // Preserve all saved author development sessions without silent truncation
      onSaveDevelopmentSessions([withTime, ...others]);
    }
  };

  const updateActiveSegment = (
    segmentIndex: number,
    patch: Partial<Pick<WholeStoryExpansionSegmentPlan, 'title' | 'beatOutline' | 'targetWordCount' | 'sectionIds' | 'draftText' | 'status'>>
  ) => {
    persistSessionUpdate({
      ...activeSession,
      wholeStoryPlan: updateWholeStoryExpansionSegment(
        activeSession.wholeStoryPlan,
        segmentIndex,
        patch
      ),
    });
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

  const scopedSections = useMemo(
    () => resolveDevelopmentScopeSections(project, activeSession, readerProjection),
    [project, activeSession, readerProjection]
  );

  const primarySection = useMemo(
    () =>
      scopedSections[0] ??
      sections.find((s) => s.id === activeSession.sectionIds[0]) ??
      sections[0],
    [scopedSections, sections, activeSession.sectionIds]
  );

  const combinedExpansionPreview = useMemo(
    () =>
      buildCombinedWholeStoryPreview(
        scopedSections.length ? scopedSections : sections,
        activeSession.wholeStoryPlan ?? []
      ),
    [scopedSections, sections, activeSession.wholeStoryPlan]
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
    setScopeBatchIndex(0);

    let nextChapterId = activeSession.chapterId;
    let nextChapterIds = activeSession.chapterIds ?? [];
    let nextSectionIds = activeSession.sectionIds;

    if (scopeKind === 'chapter') {
      const chosenChapter = nextChapterId || chapterGroups[0]?.chapterId;
      nextChapterId = chosenChapter;
      nextChapterIds = chosenChapter ? [chosenChapter] : [];
      nextSectionIds = chosenChapter
        ? resolveChapterConstituentSectionIds(sections, [chosenChapter])
        : [];
    } else if (scopeKind === 'multi-chapter') {
      const chosenChapters =
        nextChapterIds.length > 0
          ? nextChapterIds
          : chapterGroups.slice(0, 2).map((g) => g.chapterId);
      nextChapterIds = chosenChapters;
      nextChapterId = chosenChapters[0];
      nextSectionIds = resolveChapterConstituentSectionIds(sections, chosenChapters);
    } else if (scopeKind === 'multi-scene') {
      if (nextSectionIds.length === 0 && sections.length > 0) {
        nextSectionIds = sections.slice(0, Math.min(2, sections.length)).map((s) => s.id);
      }
    } else if (scopeKind === 'scene') {
      if (nextSectionIds.length === 0 && sections[0]) {
        nextSectionIds = [sections[0].id];
      } else if (nextSectionIds.length > 1) {
        nextSectionIds = [nextSectionIds[0]];
      }
    }

    const planTargetSections =
      scopeKind === 'multi-chapter' && nextSectionIds.length > 0
        ? sections.filter((s) => nextSectionIds.includes(s.id))
        : sections;

    const nextPlan: WholeStoryExpansionSegmentPlan[] =
      scopeKind === 'whole-story' || scopeKind === 'multi-chapter'
        ? activeSession.wholeStoryPlan.length > 0
          ? activeSession.wholeStoryPlan
          : createWholeStoryExpansionPlan(planTargetSections, wholeStoryTargetWords)
        : activeSession.wholeStoryPlan;

    persistSessionUpdate({
      ...activeSession,
      scopeKind,
      chapterId: nextChapterId,
      chapterIds: nextChapterIds,
      sectionIds: nextSectionIds,
      wholeStoryPlan: nextPlan,
    });
  };

  const handleToggleMultiScene = (sectionId: string) => {
    const exists = activeSession.sectionIds.includes(sectionId);
    const nextIds = exists
      ? activeSession.sectionIds.filter((id) => id !== sectionId)
      : [...activeSession.sectionIds, sectionId];
    persistSessionUpdate({
      ...activeSession,
      sectionIds: nextIds,
    });
  };

  const handleMoveMultiScene = (sectionId: string, direction: -1 | 1) => {
    const idx = activeSession.sectionIds.indexOf(sectionId);
    if (idx < 0) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= activeSession.sectionIds.length) return;
    const nextIds = [...activeSession.sectionIds];
    const [moved] = nextIds.splice(idx, 1);
    nextIds.splice(targetIdx, 0, moved);
    persistSessionUpdate({
      ...activeSession,
      sectionIds: nextIds,
    });
  };

  const handleToggleMultiChapter = (chapterId: string) => {
    const currentChapters = activeSession.chapterIds ?? [];
    const exists = currentChapters.includes(chapterId);
    const nextChapterIds = exists
      ? currentChapters.filter((id) => id !== chapterId)
      : [...currentChapters, chapterId];
    const nextSectionIds = resolveChapterConstituentSectionIds(sections, nextChapterIds);
    persistSessionUpdate({
      ...activeSession,
      chapterId: nextChapterIds[0],
      chapterIds: nextChapterIds,
      sectionIds: nextSectionIds,
    });
  };

  const handleMoveMultiChapter = (chapterId: string, direction: -1 | 1) => {
    const currentChapters = [...(activeSession.chapterIds ?? [])];
    const idx = currentChapters.indexOf(chapterId);
    if (idx < 0) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= currentChapters.length) return;
    const [moved] = currentChapters.splice(idx, 1);
    currentChapters.splice(targetIdx, 0, moved);
    const nextSectionIds = resolveChapterConstituentSectionIds(sections, currentChapters);
    persistSessionUpdate({
      ...activeSession,
      chapterId: currentChapters[0],
      chapterIds: currentChapters,
      sectionIds: nextSectionIds,
    });
  };

  const handleCreateNewSession = () => {
    setAiError(null);
    setWholeStoryStageMessage(null);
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
    if (
      (activeSession.scopeKind === 'whole-story' || activeSession.scopeKind === 'multi-chapter') &&
      !wholeStoryGuard.allowed
    ) {
      setAiError(wholeStoryGuard.reason ?? 'Reader Boundary blocks whole-story development.');
      return;
    }
    setAiError(null);
    setPendingMode('ai');
    try {
      const targetSession: StoryDevelopmentSession = segmentOverride
        ? {
            ...activeSession,
            scopeKind:
              segmentOverride.sectionIds.length > 1
                ? 'multi-scene'
                : segmentOverride.sectionIds.length === 1
                  ? 'scene'
                  : activeSession.scopeKind,
            sectionIds:
              segmentOverride.sectionIds.length > 0
                ? segmentOverride.sectionIds
                : activeSession.sectionIds,
            preservationPolicy: {
              ...activeSession.preservationPolicy,
              targetWordCount: segmentOverride.targetWordCount,
            },
            customInstruction: `${activeSession.customInstruction ? `${activeSession.customInstruction} ` : ''}Segment Beat: ${segmentOverride.title} — ${segmentOverride.beatOutline} (Target ~${segmentOverride.targetWordCount} words)`.trim(),
          }
        : activeSession;

      const nextVersion = await executeRemoteStoryDevelopment({
        project,
        session: targetSession,
        projection: readerProjection,
        wholeStorySegmentTitle: segmentOverride?.title,
        scopeBatchIndex,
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
    const syncedVersion = synchronizeDevelopmentVersionProseAndHunks(
      project,
      activeSession,
      activeVersion,
      proseText
    );
    const updatedVersions = activeSession.versions.map((v) =>
      v.versionId === activeVersion.versionId ? syncedVersion : v
    );
    persistSessionUpdate({
      ...activeSession,
      versions: updatedVersions,
    });
  };

  const handleUpdateHunk = (
    hunkId: string,
    patch: { selected?: boolean; afterText?: string; rationale?: string }
  ) => {
    if (!activeVersion) return;
    const updatedVersion = updateDevelopmentVersionHunk(
      project,
      activeSession,
      activeVersion,
      hunkId,
      patch
    );
    const updatedVersions = activeSession.versions.map((v) =>
      v.versionId === activeVersion.versionId ? updatedVersion : v
    );
    persistSessionUpdate({
      ...activeSession,
      versions: updatedVersions,
    });
  };

  const compatibleHunkCount = activeVersion
    ? activeVersion.operations.filter((o) => o.compatible).length
    : 0;
  const selectedCompatibleHunkCount = activeVersion
    ? activeVersion.operations.filter((o) => o.compatible && o.selected !== false).length
    : 0;

  return (
    <section
      aria-label="Story Development workspace"
      data-testid="story-development-workspace"
      className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-pcc-canvas p-4 text-xs text-pcc-ink dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink space-y-4"
    >
      {/* Header */}
      <header className="pcc-canon-surface flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg font-bold tracking-tight">Story Development</h1>
            <span className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
              5 Craft Lenses · Multi-Scope Expansion · Bounded Hunk Review
            </span>
          </div>
          <p className="mt-0.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
            Develop passages, scenes, ordered multi-scene spans, chapters, multi-chapter arcs, characters, or bounded whole-story plans against E3 Locks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenContextInspector && (
            <button
              type="button"
              onClick={onOpenContextInspector}
              className={ATELIER_BTN_SECONDARY}
            >
              Context Inspector
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCreativeLocks}
            className="inline-flex min-h-9 items-center whitespace-nowrap rounded-md border border-pcc-stale-ink/40 bg-pcc-stale/60 px-3 py-1.5 font-semibold text-pcc-stale-ink transition-colors hover:bg-pcc-stale dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale/45 dark:text-pcc-dark-stale-ink"
          >
            Hard Locks ({hardLocks.length})
          </button>
          <button
            type="button"
            data-testid="story-dev-new-session-btn"
            onClick={handleCreateNewSession}
            className={ATELIER_BTN_PRIMARY}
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
                        ? 'border-pcc-action bg-pcc-surface text-pcc-ink ring-1 ring-pcc-action/30 dark:border-pcc-dark-action dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:ring-pcc-dark-action/30'
                        : 'border-pcc-line bg-pcc-mat/70 text-pcc-secondary hover:bg-pcc-surface hover:text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-mat/70 dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-surface dark:hover:text-pcc-dark-ink'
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

          <div className="pcc-canon-surface rounded-xl p-3.5 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
              Saved Dev Sessions ({savedSessions.length})
            </h2>
            {savedSessions.length === 0 ? (
              <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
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
                        ? 'border-pcc-action bg-pcc-surface dark:border-pcc-dark-action dark:bg-pcc-dark-surface'
                        : 'border-pcc-line bg-pcc-mat/60 hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-mat/60 dark:hover:bg-pcc-dark-surface'
                    }`}
                  >
                    <div className="truncate font-semibold">{sess.title}</div>
                    <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted tabular-nums">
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
          <div className="pcc-canon-surface rounded-xl p-4 space-y-4">
            {/* Subaction segmented picker inside selected lens family */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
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
                          ? 'border-pcc-action bg-pcc-action text-pcc-action-contrast dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                          : 'border-pcc-line bg-pcc-mat text-pcc-ink hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-surface'
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                {currentLensMeta.subActions.find((s) => s.id === activeSession.subAction)?.description}
              </p>
            </div>

            {/* Scope Selector */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                  Development Scope
                </label>
                <select
                  aria-label="Development scope kind"
                  data-testid="story-dev-scope-select"
                  value={activeSession.scopeKind}
                  onChange={(e) =>
                    handleScopeChange(e.target.value as StoryDevelopmentSession['scopeKind'])
                  }
                  className={`${ATELIER_SELECT} mt-1 w-full`}
                >
                  <option value="passage" disabled={!activeSession.passageExcerpt}>
                    Selected Passage {activeSession.passageExcerpt ? `(${activeSession.passageExcerpt.length} chars)` : '(Select prose in Write)'}
                  </option>
                  <option value="scene">Single Scene</option>
                  <option value="multi-scene">Multi-Scene Span (Ordered)</option>
                  <option value="chapter">Single Chapter</option>
                  <option value="multi-chapter">Multi-Chapter Arc (Ordered)</option>
                  <option value="entity" disabled={entities.length === 0}>Entity Arc</option>
                  <option value="whole-story">Whole-Story Bounded Plan</option>
                </select>
              </div>

              {activeSession.scopeKind === 'entity' ? (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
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
                    className={`${ATELIER_SELECT} mt-1 w-full`}
                  >
                    {entities.map((ent) => (
                      <option key={ent.id ?? ent.name} value={ent.id ?? ent.name}>
                        {ent.name} ({ent.category})
                      </option>
                    ))}
                  </select>
                </div>
              ) : activeSession.scopeKind === 'chapter' ? (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                    Target Chapter ({scopedSections.length} constituent scene{scopedSections.length === 1 ? '' : 's'})
                  </label>
                  <select
                    aria-label="Target chapter"
                    data-testid="story-dev-chapter-select"
                    value={activeSession.chapterId ?? chapterGroups[0]?.chapterId ?? ''}
                    onChange={(e) => {
                      const chosenChapter = e.target.value;
                      const constituentIds = chosenChapter
                        ? resolveChapterConstituentSectionIds(sections, [chosenChapter])
                        : [];
                      persistSessionUpdate({
                        ...activeSession,
                        chapterId: chosenChapter,
                        chapterIds: chosenChapter ? [chosenChapter] : [],
                        sectionIds: constituentIds,
                      });
                    }}
                    className={`${ATELIER_SELECT} mt-1 w-full`}
                  >
                    {chapterGroups.length === 0 ? (
                      <option value="">No chapters available</option>
                    ) : (
                      chapterGroups.map((ch) => (
                        <option key={ch.chapterId} value={ch.chapterId}>
                          {ch.title} ({ch.sectionIds.length} scene{ch.sectionIds.length === 1 ? '' : 's'} · {ch.totalWords} words)
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : activeSession.scopeKind === 'scene' || activeSession.scopeKind === 'passage' ? (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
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
                      className={`${ATELIER_SELECT} w-full`}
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
                        className={ATELIER_BTN_SECONDARY}
                      >
                        Open in Write
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                    Scoped Sections Summary
                  </label>
                  <div className="mt-1 rounded-lg border border-pcc-line bg-pcc-canvas px-2.5 py-2 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                    <span className="font-semibold">{scopedSections.length}</span> constituent scene(s) selected in scope ·{' '}
                    <span className="font-mono tabular-nums">
                      {scopedSections.reduce(
                        (sum, s) => sum + (s.text.trim() ? s.text.trim().split(/\s+/).length : 0),
                        0
                      )}{' '}
                      words
                    </span>
                    {scopedSections.length > 6 && (
                      <span className="ml-2 inline-flex items-center gap-1">
                        · Batch Window:
                        <select
                          aria-label="Multi-section batch window"
                          value={scopeBatchIndex}
                          onChange={(e) => setScopeBatchIndex(Number(e.target.value) || 0)}
                          className="rounded border border-pcc-line bg-pcc-surface px-1 py-0.5 text-[10px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                        >
                          {Array.from({ length: Math.ceil(scopedSections.length / 6) }).map(
                            (_, bIdx) => (
                              <option key={bIdx} value={bIdx}>
                                Batch {bIdx + 1} (Scenes {bIdx * 6 + 1}–{Math.min(scopedSections.length, (bIdx + 1) * 6)})
                              </option>
                            )
                          )}
                        </select>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Multi-Scene Ordered Selector */}
            {activeSession.scopeKind === 'multi-scene' && (
              <div
                data-testid="story-dev-multi-scene-selector"
                className="rounded-xl border border-pcc-line bg-pcc-canvas p-3 space-y-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted">
                    Ordered Multi-Scene Selection ({activeSession.sectionIds.length} selected)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        persistSessionUpdate({
                          ...activeSession,
                          sectionIds: sections.map((s) => s.id),
                        })
                      }
                      className="rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 text-[10px] font-semibold hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      Select All Scenes
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        persistSessionUpdate({
                          ...activeSession,
                          sectionIds: [],
                        })
                      }
                      className="rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 text-[10px] font-semibold hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto grid gap-1.5 sm:grid-cols-2">
                  {sections.map((sec, idx) => {
                    const orderIdx = activeSession.sectionIds.indexOf(sec.id);
                    const checked = orderIdx >= 0;
                    return (
                      <div
                        key={sec.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                          checked
                            ? 'border-pcc-action bg-pcc-surface dark:border-pcc-dark-action dark:bg-pcc-dark-surface'
                            : 'border-pcc-line bg-pcc-mat/50 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/50'
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleMultiScene(sec.id)}
                            className="h-3.5 w-3.5 rounded"
                          />
                          <span className="truncate">
                            {checked ? `[#${orderIdx + 1}] ` : ''}
                            {sec.title.trim() || `Scene ${idx + 1}`}
                          </span>
                        </label>
                        {checked && (
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={`Move ${sec.title} earlier`}
                              disabled={orderIdx === 0}
                              onClick={() => handleMoveMultiScene(sec.id, -1)}
                              className="rounded border border-pcc-line px-1 py-0.5 text-[10px] disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${sec.title} later`}
                              disabled={orderIdx === activeSession.sectionIds.length - 1}
                              onClick={() => handleMoveMultiScene(sec.id, 1)}
                              className="rounded border border-pcc-line px-1 py-0.5 text-[10px] disabled:opacity-40"
                            >
                              ↓
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Multi-Chapter Ordered Selector */}
            {activeSession.scopeKind === 'multi-chapter' && (
              <div
                data-testid="story-dev-multi-chapter-selector"
                className="rounded-xl border border-pcc-line bg-pcc-canvas p-3 space-y-2 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted">
                    Ordered Multi-Chapter Selection ({(activeSession.chapterIds ?? []).length} chapters · {scopedSections.length} scenes)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const allChapterIds = chapterGroups.map((g) => g.chapterId);
                        persistSessionUpdate({
                          ...activeSession,
                          chapterId: allChapterIds[0],
                          chapterIds: allChapterIds,
                          sectionIds: resolveChapterConstituentSectionIds(sections, allChapterIds),
                        });
                      }}
                      className="rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 text-[10px] font-semibold hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      Select All Chapters
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        persistSessionUpdate({
                          ...activeSession,
                          chapterId: undefined,
                          chapterIds: [],
                          sectionIds: [],
                        })
                      }
                      className="rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 text-[10px] font-semibold hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto grid gap-1.5 sm:grid-cols-2">
                  {chapterGroups.map((ch) => {
                    const currentChapters = activeSession.chapterIds ?? [];
                    const orderIdx = currentChapters.indexOf(ch.chapterId);
                    const checked = orderIdx >= 0;
                    return (
                      <div
                        key={ch.chapterId}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                          checked
                            ? 'border-pcc-action bg-pcc-surface dark:border-pcc-dark-action dark:bg-pcc-dark-surface'
                            : 'border-pcc-line bg-pcc-mat/50 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/50'
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleMultiChapter(ch.chapterId)}
                            className="h-3.5 w-3.5 rounded"
                          />
                          <span className="truncate">
                            {checked ? `[#${orderIdx + 1}] ` : ''}
                            {ch.title} ({ch.sectionIds.length} scenes · {ch.totalWords}w)
                          </span>
                        </label>
                        {checked && (
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={`Move ${ch.title} earlier`}
                              disabled={orderIdx === 0}
                              onClick={() => handleMoveMultiChapter(ch.chapterId, -1)}
                              className="rounded border border-pcc-line px-1 py-0.5 text-[10px] disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${ch.title} later`}
                              disabled={orderIdx === currentChapters.length - 1}
                              onClick={() => handleMoveMultiChapter(ch.chapterId, 1)}
                              className="rounded border border-pcc-line px-1 py-0.5 text-[10px] disabled:opacity-40"
                            >
                              ↓
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(activeSession.scopeKind === 'whole-story' ||
              activeSession.scopeKind === 'multi-chapter') &&
              !wholeStoryGuard.allowed && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-stale-ink/40 bg-pcc-stale/60 px-3 py-2 text-pcc-stale-ink dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale/45 dark:text-pcc-dark-stale-ink"
                >
                  <span>{wholeStoryGuard.reason}</span>
                  {onResetReaderBoundary && (
                    <button
                      type="button"
                      onClick={onResetReaderBoundary}
                      className={ATELIER_BTN_SECONDARY}
                    >
                      Switch to Author Mode
                    </button>
                  )}
                </div>
              )}

            {/* Whole-Story & Multi-Chapter Bounded Segment Planner */}
            {(activeSession.scopeKind === 'whole-story' ||
              activeSession.scopeKind === 'multi-chapter') && (
              <div
                data-testid="whole-story-planner-panel"
                className="rounded-xl border border-pcc-line bg-pcc-canvas p-3.5 space-y-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">
                      {activeSession.scopeKind === 'multi-chapter'
                        ? 'Multi-Chapter Bounded Expansion Plan'
                        : 'Whole-Story Bounded Expansion Plan'}
                    </div>
                    <div className="text-[11px] text-pcc-muted">
                      Edit segment beats, word targets, and prose directly; draft individual segments with AI; or stage combined segments in E3.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px]">
                      <span>Total Target Words:</span>
                      <input
                        type="number"
                        min={1000}
                        max={120000}
                        step={500}
                        value={wholeStoryTargetWords}
                        onChange={(e) =>
                          setWholeStoryTargetWords(Math.max(1000, Number(e.target.value) || 6000))
                        }
                        className="w-24 rounded border border-pcc-line bg-pcc-surface px-1.5 py-0.5 font-mono tabular-nums dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        persistSessionUpdate({
                          ...activeSession,
                          wholeStoryPlan: createWholeStoryExpansionPlan(
                            scopedSections.length > 0 ? scopedSections : sections,
                            wholeStoryTargetWords
                          ),
                        })
                      }
                      className="whitespace-nowrap rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-semibold hover:bg-pcc-canvas dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      Rebuild Plan
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {activeSession.wholeStoryPlan.map((seg) => (
                    <div
                      key={seg.segmentIndex}
                      data-testid={`whole-story-segment-${seg.segmentIndex}`}
                      className="rounded-lg border border-pcc-line bg-pcc-surface p-3 space-y-2 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                          <span className="font-mono text-[11px] font-bold uppercase text-pcc-muted">
                            Seg {seg.segmentIndex + 1}
                          </span>
                          <input
                            type="text"
                            aria-label={`Segment ${seg.segmentIndex + 1} title`}
                            value={seg.title}
                            onChange={(e) =>
                              updateActiveSegment(seg.segmentIndex, { title: e.target.value })
                            }
                            className="flex-1 rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-xs font-semibold dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                          />
                          <label className="flex items-center gap-1 text-[11px]">
                            <span>Target:</span>
                            <input
                              type="number"
                              min={150}
                              max={25000}
                              step={50}
                              aria-label={`Segment ${seg.segmentIndex + 1} target word count`}
                              value={seg.targetWordCount}
                              onChange={(e) =>
                                updateActiveSegment(seg.segmentIndex, {
                                  targetWordCount: Math.max(150, Number(e.target.value) || 500),
                                })
                              }
                              className="w-20 rounded border border-pcc-line bg-pcc-canvas px-1.5 py-0.5 font-mono tabular-nums dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                            />
                            <span className="font-mono text-[10px] text-pcc-muted">
                              ({seg.actualWordCount}w · {seg.status})
                            </span>
                          </label>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!aiConfigured || pendingMode !== null || !wholeStoryGuard.allowed}
                            onClick={() => void handleRunRemoteAi(seg)}
                            className={ATELIER_BTN_PRIMARY}
                          >
                            Draft Segment {seg.segmentIndex + 1} (AI)
                          </button>
                          <button
                            type="button"
                            disabled={
                              !seg.draftText.trim() ||
                              seg.sectionIds.length !== 1 ||
                              Boolean(wholeStorySessionStalenessReason)
                            }
                            title={
                              wholeStorySessionStalenessReason ?? (seg.sectionIds.length !== 1
                                ? 'This segment spans multiple sections and cannot be staged as one safe edit.'
                                : undefined)
                            }
                            onClick={() => {
                              const proposal = buildUnifiedProposalFromWholeStorySegments(
                                project,
                                activeSession,
                                [seg.segmentIndex]
                              );
                              if (proposal) {
                                setWholeStoryStageMessage(null);
                                onReviewUnifiedProposal(proposal);
                              } else {
                                setWholeStoryStageMessage(
                                  wholeStorySessionStalenessReason ??
                                    'This draft has a missing or ambiguous target. The saved text is retained; review its section mapping before staging.'
                                );
                              }
                            }}
                            className={ATELIER_BTN_SECONDARY}
                          >
                            Stage Seg {seg.segmentIndex + 1} in E3 →
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-2 md:grid-cols-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                            Segment Beat Outline (Editable)
                          </label>
                          <textarea
                            rows={2}
                            value={seg.beatOutline}
                            onChange={(e) =>
                              updateActiveSegment(seg.segmentIndex, { beatOutline: e.target.value })
                            }
                            className={`${ATELIER_INPUT} mt-1 text-[11px]`}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
                            Segment Draft Prose (Editable Before Staging)
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Drafted segment prose..."
                            value={seg.draftText}
                            onChange={(e) =>
                              updateActiveSegment(seg.segmentIndex, { draftText: e.target.value })
                            }
                            className={`${ATELIER_INPUT} mt-1 font-serif text-[11px]`}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Combined Expansion Preview & Combined E3 Staging */}
                <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 space-y-2 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold">Combined Expansion Preview</span>{' '}
                      <span className="font-mono text-[11px] text-pcc-muted">
                        ({combinedExpansionPreview.draftedSegmentsCount}/
                        {combinedExpansionPreview.totalSegmentsCount} segments drafted ·{' '}
                        {combinedExpansionPreview.totalActualWords} /{' '}
                        {combinedExpansionPreview.totalTargetWords} words)
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="whole-story-stage-all-btn"
                      disabled={
                        combinedExpansionPreview.draftedSegmentsCount === 0 ||
                        Boolean(wholeStorySessionStalenessReason) ||
                        activeSession.wholeStoryPlan.some(
                          (segment) => segment.draftText.trim() && segment.sectionIds.length !== 1
                        )
                      }
                      title={wholeStorySessionStalenessReason ?? undefined}
                      onClick={() => {
                        const proposal = buildUnifiedProposalFromWholeStorySegments(
                          project,
                          activeSession
                        );
                        if (proposal) {
                          setWholeStoryStageMessage(null);
                          onReviewUnifiedProposal(proposal);
                        } else {
                          setWholeStoryStageMessage(
                            wholeStorySessionStalenessReason ??
                              'One or more drafted segments have a missing, duplicate, out-of-scope, or unresolved target. Saved drafts are retained; review their mapping before staging.'
                          );
                        }
                      }}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Stage All {combinedExpansionPreview.draftedSegmentsCount} Drafted Segment(s) in E3 →
                    </button>
                  </div>
                  {wholeStorySessionStalenessReason && combinedExpansionPreview.draftedSegmentsCount > 0 && (
                    <p role="status" className="text-xs text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                      {wholeStorySessionStalenessReason}
                    </p>
                  )}
                  {wholeStoryStageMessage && (
                    <p role="status" className="text-xs text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                      {wholeStoryStageMessage}
                    </p>
                  )}
                  {activeSession.wholeStoryPlan.some(
                    (segment) => segment.draftText.trim() && segment.sectionIds.length !== 1
                  ) && (
                    <p role="status" className="text-xs text-pcc-muted">
                      A drafted segment spans multiple manuscript sections. Its prose remains saved,
                      but cannot be staged as one edit until it can be reviewed as exact per-section changes.
                    </p>
                  )}
                  {combinedExpansionPreview.combinedProse ? (
                    <div className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded border border-pcc-line bg-pcc-canvas p-2.5 font-serif text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                      {combinedExpansionPreview.combinedProse}
                    </div>
                  ) : (
                    <p className="text-[11px] text-pcc-muted">
                      Draft or type prose in one or more segments above to inspect the coherent combined manuscript preview before staging.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Specific Craft Goal */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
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
                className={`${ATELIER_INPUT} mt-1`}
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
                      data-testid="story-dev-target-length-select"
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
                      <option value="moderate-expansion">Moderate Expansion (~1.5x–2x)</option>
                      <option value="full-expansion">Full Expansion (Multi-Page / Deep Detail)</option>
                      <option value="custom">Custom Word Target</option>
                    </select>
                  </label>

                  {(activeSession.preservationPolicy.targetLengthRange === 'custom' ||
                    activeSession.preservationPolicy.targetLengthRange === 'moderate-expansion' ||
                    activeSession.preservationPolicy.targetLengthRange === 'full-expansion') && (
                    <label className="flex items-center gap-1 text-[11px]">
                      <span className="font-semibold">Target Words:</span>
                      <input
                        type="number"
                        min={50}
                        max={120000}
                        step={100}
                        data-testid="story-dev-target-words-input"
                        value={activeSession.preservationPolicy.targetWordCount ?? 2500}
                        onChange={(e) =>
                          persistSessionUpdate({
                            ...activeSession,
                            preservationPolicy: {
                              ...activeSession.preservationPolicy,
                              targetWordCount: Math.max(50, Number(e.target.value) || 1500),
                            },
                          })
                        }
                        className="w-24 rounded border border-pcc-line bg-pcc-surface px-2 py-1 font-mono tabular-nums dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      />
                    </label>
                  )}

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
                          className="text-pcc-muted hover:text-pcc-danger-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-danger-ink"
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
                  className={ATELIER_BTN_SECONDARY}
                >
                  {pendingMode === 'local' ? 'Inspecting…' : 'Run Local Craft Guidance'}
                </button>
                <button
                  type="button"
                  data-testid="story-dev-run-ai-btn"
                  disabled={
                    pendingMode !== null ||
                    !aiConfigured ||
                    ((activeSession.scopeKind === 'whole-story' ||
                      activeSession.scopeKind === 'multi-chapter') &&
                      !wholeStoryGuard.allowed)
                  }
                  onClick={() => void handleRunRemoteAi()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  {pendingMode === 'ai' ? 'Generating Draft…' : 'Generate with Live AI'}
                </button>
              </div>
              {!aiConfigured && (
                <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                  AI provider not configured — Local Craft Guidance works offline without synthetic prose.
                </span>
              )}
            </div>

            {aiError && (
              <div
                role="alert"
                data-testid="story-dev-ai-error-banner"
                className="rounded-lg border border-pcc-danger-ink/40 bg-pcc-danger/60 p-3 text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger/45 dark:text-pcc-dark-danger-ink"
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
              {(activeVersion.beforeSnapshotExcerpt ||
                activeVersion.proposedProse ||
                activeVersion.executionKind === 'local-guidance') && (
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
                      Proposed Prose Draft (Editable &amp; Live-Synced to Hunks)
                    </div>
                    {activeVersion.executionKind === 'local-guidance' && !activeVersion.proposedProse ? (
                      <p className="mt-2 text-[11px] text-pcc-muted">
                        Local heuristic mode intentionally leaves Proposed Prose empty so prompt instructions are never injected into manuscript text. Use Live AI or type directly below to create a validated hunk.
                      </p>
                    ) : null}
                    <textarea
                      rows={6}
                      data-testid="story-dev-editable-prose"
                      value={activeVersion.proposedProse}
                      onChange={(e) => handleEditVersionProse(e.target.value)}
                      placeholder="Author draft or AI-proposed prose..."
                      className={`${ATELIER_INPUT} mt-1.5 font-serif text-xs`}
                    />
                  </div>
                </div>
              )}

              {/* Validated Hunks (`replace | insert | delete | model`) */}
              {activeVersion.operations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted">
                    Validated Operation Hunks ({selectedCompatibleHunkCount} selected / {compatibleHunkCount} compatible of {activeVersion.operations.length})
                  </div>
                  {activeVersion.operations.map((op) => (
                    <div
                      key={op.id}
                      data-testid={`story-dev-hunk-${op.kind}`}
                      className="rounded-lg border border-pcc-line bg-pcc-surface p-2.5 space-y-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono font-bold uppercase">
                          <input
                            type="checkbox"
                            checked={op.selected !== false}
                            onChange={(e) =>
                              handleUpdateHunk(op.id, { selected: e.target.checked })
                            }
                            className="h-3.5 w-3.5 rounded"
                          />
                          <span>
                            {op.kind} · {op.sectionTitle || op.targetEntityName || 'Target'}
                            {op.startOffset !== undefined && op.endOffset !== undefined
                              ? ` [${op.startOffset}..${op.endOffset}]`
                              : ''}
                          </span>
                        </label>
                        <AtelierStatusBadge
                          tone={op.compatible ? 'canon' : 'belief'}
                          label={op.compatible ? 'Compatible with E3' : 'Draft Review Needed'}
                        />
                      </div>
                      {op.incompatibilityReason && (
                        <p className="text-[11px] text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                          {op.incompatibilityReason}
                        </p>
                      )}
                      {op.beforeText && (
                        <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted line-through">
                          {op.beforeText.slice(0, 180)}
                        </div>
                      )}
                      <textarea
                        rows={3}
                        aria-label={`Edit hunk ${op.id} replacement text`}
                        value={op.afterText}
                        onChange={(e) =>
                          handleUpdateHunk(op.id, { afterText: e.target.value })
                        }
                        className={`${ATELIER_INPUT} font-serif text-xs`}
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="story-dev-open-e3-btn"
                  disabled={selectedCompatibleHunkCount === 0}
                  onClick={() => {
                    const proposal = buildUnifiedProposalFromDevelopmentVersion(
                      project,
                      activeSession,
                      activeVersion
                    );
                    if (proposal) onReviewUnifiedProposal(proposal);
                  }}
                  className={ATELIER_BTN_PRIMARY}
                >
                  Stage {selectedCompatibleHunkCount} Selected Compatible Hunk(s) in E3 →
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
                    className={ATELIER_BTN_SECONDARY}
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
            <div className="pcc-reference-surface rounded-xl p-3.5 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                Selected Passage Reference ([{activeSession.passageStartOffset ?? 0}..{activeSession.passageEndOffset ?? 0}])
              </div>
              <div className="max-h-56 overflow-y-auto whitespace-pre-wrap font-serif text-xs leading-relaxed">
                {activeSession.passageExcerpt}
              </div>
            </div>
          ) : scopedSections.length > 1 ? (
            <div className="pcc-reference-surface rounded-xl p-3.5 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                Scoped Manuscript Sections ({scopedSections.length} Scenes)
              </div>
              <div className="max-h-60 overflow-y-auto space-y-2">
                {scopedSections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className="rounded border border-pcc-line bg-pcc-surface/70 p-2 dark:border-pcc-dark-line dark:bg-pcc-dark-surface/70"
                  >
                    <div className="font-semibold text-[11px]">
                      #{idx + 1} · {sec.title || `Scene ${idx + 1}`}
                    </div>
                    <div className="mt-1 line-clamp-3 font-serif text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                      {sec.text || '(Empty scene)'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : primarySection ? (
            <div className="pcc-reference-surface rounded-xl p-3.5 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                Canonical Scene Reference (Read-Only)
              </div>
              <div className="font-semibold">{primarySection.title || 'Untitled Scene'}</div>
              <div className="max-h-60 overflow-y-auto whitespace-pre-wrap font-serif text-xs leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
                {primarySection.text || '(Empty scene)'}
              </div>
            </div>
          ) : null}

          <div className="pcc-canon-surface rounded-xl p-3.5 space-y-2">
            <div className="font-bold">Active Tier-1 Hard Locks ({hardLocks.length})</div>
            {hardLocks.length === 0 ? (
              <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                No Tier-1 Hard Structural Locks enabled. Only editable Preservation Policy constraints apply.
              </p>
            ) : (
              <ul className="space-y-1 text-[11px]">
                {hardLocks.slice(0, 8).map((lock) => (
                  <li key={lock.id} className="rounded border border-pcc-stale-ink/35 bg-pcc-stale/50 px-2 py-1 text-pcc-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale/35 dark:text-pcc-dark-ink">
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
