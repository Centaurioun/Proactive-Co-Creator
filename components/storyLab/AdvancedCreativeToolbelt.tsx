import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Eye,
  GitMerge,
  KeyRound,
  Link2,
  Plus,
  Search,
  Sparkles,
  Sprout,
  Trash2,
} from './StoryLabIcons';
import type { CreativeProject } from '../../shared/types';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes';
import type {
  ConnectionHypothesisRecord,
  ConnectionLinkCategory,
  ForeshadowingPlanRecord,
  MysteryBoardItem,
  StorySeedRecord,
  TensionBeatAnnotation,
  TensionQualitativeLevel,
} from '../../shared/storyLabTypes';
import {
  buildCharacterPerspectiveAnalysis,
  buildConnectionHypothesisProposal,
  buildCrossPollinationSeeds,
  buildForeshadowingPlan,
  buildMysteryBoardSnapshot,
  buildThemeWeaverAnalysis,
  combineConnectionHypotheses,
  computeNarrativeTensionMap,
  createMysteryBoardItem,
  discoverLocalConnections,
  discoverRemoteAiConnections,
  discoverRemoteAiStorySeeds,
  generateRemoteAiCharacterPerspective,
  generateRemoteAiCrossPollinationSeeds,
  generateRemoteAiForeshadowingPlan,
  generateRemoteAiMysteryItems,
  generateRemoteAiThemeWeaverInsights,
  listSelectableStoryElements,
  scanLocalStorySeeds,
  setStorySeedStatus,
  stageForeshadowingPlanAsProposal,
  stageMysteryBoardItemAsProposal,
  stageStorySeedAsProposal,
  updateConnectionHypothesisRecord,
  updateForeshadowingPlanRecord,
  updateMysteryBoardItem,
  updateStorySeedRecord,
  type CharacterPerspectiveAnalysis,
  type CrossPollinationSeed,
  type ThemeWeaverInsight,
} from '../../lib/narrative/creative/advancedCreativeTools';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { guardActionUnderReaderScope, type ReaderPerspectiveState } from '../../lib/narrative/readerScope';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_QUIET,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  AtelierEmptyState,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

type ToolbeltTab =
  | 'connections'
  | 'seeds'
  | 'foreshadowing'
  | 'mystery'
  | 'perspectives'
  | 'tension-themes';

interface AdvancedCreativeToolbeltProps {
  project: CreativeProject;
  readerPerspectiveState: ReaderPerspectiveState;
  onExitReaderMode: () => void;
  onSaveToolbeltData: (patch: {
    connectionHypotheses?: ConnectionHypothesisRecord[];
    storySeeds?: StorySeedRecord[];
    foreshadowingPlans?: ForeshadowingPlanRecord[];
    mysteryBoard?: MysteryBoardItem[];
    tensionAnnotations?: TensionBeatAnnotation[];
  }) => void;
  onStageProposalForReview: (proposal: UnifiedProposal) => void;
  onOpenStoryLabWithPremise?: (premise: string) => void;
  onJumpToSection?: (sectionId: string) => void;
}

const LINK_CATEGORIES: Array<{ id: ConnectionLinkCategory; label: string }> = [
  { id: 'causal', label: 'Causal' },
  { id: 'temporal', label: 'Temporal' },
  { id: 'psychological', label: 'Psychological' },
  { id: 'scientific', label: 'Mechanistic' },
  { id: 'mystical', label: 'Mythic / Uncanny' },
  { id: 'symbolic', label: 'Symbolic' },
];

