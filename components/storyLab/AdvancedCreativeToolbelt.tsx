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
        className="rounded-xl border border-amber-300 bg-amber-50 p-6 text-amber-950"
        data-testid="toolbelt-reader-mode-gate"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">
              Reader Mode Active — Advanced Creative Tools Require Author Mode
            </h3>
            <p className="text-xs leading-relaxed text-amber-900">{readerGuard.reason}</p>
            <button
              type="button"
              onClick={onExitReaderMode}
              className="rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800"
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
    <div className="space-y-4" data-testid="advanced-creative-toolbelt">
      {/* Toolbelt Sub-navigation */}
      <nav
        aria-label="Advanced creative tools"
        className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3"
      >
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
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: Connection Discovery */}
      {activeTab === 'connections' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  Connection Discovery (Non-Canonical Hypotheses)
                </h3>
                <p className="text-xs text-stone-500">
                  Select 2 or more story elements (characters, objects, scenes, threads) to explore
                  causal, temporal, psychological, or symbolic bridges.
                </p>
              </div>
              <button
                type="button"
                disabled={selectedElementIds.length < 2}
                onClick={handleDiscoverConnections}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-40"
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
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                      active
                        ? 'border-teal-700 bg-teal-50 text-teal-900'
                        : 'border-stone-200 text-stone-600'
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
                    className={`rounded-lg border p-2.5 text-left transition ${
                      checked
                        ? 'border-amber-600 bg-amber-50/70'
                        : 'border-stone-200 bg-stone-50/50 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-stone-900">
                        {el.label}
                      </span>
                      <span className="shrink-0 rounded bg-stone-200/70 px-1.5 py-0.5 text-[10px] uppercase text-stone-700">
                        {el.kind}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-stone-500">{el.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            {savedConnections.length === 0 ? (
              <p className="rounded-lg border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500">
                Select at least two elements above and run Connection Discovery to generate labeled
                hypotheses.
              </p>
            ) : (
              savedConnections.map((hyp) => (
                <div
                  key={hyp.id}
                  className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-900">
                          Hypothesis · {hyp.linkCategory}
                        </span>
                        <span className="text-[11px] text-stone-500">
                          {hyp.selectedTargetLabels.join(' + ')}
                        </span>
                      </div>
                      <h4 className="mt-1 text-sm font-semibold text-stone-900">{hyp.title}</h4>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onStageProposalForReview(buildConnectionHypothesisProposal(project, hyp))
                        }
                        className="rounded-md bg-stone-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-stone-800"
                      >
                        Stage to E3 Review
                      </button>
                      {onOpenStoryLabWithPremise && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenStoryLabWithPremise(`What if ${hyp.title}? ${hyp.explanation}`)
                          }
                          className="rounded-md border border-stone-300 px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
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
                        className="rounded-md border border-stone-200 p-1 text-stone-500 hover:bg-stone-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-stone-700">{hyp.explanation}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Story Seeds */}
      {activeTab === 'seeds' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4">
            <div>
              <h3 className="text-sm font-semibold text-stone-900">
                Story Seeds (Underused Details &amp; Untapped Motifs)
              </h3>
              <p className="text-xs text-stone-500">
                Deterministic scan of manuscript sections and entities with explicit coverage
                disclosure.
              </p>
              {lastSeedCoverage && (
                <p className="mt-1 text-[11px] font-medium text-teal-800">{lastSeedCoverage}</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleRunSeedScan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              <Search className="h-3.5 w-3.5" /> Scan Manuscript for Story Seeds
            </button>
          </div>

          {savedSeeds.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500">
              Run the Story Seeds scan to surface single-mention objects, timestamps, or motifs.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {savedSeeds.map((seed) => (
                <div
                  key={seed.id}
                  className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-700">
                        {seed.sectionTitle} · {seed.status}
                      </span>
                      <h4 className="mt-1 text-sm font-semibold text-stone-900">
                        {seed.detailLabel}
                      </h4>
                    </div>
                  </div>
                  <p className="mt-1.5 rounded bg-stone-50 p-2 text-[11px] italic text-stone-700">
                    “{seed.excerpt}”
                  </p>
                  <p className="mt-1.5 text-xs text-stone-600">{seed.reason}</p>
                  <p className="mt-1 text-[10px] text-stone-400">{seed.coverageScope}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {onOpenStoryLabWithPremise && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenStoryLabWithPremise(
                            `Develop the Story Seed "${seed.detailLabel}" from "${seed.sectionTitle}": ${seed.excerpt}`
                          )
                        }
                        className="rounded-md bg-stone-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-stone-800"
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
                      className="rounded-md border border-stone-200 px-2 py-1 text-[11px] text-stone-700 hover:bg-stone-50"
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
                      className="rounded-md border border-stone-200 px-2 py-1 text-[11px] text-stone-500 hover:bg-stone-50"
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
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-stone-900">
              Foreshadowing Architect (Forward &amp; Reverse Planning)
            </h3>
            <p className="mt-0.5 text-xs text-stone-500">
              Plan forward from an early clue OR reverse-engineer setup, reminders, and misdirection
              backward from a planned ending or twist.
            </p>

            <div className="mt-3 grid gap-3 md:grid-cols-12">
              <div className="flex gap-1.5 md:col-span-5">
                <button
                  type="button"
                  onClick={() => setForeshadowDir('forward-from-clue')}
                  aria-pressed={foreshadowDir === 'forward-from-clue'}
                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    foreshadowDir === 'forward-from-clue'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 text-stone-700'
                  }`}
                >
                  Forward from Clue
                </button>
                <button
                  type="button"
                  onClick={() => setForeshadowDir('reverse-from-ending')}
                  aria-pressed={foreshadowDir === 'reverse-from-ending'}
                  className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    foreshadowDir === 'reverse-from-ending'
                      ? 'border-stone-900 bg-stone-900 text-white'
                      : 'border-stone-200 text-stone-700'
                  }`}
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
                className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs md:col-span-5"
              />
              <button
                type="button"
                onClick={handleCreateForeshadowPlan}
                className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 md:col-span-2"
              >
                Build Plan
              </button>

              {sections.length > 0 && (
                <>
                  <label className="flex items-center gap-2 text-xs text-stone-600 md:col-span-6">
                    <span>Setup Scene:</span>
                    <select
                      value={setupSectionId}
                      onChange={(e) => setSetupSectionId(e.target.value)}
                      className="flex-1 rounded border border-stone-200 px-2 py-1 text-xs"
                    >
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title || s.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-stone-600 md:col-span-6">
                    <span>Payoff Scene:</span>
                    <select
                      value={payoffSectionId}
                      onChange={(e) => setPayoffSectionId(e.target.value)}
                      className="flex-1 rounded border border-stone-200 px-2 py-1 text-xs"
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
              <div key={plan.id} className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-700">
                      {plan.direction === 'reverse-from-ending'
                        ? 'Reverse-Engineered'
                        : 'Forward-Planned'}
                    </span>
                    <h4 className="mt-1 text-sm font-semibold text-stone-900">
                      {plan.anchorLabel}
                    </h4>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onStageProposalForReview(stageForeshadowingPlanAsProposal(project, plan))
                      }
                      className="rounded-md bg-stone-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-stone-800"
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
                      className="rounded-md border border-stone-200 p-1 text-stone-500 hover:bg-stone-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <ol className="mt-3 space-y-1.5 text-xs text-stone-700">
                  <li>
                    <strong className="text-stone-900">1. Setup:</strong> {plan.setupStep}
                  </li>
                  {plan.reminderSteps.map((rem, idx) => (
                    <li key={idx}>
                      <strong className="text-stone-900">2.{idx + 1} Reminder:</strong> {rem}
                    </li>
                  ))}
                  <li>
                    <strong className="text-stone-900">3. Misdirection:</strong>{' '}
                    {plan.misdirectionStep}
                  </li>
                  <li>
                    <strong className="text-stone-900">4. Payoff:</strong> {plan.payoffStep}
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
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-700">
                Linked Open Mystery / Foreshadowing Threads (WP04)
              </h3>
              {mysterySnapshot.unansweredMysteryThreads.length === 0 ? (
                <p className="mt-2 text-xs text-stone-500">
                  No open mystery threads recorded in Narrative Intelligence yet.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-stone-700">
                  {mysterySnapshot.unansweredMysteryThreads.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between rounded bg-stone-50 px-2.5 py-1.5"
                    >
                      <span>{t.title}</span>
                      <span className="text-[10px] font-medium uppercase text-amber-800">
                        {t.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-700">
                Epistemic Clue Holders (Who Knows What)
              </h3>
              {mysterySnapshot.clueHolders.length === 0 ? (
                <p className="mt-2 text-xs text-stone-500">
                  No character knowledge assertions tracked yet.
                </p>
              ) : (
                <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-stone-700">
                  {mysterySnapshot.clueHolders.map((c, idx) => (
                    <li key={idx} className="rounded bg-stone-50 px-2.5 py-1">
                      <strong>{c.holderName}</strong> ({c.epistemicState}): {c.statement}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <h3 className="mb-3 text-sm font-semibold text-stone-900">
              Mystery Board (Suspects, Motives, Clues, Red Herrings)
            </h3>
            <div className="grid gap-2 md:grid-cols-12">
              <select
                value={mysteryKind}
                onChange={(e) => setMysteryKind(e.target.value as MysteryBoardItem['kind'])}
                aria-label="Mystery item category"
                className="rounded-md border border-stone-200 px-2 py-1.5 text-xs md:col-span-2"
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
                className="rounded-md border border-stone-200 px-2.5 py-1.5 text-xs md:col-span-4"
              />
              <input
                type="text"
                value={mysteryReveal}
                onChange={(e) => setMysteryReveal(e.target.value)}
                placeholder="Reveal timing (e.g., Chapter 7)"
                aria-label="Reveal timing"
                className="rounded-md border border-stone-200 px-2.5 py-1.5 text-xs md:col-span-4"
              />
              <button
                type="button"
                onClick={handleAddMysteryItem}
                className="inline-flex items-center justify-center gap-1 rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 md:col-span-2"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
              <input
                type="text"
                value={mysteryDetail}
                onChange={(e) => setMysteryDetail(e.target.value)}
                placeholder="Clue trail or misdirection notes..."
                aria-label="Mystery item detail"
                className="rounded-md border border-stone-200 px-2.5 py-1.5 text-xs md:col-span-12"
              />
            </div>

            <div className="mt-3 space-y-2">
              {mysterySnapshot.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/70 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-800">
                        {item.kind}
                      </span>
                      <span className="text-xs font-semibold text-stone-900">{item.label}</span>
                      <span className="text-[11px] text-stone-500">
                        Reveal: {item.revealTiming}
                      </span>
                    </div>
                    {item.detail && <p className="mt-1 text-xs text-stone-600">{item.detail}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveToolbeltData({
                        mysteryBoard: mysterySnapshot.items.filter((m) => m.id !== item.id),
                      })
                    }
                    aria-label={`Remove mystery item ${item.label}`}
                    className="rounded p-1 text-stone-400 hover:bg-stone-200 hover:text-stone-800"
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
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  Character Intelligence &amp; Perspective Switcher
                </h3>
                <p className="text-[11px] text-stone-500">
                  Analytical viewpoint profile grounded in canon &amp; knowledge blind spots (not a
                  fictional live-roleplay chat).
                </p>
              </div>
              <select
                value={selectedCharId}
                onChange={(e) => setSelectedCharId(e.target.value)}
                aria-label="Select character for perspective analysis"
                className="rounded-md border border-stone-200 px-2.5 py-1.5 text-xs"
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
                <div className="rounded-lg bg-stone-50 p-3">
                  <p className="font-semibold text-stone-800">Perspective Filter Guidance</p>
                  <p className="mt-1 text-stone-600">
                    {perspectiveAnalysis.perspectiveRewriteGuidance}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-stone-800">Hidden Motivation Probes</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-stone-600">
                    {perspectiveAnalysis.hiddenMotivationQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded border border-stone-200 p-2.5">
                    <p className="font-semibold text-stone-800">
                      Known Facts ({perspectiveAnalysis.knownFactsHeld.length})
                    </p>
                    <p className="mt-1 text-[11px] text-stone-600">
                      {perspectiveAnalysis.knownFactsHeld.join(' · ') || 'None recorded yet.'}
                    </p>
                  </div>
                  <div className="rounded border border-stone-200 p-2.5">
                    <p className="font-semibold text-stone-800">
                      Blind Spots ({perspectiveAnalysis.blindSpotsOrFalseBeliefs.length})
                    </p>
                    <p className="mt-1 text-[11px] text-stone-600">
                      {perspectiveAnalysis.blindSpotsOrFalseBeliefs.join(' · ') ||
                        'None recorded yet.'}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-stone-500">
                Add at least one entity in Canon &amp; Knowledge to analyze perspectives.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">Creative Cross-Pollination</h3>
                <p className="text-[11px] text-amber-800">
                  Fictional Inspiration / Unverified Reference — Not Factual Verification.
                </p>
              </div>
              <select
                value={xpolDomain}
                onChange={(e) => setXpolDomain(e.target.value as CrossPollinationSeed['domain'])}
                aria-label="Cross-pollination domain"
                className="rounded-md border border-stone-200 px-2.5 py-1.5 text-xs"
              >
                <option value="psychology">Psychology</option>
                <option value="science">Science &amp; Systems</option>
                <option value="mythology">Mythology &amp; Folktale</option>
                <option value="history">Historical Patterns</option>
              </select>
            </div>
            <div className="space-y-2.5">
              {crossPollinationSeeds.map((seed) => (
                <div key={seed.id} className="rounded-lg border border-stone-200 bg-stone-50/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-900">{seed.title}</span>
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                      Fictional Inspiration
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-stone-700">{seed.fictionalInspirationPrompt}</p>
                  <p className="mt-1 text-[10px] text-stone-500">{seed.epistemicDisclaimer}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Narrative Tension Map (Measured + Qualitative ONLY — ZERO numeric quality scores) & Theme Weaver */}
      {activeTab === 'tension-themes' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-stone-900">
                Narrative Tension Map (Measured Metrics &amp; Qualitative Beats)
              </h3>
              <p className="text-xs text-stone-500">
                Displays measured word counts, dialogue ratio, and conflict cues alongside your
                qualitative tension tag. Never fabricates arbitrary numeric artistic quality scores.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-[11px] uppercase text-stone-500">
                    <th className="py-2 pr-3">Scene</th>
                    <th className="py-2 pr-3">Words</th>
                    <th className="py-2 pr-3">Dialogue %</th>
                    <th className="py-2 pr-3">Conflict Cues</th>
                    <th className="py-2">Qualitative Tension</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {tensionRows.map((row) => (
                    <tr key={row.sectionId}>
                      <td className="py-2 pr-3 font-medium text-stone-900">
                        {row.presentationOrder}. {row.sectionTitle}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-stone-700">
                        {row.measuredWordCount}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-stone-700">
                        {row.dialogueRatioPct}%
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-stone-700">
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
                          className="rounded border border-stone-200 bg-stone-50 px-2 py-1 text-xs capitalize"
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

          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="mb-3 flex items-center gap-2">
              <Layers className="h-4 w-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-stone-900">Theme Weaver Coverage</h3>
            </div>
            <div className="space-y-2.5">
              {themeInsights.map((ins) => (
                <div key={ins.themeLabel} className="rounded-lg border border-stone-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-900">{ins.themeLabel}</span>
                    <span className="text-[11px] text-stone-500">
                      {ins.sectionCoverage.filter((c) => c.matched).length}/
                      {ins.sectionCoverage.length} scenes resonant
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-stone-600">{ins.suggestion}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
