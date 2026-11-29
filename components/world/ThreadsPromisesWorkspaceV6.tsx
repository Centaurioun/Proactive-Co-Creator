import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import type { NarrativeThreadRecord } from '../../shared/narrativeTypes';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import { buildThreadsAndPromisesProjection } from '../../lib/narrative/intelligence/threadTracker';

export interface ThreadsPromisesWorkspaceV6Props {
  project: CreativeProject;
  allowedSectionIds?: ReadonlySet<string>;
  allowedEntityIds?: ReadonlySet<string>;
  readOnly?: boolean;
  onSaveThreads?: (next: NarrativeThreadRecord[]) => void;
  onJumpToSection?: (sectionId: string) => void;
}

export const ThreadsPromisesWorkspaceV6: React.FC<ThreadsPromisesWorkspaceV6Props> = ({
  project,
  allowedSectionIds,
  allowedEntityIds,
  readOnly = false,
  onSaveThreads,
  onJumpToSection,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | NarrativeThreadRecord['kind']>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | NarrativeThreadRecord['status']>('all');

  const [newKind, setNewKind] = useState<NarrativeThreadRecord['kind']>('promise');
  const [newTitle, setNewTitle] = useState('');
  const [newStatus, setNewStatus] = useState<NarrativeThreadRecord['status']>('open');
  const [newDesc, setNewDesc] = useState('');
  const [setupSectionId, setSetupSectionId] = useState('');
  const [payoffSectionId, setPayoffSectionId] = useState('');
  const [charEntityId, setCharEntityId] = useState('');

  const sections = useMemo(
    () =>
      manuscriptSections(project).filter((s) =>
        allowedSectionIds ? allowedSectionIds.has(s.id) : true
      ),
    [project, allowedSectionIds]
  );

  const characters = useMemo(
    () =>
      project.snapshot.entities.filter(
        (e) =>
          e.category === 'character' &&
          !e.excluded &&
          (!allowedEntityIds || (e.id ? allowedEntityIds.has(e.id) : true))
      ),
    [project.snapshot.entities, allowedEntityIds]
  );

  const projection = useMemo(
    () =>
      buildThreadsAndPromisesProjection(project, {
        allowedSectionIds,
        allowedEntityIds,
        kindFilter,
        statusFilter,
      }),
    [project, allowedSectionIds, allowedEntityIds, kindFilter, statusFilter]
  );

  const storedThreads = project.narrative?.narrativeThreads ?? [];

  const handleAddThread = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !onSaveThreads || !newTitle.trim()) return;
    const record: NarrativeThreadRecord = {
      id: `thr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: newKind,
      title: newTitle.trim(),
      description: newDesc.trim(),
      status: newStatus,
      characterEntityId: charEntityId || undefined,
      setupAnchors: setupSectionId ? [{ sectionId: setupSectionId }] : [],
      reminderAnchors: [],
      payoffAnchors: payoffSectionId ? [{ sectionId: payoffSectionId }] : [],
      updatedAt: new Date().toISOString(),
    };
    onSaveThreads([...storedThreads, record]);
    setNewTitle('');
    setNewDesc('');
    setSetupSectionId('');
    setPayoffSectionId('');
  };

  const handleStatusChange = (threadId: string, nextStatus: NarrativeThreadRecord['status']) => {
    if (readOnly || !onSaveThreads) return;
    onSaveThreads(
      storedThreads.map((t) =>
        t.id === threadId
          ? { ...t, status: nextStatus, updatedAt: new Date().toISOString() }
          : t
      )
    );
  };

  const handleDeleteThread = (threadId: string) => {
    if (readOnly || !onSaveThreads) return;
    onSaveThreads(storedThreads.filter((t) => t.id !== threadId));
  };

  return (
    <div data-testid="world-threads-promises-v6" className="flex h-full min-h-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-canvas/70 px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Themes, Promises &amp; Threads (V6)
          </span>
          <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
            {projection.summary.openPromises} open · {projection.summary.paidOffOrResolved} paid off ·{' '}
            {projection.summary.deliberateMysteries} deliberate mysteries ·{' '}
            {projection.summary.themesAndMotifs} themes/motifs
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <select
            aria-label="Filter thread kind"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
            className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
          >
            <option value="all">All Kinds</option>
            <option value="promise">Promises</option>
            <option value="thread">Plot Threads</option>
            <option value="theme">Themes</option>
            <option value="motif">Motifs</option>
            <option value="goal">Character Goals</option>
          </select>
          <select
            aria-label="Filter thread status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="escalated">Escalated</option>
            <option value="paid-off">Paid Off</option>
            <option value="resolved">Resolved</option>
            <option value="deliberate-mystery">Deliberate Mystery</option>
            <option value="abandoned">Abandoned</option>
          </select>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,2.1fr)_minmax(250px,0.95fr)]">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {/* Setup -> Reminders -> Payoff Thread Cards */}
          {projection.threads.length === 0 ? (
            <div className="rounded-lg border border-pcc-line bg-pcc-surface p-6 text-center text-xs text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-muted">
              No tracked narrative threads or promises match this filter. Add a promise, plot thread, motif, or character goal on the right.
            </div>
          ) : (
            <div className="space-y-2.5">
              {projection.threads.map(({ record, stages, characterName, openGapCount }) => (
                <article
                  key={record.id}
                  className="space-y-2 rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] uppercase text-pcc-muted dark:text-pcc-dark-muted">
                          {record.kind}
                        </span>
                        <h3 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                          {record.title}
                        </h3>
                        {characterName && (
                          <span className="text-[11px] text-pcc-action dark:text-pcc-dark-action">
                            · {characterName}
                          </span>
                        )}
                      </div>
                      {record.description && (
                        <p className="mt-0.5 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                          {record.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {record.status === 'deliberate-mystery' ? (
                        <span className="rounded border border-pcc-inference-ink/35 bg-pcc-inference px-2 py-0.5 text-[10px] font-semibold text-pcc-inference-ink dark:border-pcc-dark-inference-ink/35 dark:bg-pcc-dark-inference dark:text-pcc-dark-inference-ink">
                          Deliberate Mystery
                        </span>
                      ) : openGapCount > 0 ? (
                        <span className="rounded border border-pcc-stale-ink/35 bg-pcc-stale px-2 py-0.5 text-[10px] font-semibold text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
                          Open Payoff Gap
                        </span>
                      ) : null}

                      {!readOnly && onSaveThreads && (
                        <select
                          aria-label={`Update status for ${record.title}`}
                          value={record.status}
                          onChange={(e) =>
                            handleStatusChange(
                              record.id,
                              e.target.value as NarrativeThreadRecord['status']
                            )
                          }
                          className="rounded border border-pcc-control/70 bg-pcc-canvas px-1.5 py-0.5 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                        >
                          <option value="open">Open</option>
                          <option value="escalated">Escalated</option>
                          <option value="paid-off">Paid Off</option>
                          <option value="resolved">Resolved</option>
                          <option value="deliberate-mystery">Deliberate Mystery</option>
                          <option value="abandoned">Abandoned</option>
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Setup -> Reminders -> Payoff Timeline Strip */}
                  {stages.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-pcc-line/60 pt-2 text-[11px] dark:border-pcc-dark-line/60">
                      {stages.map((st, idx) => (
                        <button
                          key={`${st.stage}_${st.sectionId}_${idx}`}
                          type="button"
                          onClick={() => onJumpToSection?.(st.sectionId)}
                          className="rounded border border-pcc-line bg-pcc-canvas px-2 py-0.5 text-left hover:border-pcc-action dark:border-pcc-dark-line dark:bg-pcc-dark-canvas dark:hover:border-pcc-dark-action"
                        >
                          <span className="font-semibold uppercase text-[10px] text-pcc-action dark:text-pcc-dark-action">
                            {st.stage}
                          </span>{' '}
                          #{st.presentationOrder} {st.sectionTitle}
                        </button>
                      ))}
                    </div>
                  )}

                  {!readOnly && onSaveThreads && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleDeleteThread(record.id)}
                        className="text-[10px] text-pcc-danger-ink hover:underline dark:text-pcc-dark-danger-ink"
                      >
                        Remove Thread
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {/* Descriptive Scene Cadence Breakdown (No Invented Quality Scores) */}
          <div className="rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
            <h3 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Descriptive Scene Cadence ({projection.sceneCadence.length} scenes)
            </h3>
            <p className="mb-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
              Measurable length, dialogue share, and active thread density per scene (no invented numeric scores).
            </p>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-pcc-line text-pcc-muted dark:border-pcc-dark-line dark:text-pcc-dark-muted">
                    <th className="py-1 pr-2">#</th>
                    <th className="py-1 pr-2">Scene</th>
                    <th className="py-1 pr-2 tabular-nums">Words</th>
                    <th className="py-1 pr-2 tabular-nums">Dialogue</th>
                    <th className="py-1 pr-2 tabular-nums">Threads</th>
                    <th className="py-1">Cadence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pcc-line/50 dark:divide-pcc-dark-line/50">
                  {projection.sceneCadence.map((row) => (
                    <tr key={row.sectionId}>
                      <td className="py-1 pr-2 font-mono tabular-nums">#{row.presentationOrder}</td>
                      <th scope="row" className="py-1 pr-2 font-medium">
                        {row.sectionTitle}
                      </th>
                      <td className="py-1 pr-2 tabular-nums">{row.wordCount}</td>
                      <td className="py-1 pr-2 tabular-nums">{Math.round(row.dialogueRatio * 100)}%</td>
                      <td className="py-1 pr-2 tabular-nums">{row.activeThreadCount}</td>
                      <td className="py-1 text-pcc-muted dark:text-pcc-dark-muted">{row.pacingLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Form: Add Thread / Promise / Goal */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
          {projection.storyBibleThemes.length > 0 && (
            <div className="space-y-1 border-b border-pcc-line pb-2.5 text-[11px] dark:border-pcc-dark-line">
              <div className="font-semibold">Story Bible Themes</div>
              <p className="text-pcc-muted dark:text-pcc-dark-muted">
                {projection.storyBibleThemes.join(' · ')}
              </p>
            </div>
          )}

          {!readOnly && onSaveThreads ? (
            <form onSubmit={handleAddThread} className="space-y-2">
              <div className="font-semibold">Track Thread, Promise, or Goal</div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Thread kind"
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as NarrativeThreadRecord['kind'])}
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="promise">Narrative Promise</option>
                  <option value="thread">Plot Thread</option>
                  <option value="theme">Theme</option>
                  <option value="motif">Motif</option>
                  <option value="goal">Character Goal</option>
                </select>
                <select
                  aria-label="Thread initial status"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as NarrativeThreadRecord['status'])}
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="open">Open</option>
                  <option value="escalated">Escalated</option>
                  <option value="paid-off">Paid Off</option>
                  <option value="deliberate-mystery">Deliberate Mystery</option>
                </select>
              </div>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Promise, thread, or goal title…"
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Notes on stakes, payoff, or echoes…"
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
              <select
                aria-label="Related character"
                value={charEntityId}
                onChange={(e) => setCharEntityId(e.target.value)}
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <option value="">Optional character link…</option>
                {characters.map((c) => (
                  <option key={c.id ?? c.name} value={c.id ?? c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Setup scene"
                  value={setupSectionId}
                  onChange={(e) => setSetupSectionId(e.target.value)}
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="">Setup scene…</option>
                  {sections.map((s, idx) => (
                    <option key={s.id} value={s.id}>
                      #{idx + 1} {s.title || s.kind}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Payoff scene"
                  value={payoffSectionId}
                  onChange={(e) => setPayoffSectionId(e.target.value)}
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="">Payoff scene…</option>
                  {sections.map((s, idx) => (
                    <option key={s.id} value={s.id}>
                      #{idx + 1} {s.title || s.kind}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="w-full rounded bg-pcc-action px-3 py-1.5 text-xs font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover disabled:opacity-45 dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
              >
                Add Thread Record
              </button>
            </form>
          ) : (
            <p className="rounded border border-pcc-stale-ink/35 bg-pcc-stale p-2 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
              Thread authoring is disabled while Reader Perspective filtering is active.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
};
