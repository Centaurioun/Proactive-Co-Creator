/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CreativeProject } from '../../../shared/types.ts';
import type { R2SnapshotReceipt } from '../../../shared/recoveryAndR2Types.ts';
import type { ProjectBackup } from '../recovery.ts';
import { manuscriptSections } from '../manuscriptModel.ts';
import type { LocalActivityRecord } from '../../workspacePreference.ts';

export type ProjectLibraryFilter = 'all' | 'main' | 'alternatives' | 'sample';
export type ProjectLibrarySort = 'updated' | 'name' | 'revision';

export type ProjectLibraryUiState =
  | 'loading'
  | 'empty'
  | 'ready'
  | 'partial'
  | 'error'
  | 'stale';

export interface ProjectBackupDestinationSummary {
  browserVerifiedCount: number;
  browserCorruptCount: number;
  latestBrowserBackupRevision: number | null;
  latestBrowserBackupAt: number | null;
  r2Enabled: boolean;
  r2SnapshotCount: number;
  latestR2Revision: number | null;
  latestR2VerifiedDownloadAt: number | null;
  revisionsAheadOfAnyBackup: number | null;
  hasVerifiedBackupForCurrentRevision: boolean;
}

export interface ProjectOverviewMetrics {
  projectId: string;
  projectName: string;
  isSampleProject: boolean;
  isAlternativeBranch: boolean;
  parentProjectName: string | null;
  parentProjectId: string | null;
  parentDeleted: boolean;
  revision: number;
  persistedRevision: number | null;
  isDurablySaved: boolean;
  updatedAt: number;
  /**
   * Transparent multilingual word estimate across canonical manuscript sections.
   * Never presented as a quality or completion percentage.
   */
  estimatedWordCount: number;
  wordCountMethodologyNote: string;
  chapterCount: number;
  sceneCount: number;
  sectionCount: number;
  entityCount: number;
  characterCount: number;
  relationshipCount: number;
  hardLockCount: number;
  softLockCount: number;
  pendingDecisionCount: number;
  openReviewIssueCount: number;
  resolvedReviewIssueCount: number;
  openThreadCount: number;
  deliberateMysteryCount: number;
  savedIdeaCount: number;
  activeCreativeSessionCount: number;
  developmentSessionCount: number;
  activeSandboxCount: number;
  pendingProposalCount: number;
  childAlternativeCount: number;
  retainedOriginalSourceCount: number;
  extractedOnlySourceCount: number;
  backupStatus: ProjectBackupDestinationSummary;
  recentActivity: LocalActivityRecord[];
}

export function isSampleStoryProject(project: CreativeProject): boolean {
  if (project.id.startsWith('sample_salt_ledger')) return true;
  if (project.name.includes('The Salt Ledger') || project.name.includes('Tuz Defteri')) {
    return (project.narrative?.audit ?? []).some((entry) =>
      entry.reason.includes('[sample-story:salt-ledger]')
    );
  }
  return false;
}

/**
 * Counts words across multilingual text (including Turkish, Latin, Cyrillic, etc.)
 * using Unicode letter/number token matching. Transparently an estimate, never a quality score.
 */
export function countMultilingualWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const matches = trimmed.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

