import React, { useEffect, useMemo, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import type {
  CreativeIdeaCard,
  CreativeIntensityLevel,
  CreativeSession,
  CreativeStudioMode,
  InterviewBehavioralMode,
} from '../../shared/creativeSessionTypes';
import type { CreativeLock, UnifiedProposal } from '../../shared/unifiedProposalTypes';
import type { StoryLabSandbox } from '../../shared/storyLabTypes';
import {
  addSessionCreativeLock,
  answerGuidedQuestion,
  appendGuidedQuestions,
  appendSuggestedDirections,
  applyCreativeWorkspaceMetadataToProject,
  attachIdeaReflection,
  buildAggregateUnifiedProposalFromCards,
  buildCreativeSessionBriefMarkdown,
  buildCreativeSessionContextPacket,
  buildUnifiedProposalFromIdeaCard,
  combineCreativeIdeaCards,
  createCreativeIdeaCard,
  createCreativeSession,
  developIdeaCardFurther,
  extractKnownCanonFactsForScope,
  getActiveIdeaVersion,
  regenerateSingleIdeaCard,
  removeSessionCreativeLock,
  restoreDismissedIdeaCard,
  selectIdeaCardVersion,
  setCreativeSessionStatus,
  setIdeaCardStatus,
  synthesizeConceptPreviewFromSession,
  toggleCreativeDirection,
  updateCreativeIdeaCardContent,
} from '../../lib/narrative/sessions/creativeSessionEngine';
import { executeGroundedCreativeAction } from '../../lib/narrative/sessions/creativeActionService';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  type ReaderPerspectiveState,
} from '../../lib/narrative/readerScope';
import type { WorkspaceDisclosureMode } from '../../lib/workspacePreference';
import { CreativePreferencesPanel } from '../storyLab/CreativePreferencesPanel';
import { AdvancedCreativeToolbelt } from '../storyLab/AdvancedCreativeToolbelt';
import { StoryLabWorkspace } from '../storyLab/StoryLabWorkspace';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

export type StudioSubView = 'sessions' | 'compass' | 'toolbelt';

interface CreativeStudioWorkspaceProps {
  project: CreativeProject;
  aiConfigured?: boolean;
  disclosureMode?: WorkspaceDisclosureMode;
  activeSessionId?: string | null;
  onSelectSessionId?: (sessionId: string | null) => void;
  onSaveCreativeData: (
    updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1]
  ) => boolean | Promise<boolean> | void;
  onReviewUnifiedProposal: (proposal: UnifiedProposal) => void;
  onOpenContextInspector?: () => void;
  onNavigateToWorldOutput?: () => void;
  onJumpToSection?: (sectionId: string) => void;
  readerPerspectiveState?: ReaderPerspectiveState;
  onExitReaderMode?: () => void;
  onSaveLocks?: (locks: CreativeLock[]) => boolean | Promise<boolean> | void;
  onSaveAsAlternativeProject?: (
    proposal: UnifiedProposal,
    newName: string,
    originSandbox?: StoryLabSandbox
  ) => Promise<{
    ok: boolean;
    error?: string;
    alternativeProjectName?: string;
    alternativeProjectId?: string;
  }>;
  onOpenAlternativeProject?: (projectId: string) => void;
  onOpenOriginalCompanion?: () => void;
  requestedSubView?: { view: StudioSubView | 'story-lab'; seq: number } | null;
}

const STUDIO_MODE_META: Array<{
  id: CreativeStudioMode;
  label: string;
  subtitle: string;
}> = [
  {
    id: 'discover',
    label: 'Discover with AI',
    subtitle: '2-step directions & concrete non-canonical idea cards',
  },
  {
    id: 'guided',
    label: 'Guided Exploration / Grill Me',
    subtitle: 'Dependency-aware adaptive questions & live draft sketch',
  },
  {
    id: 'focused',
    label: 'Focused Development',
    subtitle: 'Scoped craft, subtext & beat refinement on chosen canon',
  },
  {
    id: 'story-lab',
    label: 'Story Lab',
    subtitle: 'What-If, Scene Simulator, Alternative Endings & Reverse Plotting',
  },
];

const SHOW_ME_HOW_EXAMPLES = [
  {
    label: 'Escalation Dilemma',
    goal: 'Create a high-stakes choice where the protagonist’s loyalty compromises a hidden secret.',
    mode: 'discover' as CreativeStudioMode,
    subView: 'sessions' as StudioSubView,
  },
  {
    label: 'Grill Me on Continuity',
    goal: 'Stress-test scene motives and reveal causal gaps before drafting the climax.',
    mode: 'guided' as CreativeStudioMode,
    subView: 'sessions' as StudioSubView,
  },
  {
    label: 'What-If Betrayal Pivot (Story Lab)',
    goal: 'Simulate an alternate causal branch where an ally withholds critical evidence.',
    mode: 'story-lab' as CreativeStudioMode,
    subView: 'sessions' as StudioSubView,
  },
  {
    label: 'Reverse Plotting from Final Twist',
    goal: 'Start from a target ending reveal and trace backward setup beats across chapters.',
    mode: 'story-lab' as CreativeStudioMode,
    subView: 'sessions' as StudioSubView,
  },
  {
    label: 'Connection Discovery & Story Seeds',
    goal: 'Combine two canon details (object + event) to uncover hidden causal hypotheses.',
    mode: 'discover' as CreativeStudioMode,
    subView: 'toolbelt' as StudioSubView,
  },
];