export const AdvancedCreativeToolbelt: React.FC<AdvancedCreativeToolbeltProps> = ({
  project,
  readerPerspectiveState,
  onExitReaderMode,
  onSaveToolbeltData,
  onStageProposalForReview,
  onOpenStoryLabWithPremise,
}) => {
  const [activeTab, setActiveTab] = useState<ToolbeltTab>('connections');
  const [pendingAiTask, setPendingAiTask] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // D-18 Author-only guard under Reader Mode
  const readerGuard = guardActionUnderReaderScope(
    'advanced-creative-toolbelt',
    readerPerspectiveState
  );

  // Connection Discovery state
  const selectableElements = useMemo(() => listSelectableStoryElements(project), [project]);
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<ConnectionLinkCategory[]>([
    'causal',
    'temporal',
    'psychological',
    'scientific',
    'mystical',
    'symbolic',
  ]);
  const [connectionCustomDirection, setConnectionCustomDirection] = useState('');
  const [selectedConnectionIdsForCombine, setSelectedConnectionIdsForCombine] = useState<string[]>([]);
  const [showDismissedConnections, setShowDismissedConnections] = useState(false);
  const savedConnections = useMemo(
    () => project.narrative?.connectionHypotheses ?? [],
    [project.narrative?.connectionHypotheses]
  );
  const visibleConnections = useMemo(
    () =>
      showDismissedConnections
        ? savedConnections
        : savedConnections.filter((c) => c.status !== 'dismissed'),
    [savedConnections, showDismissedConnections]
  );

  // Story Seeds state
  const savedSeeds = useMemo(
    () => project.narrative?.storySeeds ?? [],
    [project.narrative?.storySeeds]
  );
  const [lastSeedCoverage, setLastSeedCoverage] = useState<string | null>(null);
  const [seedCustomFocus, setSeedCustomFocus] = useState('');
  const [showDismissedSeeds, setShowDismissedSeeds] = useState(false);
  const visibleSeeds = useMemo(
    () =>
      showDismissedSeeds
        ? savedSeeds
        : savedSeeds.filter((s) => s.status !== 'dismissed'),
    [savedSeeds, showDismissedSeeds]
  );

  // Foreshadowing Architect state
  const sections = useMemo(() => manuscriptSections(project), [project]);
  const [foreshadowDir, setForeshadowDir] = useState<'forward-from-clue' | 'reverse-from-ending'>(
    'forward-from-clue'
  );
  const [foreshadowAnchor, setForeshadowAnchor] = useState('');
  const [setupSectionId, setSetupSectionId] = useState(sections[0]?.id ?? '');
  const [payoffSectionId, setPayoffSectionId] = useState(
    sections[Math.max(0, sections.length - 1)]?.id ?? ''
  );
  const [showDismissedForeshadowing, setShowDismissedForeshadowing] = useState(false);
  const savedForeshadowing = useMemo(
    () => project.narrative?.foreshadowingPlans ?? [],
    [project.narrative?.foreshadowingPlans]
  );
  const visibleForeshadowing = useMemo(
    () =>
      showDismissedForeshadowing
        ? savedForeshadowing
        : savedForeshadowing.filter((f) => f.status !== 'dismissed'),
    [savedForeshadowing, showDismissedForeshadowing]
  );

  // Mystery Builder state
  const mysterySnapshot = useMemo(() => buildMysteryBoardSnapshot(project), [project]);
  const [mysteryKind, setMysteryKind] = useState<MysteryBoardItem['kind']>('clue');
  const [mysteryLabel, setMysteryLabel] = useState('');
  const [mysteryDetail, setMysteryDetail] = useState('');
  const [mysteryReveal, setMysteryReveal] = useState('');

  // Character Intelligence & Cross-Pollination state
  const characterEntities = useMemo(
    () =>
      (project.snapshot.entities ?? []).filter(
        (e) => !e.excluded && e.category !== 'scene'
      ),
    [project.snapshot.entities]
  );
  const [selectedCharId, setSelectedCharId] = useState<string>(
    characterEntities[0]?.id ?? characterEntities[0]?.name ?? ''
  );
  const [selectedCharTargetSectionId, setSelectedCharTargetSectionId] = useState<string>(
    sections[0]?.id ?? ''
  );
  const [aiPerspectiveOverride, setAiPerspectiveOverride] =
    useState<CharacterPerspectiveAnalysis | null>(null);
  const localPerspectiveAnalysis = useMemo(
    () => (selectedCharId ? buildCharacterPerspectiveAnalysis(project, selectedCharId) : null),
    [project, selectedCharId]
  );
  const perspectiveAnalysis =
    aiPerspectiveOverride && aiPerspectiveOverride.entityId === localPerspectiveAnalysis?.entityId
      ? aiPerspectiveOverride
      : localPerspectiveAnalysis;

  const [xpolDomain, setXpolDomain] = useState<CrossPollinationSeed['domain']>('psychology');
  const [xpolCustomFocus, setXpolCustomFocus] = useState('');
  const [aiXpolSeeds, setAiXpolSeeds] = useState<CrossPollinationSeed[]>([]);
  const localCrossPollinationSeeds = useMemo(
    () =>
      buildCrossPollinationSeeds(
        xpolDomain,
        xpolCustomFocus.trim() ||
          project.snapshot.storyBible.centralConflict?.value ||
          project.name
      ),
    [xpolDomain, xpolCustomFocus, project.snapshot.storyBible.centralConflict?.value, project.name]
  );
  const crossPollinationSeeds = useMemo(
    () => [...aiXpolSeeds.filter((s) => s.domain === xpolDomain), ...localCrossPollinationSeeds],
    [aiXpolSeeds, xpolDomain, localCrossPollinationSeeds]
  );

  // Tension Map & Theme Weaver
  const tensionRows = useMemo(() => computeNarrativeTensionMap(project), [project]);
  const localThemeInsights = useMemo(() => buildThemeWeaverAnalysis(project), [project]);
  const [themeCustomFocus, setThemeCustomFocus] = useState('');
  const [aiThemeInsights, setAiThemeInsights] = useState<ThemeWeaverInsight[] | null>(null);
  const themeInsights = aiThemeInsights ?? localThemeInsights;

  if (!readerGuard.allowed) {
    return (
      <div
        className="rounded-xl border border-pcc-stale-ink/40 bg-pcc-stale/60 p-6 text-pcc-stale-ink dark:border-pcc-dark-stale-ink/40 dark:bg-pcc-dark-stale/45 dark:text-pcc-dark-stale-ink"
        data-testid="toolbelt-reader-mode-gate"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-pcc-stale-ink dark:text-pcc-dark-stale-ink" />
          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold">
              Reader Mode Active — Advanced Creative Tools Require Author Mode
            </h3>
            <p className="text-xs leading-relaxed opacity-90">{readerGuard.reason}</p>
            <button
              type="button"
              onClick={onExitReaderMode}
              className={ATELIER_BTN_PRIMARY}
            >
              Exit Reader Mode to Unlock Author Tools
            </button>
          </div>
        </div>
      </div>
    );
  }

  const toggleElement = (id: string) => {
    setSelectedElementIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 12)
    );
  };

  const toggleCategory = (cat: ConnectionLinkCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((x) => x !== cat) : [...prev, cat]
    );
  };

  const handleDiscoverLocalConnections = () => {
    if (selectedElementIds.length < 2) return;
    setAiError(null);
    const discovered = discoverLocalConnections(
      project,
      selectedElementIds,
      selectedCategories,
      connectionCustomDirection
    );
    // Preserve all author connection hypotheses without silent truncation
    onSaveToolbeltData({
      connectionHypotheses: [...discovered, ...savedConnections],
    });
  };

  const handleDiscoverRemoteAiConnections = async () => {
    if (selectedElementIds.length < 2) return;
    setAiError(null);
    setPendingAiTask('connections');
    try {
      const discovered = await discoverRemoteAiConnections(
        project,
        selectedElementIds,
        selectedCategories,
        connectionCustomDirection
      );
      onSaveToolbeltData({
        connectionHypotheses: [...discovered, ...savedConnections],
      });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Connection Discovery failed (no local substitute fabricated).'
      );
    } finally {
      setPendingAiTask(null);
    }
  };

  const handleCombineSelectedConnections = () => {
    const combined = combineConnectionHypotheses(savedConnections, selectedConnectionIdsForCombine);
    if (!combined) return;
    onSaveToolbeltData({
      connectionHypotheses: [combined, ...savedConnections],
    });
    setSelectedConnectionIdsForCombine([]);
  };

  const handleRunLocalSeedScan = () => {
    setAiError(null);
    const res = scanLocalStorySeeds(project);
    setLastSeedCoverage(res.coverageScope);
    const existingKeys = new Set(savedSeeds.map((s) => `${s.sectionId}::${s.detailLabel}`));
    const merged = [
      ...res.seeds.filter((s) => !existingKeys.has(`${s.sectionId}::${s.detailLabel}`)),
      ...savedSeeds,
    ];
    // Preserve all story seeds without silent truncation
    onSaveToolbeltData({ storySeeds: merged });
  };

  const handleRunRemoteAiSeedScan = async () => {
    setAiError(null);
    setPendingAiTask('seeds');
    try {
      const res = await discoverRemoteAiStorySeeds(project, seedCustomFocus);
      setLastSeedCoverage(res.coverageScope);
      onSaveToolbeltData({
        storySeeds: [...res.seeds, ...savedSeeds],
      });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Story Seeds scan failed (no local substitute fabricated).'
      );
    } finally {
      setPendingAiTask(null);
    }
  };

  const handleCreateLocalForeshadowPlan = () => {
    if (!foreshadowAnchor.trim()) return;
    setAiError(null);
    const plan = buildForeshadowingPlan(project, {
      direction: foreshadowDir,
      anchorLabel: foreshadowAnchor,
      setupSectionId: setupSectionId || undefined,
      payoffSectionId: payoffSectionId || undefined,
    });
    // Preserve all foreshadowing plans without silent truncation
    onSaveToolbeltData({
      foreshadowingPlans: [plan, ...savedForeshadowing],
    });
    setForeshadowAnchor('');
  };

  const handleCreateRemoteAiForeshadowPlan = async () => {
    if (!foreshadowAnchor.trim()) return;
    setAiError(null);
    setPendingAiTask('foreshadowing');
    try {
      const plan = await generateRemoteAiForeshadowingPlan(project, {
        direction: foreshadowDir,
        anchorLabel: foreshadowAnchor,
        setupSectionId: setupSectionId || undefined,
        payoffSectionId: payoffSectionId || undefined,
      });
      onSaveToolbeltData({
        foreshadowingPlans: [plan, ...savedForeshadowing],
      });
      setForeshadowAnchor('');
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Foreshadowing Architect failed (no local substitute fabricated).'
      );
    } finally {
      setPendingAiTask(null);
    }
  };

  const handleAddMysteryItem = () => {
    if (!mysteryLabel.trim()) return;
    setAiError(null);
    const item = createMysteryBoardItem({
      kind: mysteryKind,
      label: mysteryLabel,
      detail: mysteryDetail,
      revealTiming: mysteryReveal || 'Unscheduled',
    });
    onSaveToolbeltData({
      mysteryBoard: [item, ...mysterySnapshot.items],
    });
    setMysteryLabel('');
    setMysteryDetail('');
    setMysteryReveal('');
  };

  const handleGenerateRemoteAiMysteryItems = async () => {
    setAiError(null);
    setPendingAiTask('mystery');
    try {
      const generated = await generateRemoteAiMysteryItems(
        project,
        `${mysteryLabel} ${mysteryDetail}`.trim()
      );
      onSaveToolbeltData({
        mysteryBoard: [...generated, ...mysterySnapshot.items],
      });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Mystery Builder failed (no local substitute fabricated).'
      );
    } finally {
      setPendingAiTask(null);
    }
  };

  const handleGenerateRemoteAiCharacterPerspective = async () => {
    if (!selectedCharId) return;
    setAiError(null);
    setPendingAiTask('perspective');
    try {
      const result = await generateRemoteAiCharacterPerspective(
        project,
        selectedCharId,
        selectedCharTargetSectionId || undefined
      );
      setAiPerspectiveOverride(result);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Character Perspective synthesis failed (no local substitute fabricated).'
      );
    } finally {
      setPendingAiTask(null);
    }
  };

  const handleGenerateRemoteAiCrossPollination = async () => {
    setAiError(null);
    setPendingAiTask('xpol');
    try {
      const seeds = await generateRemoteAiCrossPollinationSeeds(
        project,
        xpolDomain,
        xpolCustomFocus.trim() ||
          project.snapshot.storyBible.centralConflict?.value ||
          project.name
      );
      setAiXpolSeeds((prev) => [...seeds, ...prev]);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Cross-Pollination failed (no local substitute fabricated).'
      );
    } finally {
      setPendingAiTask(null);
    }
  };

  const handleGenerateRemoteAiThemeWeaver = async () => {
    setAiError(null);
    setPendingAiTask('themes');
    try {
      const insights = await generateRemoteAiThemeWeaverInsights(project, themeCustomFocus);
      setAiThemeInsights(insights);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Live AI Theme Weaver failed (no local substitute fabricated).'
      );
    } finally {
      setPendingAiTask(null);
    }
  };

  const handleUpdateTensionLevel = (sectionId: string, level: TensionQualitativeLevel) => {
    const existing = project.narrative?.tensionAnnotations ?? [];
    const others = existing.filter((a) => a.sectionId !== sectionId);
    const prev = existing.find((a) => a.sectionId === sectionId);
    onSaveToolbeltData({
      tensionAnnotations: [
        ...others,
        {
          sectionId,
          tensionLevel: level,
          authorNote: prev?.authorNote ?? '',
          updatedAt: new Date().toISOString(),
        },
      ],
    });
  };

  return (
    <div className="space-y-4 text-pcc-ink dark:text-pcc-dark-ink" data-testid="advanced-creative-toolbelt">
      {/* Toolbelt Sub-navigation */}
      <nav
        aria-label="Advanced creative tools"
        className="border-b border-pcc-line pb-3 dark:border-pcc-dark-line"
      >
        <div className={ATELIER_SEGMENT_GROUP}>
          {(
            [
              { id: 'connections', label: 'Connection Discovery', icon: Link2 },
              { id: 'seeds', label: 'Story Seeds', icon: Sprout },
              { id: 'foreshadowing', label: 'Foreshadowing Architect', icon: GitMerge },
              { id: 'mystery', label: 'Mystery Builder', icon: KeyRound },
              { id: 'perspectives', label: 'Character & Cross-Pollination', icon: Eye },
              { id: 'tension-themes', label: 'Tension Map & Themes', icon: Activity },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setAiError(null);
                }}
                aria-pressed={active}
                className={ATELIER_SEGMENT_TAB(active)}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      {aiError && (
        <div
          role="alert"
          data-testid="toolbelt-ai-error-banner"
          className="rounded-lg border border-pcc-danger-ink/40 bg-pcc-danger/60 p-3 text-xs text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger/45 dark:text-pcc-dark-danger-ink"
        >
          <div className="font-semibold">Live AI Creative Tool Failed (D-14 Fail-Closed)</div>
          <p className="mt-0.5 text-[11px]">{aiError}</p>
        </div>
      )}

      {/* TAB 1: Connection Discovery */}
      {activeTab === 'connections' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Connection Discovery (Non-Canonical Hypotheses across All Selected Categories)
                </h3>
                <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  Select 2 or more story elements (characters, objects, scenes, threads) and any combination of link categories or custom direction.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedElementIds.length < 2 || pendingAiTask !== null}
                  onClick={handleDiscoverLocalConnections}
                  className={ATELIER_BTN_SECONDARY}
                >
                  Local Structural Bridges ({selectedElementIds.length} el · {selectedCategories.length} cat)
                </button>
                <button
                  type="button"
                  disabled={selectedElementIds.length < 2 || pendingAiTask !== null}
                  onClick={() => void handleDiscoverRemoteAiConnections()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {pendingAiTask === 'connections'
                    ? 'Synthesizing AI Connections…'
                    : 'Discover with Live AI'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {LINK_CATEGORIES.map((c) => {
                const active = selectedCategories.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCategory(c.id)}
                    aria-pressed={active}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-pcc-action bg-pcc-action/10 text-pcc-action dark:border-pcc-dark-action dark:bg-pcc-dark-action/15 dark:text-pcc-dark-action'
                        : 'border-pcc-line bg-pcc-mat text-pcc-secondary hover:text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary dark:hover:text-pcc-dark-ink'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>

            <div>
              <input
                type="text"
                aria-label="Custom connection direction"
                value={connectionCustomDirection}
                onChange={(e) => setConnectionCustomDirection(e.target.value)}
                placeholder="Optional custom direction (e.g., Connect via a childhood debt or shared alibi at 03:17)..."
                className={ATELIER_INPUT}
              />
            </div>

            <div className="grid max-h-52 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {selectableElements.map((el) => {
                const checked = selectedElementIds.includes(el.id);
                return (
                  <button
                    key={el.id}
                    type="button"
                    onClick={() => toggleElement(el.id)}
                    aria-pressed={checked}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      checked
                        ? 'border-pcc-action bg-pcc-action/10 dark:border-pcc-dark-action dark:bg-pcc-dark-action/15'
                        : 'border-pcc-line bg-pcc-mat/70 hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-mat/70 dark:hover:bg-pcc-dark-surface'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                        {el.label}
                      </span>
                      <AtelierStatusBadge tone="neutral" hideGlyph label={el.kind} className="uppercase text-[10px]" />
                    </div>
                    <p className="mt-1 truncate text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{el.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">
              Connection Hypotheses ({visibleConnections.length} visible / {savedConnections.length} total)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedConnectionIdsForCombine.length >= 2 && (
                <button
                  type="button"
                  onClick={handleCombineSelectedConnections}
                  className={ATELIER_BTN_PRIMARY}
                >
                  Combine {selectedConnectionIdsForCombine.length} Selected Hypotheses
                </button>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={showDismissedConnections}
                  onChange={(e) => setShowDismissedConnections(e.target.checked)}
                />
                <span>Show Dismissed ({savedConnections.filter((c) => c.status === 'dismissed').length})</span>
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            {visibleConnections.length === 0 ? (
              <AtelierEmptyState
                surface="draft"
                title="No Connection Hypotheses Yet"
                description="Select at least two elements above and run Local Structural Bridges or Live AI Connection Discovery."
              />
            ) : (
              visibleConnections.map((hyp) => {
                const selectedForCombine = selectedConnectionIdsForCombine.includes(hyp.id);
                return (
                  <div
                    key={hyp.id}
                    className="pcc-draft-surface rounded-xl p-4 shadow-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex-1 min-w-[220px] space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1 text-[11px]">
                            <input
                              type="checkbox"
                              checked={selectedForCombine}
                              onChange={(e) =>
                                setSelectedConnectionIdsForCombine((prev) =>
                                  e.target.checked
                                    ? [...prev, hyp.id]
                                    : prev.filter((id) => id !== hyp.id)
                                )
                              }
                            />
                            <span>Combine</span>
                          </label>
                          <AtelierStatusBadge
                            tone="inference"
                            label={`Hypothesis · ${hyp.linkCategory} · ${hyp.status}`}
                          />
                          <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                            {hyp.selectedTargetLabels.join(' + ')}
                          </span>
                        </div>
                        <input
                          type="text"
                          aria-label={`Edit hypothesis title ${hyp.id}`}
                          value={hyp.title}
                          onChange={(e) =>
                            onSaveToolbeltData({
                              connectionHypotheses: updateConnectionHypothesisRecord(
                                savedConnections,
                                hyp.id,
                                { title: e.target.value }
                              ),
                            })
                          }
                          className={`${ATELIER_INPUT} font-semibold text-xs`}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onSaveToolbeltData({
                              connectionHypotheses: updateConnectionHypothesisRecord(
                                savedConnections,
                                hyp.id,
                                { status: 'staged' }
                              ),
                            });
                            onStageProposalForReview(buildConnectionHypothesisProposal(project, hyp));
                          }}
                          className={ATELIER_BTN_PRIMARY}
                        >
                          Stage to E3 Review
                        </button>
                        {onOpenStoryLabWithPremise && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenStoryLabWithPremise(`What if ${hyp.title}? ${hyp.explanation}`)
                            }
                            className={ATELIER_BTN_SECONDARY}
                          >
                            Test in Story Lab
                          </button>
                        )}
                        {hyp.status === 'dismissed' ? (
                          <button
                            type="button"
                            onClick={() =>
                              onSaveToolbeltData({
                                connectionHypotheses: updateConnectionHypothesisRecord(
                                  savedConnections,
                                  hyp.id,
                                  { status: 'saved' }
                                ),
                              })
                            }
                            className={ATELIER_BTN_SECONDARY}
                          >
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onSaveToolbeltData({
                                connectionHypotheses: updateConnectionHypothesisRecord(
                                  savedConnections,
                                  hyp.id,
                                  { status: 'dismissed' }
                                ),
                              })
                            }
                            aria-label={`Archive hypothesis ${hyp.title}`}
                            className={ATELIER_BTN_QUIET}
                          >
                            Dismiss
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      aria-label={`Edit hypothesis explanation ${hyp.id}`}
                      value={hyp.explanation}
                      onChange={(e) =>
                        onSaveToolbeltData({
                          connectionHypotheses: updateConnectionHypothesisRecord(
                            savedConnections,
                            hyp.id,
                            { explanation: e.target.value }
                          ),
                        })
                      }
                      className={`${ATELIER_INPUT} text-xs`}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Story Seeds */}
      {activeTab === 'seeds' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Story Seeds (Underused Details &amp; Untapped Motifs)
                </h3>
                <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  Deterministic scan or grounded Live AI synthesis of single-mention objects, timestamps, and motifs with explicit coverage disclosure.
                </p>
                {lastSeedCoverage && (
                  <p className="mt-1 text-[11px] font-medium text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                    {lastSeedCoverage}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pendingAiTask !== null}
                  onClick={handleRunLocalSeedScan}
                  className={ATELIER_BTN_SECONDARY}
                >
                  <Search className="h-3.5 w-3.5" /> Local Deterministic Scan
                </button>
                <button
                  type="button"
                  disabled={pendingAiTask !== null}
                  onClick={() => void handleRunRemoteAiSeedScan()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {pendingAiTask === 'seeds' ? 'Scanning with AI…' : 'Discover Seeds with Live AI'}
                </button>
              </div>
            </div>
            <input
              type="text"
              aria-label="Custom Story Seeds focus"
              value={seedCustomFocus}
              onChange={(e) => setSeedCustomFocus(e.target.value)}
              placeholder="Optional AI focus (e.g., Look for physical props or unresolved background remarks in Chapter 1)..."
              className={ATELIER_INPUT}
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-pcc-secondary">
              Story Seeds ({visibleSeeds.length} visible / {savedSeeds.length} total)
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
              <input
                type="checkbox"
                checked={showDismissedSeeds}
                onChange={(e) => setShowDismissedSeeds(e.target.checked)}
              />
              <span>Show Dismissed ({savedSeeds.filter((s) => s.status === 'dismissed').length})</span>
            </label>
          </div>

          {visibleSeeds.length === 0 ? (
            <AtelierEmptyState
              surface="draft"
              title="No Story Seeds Scanned Yet"
              description="Run the Local Deterministic Scan or Live AI Story Seeds discovery above."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {visibleSeeds.map((seed) => (
                <div
                  key={seed.id}
                  className="pcc-reference-surface rounded-xl p-4 shadow-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <AtelierStatusBadge
                        tone={
                          seed.status === 'dismissed'
                            ? 'neutral'
                            : seed.status === 'intentional'
                              ? 'canon'
                              : 'inference'
                        }
                        label={`${seed.sectionTitle} · ${seed.status}`}
                      />
                      <input
                        type="text"
                        aria-label={`Edit seed label ${seed.id}`}
                        value={seed.detailLabel}
                        onChange={(e) =>
                          onSaveToolbeltData({
                            storySeeds: updateStorySeedRecord(savedSeeds, seed.id, {
                              detailLabel: e.target.value,
                            }),
                          })
                        }
                        className={`${ATELIER_INPUT} mt-1.5 font-semibold text-xs`}
                      />
                    </div>
                  </div>
                  <p className="rounded bg-pcc-mat p-2 font-serif text-xs italic text-pcc-ink dark:bg-pcc-dark-mat dark:text-pcc-dark-ink">
                    “{seed.excerpt}”
                  </p>
                  <textarea
                    rows={2}
                    aria-label={`Edit seed payoff reason ${seed.id}`}
                    value={seed.reason}
                    onChange={(e) =>
                      onSaveToolbeltData({
                        storySeeds: updateStorySeedRecord(savedSeeds, seed.id, {
                          reason: e.target.value,
                        }),
                      })
                    }
                    className={`${ATELIER_INPUT} text-xs`}
                  />
                  <p className="text-[10px] text-pcc-muted dark:text-pcc-dark-muted">{seed.coverageScope}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveToolbeltData({
                          storySeeds: setStorySeedStatus(savedSeeds, seed.id, 'developed'),
                        });
                        onStageProposalForReview(stageStorySeedAsProposal(project, seed));
                      }}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Stage Callback in E3
                    </button>
                    {onOpenStoryLabWithPremise && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenStoryLabWithPremise(
                            `Develop the Story Seed "${seed.detailLabel}" from "${seed.sectionTitle}": ${seed.excerpt}`
                          )
                        }
                        className={ATELIER_BTN_SECONDARY}
                      >
                        Explore in Story Lab
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onSaveToolbeltData({
                          storySeeds: setStorySeedStatus(savedSeeds, seed.id, 'intentional'),
                        })
                      }
                      className={ATELIER_BTN_SECONDARY}
                    >
                      Mark Intentional
                    </button>
                    {seed.status === 'dismissed' ? (
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToolbeltData({
                            storySeeds: setStorySeedStatus(savedSeeds, seed.id, 'open'),
                          })
                        }
                        className={ATELIER_BTN_SECONDARY}
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToolbeltData({
                            storySeeds: setStorySeedStatus(savedSeeds, seed.id, 'dismissed'),
                          })
                        }
                        className={ATELIER_BTN_QUIET}
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Foreshadowing Architect */}
      {activeTab === 'foreshadowing' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface rounded-xl p-4">
            <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Foreshadowing Architect (Forward &amp; Reverse Planning)
            </h3>
            <p className="mt-0.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Plan forward from an early clue OR reverse-engineer setup, reminders, and misdirection
              backward from a planned ending or twist.
            </p>

            <div className="mt-3 grid gap-3 md:grid-cols-12">
              <div className={`${ATELIER_SEGMENT_GROUP} md:col-span-5`}>
                <button
                  type="button"
                  onClick={() => setForeshadowDir('forward-from-clue')}
                  aria-pressed={foreshadowDir === 'forward-from-clue'}
                  className={`flex-1 ${ATELIER_SEGMENT_TAB(foreshadowDir === 'forward-from-clue')}`}
                >
                  Forward from Clue
                </button>
                <button
                  type="button"
                  onClick={() => setForeshadowDir('reverse-from-ending')}
                  aria-pressed={foreshadowDir === 'reverse-from-ending'}
                  className={`flex-1 ${ATELIER_SEGMENT_TAB(foreshadowDir === 'reverse-from-ending')}`}
                >
                  Reverse from Ending / Twist
                </button>
              </div>
              <input
                type="text"
                value={foreshadowAnchor}
                onChange={(e) => setForeshadowAnchor(e.target.value)}
                placeholder={
                  foreshadowDir === 'forward-from-clue'
                    ? 'Clue or seed (e.g., Pocket watch frozen at 03:17)'
                    : 'Target twist or ending (e.g., Signal originated inside the estate)'
                }
                aria-label="Foreshadowing anchor clue or twist"
                className={`${ATELIER_INPUT} md:col-span-7`}
              />

              {sections.length > 0 && (
                <>
                  <label className="flex items-center gap-2 text-xs text-pcc-secondary dark:text-pcc-dark-secondary md:col-span-6">
                    <span>Setup Scene:</span>
                    <select
                      value={setupSectionId}
                      onChange={(e) => setSetupSectionId(e.target.value)}
                      className={`${ATELIER_SELECT} flex-1`}
                    >
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title || s.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-pcc-secondary dark:text-pcc-dark-secondary md:col-span-6">
                    <span>Payoff Scene:</span>
                    <select
                      value={payoffSectionId}
                      onChange={(e) => setPayoffSectionId(e.target.value)}
                      className={`${ATELIER_SELECT} flex-1`}
                    >
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title || s.id}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}

              <div className="flex flex-wrap items-center gap-2 md:col-span-12">
                <button
                  type="button"
                  disabled={!foreshadowAnchor.trim() || pendingAiTask !== null}
                  onClick={handleCreateLocalForeshadowPlan}
                  className={ATELIER_BTN_SECONDARY}
                >
                  Build Local Structural Template
                </button>
                <button
                  type="button"
                  disabled={!foreshadowAnchor.trim() || pendingAiTask !== null}
                  onClick={() => void handleCreateRemoteAiForeshadowPlan()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {pendingAiTask === 'foreshadowing'
                    ? 'Engineering Chain with AI…'
                    : 'Architect with Live AI'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-pcc-secondary">
              Foreshadowing Plans ({visibleForeshadowing.length} visible / {savedForeshadowing.length} total)
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
              <input
                type="checkbox"
                checked={showDismissedForeshadowing}
                onChange={(e) => setShowDismissedForeshadowing(e.target.checked)}
              />
              <span>
                Show Dismissed ({savedForeshadowing.filter((f) => f.status === 'dismissed').length})
              </span>
            </label>
          </div>

          <div className="space-y-3">
            {visibleForeshadowing.map((plan) => (
              <div key={plan.id} className="pcc-draft-surface rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex-1 min-w-[220px]">
                    <AtelierStatusBadge
                      tone="action"
                      label={`${
                        plan.direction === 'reverse-from-ending'
                          ? 'Reverse-Engineered'
                          : 'Forward-Planned'
                      } · ${plan.status}`}
                    />
                    <input
                      type="text"
                      aria-label={`Edit foreshadowing anchor ${plan.id}`}
                      value={plan.anchorLabel}
                      onChange={(e) =>
                        onSaveToolbeltData({
                          foreshadowingPlans: updateForeshadowingPlanRecord(
                            savedForeshadowing,
                            plan.id,
                            { anchorLabel: e.target.value }
                          ),
                        })
                      }
                      className={`${ATELIER_INPUT} mt-1.5 font-semibold text-xs`}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveToolbeltData({
                          foreshadowingPlans: updateForeshadowingPlanRecord(
                            savedForeshadowing,
                            plan.id,
                            { status: 'staged' }
                          ),
                        });
                        onStageProposalForReview(stageForeshadowingPlanAsProposal(project, plan));
                      }}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Stage to E3 Review
                    </button>
                    {plan.status === 'dismissed' ? (
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToolbeltData({
                            foreshadowingPlans: updateForeshadowingPlanRecord(
                              savedForeshadowing,
                              plan.id,
                              { status: 'draft' }
                            ),
                          })
                        }
                        className={ATELIER_BTN_SECONDARY}
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToolbeltData({
                            foreshadowingPlans: updateForeshadowingPlanRecord(
                              savedForeshadowing,
                              plan.id,
                              { status: 'dismissed' }
                            ),
                          })
                        }
                        aria-label={`Archive foreshadowing plan ${plan.anchorLabel}`}
                        className={ATELIER_BTN_QUIET}
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-2 md:grid-cols-2 text-xs">
                  <div>
                    <label className="font-semibold">1. Setup Step:</label>
                    <textarea
                      rows={2}
                      value={plan.setupStep}
                      onChange={(e) =>
                        onSaveToolbeltData({
                          foreshadowingPlans: updateForeshadowingPlanRecord(
                            savedForeshadowing,
                            plan.id,
                            { setupStep: e.target.value }
                          ),
                        })
                      }
                      className={`${ATELIER_INPUT} mt-1 text-xs`}
                    />
                  </div>
                  <div>
                    <label className="font-semibold">2. Reminders (One per line):</label>
                    <textarea
                      rows={2}
                      value={plan.reminderSteps.join('\n')}
                      onChange={(e) =>
                        onSaveToolbeltData({
                          foreshadowingPlans: updateForeshadowingPlanRecord(
                            savedForeshadowing,
                            plan.id,
                            {
                              reminderSteps: e.target.value
                                .split('\n')
                                .map((l) => l.trim())
                                .filter(Boolean)
                                .slice(0, 6),
                            }
                          ),
                        })
                      }
                      className={`${ATELIER_INPUT} mt-1 text-xs`}
                    />
                  </div>
                  <div>
                    <label className="font-semibold">3. Misdirection Step:</label>
                    <textarea
                      rows={2}
                      value={plan.misdirectionStep}
                      onChange={(e) =>
                        onSaveToolbeltData({
                          foreshadowingPlans: updateForeshadowingPlanRecord(
                            savedForeshadowing,
                            plan.id,
                            { misdirectionStep: e.target.value }
                          ),
                        })
                      }
                      className={`${ATELIER_INPUT} mt-1 text-xs`}
                    />
                  </div>
                  <div>
                    <label className="font-semibold">4. Payoff Step:</label>
                    <textarea
                      rows={2}
                      value={plan.payoffStep}
                      onChange={(e) =>
                        onSaveToolbeltData({
                          foreshadowingPlans: updateForeshadowingPlanRecord(
                            savedForeshadowing,
                            plan.id,
                            { payoffStep: e.target.value }
                          ),
                        })
                      }
                      className={`${ATELIER_INPUT} mt-1 text-xs`}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Mystery Builder */}
      {activeTab === 'mystery' && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="pcc-reference-surface rounded-xl p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-pcc-secondary dark:text-pcc-dark-secondary">
                Linked Open Mystery / Foreshadowing Threads (WP04)
              </h3>
              {mysterySnapshot.unansweredMysteryThreads.length === 0 ? (
                <p className="mt-2 text-xs text-pcc-muted dark:text-pcc-dark-muted">
                  No open mystery threads recorded in Narrative Intelligence yet.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-pcc-ink dark:text-pcc-dark-ink">
                  {mysterySnapshot.unansweredMysteryThreads.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between rounded bg-pcc-mat px-2.5 py-1.5 dark:bg-pcc-dark-mat"
                    >
                      <span>{t.title}</span>
                      <AtelierStatusBadge tone="belief" label={t.status} className="uppercase text-[10px]" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="pcc-reference-surface rounded-xl p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-pcc-secondary dark:text-pcc-dark-secondary">
                Epistemic Clue Holders (Who Knows What)
              </h3>
              {mysterySnapshot.clueHolders.length === 0 ? (
                <p className="mt-2 text-xs text-pcc-muted dark:text-pcc-dark-muted">
                  No character knowledge assertions tracked yet.
                </p>
              ) : (
                <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-pcc-ink dark:text-pcc-dark-ink">
                  {mysterySnapshot.clueHolders.map((c, idx) => (
                    <li key={idx} className="rounded bg-pcc-mat px-2.5 py-1 dark:bg-pcc-dark-mat">
                      <strong>{c.holderName}</strong> ({c.epistemicState}): {c.statement}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="pcc-canon-surface rounded-xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Mystery Board (Suspects, Motives, Clues, Red Herrings)
              </h3>
              <button
                type="button"
                disabled={pendingAiTask !== null}
                onClick={() => void handleGenerateRemoteAiMysteryItems()}
                className={ATELIER_BTN_PRIMARY}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {pendingAiTask === 'mystery'
                  ? 'Synthesizing Mystery Candidates…'
                  : 'Generate Mystery Candidates (Live AI)'}
              </button>
            </div>
            <div className="grid gap-2 md:grid-cols-12">
              <select
                value={mysteryKind}
                onChange={(e) => setMysteryKind(e.target.value as MysteryBoardItem['kind'])}
                aria-label="Mystery item category"
                className={`${ATELIER_SELECT} md:col-span-2`}
              >
                <option value="suspect">Suspect</option>
                <option value="motive">Motive</option>
                <option value="clue">Clue</option>
                <option value="red-herring">Red Herring</option>
                <option value="reveal-window">Reveal Window</option>
              </select>
              <input
                type="text"
                value={mysteryLabel}
                onChange={(e) => setMysteryLabel(e.target.value)}
                placeholder="Item label..."
                aria-label="Mystery item label"
                className={`${ATELIER_INPUT} md:col-span-4`}
              />
              <input
                type="text"
                value={mysteryReveal}
                onChange={(e) => setMysteryReveal(e.target.value)}
                placeholder="Reveal timing (e.g., Chapter 7)"
                aria-label="Reveal timing"
                className={`${ATELIER_INPUT} md:col-span-4`}
              />
              <button
                type="button"
                onClick={handleAddMysteryItem}
                className={`${ATELIER_BTN_SECONDARY} md:col-span-2`}
              >
                <Plus className="h-3.5 w-3.5" /> Add Item
              </button>
              <input
                type="text"
                value={mysteryDetail}
                onChange={(e) => setMysteryDetail(e.target.value)}
                placeholder="Clue trail or misdirection notes..."
                aria-label="Mystery item detail"
                className={`${ATELIER_INPUT} md:col-span-12`}
              />
            </div>

            <div className="mt-3 space-y-2">
              {mysterySnapshot.items.map((item) => (
                <div
                  key={item.id}
                  className="pcc-draft-surface flex flex-col gap-2 rounded-lg p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                      <AtelierStatusBadge tone="neutral" hideGlyph label={item.kind} className="uppercase text-[10px]" />
                      <input
                        type="text"
                        aria-label={`Edit mystery label ${item.id}`}
                        value={item.label}
                        onChange={(e) =>
                          onSaveToolbeltData({
                            mysteryBoard: updateMysteryBoardItem(mysterySnapshot.items, item.id, {
                              label: e.target.value,
                            }),
                          })
                        }
                        className="flex-1 rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 text-xs font-semibold dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      />
                      <input
                        type="text"
                        aria-label={`Edit mystery reveal timing ${item.id}`}
                        value={item.revealTiming}
                        onChange={(e) =>
                          onSaveToolbeltData({
                            mysteryBoard: updateMysteryBoardItem(mysterySnapshot.items, item.id, {
                              revealTiming: e.target.value,
                            }),
                          })
                        }
                        className="w-36 rounded border border-pcc-line bg-pcc-surface px-2 py-0.5 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onStageProposalForReview(stageMysteryBoardItemAsProposal(project, item))
                        }
                        className={ATELIER_BTN_PRIMARY}
                      >
                        Stage to E3
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToolbeltData({
                            mysteryBoard: mysterySnapshot.items.filter((m) => m.id !== item.id),
                          })
                        }
                        aria-label={`Remove mystery item ${item.label}`}
                        className={ATELIER_BTN_QUIET}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    aria-label={`Edit mystery detail ${item.id}`}
                    value={item.detail}
                    onChange={(e) =>
                      onSaveToolbeltData({
                        mysteryBoard: updateMysteryBoardItem(mysterySnapshot.items, item.id, {
                          detail: e.target.value,
                        }),
                      })
                    }
                    className={`${ATELIER_INPUT} text-xs`}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Character Perspectives (Analytical — NO live roleplay) & Cross-Pollination */}
      {activeTab === 'perspectives' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="pcc-reference-surface rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Character Intelligence &amp; Perspective Switcher
                </h3>
                <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                  Analytical viewpoint profile grounded in canon &amp; knowledge blind spots (not a
                  fictional live-roleplay chat).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={selectedCharId}
                  onChange={(e) => {
                    setSelectedCharId(e.target.value);
                    setAiPerspectiveOverride(null);
                  }}
                  aria-label="Select character for perspective analysis"
                  className={ATELIER_SELECT}
                >
                  {characterEntities.map((c) => (
                    <option key={c.id ?? c.name} value={c.id ?? c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {sections.length > 0 && (
                  <select
                    value={selectedCharTargetSectionId}
                    onChange={(e) => setSelectedCharTargetSectionId(e.target.value)}
                    aria-label="Target scene for perspective analysis"
                    className={ATELIER_SELECT}
                  >
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title || s.id}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={!selectedCharId || pendingAiTask !== null}
                  onClick={() => void handleGenerateRemoteAiCharacterPerspective()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {pendingAiTask === 'perspective'
                    ? 'Analyzing POV…'
                    : 'Synthesize Hidden Motive & POV (AI)'}
                </button>
              </div>
            </div>

            {perspectiveAnalysis ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-lg bg-pcc-mat p-3 dark:bg-pcc-dark-mat">
                  <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Perspective Filter Guidance</p>
                  <p className="mt-1 text-pcc-secondary dark:text-pcc-dark-secondary">
                    {perspectiveAnalysis.perspectiveRewriteGuidance}
                  </p>
                </div>
                {perspectiveAnalysis.aiAlternativePovDraft && (
                  <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">AI Alternative-POV Framing Draft</span>
                      {onOpenStoryLabWithPremise && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenStoryLabWithPremise(
                              `Reframe scene through ${perspectiveAnalysis.entityName}'s POV: ${perspectiveAnalysis.aiAlternativePovDraft}`
                            )
                          }
                          className={ATELIER_BTN_SECONDARY}
                        >
                          Test in Story Lab
                        </button>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap font-serif text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                      {perspectiveAnalysis.aiAlternativePovDraft}
                    </p>
                  </div>
                )}
                <div>
                  <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Hidden Motivation Probes</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-pcc-secondary dark:text-pcc-dark-secondary">
                    {perspectiveAnalysis.hiddenMotivationQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded border border-pcc-line bg-pcc-surface p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                    <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      Known Facts ({perspectiveAnalysis.knownFactsHeld.length})
                    </p>
                    <p className="mt-1 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                      {perspectiveAnalysis.knownFactsHeld.join(' · ') || 'None recorded yet.'}
                    </p>
                  </div>
                  <div className="rounded border border-pcc-line bg-pcc-surface p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                    <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      Blind Spots ({perspectiveAnalysis.blindSpotsOrFalseBeliefs.length})
                    </p>
                    <p className="mt-1 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                      {perspectiveAnalysis.blindSpotsOrFalseBeliefs.join(' · ') ||
                        'None recorded yet.'}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
                Add at least one entity in Canon &amp; Knowledge to analyze perspectives.
              </p>
            )}
          </div>

          <div className="pcc-draft-surface rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">Creative Cross-Pollination</h3>
                <p className="text-[11px] text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                  Fictional Inspiration / Unverified Reference — Not Factual Verification.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={xpolDomain}
                  onChange={(e) => setXpolDomain(e.target.value as CrossPollinationSeed['domain'])}
                  aria-label="Cross-pollination domain"
                  className={ATELIER_SELECT}
                >
                  <option value="psychology">Psychology</option>
                  <option value="science">Science &amp; Systems</option>
                  <option value="mythology">Mythology &amp; Folktale</option>
                  <option value="history">Historical Patterns</option>
                </select>
                <button
                  type="button"
                  disabled={pendingAiTask !== null}
                  onClick={() => void handleGenerateRemoteAiCrossPollination()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {pendingAiTask === 'xpol' ? 'Cross-Pollinating…' : 'Synthesize with Live AI'}
                </button>
              </div>
            </div>
            <input
              type="text"
              aria-label="Custom Cross-Pollination focus"
              value={xpolCustomFocus}
              onChange={(e) => setXpolCustomFocus(e.target.value)}
              placeholder="Optional custom story conflict or motif for cross-pollination..."
              className={ATELIER_INPUT}
            />
            <div className="space-y-2.5">
              {crossPollinationSeeds.map((seed) => (
                <div key={seed.id} className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">{seed.title}</span>
                    <AtelierStatusBadge tone="belief" label="Fictional Inspiration · Non-Executable Draft" />
                  </div>
                  <p className="mt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{seed.fictionalInspirationPrompt}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="text-[10px] text-pcc-muted dark:text-pcc-dark-muted">{seed.epistemicDisclaimer}</p>
                    {onOpenStoryLabWithPremise && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenStoryLabWithPremise(
                            `${seed.title}: ${seed.fictionalInspirationPrompt}`
                          )
                        }
                        className={ATELIER_BTN_SECONDARY}
                      >
                        Test in Story Lab
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Narrative Tension Map (Measured + Qualitative ONLY — ZERO numeric quality scores) & Theme Weaver */}
      {activeTab === 'tension-themes' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface rounded-xl p-4">
            <div className="mb-3">
              <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Narrative Tension Map (Measured Metrics &amp; Qualitative Beats)
              </h3>
              <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                Displays measured word counts, dialogue ratio, and conflict cues alongside your
                qualitative tension tag. Never fabricates arbitrary numeric artistic quality scores.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-pcc-line text-[11px] uppercase text-pcc-muted dark:border-pcc-dark-line dark:text-pcc-dark-muted">
                    <th className="py-2 pr-3">Scene</th>
                    <th className="py-2 pr-3">Words</th>
                    <th className="py-2 pr-3">Dialogue %</th>
                    <th className="py-2 pr-3">Conflict Cues</th>
                    <th className="py-2">Qualitative Tension</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pcc-line/60 dark:divide-pcc-dark-line/60">
                  {tensionRows.map((row) => (
                    <tr key={row.sectionId}>
                      <td className="py-2 pr-3 font-medium text-pcc-ink dark:text-pcc-dark-ink">
                        {row.presentationOrder}. {row.sectionTitle}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-pcc-secondary dark:text-pcc-dark-secondary">
                        {row.measuredWordCount}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-pcc-secondary dark:text-pcc-dark-secondary">
                        {row.dialogueRatioPct}%
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-pcc-secondary dark:text-pcc-dark-secondary">
                        {row.conflictSignalCount}
                      </td>
                      <td className="py-2">
                        <select
                          value={row.tensionLevel}
                          onChange={(e) =>
                            handleUpdateTensionLevel(
                              row.sectionId,
                              e.target.value as TensionQualitativeLevel
                            )
                          }
                          aria-label={`Qualitative tension for ${row.sectionTitle}`}
                          className={`${ATELIER_SELECT} capitalize`}
                        >
                          <option value="calm">Calm</option>
                          <option value="rising">Rising</option>
                          <option value="tense">Tense</option>
                          <option value="climax">Climax</option>
                          <option value="aftermath">Aftermath</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pcc-reference-surface rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Theme Weaver &amp; Creative Challenge (Subtle Motif Coverage)
                </h3>
                <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  Inspect how Story Bible themes thread across manuscript scenes and challenge assumptions with Live AI.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {aiThemeInsights && (
                  <button
                    type="button"
                    onClick={() => setAiThemeInsights(null)}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    Reset to Local Coverage
                  </button>
                )}
                <button
                  type="button"
                  disabled={pendingAiTask !== null}
                  onClick={() => void handleGenerateRemoteAiThemeWeaver()}
                  className={ATELIER_BTN_PRIMARY}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {pendingAiTask === 'themes'
                    ? 'Weaving Themes…'
                    : 'Run Theme Weaver & Challenge (Live AI)'}
                </button>
              </div>
            </div>
            <input
              type="text"
              aria-label="Custom theme or creative challenge focus"
              value={themeCustomFocus}
              onChange={(e) => setThemeCustomFocus(e.target.value)}
              placeholder="Optional theme or assumption to challenge (e.g., Challenge whether loyalty is always virtuous in Act II)..."
              className={ATELIER_INPUT}
            />
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              {themeInsights.map((insight) => (
                <div
                  key={insight.themeLabel}
                  className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      {insight.themeLabel}
                    </span>
                    <AtelierStatusBadge
                      tone={insight.unthreadedSectionCount === 0 ? 'canon' : 'inference'}
                      label={`${insight.sectionCoverage.length - insight.unthreadedSectionCount}/${insight.sectionCoverage.length} scenes`}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    {insight.suggestion}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
