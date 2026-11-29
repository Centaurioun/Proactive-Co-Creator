import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ManuscriptSection } from '../../shared/narrativeTypes';
import type { CreativeProject } from '../../shared/types';
import type { WritingAssistAction, WritingAssistProposal } from '../../shared/narrativeAiSchemas';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes';
import { buildClientBudgetDisclosure } from '../../lib/narrative/aiBudgetClient';
import { buildUnifiedProposalFromWritingAssist } from '../../lib/narrative/proposals/unifiedProposalEngine';
import {
  applyWritingSelectionEdit,
  computeTextDigest,
  extractConfirmedWritingContext,
  validateTextSelection,
} from '../../lib/narrative/writing/selectionHelpers';
import { requestWritingAssist } from '../../services/apiClient';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

export function isWritingAssistResponseCurrent(
  requestEpoch: number,
  activeEpoch: number,
  requestSectionId: string,
  activeSectionId: string | undefined,
  aborted: boolean
): boolean {
  return !aborted && requestEpoch === activeEpoch && requestSectionId === activeSectionId;
}

export function resolveAlternativeTargetSectionId(generatedSectionId: string): string {
  return generatedSectionId;
}

type ActionOption = {
  id: WritingAssistAction;
  label: string;
  needsSelection?: boolean;
};

const ACTIONS: ActionOption[] = [
  { id: 'continue', label: 'Continue' },
  { id: 'rewrite', label: 'Rewrite', needsSelection: true },
  { id: 'clarity', label: 'Improve Clarity', needsSelection: true },
  { id: 'shorten', label: 'Shorten', needsSelection: true },
  { id: 'expand', label: 'Expand' },
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'alternatives', label: 'Alternatives' },
  { id: 'custom', label: 'Custom' },
];

interface WritingAssistantPanelProps {
  project: CreativeProject;
  section: ManuscriptSection | undefined;
  selectionStart: number;
  selectionEnd: number;
  aiConfigured: boolean;
  disabled: boolean;
  expanded?: boolean;
  onToggleExpanded?: (open: boolean) => void;
  onReplaceOrInsert: (nextText: string, label: string) => void;
  onCreateSceneFromProposal: (title: string, text: string) => void;
  onSaveAlternative: (alternative: {
    sectionId: string;
    action: WritingAssistAction;
    label: string;
    text: string;
    rationale: string;
    assumptions: string[];
  }) => void;
  onOpenContextInspector?: (sectionId?: string) => void;
  onReviewUnifiedProposal?: (proposal: UnifiedProposal) => void;
}

