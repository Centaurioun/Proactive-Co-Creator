import React from 'react';
import {
  BUILTIN_WORKSPACE_PRESETS,
  type CompanionPaneKind,
  type WorkspaceDisclosureMode,
  type WorkspaceMode,
  type WorkspaceResumeBreadcrumb,
} from '../../lib/workspacePreference';

export interface ResumeWorkBannerProps {
  workspaceMode: WorkspaceMode;
  resumeBreadcrumb: WorkspaceResumeBreadcrumb | null;
  dismissed: boolean;
  onResume: () => void;
  onDismiss: () => void;
}

export const ResumeWorkBanner: React.FC<ResumeWorkBannerProps> = ({
  workspaceMode,
  resumeBreadcrumb,
  dismissed,
  onResume,
  onDismiss,
}) => {
  if (dismissed || !resumeBreadcrumb || resumeBreadcrumb.mode === workspaceMode) {
    return null;
  }

  return (
    <div
      data-testid="resume-work-banner"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-pcc-evidence-ink/30 bg-pcc-evidence px-4 py-1.5 text-xs text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/30 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink"
    >
      <span>
        <span aria-hidden="true" className="mr-1.5">↩</span>
        Continue where you left off: <strong>{resumeBreadcrumb.label}</strong>
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onResume}
          className="rounded-md bg-pcc-action px-2.5 py-1 text-xs font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast"
        >
          Resume Position
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md border border-pcc-control bg-pcc-surface px-2 py-1 text-xs font-medium text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-ink"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
};

export interface WorkspaceNavBarView {
  workspaceMode: WorkspaceMode;
  isWorldWorkspace: boolean;
  disclosureMode: WorkspaceDisclosureMode;
  companionKind: CompanionPaneKind;
  isReaderScoped: boolean;
}

export interface WorkspaceNavBarCommands {
  onOpenProjects: () => void;
  onSelectWorkspaceMode: (mode: 'write' | 'world' | 'studio' | 'develop' | 'review') => void;
  onApplyPreset: (presetId: string) => void;
  onToggleQaCompanion: () => void;
  onToggleCompanionPane: () => void;
  onOpenSearch: () => void;
  onOpenContextInspector: () => void;
  onOpenProposalsAndLocks: () => void;
  onOpenAiSettings: () => void;
}

export interface WorkspaceNavBarProps {
  view: WorkspaceNavBarView;
  commands: WorkspaceNavBarCommands;
}

const WORKSPACE_MODES = [
  ['write', 'Write'],
  ['world', 'World'],
  ['studio', 'Creative Studio'],
  ['develop', 'Story Development'],
  ['review', 'Review'],
] as const;

