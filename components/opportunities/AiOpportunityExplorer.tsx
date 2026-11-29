/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ManuscriptSection, OpportunityProposal } from '../../shared/narrativeTypes';
import type { CreativeProject } from '../../shared/types';
import type { OpportunityProposalInput } from '../../lib/narrative/opportunityProposals';
import { buildClientBudgetDisclosure } from '../../lib/narrative/aiBudgetClient';
import { validateExploredOpportunities } from '../../lib/narrative/projections/kinshipProjection';
import { requestCreativeOpportunities } from '../../services/apiClient';
import {
  ATELIER_BTN_PRIMARY,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

const OPPORTUNITY_CATEGORIES = [
  'character arc',
  'relationships',
  'plot & stakes',
  'pacing',
  'themes',
  'foreshadowing',
  'worldbuilding',
  'voice & style',
] as const;

interface AiOpportunityExplorerProps {
  project: CreativeProject;
  projectRevision: number;
  sections: ManuscriptSection[];
  existingProposals: OpportunityProposal[];
  aiConfigured: boolean;
  fieldClass: string;
  onCreate: (input: OpportunityProposalInput, expectedRevision: number) => void;
  onCreateBatch?: (inputs: OpportunityProposalInput[], expectedRevision: number) => void;
}

const AiOpportunityExplorer: React.FC<AiOpportunityExplorerProps> = ({
  project,
  projectRevision,
  sections,
  existingProposals,
  aiConfigured,
  fieldClass,
  onCreate,
  onCreateBatch,
}) => {
  const [exploreScope, setExploreScope] = useState<'project' | 'scene' | 'character'>('project');
  const [exploreTargetId, setExploreTargetId] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    'character arc',
    'plot & stakes',
    'relationships',
  ]);
  const [customGoal, setCustomGoal] = useState('');
  const [exploring, setExploring] = useState(false);
  const [exploreStatus, setExploreStatus] = useState('');
  const [exploreError, setExploreError] = useState('');

  const mountedRef = useRef(true);
  const requestEpochRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeProjectIdRef = useRef(project.id);

  useEffect(() => {
    mountedRef.current = true;
    activeProjectIdRef.current = project.id;
    return () => {
      mountedRef.current = false;
      requestEpochRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [project.id]);

  const characters = useMemo(
    () => project.snapshot.entities.filter((e) => !e.excluded && e.category === 'character'),
    [project.snapshot.entities]
  );

  const explorePayload = useMemo(() => {
    const confirmedEntities = project.snapshot.entities
      .filter((e) => !e.excluded && e.status === 'confirmed' && e.epistemicKind !== 'belief' && e.epistemicKind !== 'reported')
      .slice(0, 40)
      .map((e) => ({
        id: e.id ?? e.name,
        name: e.name,
        category: e.category,
        description: e.description?.slice(0, 400),
        status: e.status,
        attributes: e.attributes
          .filter((a) => a.status === 'confirmed' && a.name !== 'existence')
          .slice(0, 12)
          .map((a) => ({ id: a.id, name: a.name, value: a.confirmedValue ?? a.value[0]?.name ?? '', status: a.status })),
      }));
    const confirmedRels = project.snapshot.relationships
      .filter((r) => r.status === 'confirmed')
      .slice(0, 60)
      .map((r) => ({ id: r.id, sourceId: r.sourceId, targetId: r.targetId, source: r.source, target: r.target, label: r.label, status: r.status }));
    const storyBible: Record<string, string> = {};
    for (const [k, f] of Object.entries(project.snapshot.storyBible)) {
      if (f.status === 'confirmed' && f.value.trim()) storyBible[k] = f.value.trim().slice(0, 500);
    }
    const scopedSections =
      exploreScope === 'scene' && exploreTargetId
        ? sections.filter((s) => s.id === exploreTargetId)
        : sections.slice(0, 6);

    return {
      projectId: project.id,
      baseRevision: project.revision,
      scope: exploreScope,
      ...(exploreScope !== 'project' && exploreTargetId ? { scopeTargetId: exploreTargetId } : {}),
      categories: selectedCategories,
      ...(customGoal.trim() ? { customGoal: customGoal.trim() } : {}),
      entities: confirmedEntities,
      relationships: confirmedRels,
      storyBible,
      sections: scopedSections.map((s) => ({
        id: s.id,
        title: s.title || `${s.kind}`,
        kind: s.kind,
        text: s.text.slice(0, 4_000),
      })),
      existingTitles: existingProposals.map((o) => o.description.slice(0, 180)).slice(0, 40),
    };
  }, [project, exploreScope, exploreTargetId, selectedCategories, customGoal, sections, existingProposals]);

  const budgetDisclosure = useMemo(
    () => buildClientBudgetDisclosure('opportunities', `Explore Improvements (${exploreScope})`, explorePayload),
    [explorePayload, exploreScope]
  );

  const handleExplore = async () => {
    if (exploring) return;
    if (!aiConfigured) {
      setExploreError('No AI provider is configured. Connect a provider in AI Settings to run AI opportunity exploration.');
      return;
    }
    if (selectedCategories.length === 0) {
      setExploreError('Select at least one creative category.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const epoch = ++requestEpochRef.current;
    const requestProjectId = project.id;

    setExploring(true);
    setExploreError('');
    setExploreStatus('');
    try {
      const response = await requestCreativeOpportunities(explorePayload, controller.signal);
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        epoch !== requestEpochRef.current ||
        requestProjectId !== activeProjectIdRef.current
      ) {
        return;
      }
      const validated = validateExploredOpportunities(project, response.opportunities);
      if (validated.validInputs.length === 0) {
        setExploreStatus(
          validated.droppedDuplicates > 0
            ? `No new ideas added (${validated.droppedDuplicates} duplicate suggestion(s) skipped).`
            : 'No new opportunities returned for this scope.'
        );
      } else {
        if (onCreateBatch) {
          onCreateBatch(validated.validInputs, projectRevision);
        } else {
          validated.validInputs.forEach((item, idx) => {
            onCreate(item, projectRevision + idx);
          });
        }
        const notes: string[] = [`Added ${validated.validInputs.length} AI suggestion(s) as pending ideas.`];
        if (validated.droppedDuplicates > 0) notes.push(`${validated.droppedDuplicates} duplicate(s) skipped.`);
        if (validated.strippedInvalidRefs > 0) notes.push(`${validated.strippedInvalidRefs} invalid ref(s) stripped.`);
        setExploreStatus(notes.join(' '));
      }
    } catch (cause) {
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        epoch !== requestEpochRef.current ||
        requestProjectId !== activeProjectIdRef.current
      ) {
        return;
      }
      setExploreError(cause instanceof Error ? cause.message : 'Opportunity exploration failed.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (mountedRef.current && epoch === requestEpochRef.current) {
        setExploring(false);
      }
    }
  };

  return (
    <section
      aria-labelledby="explore-ai-heading"
      className="pcc-draft-surface space-y-3 rounded-xl p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="explore-ai-heading" className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          Explore Improvements (AI)
        </h4>
        <AtelierStatusBadge tone="inference" label="Draft Exploration" />
      </div>
      {!aiConfigured && (
        <AtelierAsyncBanner
          tone="belief"
          phaseLabel="No AI provider connected"
          detail="Configure a provider in AI Settings to run AI exploration; you can still record, stage, and review manual ideas below."
        />
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-pcc-ink dark:text-pcc-dark-ink">
        <label className="space-y-1">
          <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Scope</span>
          <select
            value={exploreScope}
            onChange={(e) => {
              setExploreScope(e.target.value as 'project' | 'scene' | 'character');
              setExploreTargetId('');
            }}
            className={fieldClass}
          >
            <option value="project">Whole Project</option>
            <option value="scene" disabled={sections.length === 0}>Specific Scene</option>
            <option value="character" disabled={characters.length === 0}>Specific Character</option>
          </select>
        </label>
        {exploreScope === 'scene' && (
          <label className="space-y-1">
            <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Target Scene</span>
            <select value={exploreTargetId} onChange={(e) => setExploreTargetId(e.target.value)} className={fieldClass}>
              <option value="">Choose scene…</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.title || `Untitled ${s.kind}`}</option>
              ))}
            </select>
          </label>
        )}
        {exploreScope === 'character' && (
          <label className="space-y-1">
            <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Target Character</span>
            <select value={exploreTargetId} onChange={(e) => setExploreTargetId(e.target.value)} className={fieldClass}>
              <option value="">Choose character…</option>
              {characters.map((c) => (
                <option key={c.id ?? c.name} value={c.id ?? c.name}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Categories</legend>
        <div className="flex flex-wrap gap-1.5">
          {OPPORTUNITY_CATEGORIES.map((cat) => {
            const checked = selectedCategories.includes(cat);
            return (
              <label
                key={cat}
                className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                  checked
                    ? 'border-pcc-action bg-pcc-action/10 font-medium text-pcc-ink dark:border-pcc-dark-action dark:bg-pcc-dark-action/15 dark:text-pcc-dark-ink'
                    : 'border-pcc-line bg-pcc-surface text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setSelectedCategories((prev) =>
                      e.target.checked ? [...prev, cat] : prev.filter((item) => item !== cat)
                    )
                  }
                />
                <span className="capitalize">{cat}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <label className="block space-y-1 text-xs">
        <span className="font-medium text-pcc-secondary dark:text-pcc-dark-secondary">Optional focus goal</span>
        <input
          type="text"
          maxLength={500}
          value={customGoal}
          onChange={(e) => setCustomGoal(e.target.value)}
          placeholder="e.g. Raise tension before the dinner toast"
          className={fieldClass}
        />
      </label>
      <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted tabular-nums">
        Preflight: {budgetDisclosure.inputChars.toLocaleString()} / {budgetDisclosure.maxInputChars.toLocaleString()} chars · ~{budgetDisclosure.estimatedInputTokens.toLocaleString()} / {budgetDisclosure.maxInputTokens.toLocaleString()} est. tokens.
      </p>
      {budgetDisclosure.warning && (
        <p role="alert" className="text-[11px] font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
          {budgetDisclosure.warning}
        </p>
      )}
      <button
        type="button"
        disabled={
          exploring ||
          !aiConfigured ||
          !budgetDisclosure.withinLimit ||
          selectedCategories.length === 0 ||
          (exploreScope !== 'project' && !exploreTargetId)
        }
        onClick={() => void handleExplore()}
        className={ATELIER_BTN_PRIMARY}
      >
        {exploring ? 'Exploring ideas…' : 'Explore Improvements with AI'}
      </button>
      {exploreError && (
        <p role="alert" className="text-xs font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
          {exploreError}
        </p>
      )}
      {exploreStatus && (
        <p role="status" className="text-xs font-medium text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
          {exploreStatus}
        </p>
      )}
    </section>
  );
};

export default AiOpportunityExplorer;
