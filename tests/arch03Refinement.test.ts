/**
 * PCC-ARCH-03 regression and characterization tests (TDD RED -> GREEN).
 * Covers GAPP-A01, GAPP-A06, GAPP-A08, GAPP-A10, and Reader/Author negative controls.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorldCanvasHost } from '../components/world/WorldCanvasHost.tsx';
import { EpistemicMatrixWorkspaceV5 } from '../components/world/EpistemicMatrixWorkspaceV5.tsx';
import { CommandPaletteModal } from '../components/workspace/CommandPaletteModal.tsx';
import { ResumeWorkBanner } from '../components/workspace/WorkspaceNavBar.tsx';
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
  type WorkspaceResumeBreadcrumb,
} from '../lib/workspacePreference.ts';
import type { ConsistencyIssue, CreativeProject } from '../shared/types.ts';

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
