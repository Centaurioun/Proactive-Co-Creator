/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { CreativeProject } from '../../shared/types';
import { listBackups, type ProjectBackup } from '../../lib/narrative/recovery';
import { listBrowserBackupsWithDiagnostics } from '../../lib/narrative/recovery/fullFidelityRecovery';
import type { ArchiveRestoreSequenceResult } from '../../lib/narrative/recovery/allProjectsArchive';
import { runGuardedBackupOperation } from './hub/backupOperations';
import { ProjectLibrarySection } from './hub/ProjectLibrarySection';
import { ExportAndArchiveSection } from './hub/ExportAndArchiveSection';
import { BrowserBackupsSection } from './hub/BrowserBackupsSection';
import { RecoveryAssistantSection } from './hub/RecoveryAssistantSection';
import { EncryptedAndR2BackupSection } from './hub/EncryptedAndR2BackupSection';
import type { OperationReportPayload, ProjectActivityPayload } from '../../lib/controller/useOperationActivity';
import type { HydrationWriteGate } from '../../lib/controller/projectListSync';
import type { UnifiedProposal } from '../../shared/unifiedProposalTypes';
import type { WorkspaceMode } from '../../lib/workspacePreference';
import {
  DEFAULT_READER_PERSPECTIVE_STATE,
  type ReaderPerspectiveState,
} from '../../lib/narrative/readerScope';
import { StoryMultiversePanel } from '../storyLab/StoryMultiversePanel';
import {
  ATELIER_BTN_QUIET,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
} from '../ui/AtelierPrimitives';

interface Props {
  project: CreativeProject;
  savedProjects: CreativeProject[];
  openProjects: () => void;
  openExport: () => void;
  openImport: () => void;
  restore: (payload: string, replace?: boolean) => Promise<{ ok: boolean; error?: string }>;
  onRestoreVerifiedProjectCopy?: (
    restoredProject: CreativeProject,
    label: string
  ) => Promise<{ ok: boolean; error?: string }>;
  restoreArchiveProjects?: (projects: CreativeProject[]) => Promise<ArchiveRestoreSequenceResult<CreativeProject>>;
  downloadBackup: (backup: ProjectBackup) => void;
  onExportManuscriptDocx?: () => void;
  onExportManuscriptText?: () => void;
  onExportStoryBible?: () => void;
  onExportPrompt?: () => void;
  onExportIssuesAudit?: () => void;
  onDownloadAllProjectsArchive?: (filename: string, bytes: Uint8Array) => void;
  autoBackupEnabled?: boolean;
  onToggleAutoBackup?: (enabled: boolean) => void;
  onResumeWorkspace?: () => void;
  onOpenProject?: (projectId: string) => void;
  onJumpToWorkspaceMode?: (mode: WorkspaceMode) => void;
  onCreateNewProject?: (
    name: string,
    initialPrompt: string,
    options?: { includeStarterExcerpt?: boolean }
  ) => Promise<boolean>;
  onExploreSaltLedgerSample?: () => Promise<{ ok: boolean; error?: string; projectName?: string }>;
  onReportOperation?: (op: OperationReportPayload) => void;
  onRecordActivity?: (activity: ProjectActivityPayload) => void;
  historyContent?: ReactNode;
  hydrationGate?: HydrationWriteGate;
  hasStorageAlert?: boolean;
  onExportJsonBackup?: () => void;
  onOpenReviewSync?: () => void;
  initialHubView?: 'projects' | 'multiverse' | 'recovery' | 'history';
  readerPerspectiveState?: ReaderPerspectiveState;
  onExitReaderMode?: () => void;
  onCreateBlankAlternative?: (
    sourceProject: CreativeProject,
    newName: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    alternativeProjectName?: string;
    alternativeProjectId?: string;
  }>;
  onStageTransferProposalForTarget?: (
    targetProject: CreativeProject,
    proposal: UnifiedProposal
  ) => void;
}

