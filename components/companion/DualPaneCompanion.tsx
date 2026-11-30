/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CompanionPinnedElements } from './CompanionPinnedElements';
import { CreativeStudioWorkspace } from '../workspace/CreativeStudioWorkspace';
import type { PassageFocusAnchor } from '../workspace/StoryDevelopmentWorkspace';
import { StoryQaPanel } from '../workspace/StoryQaPanel';
import type { MetadataPersistenceNotices } from '../../lib/controller/projectListSync';
import type { CitationAnchorInput } from '../../lib/narrative/context/citationAnchorResolver';
import type {
  ReaderPerspectiveState,
  ReaderScopedProjection,
} from '../../lib/narrative/readerScope';
import type { applyCreativeWorkspaceMetadataToProject } from '../../lib/narrative/sessions/creativeSessionEngine';
import type {
  CompanionPaneKind,
  CompanionPaneState,
  WorkspaceMode,
} from '../../lib/workspacePreference';
import type { PinnedStoryElement, StoryLabSandbox } from '../../shared/storyLabTypes';
import type { CreativeProject } from '../../shared/types';
import type { CreativeLock, UnifiedProposal } from '../../shared/unifiedProposalTypes';

export interface DualPaneCompanionProps {
  companionState: CompanionPaneState;
  companionSwapped: boolean;
  activeProject: CreativeProject;
  studioScopedProject: CreativeProject;
  readerPerspectiveState: ReaderPerspectiveState;
  readerProjection: ReaderScopedProjection;
  visiblePinnedElements: PinnedStoryElement[];
  readerScopedPinStrip: boolean;
  storyBibleEntries: ReadonlyArray<readonly [string, string | undefined]>;
  aiConfigured: boolean;
  qaInitialQuestion: string;
  focusedPassageSelection: PassageFocusAnchor | null;
  activeStudioSessionId: string | null;
  citationContent: React.ReactNode;
  alternativeCompareContent: React.ReactNode;
  onChangeKind: (kind: CompanionPaneKind) => void;
  onChangeWidthPercent: (widthPercent: number) => void;
  onToggleSwap: () => void;
  onExpandToWorkspace: (target: WorkspaceMode) => void;
  onClose: () => void;
  onSaveCreativeData: (
    updates: Parameters<typeof applyCreativeWorkspaceMetadataToProject>[1],
    notices?: MetadataPersistenceNotices
  ) => false | Promise<boolean>;
  onJumpToSection: (sectionId: string) => void;
  onNavigateToEntity: (entityId: string) => void;
  onInspectCitation: (anchor: CitationAnchorInput) => void;
  onTurnQaInsightIntoStudio: (payload: {
    question: string;
    answer: string;
    suggestedDirection: string;
    citedSourceIds: string[];
  }) => void;
  onTurnQaInsightIntoDevelop: (payload: {
    question: string;
    answer: string;
    suggestedDirection: string;
    citedSourceIds: string[];
  }) => void;
  onResetReaderBoundary: () => void;
  onOpenStoryBibleInWorld: () => void;
  onTogglePinElement: (pin: Omit<PinnedStoryElement, 'id' | 'pinnedAt'>) => void;
  onSelectStudioSessionId: (sessionId: string | null) => void;
  onReviewUnifiedProposal: (proposal: UnifiedProposal) => void;
  onOpenContextInspector: () => void;
  onNavigateToWorldOutput: () => void;
  onSaveLocks: (locks: CreativeLock[]) => false | Promise<boolean>;
  onSaveAsAlternativeProject: (
    proposal: UnifiedProposal | null,
    newName: string,
    originSandbox?: StoryLabSandbox | null
  ) => Promise<{
    ok: boolean;
    error?: string;
    alternativeProjectId?: string;
    alternativeProjectName?: string;
  }>;
  onOpenAlternativeProject: (projectId: string) => void;
}

