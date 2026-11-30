import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildReaderScopedProjection,
  buildReaderScopedProjectView,
  getPinnedStoryElementDisplayLabel,
  resetReaderBoundaryForProject,
  guardActionUnderReaderScope,
} from '../lib/narrative/readerScope.ts';
import { manuscriptSections } from '../lib/narrative/manuscriptModel.ts';
import { createSaltLedgerSampleProject } from '../lib/narrative/sample/saltLedgerSample.ts';
import { CompanionPinnedElements } from '../components/companion/CompanionPinnedElements.tsx';
import { DualAxisScrubberBar } from '../components/world/DualAxisScrubberBar.tsx';
import { DualTrackTimelineV4 } from '../components/world/DualTrackTimelineV4.tsx';
import TimelinePanel from '../components/inspector/TimelinePanel.tsx';
import { buildPermittedQaEvidencePacket } from '../lib/narrative/qa/storyQaEngine.ts';
import { executeNavigationWithFlush } from '../lib/controller/navigationFlush.ts';
import { resolveProposalModalProject } from '../lib/controller/projectListSync.ts';
import { cancelOperationTicket, createAiTicketAuthority } from '../lib/controller/aiTicketCoordinator.ts';
import {
  bindOperationReportToProject,
  mergeReportedOperationActivity,
} from '../lib/controller/useOperationActivity.ts';
import type { CreativeProject } from '../shared/types.ts';

