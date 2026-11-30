/** Selected Gemini APP-02 SSR characterization, adapted to the experimental seed.
 * Reader/Author and disclosure are independently varied; SSR is not browser E2E.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResumeWorkBanner, WorkspaceNavBar } from '../components/workspace/WorkspaceNavBar.tsx';
import { WorldCanvasHost } from '../components/world/WorldCanvasHost.tsx';
import { createSaltLedgerSampleProject } from '../lib/narrative/sample/saltLedgerSample.ts';
import { manuscriptSections } from '../lib/narrative/manuscriptModel.ts';
import { buildReaderScopedProjection, DEFAULT_READER_PERSPECTIVE_STATE } from '../lib/narrative/readerScope.ts';
import { projectRelationships } from '../lib/narrative/projections/relationshipProjection.ts';
import { createProjectExportHandlers, buildContentExportEntries } from '../lib/workspace/projectExports.ts';
import { FakeIndexedDB, installMockBrowserStorage, MockLocalStorage } from './helpers/mockBrowserStorage.ts';
import type { CreativeProject } from '../shared/types.ts';

function makeNoopNavCommands() {
  const calls: string[] = [];
  return {
    calls,
    commands: {
      onOpenProjects: () => calls.push('projects'),
      onSelectWorkspaceMode: (m: string) => calls.push(`mode:${m}`),
      onApplyPreset: (id: string) => calls.push(`preset:${id}`),
      onToggleQaCompanion: () => calls.push('toggle-qa'),
      onToggleCompanionPane: () => calls.push('toggle-companion'),
      onOpenSearch: () => calls.push('search'),
      onOpenContextInspector: () => calls.push('context-inspector'),
      onOpenProposalsAndLocks: () => calls.push('proposals'),
      onOpenAiSettings: () => calls.push('ai-settings'),
    },
  };
}


describe('PCC architecture experiment seed', () => {
  it('keeps Reader gates independent of disclosure and preserves AI Settings disclosure policy', () => {
    const { commands } = makeNoopNavCommands();
    for (const disclosureMode of ['calm', 'deep'] as const) {
      for (const isReaderScoped of [false, true]) {
        const html = renderToStaticMarkup(React.createElement(WorkspaceNavBar, {
          view: { workspaceMode: 'write', isWorldWorkspace: false, disclosureMode, companionKind: 'qa', isReaderScoped },
          commands,
        }));
        for (const id of ['nav-projects-anchor-btn', 'open-context-inspector-btn', 'open-unified-proposal-engine-btn']) {
          assert.equal(html.includes('data-testid="' + id + '"'), !isReaderScoped, id);
        }
        assert.equal(html.includes('AI settings'), disclosureMode === 'deep');
        assert.match(html, /data-testid="toggle-qa-companion-btn"[^>]*aria-pressed="true"/);
      }
    }
  });

  it('ResumeWorkBanner renders only when undismissed and targeting a different workspace mode', () => {
    const breadcrumb = {
      projectId: 'p1',
      mode: 'review' as const,
      label: 'Review & Sync',
      timestamp: 1,
    };
    const visibleHtml = renderToStaticMarkup(
      React.createElement(ResumeWorkBanner, {
        workspaceMode: 'write',
        resumeBreadcrumb: breadcrumb,
        dismissed: false,
        onResume: () => {},
        onDismiss: () => {},
      })
    );
    assert.match(visibleHtml, /data-testid="resume-work-banner"/);
    assert.match(visibleHtml, /Review &amp; Sync/);

    const sameModeHtml = renderToStaticMarkup(
      React.createElement(ResumeWorkBanner, {
        workspaceMode: 'review',
        resumeBreadcrumb: breadcrumb,
        dismissed: false,
        onResume: () => {},
        onDismiss: () => {},
      })
    );
    assert.equal(sameModeHtml, '');

    const dismissedHtml = renderToStaticMarkup(
      React.createElement(ResumeWorkBanner, {
        workspaceMode: 'write',
        resumeBreadcrumb: breadcrumb,
        dismissed: true,
        onResume: () => {},
        onDismiss: () => {},
      })
    );
    assert.equal(dismissedHtml, '');
  });

  it('WorldCanvasHost omits partial-cutoff chronology in Reader timeline mode (with Author negative control)', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const cutoffSection = sections[1];
    const spoilerChronology = {
      id: 'world-host-spoiler',
      sectionId: cutoffSection.id,
      eventLabel: 'Secret Heir Coronation',
      displayLabel: '2299-11-11',
      worldTimeKind: 'absolute',
      isoStart: '2299-11-11',
      precision: 'day',
      calendar: 'Gregorian',
      isFlashback: false,
      isFlashforward: false,
      confirmedByAuthor: true,
      provenance: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const withSpoiler = {
      ...project,
      narrative: {
        ...project.narrative!,
        chronologyRecords: [...(project.narrative?.chronologyRecords ?? []), spoilerChronology],
      },
    } as CreativeProject;

    const readerProjection = buildReaderScopedProjection(withSpoiler, {
      mode: 'reader',
      readerCutoffSectionId: cutoffSection.id,
      readerCutoffOrder: 2,
      readerCutoffCharOffset: 1,
      worldTimeFilter: 'all',
    });
    const allowedTimelineIds = new Set(readerProjection.permittedSectionIds);
    allowedTimelineIds.delete(cutoffSection.id);

    const commonCommands = {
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
    };

    const readerTimelineHtml = renderToStaticMarkup(
      React.createElement(WorldCanvasHost, {
        view: {
          worldView: 'timeline',
          activeProject: withSpoiler,
          snapshot: withSpoiler.snapshot,
          isGraphLoading: false,
          analysisError: null,
          visibleSelectedEntity: null,
          visibleSelectedRelationship: null,
          consistencyIssues: [],
          relationshipProjection: projectRelationships(withSpoiler.snapshot),
          readerProjection,
          readerTimelineAllowedSectionIds: allowedTimelineIds,
        },
        commands: commonCommands,
      })
    );
    assert.doesNotMatch(readerTimelineHtml, /Secret Heir Coronation|2299-11-11/);

    const authorProjection = buildReaderScopedProjection(withSpoiler, DEFAULT_READER_PERSPECTIVE_STATE);
    const authorTimelineHtml = renderToStaticMarkup(
      React.createElement(WorldCanvasHost, {
        view: {
          worldView: 'timeline',
          activeProject: withSpoiler,
          snapshot: withSpoiler.snapshot,
          isGraphLoading: false,
          analysisError: null,
          visibleSelectedEntity: null,
          visibleSelectedRelationship: null,
          consistencyIssues: [],
          relationshipProjection: projectRelationships(withSpoiler.snapshot),
          readerProjection: authorProjection,
          readerTimelineAllowedSectionIds: new Set<string>(),
        },
        commands: commonCommands,
      })
    );
    // Negative control: Author mode MUST render the chronology event date
    assert.match(authorTimelineHtml, /2299-11-11/);
  });

  it('createProjectExportHandlers handles unknown export IDs safely and refactored App boots cleanly in SSR', async () => {
    installMockBrowserStorage(new MockLocalStorage(), new MockLocalStorage(), new FakeIndexedDB());
    const project = await createSaltLedgerSampleProject();
    const errors: string[] = [];
    const handlers = createProjectExportHandlers({
      project,
      contentExports: buildContentExportEntries(project),
      onError: (msg) => errors.push(msg),
    });
    handlers.exportContent('non-existent-export-id');
    assert.deepEqual(errors, []);

    const { default: App } = await import('../App.tsx');
    const html = renderToStaticMarkup(React.createElement(App));
    assert.match(html, /nav-workspace-write/);
    assert.match(html, /nav-workspace-world/);
    assert.match(html, /nav-workspace-review/);
  });
});