export default function ProjectHub({
  project,
  savedProjects,
  openProjects,
  openExport,
  openImport,
  restore,
  onRestoreVerifiedProjectCopy,
  restoreArchiveProjects,
  downloadBackup,
  onExportManuscriptDocx,
  onExportManuscriptText,
  onExportStoryBible,
  onExportPrompt,
  onExportIssuesAudit,
  onDownloadAllProjectsArchive,
  autoBackupEnabled = false,
  onToggleAutoBackup,
  onResumeWorkspace,
  onOpenProject,
  onJumpToWorkspaceMode,
  onCreateNewProject,
  onExploreSaltLedgerSample,
  onReportOperation,
  onRecordActivity,
  historyContent,
  hydrationGate,
  hasStorageAlert,
  onExportJsonBackup,
  onOpenReviewSync,
  initialHubView = 'projects',
  readerPerspectiveState = DEFAULT_READER_PERSPECTIVE_STATE,
  onExitReaderMode,
  onCreateBlankAlternative,
  onStageTransferProposalForTarget,
}: Props) {
  const [backups, setBackups] = useState<ProjectBackup[]>([]);
  const [corruptBackupCount, setCorruptBackupCount] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [retentionEnabled, setRetentionEnabled] = useState(false);
  const [maxBackups, setMaxBackups] = useState(5);
  const [activeHubView, setActiveHubView] = useState<
    'projects' | 'multiverse' | 'recovery' | 'history'
  >(initialHubView);
  const readerMode = readerPerspectiveState.mode === 'reader';

  const mountedRef = useRef(true);
  const activeProjectIdRef = useRef(project.id);
  const busyRef = useRef(busy);

  useLayoutEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    activeProjectIdRef.current = project.id;
    let cancelled = false;
    void listBrowserBackupsWithDiagnostics(project.id).then(
      (diag) => {
        if (!cancelled && mountedRef.current) {
          setBackups(diag.verified as ProjectBackup[]);
          setCorruptBackupCount(diag.corrupt.length);
        }
      },
      () => {
        if (!cancelled && mountedRef.current) setMessage('Browser backups could not be read.');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [project.id]);

  const isCurrentTarget = useCallback(
    (id: string) => mountedRef.current && activeProjectIdRef.current === id,
    []
  );

  const perform = useCallback(
    (operation: () => Promise<string>) =>
      runGuardedBackupOperation({
        projectId: project.id,
        isBusy: () => busyRef.current,
        setBusy: (next) => {
          busyRef.current = next;
          if (mountedRef.current) setBusy(next);
        },
        setMessage: (next) => {
          if (mountedRef.current) setMessage(next);
        },
        isCurrentTarget,
        listProjectBackups: listBackups,
        setBackups: (records) => {
          if (mountedRef.current) setBackups(records);
        },
        operation,
      }),
    [project.id, isCurrentTarget]
  );

  return (
    <main className="min-h-0 flex-1 overflow-auto bg-pcc-canvas p-4 text-pcc-ink dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {!readerMode && <nav aria-label="Project workspace sections" className="border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
          <div className={ATELIER_SEGMENT_GROUP}>
            {([
              ['projects', 'Projects'],
              ['multiverse', 'Story Multiverse & Transfer'],
              ['recovery', 'Backup & export'],
              ...(!readerMode ? [['history', 'Revision history'] as const] : []),
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-testid={`hub-tab-${id}`}
                aria-current={activeHubView === id ? 'page' : undefined}
                onClick={() => setActiveHubView(id)}
                className={ATELIER_SEGMENT_TAB(activeHubView === id)}
              >
                {label}
              </button>
            ))}
          </div>
        </nav>}

        {readerMode && (
          <section aria-label="Reader perspective" className="rounded-xl border border-pcc-line p-5 text-sm text-pcc-secondary dark:border-pcc-dark-line dark:text-pcc-dark-secondary">
            Project details are available in Author Perspective.
          </section>
        )}

        {!readerMode && activeHubView === 'projects' && (
          <ProjectLibrarySection
            project={project}
            savedProjects={savedProjects}
            backups={backups}
            corruptBackupCount={corruptBackupCount}
            hydrationGate={hydrationGate}
            hasStorageAlert={hasStorageAlert}
            readerPerspectiveState={readerPerspectiveState}
            onExitReaderMode={onExitReaderMode}
            openProjects={openProjects}
            openImport={openImport}
            onResumeWorkspace={onResumeWorkspace}
            onOpenProject={onOpenProject}
            onJumpToWorkspaceMode={onJumpToWorkspaceMode}
            onOpenRecoveryTab={() => setActiveHubView('recovery')}
            onCreateNewProject={onCreateNewProject}
            onExploreSaltLedgerSample={onExploreSaltLedgerSample}
          />
        )}

        {!readerMode && activeHubView === 'multiverse' && (
          <StoryMultiversePanel
            projects={savedProjects}
            activeProjectId={project.id}
            readerPerspectiveState={readerPerspectiveState}
            onExitReaderMode={() => onExitReaderMode?.()}
            onOpenProject={(id) => onOpenProject?.(id)}
            onCreateBlankAlternative={
              onCreateBlankAlternative ??
              (async () => ({
                ok: false,
                error: 'Alternative Project creation handler is not connected.',
              }))
            }
            onStageTransferProposalForTarget={(target, proposal) =>
              onStageTransferProposalForTarget?.(target, proposal)
            }
          />
        )}

        {activeHubView === 'recovery' && !readerMode && (
          <>
            <RecoveryAssistantSection
              project={project}
              backupCount={backups.length}
              hydrationGate={hydrationGate}
              hasStorageAlert={hasStorageAlert}
              readerPerspectiveState={readerPerspectiveState}
              onExitReaderMode={onExitReaderMode}
              onExportJsonBackup={onExportJsonBackup}
              onOpenReviewSync={onOpenReviewSync}
              onRestoreBackupPayload={restore}
              onAfterBackupOrRestore={(summary) => onRecordActivity?.({ projectId: project.id, revision: project.revision, summary })}
            />
            <EncryptedAndR2BackupSection
              project={project}
              readerPerspectiveState={readerPerspectiveState}
              onExitReaderMode={onExitReaderMode}
              onRestoreVerifiedProjectCopy={onRestoreVerifiedProjectCopy}
              onReportOperation={onReportOperation}
              onRecordActivity={onRecordActivity}
            />
            <ExportAndArchiveSection
              projectId={project.id}
              savedProjects={savedProjects}
              busy={busy}
              setBusy={(next) => {
                if (mountedRef.current) setBusy(next);
              }}
              setMessage={(next) => {
                if (mountedRef.current) setMessage(next);
              }}
              isCurrentTarget={isCurrentTarget}
              retentionEnabled={retentionEnabled}
              maxBackups={maxBackups}
              autoBackupEnabled={autoBackupEnabled}
              openExport={openExport}
              restoreArchiveProjects={restoreArchiveProjects}
              onExportManuscriptDocx={onExportManuscriptDocx}
              onExportManuscriptText={onExportManuscriptText}
              onExportStoryBible={onExportStoryBible}
              onExportPrompt={onExportPrompt}
              onExportIssuesAudit={onExportIssuesAudit}
              onDownloadAllProjectsArchive={onDownloadAllProjectsArchive}
            />
            <BrowserBackupsSection
              project={project}
              savedProjects={savedProjects}
              backups={backups}
              busy={busy}
              setBusy={(next) => {
                if (mountedRef.current) setBusy(next);
              }}
              message={message}
              retentionEnabled={retentionEnabled}
              setRetentionEnabled={setRetentionEnabled}
              maxBackups={maxBackups}
              setMaxBackups={setMaxBackups}
              autoBackupEnabled={autoBackupEnabled}
              onToggleAutoBackup={onToggleAutoBackup}
              isCurrentTarget={isCurrentTarget}
              perform={perform}
              restore={restore}
              downloadBackup={downloadBackup}
            />
          </>
        )}

        {activeHubView === 'history' && !readerMode && (
          <section aria-label="Revision history" className="min-w-0">
            {historyContent ?? (
              <div className="pcc-reference-surface rounded-xl border-dashed p-5 text-sm text-pcc-secondary dark:text-pcc-dark-secondary">
                The full-width revision view is not connected here yet. Open revision history from the plan workspace.
                <button
                  type="button"
                  className={`${ATELIER_BTN_QUIET} ml-2 font-semibold text-pcc-action underline dark:text-pcc-dark-action`}
                  onClick={openProjects}
                >
                  Open plan workspace
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
