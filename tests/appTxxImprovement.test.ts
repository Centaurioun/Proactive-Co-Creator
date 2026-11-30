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
import {
  evaluateProposalReceiptCapacity,
  executeMetadataPersistence,
  filterClearedRevertedReceipts,
  MAX_APPLIED_PROPOSAL_RECEIPTS,
  MAX_PINNED_STORY_ELEMENTS,
  MAX_SAVED_PROPOSAL_DRAFTS,
  removeSavedProposalDraftById,
  resolveLateProposalCommitPublication,
  resolveProposalModalProject,
  sameProjectVersion,
} from '../lib/controller/projectListSync.ts';
import {
  createUnifiedProposalEnvelope,
  prepareUnifiedProposalAtomicCommit,
} from '../lib/narrative/proposals/unifiedProposalEngine.ts';
import {
  buildSafeSelectiveRevertProposal,
  createAppliedProposalReceipt,
} from '../lib/narrative/impact/impactAndRevertEngine.ts';
import { applyCreativeWorkspaceMetadataToProject, createCreativeSession } from '../lib/narrative/sessions/creativeSessionEngine.ts';
import { reconcileAsyncSaveAcknowledgement } from '../lib/projectController.ts';
import { createUndoRedoState } from '../lib/historyEngine.ts';
import { cancelOperationTicket, createAiTicketAuthority } from '../lib/controller/aiTicketCoordinator.ts';
import {
  bindOperationReportToProject,
  mergeReportedOperationActivity,
} from '../lib/controller/useOperationActivity.ts';
import type { CreativeProject } from '../shared/types.ts';
import type { AppliedProposalReceipt } from '../shared/storyLabTypes.ts';
import type { UnifiedProposal } from '../shared/unifiedProposalTypes.ts';
import { migrateProjectPayload, type StorageSaveResult } from '../lib/storageEngine.ts';
import { evaluateCasConflict, mergeIntentIds } from '../lib/storage/casPolicy.ts';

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
    const [appSource, hubSource, contextInspectorSource] = await Promise.all([
      readFile(new URL('../App.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../components/workspace/ProjectHub.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../components/workspace/ContextInspectorModal.tsx', import.meta.url), 'utf8'),
    ]);
    assert.match(hubSource, /const readerMode = readerPerspectiveState\.mode === 'reader'/);
    assert.match(hubSource, /!readerMode && activeHubView === 'projects'/);
    assert.match(hubSource, /activeHubView === 'recovery' && !readerMode/);
    assert.match(hubSource, /activeHubView === 'history' && !readerMode/);
    assert.match(appSource, /!readerProjection\.isReaderScoped && <button\s+type="button"\s+data-testid="open-unified-proposal-engine-btn"/);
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
    const saveStart = appSource.indexOf('const handleSaveCreativeData = useCallback');
    const saveEnd = appSource.indexOf('const handleInspectCitation', saveStart);
    const saveCallback = appSource.slice(saveStart, saveEnd);
    assert.ok(saveStart >= 0 && saveEnd > saveStart);
    assert.match(saveCallback, /executeMetadataPersistence\(/);
    assert.match(saveCallback, /guardAuthorWrite:\s*guardAuthorWorkspaceWrite/);
    assert.ok(
      saveCallback.indexOf('guardAuthorWrite: guardAuthorWorkspaceWrite') <
        saveCallback.indexOf('applyCreativeWorkspaceMetadataToProject(current, updates)')
    );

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
    assert.ok((appSource.match(/readerProjection\.isReaderScoped \? readerTimelineAllowedSectionIds : undefined/g) ?? []).length >= 2);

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

  it('INT-S01 (B2 / R1-02): fences late E3 proposal commits across A->B, unchanged A->B->A, modified A->B->A, Reader transitions, target changes, delete, and epoch resets', async () => {
    const baseA = await createSaltLedgerSampleProject();
    const projectA: CreativeProject = { ...baseA, id: 'proj-a', name: 'Project A', revision: 4, persistedRevision: 4 };
    const committedA: CreativeProject = {
      ...projectA,
      revision: 5,
      persistedRevision: 5,
      updatedAt: projectA.updatedAt + 100,
    };
    const projectB: CreativeProject = { ...baseA, id: 'proj-b', name: 'Project B', revision: 2, persistedRevision: 2 };

    // 1. Direct active match (no switch, no concurrent edit) -> publishes active + UI intent + updates savedProjects
    const direct = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: projectA,
      currentSavedProjects: [projectA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: true,
      canMutateCurrent: true,
      isDeleted: false,
    });
    assert.equal(direct.shouldPublishActive, true);
    assert.equal(direct.shouldPublishUiIntent, true);
    assert.equal(direct.shouldPublishModalProposal, true);
    assert.equal(direct.shouldUpdateSavedList, true);
    assert.equal(direct.nextSavedProjects.find((p) => p.id === 'proj-a')?.revision, 5);

    // 2. A -> B switch while save is in flight -> updates A in savedProjects without clobbering active B
    const switchedToB = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: projectB,
      currentSavedProjects: [projectA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: false,
      canMutateCurrent: true,
      isDeleted: false,
    });
    assert.equal(switchedToB.shouldPublishActive, false);
    assert.equal(switchedToB.shouldPublishUiIntent, false);
    assert.equal(switchedToB.staleReason, 'project-switched');
    assert.equal(switchedToB.shouldUpdateSavedList, true);
    assert.equal(switchedToB.nextSavedProjects.find((p) => p.id === 'proj-a')?.revision, 5);
    assert.equal(switchedToB.nextSavedProjects.find((p) => p.id === 'proj-b')?.revision, 2);

    // 3. Unchanged A -> B -> A switch while save is in flight (selectionEpochCurrent === false)
    // Must reconcile savedProjects with durable committed A (rev 5) without clobbering post-switch UI intent/active workspace
    const unchangedRoundTripA = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: projectA,
      currentSavedProjects: [projectA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: false,
      canMutateCurrent: true,
      isDeleted: false,
    });
    assert.equal(unchangedRoundTripA.shouldPublishActive, false);
    assert.equal(unchangedRoundTripA.shouldPublishUiIntent, false);
    assert.equal(unchangedRoundTripA.shouldPublishModalProposal, false);
    assert.equal(unchangedRoundTripA.shouldUpdateSavedList, true);
    assert.equal(unchangedRoundTripA.staleReason, 'selection-epoch-changed');
    assert.equal(unchangedRoundTripA.nextSavedProjects.find((p) => p.id === 'proj-a')?.revision, 5);

    // 4. Modified A -> B -> A where A advanced to revision 6 before revision 5 save resolved -> refuses active & savedProjects overwrite
    const newerA: CreativeProject = {
      ...projectA,
      revision: 6,
      persistedRevision: 4,
      updatedAt: projectA.updatedAt + 200,
      name: 'Project A (newer edit)',
    };
    const advancedOnA = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: newerA,
      currentSavedProjects: [newerA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: false,
      canMutateCurrent: true,
      isDeleted: false,
    });
    assert.equal(advancedOnA.shouldPublishActive, false);
    assert.equal(advancedOnA.shouldUpdateSavedList, false);
    assert.equal(advancedOnA.staleReason, 'active-advanced');
    assert.equal(advancedOnA.nextSavedProjects.find((p) => p.id === 'proj-a')?.revision, 6);

    // 5. Same-revision metadata edit on A during await (revision stays 4, narrative metadata diverged) -> refuses clobbering newer metadata
    const metadataModifiedA = applyCreativeWorkspaceMetadataToProject(projectA, {
      creativeSessions: [createCreativeSession(projectA, { title: 'Concurrent Studio Session' })],
    });
    assert.equal(metadataModifiedA.revision, projectA.revision);
    assert.equal(sameProjectVersion(metadataModifiedA, projectA), false);
    const sameRevDivergedOnA = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: metadataModifiedA,
      currentSavedProjects: [metadataModifiedA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: true,
      canMutateCurrent: true,
      isDeleted: false,
    });
    assert.equal(sameRevDivergedOnA.shouldPublishActive, false);
    assert.equal(sameRevDivergedOnA.shouldUpdateSavedList, false);
    assert.equal(sameRevDivergedOnA.staleReason, 'active-advanced');

    // 6. Reader Perspective transition while commit was in flight (canMutateCurrent === false)
    const switchedToReader = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: projectA,
      currentSavedProjects: [projectA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: true,
      canMutateCurrent: false,
      isDeleted: false,
    });
    assert.equal(switchedToReader.shouldPublishActive, false);
    assert.equal(switchedToReader.shouldPublishUiIntent, false);
    assert.equal(switchedToReader.shouldPublishModalProposal, false);
    assert.equal(switchedToReader.shouldUpdateSavedList, true);
    assert.equal(switchedToReader.staleReason, 'read-only-perspective');

    // 7. Explicit target project changed while modal is open (originTargetProjectId !== currentTargetProjectId)
    const committedB: CreativeProject = {
      ...projectB,
      revision: 3,
      persistedRevision: 3,
      updatedAt: projectB.updatedAt + 100,
    };
    const targetProjectChanged = resolveLateProposalCommitPublication({
      originProject: projectB,
      committedProject: committedB,
      currentActiveProject: projectA,
      currentSavedProjects: [projectA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: true,
      canMutateCurrent: true,
      originTargetProjectId: 'proj-b',
      currentTargetProjectId: 'proj-c',
      isDeleted: false,
    });
    assert.equal(targetProjectChanged.shouldPublishActive, false);
    assert.equal(targetProjectChanged.shouldPublishModalProposal, false);
    assert.equal(targetProjectChanged.shouldUpdateSavedList, true);
    assert.equal(targetProjectChanged.staleReason, 'target-project-changed');

    // 8. Epoch mismatch (reload/reset/restore with same ID during save) -> neither publishes active nor mutates savedProjects
    const epochReset = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: projectA,
      currentSavedProjects: [projectA, projectB],
      saveEpochCurrent: false,
      selectionEpochCurrent: true,
      canMutateCurrent: true,
      isDeleted: false,
    });
    assert.equal(epochReset.shouldPublishActive, false);
    assert.equal(epochReset.shouldUpdateSavedList, false);
    assert.equal(epochReset.staleReason, 'epoch-mismatch');

    // 9. Project deleted during save -> strips deleted project from savedProjects and refuses active publish
    const deleted = resolveLateProposalCommitPublication({
      originProject: projectA,
      committedProject: committedA,
      currentActiveProject: projectB,
      currentSavedProjects: [projectA, projectB],
      saveEpochCurrent: true,
      selectionEpochCurrent: false,
      canMutateCurrent: true,
      isDeleted: true,
    });
    assert.equal(deleted.shouldPublishActive, false);
    assert.equal(deleted.staleReason, 'deleted');
    assert.equal(deleted.nextSavedProjects.some((p) => p.id === 'proj-a'), false);
  });

  it('INT-S02 & INT-S03 (B3/B4): enforces truthful metadata/draft save feedback, zero silent pruning at caps, N+1 selective revert, and explicit recovery', async () => {
    const [appSource, modalSource, studioSource] = await Promise.all([
      readFile(new URL('../App.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../components/workspace/UnifiedProposalReviewModal.tsx', import.meta.url), 'utf8'),
      readFile(new URL('../components/workspace/CreativeStudioWorkspace.tsx', import.meta.url), 'utf8'),
    ]);

    // INT-S02: callers inspect return of onSaveProposalDraft / onSaveCreativeData / onSaveLocks and await Promise acknowledgement
    assert.match(modalSource, /const saved = onSaveProposalDraft\(workingProposal\);\s*if \(!saved\)/);
    assert.match(modalSource, /const saved = onSaveLocks\?\.\(nextLocks\);\s*if \(!saved\)/);
    assert.match(studioSource, /const saved = onSaveCreativeData\(\{\s*creativeSessions: \[created, \.\.\.sessions\],\s*\}\);\s*if \(!saved\) return;/);
    assert.match(appSource, /resolveLateProposalCommitPublication\(/);
    assert.match(appSource, /evaluateProposalReceiptCapacity\(/);

    // INT-S03: 60 receipt cap blocks 61st forward proposal without silent pruning, but allows N+1 selective-revert
    const mkReceipt = (index: number, revertedByRevision?: number): AppliedProposalReceipt => ({
      id: `receipt-${index}`,
      proposalId: `prop-${index}`,
      title: `Proposal ${index}`,
      originOperation: 'manual',
      baseRevision: index,
      appliedAtRevision: index + 1,
      appliedAt: 1000 + index,
      patchDigest: `digest-${index}`,
      appliedManuscriptHunks: [],
      appliedModelOperations: [],
      inverseManuscriptHunks: [],
      inverseModelOperations: [],
      ...(revertedByRevision ? { revertedByRevision, revertedAt: 100 } : {}),
    });

    const sixtyReceipts = Array.from({ length: MAX_APPLIED_PROPOSAL_RECEIPTS }, (_, idx) =>
      mkReceipt(idx + 1, idx === 0 ? 99 : undefined)
    );
    assert.equal(sixtyReceipts.length, 60);

    const forwardAtCap = evaluateProposalReceiptCapacity(sixtyReceipts, {
      originOperation: 'manual',
      provenance: undefined,
    });
    assert.equal(forwardAtCap.allowed, false);
    assert.equal(forwardAtCap.isSelectiveRevert, false);
    assert.match(forwardAtCap.message ?? '', /60 saved proposal receipts are full/);

    const selectiveRevertAtCap = evaluateProposalReceiptCapacity(sixtyReceipts, {
      originOperation: 'selective-revert',
      provenance: { revertedReceiptId: 'receipt-2', sourceAnchorIds: [] },
    });
    assert.equal(selectiveRevertAtCap.allowed, true);
    assert.equal(selectiveRevertAtCap.isSelectiveRevert, true);

    // Explicit user-initiated cleanup of reverted receipts frees capacity below 60 without silent pruning
    const afterExplicitClear = filterClearedRevertedReceipts(sixtyReceipts);
    assert.equal(afterExplicitClear.length, 59);
    const forwardAfterClear = evaluateProposalReceiptCapacity(afterExplicitClear, {
      originOperation: 'manual',
      provenance: undefined,
    });
    assert.equal(forwardAfterClear.allowed, true);

    // INT-S03: 20 saved proposal drafts cap + explicit draft removal recovery
    const twentyDrafts = Array.from({ length: MAX_SAVED_PROPOSAL_DRAFTS }, (_, idx) => ({
      id: `draft-${idx + 1}`,
      title: `Draft ${idx + 1}`,
    })) as UnifiedProposal[];
    assert.equal(twentyDrafts.length, 20);
    const nineteenDrafts = removeSavedProposalDraftById(twentyDrafts, 'draft-1');
    assert.equal(nineteenDrafts.length, 19);
    assert.equal(nineteenDrafts.some((d) => d.id === 'draft-1'), false);
    assert.equal(MAX_PINNED_STORY_ELEMENTS, 12);
  });

  it('R1-01 (INT-S02): executeMetadataPersistence enforces truthful deferred storage acknowledgement across pending, failure, quota, CAS conflict, thrown rejection, and rapid two-edit sequence', async () => {
    const base = await createSaltLedgerSampleProject();
    let active: CreativeProject = { ...base, id: 'proj-meta', revision: 5, persistedRevision: 5, updatedAt: 1000 };
    const notifications: Array<string | null> = [];
    const epoch = 1;
    const deleted = false;

    // 1. Blocked by hydration gate -> returns false synchronously without mutating project or calling persistDurably
    let persistCalled = 0;
    const blockedRes = executeMetadataPersistence({
      guardAuthorWrite: () => true,
      canWriteWorkspace: () => false,
      getCurrentProject: () => active,
      buildUpdatedProject: (cur) => applyCreativeWorkspaceMetadataToProject(cur, { creativeLocks: [] }),
      onStageInMemory: (next) => { active = next; },
      persistDurably: async () => {
        persistCalled += 1;
        return { ok: true, saved: true, persistedRevision: 5 };
      },
      isSaveEpochCurrent: (_id, captured) => captured === epoch,
      getSaveEpoch: () => epoch,
      isDeleted: () => deleted,
      setStatusNotification: (msg) => notifications.push(msg),
      blockedStorageMessage: 'Storage is not ready.',
    });
    assert.equal(blockedRes, false);
    assert.equal(persistCalled, 0);
    assert.equal(active.persistedRevision, 5);
    assert.equal(notifications.at(-1), 'Storage is not ready.');

    // 2. Controllable deferred storage promise: pending state BEFORE resolution, durable success ONLY after resolution
    let resolveDeferred!: (res: StorageSaveResult) => void;
    const session1 = createCreativeSession(active, { title: 'Deferred Session 1' });
    const deferredPromise = executeMetadataPersistence({
      guardAuthorWrite: () => true,
      canWriteWorkspace: () => true,
      getCurrentProject: () => active,
      buildUpdatedProject: (cur) =>
        applyCreativeWorkspaceMetadataToProject(cur, { creativeSessions: [session1] }),
      onStageInMemory: (next) => { active = next; },
      persistDurably: () =>
        new Promise<StorageSaveResult>((resolve) => {
          resolveDeferred = resolve;
        }),
      isSaveEpochCurrent: (_id, captured) => captured === epoch,
      getSaveEpoch: () => epoch,
      isDeleted: () => deleted,
      setStatusNotification: (msg) => notifications.push(msg),
      notices: {
        pendingNotice: 'Staging session in memory (pending durable storage)…',
        persistedNotice: 'Created persistent session "Deferred Session 1".',
        failureFallbackNotice: 'Durable storage write failed.',
      },
    });
    assert.notEqual(deferredPromise, false);
    // While promise is pending: in-memory edit is present, persistedRevision is undefined, and only pendingNotice was emitted
    assert.equal(active.narrative?.creativeSessions?.[0]?.id, session1.id);
    assert.equal(active.persistedRevision, undefined);
    assert.equal(notifications.at(-1), 'Staging session in memory (pending durable storage)…');

    resolveDeferred({
      ok: true,
      saved: true,
      persistedRevision: 5,
      authoritativeStore: 'indexeddb',
    });
    assert.equal(await deferredPromise, true);
    assert.equal(notifications.at(-1), 'Created persistent session "Deferred Session 1".');

    // 3. Explicit rejection, quota failure, CAS conflict, and thrown promise must NEVER claim durable success
    const failureCases: Array<{ label: string; run: () => Promise<StorageSaveResult> }> = [
      {
        label: 'explicit rejection',
        run: async () => ({ ok: false, saved: false, error: 'IndexedDB write transaction aborted.' }),
      },
      {
        label: 'quota exceeded',
        run: async () => ({ ok: false, saved: false, quotaExceeded: true, error: 'QuotaExceededError: disk full.' }),
      },
      {
        label: 'CAS conflict',
        run: async () => ({ ok: false, saved: false, conflictDetected: true, error: 'CAS conflict at revision 5.' }),
      },
      {
        label: 'thrown rejection',
        run: async () => {
          throw new Error('Unexpected IndexedDB connection closure.');
        },
      },
    ];

    for (const testCase of failureCases) {
      const beforeCount = notifications.length;
      const promise = executeMetadataPersistence({
        guardAuthorWrite: () => true,
        canWriteWorkspace: () => true,
        getCurrentProject: () => active,
        buildUpdatedProject: (cur) =>
          applyCreativeWorkspaceMetadataToProject(cur, {
            creativeSessions: [createCreativeSession(cur, { title: `Fail Case ${testCase.label}` })],
          }),
        onStageInMemory: (next) => { active = next; },
        persistDurably: () => testCase.run(),
        isSaveEpochCurrent: (_id, captured) => captured === epoch,
        getSaveEpoch: () => epoch,
        isDeleted: () => deleted,
        setStatusNotification: (msg) => notifications.push(msg),
        notices: {
          pendingNotice: 'Pending save…',
          persistedNotice: 'Saved durably!',
          failureFallbackNotice: 'Fallback failure notice.',
        },
      });
      assert.notEqual(promise, false);
      const outcome = await promise;
      assert.equal(outcome, false, `Expected false for ${testCase.label}`);
      assert.equal(active.persistedRevision, undefined, `In-memory state must remain dirty after ${testCase.label}`);
      const recentNotices = notifications.slice(beforeCount);
      assert.equal(recentNotices.includes('Saved durably!'), false);
    }

    // 4. Two rapid same-revision metadata edits (P1 then P2): P1 completion must NOT mark P2 as durably saved,
    // and reconcileAsyncSaveAcknowledgement must preserve P2 in activeProject and savedProjects
    let resolveP1!: (res: StorageSaveResult) => void;
    let resolveP2!: (res: StorageSaveResult) => void;
    let savedList: CreativeProject[] = [active];

    const s1 = createCreativeSession(active, { title: 'Rapid Edit 1' });
    const p1Promise = executeMetadataPersistence({
      guardAuthorWrite: () => true,
      canWriteWorkspace: () => true,
      getCurrentProject: () => active,
      buildUpdatedProject: (cur) =>
        applyCreativeWorkspaceMetadataToProject(cur, { creativeSessions: [s1] }),
      onStageInMemory: (next) => {
        active = next;
        savedList = [next];
      },
      persistDurably: () =>
        new Promise<StorageSaveResult>((resolve) => {
          resolveP1 = resolve;
        }),
      isSaveEpochCurrent: (_id, captured) => captured === epoch,
      getSaveEpoch: () => epoch,
      isDeleted: () => deleted,
      setStatusNotification: (msg) => notifications.push(msg),
      notices: {
        persistedNotice: 'P1 Saved Durably',
      },
    });
    const stagedP1 = active;

    const s2 = createCreativeSession(active, { title: 'Rapid Edit 2' });
    const p2Promise = executeMetadataPersistence({
      guardAuthorWrite: () => true,
      canWriteWorkspace: () => true,
      getCurrentProject: () => active,
      buildUpdatedProject: (cur) =>
        applyCreativeWorkspaceMetadataToProject(cur, { creativeSessions: [s2, s1] }),
      onStageInMemory: (next) => {
        active = next;
        savedList = [next];
      },
      persistDurably: () =>
        new Promise<StorageSaveResult>((resolve) => {
          resolveP2 = resolve;
        }),
      isSaveEpochCurrent: (_id, captured) => captured === epoch,
      getSaveEpoch: () => epoch,
      isDeleted: () => deleted,
      setStatusNotification: (msg) => notifications.push(msg),
      notices: {
        persistedNotice: 'P2 Saved Durably',
      },
    });
    const stagedP2 = active;
    assert.equal(sameProjectVersion(stagedP1, stagedP2), false);

    // Resolve P1 while P2 is current in memory
    const ackP1 = { ...stagedP1, persistedRevision: 5 };
    const reconciledAfterP1 = reconcileAsyncSaveAcknowledgement({
      acknowledgedProject: ackP1,
      acknowledgedRevision: 5,
      currentActiveProject: active,
      savedProjects: savedList,
    });
    active = reconciledAfterP1.activeProject;
    savedList = reconciledAfterP1.savedProjects;
    resolveP1({ ok: true, saved: true, persistedRevision: 5, storedProject: ackP1 });

    // P1 must resolve to false because P2 superseded it before P1 acknowledged; P2 remains dirty (persistedRevision: undefined)
    assert.equal(await p1Promise, false);
    assert.equal(notifications.includes('P1 Saved Durably'), false);
    assert.equal(active.narrative?.creativeSessions?.length, 2);
    assert.equal(active.persistedRevision, undefined);
    assert.equal(savedList[0]?.narrative?.creativeSessions?.length, 2);

    // Now resolve P2 -> marks P2 durably saved at revision 5 and emits 'P2 Saved Durably'
    const ackP2 = { ...stagedP2, persistedRevision: 5 };
    const reconciledAfterP2 = reconcileAsyncSaveAcknowledgement({
      acknowledgedProject: ackP2,
      acknowledgedRevision: 5,
      currentActiveProject: active,
      savedProjects: savedList,
    });
    active = reconciledAfterP2.activeProject;
    savedList = reconciledAfterP2.savedProjects;
    resolveP2({ ok: true, saved: true, persistedRevision: 5, storedProject: ackP2 });

    assert.equal(await p2Promise, true);
    assert.equal(notifications.at(-1), 'P2 Saved Durably');
    assert.equal(active.persistedRevision, 5);
    assert.equal(savedList[0]?.persistedRevision, 5);
    assert.equal(savedList[0]?.narrative?.creativeSessions?.[0]?.title, 'Rapid Edit 2');
  });

  it('R1-02 & R1-03 (INT-S01 / INT-S03): enforces duplicate proposal intent idempotency vs divergent payload rejection, 60-receipt N+1 real selective-revert validation, repeat-revert rejection, and revert-of-revert chain cleanup', async () => {
    const project = await createSaltLedgerSampleProject();
    const firstSection = manuscriptSections(project)[0];
    assert.ok(firstSection, 'sample project has at least one section');

    // Build a valid UnifiedProposal with explicit idempotencyKey
    const proposalA = createUnifiedProposalEnvelope({
      project,
      originOperation: 'manual',
      title: 'Continuity Anchor Insert',
      rationale: 'Add continuity note to opening scene.',
      idempotencyKey: 'custom-intent-key-01',
      manuscriptHunks: [
        {
          id: 'hunk-r1-1',
          sectionId: firstSection.id,
          sectionTitle: firstSection.title,
          operation: 'insert',
          startOffset: firstSection.text.length,
          endOffset: firstSection.text.length,
          expectedText: '',
          replacementText: '\n\n[R1 Verification Note: The salt ledger remained sealed.]',
          rationale: 'Append verification note.',
          dependencyIds: [],
        },
      ],
      modelOperations: [],
    });

    const undo0 = createUndoRedoState(project.snapshot, project.revisions, project.undoHistory);
    const commit1 = prepareUnifiedProposalAtomicCommit(project, undo0, proposalA);
    assert.equal(commit1.ok, true);
    if (!commit1.ok) return;
    assert.equal(commit1.intentId, 'custom-intent-key-01');

    // Duplicate apply with identical intent against committed project is rejected as a safe no-op
    const duplicateSameBase = prepareUnifiedProposalAtomicCommit(
      { ...project, recentIntentIds: commit1.project.recentIntentIds },
      undo0,
      proposalA
    );
    assert.equal(duplicateSameBase.ok, false);
    if (!duplicateSameBase.ok) {
      assert.match(duplicateSameBase.message, /already been applied/i);
    }

    // Storage CAS level: identical state with same intentId is idempotent; divergent state with same intentId is a CAS conflict
    const storedAfterCommit1: CreativeProject = {
      ...commit1.project,
      recentIntentIds: mergeIntentIds(undefined, commit1.project, commit1.intentId, project.revision),
    };
    const casIdentical = evaluateCasConflict({
      existing: storedAfterCommit1,
      candidate: commit1.project,
      rawExpected: project.revision,
      intentId: commit1.intentId,
      forceOverwrite: false,
      storeLabel: 'IndexedDB',
    });
    assert.ok(casIdentical);
    assert.equal(casIdentical.ok, true);
    assert.equal(casIdentical.saved, true);
    assert.equal(casIdentical.idempotentHit, true);

    const divergentProposalSameKey = createUnifiedProposalEnvelope({
      project,
      originOperation: 'manual',
      title: 'Divergent Payload Same Key',
      rationale: 'Attempt to reuse custom-intent-key-01 with different text.',
      idempotencyKey: 'custom-intent-key-01',
      manuscriptHunks: [
        {
          id: 'hunk-r1-divergent',
          sectionId: firstSection.id,
          sectionTitle: firstSection.title,
          operation: 'insert',
          startOffset: firstSection.text.length,
          endOffset: firstSection.text.length,
          expectedText: '',
          replacementText: '\n\n[DIVERGENT PAYLOAD WITH SAME KEY]',
          rationale: 'Divergent replacement.',
          dependencyIds: [],
        },
      ],
      modelOperations: [],
    });
    const divergentEngineAttempt = prepareUnifiedProposalAtomicCommit(
      { ...project, recentIntentIds: commit1.project.recentIntentIds },
      undo0,
      divergentProposalSameKey
    );
    assert.equal(divergentEngineAttempt.ok, false);

    const divergentCommitFromCleanBase = prepareUnifiedProposalAtomicCommit(
      project,
      undo0,
      divergentProposalSameKey
    );
    assert.equal(divergentCommitFromCleanBase.ok, true);
    if (divergentCommitFromCleanBase.ok) {
      const casDivergent = evaluateCasConflict({
        existing: storedAfterCommit1,
        candidate: divergentCommitFromCleanBase.project,
        rawExpected: project.revision,
        intentId: commit1.intentId,
        forceOverwrite: false,
        storeLabel: 'IndexedDB',
      });
      assert.ok(casDivergent);
      assert.equal(casDivergent.ok, false);
      assert.equal(casDivergent.saved, false);
      assert.equal(casDivergent.conflictDetected, true);
      assert.match(casDivergent.error ?? '', /different operation content/i);
    }

    // Build real receipt for commit1
    const receipt1 = createAppliedProposalReceipt({
      appliedProposal: commit1.appliedProposal,
      inverseProposal: commit1.inverseProposal,
    });

    // Populate 59 additional synthetic receipts to reach the 60-receipt cap
    const fillerReceipts: AppliedProposalReceipt[] = Array.from({ length: 59 }, (_, i) => ({
      id: `filler-receipt-${i + 1}`,
      proposalId: `filler-prop-${i + 1}`,
      title: `Filler Proposal ${i + 1}`,
      originOperation: 'manual',
      baseRevision: i + 1,
      appliedAtRevision: i + 2,
      appliedAt: 2000 + i,
      patchDigest: `filler-digest-${i + 1}`,
      appliedManuscriptHunks: [],
      appliedModelOperations: [],
      inverseManuscriptHunks: [],
      inverseModelOperations: [],
    }));
    const projectAt60Cap: CreativeProject = {
      ...commit1.project,
      narrative: {
        ...commit1.project.narrative!,
        appliedProposalReceipts: [...fillerReceipts, receipt1],
      },
    };
    assert.equal(projectAt60Cap.narrative?.appliedProposalReceipts?.length, 60);

    // At 60-receipt cap:
    // (a) Invalid or missing revertedReceiptId on a selective-revert proposal MUST be rejected
    const fakeSelectiveRevert = {
      ...proposalA,
      originOperation: 'selective-revert' as const,
      provenance: { revertedReceiptId: 'non-existent-receipt-id', sourceAnchorIds: [] },
    };
    const fakeCapCheck = evaluateProposalReceiptCapacity(
      projectAt60Cap.narrative!.appliedProposalReceipts!,
      fakeSelectiveRevert
    );
    assert.equal(fakeCapCheck.allowed, false);
    assert.equal(fakeCapCheck.isSelectiveRevert, false);

    // (b) Real buildSafeSelectiveRevertProposal for receipt1 at 60-receipt cap is permitted (N+1 = 61)
    const revertPlan = buildSafeSelectiveRevertProposal(projectAt60Cap, receipt1);
    assert.equal(revertPlan.ok, true);
    assert.ok(revertPlan.proposal);
    const validCapCheck = evaluateProposalReceiptCapacity(
      projectAt60Cap.narrative!.appliedProposalReceipts!,
      revertPlan.proposal!
    );
    assert.equal(validCapCheck.allowed, true);
    assert.equal(validCapCheck.isSelectiveRevert, true);

    // Commit the real selective revert via prepareUnifiedProposalAtomicCommit
    const revertCommit = prepareUnifiedProposalAtomicCommit(
      projectAt60Cap,
      commit1.undoHistory,
      revertPlan.proposal!
    );
    assert.equal(revertCommit.ok, true);
    if (!revertCommit.ok) return;

    const revertReceipt = createAppliedProposalReceipt({
      appliedProposal: revertCommit.appliedProposal,
      inverseProposal: revertCommit.inverseProposal,
    });
    const receiptsAt61: AppliedProposalReceipt[] = [
      ...fillerReceipts,
      { ...receipt1, revertedByRevision: revertCommit.project.revision, revertedAt: Date.now() },
      revertReceipt,
    ];
    assert.equal(receiptsAt61.length, 61);

    // (c) Repeat selective-revert of an already-reverted receipt is rejected by both capacity gate and buildSafeSelectiveRevertProposal
    const repeatCapCheck = evaluateProposalReceiptCapacity(receiptsAt61, revertPlan.proposal!);
    assert.equal(repeatCapCheck.allowed, false);
    assert.equal(repeatCapCheck.isSelectiveRevert, false);
    const repeatPlan = buildSafeSelectiveRevertProposal(
      {
        ...revertCommit.project,
        narrative: { ...revertCommit.project.narrative!, appliedProposalReceipts: receiptsAt61 },
      },
      receiptsAt61.find((r) => r.id === receipt1.id)!
    );
    assert.equal(repeatPlan.ok, false);

    // (d) Revert-of-revert chain (+Δ -> -Δ -> +Δ): clearing reverted receipts removes the closed (+Δ, -Δ) pair
    // while preserving the live un-reverted re-apply tail receipt!
    const projectAt61: CreativeProject = {
      ...revertCommit.project,
      narrative: { ...revertCommit.project.narrative!, appliedProposalReceipts: receiptsAt61 },
    };
    const reapplyPlan = buildSafeSelectiveRevertProposal(projectAt61, revertReceipt);
    assert.equal(reapplyPlan.ok, true);
    assert.ok(reapplyPlan.proposal);
    const reapplyCommit = prepareUnifiedProposalAtomicCommit(
      projectAt61,
      revertCommit.undoHistory,
      reapplyPlan.proposal!
    );
    assert.equal(reapplyCommit.ok, true);
    if (!reapplyCommit.ok) return;
    const reapplyReceipt = createAppliedProposalReceipt({
      appliedProposal: reapplyCommit.appliedProposal,
      inverseProposal: reapplyCommit.inverseProposal,
    });

    const chainReceipts: AppliedProposalReceipt[] = [
      { ...receipt1, revertedByRevision: revertCommit.project.revision, revertedAt: 3000 },
      { ...revertReceipt, revertedByRevision: reapplyCommit.project.revision, revertedAt: 4000 },
      reapplyReceipt, // live un-reverted tail of revert-of-revert chain
    ];
    const clearedChain = filterClearedRevertedReceipts(chainReceipts);
    assert.deepEqual(
      clearedChain.map((r) => r.id),
      [reapplyReceipt.id],
      'Live un-reverted tail of revert-of-revert chain must be preserved so it remains revertible'
    );
    const revertTailPlan = buildSafeSelectiveRevertProposal(
      {
        ...reapplyCommit.project,
        narrative: { ...reapplyCommit.project.narrative!, appliedProposalReceipts: clearedChain },
      },
      clearedChain[0]
    );
    assert.equal(revertTailPlan.ok, true);

    // (e) 20-draft N+1 cap -> explicit removeSavedProposalDraftById -> new draft accepted -> reload round-trip
    const twentyDrafts: UnifiedProposal[] = Array.from({ length: MAX_SAVED_PROPOSAL_DRAFTS }, (_, i) =>
      createUnifiedProposalEnvelope({
        id: `saved-draft-${i + 1}`,
        project: reapplyCommit.project,
        originOperation: 'manual',
        title: `Saved Draft ${i + 1}`,
        rationale: `Rationale ${i + 1}`,
      })
    );
    assert.equal(twentyDrafts.length, 20);
    const draft21 = createUnifiedProposalEnvelope({
      id: 'saved-draft-21',
      project: reapplyCommit.project,
      originOperation: 'manual',
      title: 'Saved Draft 21',
      rationale: 'N+1 draft after cleanup',
    });
    const afterDraftDelete = [draft21, ...removeSavedProposalDraftById(twentyDrafts, 'saved-draft-1')];
    assert.equal(afterDraftDelete.length, 20);
    assert.equal(afterDraftDelete[0]?.id, 'saved-draft-21');
    assert.equal(afterDraftDelete.some((d) => d.id === 'saved-draft-1'), false);

    // (f) 12-pin N+1 cap -> explicit unpin -> new pin accepted -> reload round-trip via migrateProjectPayload
    const twelvePins = Array.from({ length: MAX_PINNED_STORY_ELEMENTS }, (_, i) => ({
      id: `pin-${i + 1}`,
      kind: 'entity' as const,
      targetId: `ent-${i + 1}`,
      label: `Pinned Element ${i + 1}`,
      pinnedAt: `2026-01-01T00:00:${String(i).padStart(2, '0')}.000Z`,
    }));
    assert.equal(twelvePins.length, 12);
    const afterUnpinAndRepin = [
      ...twelvePins.filter((p) => p.id !== 'pin-1'),
      {
        id: 'pin-13',
        kind: 'entity' as const,
        targetId: 'ent-13',
        label: 'Pinned Element 13',
        pinnedAt: '2026-01-01T00:01:00.000Z',
      },
    ];
    assert.equal(afterUnpinAndRepin.length, 12);

    // Reload round-trip of all three recovered collections via migrateProjectPayload
    const projectWithRecoveredCollections = applyCreativeWorkspaceMetadataToProject(
      {
        ...reapplyCommit.project,
        narrative: {
          ...reapplyCommit.project.narrative!,
          unifiedProposals: afterDraftDelete,
        },
      },
      {
        appliedProposalReceipts: [...fillerReceipts, ...clearedChain],
        pinnedElements: afterUnpinAndRepin,
      }
    );
    const reloadedProject = migrateProjectPayload(
      JSON.parse(JSON.stringify(projectWithRecoveredCollections))
    );
    assert.equal(reloadedProject.narrative?.unifiedProposals?.length, 20);
    assert.equal(reloadedProject.narrative?.unifiedProposals?.[0]?.id, 'saved-draft-21');
    assert.equal(reloadedProject.narrative?.appliedProposalReceipts?.length, 60);
    assert.equal(reloadedProject.narrative?.appliedProposalReceipts?.at(-1)?.id, reapplyReceipt.id);
    assert.equal(reloadedProject.narrative?.pinnedElements?.length, 12);
    assert.equal(reloadedProject.narrative?.pinnedElements?.at(-1)?.id, 'pin-13');
  });
});