export const CreativeStudioWorkspace: React.FC<CreativeStudioWorkspaceProps> = ({
  project,
  aiConfigured = false,
  disclosureMode = 'calm',
  activeSessionId,
  onSelectSessionId,
  onSaveCreativeData,
  onReviewUnifiedProposal,
  onOpenContextInspector,
  onNavigateToWorldOutput,
  onJumpToSection,
  readerPerspectiveState = DEFAULT_READER_PERSPECTIVE_STATE,
  onExitReaderMode,
  onSaveLocks,
  onSaveAsAlternativeProject,
  onOpenAlternativeProject,
  onOpenOriginalCompanion,
  requestedSubView,
}) => {
  const [studioSubView, setStudioSubView] = useState<StudioSubView>('sessions');
  const [storyLabActive, setStoryLabActive] = useState(false);
  const [lastRequestedSeq, setLastRequestedSeq] = useState<number>(0);

  if (requestedSubView && requestedSubView.seq !== lastRequestedSeq) {
    setLastRequestedSeq(requestedSubView.seq);
    if (requestedSubView.view === 'story-lab') {
      setStudioSubView('sessions');
      setStoryLabActive(true);
    } else {
      setStudioSubView(requestedSubView.view);
      setStoryLabActive(false);
    }
  }
  const sessions = useMemo(
    () => project.narrative?.creativeSessions ?? [],
    [project.narrative?.creativeSessions]
  );
  const allIdeas = useMemo(
    () => project.narrative?.creativeIdeas ?? [],
    [project.narrative?.creativeIdeas]
  );
  const sections = useMemo(() => manuscriptSections(project), [project]);
  const entities = useMemo(
    () => (project.snapshot.entities ?? []).filter((e) => !e.excluded),
    [project.snapshot.entities]
  );

  const visibleSessions = useMemo(
    () => sessions.filter((s) => s.status !== 'dismissed'),
    [sessions]
  );

  const currentSession: CreativeSession | null = useMemo(() => {
    if (activeSessionId) {
      const found = sessions.find((s) => s.id === activeSessionId);
      if (found) return found;
    }
    return visibleSessions[0] ?? sessions[0] ?? null;
  }, [activeSessionId, sessions, visibleSessions]);

  // Shelf & modal states
  const [shelfTab, setShelfTab] = useState<
    'sessions' | 'collection' | 'history' | 'staged'
  >('sessions');
  const [collectionQuery, setCollectionQuery] = useState('');
  const [customInput, setCustomInput] = useState('');
  const [useServerAi, setUseServerAi] = useState(false);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Per-card interactive states
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(() => new Set());
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    summary: string;
    rationale: string;
    tags: string;
    notes: string;
  }>({ title: '', summary: '', rationale: '', tags: '', notes: '' });
  const [developingCardId, setDevelopingCardId] = useState<string | null>(null);
  const [developNote, setDevelopNote] = useState('');
  const [comparingCardsOpen, setComparingCardsOpen] = useState(false);
  const [showDismissedIdeas, setShowDismissedIdeas] = useState(false);

  // Guided Exploration / Grill Me states
  const [questionDrafts, setQuestionDrafts] = useState<
    Record<string, { selected: string[]; custom: string }>
  >({});
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [briefModalOpen, setBriefModalOpen] = useState(false);

  // Concept Preview interactive editing and manuscript adoption state
  const [editingConceptPreview, setEditingConceptPreview] = useState(false);
  const [conceptPreviewDraft, setConceptPreviewDraft] = useState<{
    title: string;
    summary: string;
    craftNote: string;
    unresolvedQuestions: string;
    targetSectionId: string;
  }>({
    title: '',
    summary: '',
    craftNote: '',
    unresolvedQuestions: '',
    targetSectionId: '',
  });

  useEffect(() => {
    if (!briefModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setBriefModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [briefModalOpen]);

  // Session Lock quick add
  const [sessionLockLabel, setSessionLockLabel] = useState('');
  const [showExamples, setShowExamples] = useState(false);

  const sessionIdeas = useMemo(() => {
    if (!currentSession) return [];
    return allIdeas.filter(
      (c) =>
        c.sessionId === currentSession.id &&
        (showDismissedIdeas || c.status !== 'dismissed')
    );
  }, [allIdeas, currentSession, showDismissedIdeas]);

  const dismissedCount = useMemo(() => {
    if (!currentSession) return 0;
    return allIdeas.filter(
      (c) => c.sessionId === currentSession.id && c.status === 'dismissed'
    ).length;
  }, [allIdeas, currentSession]);

  const collectionIdeas = useMemo(() => {
    const q = collectionQuery.trim().toLowerCase();
    return allIdeas.filter((card) => {
      if (card.status === 'dismissed') return false;
      const inCollection =
        card.status === 'bookmarked' ||
        card.status === 'in-collection' ||
        card.status === 'staged' ||
        card.status === 'applied';
      if (!inCollection) return false;
      if (!q) return true;
      const active = getActiveIdeaVersion(card);
      return (
        active.title.toLowerCase().includes(q) ||
        active.summary.toLowerCase().includes(q) ||
        card.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allIdeas, collectionQuery]);

  const updateSessionRecord = (
    updatedSession: CreativeSession,
    updatedIdeas?: CreativeIdeaCard[]
  ) => {
    const exists = sessions.some((s) => s.id === updatedSession.id);
    const nextSessions = exists
      ? sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s))
      : [updatedSession, ...sessions];
    onSaveCreativeData({
      creativeSessions: nextSessions,
      ...(updatedIdeas ? { creativeIdeas: updatedIdeas } : {}),
    });
  };

  const ensureWorkingSession = (
    overrideMode?: CreativeStudioMode,
    overrideGoal?: string
  ): CreativeSession => {
    if (currentSession) {
      if (
        (overrideMode && currentSession.mode !== overrideMode) ||
        (overrideGoal && currentSession.goal !== overrideGoal)
      ) {
        const updated: CreativeSession = {
          ...currentSession,
          mode: overrideMode ?? currentSession.mode,
          goal: overrideGoal ?? currentSession.goal,
          updatedAt: new Date().toISOString(),
        };
        updateSessionRecord(updated);
        return updated;
      }
      return currentSession;
    }
    const created = createCreativeSession(project, {
      mode: overrideMode ?? 'discover',
      goal: overrideGoal ?? '',
      scope: {
        kind: sections[0] ? 'section' : 'seed',
        sectionIds: sections[0] ? [sections[0].id] : [],
        entityIds: entities[0]?.id ? [entities[0].id] : [],
      },
    });
    onSaveCreativeData({
      creativeSessions: [created, ...sessions],
    });
    onSelectSessionId?.(created.id);
    return created;
  };

  const handleCreateNewSession = (preset?: {
    mode?: CreativeStudioMode;
    goal?: string;
    title?: string;
  }) => {
    const created = createCreativeSession(project, {
      title: preset?.title,
      mode: preset?.mode ?? 'discover',
      goal: preset?.goal ?? '',
      scope: {
        kind: sections[0] ? 'section' : 'seed',
        sectionIds: sections[0] ? [sections[0].id] : [],
        entityIds: entities[0]?.id ? [entities[0].id] : [],
      },
    });
    const saved = onSaveCreativeData({
      creativeSessions: [created, ...sessions],
    });
    if (!saved) return;
    onSelectSessionId?.(created.id);
    setSelectedCardIds(new Set());
    if (typeof saved === 'object' && 'then' in saved) {
      setStatusNotice(`Staging session "${created.title}" in memory (pending durable storage)…`);
      void saved.then(
        (persisted) => {
          if (persisted === true) {
            setStatusNotice(`Created persistent session "${created.title}".`);
          } else {
            setStatusNotice(
              `Session "${created.title}" is open in memory, but durable storage failed. Retry storage or export a backup.`
            );
          }
        },
        () => {
          setStatusNotice(
            `Session "${created.title}" is open in memory, but durable storage failed. Retry storage or export a backup.`
          );
        }
      );
      return;
    }
    setStatusNotice(`Created persistent session "${created.title}".`);
  };

  const handleSuggestMoreDirections = async (surpriseMe = false) => {
    const session = ensureWorkingSession();
    setLoadingAction(surpriseMe ? 'surprise' : 'suggest-directions');
    try {
      if (surpriseMe) {
        const nextSession = appendSuggestedDirections(session, [
          {
            label: `Surprise Pivot: Invert the hidden loyalty in ${session.scope.focusSummary.slice(0, 32)}`,
            description:
              'Introduces an unexpected structural reversal that still honors active Creative Locks.',
            category: 'Surprise Me',
            selected: true,
            origin: 'surprise-me',
          },
        ]);
        updateSessionRecord(nextSession);
        setStatusNotice('Added Surprise Me direction without clearing your existing selections.');
        return;
      }

      const { response } = await executeGroundedCreativeAction(
        project,
        session,
        'suggest-directions',
        {
          customInput: customInput.trim(),
          useServerAi: useServerAi && aiConfigured,
        }
      );

      const additions =
        customInput.trim() && response.directions.length === 0
          ? [
              {
                label: customInput.trim(),
                description: 'Author-added custom direction',
                category: 'Custom Direction',
                selected: true,
                origin: 'user-custom' as const,
              },
            ]
          : response.directions.map((d) => ({
              ...d,
              origin: customInput.trim() ? ('user-custom' as const) : ('ai-suggested' as const),
              selected: false,
            }));

      const nextSession = appendSuggestedDirections(session, additions);
      updateSessionRecord(nextSession);
      if (customInput.trim()) setCustomInput('');
      setStatusNotice(
        `Appended ${additions.length} new direction(s); prior direction selections preserved.`
      );
    } finally {
      setLoadingAction(null);
    }
  };

  const handleGenerateDirectIdea = async () => {
    const session = ensureWorkingSession();
    setLoadingAction('generate-idea');
    try {
      const { response } = await executeGroundedCreativeAction(
        project,
        session,
        'generate-idea',
        {
          customInput: customInput.trim() || session.goal,
          useServerAi: useServerAi && aiConfigured,
        }
      );

      let workingSession = session;
      const newCards: CreativeIdeaCard[] = [];
      for (const idea of response.ideas) {
        const res = createCreativeIdeaCard(project, workingSession, {
          title: idea.title,
          summary: idea.summary,
          rationale: idea.rationale,
          epistemicStatus: idea.epistemicStatus,
          assumptions: idea.assumptions,
          possibleConsequences: idea.possibleConsequences,
          craftNote: idea.craftNote,
          patchBlueprint: idea.proposedProse
            ? {
                targetSectionId: session.scope.sectionIds[0] ?? sections[0]?.id,
                targetSectionTitle:
                  sections.find((s) => s.id === (session.scope.sectionIds[0] ?? sections[0]?.id))
                    ?.title.trim() || 'Untitled Scene',
                proposedProse: idea.proposedProse,
                operationMode: 'append-section',
              }
            : undefined,
        });
        workingSession = res.session;
        newCards.push(res.card);
      }

      updateSessionRecord(workingSession, [...newCards, ...allIdeas]);
      if (customInput.trim()) setCustomInput('');
      setStatusNotice(`Generated ${newCards.length} concrete idea card(s) directly from your prompt.`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleDiscoverFromSelectedDirections = async () => {
    const session = ensureWorkingSession();
    setLoadingAction('discover');
    try {
      const { response } = await executeGroundedCreativeAction(
        project,
        session,
        'discover',
        {
          customInput: customInput.trim() || session.goal,
          useServerAi: useServerAi && aiConfigured,
        }
      );

      let workingSession = appendSuggestedDirections(
        session,
        response.directions.map((d) => ({ ...d, origin: 'ai-suggested' }))
      );
      const createdCards: CreativeIdeaCard[] = [];
      for (const idea of response.ideas) {
        const res = createCreativeIdeaCard(project, workingSession, {
          title: idea.title,
          summary: idea.summary,
          rationale: idea.rationale,
          epistemicStatus: idea.epistemicStatus,
          assumptions: idea.assumptions,
          possibleConsequences: idea.possibleConsequences,
          craftNote: idea.craftNote,
          patchBlueprint: idea.proposedProse
            ? {
                targetSectionId: workingSession.scope.sectionIds[0] ?? sections[0]?.id,
                targetSectionTitle:
                  sections
                    .find((s) => s.id === (workingSession.scope.sectionIds[0] ?? sections[0]?.id))
                    ?.title.trim() || 'Untitled Scene',
                proposedProse: idea.proposedProse,
                operationMode: 'append-section',
              }
            : undefined,
        });
        workingSession = res.session;
        createdCards.push(res.card);
      }

      updateSessionRecord(workingSession, [...createdCards, ...allIdeas]);
      setStatusNotice(response.engineSummary);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleRegenerateSingleCard = async (card: CreativeIdeaCard) => {
    if (!currentSession) return;
    setLoadingAction(`regen-${card.id}`);
    try {
      const { response } = await executeGroundedCreativeAction(
        project,
        currentSession,
        'regenerate-card',
        {
          targetCards: [card],
          useServerAi: useServerAi && aiConfigured,
        }
      );
      const regenIdea = response.ideas[0];
      if (!regenIdea) return;
      const nextIdeas = regenerateSingleIdeaCard(allIdeas, card.id, {
        title: regenIdea.title,
        summary: regenIdea.summary,
        rationale: regenIdea.rationale,
        epistemicStatus: regenIdea.epistemicStatus,
        assumptions: regenIdea.assumptions,
        possibleConsequences: regenIdea.possibleConsequences,
        craftNote: regenIdea.craftNote,
      });
      updateSessionRecord(
        { ...currentSession, updatedAt: new Date().toISOString() },
        nextIdeas
      );
      setStatusNotice(`Regenerated "${regenIdea.title}" (sibling cards & prior version preserved).`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleDevelopCardFurther = async (card: CreativeIdeaCard) => {
    if (!currentSession) return;
    setLoadingAction(`develop-${card.id}`);
    try {
      const { response } = await executeGroundedCreativeAction(
        project,
        currentSession,
        'develop-further',
        {
          targetCards: [card],
          customInput: developNote.trim(),
          useServerAi: useServerAi && aiConfigured,
        }
      );
      const dev = response.ideas[0];
      if (!dev) return;
      const updatedCard = developIdeaCardFurther(card, {
        title: dev.title,
        summary: dev.summary,
        rationale: dev.rationale,
        customDirectionNote: developNote.trim(),
        craftNote: dev.craftNote,
        possibleConsequences: dev.possibleConsequences,
      });
      const nextIdeas = allIdeas.map((c) => (c.id === card.id ? updatedCard : c));
      updateSessionRecord(
        { ...currentSession, updatedAt: new Date().toISOString() },
        nextIdeas
      );
      setDevelopingCardId(null);
      setDevelopNote('');
      setStatusNotice(`Developed linked version v${getActiveIdeaVersion(updatedCard).versionNumber}.`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCardReflection = async (
    card: CreativeIdeaCard,
    action: 'explain-differently' | 'challenge-idea'
  ) => {
    if (!currentSession) return;
    setLoadingAction(`${action}-${card.id}`);
    try {
      const { response } = await executeGroundedCreativeAction(
        project,
        currentSession,
        action,
        {
          targetCards: [card],
          useServerAi: useServerAi && aiConfigured,
        }
      );
      const updated = attachIdeaReflection(card, {
        alternativeExplanation: response.alternativeExplanation,
        challengeCritique: response.challengeCritique,
        craftNote: response.craftNote,
      });
      const nextIdeas = allIdeas.map((c) => (c.id === card.id ? updated : c));
      updateSessionRecord(
        { ...currentSession, updatedAt: new Date().toISOString() },
        nextIdeas
      );
      setStatusNotice(response.engineSummary);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCombineSelectedCards = async () => {
    if (!currentSession) return;
    const chosen = sessionIdeas.filter((c) => selectedCardIds.has(c.id));
    if (chosen.length < 2) return;
    setLoadingAction('combine');
    try {
      const { response } = await executeGroundedCreativeAction(
        project,
        currentSession,
        'combine-ideas',
        {
          targetCards: chosen,
          useServerAi: useServerAi && aiConfigured,
        }
      );
      const syn = response.ideas[0];
      const { session: nextSession, combinedCard } = combineCreativeIdeaCards(
        project,
        currentSession,
        chosen,
        syn
          ? {
              title: syn.title,
              summary: syn.summary,
              rationale: syn.rationale,
              proposedProse: syn.proposedProse,
            }
          : undefined
      );
      updateSessionRecord(nextSession, [combinedCard, ...allIdeas]);
      setSelectedCardIds(new Set([combinedCard.id]));
      setStatusNotice(`Combined ${chosen.length} ideas into "${getActiveIdeaVersion(combinedCard).title}".`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleNextInterviewRound = async () => {
    const session = ensureWorkingSession('guided');
    setLoadingAction('ask-questions');
    try {
      const { response } = await executeGroundedCreativeAction(
        project,
        session,
        'ask-questions',
        {
          customInput: customInput.trim(),
          useServerAi: useServerAi && aiConfigured,
        }
      );
      const nextSession = appendGuidedQuestions(session, project, response.questions);
      updateSessionRecord(nextSession);
      setStatusNotice(response.engineSummary);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSubmitQuestionAnswer = (
    questionId: string,
    status: 'answered' | 'skipped' | 'deferred-mystery',
    useRecommended = false
  ) => {
    if (!currentSession) return;
    const draft = questionDrafts[questionId] ?? { selected: [], custom: '' };
    const result = answerGuidedQuestion(
      currentSession,
      allIdeas,
      questionId,
      {
        answerStatus: status,
        selectedOptions: draft.selected,
        customAnswer: draft.custom,
        useRecommended,
      }
    );
    updateSessionRecord(result.session, result.cards);
    setEditingQuestionId(null);
    if (result.forkedBranchId) {
      setStatusNotice(
        'Updated earlier answer on a new branch; dependent rounds preserved and marked outdated.'
      );
    } else {
      setStatusNotice('Recorded interview decision and updated non-canonical Draft Sketch.');
    }
  };

  const handleStopAndPreviewConcept = () => {
    if (!currentSession) return;
    const preview = synthesizeConceptPreviewFromSession(currentSession);
    updateSessionRecord({
      ...currentSession,
      conceptPreview: preview,
      updatedAt: new Date().toISOString(),
    });
    setStatusNotice('Synthesized live Concept Preview from current session state.');
  };

  const handleStartEditConcept = () => {
    if (!currentSession) return;
    const preview =
      currentSession.conceptPreview ?? synthesizeConceptPreviewFromSession(currentSession);
    setConceptPreviewDraft({
      title: preview.title,
      summary: preview.summary,
      craftNote: preview.craftNote ?? '',
      unresolvedQuestions: preview.unresolvedQuestions.join('\n'),
      targetSectionId: currentSession.scope.sectionIds[0] ?? sections[0]?.id ?? '',
    });
    setEditingConceptPreview(true);
  };

  const handleSaveConceptDraft = () => {
    if (!currentSession) return;
    const base =
      currentSession.conceptPreview ?? synthesizeConceptPreviewFromSession(currentSession);
    const updated = {
      ...base,
      title: conceptPreviewDraft.title.trim() || base.title,
      summary: conceptPreviewDraft.summary.trim() || base.summary,
      craftNote: conceptPreviewDraft.craftNote.trim() || undefined,
      unresolvedQuestions: conceptPreviewDraft.unresolvedQuestions
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      updatedAt: new Date().toISOString(),
    };
    updateSessionRecord({
      ...currentSession,
      conceptPreview: updated,
      updatedAt: new Date().toISOString(),
    });
    setEditingConceptPreview(false);
    setStatusNotice('Updated Concept Preview details.');
  };

  const handleTurnConceptIntoProposal = (targetSectionIdOverride?: string) => {
    if (!currentSession) return;
    const concept =
      currentSession.conceptPreview ?? synthesizeConceptPreviewFromSession(currentSession);
    const targetSectionId =
      targetSectionIdOverride ??
      (conceptPreviewDraft.targetSectionId ||
        currentSession.scope.sectionIds[0] ||
        sections[0]?.id);
    const targetSec = sections.find((s) => s.id === targetSectionId);

    const { session: nextSession, card } = createCreativeIdeaCard(project, currentSession, {
      title: concept.title,
      summary: concept.summary,
      rationale: 'Converted from Guided Exploration Concept Preview.',
      possibleConsequences: concept.possibleConnections,
      craftNote: concept.craftNote,
      patchBlueprint: targetSec
        ? {
            targetSectionId: targetSec.id,
            targetSectionTitle: targetSec.title.trim() || 'Untitled Scene',
            proposedProse: concept.summary,
            operationMode: 'append-section',
          }
        : undefined,
    });
    const nextIdeas = [card, ...allIdeas];
    updateSessionRecord(nextSession, nextIdeas);
    const proposal = buildUnifiedProposalFromIdeaCard(project, nextSession, card);
    onReviewUnifiedProposal(proposal);
  };

  const handleAdoptConceptDirectlyIntoManuscript = (targetSecId?: string) => {
    if (!currentSession) return;
    const concept =
      currentSession.conceptPreview ?? synthesizeConceptPreviewFromSession(currentSession);
    const secId =
      targetSecId ||
      conceptPreviewDraft.targetSectionId ||
      currentSession.scope.sectionIds[0] ||
      sections[0]?.id;
    const targetSec = sections.find((s) => s.id === secId);

    const { session: nextSession, card } = createCreativeIdeaCard(project, currentSession, {
      title: concept.title,
      summary: concept.summary,
      rationale: `Adopted from Guided Exploration Concept Preview into manuscript scene "${targetSec?.title || 'Manuscript'}".`,
      possibleConsequences: concept.possibleConnections,
      craftNote: concept.craftNote,
      patchBlueprint: targetSec
        ? {
            targetSectionId: targetSec.id,
            targetSectionTitle: targetSec.title.trim() || 'Untitled Scene',
            proposedProse: concept.summary,
            operationMode: 'append-section',
          }
        : undefined,
    });
    const nextIdeas = [card, ...allIdeas];
    updateSessionRecord(nextSession, nextIdeas);
    const proposal = buildUnifiedProposalFromIdeaCard(project, nextSession, card);
    onReviewUnifiedProposal(proposal);
    setStatusNotice(
      `Staged Concept into manuscript proposal for "${targetSec?.title || 'Scene'}". Review and apply in E3.`
    );
  };

  const knownCanonFacts = useMemo(
    () =>
      currentSession
        ? extractKnownCanonFactsForScope(project, currentSession.scope)
        : [],
    [project, currentSession]
  );

  const contextPacketSummary = useMemo(() => {
    if (!currentSession) return null;
    return buildCreativeSessionContextPacket(project, currentSession.scope).packet;
  }, [project, currentSession]);

  const activeSessionBriefMarkdown = useMemo(() => {
    if (!currentSession) return '';
    return buildCreativeSessionBriefMarkdown(project, currentSession, sessionIdeas);
  }, [project, currentSession, sessionIdeas]);

  const activeBranchQuestions = useMemo(() => {
    if (!currentSession) return [];
    return currentSession.questions.filter((q) => !q.isOutdated);
  }, [currentSession]);

  const outdatedQuestions = useMemo(() => {
    if (!currentSession) return [];
    return currentSession.questions.filter((q) => q.isOutdated);
  }, [currentSession]);

  return (
    <section
      aria-label="Creative Studio workspace"
      data-testid="creative-studio-workspace"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-pcc-canvas text-pcc-ink dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink"
    >
      {/* Top Studio Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-pcc-line bg-pcc-surface px-4 py-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg font-bold tracking-tight">
              Creative Studio
            </h1>
            <AtelierStatusBadge
              tone="belief"
              label="Non-Canonical Draft Space (E2)"
            />
            {currentSession && (
              <span className="rounded border border-pcc-line px-2 py-0.5 font-mono text-[10px] text-pcc-muted dark:border-pcc-dark-line dark:text-pcc-dark-muted">
                Base r{currentSession.baseRevision} · Session Saved
              </span>
            )}
          </div>
          <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
            Persistent ideation, adaptive Grill Me interviews, and direct Unified Proposal (E3) staging.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* WP05 Studio Sub-View Switcher */}
          <div
            className={ATELIER_SEGMENT_GROUP}
            role="tablist"
            aria-label="Creative Studio sections"
          >
            {([
              ['sessions', 'Sessions & Lab'],
              ['compass', 'Compass & DNA'],
              ['toolbelt', 'Advanced Tools'],
            ] as Array<[StudioSubView, string]>).map(([viewKey, label]) => (
              <button
                key={viewKey}
                type="button"
                role="tab"
                aria-selected={studioSubView === viewKey}
                data-testid={`studio-subview-${viewKey}`}
                onClick={() => setStudioSubView(viewKey)}
                className={ATELIER_SEGMENT_TAB(studioSubView === viewKey)}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="studio-show-examples-btn"
            onClick={() => setShowExamples((prev) => !prev)}
            className={ATELIER_BTN_SECONDARY}
          >
            {showExamples ? 'Hide Examples' : 'Show Me How'}
          </button>
          {onOpenContextInspector && (
            <button
              type="button"
              onClick={onOpenContextInspector}
              className={ATELIER_BTN_SECONDARY}
            >
              Context ({contextPacketSummary?.includedItems.length ?? 0} chunks)
            </button>
          )}
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border border-pcc-control bg-pcc-surface px-2.5 py-1.5 dark:border-pcc-dark-control dark:bg-pcc-dark-surface">
            <input
              type="checkbox"
              checked={useServerAi}
              disabled={!aiConfigured}
              onChange={(e) => setUseServerAi(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            <span>Use Live AI {aiConfigured ? '' : '(Local E1 Synthesis Active)'}</span>
          </label>
          <button
            type="button"
            data-testid="studio-new-session-btn"
            onClick={() => {
              setStudioSubView('sessions');
              setStoryLabActive(false);
              handleCreateNewSession();
            }}
            className={ATELIER_BTN_PRIMARY}
          >
            + New Session
          </button>
        </div>
      </header>

      {/* Show Me How Quick Examples (`UIRF-04`) */}
      {showExamples && (
        <div className="border-b border-pcc-line bg-pcc-mat px-4 py-2.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
          <div className="mb-1.5 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Starter Workflows — Click to launch a persistent session or advanced tool:
          </div>
          <div className="flex flex-wrap gap-2">
            {SHOW_ME_HOW_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  if (ex.subView === 'toolbelt') {
                    setStudioSubView('toolbelt');
                    setStoryLabActive(false);
                  } else {
                    setStudioSubView('sessions');
                    setStoryLabActive(ex.mode === 'story-lab');
                    handleCreateNewSession({
                      title: ex.label,
                      mode: ex.mode,
                      goal: ex.goal,
                    });
                  }
                  setShowExamples(false);
                }}
                className="rounded-lg border border-pcc-line bg-pcc-surface px-3 py-1.5 text-left transition-colors hover:border-pcc-action dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:border-pcc-dark-action"
              >
                <div className="font-semibold">{ex.label}</div>
                <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{ex.goal}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {statusNotice && (
        <div
          data-testid="studio-status-banner"
          className="flex items-center justify-between gap-2 border-b border-pcc-evidence-ink/30 bg-pcc-evidence/60 px-4 py-1.5 text-xs text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence/45 dark:text-pcc-dark-evidence-ink"
        >
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="rounded px-1.5 py-0.5 text-[11px] font-medium hover:bg-pcc-surface/50 dark:hover:bg-pcc-dark-surface/50"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split: Left Session/Collection Shelf + Spacious Workspace */}
      <div className="grid min-h-0 flex-1 lg:grid-cols-[18rem_minmax(0,1fr)]">
        {/* Left Navigation & Creative Collection Shelf */}
        <aside className="flex min-h-0 flex-col border-b border-pcc-line bg-pcc-surface/80 p-3 text-xs lg:border-b-0 lg:border-r dark:border-pcc-dark-line dark:bg-pcc-dark-surface/80">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-pcc-line bg-pcc-mat p-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
            {([
              ['sessions', `Sessions (${visibleSessions.length})`],
              ['collection', `Collection (${collectionIdeas.length})`],
              ['history', `History (${sessions.length})`],
              ['staged', `Queued`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                data-testid={`studio-shelf-tab-${key}`}
                onClick={() => setShelfTab(key)}
                className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  shelfTab === key
                    ? 'bg-pcc-surface text-pcc-action shadow-xs dark:bg-pcc-dark-surface dark:text-pcc-dark-action'
                    : 'text-pcc-secondary hover:text-pcc-ink dark:text-pcc-dark-secondary dark:hover:text-pcc-dark-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-3 flex-1 space-y-2 overflow-y-auto">
            {shelfTab === 'sessions' && (
              <>
                {visibleSessions.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-pcc-line p-4 text-center text-[11px] text-pcc-muted">
                    No active Creative Sessions yet. Start one with “+ New Session”.
                  </div>
                ) : (
                  visibleSessions.map((sess) => {
                    const isSelected = currentSession?.id === sess.id;
                    const count = allIdeas.filter(
                      (c) => c.sessionId === sess.id && c.status !== 'dismissed'
                    ).length;
                    return (
                      <div
                        key={sess.id}
                        data-testid={`studio-session-item-${sess.id}`}
                        className={`rounded-lg border p-2.5 transition-colors ${
                          isSelected
                            ? 'border-pcc-action bg-pcc-surface shadow-sm dark:bg-pcc-dark-surface'
                            : 'border-pcc-line bg-pcc-canvas/70 hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSessionId?.(sess.id);
                            setSelectedCardIds(new Set());
                          }}
                          className="w-full text-left"
                        >
                          <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                            {sess.title}
                          </div>
                          <div className="mt-0.5 text-[10px] text-pcc-muted">
                            {sess.mode} · {count} idea(s) · {sess.questions.length} Qs
                          </div>
                        </button>
                        <div className="mt-1.5 flex items-center gap-2 text-[10px]">
                          <button
                            type="button"
                            onClick={() =>
                              updateSessionRecord(
                                setCreativeSessionStatus(sess, 'archived')
                              )
                            }
                            className="text-pcc-muted hover:text-pcc-ink"
                          >
                            Archive
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateSessionRecord(
                                setCreativeSessionStatus(sess, 'dismissed')
                              )
                            }
                            className="text-pcc-danger-ink hover:underline dark:text-pcc-dark-danger-ink"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}

            {shelfTab === 'collection' && (
              <div className="space-y-2" data-testid="creative-collection-shelf">
                <input
                  type="text"
                  data-testid="collection-search-input"
                  value={collectionQuery}
                  onChange={(e) => setCollectionQuery(e.target.value)}
                  placeholder="Filter saved ideas or tags…"
                  className={ATELIER_INPUT}
                />
                {collectionIdeas.length === 0 ? (
                  <p className="p-3 text-center text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    Bookmark (“Save for Later”) any Idea Card to keep it in this project’s Creative Collection.
                  </p>
                ) : (
                  collectionIdeas.map((card) => {
                    const ver = getActiveIdeaVersion(card);
                    return (
                      <div
                        key={card.id}
                        className="rounded-lg border border-pcc-line bg-pcc-surface p-2.5 space-y-1 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      >
                        <div className="font-semibold">{ver.title}</div>
                        <div className="line-clamp-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                          {ver.summary}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 pt-1">
                          <span className="rounded bg-pcc-mat px-1.5 py-0.5 text-[10px] dark:bg-pcc-dark-mat">
                            {card.status} · v{ver.versionNumber}
                          </span>
                          {currentSession && (
                            <button
                              type="button"
                              onClick={() =>
                                onReviewUnifiedProposal(
                                  buildUnifiedProposalFromIdeaCard(project, currentSession, card)
                                )
                              }
                              className="font-semibold text-pcc-action hover:underline dark:text-pcc-dark-action"
                            >
                              Preview E3 →
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {shelfTab === 'history' && (
              <div className="space-y-2">
                {sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="rounded-lg border border-pcc-line bg-pcc-canvas p-2 space-y-1 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold">{sess.title}</span>
                      <span className="rounded bg-pcc-surface px-1.5 py-0.5 text-[10px]">
                        {sess.status}
                      </span>
                    </div>
                    <div className="text-[10px] text-pcc-muted">
                      Branches: {sess.branches.length} · Updated{' '}
                      {new Date(sess.updatedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                    {sess.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateSessionRecord(setCreativeSessionStatus(sess, 'active'));
                          onSelectSessionId?.(sess.id);
                        }}
                        className="rounded border border-pcc-line px-2 py-0.5 text-[10px] font-semibold hover:bg-pcc-surface"
                      >
                        Restore Session
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {shelfTab === 'staged' && (
              <div className="space-y-2">
                <div className="text-[11px] text-pcc-muted">
                  Recent Unified Proposals (E3) on this project:{' '}
                  {(project.narrative?.unifiedProposals ?? []).length}
                </div>
                {(project.narrative?.unifiedProposals ?? []).slice(-8).reverse().map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-pcc-line bg-pcc-surface p-2 space-y-1 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                  >
                    <div className="font-semibold">{p.title}</div>
                    <div className="text-[10px] text-pcc-muted">
                      {p.status} · {p.originOperation} · Base r{p.baseRevision}
                    </div>
                    <button
                      type="button"
                      onClick={() => onReviewUnifiedProposal(p)}
                      className="text-[11px] font-semibold text-pcc-action hover:underline"
                    >
                      Open in E3 Review
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {onNavigateToWorldOutput && (
            <button
              type="button"
              onClick={onNavigateToWorldOutput}
              className="mt-3 rounded-lg border border-pcc-line bg-pcc-canvas px-3 py-2 text-left text-[11px] font-medium hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
            >
              Visuals &amp; Concept Art Studio →
            </button>
          )}
        </aside>

        {/* Right Primary Creative Canvas */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 space-y-4">
          {studioSubView === 'compass' && (
            <CreativePreferencesPanel
              project={project}
              onSaveCompass={(nextCompass) => {
                const saved = onSaveCreativeData({ creativeCompass: nextCompass });
                if (!saved) return false;
                if (typeof saved === 'object' && 'then' in saved) {
                  setStatusNotice('Updating Creative Compass in memory (pending durable storage)…');
                  return saved.then((persisted) => {
                    if (persisted === true) {
                      setStatusNotice('Saved Creative Compass, Intensity & Creative DNA preferences.');
                    } else {
                      setStatusNotice('Creative Compass updated in memory, but durable storage failed.');
                    }
                    return persisted;
                  });
                }
                setStatusNotice('Saved Creative Compass, Intensity & Creative DNA preferences.');
                return true;
              }}
              onSaveLocks={(nextLocks) => {
                const saved = onSaveLocks?.(nextLocks);
                if (!saved) return false;
                if (typeof saved === 'object' && 'then' in saved) {
                  setStatusNotice('Updating Hard Structural Locks in memory (pending durable storage)…');
                  return saved.then((persisted) => {
                    if (persisted === true) {
                      setStatusNotice('Updated Hard Structural Locks.');
                    } else {
                      setStatusNotice('Hard Structural Locks updated in memory, but durable storage failed.');
                    }
                    return persisted;
                  });
                }
                setStatusNotice('Updated Hard Structural Locks.');
                return true;
              }}
            />
          )}

          {studioSubView === 'toolbelt' && (
            <AdvancedCreativeToolbelt
              project={project}
              readerPerspectiveState={readerPerspectiveState}
              onExitReaderMode={() => onExitReaderMode?.()}
              onSaveToolbeltData={(patch) => {
                onSaveCreativeData(patch);
              }}
              onStageProposalForReview={onReviewUnifiedProposal}
              onJumpToSection={onJumpToSection}
            />
          )}

          {studioSubView === 'sessions' && (
            <>
              {/* 4 Studio Mode Switcher */}
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {STUDIO_MODE_META.map((item) => {
                  const isLabMode =
                    storyLabActive || currentSession?.mode === 'story-lab';
                  const active =
                    item.id === 'story-lab'
                      ? isLabMode
                      : !storyLabActive && (currentSession?.mode ?? 'discover') === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`studio-mode-btn-${item.id}`}
                      onClick={() => {
                        if (item.id === 'story-lab') {
                          setStoryLabActive(true);
                          ensureWorkingSession('story-lab');
                        } else {
                          setStoryLabActive(false);
                          ensureWorkingSession(item.id);
                        }
                      }}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        active
                          ? 'border-pcc-action bg-pcc-surface shadow-sm ring-1 ring-pcc-action/30 dark:bg-pcc-dark-surface'
                          : 'border-pcc-line bg-pcc-surface/50 hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-surface/50'
                      }`}
                    >
                      <div className="text-xs font-bold text-pcc-ink dark:text-pcc-dark-ink">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                        {item.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>

              {(storyLabActive || currentSession?.mode === 'story-lab') && (
                <StoryLabWorkspace
                  project={project}
                  readerPerspectiveState={readerPerspectiveState}
                  onExitReaderMode={() => onExitReaderMode?.()}
                  onSaveSandboxes={(sandboxes) => onSaveCreativeData({ storyLabSandboxes: sandboxes })}
                  onStageProposalForReview={onReviewUnifiedProposal}
                  onSaveAsAlternativeProject={
                    onSaveAsAlternativeProject ??
                    (async () => ({
                      ok: false,
                      error: 'Alternative Project creation handler is not connected.',
                    }))
                  }
                  onOpenAlternativeProject={onOpenAlternativeProject}
                  onOpenOriginalCompanion={onOpenOriginalCompanion}
                  initialPremise={currentSession?.goal}
                />
              )}

          {/* Scope, Creative Compass & Session Locks Bar */}
          {!(storyLabActive || currentSession?.mode === 'story-lab') && (currentSession ? (
            <div className="pcc-canon-surface rounded-xl p-3.5 space-y-3 text-xs shadow-xs">
              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                    Scope &amp; Focus Target
                  </label>
                  <select
                    aria-label="Scope target scene"
                    value={currentSession.scope.sectionIds[0] ?? ''}
                    onChange={(e) => {
                      const secId = e.target.value;
                      const nextScope = {
                        ...currentSession.scope,
                        kind: secId ? ('section' as const) : ('project' as const),
                        sectionIds: secId ? [secId] : [],
                      };
                      const secIdx = sections.findIndex((s) => s.id === secId);
                      const secObj = secIdx >= 0 ? sections[secIdx] : undefined;
                      nextScope.focusSummary = secId
                        ? `Scene: ${secObj?.title.trim() || `Scene ${secIdx + 1}`}`
                        : 'Whole Project Canon';
                      updateSessionRecord({
                        ...currentSession,
                        scope: nextScope,
                        updatedAt: new Date().toISOString(),
                      });
                    }}
                    className={`${ATELIER_SELECT} mt-1 w-full`}
                  >
                    <option value="">Whole Project / Seed Scope</option>
                    {sections.map((s, idx) => (
                      <option key={s.id} value={s.id}>
                        Scene: {s.title.trim() || `Scene ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                    Creative Intensity
                  </label>
                  <select
                    aria-label="Creative intensity"
                    data-testid="studio-intensity-select"
                    value={currentSession.intensity}
                    onChange={(e) =>
                      updateSessionRecord({
                        ...currentSession,
                        intensity: e.target.value as CreativeIntensityLevel,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className={`${ATELIER_SELECT} mt-1 w-full`}
                  >
                    <option value="subtle">Subtle (Minimal disruption)</option>
                    <option value="balanced">Balanced (Canon-harmonious turns)</option>
                    <option value="bold">Bold (High dramatic escalation)</option>
                    <option value="radical">Radical (Structural What-If)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                    Session Goal / Compass
                  </label>
                  <input
                    type="text"
                    data-testid="studio-goal-input"
                    value={currentSession.goal}
                    onChange={(e) =>
                      updateSessionRecord({
                        ...currentSession,
                        goal: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    placeholder="What should this session explore or solve?"
                    className={`${ATELIER_INPUT} mt-1`}
                  />
                </div>
              </div>

              {/* Session-Scoped Locks (`Deep` disclosure or always visible compact row) */}
              {(disclosureMode === 'deep' || currentSession.sessionLocks.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 border-t border-pcc-line pt-2.5 dark:border-pcc-dark-line">
                  <span className="font-semibold text-pcc-muted dark:text-pcc-dark-muted">
                    Session Locks ({currentSession.sessionLocks.length}):
                  </span>
                  {currentSession.sessionLocks.map((lock) => (
                    <span
                      key={lock.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-pcc-stale-ink/35 bg-pcc-stale/55 px-2 py-0.5 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale/40 dark:text-pcc-dark-stale-ink"
                    >
                      <span>🔒 {lock.targetLabel}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateSessionRecord(
                            removeSessionCreativeLock(currentSession, lock.id)
                          )
                        }
                        className="text-pcc-danger-ink hover:underline dark:text-pcc-dark-danger-ink"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <div className="ml-auto flex items-center gap-1.5">
                    <input
                      type="text"
                      value={sessionLockLabel}
                      onChange={(e) => setSessionLockLabel(e.target.value)}
                      placeholder="Lock entity or rule for this session…"
                      className="rounded-md border border-pcc-control bg-pcc-surface px-2 py-1 text-[11px] dark:border-pcc-dark-control dark:bg-pcc-dark-surface"
                    />
                    <button
                      type="button"
                      disabled={!sessionLockLabel.trim()}
                      onClick={() => {
                        const updated = addSessionCreativeLock(currentSession, {
                          targetKind: 'entity',
                          targetLabel: sessionLockLabel.trim(),
                        });
                        updateSessionRecord(updated);
                        setSessionLockLabel('');
                      }}
                      className={ATELIER_BTN_SECONDARY}
                    >
                      + Session Lock
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="pcc-draft-surface rounded-xl p-6 text-center text-xs space-y-3">
              <div className="font-display text-sm font-bold">Start a Persistent Creative Session</div>
              <p className="mx-auto max-w-lg text-pcc-secondary dark:text-pcc-dark-secondary">
                Every exploration, direction, interview answer, and idea card saves inside your project without creating noisy story revisions.
              </p>
              <button
                type="button"
                data-testid="studio-empty-start-btn"
                onClick={() => handleCreateNewSession()}
                className={ATELIER_BTN_PRIMARY}
              >
                Start Creative Session
              </button>
            </div>
          ))}

          {/* GUIDED EXPLORATION / GRILL ME VIEW (`B4`) */}
          {!(storyLabActive || currentSession?.mode === 'story-lab') && currentSession && currentSession.mode === 'guided' && (
            <div className="space-y-4" data-testid="guided-exploration-view">
              {/* Behavioral Mode + Grounding Bar */}
              <div className="pcc-canon-surface rounded-xl border p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {([
                      ['inspire', 'Inspire Me'],
                      ['explore', 'Explore with Me'],
                      ['grill', 'Grill Me'],
                      ['challenge', 'Challenge Me'],
                    ] as Array<[InterviewBehavioralMode, string]>).map(([mKey, mLabel]) => (
                      <button
                        key={mKey}
                        type="button"
                        data-testid={`interview-mode-${mKey}`}
                        onClick={() =>
                          updateSessionRecord({
                            ...currentSession,
                            interviewMode: mKey,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className={`rounded-lg border px-2.5 py-1.5 font-semibold transition-colors ${
                          currentSession.interviewMode === mKey
                            ? 'border-pcc-action bg-pcc-action text-pcc-action-contrast dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                            : 'border-pcc-line bg-pcc-mat text-pcc-ink hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-surface'
                        }`}
                      >
                        {mLabel}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="guided-next-question-btn"
                      disabled={loadingAction === 'ask-questions'}
                      onClick={() => void handleNextInterviewRound()}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      {loadingAction === 'ask-questions'
                        ? 'Preparing Question…'
                        : activeBranchQuestions.length === 0
                          ? 'Start Question Round 1'
                          : 'Next Adaptive Question →'}
                    </button>
                    <button
                      type="button"
                      data-testid="guided-stop-preview-btn"
                      onClick={handleStopAndPreviewConcept}
                      className="inline-flex min-h-9 items-center rounded-md border border-pcc-evidence-ink/40 bg-pcc-evidence/55 px-3 py-1.5 font-semibold text-pcc-evidence-ink transition-colors hover:bg-pcc-evidence dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence/45 dark:text-pcc-dark-evidence-ink"
                    >
                      Stop &amp; Preview Concept
                    </button>
                    <button
                      type="button"
                      data-testid="guided-brief-btn"
                      onClick={() => setBriefModalOpen(true)}
                      className={ATELIER_BTN_SECONDARY}
                    >
                      Session Brief
                    </button>
                  </div>
                </div>

                {/* E1 Grounded Canon Facts Notice */}
                <div className="pcc-reference-surface rounded-lg p-2.5 text-[11px]">
                  <span className="font-semibold">
                    Established Canon Respected ({knownCanonFacts.length} facts from E1 Index — will not be re-asked):
                  </span>{' '}
                  <span className="text-pcc-muted">
                    {knownCanonFacts.slice(0, 2).join(' · ') ||
                      'No constraining canon facts yet (open seed exploration).'}
                  </span>
                </div>
              </div>

              <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                {/* Left Column: Question Rounds */}
                <div className="space-y-3">
                  {activeBranchQuestions.length === 0 ? (
                    <div className="pcc-draft-surface rounded-xl p-6 text-center text-xs space-y-2">
                      <div className="font-semibold">
                        Voluntary Adaptive Interview Ready ({currentSession.interviewMode.toUpperCase()})
                      </div>
                      <p className="text-pcc-muted">
                        Click “Start Question Round 1” to examine open story tensions without repeating facts already established in your canon.
                      </p>
                    </div>
                  ) : (
                    activeBranchQuestions.map((q) => {
                      const draft = questionDrafts[q.id] ?? {
                        selected: q.selectedOptions,
                        custom: q.customAnswer,
                      };
                      const isEditing =
                        q.answerStatus === 'unanswered' || editingQuestionId === q.id;
                      return (
                        <div
                          key={q.id}
                          data-testid={`guided-question-card-${q.id}`}
                          className="pcc-canon-surface rounded-xl border p-4 space-y-3 text-xs shadow-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="rounded bg-pcc-canvas px-2 py-0.5 font-mono text-[10px] font-semibold uppercase dark:bg-pcc-dark-canvas">
                              Round {q.roundNumber} · {q.mode} · {q.answerStatus}
                            </span>
                            {!isEditing && (
                              <button
                                type="button"
                                data-testid={`guided-edit-answer-btn-${q.id}`}
                                onClick={() => setEditingQuestionId(q.id)}
                                className="rounded border border-pcc-line px-2 py-0.5 text-[11px] font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line"
                              >
                                Revise Answer (Retains Branch)
                              </button>
                            )}
                          </div>

                          <div className="text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
                            {q.question}
                          </div>
                          <p className="text-[11px] text-pcc-muted">
                            <strong>Why this matters:</strong> {q.rationale}
                          </p>

                          {/* Recommended Answer Banner */}
                          <div className="rounded-lg border border-pcc-inference-ink/30 bg-pcc-inference/55 p-2.5 text-[11px] dark:border-pcc-dark-inference-ink/30 dark:bg-pcc-dark-inference/35">
                            <div className="font-semibold text-pcc-inference-ink dark:text-pcc-dark-inference-ink">
                              Recommended Starting Answer: {q.recommendedAnswer}
                            </div>
                            <div className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">{q.recommendedWhy}</div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2.5">
                              <div className="space-y-1.5">
                                {q.options.map((opt) => {
                                  const checked = draft.selected.includes(opt);
                                  return (
                                    <label
                                      key={opt}
                                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-pcc-line bg-pcc-mat/70 px-2.5 py-2 hover:border-pcc-action dark:border-pcc-dark-line dark:bg-pcc-dark-mat/70 dark:hover:border-pcc-dark-action"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                          const nextSelected = checked
                                            ? draft.selected.filter((x) => x !== opt)
                                            : [...draft.selected, opt];
                                          setQuestionDrafts((prev) => ({
                                            ...prev,
                                            [q.id]: { ...draft, selected: nextSelected },
                                          }));
                                        }}
                                        className="h-3.5 w-3.5 rounded"
                                      />
                                      <span>{opt}</span>
                                    </label>
                                  );
                                })}
                              </div>

                              <textarea
                                data-testid={`guided-custom-answer-${q.id}`}
                                value={draft.custom}
                                onChange={(e) =>
                                  setQuestionDrafts((prev) => ({
                                    ...prev,
                                    [q.id]: { ...draft, custom: e.target.value },
                                  }))
                                }
                                rows={2}
                                placeholder="Or write your own nuance / custom answer…"
                                className={ATELIER_INPUT}
                              />

                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  data-testid={`guided-submit-answer-${q.id}`}
                                  onClick={() =>
                                    handleSubmitQuestionAnswer(q.id, 'answered', false)
                                  }
                                  className={ATELIER_BTN_PRIMARY}
                                >
                                  Save Answer
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSubmitQuestionAnswer(q.id, 'answered', true)
                                  }
                                  className="inline-flex min-h-9 items-center rounded-md border border-pcc-inference-ink/40 bg-pcc-inference/45 px-2.5 py-1.5 font-medium text-pcc-inference-ink hover:bg-pcc-inference/70 dark:border-pcc-dark-inference-ink/40 dark:bg-pcc-dark-inference/35 dark:text-pcc-dark-inference-ink"
                                >
                                  Accept Recommended
                                </button>
                                <button
                                  type="button"
                                  data-testid={`guided-skip-mystery-${q.id}`}
                                  onClick={() =>
                                    handleSubmitQuestionAnswer(q.id, 'deferred-mystery', false)
                                  }
                                  className={ATELIER_BTN_SECONDARY}
                                >
                                  Skip / Leave as Open Mystery
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-lg border border-pcc-evidence-ink/30 bg-pcc-evidence/50 p-2.5 dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence/35">
                              <div className="text-[10px] font-semibold uppercase text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                                Recorded Author Decision
                              </div>
                              <div className="mt-0.5 font-medium">
                                {[...q.selectedOptions, q.customAnswer]
                                  .filter(Boolean)
                                  .join(' · ') || 'Left as Open Mystery'}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {outdatedQuestions.length > 0 && (
                    <div
                      data-testid="guided-outdated-branch-section"
                      className="rounded-xl border border-pcc-stale-ink/35 bg-pcc-stale/45 p-3 text-xs space-y-1.5 dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale/35"
                    >
                      <div className="font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                        Retained Earlier Branch Items ({outdatedQuestions.length} marked outdated after backtrack):
                      </div>
                      {outdatedQuestions.map((oq) => (
                        <div key={oq.id} className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                          • Round {oq.roundNumber}: {oq.question} ({oq.selectedOptions.join(', ') || oq.customAnswer || oq.answerStatus})
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Column: Live Non-Canonical Draft Sketch + Concept Preview */}
                <div className="space-y-3">
                  <div
                    data-testid="live-draft-sketch-panel"
                    className="pcc-draft-surface rounded-xl p-4 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold">
                          Live Non-Canonical Draft Sketch
                        </h3>
                        <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                          Shows known canon alongside hypotheses &amp; author choices before any canon edit.
                        </p>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {currentSession.draftSketch.nodes.map((node) => (
                        <div
                          key={node.id}
                          className="rounded-lg border border-pcc-line bg-pcc-surface p-2 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">{node.label}</span>
                            <AtelierStatusBadge tone="neutral" hideGlyph label={node.epistemicLabel} className="font-mono uppercase text-[10px]" />
                          </div>
                          {node.detail && (
                            <p className="mt-0.5 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{node.detail}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {currentSession.conceptPreview && (
                    <div
                      data-testid="concept-preview-card"
                      className="pcc-canon-surface rounded-xl p-4 space-y-3 text-xs shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                          Synthesized Concept Preview (Non-Canonical)
                        </div>
                        <button
                          type="button"
                          data-testid="edit-concept-preview-btn"
                          onClick={() => {
                            if (editingConceptPreview) {
                              setEditingConceptPreview(false);
                            } else {
                              handleStartEditConcept();
                            }
                          }}
                          className="rounded border border-pcc-line px-2 py-0.5 text-[11px] font-semibold text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-line dark:text-pcc-dark-ink"
                        >
                          {editingConceptPreview ? 'Close Editor' : 'Edit Concept Details'}
                        </button>
                      </div>

                      {editingConceptPreview ? (
                        <div className="space-y-2 rounded-lg border border-pcc-line bg-pcc-canvas p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">
                          <label className="block space-y-1">
                            <span className="font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">Concept Title</span>
                            <input
                              type="text"
                              data-testid="concept-preview-title-input"
                              value={conceptPreviewDraft.title}
                              onChange={(e) =>
                                setConceptPreviewDraft((p) => ({ ...p, title: e.target.value }))
                              }
                              className={`${ATELIER_INPUT} w-full text-xs font-semibold`}
                            />
                          </label>

                          <label className="block space-y-1">
                            <span className="font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">Concept Summary / Proposed Prose</span>
                            <textarea
                              data-testid="concept-preview-summary-input"
                              rows={4}
                              value={conceptPreviewDraft.summary}
                              onChange={(e) =>
                                setConceptPreviewDraft((p) => ({ ...p, summary: e.target.value }))
                              }
                              className={`${ATELIER_INPUT} w-full text-xs leading-relaxed`}
                            />
                          </label>

                          <label className="block space-y-1">
                            <span className="font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">Craft / Subtext Note</span>
                            <input
                              type="text"
                              data-testid="concept-preview-craft-note-input"
                              value={conceptPreviewDraft.craftNote}
                              placeholder="Key dramatic subtext, tension or pacing notes…"
                              onChange={(e) =>
                                setConceptPreviewDraft((p) => ({ ...p, craftNote: e.target.value }))
                              }
                              className={`${ATELIER_INPUT} w-full text-xs`}
                            />
                          </label>

                          <label className="block space-y-1">
                            <span className="font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">Open Mysteries / Questions (one per line)</span>
                            <textarea
                              data-testid="concept-preview-questions-input"
                              rows={2}
                              value={conceptPreviewDraft.unresolvedQuestions}
                              placeholder="Unresolved mysteries or dramatic questions…"
                              onChange={(e) =>
                                setConceptPreviewDraft((p) => ({
                                  ...p,
                                  unresolvedQuestions: e.target.value,
                                }))
                              }
                              className={`${ATELIER_INPUT} w-full text-xs`}
                            />
                          </label>

                          <label className="block space-y-1">
                            <span className="font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">Target Manuscript Scene for Adoption</span>
                            <select
                              data-testid="concept-preview-target-scene-select"
                              value={conceptPreviewDraft.targetSectionId}
                              onChange={(e) =>
                                setConceptPreviewDraft((p) => ({
                                  ...p,
                                  targetSectionId: e.target.value,
                                }))
                              }
                              className={`${ATELIER_SELECT} w-full text-xs`}
                            >
                              <option value="">Select scene to adopt into…</option>
                              {sections.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.title || s.kind}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              data-testid="save-concept-preview-btn"
                              onClick={handleSaveConceptDraft}
                              className={ATELIER_BTN_PRIMARY}
                            >
                              Save Concept Edits
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingConceptPreview(false)}
                              className={ATELIER_BTN_SECONDARY}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <h4 className="text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
                            {currentSession.conceptPreview.title}
                          </h4>
                          <p className="leading-relaxed text-pcc-ink dark:text-pcc-dark-ink">
                            {currentSession.conceptPreview.summary}
                          </p>
                          {currentSession.conceptPreview.craftNote && (
                            <p className="rounded border border-pcc-line/70 bg-pcc-mat/40 p-2 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                              <strong>Craft Note:</strong> {currentSession.conceptPreview.craftNote}
                            </p>
                          )}
                          {currentSession.conceptPreview.unresolvedQuestions.length > 0 && (
                            <div className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                              <strong>Open Mysteries:</strong>{' '}
                              {currentSession.conceptPreview.unresolvedQuestions.join(' | ')}
                            </div>
                          )}
                          {sections.length > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                              <span>
                                Target Scene:{' '}
                                <strong>
                                  {sections.find(
                                    (s) =>
                                      s.id ===
                                      (conceptPreviewDraft.targetSectionId ||
                                        currentSession.scope.sectionIds[0] ||
                                        sections[0]?.id)
                                  )?.title || 'Manuscript Scene'}
                                </strong>
                              </span>
                              {onJumpToSection && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const secId =
                                      conceptPreviewDraft.targetSectionId ||
                                      currentSession.scope.sectionIds[0] ||
                                      sections[0]?.id;
                                    if (secId) onJumpToSection(secId);
                                  }}
                                  className="underline text-pcc-action hover:opacity-80"
                                >
                                  Jump to Scene
                                </button>
                              )}
                            </div>
                          )}
                          <div className="flex flex-col gap-1.5 pt-1 sm:flex-row">
                            <button
                              type="button"
                              data-testid="concept-preview-to-e3-btn"
                              onClick={() => handleTurnConceptIntoProposal()}
                              className={`${ATELIER_BTN_PRIMARY} flex-1`}
                            >
                              Convert Concept &amp; Review in E3 →
                            </button>
                            <button
                              type="button"
                              data-testid="concept-preview-adopt-manuscript-btn"
                              onClick={() => handleAdoptConceptDirectlyIntoManuscript()}
                              className={`${ATELIER_BTN_SECONDARY} flex-1`}
                            >
                              Adopt as Manuscript Draft (E3) →
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* DISCOVER / FOCUSED VIEW (`B3`) */}
          {!(storyLabActive || currentSession?.mode === 'story-lab') && currentSession && currentSession.mode !== 'guided' && (
            <div className="space-y-4">
              {/* Step 1: Directions & Custom Dual-Action Box */}
              <div className="pcc-canon-surface rounded-xl border p-4 space-y-3 text-xs shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-bold">
                      Step 1 — Creative Directions ({currentSession.directions.length})
                    </h2>
                    <p className="text-[11px] text-pcc-muted">
                      Select one or more directions, add your own, or append new suggestions without losing current selections.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="studio-suggest-more-directions-btn"
                      disabled={Boolean(loadingAction)}
                      onClick={() => void handleSuggestMoreDirections(false)}
                      className="rounded-lg border border-pcc-line px-2.5 py-1.5 font-semibold hover:bg-pcc-canvas disabled:opacity-50 dark:border-pcc-dark-line"
                    >
                      {loadingAction === 'suggest-directions'
                        ? 'Suggesting…'
                        : 'Suggest More Directions'}
                    </button>
                    <button
                      type="button"
                      data-testid="studio-surprise-me-btn"
                      disabled={Boolean(loadingAction)}
                      onClick={() => void handleSuggestMoreDirections(true)}
                      className="inline-flex min-h-9 items-center rounded-md border border-pcc-stale-ink/40 bg-pcc-stale/55 px-2.5 py-1.5 font-semibold text-pcc-stale-ink transition-colors hover:bg-pcc-stale dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale/40 dark:text-pcc-dark-stale-ink"
                    >
                      Surprise Me
                    </button>
                  </div>
                </div>

                {/* Directions Grid */}
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {currentSession.directions.map((dir) => (
                    <label
                      key={dir.id}
                      data-testid={`direction-card-${dir.id}`}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors ${
                        dir.selected
                          ? 'border-pcc-action bg-pcc-action/10 dark:border-pcc-dark-action dark:bg-pcc-dark-action/15'
                          : 'border-pcc-line bg-pcc-mat/60 hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-mat/60 dark:hover:bg-pcc-dark-surface'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={dir.selected}
                        onChange={() =>
                          updateSessionRecord(
                            toggleCreativeDirection(currentSession, dir.id)
                          )
                        }
                        className="mt-0.5 h-4 w-4 rounded"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          {dir.label}
                        </div>
                        {dir.description && (
                          <div className="mt-0.5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                            {dir.description}
                          </div>
                        )}
                        <div className="mt-1 text-[10px] font-mono uppercase text-pcc-muted dark:text-pcc-dark-muted">
                          {dir.category} · {dir.origin}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>

                {/* Custom Input with Explicit TWO Actions (`Suggest Directions` vs `Generate Idea`) + Develop Selected */}
                <div className="flex flex-col gap-2 border-t border-pcc-line pt-3 sm:flex-row sm:items-center dark:border-pcc-dark-line">
                  <input
                    type="text"
                    data-testid="studio-custom-input"
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Write a custom direction or direct idea spark…"
                    className={`${ATELIER_INPUT} flex-1`}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="studio-custom-suggest-directions-btn"
                      disabled={!customInput.trim() || Boolean(loadingAction)}
                      onClick={() => void handleSuggestMoreDirections(false)}
                      className={ATELIER_BTN_SECONDARY}
                    >
                      + Suggest Directions
                    </button>
                    <button
                      type="button"
                      data-testid="studio-custom-generate-idea-btn"
                      disabled={!customInput.trim() || Boolean(loadingAction)}
                      onClick={() => void handleGenerateDirectIdea()}
                      className="inline-flex min-h-9 items-center rounded-md border border-pcc-inference-ink/40 bg-pcc-inference/50 px-3 py-1.5 font-semibold text-pcc-inference-ink transition-colors hover:bg-pcc-inference/80 disabled:opacity-45 dark:border-pcc-dark-inference-ink/40 dark:bg-pcc-dark-inference/40 dark:text-pcc-dark-inference-ink"
                    >
                      {loadingAction === 'generate-idea'
                        ? 'Generating…'
                        : '★ Generate Idea'}
                    </button>
                    <button
                      type="button"
                      data-testid="studio-develop-selected-btn"
                      disabled={Boolean(loadingAction)}
                      onClick={() => void handleDiscoverFromSelectedDirections()}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      {loadingAction === 'discover'
                        ? 'Discovering…'
                        : 'Develop with Selected Directions'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 2: Concrete Idea Cards & Multi-Select Toolbar (`GS-04`, `B3`) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-sm font-bold">
                      Step 2 — Idea Cards ({sessionIdeas.length})
                    </h2>
                    {dismissedCount > 0 && (
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                        <input
                          type="checkbox"
                          checked={showDismissedIdeas}
                          onChange={(e) => setShowDismissedIdeas(e.target.checked)}
                          className="h-3.5 w-3.5 rounded"
                        />
                        Show {dismissedCount} dismissed
                      </label>
                    )}
                  </div>

                  {/* Multi-Select Batch Toolbar (`GS-04`) */}
                  {selectedCardIds.size > 0 && (
                    <div
                      data-testid="studio-multi-select-toolbar"
                      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-pcc-action/40 bg-pcc-surface px-2.5 py-1.5 shadow-xs dark:border-pcc-dark-action/40 dark:bg-pcc-dark-surface"
                    >
                      <span className="font-semibold text-pcc-action dark:text-pcc-dark-action">
                        {selectedCardIds.size} selected:
                      </span>
                      {selectedCardIds.size >= 2 && (
                        <>
                          <button
                            type="button"
                            data-testid="studio-combine-selected-btn"
                            disabled={loadingAction === 'combine'}
                            onClick={() => void handleCombineSelectedCards()}
                            className="rounded border border-pcc-line px-2 py-0.5 font-semibold hover:bg-pcc-mat dark:border-pcc-dark-line dark:hover:bg-pcc-dark-mat"
                          >
                            Combine Selected
                          </button>
                          <button
                            type="button"
                            data-testid="studio-compare-selected-btn"
                            onClick={() => setComparingCardsOpen((prev) => !prev)}
                            className="rounded border border-pcc-line px-2 py-0.5 font-semibold hover:bg-pcc-mat dark:border-pcc-dark-line dark:hover:bg-pcc-dark-mat"
                          >
                            {comparingCardsOpen ? 'Close Compare' : 'Compare'}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdeas = allIdeas.map((c) =>
                            selectedCardIds.has(c.id)
                              ? setIdeaCardStatus(c, 'bookmarked')
                              : c
                          );
                          updateSessionRecord(currentSession, nextIdeas);
                          setStatusNotice(`Saved ${selectedCardIds.size} card(s) to Creative Collection.`);
                        }}
                        className="rounded border border-pcc-line px-2 py-0.5 font-medium hover:bg-pcc-mat dark:border-pcc-dark-line dark:hover:bg-pcc-dark-mat"
                      >
                        Save to Collection
                      </button>
                      <button
                        type="button"
                        data-testid="studio-batch-preview-e3-btn"
                        onClick={() => {
                          const chosen = sessionIdeas.filter((c) => selectedCardIds.has(c.id));
                          if (chosen.length === 0) return;
                          onReviewUnifiedProposal(
                            buildAggregateUnifiedProposalFromCards(
                              project,
                              currentSession,
                              chosen
                            )
                          );
                        }}
                        className="rounded bg-pcc-action px-2.5 py-0.5 font-bold text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
                      >
                        Preview Batch in E3 →
                      </button>
                    </div>
                  )}
                </div>

                {/* Side-by-side comparison drawer */}
                {comparingCardsOpen && selectedCardIds.size >= 2 && (
                  <div
                    data-testid="studio-compare-cards-panel"
                    className="pcc-reference-surface grid gap-3 rounded-xl p-3.5 md:grid-cols-2"
                  >
                    {sessionIdeas
                      .filter((c) => selectedCardIds.has(c.id))
                      .map((card) => {
                        const ver = getActiveIdeaVersion(card);
                        return (
                          <div
                            key={card.id}
                            className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs space-y-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                          >
                            <div className="font-bold">{ver.title} (v{ver.versionNumber})</div>
                            <div>{ver.summary}</div>
                            <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{ver.rationale}</div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {sessionIdeas.length === 0 ? (
                  <div className="pcc-draft-surface rounded-xl p-6 text-center text-xs text-pcc-muted">
                    Select creative directions above and click “Develop with Selected Directions” or type your own spark and click “★ Generate Idea”.
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {sessionIdeas.map((card) => {
                      const activeVer = getActiveIdeaVersion(card);
                      const isSelected = selectedCardIds.has(card.id);
                      const isEditing = editingCardId === card.id;
                      const isDeveloping = developingCardId === card.id;

                      return (
                        <article
                          key={card.id}
                          data-testid={`idea-card-${card.id}`}
                          className={`pcc-draft-surface flex flex-col justify-between gap-3 rounded-xl p-4 text-xs shadow-sm ${
                            card.status === 'dismissed' ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-sm text-pcc-ink dark:text-pcc-dark-ink">
                                <input
                                  type="checkbox"
                                  data-testid={`select-idea-card-${card.id}`}
                                  checked={isSelected}
                                  onChange={() => {
                                    setSelectedCardIds((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(card.id)) next.delete(card.id);
                                      else next.add(card.id);
                                      return next;
                                    });
                                  }}
                                  className="h-4 w-4 rounded"
                                />
                                <span>{activeVer.title}</span>
                              </label>
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="rounded bg-pcc-surface px-1.5 py-0.5 font-mono text-[10px] uppercase border border-pcc-line dark:bg-pcc-dark-surface dark:border-pcc-dark-line">
                                  {activeVer.epistemicStatus}
                                </span>
                                <span className="rounded bg-pcc-surface px-1.5 py-0.5 font-mono text-[10px] border border-pcc-line dark:bg-pcc-dark-surface dark:border-pcc-dark-line">
                                  {card.status}
                                </span>
                              </div>
                            </div>

                            {/* Version Lineage Pills (`v1`, `v2`, ...) */}
                            {card.versions.length > 1 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] text-pcc-muted">Versions:</span>
                                {card.versions.map((ver) => (
                                  <button
                                    key={ver.versionId}
                                    type="button"
                                    onClick={() => {
                                      const updated = selectIdeaCardVersion(card, ver.versionId);
                                      updateSessionRecord(
                                        currentSession,
                                        allIdeas.map((c) => (c.id === card.id ? updated : c))
                                      );
                                    }}
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                      ver.versionId === card.activeVersionId
                                        ? 'bg-pcc-action font-bold text-pcc-action-contrast dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                                        : 'bg-pcc-surface text-pcc-muted border border-pcc-line dark:bg-pcc-dark-surface dark:border-pcc-dark-line dark:text-pcc-dark-muted'
                                    }`}
                                  >
                                    v{ver.versionNumber}
                                  </button>
                                ))}
                              </div>
                            )}

                            {isEditing ? (
                              <div className="space-y-2 rounded-lg border border-pcc-line bg-pcc-surface p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                                <input
                                  type="text"
                                  data-testid={`edit-idea-title-${card.id}`}
                                  value={editDraft.title}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({ ...prev, title: e.target.value }))
                                  }
                                  className="w-full rounded border border-pcc-control bg-pcc-mat px-2 py-1 text-xs dark:border-pcc-dark-control dark:bg-pcc-dark-mat"
                                />
                                <textarea
                                  data-testid={`edit-idea-summary-${card.id}`}
                                  value={editDraft.summary}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({ ...prev, summary: e.target.value }))
                                  }
                                  rows={3}
                                  className="w-full rounded border border-pcc-control bg-pcc-mat px-2 py-1 text-xs dark:border-pcc-dark-control dark:bg-pcc-dark-mat"
                                />
                                <input
                                  type="text"
                                  value={editDraft.tags}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({ ...prev, tags: e.target.value }))
                                  }
                                  placeholder="Comma-separated tags (e.g. betrayal, act-2)"
                                  className="w-full rounded border border-pcc-control bg-pcc-mat px-2 py-1 text-[11px] dark:border-pcc-dark-control dark:bg-pcc-dark-mat"
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    data-testid={`save-edit-idea-${card.id}`}
                                    onClick={() => {
                                      const updated = updateCreativeIdeaCardContent(card, {
                                        title: editDraft.title,
                                        summary: editDraft.summary,
                                        rationale: editDraft.rationale,
                                        tags: editDraft.tags
                                          .split(',')
                                          .map((t) => t.trim())
                                          .filter(Boolean),
                                        notes: editDraft.notes,
                                        createNewVersion: true,
                                      });
                                      updateSessionRecord(
                                        currentSession,
                                        allIdeas.map((c) => (c.id === card.id ? updated : c))
                                      );
                                      setEditingCardId(null);
                                      setStatusNotice(`Saved manual edit as v${getActiveIdeaVersion(updated).versionNumber}.`);
                                    }}
                                    className="rounded bg-pcc-action px-2.5 py-1 text-[11px] font-semibold text-pcc-action-contrast dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast"
                                  >
                                    Save as New Version
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCardId(null)}
                                    className="rounded border border-pcc-line px-2 py-1 text-[11px] dark:border-pcc-dark-line"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p className="leading-relaxed text-pcc-ink dark:text-pcc-dark-ink">
                                  {activeVer.summary}
                                </p>
                                <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                                  <strong>Grounding &amp; Rationale:</strong> {activeVer.rationale}
                                </p>
                                {activeVer.alternativeExplanation && (
                                  <div className="rounded border border-pcc-inference-ink/30 bg-pcc-inference/50 p-2 text-[11px] text-pcc-ink dark:border-pcc-dark-inference-ink/30 dark:bg-pcc-dark-inference/35 dark:text-pcc-dark-ink">
                                    <strong>Structural Reframing:</strong>{' '}
                                    {activeVer.alternativeExplanation}
                                  </div>
                                )}
                                {activeVer.challengeCritique && (
                                  <div className="whitespace-pre-wrap rounded border border-pcc-stale-ink/30 bg-pcc-stale/50 p-2 text-[11px] text-pcc-ink dark:border-pcc-dark-stale-ink/30 dark:bg-pcc-dark-stale/35 dark:text-pcc-dark-ink">
                                    <strong>Stress-Test Challenge:</strong>{' '}
                                    {activeVer.challengeCritique}
                                  </div>
                                )}
                                {activeVer.craftNote && (
                                  <div className="text-[11px] italic text-pcc-muted dark:text-pcc-dark-muted">
                                    Craft note: {activeVer.craftNote}
                                  </div>
                                )}
                              </>
                            )}

                            {isDeveloping && (
                              <div className="space-y-1.5 rounded-lg border border-pcc-line bg-pcc-surface p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                                <input
                                  type="text"
                                  data-testid={`develop-note-input-${card.id}`}
                                  value={developNote}
                                  onChange={(e) => setDevelopNote(e.target.value)}
                                  placeholder="Optional refinement instruction (e.g. heighten dialogue tension)…"
                                  className="w-full rounded border border-pcc-control bg-pcc-mat px-2 py-1 text-xs dark:border-pcc-dark-control dark:bg-pcc-dark-mat"
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    data-testid={`confirm-develop-btn-${card.id}`}
                                    disabled={loadingAction === `develop-${card.id}`}
                                    onClick={() => void handleDevelopCardFurther(card)}
                                    className="rounded bg-pcc-action px-2.5 py-1 text-[11px] font-semibold text-pcc-action-contrast dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast"
                                  >
                                    Generate Linked Version
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDevelopingCardId(null)}
                                    className="rounded border border-pcc-line px-2 py-1 text-[11px] dark:border-pcc-dark-line"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Card Action Bar */}
                          <div className="flex flex-wrap items-center gap-1.5 border-t border-pcc-line/70 pt-2.5 dark:border-pcc-dark-line/70">
                            <button
                              type="button"
                              data-testid={`card-preview-e3-btn-${card.id}`}
                              onClick={() =>
                                onReviewUnifiedProposal(
                                  buildUnifiedProposalFromIdeaCard(
                                    project,
                                    currentSession,
                                    card
                                  )
                                )
                              }
                              className="rounded-md bg-pcc-action px-2.5 py-1 text-[11px] font-bold text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
                            >
                              Preview &amp; Apply in E3
                            </button>
                            <button
                              type="button"
                              data-testid={`card-edit-btn-${card.id}`}
                              onClick={() => {
                                setEditingCardId(card.id);
                                setEditDraft({
                                  title: activeVer.title,
                                  summary: activeVer.summary,
                                  rationale: activeVer.rationale,
                                  tags: card.tags.join(', '),
                                  notes: card.notes,
                                });
                              }}
                              className="rounded-md border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat"
                            >
                              Edit Idea
                            </button>
                            <button
                              type="button"
                              data-testid={`card-regenerate-btn-${card.id}`}
                              disabled={loadingAction === `regen-${card.id}`}
                              onClick={() => void handleRegenerateSingleCard(card)}
                              className="rounded-md border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat"
                            >
                              {loadingAction === `regen-${card.id}` ? 'Regen…' : 'Regenerate'}
                            </button>
                            <button
                              type="button"
                              data-testid={`card-develop-btn-${card.id}`}
                              onClick={() => setDevelopingCardId(isDeveloping ? null : card.id)}
                              className="rounded-md border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat"
                            >
                              Develop Further
                            </button>
                            <button
                              type="button"
                              data-testid={`card-bookmark-btn-${card.id}`}
                              onClick={() => {
                                const nextStatus =
                                  card.status === 'bookmarked' ? 'draft' : 'bookmarked';
                                updateSessionRecord(
                                  currentSession,
                                  allIdeas.map((c) =>
                                    c.id === card.id ? setIdeaCardStatus(c, nextStatus) : c
                                  )
                                );
                              }}
                              className="rounded-md border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat"
                            >
                              {card.status === 'bookmarked' ? 'Saved ✓' : 'Save for Later'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCardReflection(card, 'explain-differently')
                              }
                              className="rounded-md border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat"
                            >
                              Explain Differently
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCardReflection(card, 'challenge-idea')
                              }
                              className="rounded-md border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat"
                            >
                              Challenge
                            </button>
                            {card.status === 'dismissed' ? (
                              <button
                                type="button"
                                data-testid={`card-restore-btn-${card.id}`}
                                onClick={() =>
                                  updateSessionRecord(
                                    currentSession,
                                    allIdeas.map((c) =>
                                      c.id === card.id
                                        ? restoreDismissedIdeaCard(c)
                                        : c
                                    )
                                  )
                                }
                                className="rounded-md border border-pcc-evidence-ink/40 px-2 py-1 text-[11px] font-semibold text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/40 dark:text-pcc-dark-evidence-ink"
                              >
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                data-testid={`card-dismiss-btn-${card.id}`}
                                onClick={() =>
                                  updateSessionRecord(
                                    currentSession,
                                    allIdeas.map((c) =>
                                      c.id === card.id
                                        ? setIdeaCardStatus(c, 'dismissed')
                                        : c
                                    )
                                  )
                                }
                                className="rounded-md border border-pcc-danger-ink/35 px-2 py-1 text-[11px] text-pcc-danger-ink hover:bg-pcc-danger/50 dark:border-pcc-dark-danger-ink/35 dark:text-pcc-dark-danger-ink dark:hover:bg-pcc-dark-danger/40"
                              >
                                Dismiss
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
            </>
          )}
        </div>
      </div>

      {/* Session Brief / Handoff Modal (`CE-09.1`) */}
      {briefModalOpen && currentSession && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-pcc-ink/45 p-4 backdrop-blur-xs dark:bg-pcc-dark-canvas/80"
          role="dialog"
          aria-modal="true"
          aria-label="Creative Session Brief"
          data-testid="creative-session-brief-modal"
          onClick={(event) => {
            if (event.target === event.currentTarget) setBriefModalOpen(false);
          }}
        >
          <div className="pcc-canon-surface flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl text-pcc-ink shadow-2xl dark:text-pcc-dark-ink">
            <div className="flex items-center justify-between border-b border-pcc-line px-5 py-3 dark:border-pcc-dark-line">
              <h3 className="font-display text-sm font-bold">Creative Session Brief &amp; Handoff</h3>
              <button
                type="button"
                onClick={() => setBriefModalOpen(false)}
                className={ATELIER_BTN_SECONDARY}
              >
                Close
              </button>
            </div>
            <pre className="flex-1 overflow-y-auto whitespace-pre-wrap p-5 font-mono text-xs leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
              {activeSessionBriefMarkdown}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
};