export function computeProjectOverview(params: {
  project: CreativeProject;
  allProjects: readonly CreativeProject[];
  browserBackups?: readonly Pick<ProjectBackup, 'revision' | 'createdAt'>[];
  browserCorruptCount?: number;
  r2Enabled?: boolean;
  r2Receipts?: readonly R2SnapshotReceipt[];
  recentActivity?: readonly LocalActivityRecord[];
}): ProjectOverviewMetrics {
  const {
    project,
    allProjects,
    browserBackups = [],
    browserCorruptCount = 0,
    r2Enabled = false,
    r2Receipts = [],
    recentActivity = [],
  } = params;

  const sections = manuscriptSections(project);
  let estimatedWordCount = 0;
  let chapterCount = 0;
  let sceneCount = 0;
  for (const sec of sections) {
    if (sec.kind === 'chapter') chapterCount += 1;
    else sceneCount += 1;
    estimatedWordCount += countMultilingualWords(sec.text || '');
  }

  const narrative = project.narrative;
  const entities = project.snapshot.entities ?? [];
  const characterCount = entities.filter((e) => e.category === 'character').length;
  const locks = narrative?.creativeLocks ?? [];
  const hardLockCount = locks.filter((l) => l.hardness === 'hard-structural').length;
  const softLockCount = locks.filter((l) => l.hardness === 'soft-advisory').length;

  const issues = narrative?.issues ?? [];
  const openReviewIssueCount = issues.filter(
    (i) => i.disposition === 'open' || i.disposition === 'needs-clarification' || i.disposition === 'proposed-fix'
  ).length;
  const resolvedReviewIssueCount = issues.filter((i) => i.disposition === 'resolved').length;

  const threads = narrative?.narrativeThreads ?? [];
  const openThreadCount = threads.filter((t) => t.status === 'open' || t.status === 'escalated').length;
  const deliberateMysteryCount = threads.filter((t) => t.status === 'deliberate-mystery').length;

  const savedIdeaCount = (narrative?.creativeIdeas ?? []).filter(
    (idea) => idea.status !== 'dismissed'
  ).length;
  const activeCreativeSessionCount = (narrative?.creativeSessions ?? []).filter(
    (s) => s.status === 'active'
  ).length;
  const developmentSessionCount = (narrative?.developmentSessions ?? []).length;
  const activeSandboxCount = (narrative?.storyLabSandboxes ?? []).filter(
    (s) => s.status === 'active'
  ).length;
  const pendingProposalCount = (narrative?.unifiedProposals ?? []).filter(
    (p) => p.status === 'draft' || p.status === 'ready'
  ).length;

  const childAlternativeCount = allProjects.filter(
    (p) => p.id !== project.id && p.narrative?.alternativeLineage?.parentProjectId === project.id
  ).length;

  const lineage = narrative?.alternativeLineage;
  const parentExists = lineage?.parentProjectId
    ? allProjects.some((p) => p.id === lineage.parentProjectId)
    : false;

  const sources = narrative?.sources ?? [];
  const retainedOriginalSourceCount = sources.filter(
    (s) => s.retention === 'original-and-extracted' && Boolean(s.originalBytesBase64)
  ).length;
  const extractedOnlySourceCount = sources.length - retainedOriginalSourceCount;

  const latestBrowser = [...browserBackups].sort((a, b) => b.revision - a.revision || b.createdAt - a.createdAt)[0];
  const projectR2Receipts = r2Receipts
    .filter((r) => r.projectId === project.id && r.status !== 'deleted' && r.status !== 'failed')
    .sort((a, b) => b.revision - a.revision || b.createdAt - a.createdAt);
  const latestR2 = projectR2Receipts[0];
  const latestR2Verified = projectR2Receipts.find((r) => typeof r.lastVerifiedDownloadAt === 'number');

  const latestBackedUpRevision = Math.max(
    latestBrowser?.revision ?? 0,
    latestR2?.revision ?? 0
  );
  const revisionsAheadOfAnyBackup =
    latestBackedUpRevision > 0 ? Math.max(0, project.revision - latestBackedUpRevision) : null;

  return {
    projectId: project.id,
    projectName: project.name,
    isSampleProject: isSampleStoryProject(project),
    isAlternativeBranch: Boolean(lineage?.parentProjectId),
    parentProjectName: lineage?.parentProjectName ?? null,
    parentProjectId: lineage?.parentProjectId ?? null,
    parentDeleted: Boolean(lineage?.parentProjectId && !parentExists),
    revision: project.revision,
    persistedRevision: project.persistedRevision ?? null,
    isDurablySaved: project.persistedRevision === project.revision,
    updatedAt: project.updatedAt,
    estimatedWordCount,
    wordCountMethodologyNote: 'Unicode token word estimate across canonical manuscript sections.',
    chapterCount,
    sceneCount,
    sectionCount: sections.length,
    entityCount: entities.length,
    characterCount,
    relationshipCount: project.snapshot.relationships.length,
    hardLockCount,
    softLockCount,
    pendingDecisionCount: (project.snapshot.decisions ?? []).length,
    openReviewIssueCount,
    resolvedReviewIssueCount,
    openThreadCount,
    deliberateMysteryCount,
    savedIdeaCount,
    activeCreativeSessionCount,
    developmentSessionCount,
    activeSandboxCount,
    pendingProposalCount,
    childAlternativeCount,
    retainedOriginalSourceCount,
    extractedOnlySourceCount,
    backupStatus: {
      browserVerifiedCount: browserBackups.length,
      browserCorruptCount,
      latestBrowserBackupRevision: latestBrowser?.revision ?? null,
      latestBrowserBackupAt: latestBrowser?.createdAt ?? null,
      r2Enabled,
      r2SnapshotCount: projectR2Receipts.length,
      latestR2Revision: latestR2?.revision ?? null,
      latestR2VerifiedDownloadAt: latestR2Verified?.lastVerifiedDownloadAt ?? null,
      revisionsAheadOfAnyBackup,
      hasVerifiedBackupForCurrentRevision:
        (latestBrowser?.revision ?? 0) >= project.revision ||
        (latestR2?.revision ?? 0) >= project.revision,
    },
    recentActivity: recentActivity.filter((a) => a.projectId === project.id).slice(0, 8),
  };
}

