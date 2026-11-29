import type { CreativeProject } from '../../shared/types';
import type { ImportEnhancementProposal } from '../../shared/narrativeAiSchemas';
import type { ManuscriptSection } from '../../shared/narrativeTypes';
import type { ClientBudgetDisclosure } from '../../lib/narrative/aiBudgetClient';
import type { CrossProjectIdentityDecision, CrossProjectIdentityMatch } from '../../lib/narrative/import/appendApply';
import type { VerifiedExtraction } from '../../lib/narrative/import/proposalValidator';
import { workspaceButton } from '../manuscript/ManuscriptEditor';
import { ATELIER_BTN_PRIMARY, ATELIER_INPUT, AtelierStatusBadge } from '../ui/AtelierPrimitives';

interface CandidateReviewSectionProps {
  sourceOnlyMode: boolean;
  analysisComplete: boolean;
  progress: string;
  rejectedEvidenceCount: number;
  extraction: VerifiedExtraction;
  explicitProposalIds: string[];
  unclassifiedFindingsCount: number;
  scope: 'complete' | 'selective';
  identityMatches: Array<{ leftId: string; rightId: string; matchedName: string; reason: 'same-name' | 'alias-overlap' }>;
  acceptedIds: Set<string>;
  rejectedIds: Set<string>;
  creating: boolean;
  createError: string;
  strategy: 'faithful' | 'enhance';
  enhanceGoals: string;
  enhanceBudget: ClientBudgetDisclosure;
  enhanceBusy: boolean;
  enhanceError: string;
  enhancements: ImportEnhancementProposal[];
  acceptedEnhancementIds: Set<string>;
  aiConfigured: boolean;
  destination: 'new' | 'append';
  existingProjects: CreativeProject[];
  targetProject: CreativeProject | null;
  targetSections: ManuscriptSection[];
  insertPositionKey: string;
  appendTargetChanged: boolean;
  isDuplicateSource: boolean;
  allowDuplicateSource: boolean;
  crossProjectMatches: CrossProjectIdentityMatch[];
  identityDecisions: Record<string, CrossProjectIdentityDecision>;
  projectName: string;
  canAppendFeature: boolean;
  canCreateNew: boolean;
  canApplyAppend: boolean;
  onAcceptAllExplicit: () => void;
  onToggleAccepted: (id: string, checked: boolean) => void;
  onToggleRejected: (id: string, checked: boolean) => void;
  onEnhanceGoalsChange: (goals: string) => void;
  onRunStage2Enhancements: () => void;
  onToggleEnhancementAccepted: (id: string, checked: boolean) => void;
  onDestinationChange: (destination: 'new' | 'append') => void;
  onProjectNameChange: (name: string) => void;
  onSelectAppendTarget: (project: CreativeProject) => void;
  onInsertPositionChange: (key: string) => void;
  onAllowDuplicateSourceChange: (allowed: boolean) => void;
  onIdentityDecisionChange: (incomingEntityId: string, decision: CrossProjectIdentityDecision) => void;
  onCommitImport: () => void;
}