export default function WritingAssistantPanel({
  project,
  section,
  selectionStart,
  selectionEnd,
  aiConfigured,
  disabled,
  expanded = true,
  onToggleExpanded,
  onReplaceOrInsert,
  onCreateSceneFromProposal,
  onSaveAlternative,
  onOpenContextInspector,
  onReviewUnifiedProposal,
}: WritingAssistantPanelProps) {
  const [action, setAction] = useState<WritingAssistAction>('continue');
  const [customInstruction, setCustomInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [generated, setGenerated] = useState<{
    sectionId: string;
    action: WritingAssistAction;
    start: number;
    end: number;
    expectedDigest: string;
    selectedText: string;
    proposals: WritingAssistProposal[];
  } | null>(null);

  const requestEpochRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeSectionIdRef = useRef<string | undefined>(section?.id);

  useEffect(() => {
    activeSectionIdRef.current = section?.id;
    requestEpochRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setLoading(false);
    }
  }, [section?.id]);

  useEffect(() => {
    return () => {
      requestEpochRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const sectionText = section?.text ?? '';
  const validatedSelection = useMemo(
    () => validateTextSelection(sectionText, selectionStart, selectionEnd),
    [sectionText, selectionStart, selectionEnd]
  );

  const confirmedContext = useMemo(
    () =>
      section
        ? extractConfirmedWritingContext(project, section.id)
        : {
            confirmedEntities: [],
            confirmedStoryBible: {},
            styleGuidance: [],
            relevantRelationships: [],
            epistemicNotes: [],
            explicitExclusions: [],
          },
    [project, section]
  );

  const requestPreview = useMemo(() => {
    if (!section) return null;
    return {
      projectId: project.id,
      baseRevision: project.revision,
      manuscriptVersionId: project.snapshot.manuscriptVersionId,
      sectionId: section.id,
      sectionTitle: section.title || `${section.kind === 'chapter' ? 'Chapter' : 'Scene'}`,
      action,
      ...(action === 'custom' && customInstruction.trim() ? { customInstruction: customInstruction.trim() } : {}),
      ...(validatedSelection.selectedText ? { selectedText: validatedSelection.selectedText } : {}),
      contextBefore: validatedSelection.contextBefore,
      contextAfter: validatedSelection.contextAfter,
      confirmedEntities: confirmedContext.confirmedEntities,
      confirmedStoryBible: confirmedContext.confirmedStoryBible,
      styleGuidance: confirmedContext.styleGuidance,
      ...(confirmedContext.sceneMetadata ? { sceneMetadata: confirmedContext.sceneMetadata } : {}),
      ...(confirmedContext.precedingSceneContext ? { precedingSceneContext: confirmedContext.precedingSceneContext } : {}),
      ...(confirmedContext.relevantRelationships.length > 0 ? { relevantRelationships: confirmedContext.relevantRelationships } : {}),
      ...(confirmedContext.epistemicNotes.length > 0 ? { epistemicNotes: confirmedContext.epistemicNotes } : {}),
      ...(confirmedContext.explicitExclusions.length > 0 ? { explicitExclusions: confirmedContext.explicitExclusions } : {}),
    };
  }, [project.id, project.revision, project.snapshot.manuscriptVersionId, section, action, customInstruction, validatedSelection, confirmedContext]);

  const budgetDisclosure = useMemo(
    () =>
      buildClientBudgetDisclosure(
        'writing',
        section ? `Section "${section.title || section.kind}" (${action})` : 'No section selected',
        requestPreview ?? ''
      ),
    [section, action, requestPreview]
  );

  const activeOption = ACTIONS.find((a) => a.id === action);
  const missingRequiredSelection = Boolean(activeOption?.needsSelection && !validatedSelection.selectedText.trim());

  const isStale = Boolean(
    generated &&
      section &&
      (generated.sectionId !== section.id || computeTextDigest(section.text) !== generated.expectedDigest)
  );

  const savedAlternatives = useMemo(
    () =>
      (project.narrative?.writingAlternatives ?? []).filter(
        (alt) => !section || alt.sectionId === section.id
      ),
    [project.narrative?.writingAlternatives, section]
  );

  const handleRun = async () => {
    if (!section || !requestPreview || !validatedSelection.ok || loading) return;
    if (!aiConfigured) {
      setError('No AI provider is configured. Connect an AI provider in AI Settings to use the Writing Assistant.');
      return;
    }
    if (missingRequiredSelection) {
      setError(`Highlight text in the manuscript editor before running "${activeOption?.label}".`);
      return;
    }
    if (action === 'custom' && !customInstruction.trim()) {
      setError('Enter a custom instruction before running Custom assist.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const epoch = ++requestEpochRef.current;
    const requestSectionId = section.id;

    setLoading(true);
    setError('');
    setStatusMessage('');
    try {
      const response = await requestWritingAssist(requestPreview, controller.signal);
      if (
        !isWritingAssistResponseCurrent(
          epoch,
          requestEpochRef.current,
          requestSectionId,
          activeSectionIdRef.current,
          controller.signal.aborted
        )
      ) {
        return;
      }
      setGenerated({
        sectionId: requestSectionId,
        action,
        start: validatedSelection.start,
        end: validatedSelection.end,
        expectedDigest: validatedSelection.textDigest,
        selectedText: validatedSelection.selectedText,
        proposals: response.proposals,
      });
      setStatusMessage(`Generated ${response.proposals.length} reviewable draft proposal(s). No manuscript text has been changed.`);
    } catch (cause) {
      if (
        controller.signal.aborted ||
        epoch !== requestEpochRef.current ||
        requestSectionId !== activeSectionIdRef.current
      ) {
        return;
      }
      setError(cause instanceof Error ? cause.message : 'Writing Assistant request failed.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (epoch === requestEpochRef.current) {
        setLoading(false);
      }
    }
  };

  const applyProposal = (proposal: WritingAssistProposal, mode: 'replace' | 'insert-after') => {
    if (!section || !generated || generated.sectionId !== section.id) return;
    const applied = applyWritingSelectionEdit({
      currentText: section.text,
      expectedDigest: generated.expectedDigest,
      start: generated.start,
      end: generated.end,
      proposedText: proposal.text,
      mode,
    });
    if (!applied.ok) {
      setError(applied.error);
      return;
    }
    onReplaceOrInsert(applied.nextText, proposal.label);
    setGenerated(null);
    setError('');
    setStatusMessage(mode === 'replace' ? `Replaced selection with "${proposal.label}".` : `Inserted "${proposal.label}" after selection.`);
  };

  return (
    <details
      open={expanded}
      onToggle={(event) => onToggleExpanded?.(event.currentTarget.open)}
      className="pcc-draft-surface mb-4 rounded-xl p-3.5"
    >
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
        <span>AI Writing Assistant (Selection-Aware · Review Before Applying)</span>
        <AtelierStatusBadge tone="inference" label="Draft — Not Canonical" />
      </summary>
      <div className="mt-3 space-y-3 text-xs">
        <p className="text-pcc-muted dark:text-pcc-dark-muted">
          Bounded context: {confirmedContext.confirmedEntities.length} confirmed entit{confirmedContext.confirmedEntities.length === 1 ? 'y' : 'ies'}, {Object.keys(confirmedContext.confirmedStoryBible).length} Story Bible field(s), {confirmedContext.relevantRelationships.length} relationship(s), {confirmedContext.explicitExclusions.length} exclusion(s), {confirmedContext.styleGuidance.length} style note(s){confirmedContext.precedingSceneContext ? ', preceding scene excerpt' : ''}{confirmedContext.epistemicNotes.length > 0 ? `, and ${confirmedContext.epistemicNotes.length} separately labeled belief/reported note(s)` : ''}. Nothing edits your manuscript until you apply a proposal.
        </p>

        {!aiConfigured && (
          <p role="status" className="rounded-md border border-pcc-stale/40 bg-pcc-stale/15 p-2.5 text-pcc-stale-ink dark:border-pcc-dark-stale/40 dark:bg-pcc-dark-stale/15 dark:text-pcc-dark-stale-ink">
            AI Writing Assistant is unavailable because no AI provider is currently connected. Configure a provider in AI Settings; manual editing, saving, and style notes remain fully available.
          </p>
        )}

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Writing assistant action">
          {ACTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={action === opt.id}
              onClick={() => {
                setAction(opt.id);
                setError('');
              }}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
                action === opt.id
                  ? 'border-pcc-action bg-pcc-action text-pcc-action-contrast dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                  : 'border-pcc-control bg-pcc-surface text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {action === 'custom' && (
          <label className="block space-y-1">
            <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Custom writing instruction</span>
            <input
              type="text"
              maxLength={600}
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder="e.g. Deepen the sensory detail of the lantern light without introducing new characters"
              className={ATELIER_INPUT}
            />
          </label>
        )}

        <div className="pcc-sheet space-y-1 rounded-md p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              {validatedSelection.selectedText
                ? `Selected passage: ${validatedSelection.selectedText.length.toLocaleString()} chars (offsets ${validatedSelection.start}–${validatedSelection.end})`
                : `Cursor at offset ${validatedSelection.start} (no text highlighted)`}
            </span>
            <span className="pcc-tabular font-mono text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
              Preflight: {budgetDisclosure.inputChars.toLocaleString()} / {budgetDisclosure.maxInputChars.toLocaleString()} chars · ~{budgetDisclosure.estimatedInputTokens.toLocaleString()} / {budgetDisclosure.maxInputTokens.toLocaleString()} est. tokens
            </span>
          </div>
          {!validatedSelection.ok && validatedSelection.error && (
            <p role="alert" className="text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{validatedSelection.error}</p>
          )}
          {budgetDisclosure.warning && (
            <p role="alert" className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">{budgetDisclosure.warning}</p>
          )}
          {missingRequiredSelection && (
            <p className="text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
              Highlight a passage in the manuscript editor above to use &ldquo;{activeOption?.label}&rdquo;.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={ATELIER_BTN_PRIMARY}
            disabled={
              disabled ||
              loading ||
              !section ||
              !aiConfigured ||
              !validatedSelection.ok ||
              !budgetDisclosure.withinLimit ||
              missingRequiredSelection ||
              (action === 'custom' && !customInstruction.trim())
            }
            onClick={() => void handleRun()}
          >
            {loading ? 'Generating proposals…' : `Generate ${activeOption?.label ?? 'AI'} Proposals`}
          </button>
          {onOpenContextInspector && (
            <button
              type="button"
              data-testid="writing-assist-inspect-context-btn"
              className={ATELIER_BTN_SECONDARY}
              onClick={() => onOpenContextInspector(section?.id)}
            >
              Inspect Context &amp; Locks
            </button>
          )}
          {generated && (
            <button type="button" className={ATELIER_BTN_SECONDARY} onClick={() => setGenerated(null)}>
              Dismiss Proposals
            </button>
          )}
        </div>

        {error && <p role="alert" className="font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{error}</p>}
        {statusMessage && <p role="status" className="font-medium text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">{statusMessage}</p>}

        {generated && (
          <div className="space-y-2.5 pt-1">
            {isStale && (
              <p role="alert" className="rounded-md border border-pcc-stale/40 bg-pcc-stale/15 p-2.5 text-pcc-stale-ink dark:border-pcc-dark-stale/40 dark:bg-pcc-dark-stale/15 dark:text-pcc-dark-stale-ink">
                The manuscript section changed after these proposals were generated. Direct Replace/Insert is blocked to protect your edits — you can still create a New Scene, save as an Alternative, or re-run.
              </p>
            )}
            {generated.proposals.map((proposal) => (
              <article key={proposal.id} className="pcc-sheet space-y-2 rounded-md p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{proposal.label}</h4>
                  <AtelierStatusBadge tone="inference" label="AI Draft Proposal" />
                </div>
                <p className="text-pcc-muted dark:text-pcc-dark-muted">{proposal.rationale}</p>
                {proposal.assumptions.length > 0 && (
                  <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    Assumptions: {proposal.assumptions.join('; ')}
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {generated.selectedText && (
                    <div className="rounded-md border border-pcc-danger-ink/35 bg-pcc-danger p-2 dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger">
                      <div className="mb-1 text-[11px] font-semibold text-pcc-danger-ink dark:text-pcc-dark-danger-ink">Before (selected)</div>
                      <pre className="pcc-editorial whitespace-pre-wrap break-words text-xs text-pcc-ink dark:text-pcc-dark-ink">{generated.selectedText}</pre>
                    </div>
                  )}
                  <div className={`${generated.selectedText ? '' : 'sm:col-span-2'} rounded-md border border-pcc-evidence-ink/35 bg-pcc-evidence p-2 dark:border-pcc-dark-evidence-ink/40 dark:bg-pcc-dark-evidence`}>
                    <div className="mb-1 text-[11px] font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">Proposed text</div>
                    <pre className="pcc-editorial whitespace-pre-wrap break-words text-xs text-pcc-ink dark:text-pcc-dark-ink">{proposal.text}</pre>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {onReviewUnifiedProposal && section && (
                    <button
                      type="button"
                      data-testid="review-in-unified-proposal-engine-btn"
                      disabled={isStale || disabled}
                      onClick={() => {
                        const unified = buildUnifiedProposalFromWritingAssist({
                          project,
                          sectionId: section.id,
                          selectionStart: generated.start,
                          selectionEnd: generated.end,
                          proposal,
                          actionLabel: activeOption?.label ?? generated.action,
                        });
                        onReviewUnifiedProposal(unified);
                      }}
                      className={ATELIER_BTN_SECONDARY}
                    >
                      Review in Proposal Engine (E3)
                    </button>
                  )}
                  {generated.selectedText && (
                    <button
                      type="button"
                      disabled={isStale || disabled}
                      onClick={() => applyProposal(proposal, 'replace')}
                      className={ATELIER_BTN_PRIMARY}
                    >
                      Replace Selection
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isStale || disabled}
                    onClick={() => applyProposal(proposal, 'insert-after')}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    Insert After
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onCreateSceneFromProposal(`${section?.title || 'Scene'} — ${proposal.label}`, proposal.text);
                      setStatusMessage(`Created new scene from "${proposal.label}".`);
                    }}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    New Scene
                  </button>
                  <button
                    type="button"
                    disabled={disabled || !generated.sectionId}
                    onClick={() => {
                      onSaveAlternative({
                        sectionId: resolveAlternativeTargetSectionId(generated.sectionId),
                        action: generated.action,
                        label: proposal.label,
                        text: proposal.text,
                        rationale: proposal.rationale,
                        assumptions: proposal.assumptions,
                      });
                      setStatusMessage(`Queued "${proposal.label}" for saving in Kept Alternatives.`);
                    }}
                    className={ATELIER_BTN_SECONDARY}
                  >
                    Keep Alternative
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {savedAlternatives.length > 0 && (
          <details className="pcc-sheet rounded-md p-2.5">
            <summary className="cursor-pointer font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Kept Alternatives for this section ({savedAlternatives.length})
            </summary>
            <div className="mt-2 space-y-2">
              {savedAlternatives.slice().reverse().map((alt) => (
                <article key={alt.id} className="rounded-md border border-pcc-line p-2 space-y-1 dark:border-pcc-dark-line">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">{alt.label}</span>
                    <span className="pcc-tabular text-[11px] text-pcc-muted dark:text-pcc-dark-muted">{new Date(alt.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <p className="text-pcc-muted dark:text-pcc-dark-muted">{alt.rationale}</p>
                  <pre className="pcc-editorial whitespace-pre-wrap break-words rounded bg-pcc-canvas p-2 text-xs text-pcc-ink dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink">{alt.text}</pre>
                </article>
              ))}
            </div>
          </details>
        )}
      </div>
    </details>
  );
}