export function filterAndSortProjectLibrary(params: {
  projects: readonly CreativeProject[];
  activeProjectId: string;
  query?: string;
  filter?: ProjectLibraryFilter;
  sort?: ProjectLibrarySort;
}): CreativeProject[] {
  const { projects, activeProjectId, query = '', filter = 'all', sort = 'updated' } = params;
  const q = query.trim().toLocaleLowerCase();

  const filtered = projects.filter((proj) => {
    const isAlt = Boolean(proj.narrative?.alternativeLineage?.parentProjectId);
    const isSample = isSampleStoryProject(proj);
    if (filter === 'main' && (isAlt || isSample)) return false;
    if (filter === 'alternatives' && !isAlt) return false;
    if (filter === 'sample' && !isSample) return false;
    if (!q) return true;
    const haystack = [
      proj.name,
      proj.snapshot.storyBible?.genre?.value ?? '',
      proj.narrative?.alternativeLineage?.parentProjectName ?? '',
    ]
      .join(' ')
      .toLocaleLowerCase();
    return haystack.includes(q);
  });

  return [...filtered].sort((a, b) => {
    if (a.id === activeProjectId && b.id !== activeProjectId) return -1;
    if (b.id === activeProjectId && a.id !== activeProjectId) return 1;
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'revision') return b.revision - a.revision || b.updatedAt - a.updatedAt;
    return b.updatedAt - a.updatedAt || a.name.localeCompare(b.name);
  });
}

export function deriveProjectLibraryUiState(params: {
  hydrationGate: 'pending' | 'ready' | 'unavailable' | 'blocked-read-error';
  projectCount: number;
  hasStorageAlert?: boolean;
  r2OfflineOrError?: boolean;
  corruptBackupCount?: number;
  activeProjectStaleBackup?: boolean;
  hasUnsavedActiveChanges?: boolean;
}): ProjectLibraryUiState {
  if (params.hydrationGate === 'pending') return 'loading';
  if (params.hydrationGate === 'blocked-read-error' || params.hasStorageAlert) return 'error';
  if (params.projectCount === 0) return 'empty';
  if (
    params.r2OfflineOrError ||
    params.hydrationGate === 'unavailable' ||
    (params.corruptBackupCount ?? 0) > 0
  ) {
    return 'partial';
  }
  if (params.activeProjectStaleBackup || params.hasUnsavedActiveChanges) return 'stale';
  return 'ready';
}
