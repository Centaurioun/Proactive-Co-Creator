/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import type { Entity, Relationship } from '../../shared/types';

export type PlanMobileTab = 'decisions' | 'graph' | 'inspector' | 'output';
export type PlanInspectorDestination = 'story-bible' | 'timeline' | 'mind-map' | 'opportunities';
export type WorldVisualizationTab =
  | 'story-map'
  | 'mind-map'
  | 'causality'
  | 'timeline'
  | 'epistemic'
  | 'threads';

export interface AdaptivePlanWorkspaceProps {
  projectName: string;
  pendingDecisionCount: number;
  mobileTab: PlanMobileTab;
  onMobileTabChange: (tab: PlanMobileTab) => void;
  worldView: WorldVisualizationTab;
  onWorldViewChange: (view: WorldVisualizationTab) => void;
  entities: Entity[];
  relationships: Relationship[];
  selectedEntityId: string | null;
  selectedRelationshipId: string | null;
  onSelectEntity: (entity: Entity) => void;
  onSelectRelationship: (relationship: Relationship) => void;
  onOpenInspectorTab: (tab: PlanInspectorDestination) => void;
  outputExpanded: boolean;
  onToggleOutput: () => void;
  scrubberBar?: React.ReactNode;
  decisionInbox: React.ReactNode;
  graphCanvas: React.ReactNode;
  contextualInspector: React.ReactNode;
  generatedOutput: React.ReactNode;
  graphControls?: React.ReactNode;
}

function reviewLabel(status?: string, epistemicKind?: string): string {
  const kindLabel = epistemicKind === 'belief'
    ? 'Belief'
    : epistemicKind === 'reported'
      ? 'Reported'
      : epistemicKind === 'interpretation'
        ? 'Inference'
        : epistemicKind === 'ambiguous'
          ? 'Ambiguous'
          : epistemicKind === 'user-authored'
            ? 'Author canon'
            : '';
  const approvalLabel = status === 'confirmed'
    ? epistemicKind === 'user-authored' ? '' : 'Canon'
    : status === 'pending'
      ? 'Proposed'
      : status === 'rejected'
        ? 'Rejected'
        : '';
  return [kindLabel, approvalLabel].filter(Boolean).join(' · ') || 'Unreviewed';
}

const tabButtonClass =
  'inline-flex min-h-8 items-center rounded-lg border border-pcc-control/60 bg-pcc-surface px-2.5 text-xs font-semibold text-pcc-ink shadow-xs hover:border-pcc-action hover:text-pcc-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control/60 dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:border-pcc-dark-action dark:hover:text-pcc-dark-action dark:focus-visible:ring-pcc-dark-focus';

const WORLD_TABS: Array<{ id: WorldVisualizationTab; label: string; shortLabel: string }> = [
  { id: 'story-map', label: 'Story Map (V2)', shortLabel: 'Map' },
  { id: 'mind-map', label: 'Mind Map (V1)', shortLabel: 'Mind Map' },
  { id: 'causality', label: 'Causality (V3)', shortLabel: 'Causality' },
  { id: 'timeline', label: 'Dual Timeline (V4)', shortLabel: 'Timeline' },
  { id: 'epistemic', label: 'Knowledge Matrix (V5)', shortLabel: 'Knowledge' },
  { id: 'threads', label: 'Threads & Promises (V6)', shortLabel: 'Threads' },
];