export const DualPaneCompanion: React.FC<DualPaneCompanionProps> = ({
  companionState,
  companionSwapped,
  activeProject,
  studioScopedProject,
  readerPerspectiveState,
  readerProjection,
  visiblePinnedElements,
  readerScopedPinStrip,
  storyBibleEntries,
  aiConfigured,
  qaInitialQuestion,
  focusedPassageSelection,
  activeStudioSessionId,
  citationContent,
  alternativeCompareContent,
  onChangeKind,
  onChangeWidthPercent,
  onToggleSwap,
  onExpandToWorkspace,
  onClose,
  onSaveCreativeData,
  onJumpToSection,
  onNavigateToEntity,
  onInspectCitation,
  onTurnQaInsightIntoStudio,
  onTurnQaInsightIntoDevelop,
  onResetReaderBoundary,
  onOpenStoryBibleInWorld,
  onTogglePinElement,
  onSelectStudioSessionId,
  onReviewUnifiedProposal,
  onOpenContextInspector,
  onNavigateToWorldOutput,
  onSaveLocks,
  onSaveAsAlternativeProject,
  onOpenAlternativeProject,
}) => {
  return (
    <aside
      data-testid="dual-pane-companion"
      aria-label="Dual-pane companion workspace"
      style={{ ['--companion-w' as string]: `${companionState.widthPercent}%` }}
      className={`fixed inset-0 z-40 flex flex-col bg-pcc-surface lg:static lg:z-auto lg:w-[var(--companion-w)] lg:min-w-[280px] lg:max-w-[60vw] lg:shrink-0 dark:bg-pcc-dark-surface ${
        companionSwapped
          ? 'lg:border-r lg:border-pcc-line dark:lg:border-pcc-dark-line'
          : 'lg:border-l lg:border-pcc-line dark:lg:border-pcc-dark-line'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-line bg-pcc-mat px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
        <select
          aria-label="Companion pane view"
          data-testid="companion-kind-select"
          value={companionState.kind}
          onChange={(e) => onChangeKind(e.target.value as CompanionPaneKind)}
          className="rounded-md border border-pcc-control bg-pcc-surface px-2 py-1 text-xs font-semibold text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
        >
          <option value="qa">Story Q&amp;A</option>
          <option value="citation">Citation Diff &amp; Anchor</option>
          <option value="entity">Canon Entity Inspector</option>
          <option value="story-bible">Story Bible Quick View</option>
          <option value="story-map">Scene Map &amp; Index</option>
          <option value="studio">Creative Studio Companion</option>
          <option value="original-reference">Original Story (Read-Only)</option>
          <option value="alternative-compare">Alternative Project Diff (Read-Only)</option>
        </select>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="hidden lg:flex items-center gap-1 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
            <span>Width</span>
            <input
              type="range"
              min={28}
              max={55}
              value={companionState.widthPercent}
              onChange={(e) => onChangeWidthPercent(Number(e.target.value))}
              className="w-16 accent-[var(--accent-primary)]"
            />
          </label>
          <button
            type="button"
            data-testid="companion-swap-btn"
            onClick={onToggleSwap}
            aria-pressed={companionSwapped}
            title="Swap companion pane side"
            className="hidden lg:inline-flex rounded border border-pcc-control bg-pcc-surface px-2 py-0.5 text-[11px] font-medium text-pcc-ink hover:bg-pcc-canvas dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
          >
            Swap
          </button>
          <button
            type="button"
            data-testid="companion-expand-btn"
            onClick={() => {
              const target: WorkspaceMode =
                companionState.kind === 'studio'
                  ? 'studio'
                  : companionState.kind === 'entity' || companionState.kind === 'story-bible'
                    ? 'world'
                    : 'write';
              onExpandToWorkspace(target);
            }}
            className="rounded border border-pcc-control bg-pcc-surface px-2 py-0.5 text-[11px] font-medium text-pcc-ink hover:bg-pcc-canvas dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
          >
            Expand
          </button>
          <button
            type="button"
            data-testid="companion-close-btn"
            onClick={onClose}
            className="rounded border border-pcc-control bg-pcc-surface px-2 py-0.5 text-[11px] font-medium text-pcc-ink hover:bg-pcc-canvas dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
          >
            Close
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
        {companionState.kind === 'qa' && (
          <StoryQaPanel
            project={activeProject}
            aiConfigured={aiConfigured}
            initialQuestion={qaInitialQuestion}
            readerProjection={readerProjection}
            selectedExcerpt={
              focusedPassageSelection
                ? {
                    sectionId: focusedPassageSelection.sectionId,
                    startOffset: focusedPassageSelection.startOffset,
                    endOffset: focusedPassageSelection.endOffset,
                    text: focusedPassageSelection.excerpt,
                  }
                : null
            }
            onSaveQaHistory={(qaHistory) => onSaveCreativeData({ qaHistory })}
            onJumpToSection={onJumpToSection}
            onInspectCitation={onInspectCitation}
            onTurnInsightIntoStudioDraft={onTurnQaInsightIntoStudio}
            onTurnInsightIntoDevelop={onTurnQaInsightIntoDevelop}
            onResetReaderBoundary={onResetReaderBoundary}
            onClose={onClose}
          />
        )}

        {citationContent}

        {companionState.kind === 'entity' && (
          <div className="space-y-3">
            <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Canonical Entities ({readerProjection.permittedEntities.length})
              {readerProjection.isReaderScoped ? ' · Reader Scoped' : ''}
            </div>
            <div className="space-y-2">
              {readerProjection.permittedEntities.map((entity) => (
                <div
                  key={entity.id ?? entity.name}
                  className="pcc-canon-surface rounded-lg border p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                      {entity.name}
                    </span>
                    <span className="text-[10px] uppercase text-pcc-muted dark:text-pcc-dark-muted">
                      {entity.category}
                    </span>
                  </div>
                  {entity.description && (
                    <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                      {entity.description}
                    </p>
                  )}
                </div>
              ))}
              {readerProjection.permittedEntities.length === 0 && (
                <p className="text-pcc-muted dark:text-pcc-dark-muted">
                  No canonical entities visible in current scope. Add or analyze in World.
                </p>
              )}
            </div>
          </div>
        )}

        {companionState.kind === 'story-bible' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Story Bible Overview
              </span>
              <button
                type="button"
                onClick={onOpenStoryBibleInWorld}
                className="rounded border border-pcc-line px-2 py-0.5 text-[11px] hover:bg-pcc-canvas dark:border-pcc-dark-line"
              >
                Edit in World
              </button>
            </div>
            {readerProjection.withheldStoryBibleNotice && (
              <p className="rounded border border-pcc-stale-ink/35 bg-pcc-stale px-2.5 py-1.5 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
                {readerProjection.withheldStoryBibleNotice}
              </p>
            )}
            {storyBibleEntries.map(([fieldKey, value]) => (
              <div key={fieldKey} className="pcc-canon-surface rounded-lg border p-2.5">
                <div className="text-[10px] font-semibold uppercase text-pcc-muted dark:text-pcc-dark-muted">
                  {fieldKey}
                </div>
                <div className="mt-0.5 text-pcc-ink dark:text-pcc-dark-ink">
                  {value || '(Unset)'}
                </div>
              </div>
            ))}
          </div>
        )}

        {(companionState.kind === 'story-map' || companionState.kind === 'source') && (
          <div className="space-y-2">
            <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Manuscript Scene Index ({readerProjection.permittedSections.length})
            </div>
            {readerProjection.permittedSections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => onJumpToSection(sec.id)}
                className="w-full rounded-lg border border-pcc-line bg-pcc-canvas p-2 text-left hover:border-pcc-action dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  {sec.title || 'Untitled Section'}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                  {sec.text.slice(0, 120) || '(Empty)'}
                </div>
              </button>
            ))}
          </div>
        )}

        <CompanionPinnedElements
          pins={visiblePinnedElements}
          readerScoped={readerScopedPinStrip}
          projectName={activeProject.name}
          onOpenPin={(pin) => {
            if (pin.kind === 'section') {
              onJumpToSection(pin.targetId);
            } else {
              onNavigateToEntity(pin.targetId);
            }
          }}
          onUnpin={(pin) =>
            onTogglePinElement({
              kind: pin.kind,
              targetId: pin.targetId,
              label: pin.label,
            })
          }
        />

        {companionState.kind === 'original-reference' && (
          <div className="space-y-3" data-testid="companion-original-reference">
            <div className="pcc-reference-surface rounded-lg p-2.5 text-[11px]">
              <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                ◌ Read-Only Original Story Reference
              </div>
              <div className="mt-0.5 text-pcc-secondary dark:text-pcc-dark-secondary">
                Active Write Target: <strong>{activeProject.name}</strong> (r
                {activeProject.revision})
              </div>
            </div>
            {readerProjection.permittedSections.map((sec) => (
              <div key={sec.id} className="pcc-reference-surface rounded-lg p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {sec.title || 'Untitled Section'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onTogglePinElement({
                        kind: 'section',
                        targetId: sec.id,
                        label: sec.title || 'Untitled Section',
                      })
                    }
                    className="rounded border border-pcc-control bg-pcc-surface px-1.5 py-0.5 text-[10px] font-medium hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface"
                  >
                    Pin
                  </button>
                </div>
                <p className="whitespace-pre-wrap font-serif text-[12px] leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
                  {sec.text.slice(0, 600)}
                  {sec.text.length > 600 ? '…' : ''}
                </p>
              </div>
            ))}
          </div>
        )}

        {alternativeCompareContent}

        {companionState.kind === 'studio' && (
          <CreativeStudioWorkspace
            key={`companion-studio:${activeProject.id}`}
            project={studioScopedProject}
            aiConfigured={aiConfigured}
            disclosureMode="calm"
            activeSessionId={activeStudioSessionId}
            onSelectSessionId={onSelectStudioSessionId}
            onSaveCreativeData={onSaveCreativeData}
            onReviewUnifiedProposal={onReviewUnifiedProposal}
            onOpenContextInspector={onOpenContextInspector}
            onNavigateToWorldOutput={onNavigateToWorldOutput}
            readerPerspectiveState={readerPerspectiveState}
            onExitReaderMode={onResetReaderBoundary}
            onSaveLocks={onSaveLocks}
            onSaveAsAlternativeProject={onSaveAsAlternativeProject}
            onOpenAlternativeProject={onOpenAlternativeProject}
            onOpenOriginalCompanion={() => onChangeKind('original-reference')}
          />
        )}
      </div>
    </aside>
  );
};