export const WorkspaceNavBar: React.FC<WorkspaceNavBarProps> = ({ view, commands }) => {
  const {
    workspaceMode,
    isWorldWorkspace,
    disclosureMode,
    companionKind,
    isReaderScoped,
  } = view;

  return (
    <nav
      aria-label="Narrative workspace"
      className="flex flex-col gap-1 border-b border-pcc-line bg-pcc-surface px-2.5 py-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5 sm:px-5 sm:py-2"
    >
      <div className="flex max-w-full flex-wrap items-center gap-1.5">
        {!isReaderScoped && (
          <button
            type="button"
            data-testid="nav-projects-anchor-btn"
            aria-current={workspaceMode === 'projects' ? 'page' : undefined}
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md border border-pcc-control bg-pcc-canvas px-2.5 sm:px-3 text-xs sm:text-sm font-medium text-pcc-ink transition-colors hover:bg-pcc-mat aria-[current=page]:border-pcc-action aria-[current=page]:bg-pcc-action aria-[current=page]:text-pcc-action-contrast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:aria-[current=page]:border-pcc-dark-action dark:aria-[current=page]:bg-pcc-dark-action dark:aria-[current=page]:text-pcc-dark-action-contrast"
            onClick={commands.onOpenProjects}
          >
            Projects
          </button>
        )}

        <div
          className="inline-flex max-w-full flex-wrap rounded-lg border border-pcc-line bg-pcc-mat p-0.5 dark:border-pcc-dark-line dark:bg-pcc-dark-mat"
          role="group"
          aria-label="Workspace mode"
        >
          {WORKSPACE_MODES.map(([modeKey, label]) => {
            const isCurrent =
              modeKey === 'world' ? isWorldWorkspace : workspaceMode === modeKey;
            return (
              <button
                type="button"
                key={modeKey}
                data-testid={`nav-workspace-${modeKey}`}
                aria-current={isCurrent ? 'page' : undefined}
                className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2.5 sm:px-3 text-xs sm:text-sm font-medium text-pcc-secondary transition-colors hover:text-pcc-ink aria-[current=page]:bg-pcc-surface aria-[current=page]:font-semibold aria-[current=page]:text-pcc-action aria-[current=page]:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:text-pcc-dark-ink dark:aria-[current=page]:bg-pcc-dark-surface dark:aria-[current=page]:text-pcc-dark-action"
                onClick={() => {
                  if (isCurrent) return;
                  commands.onSelectWorkspaceMode(modeKey);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex max-w-full flex-wrap items-center gap-1 sm:ml-auto">
        <select
          aria-label="Workspace layout preset"
          data-testid="workspace-preset-select"
          value=""
          onChange={(e) => {
            if (e.target.value) commands.onApplyPreset(e.target.value);
          }}
          className="hidden sm:inline-block min-h-8 sm:min-h-10 shrink-0 rounded-md border border-pcc-control bg-pcc-surface px-2 text-xs font-medium text-pcc-secondary hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary"
        >
          <option value="">Presets…</option>
          {BUILTIN_WORKSPACE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-testid="toggle-qa-companion-btn"
          aria-pressed={companionKind === 'qa'}
          className={`min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md border px-2 sm:px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
            companionKind === 'qa'
              ? 'border-pcc-evidence-ink/50 bg-pcc-evidence text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/50 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink'
              : 'border-pcc-control bg-pcc-surface text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat'
          }`}
          onClick={commands.onToggleQaCompanion}
        >
          Story Q&amp;A
        </button>
        <button
          type="button"
          data-testid="toggle-dual-pane-companion-btn"
          aria-pressed={companionKind !== 'none'}
          className={`min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md border px-2 sm:px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
            companionKind !== 'none'
              ? 'border-pcc-action bg-pcc-surface font-semibold text-pcc-action dark:border-pcc-dark-action dark:bg-pcc-dark-surface dark:text-pcc-dark-action'
              : 'border-pcc-control bg-pcc-surface text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat'
          }`}
          onClick={commands.onToggleCompanionPane}
        >
          Companion
        </button>
        <button
          type="button"
          data-testid="open-narrative-search-btn"
          className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
          onClick={commands.onOpenSearch}
          aria-haspopup="dialog"
        >
          Search
        </button>
        {!isReaderScoped && (
          <button
            type="button"
            data-testid="open-context-inspector-btn"
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
            onClick={commands.onOpenContextInspector}
            aria-haspopup="dialog"
          >
            Context Inspector
          </button>
        )}
        {!isReaderScoped && (
          <button
            type="button"
            data-testid="open-unified-proposal-engine-btn"
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
            onClick={commands.onOpenProposalsAndLocks}
            aria-haspopup="dialog"
          >
            Proposals &amp; Locks (E3)
          </button>
        )}
        {disclosureMode === 'deep' && (
          <button
            type="button"
            className="min-h-8 sm:min-h-10 shrink-0 whitespace-nowrap rounded-md px-2 sm:px-2.5 text-xs font-medium text-pcc-secondary hover:bg-pcc-mat hover:text-pcc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:text-pcc-dark-secondary dark:hover:bg-pcc-dark-mat dark:hover:text-pcc-dark-ink"
            onClick={commands.onOpenAiSettings}
            aria-haspopup="dialog"
          >
            AI settings
          </button>
        )}
      </div>
    </nav>
  );
};
