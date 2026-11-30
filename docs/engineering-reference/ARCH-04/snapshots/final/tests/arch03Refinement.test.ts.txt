/**
 * PCC-ARCH-03 & PCC-ARCH-03-R1 regression, adversarial, and characterization tests (TDD RED -> GREEN).
 * Covers GAPP-A01, GAPP-A06, GAPP-A08, GAPP-A10, ARCH03-R01..R05, cross-cutting omissions,
 * paired-fixture indistinguishability, async race download spies, and Author negative controls.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorldCanvasHost } from '../components/world/WorldCanvasHost.tsx';
import { EpistemicMatrixWorkspaceV5 } from '../components/world/EpistemicMatrixWorkspaceV5.tsx';
import {
  buildCommandPaletteItems,
  CommandPaletteModal,
  filterCommandPaletteItems,
} from '../components/workspace/CommandPaletteModal.tsx';
import { ResumeWorkBanner } from '../components/workspace/WorkspaceNavBar.tsx';
import StorageAlertBanner from '../components/workspace/StorageAlertBanner.tsx';
import WorkspaceBottomBar from '../components/WorkspaceBottomBar.tsx';
import {
  createCanonicalPlanHandlers,
  resolveWorkspaceUndoRedoShortcut,
} from '../lib/controller/useCanonicalPlanHandlers.ts';
import { createUndoRedoState, type UndoRedoState } from '../lib/historyEngine.ts';
import { buildEpistemicMatrixProjection } from '../lib/narrative/intelligence/epistemicMatrix.ts';
import { createSaltLedgerSampleProject } from '../lib/narrative/sample/saltLedgerSample.ts';
import { manuscriptSections } from '../lib/narrative/manuscriptModel.ts';
import {
  buildReaderScopedProjection,
  DEFAULT_READER_PERSPECTIVE_STATE,
} from '../lib/narrative/readerScope.ts';
import { projectRelationships } from '../lib/narrative/projections/relationshipProjection.ts';
import {
  buildContentExportEntries,
  createProjectExportHandlers,
} from '../lib/workspace/projectExports.ts';
import {
  scopeResumeBreadcrumbForReader,
  type WorkspaceMode,
  type WorkspaceResumeBreadcrumb,
} from '../lib/workspacePreference.ts';
import type { ConsistencyIssue, CreativeProject } from '../shared/types.ts';

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('PCC-ARCH-03 cross-file architecture regressions', () => {
  it('GAPP-A01: WorldCanvasHost withholds raw originalIdea and unfiltered consistencyIssues from BeliefGraph in Reader mode', async () => {
    const worldCanvasSource = await readFile(
      new URL('../components/world/WorldCanvasHost.tsx', import.meta.url),
      'utf8'
    );
    const appSource = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');

    assert.match(
      worldCanvasSource,
      /currentPrompt=\{readerProjection\.isReaderScoped \? '' : snapshot\.originalIdea\}/
    );
    assert.match(
      worldCanvasSource,
      /consistencyIssues=\{readerProjection\.isReaderScoped \? \[\] : consistencyIssues\}/
    );

    const hostStart = appSource.indexOf('<WorldCanvasHost');
    const hostEnd = appSource.indexOf('/>', hostStart);
    const hostJsx = appSource.slice(hostStart, hostEnd);
    assert.match(hostJsx, /consistencyIssues:\s*displayedConsistencyIssues/);

    // Rendered SSR check of WorldCanvasHost story-map mode in Reader vs Author
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const spoilerIssue: ConsistencyIssue = {
      id: 'issue-spoiler-1',
      severity: 'warning',
      category: 'trait_conflict',
      title: 'Spoiler Secret Heir Contradiction',
      description: 'Future chapter secret contradiction',
      affectedEntityIds: [project.snapshot.entities[0]?.id ?? 'ent-1'],
    };
    const withSpoilerIdea: CreativeProject = {
      ...project,
      snapshot: {
        ...project.snapshot,
        originalIdea: 'SECRET_TWIST_IDEA_MARKER',
      },
    };
    const readerProjection = buildReaderScopedProjection(withSpoilerIdea, {
      mode: 'reader',
      readerCutoffSectionId: sections[0].id,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: 50,
      worldTimeFilter: 'all',
    });
    const html = renderToStaticMarkup(
      React.createElement(WorldCanvasHost, {
        view: {
          worldView: 'story-map',
          activeProject: withSpoilerIdea,
          snapshot: withSpoilerIdea.snapshot,
          isGraphLoading: false,
          analysisError: null,
          visibleSelectedEntity: null,
          visibleSelectedRelationship: null,
          consistencyIssues: [spoilerIssue],
          relationshipProjection: projectRelationships(withSpoilerIdea.snapshot),
          readerProjection,
          readerTimelineAllowedSectionIds: new Set(readerProjection.permittedSectionIds),
        },
        commands: {
          onSelectEntityFromGraph: () => {},
          onSelectRelationshipFromGraph: () => {},
          onRelationshipChange: () => {},
          onAttributeChange: () => {},
          onOpenChecks: () => {},
          onSelectEntityFromMindMap: () => {},
          onInspectStoryField: () => {},
          onJumpToSection: () => {},
          onSendMindMapNodeToStudio: () => {},
          onSaveCreativeData: () => true,
        },
      })
    );
    assert.doesNotMatch(html, /SECRET_TWIST_IDEA_MARKER|Spoiler Secret Heir Contradiction/);
  });

  it('GAPP-A01 / Cluster E: EpistemicMatrixWorkspaceV5 conceals exact hidden assertion count in Reader mode', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const futureSection = sections.at(-1)!;
    const withAssertions = {
      ...project,
      narrative: {
        ...project.narrative!,
        epistemicAssertions: [
          {
            id: 'ep-future-1',
            holderId: 'reader',
            holderName: 'Reader',
            claimKey: 'secret_heir',
            claimLabel: 'Secret Heir Reveal',
            claimText: 'The heir is hidden in chapter final.',
            state: 'knows' as const,
            asOfSectionId: futureSection.id,
            asOfPresentationOrder: sections.length,
            sectionId: futureSection.id,
            confirmedByAuthor: true,
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'ep-future-2',
            holderId: 'reader',
            holderName: 'Reader',
            claimKey: 'betrayal_plot',
            claimLabel: 'Betrayal Plot',
            claimText: 'The captain betrays the crew.',
            state: 'knows' as const,
            asOfSectionId: futureSection.id,
            asOfPresentationOrder: sections.length,
            sectionId: futureSection.id,
            confirmedByAuthor: true,
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    } as CreativeProject;

    const readerHtml = renderToStaticMarkup(
      React.createElement(EpistemicMatrixWorkspaceV5, {
        project: withAssertions,
        readerCutoffOrder: 1,
        readerCutoffCharOffset: null,
        readOnly: true,
      })
    );
    assert.match(readerHtml, /data-testid="epistemic-hidden-count"/);
    assert.doesNotMatch(readerHtml, /2 post-cutoff assertion/);
    assert.doesNotMatch(readerHtml, /Secret Heir Reveal|Betrayal Plot/);
  });

  it('GAPP-A10: scopeResumeBreadcrumbForReader blocks forbidden targets and scrubs raw author labels in Reader mode (with Author negative control)', () => {
    const forbiddenSectionCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'write',
      label: 'Write · Chapter 9: The Secret Killer',
      sectionId: 'sec-future-9',
      timestamp: 100,
    };
    const permittedSectionCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'write',
      label: 'Write · Chapter 1 (Author Spoiler Note)',
      sectionId: 'sec-1',
      timestamp: 100,
    };
    const forbiddenModeCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'projects',
      label: 'Projects',
      timestamp: 100,
    };

    const readerScope = {
      isReaderScoped: true,
      isWorldTimeFiltered: false,
      permittedSectionIds: new Set(['sec-1']),
      permittedEntityIds: new Set(['ent-1']),
      permittedSessionIds: new Set<string>(),
    };

    assert.equal(scopeResumeBreadcrumbForReader(forbiddenSectionCrumb, readerScope), null);
    assert.equal(scopeResumeBreadcrumbForReader(forbiddenModeCrumb, readerScope), null);

    const scrubbed = scopeResumeBreadcrumbForReader(permittedSectionCrumb, readerScope);
    assert.ok(scrubbed);
    assert.equal(scrubbed.sectionId, 'sec-1');
    assert.doesNotMatch(scrubbed.label, /Author Spoiler Note/);

    const hiddenBannerHtml = renderToStaticMarkup(
      React.createElement(ResumeWorkBanner, {
        workspaceMode: 'world',
        resumeBreadcrumb: scopeResumeBreadcrumbForReader(forbiddenSectionCrumb, readerScope),
        dismissed: false,
        onResume: () => {},
        onDismiss: () => {},
      })
    );
    assert.equal(hiddenBannerHtml, '');

    const authorScope = {
      isReaderScoped: false,
      isWorldTimeFiltered: false,
      permittedSectionIds: new Set(['sec-1']),
      permittedEntityIds: new Set(['ent-1']),
    };
    assert.deepEqual(
      scopeResumeBreadcrumbForReader(forbiddenSectionCrumb, authorScope),
      forbiddenSectionCrumb
    );
  });

  it('GAPP-A08: createProjectExportHandlers blocks exports synchronously and across delayed async perspective/project switches', async () => {
    const project = await createSaltLedgerSampleProject();
    const entries = buildContentExportEntries(project);
    const errors: string[] = [];
    let blockedCount = 0;
    const allowed = false;

    const syncHandlers = createProjectExportHandlers({
      project,
      contentExports: entries,
      onError: (msg: string) => errors.push(msg),
      canExport: () => allowed,
      onBlocked: () => {
        blockedCount += 1;
      },
    });

    syncHandlers.exportContent('story-bible:md');
    await syncHandlers.exportContentBundle(['story-bible:md']);
    assert.equal(blockedCount, 2);
    assert.deepEqual(errors, []);

    let checks = 0;
    let asyncBlocked = 0;
    const asyncErrors: string[] = [];
    const delayedHandlers = createProjectExportHandlers({
      project,
      contentExports: entries,
      onError: (msg: string) => {
        asyncErrors.push(msg);
      },
      canExport: () => {
        checks += 1;
        return checks === 1;
      },
      onBlocked: () => {
        asyncBlocked += 1;
      },
    });

    await delayedHandlers.exportContentBundle(['story-bible:md']);
    assert.equal(asyncBlocked, 1);
    assert.deepEqual(asyncErrors, []);
  });

  it('GAPP-A06: CommandPaletteModal omits author-only commands in Reader mode and keeps them in Author mode', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const readerProjection = buildReaderScopedProjection(project, {
      mode: 'reader',
      readerCutoffSectionId: sections[0].id,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: null,
      worldTimeFilter: 'all',
    });
    const authorProjection = buildReaderScopedProjection(project, DEFAULT_READER_PERSPECTIVE_STATE);

    const commonProps = {
      isOpen: true,
      onClose: () => {},
      project,
      onNavigateWorkspace: () => {},
      onJumpToSection: () => {},
      onInspectEntity: () => {},
      onOpenCreativeSession: () => {},
      onOpenCompanion: () => {},
      onOpenSearch: () => {},
      onOpenContextInspector: () => {},
      onOpenProposalsLocks: () => {},
      onOpenStudioSubView: () => {},
      onOpenMultiverse: () => {},
      onApplyWorkspacePreset: () => {},
    };

    const readerHtml = renderToStaticMarkup(
      React.createElement(CommandPaletteModal, {
        ...commonProps,
        readerProjection,
      })
    );
    for (const forbiddenId of [
      'command-item-nav-projects',
      'command-item-act-inspector',
      'command-item-act-e3',
      'command-item-wp05-multiverse',
      'command-item-wp05-companion-alt-compare',
    ]) {
      assert.equal(readerHtml.includes(forbiddenId), false, `${forbiddenId} must be hidden in Reader mode`);
    }

    const authorHtml = renderToStaticMarkup(
      React.createElement(CommandPaletteModal, {
        ...commonProps,
        readerProjection: authorProjection,
      })
    );
    assert.equal(authorHtml.includes('command-item-nav-projects'), true);
    assert.equal(authorHtml.includes('command-item-act-inspector'), true);
    assert.equal(authorHtml.includes('command-item-act-e3'), true);
  });

  it('GAPP-A06 / GAPP-A08: App.tsx gates ReviewDiffModal, StorageAlertBanner/NarrativeReview exports, and Studio save-before-navigate', async () => {
    const appSource = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');

    const reviewModalStart = appSource.indexOf('<ReviewDiffModal');
    const reviewModalEnd = appSource.indexOf('/>', reviewModalStart);
    const reviewModalJsx = appSource.slice(reviewModalStart, reviewModalEnd);
    assert.match(reviewModalJsx, /isOpen=\{isReviewModalOpen && !readerProjection\.isReaderScoped\}/);
    assert.match(reviewModalJsx, /consistencyIssues=\{displayedConsistencyIssues\}/);

    const storageStart = appSource.indexOf('<StorageAlertBanner');
    const storageEnd = appSource.indexOf('/>', storageStart);
    const storageJsx = appSource.slice(storageStart, storageEnd);
    assert.match(storageJsx, /onExportBackupJson=\{\(\) =>\s*guardProjectExport/);

    const nrStart = appSource.indexOf('<NarrativeReview');
    const nrEnd = appSource.indexOf('/>', nrStart);
    const nrJsx = appSource.slice(nrStart, nrEnd);
    assert.match(nrJsx, /exportReport=\{\(format\) =>\s*guardProjectExport/);

    assert.match(
      appSource,
      /if \(!handleSaveCreativeData\(\{ creativeSessions: \[session, \.\.\.existing\] \}\)\) return;/
    );
  });
});

describe('PCC-ARCH-03-R1 adversarial safety closure regressions', () => {
  it('R1-WP01 (ARCH03-R01): scopeResumeBreadcrumbForReader fails closed on omitted permittedSessionIds, sandboxId, author-only fields, and invalid modes', async () => {
    const sessionCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'studio',
      label: 'Studio · Secret Finale Session',
      sessionId: 'sess-secret-1',
      timestamp: 100,
    };
    const sandboxCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'studio',
      label: 'Story Lab Sandbox',
      sandboxId: 'sandbox-1',
      timestamp: 100,
    };
    const proposalCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'review',
      label: 'Pending Proposal',
      pendingProposalId: 'prop-1',
      timestamp: 100,
    };
    const invalidModeCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'corrupted-mode' as WorkspaceMode,
      label: 'Invalid',
      timestamp: 100,
    };
    const unsafeCompanionCrumb: WorkspaceResumeBreadcrumb = {
      projectId: 'p1',
      mode: 'write',
      label: 'Write · Chapter 1',
      sectionId: 'sec-1',
      companionKind: 'alternative-compare',
      companionTargetId: 'alt-proj-2',
      timestamp: 100,
    };

    // Omitting permittedSessionIds MUST fail closed in Reader mode
    const scopeWithoutSessions = {
      isReaderScoped: true,
      isWorldTimeFiltered: false,
      permittedSectionIds: new Set(['sec-1']),
      permittedEntityIds: new Set(['ent-1']),
    };
    assert.equal(scopeResumeBreadcrumbForReader(sessionCrumb, scopeWithoutSessions), null);
    assert.equal(scopeResumeBreadcrumbForReader(sandboxCrumb, scopeWithoutSessions), null);
    assert.equal(scopeResumeBreadcrumbForReader(proposalCrumb, scopeWithoutSessions), null);
    assert.equal(scopeResumeBreadcrumbForReader(invalidModeCrumb, scopeWithoutSessions), null);

    // Unsafe companionKind is stripped cleanly rather than leaking author-only companion targets
    const safeCompanionResult = scopeResumeBreadcrumbForReader(
      unsafeCompanionCrumb,
      scopeWithoutSessions
    );
    assert.ok(safeCompanionResult);
    assert.equal(safeCompanionResult.companionKind, undefined);
    assert.equal(safeCompanionResult.companionTargetId, undefined);

    // Permitted session succeeds when explicitly in permittedSessionIds
    const scopeWithPermittedSession = {
      ...scopeWithoutSessions,
      permittedSessionIds: new Set(['sess-secret-1']),
    };
    const allowedSession = scopeResumeBreadcrumbForReader(sessionCrumb, scopeWithPermittedSession);
    assert.ok(allowedSession);
    assert.equal(allowedSession.sessionId, 'sess-secret-1');
    assert.doesNotMatch(allowedSession.label, /Secret Finale Session/);

    // App.tsx consolidates resume callback and passes permittedSessionIds live
    const appSource = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');
    assert.match(appSource, /const handleResumeWork = useCallback/);
    assert.match(appSource, /onResumeWork=\{\(\) => handleResumeWork\(false\)\}/);
    assert.match(appSource, /onResume=\{\(\) => handleResumeWork\(true\)\}/);
  });

  it('R1-WP02 (ARCH03-R02): controlled async export gates + download spies block mid-flight Reader/project switches and gate StorageAlertBanner/ProjectHub', async () => {
    const project = await createSaltLedgerSampleProject();
    const downloads: Array<{ kind: 'text' | 'binary'; filename: string }> = [];
    const errors: string[] = [];
    let blockedCount = 0;
    let allowed = true;

    const contentGate = createDeferred<{
      projectContentExport: (p: CreativeProject, sel: unknown) => {
        name: string;
        text: string;
        mediaType: string;
      };
    }>();
    const docxGate = createDeferred<{
      buildDeterministicExportFilename: () => string;
      buildManuscriptDocxBytes: () => Uint8Array;
    }>();
    const bundleGate = createDeferred<{
      projectContentBundle: () => Promise<{ name: string; bytes: Uint8Array }>;
    }>();

    const handlers = createProjectExportHandlers({
      project,
      onError: (msg) => errors.push(msg),
      canExport: () => allowed,
      onBlocked: () => {
        blockedCount += 1;
      },
      sinks: {
        downloadText: (filename) => downloads.push({ kind: 'text', filename }),
        downloadBinary: (filename) => downloads.push({ kind: 'binary', filename }),
      },
      loaders: {
        loadContentExport: () => contentGate.promise as never,
        loadDocxExport: () => docxGate.promise as never,
        loadBundleExporter: () => bundleGate.promise as never,
      },
    });

    // Trigger all async exports while allowed === true
    handlers.exportManuscript();
    handlers.exportManuscriptText();
    handlers.exportManuscriptDocx();
    handlers.exportContent('story-bible:md');
    const bundlePromise = handlers.exportContentBundle(['story-bible:md']);

    // Switch perspective/project mid-flight before async loaders resolve
    allowed = false;

    contentGate.resolve({
      projectContentExport: () => ({
        name: 'leaked.md',
        text: 'SECRET',
        mediaType: 'text/markdown',
      }),
    });
    docxGate.resolve({
      buildDeterministicExportFilename: () => 'leaked.docx',
      buildManuscriptDocxBytes: () => new Uint8Array([1, 2, 3]),
    });
    bundleGate.resolve({
      projectContentBundle: async () => ({
        name: 'leaked.zip',
        bytes: new Uint8Array([4, 5, 6]),
      }),
    });

    await bundlePromise;
    await new Promise((r) => setTimeout(r, 15));

    assert.deepEqual(downloads, [], 'Zero downloads may fire after mid-flight authorization revoke');
    assert.equal(blockedCount, 5, 'Every mid-flight export must report blocked');
    assert.deepEqual(errors, []);

    // Positive Author control: synchronous & async exports succeed when allowed stays true
    const authorDownloads: string[] = [];
    const authorErrors: string[] = [];
    const authorHandlers = createProjectExportHandlers({
      project,
      onError: (msg: string) => {
        authorErrors.push(msg);
      },
      canExport: () => true,
      sinks: {
        downloadText: (filename) => authorDownloads.push(filename),
        downloadBinary: (filename) => authorDownloads.push(filename),
      },
      loaders: {
        loadContentExport: async () =>
          ({
            projectContentExport: () => ({
              name: 'ok.md',
              text: 'OK',
              mediaType: 'text/markdown',
            }),
          }) as never,
      },
    });
    authorHandlers.exportBackupJson('r1-backup');
    authorHandlers.exportContent('story-bible:md');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(authorDownloads.length, 2);

    // StorageAlertBanner must NOT call triggerProjectBackupDownload directly
    const storageBannerSource = await readFile(
      new URL('../components/workspace/StorageAlertBanner.tsx', import.meta.url),
      'utf8'
    );
    assert.equal(storageBannerSource.includes('triggerProjectBackupDownload'), false);

    // StorageAlertBanner hides export buttons when canExport={false} in Reader mode
    const readerAlertHtml = renderToStaticMarkup(
      React.createElement(StorageAlertBanner, {
        storageAlert: {
          type: 'conflict',
          message: 'Conflict detected',
          projectId: project.id,
          conflictingProject: project,
        },
        hydrationGate: 'ready',
        statusNotification: null,
        canExport: false,
        onReloadFromStorage: () => {},
        onForceOverwriteStorage: () => {},
        onExportBackupJson: () => {},
        onExportStoredCopy: () => {},
        onDismissStorageAlert: () => {},
        onDismissStatusNotification: () => {},
      })
    );
    assert.doesNotMatch(readerAlertHtml, /Export Backup JSON|Export Stored Copy/);

    // App.tsx routes ProjectHub & StorageAlertBanner exports through live-ref guardProjectExport
    const appSource = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');
    assert.match(appSource, /guardActionUnderReaderScope\('project-export',\s*readerPerspectiveRef\.current\)/);
    assert.match(appSource, /onExportStoredCopy=\{\(conflictProj\)\s*=>\s*guardProjectExport/);
  });

  it('R1-WP03 (ARCH03-R03): canonical undo/redo/restore mutations are blocked in Reader mode and WorkspaceBottomBar projects safe Reader state', async () => {
    const project = await createSaltLedgerSampleProject();
    const initialUndo = createUndoRedoState(project.snapshot, project.revisions, project.undoHistory);
    // Push one undoable change so past is non-empty
    const modifiedSnap = { ...project.snapshot, originalIdea: 'Modified Idea' };
    const undoWithHistory: UndoRedoState = {
      ...initialUndo,
      past: [
        ...initialUndo.past,
        {
          id: 'hist-past-1',
          snapshot: project.snapshot,
          label: 'SECRET_AUTHOR_UNDO_LABEL',
          timestamp: Date.now(),
        },
      ],
      present: modifiedSnap,
      future: [
        {
          id: 'hist-future-1',
          snapshot: project.snapshot,
          label: 'SECRET_AUTHOR_REDO_LABEL',
          timestamp: Date.now(),
        },
      ],
    };

    let publishCalls = 0;
    let localEditMarks = 0;
    const notifications: Array<string | null> = [];
    let allowMutation = false;

    const handlers = createCanonicalPlanHandlers({
      getActiveProject: () => project,
      getUndoState: () => undoWithHistory,
      publishCurrentProject: () => {
        publishCalls += 1;
      },
      markLocalEdits: () => {
        localEditMarks += 1;
      },
      setStoryBibleErrors: () => {},
      setStatusNotification: (msg) => notifications.push(msg),
      allowNavigation: () => true,
      navigateToPlan: () => {},
      navigateToWriteSection: () => {},
      setSelectedEntityId: () => {},
      setSelectedRelationshipId: () => {},
      setRightPanelTab: () => {},
      setMobileTab: () => {},
      setFocusedStoryBibleField: () => {},
      canMutate: () => allowMutation,
    });

    handlers.handleUndo();
    handlers.handleRedo();
    handlers.handleRestoreRevision(project.revisions[0]?.id ?? 'rev-1');
    handlers.handleSetOriginalIdea('Attempted mutation in Reader mode');
    assert.equal(publishCalls, 0, 'Zero canonical mutations allowed when canMutate() is false');
    assert.equal(localEditMarks, 0);
    assert.ok(notifications.length >= 1);

    // Keyboard shortcut Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z blocked in Reader mode, allowed in Author mode
    assert.equal(
      resolveWorkspaceUndoRedoShortcut({
        key: 'z',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        target: { tagName: 'DIV', isContentEditable: false },
        isDraftOrRestorePending: false,
        canMutate: false,
      }),
      null
    );
    assert.equal(
      resolveWorkspaceUndoRedoShortcut({
        key: 'z',
        metaKey: true,
        ctrlKey: false,
        shiftKey: true,
        target: { tagName: 'DIV', isContentEditable: false },
        isDraftOrRestorePending: false,
        canMutate: false,
      }),
      null
    );
    assert.equal(
      resolveWorkspaceUndoRedoShortcut({
        key: 'z',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        target: { tagName: 'DIV', isContentEditable: false },
        isDraftOrRestorePending: false,
        canMutate: true,
      }),
      'undo'
    );
    assert.equal(
      resolveWorkspaceUndoRedoShortcut({
        key: 'z',
        metaKey: false,
        ctrlKey: true,
        shiftKey: true,
        target: { tagName: 'DIV', isContentEditable: false },
        isDraftOrRestorePending: false,
        canMutate: true,
      }),
      'redo'
    );

    // Positive Author control
    allowMutation = true;
    handlers.handleUndo();
    assert.equal(publishCalls, 1, 'Author mode undo must publish normally');

    // WorkspaceBottomBar Reader safe projection hides author labels/counts/revision without mutating history
    const readerBarHtml = renderToStaticMarkup(
      React.createElement(WorkspaceBottomBar, {
        readerMode: true,
        pendingDecisionCount: 5,
        canUndo: true,
        canRedo: true,
        undoLabel: 'SECRET_AUTHOR_UNDO_LABEL',
        redoLabel: 'SECRET_AUTHOR_REDO_LABEL',
        onUndo: () => {},
        onRedo: () => {},
        onAcceptAllPending: () => {},
        onReviewChanges: () => {},
        mode: 'story',
        onModeChange: () => {},
        onGenerate: () => {},
        isGenerating: false,
        showOutputDrawer: false,
        onToggleOutputDrawer: () => {},
        revisionCount: 42,
        isOutdated: true,
      })
    );
    assert.doesNotMatch(
      readerBarHtml,
      /SECRET_AUTHOR_UNDO_LABEL|SECRET_AUTHOR_REDO_LABEL|5 pending|42 revs|Accept All Pending/
    );

    const authorBarHtml = renderToStaticMarkup(
      React.createElement(WorkspaceBottomBar, {
        readerMode: false,
        pendingDecisionCount: 5,
        canUndo: true,
        canRedo: true,
        undoLabel: 'SECRET_AUTHOR_UNDO_LABEL',
        redoLabel: 'SECRET_AUTHOR_REDO_LABEL',
        onUndo: () => {},
        onRedo: () => {},
        onAcceptAllPending: () => {},
        onReviewChanges: () => {},
        mode: 'story',
        onModeChange: () => {},
        onGenerate: () => {},
        isGenerating: false,
        showOutputDrawer: false,
        onToggleOutputDrawer: () => {},
        revisionCount: 42,
        isOutdated: true,
      })
    );
    assert.match(authorBarHtml, /SECRET_AUTHOR_UNDO_LABEL/);
    assert.match(authorBarHtml, /5 pending/);
    assert.match(authorBarHtml, /42 revs/);
    assert.match(authorBarHtml, /Accept All Pending \(5\)/);
  });

  it('R1-WP04 (ARCH03-R04): CommandPaletteModal uses clipped Reader section word counts, hides author-only studio tools, and filters queries safely', async () => {
    const baseProject = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(baseProject);
    const firstSection = sections[0];
    const prefix = 'Three visible words.';

    const makeProjectWithSuffix = (suffix: string): CreativeProject => ({
      ...baseProject,
      narrative: {
        ...baseProject.narrative!,
        sectionVersions: baseProject.narrative!.sectionVersions.map((sv) =>
          sv.section.id === firstSection.id
            ? { ...sv, section: { ...sv.section, text: `${prefix} ${suffix}` } }
            : sv
        ),
      },
    });

    const fixtureA = makeProjectWithSuffix('HIDDEN_FUTURE_TOKEN_ALPHA one two');
    const fixtureB = makeProjectWithSuffix(
      'HIDDEN_FUTURE_TOKEN_BETA one two three four five six seven eight nine ten eleven twelve'
    );

    const readerState = {
      mode: 'reader' as const,
      readerCutoffSectionId: firstSection.id,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: prefix.length,
      worldTimeFilter: 'all' as const,
    };
    const projA = buildReaderScopedProjection(fixtureA, readerState);
    const projB = buildReaderScopedProjection(fixtureB, readerState);

    const noopCallbacks = {
      onNavigateWorkspace: () => {},
      onJumpToSection: () => {},
      onInspectEntity: () => {},
      onOpenCreativeSession: () => {},
      onOpenCompanion: () => {},
      onOpenSearch: () => {},
      onOpenContextInspector: () => {},
      onOpenProposalsLocks: () => {},
      onOpenStudioSubView: () => {},
      onOpenMultiverse: () => {},
      onApplyWorkspacePreset: () => {},
    };

    const itemsA = buildCommandPaletteItems({
      project: fixtureA,
      readerProjection: projA,
      ...noopCallbacks,
    });
    const itemsB = buildCommandPaletteItems({
      project: fixtureB,
      readerProjection: projB,
      ...noopCallbacks,
    });

    const sceneItemA = filterCommandPaletteItems(itemsA, firstSection.title || 'Jump to Scene').find(
      (item) => item.id === `sec-${firstSection.id}`
    );
    const sceneItemB = filterCommandPaletteItems(itemsB, firstSection.title || 'Jump to Scene').find(
      (item) => item.id === `sec-${firstSection.id}`
    );
    assert.ok(sceneItemA && sceneItemB);
    assert.equal(sceneItemA.subtitle, sceneItemB.subtitle, 'Partial cutoff word count must not depend on hidden suffix');
    assert.match(sceneItemA.subtitle, /3 words/);

    // Author-only Studio subviews & presets must be omitted in Reader mode even under explicit search queries
    for (const query of ['Story Lab', 'Toolbelt', 'Compass', 'Preset: Story Lab']) {
      const matches = filterCommandPaletteItems(itemsA, query);
      assert.equal(
        matches.some((m) =>
          ['wp05-story-lab', 'wp05-toolbelt', 'wp05-compass-dna', 'wp05-preset-lab'].includes(m.id)
        ),
        false,
        `Query "${query}" must not surface author-only Studio commands in Reader mode`
      );
    }

    // Positive Author control: full word count and Studio tools ARE available
    const authorProj = buildReaderScopedProjection(fixtureB, DEFAULT_READER_PERSPECTIVE_STATE);
    const authorItems = buildCommandPaletteItems({
      project: fixtureB,
      readerProjection: authorProj,
      ...noopCallbacks,
    });
    const authorScene = filterCommandPaletteItems(authorItems, firstSection.title || 'Jump to Scene').find(
      (item) => item.id === `sec-${firstSection.id}`
    );
    assert.ok(authorScene);
    assert.match(authorScene.subtitle, /16 words/);
    assert.equal(
      filterCommandPaletteItems(authorItems, 'Story Lab').some((m) => m.id === 'wp05-story-lab'),
      true
    );
  });

  it('R1-WP05 (ARCH03-R05): EpistemicMatrixWorkspaceV5 eliminates existence disclosure across 0, 1, and multiple hidden assertions and blocks post-cutoff canon corroboration', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const firstSection = sections[0];
    const futureSection = sections.at(-1)!;

    const permittedAssertion = {
      id: 'ep-early-1',
      holderId: 'reader',
      holderName: 'Reader',
      claimKey: 'harbor_tax',
      claimLabel: 'Harbor Tax Ledger',
      claimText: 'The ledger lists a missing crate.',
      state: 'believes' as const,
      asOfSectionId: firstSection.id,
      asOfPresentationOrder: 1,
      sectionId: firstSection.id,
      contradictsCanonClaimId: 'claim-future-secret',
      confirmedByAuthor: true,
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const makeFutureAssertion = (idx: number) => ({
      id: `ep-future-${idx}`,
      holderId: 'reader',
      holderName: 'Reader',
      claimKey: `future_secret_${idx}`,
      claimLabel: `Future Secret ${idx}`,
      claimText: `Post-cutoff reveal ${idx}`,
      state: 'knows' as const,
      asOfSectionId: futureSection.id,
      asOfPresentationOrder: sections.length,
      sectionId: futureSection.id,
      confirmedByAuthor: true,
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const futureCanonClaim = {
      id: 'claim-future-secret',
      targetId: futureSection.id,
      approval: 'confirmed' as const,
      epistemicKind: 'explicit' as const,
      authoredText: 'SECRET_FUTURE_CANON_TRUTH_REVEAL',
      rationale: 'Revealed only in the final chapter',
      freshness: 'current' as const,
      anchors: [
        {
          sourceId: futureSection.id,
          version: 'v1',
          digest: 'digest-future-1',
          start: 0,
          end: 20,
          excerpt: futureSection.text.slice(0, 20),
        },
      ],
    };

    const withCount = (hiddenCount: number): CreativeProject => ({
      ...project,
      narrative: {
        ...project.narrative!,
        claims: [...(project.narrative?.claims ?? []), futureCanonClaim],
        epistemicAssertions: [
          permittedAssertion,
          ...Array.from({ length: hiddenCount }, (_, i) => makeFutureAssertion(i + 1)),
        ],
      },
    });

    const htmlZero = renderToStaticMarkup(
      React.createElement(EpistemicMatrixWorkspaceV5, {
        project: withCount(0),
        readerCutoffOrder: 1,
        readerCutoffCharOffset: null,
        readOnly: true,
      })
    );
    const htmlOne = renderToStaticMarkup(
      React.createElement(EpistemicMatrixWorkspaceV5, {
        project: withCount(1),
        readerCutoffOrder: 1,
        readerCutoffCharOffset: null,
        readOnly: true,
      })
    );
    const htmlThree = renderToStaticMarkup(
      React.createElement(EpistemicMatrixWorkspaceV5, {
        project: withCount(3),
        readerCutoffOrder: 1,
        readerCutoffCharOffset: null,
        readOnly: true,
      })
    );

    // Strict indistinguishability across 0, 1, and 3 hidden assertions
    assert.match(htmlZero, /data-testid="epistemic-hidden-count"/);
    assert.equal(htmlZero, htmlOne, '0 vs 1 hidden assertion must render identically in Reader mode');
    assert.equal(htmlOne, htmlThree, '1 vs 3 hidden assertions must render identically in Reader mode');
    assert.doesNotMatch(htmlZero, /SECRET_FUTURE_CANON_TRUTH_REVEAL|False Belief \(Believes\)/);

    // Author mode control: no Reader boundary banner, and post-cutoff canon corroboration works
    const authorHtml = renderToStaticMarkup(
      React.createElement(EpistemicMatrixWorkspaceV5, {
        project: withCount(1),
        readerCutoffOrder: null,
        readerCutoffCharOffset: null,
        readOnly: false,
      })
    );
    assert.equal(authorHtml.includes('data-testid="epistemic-hidden-count"'), false);

    const readerMatrix = buildEpistemicMatrixProjection(withCount(0), {
      readerCutoffOrder: 1,
      readerCutoffCharOffset: null,
    });
    assert.equal(readerMatrix.readerRow.cellsByClaimKey['harbor_tax']?.isFalseBelief, false);
    assert.equal(readerMatrix.readerRow.cellsByClaimKey['harbor_tax']?.contradictsCanonText, undefined);

    const authorMatrix = buildEpistemicMatrixProjection(withCount(0), {
      readerCutoffOrder: null,
      readerCutoffCharOffset: null,
    });
    assert.equal(authorMatrix.readerRow.cellsByClaimKey['harbor_tax']?.isFalseBelief, true);
    assert.equal(
      authorMatrix.readerRow.cellsByClaimKey['harbor_tax']?.contradictsCanonText,
      'SECRET_FUTURE_CANON_TRUTH_REVEAL'
    );
  });
});