describe('PCC-APP-01 App boundary regressions', () => {
  it('resets a Reader cutoff to a zero-length first passage when switching projects', async () => {
    const project = await createSaltLedgerSampleProject();
    const prior = {
      mode: 'reader' as const,
      readerCutoffSectionId: 'other-project-section',
      readerCutoffOrder: 8,
      readerCutoffCharOffset: 999999,
      worldTimeFilter: 'sync-to-reader',
    };
    const next = resetReaderBoundaryForProject(project, prior);
    const sections = manuscriptSections(project);
    assert.equal(next.mode, 'reader');
    assert.equal(next.readerCutoffSectionId, sections[0]?.id ?? null);
    assert.equal(next.readerCutoffOrder, 1);
    assert.equal(next.readerCutoffCharOffset, 0);
    assert.equal(next.worldTimeFilter, 'all');
    const projection = buildReaderScopedProjection(project, next);
    assert.deepEqual(projection.permittedSections.map((section) => section.id), sections.length ? [sections[0].id] : []);
    assert.equal(projection.permittedSections[0]?.text, '');
    assert.equal(buildReaderScopedProjectView(project, projection).narrative?.chronologyRecords?.length, 0);
  });

  it('filters partial-passage margin notes and remounts the editor across Reader transitions', async () => {
    const project = await createSaltLedgerSampleProject();
    const section = manuscriptSections(project)[0];
    const notes = [
      { id: 'visible-note', projectId: project.id, sectionId: section.id, sectionTitle: section.title, baseRevision: project.revision, textDigest: 'digest', startOffset: 5, endOffset: 10, quotedExcerpt: '', noteText: 'visible note', status: 'open', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      { id: 'future-note', projectId: project.id, sectionId: section.id, sectionTitle: section.title, baseRevision: project.revision, textDigest: 'digest', startOffset: 80, endOffset: 90, quotedExcerpt: '', noteText: 'future note', status: 'open', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
    ];
    const source = { ...project, narrative: { ...project.narrative, readingMarginNotes: notes } } as CreativeProject;
    const projection = buildReaderScopedProjection(source, {
      mode: 'reader', readerCutoffSectionId: section.id, readerCutoffOrder: 1,
      readerCutoffCharOffset: 30, worldTimeFilter: 'all',
    });
    const scoped = buildReaderScopedProjectView(source, projection);
    assert.deepEqual(scoped.narrative?.readingMarginNotes?.map((note) => note.id), ['visible-note']);

    const appSource = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');
    const editorStart = appSource.indexOf('<ManuscriptEditor');
    const editorEnd = appSource.indexOf('/>', editorStart);
    const editor = appSource.slice(editorStart, editorEnd);
    assert.match(editor, /key=\{`\$\{activeProject\.id\}:\$\{readerProjection\.isReaderScoped \? 'reader' : 'author'\}`\}/);
    assert.match(editor, /canExportDraft=\{!readerProjection\.isReaderScoped\}/);
    assert.match(editor, /readingMarginNotes=\{studioScopedProject\.narrative\?\.readingMarginNotes \?\? \[\]\}/);
    assert.match(editor, /onExportDraft=\{\(sections\) => guardProjectExport/);
  });

  it('hides project metadata, exports, author history, citations, and proposals in Reader mode', async () => {
    const [appSource, navBarSource, hubSource, contextInspectorSource] = await Promise.all([
      readFile(new URL('../App.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../components/workspace/WorkspaceNavBar.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../components/workspace/ProjectHub.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../components/workspace/ContextInspectorModal.tsx', import.meta.url), 'utf8'),
    ]);
    assert.match(hubSource, /const readerMode = readerPerspectiveState\.mode === 'reader'/);
    assert.match(hubSource, /!readerMode && activeHubView === 'projects'/);
    assert.match(hubSource, /activeHubView === 'recovery' && !readerMode/);
    assert.match(hubSource, /activeHubView === 'history' && !readerMode/);
    assert.match(appSource, /<WorkspaceNavBar[\s\S]*?isReaderScoped:\s*readerProjection\.isReaderScoped/);
    assert.match(navBarSource, /!isReaderScoped && \(\s*<button\s+type="button"\s+data-testid="open-unified-proposal-engine-btn"/);
    assert.match(appSource, /!readerProjection\.isReaderScoped && proposalModalProject/);
    assert.match(appSource, /isOpen=\{showContextInspector && !readerProjection\.isReaderScoped\}/);
    assert.match(contextInspectorSource, /filterTab === 'omitted' && readerProjection\?\.isReaderScoped/);
    assert.match(contextInspectorSource, /filterTab === 'citations' && readerProjection\?\.isReaderScoped/);
    assert.match(contextInspectorSource, /readerProjection\?\.isReaderScoped \? \[\] : project\.narrative\?\.claims/);
  });

  it('keeps only kind-matched, reader-permitted pins and preserves stored source records', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const readerProjection = buildReaderScopedProjection(project, {
      mode: 'reader',
      readerCutoffSectionId: sections[0].id,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: 180,
      worldTimeFilter: 'all',
    });
    const allowedSectionId = readerProjection.permittedSections[0].id;
    const allowedEntityId = readerProjection.permittedEntities[0]?.id;
    assert.ok(allowedEntityId, 'sample fixture has a reader-permitted entity');

    const pins = [
      { id: 'allowed-section', kind: 'section', targetId: allowedSectionId, label: 'Secret author label', pinnedAt: '2026-01-01' },
      { id: 'allowed-entity', kind: 'entity', targetId: allowedEntityId, label: 'Secret author label', pinnedAt: '2026-01-01' },
      { id: 'wrong-section-kind', kind: 'section', targetId: allowedEntityId, label: 'Cross-kind leak', pinnedAt: '2026-01-01' },
      { id: 'wrong-entity-kind', kind: 'entity', targetId: allowedSectionId, label: 'Cross-kind leak', pinnedAt: '2026-01-01' },
      { id: 'future-section', kind: 'section', targetId: sections.at(-1)!.id, label: 'Future reveal', pinnedAt: '2026-01-01' },
      { id: 'future-entity', kind: 'entity', targetId: 'future-entity-id', label: 'Future character', pinnedAt: '2026-01-01' },
      { id: 'unsupported-kind', kind: 'thread', targetId: allowedSectionId, label: 'Unscoped data', pinnedAt: '2026-01-01' },
    ] as const;
    const source = { ...project, narrative: { ...project.narrative, pinnedElements: [...pins] } } as CreativeProject;
    const persistedBefore = structuredClone(source.narrative!.pinnedElements);
    const scoped = buildReaderScopedProjectView(source, readerProjection);

    assert.deepEqual(scoped.narrative?.pinnedElements?.map((pin) => pin.id), [
      'allowed-section',
      'allowed-entity',
    ]);
    assert.deepEqual(source.narrative!.pinnedElements, persistedBefore);
    assert.equal(getPinnedStoryElementDisplayLabel(pins[0], true), 'Pinned section');
    assert.equal(getPinnedStoryElementDisplayLabel(pins[0], false), 'Secret author label');
  });

  it('requires Author Perspective before saving author workspace data', async () => {
    const project = await createSaltLedgerSampleProject();
    const state = {
      mode: 'reader' as const,
      readerCutoffSectionId: manuscriptSections(project)[0].id,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: 80,
      worldTimeFilter: 'all',
    };
    const guard = guardActionUnderReaderScope('author-workspace-write', state);
    assert.equal(guard.allowed, false);
    assert.match(guard.reason ?? '', /Author Mode|Author Perspective/i);
    assert.equal(guardActionUnderReaderScope('project-export', state).allowed, false);
  });

  it('wires App manuscript and review write callbacks through Reader guards and a scoped read-only editor', async () => {
    const appSource = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');
    const worldCanvasSource = await readFile(new URL('../components/world/WorldCanvasHost.tsx', import.meta.url), 'utf8');
    const saveStart = appSource.indexOf('const handleSaveCreativeData = useCallback');
    const saveEnd = appSource.indexOf('const handleInspectCitation', saveStart);
    const saveCallback = appSource.slice(saveStart, saveEnd);
    assert.ok(saveStart >= 0 && saveEnd > saveStart);
    assert.match(saveCallback, /if \(!guardAuthorWorkspaceWrite\(\)\) return false/);
    assert.match(saveCallback, /if \(!guardAuthorWorkspaceWrite\(\)\) return false/);
    assert.ok(saveCallback.indexOf('if (!guardAuthorWorkspaceWrite())') < saveCallback.indexOf('applyCreativeWorkspaceMetadataToProject(current, updates)'));

    const editorStart = appSource.indexOf('<ManuscriptEditor');
    const editorEnd = appSource.indexOf('/>', editorStart);
    const editor = appSource.slice(editorStart, editorEnd);
    assert.match(editor, /project=\{readerProjection\.isReaderScoped \? studioScopedProject : activeProject\}/);
    assert.match(editor, /onSave=\{async \(\.\.\.args\) => \{/);
    assert.match(editor, /!readerProjection\.isReaderScoped/);

    const reviewStart = appSource.indexOf('<NarrativeReview');
    const reviewEnd = appSource.indexOf('</NarrativeReview>', reviewStart);
    const review = appSource.slice(reviewStart, reviewEnd);
    assert.match(review, /onApplyDiagnosticFix=\{async \(\.\.\.args\) =>\s*guardAuthorWorkspaceWrite\(\)/);
    assert.match(review, /onUpdateAutomationPreferences=\{\(\.\.\.args\) =>\s*\{\s*if \(guardAuthorWorkspaceWrite\(\)\)/);
    assert.match(appSource, /readerTimelineAllowedSectionIds/);
    assert.match(appSource, /readerProjection\.isReaderScoped \? readerTimelineAllowedSectionIds : undefined/);
    assert.match(appSource, /<WorldCanvasHost[\s\S]*?readerTimelineAllowedSectionIds,[\s\S]*?onSaveCreativeData: handleSaveCreativeData/);
    assert.match(worldCanvasSource, /readerProjection\.isReaderScoped \? readerTimelineAllowedSectionIds : undefined/);

    const bridgeStart = appSource.indexOf('onAskQaAboutPassage={(query, selection) => {');
    const bridgeEnd = appSource.indexOf('permittedSectionsForInsights=', bridgeStart);
    const passageBridge = appSource.slice(bridgeStart, bridgeEnd);
    assert.ok(passageBridge.indexOf('navigateWithFlush') < passageBridge.indexOf('setQaInitialQuestion'));

    const backupSource = await readFile(new URL('../components/workspace/hub/EncryptedAndR2BackupSection.tsx', import.meta.url), 'utf8');
    assert.match(backupSource, /bindOperationReportToProject\(operation, project\.id, project\.revision\)/);

    const inspectorStart = appSource.indexOf('<ContextualInspector');
    const inspectorEnd = appSource.indexOf('/>', inspectorStart);
    const inspector = appSource.slice(inspectorStart, inspectorEnd);
    assert.match(inspector, /readerMode=\{readerProjection\.isReaderScoped\}/);
    assert.match(inspector, /project=\{readerProjection\.isReaderScoped \? studioScopedProject : activeProject\}/);
    assert.match(inspector, /savedProjects=\{readerProjection\.isReaderScoped \? \[\] : savedProjects\}/);
    assert.match(inspector, /onExportJson=\{\(\) => guardProjectExport/);
    assert.match(inspector, /onUpdateStoryBible=\{\(\.\.\.args\) =>\s*\{\s*if \(guardAuthorWorkspaceWrite\(\)\)/);
    assert.match(appSource, /readerProjection\.isReaderScoped \? \(\s*<div[\s\S]*?Decision Inbox is available in Author Perspective/);
    assert.match(appSource, /Prompt controls are available in Author Perspective/);
    assert.match(appSource, /Generated output is unavailable in Reader Perspective/);
    assert.match(appSource, /companionState\.kind === 'alternative-compare' && !readerProjection\.isReaderScoped/);
    assert.match(appSource, /Object\.entries\(readerProjection\.permittedStoryBible\)/);
    assert.match(appSource, /companionState\.kind === 'citation' && !readerProjection\.isReaderScoped/);
  });

  it('renders reader pins without author labels or author-only unpin actions', () => {
    const pins = [
      { id: 'visible-section', kind: 'section', targetId: 'section-1', label: 'The murderer is Ada', pinnedAt: '2026-01-01' },
    ] as const;
    const html = renderToStaticMarkup(createElement(CompanionPinnedElements, {
      pins,
      readerScoped: true,
      projectName: 'The Murderer Is Ada',
      onOpenPin: () => undefined,
    }));

    assert.match(html, /Pinned section/);
    assert.match(html, /Pins in this reader scope \(1\)/);
    assert.doesNotMatch(html, /The murderer is Ada|The Murderer Is Ada|Unpin/);
  });

  it('does not reveal future section labels or hidden counts in the Reader scrubber', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const spoilerChronology = {
      id: 'reader-hidden-chronology',
      sectionId: sections[0].id,
      eventLabel: 'Future betrayal reveal',
      displayLabel: '2099-12-31',
      worldTimeKind: 'absolute',
      isoStart: '2099-12-31',
      precision: 'day',
      calendar: 'Gregorian',
      isFlashback: false,
      isFlashforward: false,
      confirmedByAuthor: true,
      provenance: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const readerProject = {
      ...project,
      narrative: {
        ...project.narrative,
        chronologyRecords: [...(project.narrative?.chronologyRecords ?? []), spoilerChronology],
      },
    } as CreativeProject;
    const state = {
      mode: 'reader' as const,
      readerCutoffSectionId: sections[0].id,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: 1,
      worldTimeFilter: 'all',
    };
    const projection = buildReaderScopedProjection(readerProject, state);
    const html = renderToStaticMarkup(createElement(DualAxisScrubberBar, {
      project: readerProject,
      state,
      projection,
      onChangeState: () => undefined,
    }));

    assert.match(html, /Next scene/);
    assert.doesNotMatch(html, new RegExp(sections.at(-1)!.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.doesNotMatch(html, /Future betrayal reveal|2099-12-31/);
    assert.match(html, /Additional story content is withheld/);
    assert.doesNotMatch(html, /Hidden:\s*\d/);
    assert.match(html, /max="100"/);
    assert.doesNotMatch(html, /\d+\/\d+/);
  });

  it('counts only permitted QA packet omissions, not sections hidden by the Reader boundary', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const spoilerChronology = {
      id: 'qa-hidden-chronology',
      sectionId: sections[0].id,
      eventLabel: 'Future betrayal reveal',
      displayLabel: '2099-12-31',
      worldTimeKind: 'absolute',
      isoStart: '2099-12-31',
      precision: 'day',
      calendar: 'Gregorian',
      isFlashback: false,
      isFlashforward: false,
      confirmedByAuthor: true,
      provenance: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const readerProject = {
      ...project,
      narrative: {
        ...project.narrative,
        chronologyRecords: [...(project.narrative?.chronologyRecords ?? []), spoilerChronology],
      },
    } as CreativeProject;
    const projection = buildReaderScopedProjection(readerProject, {
      mode: 'reader',
      readerCutoffSectionId: sections[0].id,
      readerCutoffOrder: 1,
      readerCutoffCharOffset: 1,
      worldTimeFilter: 'all',
    });
    const packet = buildPermittedQaEvidencePacket({
      project: readerProject,
      projection,
      question: 'When is the date?',
      scopeKind: 'project',
      maxItems: 18,
    });

    assert.equal(packet.omittedCount, Math.max(0, packet.totalCandidateCount - packet.items.length));
    assert.ok(packet.totalCandidateCount >= packet.items.length);
    assert.doesNotMatch(JSON.stringify(packet.items), /Future betrayal reveal|2099-12-31/);
  });

  it('omits timeline records from a partially visible Reader cutoff scene', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const cutoffSection = sections[1];
    const spoilerChronology = {
      id: 'timeline-hidden-chronology',
      sectionId: cutoffSection.id,
      eventLabel: 'Unrevealed midpoint death',
      displayLabel: '2201-04-03',
      worldTimeKind: 'absolute',
      isoStart: '2201-04-03',
      precision: 'day',
      calendar: 'Gregorian',
      isFlashback: false,
      isFlashforward: false,
      confirmedByAuthor: true,
      provenance: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const readerProject = {
      ...project,
      narrative: {
        ...project.narrative,
        chronologyRecords: [...(project.narrative?.chronologyRecords ?? []), spoilerChronology],
      },
    } as CreativeProject;
    const projection = buildReaderScopedProjection(readerProject, {
      mode: 'reader',
      readerCutoffSectionId: cutoffSection.id,
      readerCutoffOrder: 2,
      readerCutoffCharOffset: 1,
      worldTimeFilter: 'all',
    });
    const allowedSectionIds = new Set(projection.permittedSectionIds);
    allowedSectionIds.delete(cutoffSection.id);
    const html = renderToStaticMarkup(createElement(DualTrackTimelineV4, {
      project: readerProject,
      allowedSectionIds,
      readOnly: true,
    }));

    assert.doesNotMatch(html, /Unrevealed midpoint death|2201-04-03/);
  });

  it('omits partial cutoff chronology from the Inspector timeline projection', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const cutoffSection = sections[1];
    const spoilerChronology = {
      id: 'inspector-hidden-chronology',
      sectionId: cutoffSection.id,
      eventLabel: 'Unrevealed heir identity',
      displayLabel: '2207-08-09',
      worldTimeKind: 'absolute',
      isoStart: '2207-08-09',
      precision: 'day',
      calendar: 'Gregorian',
      isFlashback: false,
      isFlashforward: false,
      confirmedByAuthor: true,
      provenance: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const readerProject = {
      ...project,
      narrative: {
        ...project.narrative,
        chronologyRecords: [...(project.narrative?.chronologyRecords ?? []), spoilerChronology],
      },
    } as CreativeProject;
    const projection = buildReaderScopedProjection(readerProject, {
      mode: 'reader',
      readerCutoffSectionId: cutoffSection.id,
      readerCutoffOrder: 2,
      readerCutoffCharOffset: 1,
      worldTimeFilter: 'all',
    });
    const allowedSectionIds = new Set(projection.permittedSectionIds);
    allowedSectionIds.delete(cutoffSection.id);
    const html = renderToStaticMarkup(createElement(TimelinePanel, {
      project: readerProject,
      timelineView: 'chronology',
      onChangeTimelineView: () => undefined,
      allowedSectionIds,
    }));

    assert.doesNotMatch(html, /Unrevealed heir identity|2207-08-09/);
  });

  it('does not use hidden partial-scene chronology as a Reader world-time filter threshold', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const mkRecord = (id: string, sectionId: string, date: string) => ({
      id,
      sectionId,
      eventLabel: id,
      displayLabel: date,
      worldTimeKind: 'absolute',
      isoStart: date,
      precision: 'day',
      calendar: 'Gregorian',
      isFlashback: false,
      isFlashforward: false,
      confirmedByAuthor: true,
      provenance: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const readerProject = {
      ...project,
      narrative: {
        ...project.narrative,
        chronologyRecords: [
          mkRecord('permitted-prior-scene', sections[0].id, '2208-01-01'),
          mkRecord('hidden-partial-cutoff', sections[1].id, '2207-01-01'),
        ],
        relativeTemporalEdges: [],
      },
    } as unknown as CreativeProject;
    const projection = buildReaderScopedProjection(readerProject, {
      mode: 'reader',
      readerCutoffSectionId: sections[1].id,
      readerCutoffOrder: 2,
      readerCutoffCharOffset: 1,
      worldTimeFilter: 'sync-to-reader',
    });

    assert.equal(projection.isWorldTimeFiltered, false);
    assert.ok(projection.permittedSectionIds.has(sections[0].id));
  });

  it('removes partial cutoff chronology and dangling temporal edges from the Reader project view', async () => {
    const project = await createSaltLedgerSampleProject();
    const sections = manuscriptSections(project);
    const mkRecord = (id: string, sectionId: string) => ({
      id,
      sectionId,
      eventLabel: id,
      displayLabel: id,
      worldTimeKind: 'relative',
      precision: 'unknown',
      calendar: '',
      isFlashback: false,
      isFlashforward: false,
      confirmedByAuthor: true,
      provenance: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    const readerProject = {
      ...project,
      narrative: {
        ...project.narrative,
        chronologyRecords: [
          mkRecord('visible-record', sections[0].id),
          mkRecord('partial-record', sections[1].id),
        ],
        relativeTemporalEdges: [{
          id: 'edge-crossing-partial-cutoff',
          sourceRecordId: 'visible-record',
          targetRecordId: 'partial-record',
          relation: 'before',
          confidence: 'confirmed',
          createdAt: '2026-01-01T00:00:00.000Z',
        }],
      },
    } as unknown as CreativeProject;
    const projection = buildReaderScopedProjection(readerProject, {
      mode: 'reader',
      readerCutoffSectionId: sections[1].id,
      readerCutoffOrder: 2,
      readerCutoffCharOffset: 1,
      worldTimeFilter: 'all',
    });
    const scoped = buildReaderScopedProjectView(readerProject, projection);

    assert.deepEqual(scoped.narrative?.chronologyRecords?.map((record) => record.id), ['visible-record']);
    assert.deepEqual(scoped.narrative?.relativeTemporalEdges, []);
    assert.equal(scoped.snapshot.originalIdea, '');
    assert.equal(scoped.snapshot.refinedPrompt, '');
    assert.deepEqual(scoped.snapshot.decisions, []);
    assert.doesNotMatch(projection.withheldStoryBibleNotice ?? '', /\d|conflict|themes|setting|continuity/i);
  });

  it('rejects a navigation intent that was superseded during a successful draft flush', async () => {
    let finishFlush!: (result: { ok: boolean }) => void;
    let currentIntent = true;
    let actionRan = false;
    const navigation = executeNavigationWithFlush(
      {
        isCompositionPending: () => false,
        isRestorePending: () => false,
        isDraftDirty: () => true,
        flushDraft: () => new Promise<{ ok: boolean }>((resolve) => { finishFlush = resolve; }),
        notify: () => undefined,
        isNavigationCurrent: () => currentIntent,
      },
      () => { actionRan = true; }
    );

    currentIntent = false;
    finishFlush({ ok: true });
    assert.equal(await navigation, false);
    assert.equal(actionRan, false);
  });

  it('does not substitute the active project for a missing explicit proposal target', async () => {
    const active = await createSaltLedgerSampleProject();
    const other = { ...active, id: 'target-project', name: 'Target' };

    assert.equal(resolveProposalModalProject('target-project', active, [other]), other);
    assert.equal(resolveProposalModalProject('deleted-target', active, []), null);
    assert.equal(resolveProposalModalProject(null, active, []), active);
  });

  it('cancels only the selected current AI ticket for the active project', async () => {
    const project = await createSaltLedgerSampleProject();
    const authority = createAiTicketAuthority();
    const analysis = authority.beginSlot(project, 'analyze');
    const generation = authority.beginSlot(project, 'generate');

    assert.equal(cancelOperationTicket(authority, `${project.id}::analyze`, project.id), true);
    assert.equal(analysis.signal.aborted, true);
    assert.equal(generation.signal.aborted, false);
    assert.deepEqual(Object.values(authority.getTickets()).map((ticket) => ticket.action), ['generate']);
    assert.equal(cancelOperationTicket(authority, `${project.id}::analyze`, project.id), false);
  });

  it('keeps late operation reports attached to the originating project and revision', async () => {
    const report = {
      id: 'backup-op-1',
      label: 'Encrypted backup',
      category: 'backup' as const,
      phase: 'completed' as const,
      durableSaved: true,
    };
    let activeProject = { id: 'project-a', revision: 7 };
    const projectAtOperationStart = activeProject;
    const reportFromOperationStart = (completed: typeof report) =>
      bindOperationReportToProject(completed, projectAtOperationStart.id, projectAtOperationStart.revision);
    const delayedCompletion = Promise.resolve().then(() => reportFromOperationStart(report));
    activeProject = { id: 'project-b', revision: 9 };
    assert.deepEqual(activeProject, { id: 'project-b', revision: 9 });
    const originBoundReport = await delayedCompletion;
    const previous = mergeReportedOperationActivity({ ...originBoundReport, phase: 'running', durableSaved: undefined }, undefined, 10);
    const completed = mergeReportedOperationActivity(originBoundReport, previous, 20);

    assert.equal(completed.projectId, 'project-a');
    assert.equal(completed.revision, 7);
    assert.equal(completed.startedAt, 10);
    assert.equal(completed.updatedAt, 20);
  });

});
