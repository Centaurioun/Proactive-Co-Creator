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
          <h1 className="font-display text-3xl font-semibold">Projects Library</h1>
          <p className="max-w-2xl text-sm text-gray-600 dark:text-gray-300">
            All story workspaces live locally in this browser first. Inspect factual project status, resume where you left off, or start a new independent workspace.
          </p>
        </div>

        <fieldset className="rounded-lg border border-[#dad8d2] bg-white px-3 py-2 text-xs dark:border-gray-700 dark:bg-gray-900">
          <legend className="px-1 font-semibold text-gray-600 dark:text-gray-300">
            On launch
          </legend>
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                name="launch-behavior"
                value="resume-last"
                checked={launchBehavior === 'resume-last'}
                onChange={() => handleChangeLaunchBehavior('resume-last')}
              />
              <span>Resume last workspace</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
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
              ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100'
              : libraryUiState === 'partial' || libraryUiState === 'stale'
                ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100'
                : 'border-[#dad8d2] bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200'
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <span>{readerGuard.reason}</span>
          {onExitReaderMode && (
            <button
              type="button"
              onClick={onExitReaderMode}
              className="rounded-md bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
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
            className="space-y-3 rounded-xl border border-[#e3d7e1] bg-[#f3edf2] p-5 dark:border-purple-900/50 dark:bg-purple-950/30 sm:p-6"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-[#62445e] dark:text-purple-200">
              Active Workspace
            </p>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <h2 id="resume-project-title" className="font-display text-2xl font-semibold">
                  {project.name}
                </h2>
                <p className="text-xs text-gray-700 dark:text-gray-300">
                  Revision #{project.revision} ·{' '}
                  {project.persistedRevision === project.revision ? 'Saved locally' : 'Saving locally…'} ·
                  Updated {new Date(project.updatedAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                data-testid="resume-active-workspace-btn"
                className="min-h-10 rounded-lg bg-[#62445e] px-4 py-2 text-sm font-semibold text-white hover:bg-[#50364d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#62445e]"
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
                <h2 id="project-library-title" className="font-display text-xl font-semibold">
                  Your projects
                </h2>
                <p className="text-xs text-gray-600 dark:text-gray-400">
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
                  className="min-h-9 w-48 rounded-lg border border-[#dad8d2] bg-white px-3 text-xs text-gray-900 placeholder:text-gray-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#62445e] dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                />
                <label className="sr-only" htmlFor="project-sort">
                  Sort projects
                </label>
                <select
                  id="project-sort"
                  data-testid="project-library-sort"
                  value={librarySort}
                  onChange={(event) => setLibrarySort(event.target.value as ProjectLibrarySort)}
                  className="min-h-9 rounded-lg border border-[#dad8d2] bg-white px-2.5 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                >
                  <option value="updated">Sort: Recently updated</option>
                  <option value="name">Sort: Name (A–Z)</option>
                  <option value="revision">Sort: Revision #</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter projects">
              {FILTER_LABELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`project-filter-${item.id}`}
                  onClick={() => setLibraryFilter(item.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    libraryFilter === item.id
                      ? 'bg-[#62445e] text-white'
                      : 'border border-[#dad8d2] bg-white text-gray-700 hover:bg-[#f7f2f6] dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {projectLibrary.length > 0 ? (
              <ul className="divide-y divide-[#dad8d2] overflow-hidden rounded-xl border border-[#dad8d2] bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900">
                {projectLibrary.map((item) => {
                  const isCurrent = item.id === project.id;
                  const isInspected = item.id === inspectedProject.id;
                  const isAlt = Boolean(item.narrative?.alternativeLineage?.parentProjectId);
                  const isSample = isSampleStoryProject(item);
                  return (
                    <li
                      key={item.id}
                      data-testid={`project-library-item-${item.id}`}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                        isInspected
                          ? 'bg-[#f7f2f6] dark:bg-purple-950/25'
                          : 'hover:bg-[#fbfaf7] dark:hover:bg-gray-800/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setInspectedProjectId(item.id)}
                        className="min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#62445e]"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold">{item.name}</span>
                          {isCurrent && (
                            <span className="rounded bg-[#e9dfe8] px-1.5 py-0.5 text-[11px] font-medium text-[#62445e] dark:bg-purple-900/60 dark:text-purple-100">
                              Open now
                            </span>
                          )}
                          {isAlt && (
                            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                              Alternative
                            </span>
                          )}
                          {isSample && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                              Sample
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">
                          r{item.revision} · {item.snapshot.entities.length} elements · Updated{' '}
                          {new Date(item.updatedAt).toLocaleDateString()}
                        </p>
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectedProjectId(item.id)}
                          className="min-h-9 rounded-md border border-[#dad8d2] px-2.5 text-xs font-medium text-gray-700 hover:bg-white dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                        >
                          {isInspected ? 'Overview shown' : 'Inspect'}
                        </button>
                        <button
                          type="button"
                          className="min-h-9 rounded-md px-3 text-xs font-semibold text-[#62445e] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#62445e] dark:text-purple-200"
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
              <p className="rounded-xl border border-dashed border-[#b9b4b8] p-5 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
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
              className="space-y-4 rounded-xl border border-[#dad8d2] bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Factual Project Overview
                  </p>
                  <h2 id="factual-overview-title" className="font-display text-lg font-semibold">
                    {inspectedOverview.projectName}
                  </h2>
                  <p className="text-xs text-gray-600 dark:text-gray-400">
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
                        className="rounded-md border border-[#dad8d2] bg-[#fbfaf7] px-2.5 py-1 text-xs font-medium hover:bg-[#f3edf2] dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700"
                      >
                        {label}
                      </button>
                    ))}
                    {onOpenRecoveryTab && (
                      <button
                        type="button"
                        onClick={onOpenRecoveryTab}
                        className="rounded-md border border-[#62445e]/40 bg-[#f3edf2] px-2.5 py-1 text-xs font-semibold text-[#62445e] hover:bg-[#e9dfe8] dark:border-purple-700 dark:bg-purple-950/40 dark:text-purple-100"
                      >
                        Backup &amp; Recovery
                      </button>
                    )}
                  </div>
                )}
              </div>

              <dl className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 dark:border-gray-800 dark:bg-gray-950">
                  <dt className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                    Manuscript (Est. Words)
                  </dt>
                  <dd className="mt-1 text-sm font-semibold">
                    ~{inspectedOverview.estimatedWordCount.toLocaleString()} words
                  </dd>
                  <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                    {inspectedOverview.chapterCount} ch · {inspectedOverview.sceneCount} scenes
                  </p>
                </div>

                <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 dark:border-gray-800 dark:bg-gray-950">
                  <dt className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                    World &amp; Canon
                  </dt>
                  <dd className="mt-1 text-sm font-semibold">
                    {inspectedOverview.entityCount} elements · {inspectedOverview.relationshipCount} links
                  </dd>
                  <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                    {inspectedOverview.characterCount} characters · {inspectedOverview.hardLockCount} hard /{' '}
                    {inspectedOverview.softLockCount} soft locks
                  </p>
                </div>

                <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 dark:border-gray-800 dark:bg-gray-950">
                  <dt className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                    Threads &amp; Review
                  </dt>
                  <dd className="mt-1 text-sm font-semibold">
                    {inspectedOverview.openReviewIssueCount} open issues · {inspectedOverview.openThreadCount} threads
                  </dd>
                  <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                    {inspectedOverview.deliberateMysteryCount} deliberate mysteries ·{' '}
                    {inspectedOverview.pendingProposalCount} pending proposals
                  </p>
                </div>

                <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 dark:border-gray-800 dark:bg-gray-950">
                  <dt className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                    Studio, Lab &amp; Sources
                  </dt>
                  <dd className="mt-1 text-sm font-semibold">
                    {inspectedOverview.savedIdeaCount} saved ideas · {inspectedOverview.activeSandboxCount} sandboxes
                  </dd>
                  <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                    {inspectedOverview.childAlternativeCount} alternatives ·{' '}
                    {inspectedOverview.retainedOriginalSourceCount} retained sources
                  </p>
                </div>
              </dl>

              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                {inspectedOverview.wordCountMethodologyNote}
              </p>

              {/* Backup Destination Summary */}
              <div className="rounded-lg border border-[#e8e5df] bg-[#fbfaf7] p-3 text-xs dark:border-gray-800 dark:bg-gray-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-gray-800 dark:text-gray-100">
                    Backup Status by Destination
                  </span>
                  <span className="text-[11px] text-gray-600 dark:text-gray-400">
                    {inspectedOverview.backupStatus.hasVerifiedBackupForCurrentRevision
                      ? `Current revision r${inspectedOverview.revision} has a verified backup`
                      : inspectedOverview.backupStatus.revisionsAheadOfAnyBackup !== null
                        ? `${inspectedOverview.backupStatus.revisionsAheadOfAnyBackup} revision(s) ahead of latest recorded backup`
                        : 'No verified backup recorded yet for this project'}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-4 text-[11px] text-gray-600 dark:text-gray-400">
                  <span>
                    Browser IndexedDB snapshots: <strong>{inspectedOverview.backupStatus.browserVerifiedCount}</strong>
                    {inspectedOverview.backupStatus.browserCorruptCount > 0 && (
                      <strong className="ml-1 text-amber-700 dark:text-amber-300">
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
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Recent Local Activity
                </h3>
                {inspectedOverview.recentActivity.length > 0 ? (
                  <ul className="space-y-1 text-xs text-gray-700 dark:text-gray-300">
                    {inspectedOverview.recentActivity.slice(0, 6).map((act) => (
                      <li
                        key={act.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#eeebe5] px-2.5 py-1.5 dark:border-gray-800"
                      >
                        <span>
                          <span className="font-medium">{act.summary}</span>
                          {act.revision !== undefined && (
                            <span className="ml-1.5 text-[11px] text-gray-500">r{act.revision}</span>
                          )}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                          {new Date(act.timestamp).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    No recorded local activity yet for this project. Durable saves, backups, restores, and proposal commits appear here.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Adaptive Launch Doors & Optional Sample Story */}
        <aside className="space-y-4">
          <div className="space-y-4 rounded-xl border border-[#dad8d2] bg-white p-5 dark:border-gray-700 dark:bg-gray-900">
            <div>
              <h2 className="font-display text-xl font-semibold">Start a new project</h2>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
                Choose the entry door that fits how you work: start from a story premise, open a blank manuscript, or import an existing draft.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#dad8d2] bg-[#fbfaf7] p-1 text-xs dark:border-gray-700 dark:bg-gray-950">
              <button
                type="button"
                onClick={() => setCreateMode('premise')}
                className={`rounded-md px-2.5 py-1.5 font-semibold ${
                  createMode === 'premise'
                    ? 'bg-[#62445e] text-white'
                    : 'text-gray-700 hover:bg-white dark:text-gray-300 dark:hover:bg-gray-800'
                }`}
              >
                From Premise
              </button>
              <button
                type="button"
                onClick={() => setCreateMode('blank')}
                className={`rounded-md px-2.5 py-1.5 font-semibold ${
                  createMode === 'blank'
                    ? 'bg-[#62445e] text-white'
                    : 'text-gray-700 hover:bg-white dark:text-gray-300 dark:hover:bg-gray-800'
                }`}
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
                <label className="block space-y-1 text-xs font-medium" htmlFor="new-project-title">
                  <span>Project title</span>
                  <input
                    id="new-project-title"
                    value={newProjectName}
                    onChange={(event) => setNewProjectName(event.target.value)}
                    maxLength={100}
                    required
                    placeholder="e.g., Harbor of Quiet Clocks"
                    className="min-h-10 w-full rounded-lg border border-[#dad8d2] bg-white px-3 text-sm font-normal dark:border-gray-700 dark:bg-gray-950"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium" htmlFor="new-project-idea">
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
                    className="w-full rounded-lg border border-[#dad8d2] bg-white px-3 py-2 text-sm font-normal dark:border-gray-700 dark:bg-gray-950"
                  />
                </label>
                <button
                  type="submit"
                  disabled={
                    creatingProject ||
                    !newProjectName.trim() ||
                    (createMode === 'premise' && !newProjectIdea.trim())
                  }
                  className="min-h-10 w-full rounded-lg bg-[#62445e] px-4 py-2 text-sm font-semibold text-white hover:bg-[#50364d] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {creatingProject
                    ? 'Creating project…'
                    : createMode === 'blank'
                      ? 'Create Blank Manuscript'
                      : 'Create from Premise'}
                </button>
                {createProjectMessage && (
                  <p role="status" className="text-xs text-gray-700 dark:text-gray-300">
                    {createProjectMessage}
                  </p>
                )}
              </form>
            ) : (
              <button
                type="button"
                className="min-h-10 w-full rounded-lg border border-[#dad8d2] px-4 py-2 text-left text-sm font-semibold hover:bg-[#f7f2f6] dark:border-gray-700 dark:hover:bg-gray-800"
                onClick={openProjects}
              >
                New project
              </button>
            )}

            <button
              type="button"
              className="min-h-10 w-full rounded-lg border border-[#dad8d2] px-4 py-2 text-left text-sm font-semibold hover:bg-[#f7f2f6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#62445e] dark:border-gray-700 dark:hover:bg-gray-800"
              onClick={openImport}
            >
              Import Existing Draft
              <span className="mt-0.5 block text-xs font-normal text-gray-600 dark:text-gray-300">
                Inspect source files (.txt, .md, .docx) and candidates before committing.
              </span>
            </button>
          </div>

          {/* Clearly Secondary Optional Sample Story (UID2-07) */}
          {onExploreSaltLedgerSample && (
            <div className="space-y-2.5 rounded-xl border border-dashed border-[#c9c3c8] bg-[#fbfaf7] p-4 dark:border-gray-700 dark:bg-gray-900/70">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                  Optional Sample Workspace
                </h3>
                <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  Optional
                </span>
              </div>
              <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                Explore <strong>The Salt Ledger / Tuz Defteri</strong> — a self-contained sample story populated with chapters, Story Bible, a 1954 flashback chronology, a deliberate mystery, Creative Lock, saved Studio ideas, Story Lab sandbox, and an illustrative unreviewed proposal.
              </p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Opens as an independent project and never overwrites your existing stories.
              </p>
              <button
                type="button"
                data-testid="explore-salt-ledger-sample-btn"
                disabled={loadingSample}
                onClick={() => void handleOpenSaltLedgerSample()}
                className="min-h-9 w-full rounded-lg border border-[#62445e]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#62445e] hover:bg-[#f3edf2] disabled:opacity-50 dark:border-purple-700 dark:bg-gray-900 dark:text-purple-200 dark:hover:bg-purple-950/30"
              >
                {loadingSample
                  ? 'Opening sample project…'
                  : 'Explore Sample ("The Salt Ledger / Tuz Defteri")'}
              </button>
              {sampleMessage && (
                <p role="status" className="text-xs text-emerald-800 dark:text-emerald-300">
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
