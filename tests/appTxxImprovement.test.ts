import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildReaderScopedProjection,
  buildReaderScopedProjectView,
  getPinnedStoryElementDisplayLabel,
  guardActionUnderReaderScope,
} from '../lib/narrative/readerScope.ts';
import { manuscriptSections } from '../lib/narrative/manuscriptModel.ts';
import { createSaltLedgerSampleProject } from '../lib/narrative/sample/saltLedgerSample.ts';
import { CompanionPinnedElements } from '../components/companion/CompanionPinnedElements.tsx';
import { executeNavigationWithFlush } from '../lib/controller/navigationFlush.ts';
import { resolveProposalModalProject } from '../lib/controller/projectListSync.ts';
import { cancelOperationTicket, createAiTicketAuthority } from '../lib/controller/aiTicketCoordinator.ts';
import { mergeReportedOperationActivity } from '../lib/controller/useOperationActivity.ts';
import type { CreativeProject } from '../shared/types.ts';

describe('PCC-APP-01 App boundary regressions', () => {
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

  it('keeps late operation reports attached to the originating project and revision', () => {
    const report = {
      id: 'backup-op-1',
      projectId: 'project-a',
      revision: 7,
      label: 'Encrypted backup',
      category: 'backup' as const,
      phase: 'completed' as const,
      durableSaved: true,
    };
    const previous = mergeReportedOperationActivity({ ...report, phase: 'running', durableSaved: undefined }, undefined, 10);
    const completed = mergeReportedOperationActivity(report, previous, 20);

    assert.equal(completed.projectId, 'project-a');
    assert.equal(completed.revision, 7);
    assert.equal(completed.startedAt, 10);
    assert.equal(completed.updatedAt, 20);
  });

});