export function CandidateReviewSection(props: CandidateReviewSectionProps) {
  const {
    sourceOnlyMode, analysisComplete, progress, rejectedEvidenceCount, extraction, explicitProposalIds,
    unclassifiedFindingsCount, scope, identityMatches, acceptedIds, rejectedIds, creating, createError,
    strategy, enhanceGoals, enhanceBudget, enhanceBusy, enhanceError, enhancements, acceptedEnhancementIds,
    aiConfigured, destination, existingProjects, targetProject, targetSections, insertPositionKey,
    appendTargetChanged, isDuplicateSource, allowDuplicateSource, crossProjectMatches, identityDecisions,
    projectName, canAppendFeature, canCreateNew, canApplyAppend,
    onAcceptAllExplicit, onToggleAccepted, onToggleRejected, onEnhanceGoalsChange, onRunStage2Enhancements,
    onToggleEnhancementAccepted, onDestinationChange, onProjectNameChange, onSelectAppendTarget,
    onInsertPositionChange, onAllowDuplicateSourceChange, onIdentityDecisionChange, onCommitImport,
  } = props;

  return (
    <section className="pcc-sheet space-y-4 rounded-xl p-4 sm:p-5" aria-labelledby="import-review-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="import-review-title" className="font-display text-xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          {sourceOnlyMode ? '3. Confirm source-only destination' : '3. Review extracted candidates'}
        </h2>
        <AtelierStatusBadge tone="inference" label="Pending Author Approval" />
      </div>
      <p className="text-sm text-pcc-muted dark:text-pcc-dark-muted">
        {sourceOnlyMode
          ? 'No analysis was run. The complete inspected text remains the manuscript, and the source record carries its digest, parser metadata, and retention choice.'
          : `${analysisComplete ? 'All planned source segments were analyzed.' : `Partial analysis · ${progress}`}. Only confirmed findings enter the canonical graph; unchecked findings remain pending with evidence. Rejected quotes: ${rejectedEvidenceCount}. Duplicate names remain separate pending author review.`}
      </p>
      {!sourceOnlyMode && (
        <>
          <button
            type="button"
            className={workspaceButton}
            disabled={explicitProposalIds.length === 0 || creating}
            onClick={onAcceptAllExplicit}
          >
            Accept evidence-backed explicit findings ({explicitProposalIds.length})
          </button>

          {strategy === 'enhance' && (
            <Stage2EnhancementPanel
              enhanceGoals={enhanceGoals}
              enhanceBudget={enhanceBudget}
              enhanceBusy={enhanceBusy}
              enhanceError={enhanceError}
              enhancements={enhancements}
              acceptedEnhancementIds={acceptedEnhancementIds}
              aiConfigured={aiConfigured}
              onEnhanceGoalsChange={onEnhanceGoalsChange}
              onRunStage2Enhancements={onRunStage2Enhancements}
              onToggleEnhancementAccepted={onToggleEnhancementAccepted}
            />
          )}

          {destination === 'append' && targetProject && (
            <AppendIdentityReviewPanel
              targetProject={targetProject}
              isDuplicateSource={isDuplicateSource}
              allowDuplicateSource={allowDuplicateSource}
              crossProjectMatches={crossProjectMatches}
              identityDecisions={identityDecisions}
              onAllowDuplicateSourceChange={onAllowDuplicateSourceChange}
              onIdentityDecisionChange={onIdentityDecisionChange}
            />
          )}

          <ExtractionCandidatesList
            extraction={extraction}
            scope={scope}
            unclassifiedFindingsCount={unclassifiedFindingsCount}
            identityMatches={identityMatches}
            acceptedIds={acceptedIds}
            rejectedIds={rejectedIds}
            onToggleAccepted={onToggleAccepted}
            onToggleRejected={onToggleRejected}
          />
        </>
      )}

      <DestinationFieldset
        destination={destination}
        existingProjects={existingProjects}
        canAppendFeature={canAppendFeature}
        projectName={projectName}
        targetProject={targetProject}
        targetSections={targetSections}
        insertPositionKey={insertPositionKey}
        appendTargetChanged={appendTargetChanged}
        onDestinationChange={onDestinationChange}
        onProjectNameChange={onProjectNameChange}
        onSelectAppendTarget={onSelectAppendTarget}
        onInsertPositionChange={onInsertPositionChange}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={ATELIER_BTN_PRIMARY}
          disabled={creating || (destination === 'new' ? !canCreateNew : !canApplyAppend)}
          onClick={onCommitImport}
        >
          {creating
            ? destination === 'append' ? 'Appending to project…' : 'Creating project…'
            : destination === 'append' ? `Append to "${targetProject?.name ?? 'Project'}"` : 'Create Project'}
        </button>
        {createError && <p role="alert" className="text-sm font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{createError}</p>}
      </div>
    </section>
  );
}

function Stage2EnhancementPanel({
  enhanceGoals, enhanceBudget, enhanceBusy, enhanceError, enhancements, acceptedEnhancementIds, aiConfigured,
  onEnhanceGoalsChange, onRunStage2Enhancements, onToggleEnhancementAccepted,
}: {
  enhanceGoals: string;
  enhanceBudget: ClientBudgetDisclosure;
  enhanceBusy: boolean;
  enhanceError: string;
  enhancements: ImportEnhancementProposal[];
  acceptedEnhancementIds: Set<string>;
  aiConfigured: boolean;
  onEnhanceGoalsChange: (goals: string) => void;
  onRunStage2Enhancements: () => void;
  onToggleEnhancementAccepted: (id: string, checked: boolean) => void;
}) {
  return (
    <div className="pcc-draft-surface space-y-2.5 rounded-lg p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          Optional Stage 2: Post-Faithful Enhancement &amp; Correction Proposals
        </h3>
        <AtelierStatusBadge tone="inference" label="Draft — Not Canonical" />
      </div>
      <p className="text-pcc-muted dark:text-pcc-dark-muted">
        Faithful extraction above is complete and immutable. Optionally generate separate creative/correction suggestions saved as pending opportunities — never mixed into extracted facts or original source text.
      </p>
      <label className="block space-y-1">
        <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Optional enhancement goals</span>
        <input
          type="text"
          maxLength={500}
          value={enhanceGoals}
          onChange={(e) => onEnhanceGoalsChange(e.target.value)}
          placeholder="e.g. Flag dialogue rhythm improvements or continuity corrections"
          className={ATELIER_INPUT}
        />
      </label>
      <p className="pcc-tabular font-mono text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
        Preflight: {enhanceBudget.inputChars.toLocaleString()} / {enhanceBudget.maxInputChars.toLocaleString()} chars · ~{enhanceBudget.estimatedInputTokens.toLocaleString()} / {enhanceBudget.maxInputTokens.toLocaleString()} est. tokens.
      </p>
      <button
        type="button"
        disabled={enhanceBusy || !aiConfigured || !enhanceBudget.withinLimit}
        onClick={onRunStage2Enhancements}
        className={ATELIER_BTN_PRIMARY}
      >
        {enhanceBusy ? 'Generating Stage 2 proposals…' : 'Generate Enhancement Proposals'}
      </button>
      {enhanceError && <p role="alert" className="font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{enhanceError}</p>}
      {enhancements.length > 0 && (
        <div className="space-y-2 pt-1">
          {enhancements.map((enh) => (
            <article key={enh.id} className="pcc-sheet space-y-1 rounded-md p-2.5">
              <label className="flex flex-wrap items-center gap-2 font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                <input
                  type="checkbox"
                  checked={acceptedEnhancementIds.has(enh.id)}
                  onChange={(e) => onToggleEnhancementAccepted(enh.id, e.target.checked)}
                  className="accent-pcc-action"
                />
                <span>{enh.title}</span>
                <AtelierStatusBadge tone="inference" label={`AI Enhancement · ${enh.category}`} />
              </label>
              <p className="text-pcc-muted dark:text-pcc-dark-muted">{enh.rationale}</p>
              {enh.beforeExcerpt && <p className="text-pcc-danger-ink dark:text-pcc-dark-danger-ink">Before: {enh.beforeExcerpt}</p>}
              <p className="text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">Suggested: {enh.afterExcerpt}</p>
              {enh.assumptions.length > 0 && (
                <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">Assumptions: {enh.assumptions.join('; ')}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function AppendIdentityReviewPanel({
  targetProject, isDuplicateSource, allowDuplicateSource, crossProjectMatches, identityDecisions,
  onAllowDuplicateSourceChange, onIdentityDecisionChange,
}: {
  targetProject: CreativeProject;
  isDuplicateSource: boolean;
  allowDuplicateSource: boolean;
  crossProjectMatches: CrossProjectIdentityMatch[];
  identityDecisions: Record<string, CrossProjectIdentityDecision>;
  onAllowDuplicateSourceChange: (allowed: boolean) => void;
  onIdentityDecisionChange: (incomingEntityId: string, decision: CrossProjectIdentityDecision) => void;
}) {
  return (
    <div className="space-y-2.5 rounded-lg border border-pcc-stale/45 bg-pcc-stale/15 p-3.5 text-xs dark:border-pcc-dark-stale/45 dark:bg-pcc-dark-stale/15">
      <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
        Append Conflict &amp; Identity Review ({targetProject.name})
      </h3>
      {isDuplicateSource && (
        <div className="space-y-1 rounded-md border border-pcc-danger-ink/45 bg-pcc-danger p-2.5">
          <p className="font-semibold text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
            Duplicate source detected: a source with the exact same SHA-256 digest already exists in &ldquo;{targetProject.name}&rdquo;.
          </p>
          <label className="flex items-center gap-2 text-pcc-ink dark:text-pcc-dark-ink">
            <input type="checkbox" checked={allowDuplicateSource} onChange={(e) => onAllowDuplicateSourceChange(e.target.checked)} className="accent-pcc-action" />
            I intentionally want to append this duplicate source again.
          </label>
        </div>
      )}
      {crossProjectMatches.length === 0 ? (
        <p className="font-medium text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
          No entity name/alias collisions detected with &ldquo;{targetProject.name}&rdquo;.
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-pcc-ink dark:text-pcc-dark-ink">
            Found {crossProjectMatches.length} potential entity collision(s). Choose explicitly whether to keep separate or link to the existing entity before applying append.
          </p>
          {crossProjectMatches.map((match) => (
            <div key={match.incomingEntityId} className="pcc-sheet flex flex-wrap items-center justify-between gap-2 rounded-md p-2.5">
              <div>
                <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{match.incomingEntityName}</span> ↔{' '}
                <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{match.existingEntityName}</span>
                <span className="ml-2 text-pcc-muted dark:text-pcc-dark-muted">({match.matchReason})</span>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1 text-pcc-ink dark:text-pcc-dark-ink">
                  <input
                    type="radio"
                    name={`id-decision-${match.incomingEntityId}`}
                    checked={identityDecisions[match.incomingEntityId] === 'keep-separate'}
                    onChange={() => onIdentityDecisionChange(match.incomingEntityId, 'keep-separate')}
                    className="accent-pcc-action"
                  />
                  Keep Separate
                </label>
                <label className="flex items-center gap-1 text-pcc-ink dark:text-pcc-dark-ink">
                  <input
                    type="radio"
                    name={`id-decision-${match.incomingEntityId}`}
                    checked={identityDecisions[match.incomingEntityId] === 'link-to-existing'}
                    onChange={() => onIdentityDecisionChange(match.incomingEntityId, 'link-to-existing')}
                    className="accent-pcc-action"
                  />
                  Link to Existing
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ExtractionCandidatesList({
  extraction, scope, unclassifiedFindingsCount, identityMatches, acceptedIds, rejectedIds,
  onToggleAccepted, onToggleRejected,
}: {
  extraction: VerifiedExtraction;
  scope: 'complete' | 'selective';
  unclassifiedFindingsCount: number;
  identityMatches: Array<{ leftId: string; rightId: string; matchedName: string; reason: 'same-name' | 'alias-overlap' }>;
  acceptedIds: Set<string>;
  rejectedIds: Set<string>;
  onToggleAccepted: (id: string, checked: boolean) => void;
  onToggleRejected: (id: string, checked: boolean) => void;
}) {
  return (
    <div className="max-h-[55vh] space-y-3 overflow-auto">
      <h3 className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Entities and attributes ({extraction.entities.length})</h3>
      {extraction.entities.map((entity) => (
        <article key={entity.id} className="pcc-mat rounded-md p-3">
          <label className="flex gap-2 font-medium text-pcc-ink dark:text-pcc-dark-ink">
            <input type="checkbox" checked={acceptedIds.has(entity.id)} onChange={(event) => onToggleAccepted(entity.id, event.target.checked)} className="accent-pcc-action" />
            {entity.name} · {entity.category} · {entity.kind}
          </label>
          <p className="mt-1 text-sm text-pcc-muted dark:text-pcc-dark-muted">{entity.description || entity.rationale}</p>
          <EvidenceQuote evidence={entity.evidence} />
          {entity.attributes.map((attribute) => (
            <div key={attribute.id} className="ml-4 mt-2 border-l border-pcc-line pl-3 dark:border-pcc-dark-line">
              <label className="flex gap-2 text-sm text-pcc-ink dark:text-pcc-dark-ink">
                <input type="checkbox" checked={acceptedIds.has(attribute.id)} disabled={!acceptedIds.has(entity.id)} onChange={(event) => onToggleAccepted(attribute.id, event.target.checked)} className="accent-pcc-action" />
                {attribute.name}: {attribute.value} · {attribute.kind}
              </label>
              <EvidenceQuote evidence={attribute.evidence} />
            </div>
          ))}
        </article>
      ))}
      <h3 className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Directed relationships ({extraction.relationships.length})</h3>
      {extraction.relationships.map((relation) => (
        <article key={relation.id} className="pcc-mat rounded-md p-3">
          <label className="flex gap-2 text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink">
            <input type="checkbox" checked={acceptedIds.has(relation.id)} onChange={(event) => onToggleAccepted(relation.id, event.target.checked)} className="accent-pcc-action" />
            {relation.source} → {relation.target} · {relation.label} · {relation.kind}
          </label>
          <p className="mt-1 text-sm text-pcc-muted dark:text-pcc-dark-muted">{relation.rationale}</p>
          <EvidenceQuote evidence={relation.evidence} />
        </article>
      ))}
      <h3 className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Findings for review ({extraction.findings.length})</h3>
      {scope === 'complete' && unclassifiedFindingsCount > 0 && (
        <p role="status" className="rounded-md border border-pcc-stale/45 bg-pcc-stale/15 p-3 text-sm text-pcc-stale-ink dark:border-pcc-dark-stale/45 dark:bg-pcc-dark-stale/15 dark:text-pcc-dark-stale-ink">
          {unclassifiedFindingsCount} unclassified findings retained for review. Complete segment coverage does not mean every fact or category was understood.
        </p>
      )}
      {extraction.findings.map((finding) => (
        <article key={finding.id} className="pcc-mat rounded-md p-3">
          <label className="flex gap-2 text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink">
            <input type="checkbox" checked={acceptedIds.has(finding.id)} onChange={(event) => onToggleAccepted(finding.id, event.target.checked)} className="accent-pcc-action" />
            {finding.title}: {finding.value} · {finding.category} · {finding.kind}
          </label>
          <p className="mt-1 text-sm text-pcc-muted dark:text-pcc-dark-muted">{finding.rationale}</p>
          <EvidenceQuote evidence={finding.evidence} />
          <button type="button" className="mt-1 text-xs font-medium text-pcc-action hover:underline dark:text-pcc-dark-action" onClick={() => onToggleRejected(finding.id, !rejectedIds.has(finding.id))}>
            {rejectedIds.has(finding.id) ? 'Mark pending' : 'Reject finding'}
          </button>
        </article>
      ))}
      <h3 className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Ambiguities and possible issues ({extraction.ambiguities.length})</h3>
      {extraction.ambiguities.map((issue) => (
        <article key={issue.id} className="rounded-md border border-pcc-stale/45 bg-pcc-stale/10 p-3">
          <p className="font-medium text-pcc-ink dark:text-pcc-dark-ink">{issue.title} · {issue.certainty}</p>
          <p className="mt-1 text-sm text-pcc-ink dark:text-pcc-dark-ink">{issue.detail}</p>
          <p className="mt-1 text-sm text-pcc-muted dark:text-pcc-dark-muted">{issue.rationale}</p>
          <EvidenceQuote evidence={issue.evidence} />
        </article>
      ))}
      {identityMatches.map((match) => (
        <p key={`${match.leftId}:${match.rightId}`} className="rounded-md border border-pcc-stale/45 bg-pcc-stale/15 p-3 text-sm text-pcc-stale-ink dark:border-pcc-dark-stale/45 dark:bg-pcc-dark-stale/15 dark:text-pcc-dark-stale-ink">
          Possible same identity: {match.matchedName}. The two proposals remain separate; the resulting issue will require clarification.
        </p>
      ))}
    </div>
  );
}

function DestinationFieldset({
  destination, existingProjects, canAppendFeature, projectName, targetProject, targetSections, insertPositionKey, appendTargetChanged,
  onDestinationChange, onProjectNameChange, onSelectAppendTarget, onInsertPositionChange,
}: {
  destination: 'new' | 'append';
  existingProjects: CreativeProject[];
  canAppendFeature: boolean;
  projectName: string;
  targetProject: CreativeProject | null;
  targetSections: ManuscriptSection[];
  insertPositionKey: string;
  appendTargetChanged: boolean;
  onDestinationChange: (dest: 'new' | 'append') => void;
  onProjectNameChange: (name: string) => void;
  onSelectAppendTarget: (project: CreativeProject) => void;
  onInsertPositionChange: (key: string) => void;
}) {
  return (
    <fieldset className="pcc-mat space-y-3 rounded-lg p-4" aria-labelledby="import-destination-title">
      <legend id="import-destination-title" className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
        4. Choose destination and commit
      </legend>
      <div className="flex flex-wrap gap-4 text-sm text-pcc-ink dark:text-pcc-dark-ink">
        <label className="flex items-center gap-2">
          <input type="radio" name="import-destination" checked={destination === 'new'} onChange={() => onDestinationChange('new')} className="accent-pcc-action" />
          Create a new project
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="import-destination"
            disabled={existingProjects.length === 0 || !canAppendFeature}
            checked={destination === 'append'}
            onChange={() => {
              onDestinationChange('append');
              const selected = targetProject ?? existingProjects[0];
              if (selected) onSelectAppendTarget(selected);
            }}
            className="accent-pcc-action"
          />
          Append to an existing project
        </label>
      </div>
      {destination === 'new' ? (
        <label className="block max-w-xl space-y-1 text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink" htmlFor="import-project-name">
          <span>New project name</span>
          <input
            id="import-project-name"
            className={`${ATELIER_INPUT} min-h-10 font-normal`}
            value={projectName}
            onChange={(event) => onProjectNameChange(event.target.value)}
          />
        </label>
      ) : (
        <div className="pcc-sheet grid gap-3 rounded-lg p-3 text-sm sm:grid-cols-2">
          <label className="space-y-1">
            <span className="block font-semibold text-pcc-ink dark:text-pcc-dark-ink">Target project</span>
            <select
              value={targetProject?.id ?? ''}
              onChange={(event) => {
                const selected = existingProjects.find((item) => item.id === event.target.value);
                if (selected) onSelectAppendTarget(selected);
              }}
              className={`${ATELIER_INPUT} min-h-10`}
            >
              {!targetProject && <option value="">Select a project</option>}
              {existingProjects.map((item) => <option key={item.id} value={item.id}>{item.name} · Revision {item.revision}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block font-semibold text-pcc-ink dark:text-pcc-dark-ink">Insert position</span>
            <select value={insertPositionKey} onChange={(event) => onInsertPositionChange(event.target.value)} className={`${ATELIER_INPUT} min-h-10`}>
              <option value="end">At the end</option>
              <option value="beginning">At the beginning</option>
              {targetSections.map((section, index) => <option key={section.id} value={section.id}>After {index + 1}: {section.title || `Untitled ${section.kind}`}</option>)}
            </select>
          </label>
          {appendTargetChanged && targetProject && (
            <div role="alert" className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink sm:col-span-2">
              The target project changed. Review its insertion point and identity matches again.{' '}
              <button type="button" className="font-semibold underline" onClick={() => onSelectAppendTarget(targetProject)}>Review updated target</button>
            </div>
          )}
          <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted sm:col-span-2">
            A verified safety checkpoint is created before appending. Matching identities stay separate unless you explicitly choose to link them. Appending is a separate commit.
          </p>
        </div>
      )}
    </fieldset>
  );
}

function EvidenceQuote({ evidence }: { evidence: VerifiedExtraction['findings'][number]['evidence'] }) {
  return (
    <blockquote className="pcc-editorial mt-2 whitespace-pre-wrap break-words rounded border border-pcc-line bg-pcc-surface px-3 py-2 text-sm text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink">
      <span>{evidence.excerpt}</span>
      <span className="mt-1 block font-sans text-xs text-pcc-muted dark:text-pcc-dark-muted">
        Source characters {evidence.start}–{evidence.end} · {evidence.sourceId.slice(0, 8)} · {evidence.version}
      </span>
    </blockquote>
  );
}
