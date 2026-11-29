import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Eye,
  GitMerge,
  KeyRound,
  Layers,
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
  computeNarrativeTensionMap,
  createMysteryBoardItem,
  discoverLocalConnections,
  listSelectableStoryElements,
  scanLocalStorySeeds,
  setStorySeedStatus,
  stageForeshadowingPlanAsProposal,
  type CrossPollinationSeed,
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
  ]);
  const savedConnections = project.narrative?.connectionHypotheses ?? [];

  // Story Seeds state
  const savedSeeds = project.narrative?.storySeeds ?? [];
  const [lastSeedCoverage, setLastSeedCoverage] = useState<string | null>(null);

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
  const savedForeshadowing = project.narrative?.foreshadowingPlans ?? [];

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
  const perspectiveAnalysis = useMemo(
    () => (selectedCharId ? buildCharacterPerspectiveAnalysis(project, selectedCharId) : null),
    [project, selectedCharId]
  );
  const [xpolDomain, setXpolDomain] = useState<CrossPollinationSeed['domain']>('psychology');
  const crossPollinationSeeds = useMemo(
    () =>
      buildCrossPollinationSeeds(
        xpolDomain,
        project.snapshot.storyBible.centralConflict?.value || project.name
      ),
    [xpolDomain, project.snapshot.storyBible.centralConflict?.value, project.name]
  );

  // Tension Map & Theme Weaver
  const tensionRows = useMemo(() => computeNarrativeTensionMap(project), [project]);
  const themeInsights = useMemo(() => buildThemeWeaverAnalysis(project), [project]);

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
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 6)
    );
  };

  const toggleCategory = (cat: ConnectionLinkCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((x) => x !== cat) : [...prev, cat]
    );
  };

  const handleDiscoverConnections = () => {
    if (selectedElementIds.length < 2) return;
    const discovered = discoverLocalConnections(project, selectedElementIds, selectedCategories);
    onSaveToolbeltData({
      connectionHypotheses: [...discovered, ...savedConnections].slice(0, 30),
    });
  };

  const handleRunSeedScan = () => {
    const res = scanLocalStorySeeds(project);
    setLastSeedCoverage(res.coverageScope);
    const existingKeys = new Set(savedSeeds.map((s) => `${s.sectionId}::${s.detailLabel}`));
    const merged = [
      ...res.seeds.filter((s) => !existingKeys.has(`${s.sectionId}::${s.detailLabel}`)),
      ...savedSeeds,
    ].slice(0, 40);
    onSaveToolbeltData({ storySeeds: merged });
  };

  const handleCreateForeshadowPlan = () => {
    if (!foreshadowAnchor.trim()) return;
    const plan = buildForeshadowingPlan(project, {
      direction: foreshadowDir,
      anchorLabel: foreshadowAnchor,
      setupSectionId: setupSectionId || undefined,
      payoffSectionId: payoffSectionId || undefined,
    });
    onSaveToolbeltData({
      foreshadowingPlans: [plan, ...savedForeshadowing].slice(0, 25),
    });
    setForeshadowAnchor('');
  };

  const handleAddMysteryItem = () => {
    if (!mysteryLabel.trim()) return;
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
                onClick={() => setActiveTab(tab.id)}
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

      {/* TAB 1: Connection Discovery */}
      {activeTab === 'connections' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface rounded-xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Connection Discovery (Non-Canonical Hypotheses)
                </h3>
                <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  Select 2 or more story elements (characters, objects, scenes, threads) to explore
                  causal, temporal, psychological, or symbolic bridges.
                </p>
              </div>
              <button
                type="button"
                disabled={selectedElementIds.length < 2}
                onClick={handleDiscoverConnections}
                className={ATELIER_BTN_PRIMARY}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Discover Connections ({selectedElementIds.length} selected)
              </button>
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5">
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

          <div className="space-y-2.5">
            {savedConnections.length === 0 ? (
              <AtelierEmptyState
                surface="draft"
                title="No Connection Hypotheses Yet"
                description="Select at least two elements above and run Connection Discovery to generate labeled hypotheses."
              />
            ) : (
              savedConnections.map((hyp) => (
                <div
                  key={hyp.id}
                  className="pcc-draft-surface rounded-xl p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AtelierStatusBadge
                          tone="inference"
                          label={`Hypothesis · ${hyp.linkCategory}`}
                        />
                        <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                          {hyp.selectedTargetLabels.join(' + ')}
                        </span>
                      </div>
                      <h4 className="mt-1 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">{hyp.title}</h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onStageProposalForReview(buildConnectionHypothesisProposal(project, hyp))
                        }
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
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToolbeltData({
                            connectionHypotheses: savedConnections.filter((c) => c.id !== hyp.id),
                          })
                        }
                        aria-label={`Dismiss hypothesis ${hyp.title}`}
                        className={ATELIER_BTN_QUIET}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">{hyp.explanation}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Story Seeds */}
      {activeTab === 'seeds' && (
        <div className="space-y-4">
          <div className="pcc-canon-surface flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Story Seeds (Underused Details &amp; Untapped Motifs)
              </h3>
              <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                Deterministic scan of manuscript sections and entities with explicit coverage
                disclosure.
              </p>
              {lastSeedCoverage && (
                <p className="mt-1 text-[11px] font-medium text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">{lastSeedCoverage}</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleRunSeedScan}
              className={ATELIER_BTN_PRIMARY}
            >
              <Search className="h-3.5 w-3.5" /> Scan Manuscript for Story Seeds
            </button>
          </div>

          {savedSeeds.length === 0 ? (
            <AtelierEmptyState
              surface="draft"
              title="No Story Seeds Scanned Yet"
              description="Run the Story Seeds scan to surface single-mention objects, timestamps, or motifs."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {savedSeeds.map((seed) => (
                <div
                  key={seed.id}
                  className="pcc-reference-surface rounded-xl p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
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
                      <h4 className="mt-1.5 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                        {seed.detailLabel}
                      </h4>
                    </div>
                  </div>
                  <p className="mt-1.5 rounded bg-pcc-mat p-2 font-serif text-xs italic text-pcc-ink dark:bg-pcc-dark-mat dark:text-pcc-dark-ink">
                    “{seed.excerpt}”
                  </p>
                  <p className="mt-1.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{seed.reason}</p>
                  <p className="mt-1 text-[10px] text-pcc-muted dark:text-pcc-dark-muted">{seed.coverageScope}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {onOpenStoryLabWithPremise && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenStoryLabWithPremise(
                            `Develop the Story Seed "${seed.detailLabel}" from "${seed.sectionTitle}": ${seed.excerpt}`
                          )
                        }
                        className={ATELIER_BTN_PRIMARY}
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
                className={`${ATELIER_INPUT} md:col-span-5`}
              />
              <button
                type="button"
                onClick={handleCreateForeshadowPlan}
                className={`${ATELIER_BTN_PRIMARY} md:col-span-2`}
              >
                Build Plan
              </button>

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
            </div>
          </div>

          <div className="space-y-3">
            {savedForeshadowing.map((plan) => (
              <div key={plan.id} className="pcc-draft-surface rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <AtelierStatusBadge
                      tone="action"
                      label={
                        plan.direction === 'reverse-from-ending'
                          ? 'Reverse-Engineered'
                          : 'Forward-Planned'
                      }
                    />
                    <h4 className="mt-1.5 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      {plan.anchorLabel}
                    </h4>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onStageProposalForReview(stageForeshadowingPlanAsProposal(project, plan))
                      }
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Stage to E3 Review
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveToolbeltData({
                          foreshadowingPlans: savedForeshadowing.filter((f) => f.id !== plan.id),
                        })
                      }
                      aria-label={`Delete foreshadowing plan ${plan.anchorLabel}`}
                      className={ATELIER_BTN_QUIET}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <ol className="mt-3 space-y-1.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  <li>
                    <strong className="text-pcc-ink dark:text-pcc-dark-ink">1. Setup:</strong> {plan.setupStep}
                  </li>
                  {plan.reminderSteps.map((rem, idx) => (
                    <li key={idx}>
                      <strong className="text-pcc-ink dark:text-pcc-dark-ink">2.{idx + 1} Reminder:</strong> {rem}
                    </li>
                  ))}
                  <li>
                    <strong className="text-pcc-ink dark:text-pcc-dark-ink">3. Misdirection:</strong>{' '}
                    {plan.misdirectionStep}
                  </li>
                  <li>
                    <strong className="text-pcc-ink dark:text-pcc-dark-ink">4. Payoff:</strong> {plan.payoffStep}
                  </li>
                </ol>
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
            <h3 className="mb-3 font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Mystery Board (Suspects, Motives, Clues, Red Herrings)
            </h3>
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
                className={`${ATELIER_BTN_PRIMARY} md:col-span-2`}
              >
                <Plus className="h-3.5 w-3.5" /> Add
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
                  className="pcc-draft-surface flex items-start justify-between gap-2 rounded-lg p-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <AtelierStatusBadge tone="neutral" hideGlyph label={item.kind} className="uppercase text-[10px]" />
                      <span className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">{item.label}</span>
                      <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                        Reveal: {item.revealTiming}
                      </span>
                    </div>
                    {item.detail && <p className="mt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{item.detail}</p>}
                  </div>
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
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Character Perspectives (Analytical — NO live roleplay) & Cross-Pollination */}
      {activeTab === 'perspectives' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="pcc-reference-surface rounded-xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Character Intelligence &amp; Perspective Switcher
                </h3>
                <p className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                  Analytical viewpoint profile grounded in canon &amp; knowledge blind spots (not a
                  fictional live-roleplay chat).
                </p>
              </div>
              <select
                value={selectedCharId}
                onChange={(e) => setSelectedCharId(e.target.value)}
                aria-label="Select character for perspective analysis"
                className={ATELIER_SELECT}
              >
                {characterEntities.map((c) => (
                  <option key={c.id ?? c.name} value={c.id ?? c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {perspectiveAnalysis ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-lg bg-pcc-mat p-3 dark:bg-pcc-dark-mat">
                  <p className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Perspective Filter Guidance</p>
                  <p className="mt-1 text-pcc-secondary dark:text-pcc-dark-secondary">
                    {perspectiveAnalysis.perspectiveRewriteGuidance}
                  </p>
                </div>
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

          <div className="pcc-draft-surface rounded-xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">Creative Cross-Pollination</h3>
                <p className="text-[11px] text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                  Fictional Inspiration / Unverified Reference — Not Factual Verification.
                </p>
              </div>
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
            </div>
            <div className="space-y-2.5">
              {crossPollinationSeeds.map((seed) => (
                <div key={seed.id} className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">{seed.title}</span>
                    <AtelierStatusBadge tone="belief" label="Fictional Inspiration" />
                  </div>
                  <p className="mt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{seed.fictionalInspirationPrompt}</p>
                  <p className="mt-1 text-[10px] text-pcc-muted dark:text-pcc-dark-muted">{seed.epistemicDisclaimer}</p>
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

          <div className="pcc-reference-surface rounded-xl p-4">
            <div className="mb-3 flex items-center gap-2">
              <Layers className="h-4 w-4 text-pcc-action dark:text-pcc-dark-action" />
              <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">Theme Weaver Coverage</h3>
            </div>
            <div className="space-y-2.5">
              {themeInsights.map((ins) => (
                <div key={ins.themeLabel} className="rounded-lg border border-pcc-line bg-pcc-surface p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">{ins.themeLabel}</span>
                    <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                      {ins.sectionCoverage.filter((c) => c.matched).length}/
                      {ins.sectionCoverage.length} scenes resonant
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">{ins.suggestion}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
