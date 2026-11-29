/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../../shared/types';
import type { HydrationWriteGate } from '../../../lib/controller/projectListSync';
import type { ProjectBackup } from '../../../lib/narrative/recovery';
import {
  computeProjectOverview,
  deriveProjectLibraryUiState,
  filterAndSortProjectLibrary,
  isSampleStoryProject,
  type ProjectLibraryFilter,
  type ProjectLibrarySort,
} from '../../../lib/narrative/projects/projectOverviewEngine';
import {
  readLaunchBehaviorPreference,
  readProjectLocalActivity,
  writeLaunchBehaviorPreference,
  type LaunchBehaviorPreference,
  type LocalActivityRecord,
  type WorkspaceMode,
} from '../../../lib/workspacePreference';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  guardActionUnderReaderScope,
  type ReaderPerspectiveState,
} from '../../../lib/narrative/readerScope';
import {
  readStoredR2NonSecretConfig,
  readStoredR2Receipts,
} from '../../../lib/narrative/recovery/r2SnapshotClient';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_QUIET,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
  AtelierStatusBadge,
} from '../../ui/AtelierPrimitives';

export interface ProjectLibrarySectionProps {
  project: CreativeProject;
  savedProjects: CreativeProject[];
  backups?: readonly ProjectBackup[];
  corruptBackupCount?: number;
  hydrationGate?: HydrationWriteGate;
  hasStorageAlert?: boolean;
  readerPerspectiveState?: ReaderPerspectiveState;
  onExitReaderMode?: () => void;
  openProjects: () => void;
  openImport: () => void;
  onResumeWorkspace?: () => void;
  onOpenProject?: (projectId: string) => void;
  onJumpToWorkspaceMode?: (mode: WorkspaceMode) => void;
  onOpenRecoveryTab?: () => void;
  onCreateNewProject?: (
    name: string,
    initialPrompt: string,
    options?: { includeStarterExcerpt?: boolean }
  ) => Promise<boolean>;
  onExploreSaltLedgerSample?: () => Promise<{ ok: boolean; error?: string; projectName?: string }>;
  recentActivityByProject?: Record<string, LocalActivityRecord[]>;
}

const FILTER_LABELS: ReadonlyArray<{ id: ProjectLibraryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'main', label: 'Main stories' },
  { id: 'alternatives', label: 'Alternatives' },
  { id: 'sample', label: 'Sample' },
];