const AdaptivePlanWorkspace: React.FC<AdaptivePlanWorkspaceProps> = ({
  projectName,
  pendingDecisionCount,
  mobileTab,
  onMobileTabChange,
  worldView,
  onWorldViewChange,
  entities,
  relationships,
  selectedEntityId,
  selectedRelationshipId,
  onSelectEntity,
  onSelectRelationship,
  onOpenInspectorTab,
  outputExpanded,
  onToggleOutput,
  scrubberBar,
  decisionInbox,
  graphCanvas,
  contextualInspector,
  generatedOutput,
  graphControls,
}) => {
  const [showInbox, setShowInbox] = useState(false);
  const [showInspector, setShowInspector] = useState(true);
  const [entityQuery, setEntityQuery] = useState('');
  const [showAllNavRows, setShowAllNavRows] = useState(false);

  const visibleEntities = useMemo(() => {
    const query = entityQuery.trim().toLocaleLowerCase();
    return entities
      .filter((entity) => !entity.excluded && (entity.status ?? 'confirmed') !== 'rejected')
      .filter((entity) => !query || `${entity.name} ${entity.category ?? ''}`.toLocaleLowerCase().includes(query));
  }, [entities, entityQuery]);

  const visibleRelationships = useMemo(() => {
    const query = entityQuery.trim().toLocaleLowerCase();
    return relationships
      .filter((relationship) => (relationship.status ?? 'confirmed') !== 'rejected')
      .filter((relationship) =>
        !query || `${relationship.source} ${relationship.label} ${relationship.target}`.toLocaleLowerCase().includes(query)
      );
  }, [relationships, entityQuery]);

  const navEntities = showAllNavRows || visibleEntities.length <= 200
    ? visibleEntities
    : visibleEntities.slice(0, 200);
  const navRelationships = showAllNavRows || visibleRelationships.length <= 200
    ? visibleRelationships
    : visibleRelationships.slice(0, 200);

  const openInspector = (tab: PlanInspectorDestination) => {
    onOpenInspectorTab(tab);
    onMobileTabChange('inspector');
  };

  const decisionsClass = `min-h-0 flex-col overflow-hidden rounded-xl border border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-canvas ${mobileTab === 'decisions' ? 'flex min-h-[380px] xl:min-h-0' : 'hidden'} ${showInbox ? 'xl:flex' : 'xl:hidden'}`;
  const canvasClass = `min-h-[420px] xl:min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-canvas ${mobileTab === 'graph' || mobileTab === 'output' ? 'flex' : 'hidden'} xl:flex`;
  const inspectorClass = `min-h-0 flex-col overflow-hidden rounded-xl border border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-canvas ${mobileTab === 'inspector' ? 'flex min-h-[380px] xl:min-h-0' : 'hidden'} ${showInspector ? 'xl:flex' : 'xl:hidden'}`;

  return (
    <section
      aria-label="Story World and Narrative Intelligence workspace"
      className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto xl:h-full xl:overflow-hidden bg-pcc-canvas p-2 text-pcc-ink dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink sm:gap-2.5 sm:p-3"
    >
      <header className="flex flex-col gap-1.5 rounded-xl border border-pcc-line bg-pcc-surface px-2.5 py-2 shadow-sm dark:border-pcc-dark-line dark:bg-pcc-dark-surface sm:px-4 xl:flex-row xl:flex-wrap xl:items-center xl:justify-between xl:gap-2">
        <div className="flex items-center justify-between gap-2 min-w-[140px]">
          <h1 className="font-display text-sm font-bold tracking-tight sm:text-lg truncate">
            World <span className="text-xs font-normal text-pcc-muted dark:text-pcc-dark-muted">· {projectName}</span>
          </h1>
          <nav aria-label="World context tools mobile" className="flex items-center gap-1 xl:hidden">
            <button type="button" className={`${tabButtonClass} px-2`} aria-expanded={showInbox} onClick={() => setShowInbox((value) => !value)}>
              Inbox <span className="ml-1 font-mono text-[10px] tabular-nums">({pendingDecisionCount})</span>
            </button>
          </nav>
        </div>

        <nav aria-label="World visualizations switcher" className="flex items-center gap-1 overflow-x-auto pb-0.5 xl:flex-wrap xl:pb-0" role="tablist">
          {WORLD_TABS.map((tab) => {
            const active = worldView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`world-tab-${tab.id}`}
                onClick={() => {
                  onWorldViewChange(tab.id);
                  onMobileTabChange('graph');
                }}
                className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
                  active
                    ? 'border-pcc-action bg-pcc-action text-pcc-action-contrast dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                    : 'border-pcc-line bg-pcc-canvas text-pcc-secondary hover:border-pcc-action/50 hover:text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-secondary dark:hover:border-pcc-dark-action/50 dark:hover:text-pcc-dark-ink'
                }`}
              >
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <nav aria-label="World context tools" className="hidden xl:flex flex-wrap items-center gap-1.5">
          <button type="button" className={tabButtonClass} aria-expanded={showInbox} onClick={() => setShowInbox((value) => !value)}>
            Inbox <span className="ml-1 font-mono text-[11px] tabular-nums">({pendingDecisionCount})</span>
          </button>
          <button type="button" className={tabButtonClass} aria-expanded={showInspector} onClick={() => setShowInspector((value) => !value)}>
            Inspector
          </button>
          <button type="button" className={tabButtonClass} aria-expanded={outputExpanded} onClick={onToggleOutput}>
            Output
          </button>
          <button type="button" className={`${tabButtonClass} hidden sm:inline-flex`} onClick={() => openInspector('story-bible')}>
            Story Bible
          </button>
          <button type="button" className={`${tabButtonClass} hidden sm:inline-flex`} onClick={() => openInspector('opportunities')}>
            Ideas
          </button>
        </nav>
      </header>

      {scrubberBar && <div className="shrink-0 overflow-hidden rounded-xl border border-pcc-line dark:border-pcc-dark-line">{scrubberBar}</div>}

      {graphControls && (
        <details className="shrink-0 rounded-xl border border-pcc-line bg-pcc-surface px-3 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface xl:hidden">
          <summary className="cursor-pointer text-xs sm:text-sm font-semibold text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-ink">Story idea and generation</summary>
          <div className="mt-2">{graphControls}</div>
        </details>
      )}

      <div className={`grid min-h-0 flex-1 grid-cols-1 gap-2.5 xl:gap-3 ${
        showInbox && showInspector
          ? 'xl:grid-cols-[minmax(220px,0.82fr)_minmax(0,2.4fr)_minmax(250px,0.95fr)]'
          : showInbox
            ? 'xl:grid-cols-[minmax(250px,0.82fr)_minmax(0,2.4fr)]'
            : showInspector
              ? 'xl:grid-cols-[minmax(0,2.4fr)_minmax(250px,0.95fr)]'
              : 'xl:grid-cols-1'
      }`}>
        <aside className={decisionsClass} aria-label="Decision inbox">
          <div className="flex items-center justify-between border-b border-pcc-line px-3 py-2 dark:border-pcc-dark-line">
            <h2 className="text-sm font-semibold">Decision inbox</h2>
            <span className="text-xs tabular-nums text-pcc-muted dark:text-pcc-dark-muted">{pendingDecisionCount} pending</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{decisionInbox}</div>
        </aside>

        <main className={canvasClass} aria-label="Narrative visualization and generated output">
          {graphControls && worldView === 'story-map' && <div className="hidden shrink-0 xl:block">{graphControls}</div>}
          <div className={`min-h-0 flex-1 overflow-y-auto xl:overflow-hidden ${mobileTab === 'graph' ? 'flex flex-col' : 'hidden'} xl:flex xl:flex-col`}>{graphCanvas}</div>
          <section
            className={`flex-col overflow-hidden border-t border-pcc-line dark:border-pcc-dark-line ${
              mobileTab === 'output'
                ? 'flex min-h-0 flex-1'
                : outputExpanded
                  ? 'hidden xl:flex xl:h-[min(38vh,19rem)] xl:min-h-36 xl:shrink-0'
                  : 'hidden'
            }`}
            aria-label="Generated output reader"
          >
            <div className="flex items-center justify-between px-3 py-2">
              <h2 className="text-sm font-semibold">Generated output</h2>
              <button type="button" className="text-xs font-semibold text-pcc-action underline-offset-2 hover:underline dark:text-pcc-dark-action" onClick={() => onMobileTabChange('output')}>Open reader</button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">{generatedOutput}</div>
          </section>
        </main>

        <aside className={inspectorClass} aria-label="Contextual narrative inspector">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <details className="shrink-0 border-b border-pcc-line dark:border-pcc-dark-line">
              <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:text-pcc-dark-ink dark:focus-visible:ring-pcc-dark-focus">
                Navigate entities ({visibleEntities.length}) and relationships ({visibleRelationships.length})
              </summary>
              <div className="space-y-2 px-3 pb-3">
                <label className="sr-only" htmlFor="adaptive-plan-narrative-search">Search narrative map</label>
                <input
                  id="adaptive-plan-narrative-search"
                  type="search"
                  value={entityQuery}
                  onChange={(event) => setEntityQuery(event.target.value)}
                  placeholder="Find a character or relationship"
                  className="min-h-9 w-full rounded-md border border-pcc-control/70 bg-pcc-surface px-2.5 text-xs text-pcc-ink placeholder:text-pcc-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control/70 dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:focus-visible:ring-pcc-dark-focus"
                />
                <ul className="max-h-40 space-y-0.5 overflow-y-auto" aria-label="Story entities">
                  {navEntities.map((entity) => (
                    <li key={entity.id ?? entity.name}>
                      <button
                        type="button"
                        aria-current={selectedEntityId === (entity.id ?? entity.name) ? 'true' : undefined}
                        onClick={() => {
                          onSelectEntity(entity);
                          onMobileTabChange('inspector');
                        }}
                        className="flex min-h-8 w-full items-center justify-between gap-2 rounded px-2 text-left text-xs hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:hover:bg-pcc-dark-line dark:focus-visible:ring-pcc-dark-focus"
                      >
                        <span className="truncate">{entity.name}</span>
                        <span className="shrink-0 text-[10px] text-pcc-muted dark:text-pcc-dark-muted">{reviewLabel(entity.status, entity.epistemicKind)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <ul className="max-h-40 space-y-0.5 overflow-y-auto border-t border-pcc-line pt-1 dark:border-pcc-dark-line" aria-label="Story relationships">
                  {navRelationships.map((relationship) => (
                    <li key={relationship.id ?? `${relationship.source}:${relationship.label}:${relationship.target}`}>
                      <button
                        type="button"
                        aria-current={selectedRelationshipId === relationship.id ? 'true' : undefined}
                        onClick={() => {
                          onSelectRelationship(relationship);
                          onMobileTabChange('inspector');
                        }}
                        className="flex min-h-8 w-full items-center justify-between gap-2 rounded px-2 text-left text-xs hover:bg-pcc-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:hover:bg-pcc-dark-line dark:focus-visible:ring-pcc-dark-focus"
                      >
                        <span className="min-w-0 truncate" title={`${relationship.source} — ${relationship.label} — ${relationship.target}`}>
                          {relationship.source} <span aria-hidden="true">→</span> {relationship.label} <span aria-hidden="true">→</span> {relationship.target}
                        </span>
                        <span className="shrink-0 text-[10px] text-pcc-muted dark:text-pcc-dark-muted">{reviewLabel(relationship.status, relationship.epistemicKind)}</span>
                      </button>
                    </li>
                  ))}
                  {navRelationships.length === 0 && <li className="px-2 py-1 text-xs text-pcc-muted">No matching relationships.</li>}
                </ul>
                {!showAllNavRows && (visibleEntities.length > 200 || visibleRelationships.length > 200) && (
                  <button
                    type="button"
                    onClick={() => setShowAllNavRows(true)}
                    className="w-full rounded border border-pcc-line px-2 py-1 text-[11px] font-medium hover:bg-pcc-canvas dark:border-pcc-dark-line dark:hover:bg-pcc-dark-canvas"
                  >
                    Show all {visibleEntities.length} entities and {visibleRelationships.length} relationships
                  </button>
                )}
              </div>
            </details>
            <div className="min-h-0 flex-1 overflow-y-auto">{contextualInspector}</div>
          </div>
        </aside>
      </div>
    </section>
  );
};

export default AdaptivePlanWorkspace;