export const ProjectLibrarySection: React.FC<ProjectLibrarySectionProps> = ({
  project,
  savedProjects,
  backups = [],
  corruptBackupCount = 0,
  hydrationGate = 'ready',
  hasStorageAlert = false,
  readerPerspectiveState = DEFAULT_READER_PERSPECTIVE_STATE,
  onExitReaderMode,
  openProjects,
  openImport,
  onResumeWorkspace,
  onOpenProject,
  onJumpToWorkspaceMode,
  onOpenRecoveryTab,
  onCreateNewProject,
  onExploreSaltLedgerSample,
  recentActivityByProject,
}) => {
  const [projectSearch, setProjectSearch] = useState('');
  const [libraryFilter, setLibraryFilter] = useState<ProjectLibraryFilter>('all');
  const [librarySort, setLibrarySort] = useState<ProjectLibrarySort>('updated');
  const [inspectedProjectId, setInspectedProjectId] = useState<string>(project.id);

  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectIdea, setNewProjectIdea] = useState('');
  const [createMode, setCreateMode] = useState<'premise' | 'blank'>('premise');
  const [createProjectMessage, setCreateProjectMessage] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);

  const [loadingSample, setLoadingSample] = useState(false);
  const [sampleMessage, setSampleMessage] = useState('');

  const [launchBehavior, setLaunchBehavior] = useState<LaunchBehaviorPreference>(() =>
    readLaunchBehaviorPreference()
  );

  const readerGuard = useMemo(
    () => guardActionUnderReaderScope('project-overview', readerPerspectiveState),
    [readerPerspectiveState]
  );

  const r2Config = useMemo(() => readStoredR2NonSecretConfig(), []);
  const r2Receipts = useMemo(() => readStoredR2Receipts(), []);

  const libraryUiState = useMemo(
    () =>
      deriveProjectLibraryUiState({
        hydrationGate,
        projectCount: savedProjects.length,
        hasStorageAlert,
        corruptBackupCount,
        hasUnsavedActiveChanges: project.persistedRevision !== project.revision,
      }),
    [hydrationGate, savedProjects.length, hasStorageAlert, corruptBackupCount, project.persistedRevision, project.revision]
  );

  const projectLibrary = useMemo(
    () =>
      filterAndSortProjectLibrary({
        projects: savedProjects,
        activeProjectId: project.id,
        query: projectSearch,
        filter: libraryFilter,
        sort: librarySort,
      }),
    [savedProjects, project.id, projectSearch, libraryFilter, librarySort]
  );

  const inspectedProject = useMemo(
    () => savedProjects.find((p) => p.id === inspectedProjectId) ?? project,
    [savedProjects, inspectedProjectId, project]
  );

  const inspectedOverview = useMemo(() => {
    const isActive = inspectedProject.id === project.id;
    const projectActivity =
      recentActivityByProject?.[inspectedProject.id] ??
      readProjectLocalActivity(inspectedProject.id);
    return computeProjectOverview({
      project: inspectedProject,
      allProjects: savedProjects,
      browserBackups: isActive ? backups : [],
      browserCorruptCount: isActive ? corruptBackupCount : 0,
      r2Enabled: r2Config.enabled,
      r2Receipts,
      recentActivity: projectActivity,
    });
  }, [
    inspectedProject,
    project.id,
    savedProjects,
    backups,
    corruptBackupCount,
    r2Config.enabled,
    r2Receipts,
    recentActivityByProject,
  ]);

  const handleChangeLaunchBehavior = (next: LaunchBehaviorPreference) => {
    setLaunchBehavior(next);
    writeLaunchBehaviorPreference(next);
  };

  const createProject = async () => {
    if (!onCreateNewProject || !newProjectName.trim() || creatingProject) return;
    const trimmedIdea =
      createMode === 'blank'
        ? newProjectIdea.trim() || 'Blank manuscript workspace.'
        : newProjectIdea.trim();
    if (createMode === 'premise' && !trimmedIdea) return;
    setCreatingProject(true);
    setCreateProjectMessage('');
    try {
      const saved = await onCreateNewProject(newProjectName.trim(), trimmedIdea, {
        includeStarterExcerpt: createMode === 'blank',
      });
      if (!saved) {
        setCreateProjectMessage('The project was not created. Resolve the workspace message and try again.');
        return;
      }
      setNewProjectName('');
      setNewProjectIdea('');
      setCreateProjectMessage('Project created and saved locally.');
    } catch (cause) {
      setCreateProjectMessage(cause instanceof Error ? cause.message : 'The project could not be created.');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleOpenSaltLedgerSample = async () => {
    if (!onExploreSaltLedgerSample || loadingSample) return;
    setLoadingSample(true);
    setSampleMessage('');
    try {
      const result = await onExploreSaltLedgerSample();
      if (!result.ok) {
        setSampleMessage(result.error ?? 'Could not create the sample story project.');
      } else {
        setSampleMessage(
          `Opened optional sample project "${result.projectName ?? 'The Salt Ledger / Tuz Defteri'}". Your existing projects remain untouched.`
        );
      }
    } catch (cause) {
      setSampleMessage(cause instanceof Error ? cause.message : 'Sample project could not be loaded.');
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">Projects Library</h1>
          <p className="max-w-2xl text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
            All story workspaces live locally in this browser first. Inspect factual project status, resume where you left off, or start a new independent workspace.
          </p>
        </div>

        <fieldset className="pcc-canon-surface rounded-lg px-3 py-2 text-xs">
          <legend className="px-1 font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">
            On launch
          </legend>
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-pcc-ink dark:text-pcc-dark-ink">
              <input
                type="radio"
                name="launch-behavior"
                value="resume-last"
                checked={launchBehavior === 'resume-last'}
                onChange={() => handleChangeLaunchBehavior('resume-last')}
              />
              <span>Resume last workspace</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-pcc-ink dark:text-pcc-dark-ink">
              <input
                type="radio"
                name="launch-behavior"
                value="open-library"
                checked={launchBehavior === 'open-library'}
                onChange={() => handleChangeLaunchBehavior('open-library')}
              />
              <span>Open Projects Library</span>
            </label>
          </div>
        </fieldset>
      </header>

      {libraryUiState !== 'ready' && (
        <div
          role="status"
          data-testid="project-library-state-banner"
          className={`rounded-xl border px-4 py-3 text-xs ${
            libraryUiState === 'error'
              ? 'pcc-danger'
              : libraryUiState === 'partial' || libraryUiState === 'stale'
                ? 'pcc-stale'
                : 'pcc-canon-surface text-pcc-secondary dark:text-pcc-dark-secondary'
          }`}
        >
          {libraryUiState === 'loading' && 'Checking local browser storage for saved story projects…'}
          {libraryUiState === 'empty' && 'No saved projects in browser storage yet. Create a new project, import a draft, or explore the optional sample story.'}
          {libraryUiState === 'error' && 'Storage alert detected. Inspect Recovery Assistant before overwriting any project data.'}
          {libraryUiState === 'partial' &&
            `${corruptBackupCount} browser backup record${corruptBackupCount === 1 ? '' : 's'} failed integrity checks. Review Backup & export to inspect diagnostics.`}
          {libraryUiState === 'stale' &&
            'Active project has local edits pending durable IndexedDB flush.'}
        </div>
      )}

      {!readerGuard.allowed && (
        <div
          role="alert"
          data-testid="project-overview-reader-gate"
          className="pcc-stale flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs"
        >
          <span>{readerGuard.reason}</span>
          {onExitReaderMode && (
            <button
              type="button"
              onClick={onExitReaderMode}
              className={ATELIER_BTN_SECONDARY}
            >
              Exit Reader Mode
            </button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
        <div className="space-y-6">
          {/* Active Resume Hero */}
          <section
            aria-labelledby="resume-project-title"
            className="pcc-canon-surface space-y-3 rounded-xl border-pcc-action/35 bg-pcc-action-tint/45 p-5 dark:border-pcc-dark-action/35 dark:bg-pcc-dark-action-tint/30 sm:p-6"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-pcc-action dark:text-pcc-dark-action">
              Active Workspace
            </p>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <h2 id="resume-project-title" className="font-display text-2xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  {project.name}
                </h2>
                <p className="pcc-tabular text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  Revision #{project.revision} ·{' '}
                  {project.persistedRevision === project.revision ? 'Saved locally' : 'Saving locally…'} ·
                  Updated {new Date(project.updatedAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                data-testid="resume-active-workspace-btn"
                className={ATELIER_BTN_PRIMARY}
                onClick={() => (onResumeWorkspace ? onResumeWorkspace() : openProjects())}
              >
                Continue where you left off
              </button>
            </div>
          </section>

          {/* Search, Filter, Sort & Library List */}
          <section aria-labelledby="project-library-title" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="project-library-title" className="font-display text-xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Your projects
                </h2>
                <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                  {savedProjects.length} saved in this browser · Select any project to inspect its factual overview without switching.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="project-search">
                  Search projects
                </label>
                <input
                  id="project-search"
                  data-testid="project-library-search"
                  type="search"
                  value={projectSearch}
                  onChange={(event) => setProjectSearch(event.target.value)}
                  placeholder="Search projects…"
                  className={`${ATELIER_INPUT} min-h-9 w-48 py-1.5 text-xs`}
                />
                <label className="sr-only" htmlFor="project-sort">
                  Sort projects
                </label>
                <select
                  id="project-sort"
                  data-testid="project-library-sort"
                  value={librarySort}
                  onChange={(event) => setLibrarySort(event.target.value as ProjectLibrarySort)}
                  className={ATELIER_SELECT}
                >
                  <option value="updated">Sort: Recently updated</option>
                  <option value="name">Sort: Name (A–Z)</option>
                  <option value="revision">Sort: Revision #</option>
                </select>
              </div>
            </div>

            <div className={ATELIER_SEGMENT_GROUP} role="group" aria-label="Filter projects">
              {FILTER_LABELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`project-filter-${item.id}`}
                  onClick={() => setLibraryFilter(item.id)}
                  className={ATELIER_SEGMENT_TAB(libraryFilter === item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {projectLibrary.length > 0 ? (
              <ul className="pcc-canon-surface divide-y divide-pcc-line overflow-hidden rounded-xl dark:divide-pcc-dark-line">
                {projectLibrary.map((item) => {
                  const isCurrent = item.id === project.id;
                  const isInspected = item.id === inspectedProject.id;
                  const isAlt = Boolean(item.narrative?.alternativeLineage?.parentProjectId);
                  const isSample = isSampleStoryProject(item);
                  return (
                    <li
                      key={item.id}
                      data-testid={`project-library-item-${item.id}`}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors ${
                        isInspected
                          ? 'bg-pcc-action-tint/40 dark:bg-pcc-dark-action-tint/25'
                          : 'hover:bg-pcc-mat/70 dark:hover:bg-pcc-dark-mat/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setInspectedProjectId(item.id)}
                        className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">{item.name}</span>
                          {isCurrent && <AtelierStatusBadge tone="action" label="Open now" />}
                          {isAlt && <AtelierStatusBadge tone="inference" label="Alternative" />}
                          {isSample && <AtelierStatusBadge tone="canon" label="Sample" />}
                        </div>
                        <p className="pcc-tabular mt-0.5 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                          r{item.revision} · {item.snapshot.entities.length} elements · Updated{' '}
                          {new Date(item.updatedAt).toLocaleDateString()}
                        </p>
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectedProjectId(item.id)}
                          className={ATELIER_BTN_SECONDARY}
                        >
                          {isInspected ? 'Overview shown' : 'Inspect'}
                        </button>
                        <button
                          type="button"
                          className={`${ATELIER_BTN_QUIET} font-semibold text-pcc-action hover:underline dark:text-pcc-dark-action`}
                          onClick={() => {
                            if (isCurrent && onResumeWorkspace) onResumeWorkspace();
                            else if (onOpenProject) onOpenProject(item.id);
                            else openProjects();
                          }}
                        >
                          {isCurrent ? 'Continue' : 'Open project'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="pcc-reference-surface rounded-xl border-dashed p-5 text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
                {savedProjects.length
                  ? 'No projects match the active search or filter.'
                  : 'No saved projects yet. Start a new project, import a draft, or explore the optional sample story.'}
              </p>
            )}
          </section>

          {/* Factual Project Overview (GS-05, UID-08, CE-05) */}
          {readerGuard.allowed && (
            <section
              aria-labelledby="factual-overview-title"
              data-testid="project-overview-panel"
              className="pcc-canon-surface space-y-4 rounded-xl p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                    Factual Project Overview
                  </p>
                  <h2 id="factual-overview-title" className="font-display text-lg font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {inspectedOverview.projectName}
                  </h2>
                  <p className="pcc-tabular text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    Revision #{inspectedOverview.revision} ·{' '}
                    {inspectedOverview.isDurablySaved
                      ? 'Durably persisted in IndexedDB'
                      : 'Unsaved local changes pending'}
                    {inspectedOverview.isAlternativeBranch && (
                      <>
                        {' '}
                        · Branched from{' '}
                        {inspectedOverview.parentDeleted
                          ? `${inspectedOverview.parentProjectName ?? 'deleted project'} (parent removed)`
                          : inspectedOverview.parentProjectName ?? 'parent project'}
                      </>
                    )}
                  </p>
                </div>
                {inspectedOverview.projectId === project.id && onJumpToWorkspaceMode && (
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['write', 'Write'],
                        ['world', 'World'],
                        ['studio', 'Studio'],
                        ['develop', 'Develop'],
                        ['review', 'Review'],
                      ] as const
                    ).map(([modeKey, label]) => (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => onJumpToWorkspaceMode(modeKey)}
                        className={ATELIER_BTN_SECONDARY}
                      >
                        {label}
                      </button>
                    ))}
                    {onOpenRecoveryTab && (
                      <button
                        type="button"
                        onClick={onOpenRecoveryTab}
                        className={`${ATELIER_BTN_SECONDARY} border-pcc-action/40 bg-pcc-action-tint/45 font-semibold text-pcc-action dark:border-pcc-dark-action/40 dark:bg-pcc-dark-action-tint/30 dark:text-pcc-dark-action`}
                      >
                        Backup &amp; Recovery
                      </button>
                    )}
                  </div>
                )}
              </div>

              <dl className="pcc-tabular grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                <div className="pcc-reference-surface rounded-lg p-3">
                  <dt className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted">
                    Manuscript (Est. Words)
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    ~{inspectedOverview.estimatedWordCount.toLocaleString()} words
                  </dd>
                  <p className="mt-0.5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                    {inspectedOverview.chapterCount} ch · {inspectedOverview.sceneCount} scenes
                  </p>
                </div>

                <div className="pcc-reference-surface rounded-lg p-3">
                  <dt className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted">
                    World &amp; Canon
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {inspectedOverview.entityCount} elements · {inspectedOverview.relationshipCount} links
                  </dd>
                  <p className="mt-0.5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                    {inspectedOverview.characterCount} characters · {inspectedOverview.hardLockCount} hard /{' '}
                    {inspectedOverview.softLockCount} soft locks
                  </p>
                </div>

                <div className="pcc-reference-surface rounded-lg p-3">
                  <dt className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted">
                    Threads &amp; Review
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {inspectedOverview.openReviewIssueCount} open issues · {inspectedOverview.openThreadCount} threads
                  </dd>
                  <p className="mt-0.5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                    {inspectedOverview.deliberateMysteryCount} deliberate mysteries ·{' '}
                    {inspectedOverview.pendingProposalCount} pending proposals
                  </p>
                </div>

                <div className="pcc-reference-surface rounded-lg p-3">
                  <dt className="text-[11px] font-medium text-pcc-muted dark:text-pcc-dark-muted">
                    Studio, Lab &amp; Sources
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {inspectedOverview.savedIdeaCount} saved ideas · {inspectedOverview.activeSandboxCount} sandboxes
                  </dd>
                  <p className="mt-0.5 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                    {inspectedOverview.childAlternativeCount} alternatives ·{' '}
                    {inspectedOverview.retainedOriginalSourceCount} retained sources
                  </p>
                </div>
              </dl>

              <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                {inspectedOverview.wordCountMethodologyNote}
              </p>

              {/* Backup Destination Summary */}
              <div className="pcc-reference-surface pcc-tabular rounded-lg p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    Backup Status by Destination
                  </span>
                  <span className="text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                    {inspectedOverview.backupStatus.hasVerifiedBackupForCurrentRevision
                      ? `Current revision r${inspectedOverview.revision} has a verified backup`
                      : inspectedOverview.backupStatus.revisionsAheadOfAnyBackup !== null
                        ? `${inspectedOverview.backupStatus.revisionsAheadOfAnyBackup} revision(s) ahead of latest recorded backup`
                        : 'No verified backup recorded yet for this project'}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-4 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
                  <span>
                    Browser IndexedDB snapshots: <strong>{inspectedOverview.backupStatus.browserVerifiedCount}</strong>
                    {inspectedOverview.backupStatus.browserCorruptCount > 0 && (
                      <strong className="ml-1 text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                        ({inspectedOverview.backupStatus.browserCorruptCount} corrupt)
                      </strong>
                    )}
                  </span>
                  <span>
                    Optional Cloudflare R2:{' '}
                    <strong>
                      {inspectedOverview.backupStatus.r2Enabled
                        ? `${inspectedOverview.backupStatus.r2SnapshotCount} receipt(s)`
                        : 'OFF (local-only mode)'}
                    </strong>
                    {inspectedOverview.backupStatus.latestR2VerifiedDownloadAt
                      ? ` · Verified restore check ${new Date(inspectedOverview.backupStatus.latestR2VerifiedDownloadAt).toLocaleDateString()}`
                      : ''}
                  </span>
                </div>
              </div>

              {/* Bounded Non-Prose Recent Local Activity */}
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                  Recent Local Activity
                </h3>
                {inspectedOverview.recentActivity.length > 0 ? (
                  <ul className="pcc-tabular space-y-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    {inspectedOverview.recentActivity.slice(0, 6).map((act) => (
                      <li
                        key={act.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-pcc-line px-2.5 py-1.5 dark:border-pcc-dark-line"
                      >
                        <span>
                          <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">{act.summary}</span>
                          {act.revision !== undefined && (
                            <span className="ml-1.5 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">r{act.revision}</span>
                          )}
                        </span>
                        <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                          {new Date(act.timestamp).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
                    No recorded local activity yet for this project. Durable saves, backups, restores, and proposal commits appear here.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Adaptive Launch Doors & Optional Sample Story */}
        <aside className="space-y-4">
          <div className="pcc-canon-surface space-y-4 rounded-xl p-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">Start a new project</h2>
              <p className="mt-1 text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                Choose the entry door that fits how you work: start from a story premise, open a blank manuscript, or import an existing draft.
              </p>
            </div>

            <div className={`${ATELIER_SEGMENT_GROUP} grid w-full grid-cols-2`}>
              <button
                type="button"
                onClick={() => setCreateMode('premise')}
                className={ATELIER_SEGMENT_TAB(createMode === 'premise')}
              >
                From Premise
              </button>
              <button
                type="button"
                onClick={() => setCreateMode('blank')}
                className={ATELIER_SEGMENT_TAB(createMode === 'blank')}
              >
                Blank Manuscript
              </button>
            </div>

            {onCreateNewProject ? (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void createProject();
                }}
              >
                <label className="block space-y-1 text-xs font-medium text-pcc-ink dark:text-pcc-dark-ink" htmlFor="new-project-title">
                  <span>Project title</span>
                  <input
                    id="new-project-title"
                    value={newProjectName}
                    onChange={(event) => setNewProjectName(event.target.value)}
                    maxLength={100}
                    required
                    placeholder="e.g., Harbor of Quiet Clocks"
                    className={ATELIER_INPUT}
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-pcc-ink dark:text-pcc-dark-ink" htmlFor="new-project-idea">
                  <span>{createMode === 'blank' ? 'Optional opening note' : 'Starting premise'}</span>
                  <textarea
                    id="new-project-idea"
                    value={newProjectIdea}
                    onChange={(event) => setNewProjectIdea(event.target.value)}
                    maxLength={8000}
                    required={createMode === 'premise'}
                    rows={3}
                    placeholder={
                      createMode === 'blank'
                        ? 'Leave blank to open directly into an empty chapter draft.'
                        : 'Describe the core premise, conflict, or setting…'
                    }
                    className={ATELIER_INPUT}
                  />
                </label>
                <button
                  type="submit"
                  disabled={
                    creatingProject ||
                    !newProjectName.trim() ||
                    (createMode === 'premise' && !newProjectIdea.trim())
                  }
                  className={`${ATELIER_BTN_PRIMARY} w-full`}
                >
                  {creatingProject
                    ? 'Creating project…'
                    : createMode === 'blank'
                      ? 'Create Blank Manuscript'
                      : 'Create from Premise'}
                </button>
                {createProjectMessage && (
                  <p role="status" className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                    {createProjectMessage}
                  </p>
                )}
              </form>
            ) : (
              <button
                type="button"
                className={`${ATELIER_BTN_SECONDARY} w-full justify-start text-left`}
                onClick={openProjects}
              >
                New project
              </button>
            )}

            <button
              type="button"
              className={`${ATELIER_BTN_SECONDARY} w-full flex-col items-start text-left`}
              onClick={openImport}
            >
              <span>Import Existing Draft</span>
              <span className="mt-0.5 block text-xs font-normal whitespace-normal text-pcc-secondary dark:text-pcc-dark-secondary">
                Inspect source files (.txt, .md, .docx) and candidates before committing.
              </span>
            </button>
          </div>

          {/* Clearly Secondary Optional Sample Story (UID2-07) */}
          {onExploreSaltLedgerSample && (
            <div className="pcc-reference-surface space-y-2.5 rounded-xl border-dashed p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  Optional Sample Workspace
                </h3>
                <AtelierStatusBadge tone="neutral" label="Optional" hideGlyph />
              </div>
              <p className="text-xs leading-relaxed text-pcc-secondary dark:text-pcc-dark-secondary">
                Explore <strong>The Salt Ledger / Tuz Defteri</strong> — a self-contained sample story populated with chapters, Story Bible, a 1954 flashback chronology, a deliberate mystery, Creative Lock, saved Studio ideas, Story Lab sandbox, and an illustrative unreviewed proposal.
              </p>
              <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                Opens as an independent project and never overwrites your existing stories.
              </p>
              <button
                type="button"
                data-testid="explore-salt-ledger-sample-btn"
                disabled={loadingSample}
                onClick={() => void handleOpenSaltLedgerSample()}
                className={`${ATELIER_BTN_SECONDARY} w-full text-pcc-action dark:text-pcc-dark-action`}
              >
                {loadingSample
                  ? 'Opening sample project…'
                  : 'Explore Sample ("The Salt Ledger / Tuz Defteri")'}
              </button>
              {sampleMessage && (
                <p role="status" className="text-xs font-medium text-pcc-canon-ink dark:text-pcc-dark-canon-ink">
                  {sampleMessage}
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
