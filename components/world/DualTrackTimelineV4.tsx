import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import type { RelativeTemporalEdge, SceneChronologyRecord } from '../../shared/narrativeTypes';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import {
  extractTemporalCandidates,
  type TemporalCandidate,
} from '../../lib/narrative/intelligence/dateHelper';
import { buildDualTrackChronology } from '../../lib/narrative/intelligence/chronologyEngine';

export interface DualTrackTimelineV4Props {
  project: CreativeProject;
  allowedSectionIds?: ReadonlySet<string>;
  readOnly?: boolean;
  onSaveChronology?: (records: SceneChronologyRecord[], edges?: RelativeTemporalEdge[]) => void;
  onJumpToSection?: (sectionId: string) => void;
}

export const DualTrackTimelineV4: React.FC<DualTrackTimelineV4Props> = ({
  project,
  allowedSectionIds,
  readOnly = false,
  onSaveChronology,
  onJumpToSection,
}) => {
  const [viewMode, setViewMode] = useState<'dual' | 'table'>('dual');
  const [editingSectionId, setEditingSectionId] = useState<string>('');
  const [dateFormKind, setDateFormKind] =
    useState<SceneChronologyRecord['worldTimeKind']>('relative');
  const [dateIsoStart, setDateIsoStart] = useState('');
  const [dateDisplayLabel, setDateDisplayLabel] = useState('');
  const [datePrecision, setDatePrecision] =
    useState<SceneChronologyRecord['precision']>('unknown');
  const [dateCalendar, setDateCalendar] = useState('');
  const [isFlashback, setIsFlashback] = useState(false);
  const [isFlashforward, setIsFlashforward] = useState(false);

  const [relSourceId, setRelSourceId] = useState('');
  const [relRelation, setRelRelation] = useState<RelativeTemporalEdge['relation']>('before');
  const [relTargetId, setRelTargetId] = useState('');

  const sections = useMemo(
    () =>
      manuscriptSections(project).filter((s) =>
        allowedSectionIds ? allowedSectionIds.has(s.id) : true
      ),
    [project, allowedSectionIds]
  );

  const projection = useMemo(
    () => buildDualTrackChronology(project, { allowedSectionIds }),
    [project, allowedSectionIds]
  );

  const storedRecords = project.narrative?.chronologyRecords ?? [];
  const storedEdges = project.narrative?.relativeTemporalEdges ?? [];

  const activeSection = sections.find((s) => s.id === editingSectionId) ?? sections[0] ?? null;
  const dateCandidates = useMemo<TemporalCandidate[]>(() => {
    if (!activeSection) return [];
    return extractTemporalCandidates(activeSection.text, activeSection.id);
  }, [activeSection]);

  const applyCandidateToForm = (candidate: TemporalCandidate) => {
    setDateFormKind(candidate.suggestedKind);
    setDateIsoStart(candidate.suggestedIsoStart ?? '');
    setDateDisplayLabel(candidate.suggestedDisplayLabel);
    setDatePrecision(candidate.suggestedPrecision);
    setIsFlashback(candidate.isFlashbackCue);
  };

  const handleSaveSectionTime = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSection || readOnly || !onSaveChronology) return;
    const now = new Date().toISOString();
    const existing = storedRecords.find((r) => r.sectionId === activeSection.id);
    const updatedRecord: SceneChronologyRecord = {
      id: existing?.id ?? `chr_${activeSection.id}`,
      sectionId: activeSection.id,
      eventLabel: existing?.eventLabel ?? (activeSection.title || activeSection.kind),
      worldTimeKind: dateFormKind,
      isoStart: dateIsoStart.trim() || undefined,
      displayLabel:
        dateDisplayLabel.trim() || dateIsoStart.trim() || 'Unspecified story-world time',
      calendar: dateCalendar.trim() || undefined,
      precision: datePrecision,
      isFlashback,
      isFlashforward,
      epistemicKind: 'user-authored',
      provenance: dateCandidates.some((c) => c.suggestedDisplayLabel === dateDisplayLabel)
        ? 'date-helper'
        : 'authored',
      confirmedByAuthor: true,
      sourceAnchors: existing?.sourceAnchors ?? [],
      updatedAt: now,
    };
    const nextRecords = existing
      ? storedRecords.map((r) => (r.sectionId === activeSection.id ? updatedRecord : r))
      : [...storedRecords, updatedRecord];
    onSaveChronology(nextRecords, storedEdges);
  };

  const handleAddRelativeEdge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!relSourceId || !relTargetId || relSourceId === relTargetId || readOnly || !onSaveChronology) {
      return;
    }
    // Ensure both referenced sections have a record if needed
    const ensureRecordFor = (id: string, list: SceneChronologyRecord[]) => {
      if (list.some((r) => r.id === id)) return list;
      const node = projection.presentationTrack.find((n) => n.recordId === id);
      if (!node) return list;
      return [
        ...list,
        {
          id: node.recordId,
          sectionId: node.sectionId,
          eventLabel: node.eventLabel,
          worldTimeKind: node.worldTimeKind,
          displayLabel: node.displayLabel,
          precision: node.precision,
          isFlashback: node.isFlashback,
          isFlashforward: node.isFlashforward,
          epistemicKind: 'user-authored' as const,
          provenance: 'authored' as const,
          confirmedByAuthor: true,
          sourceAnchors: [],
          updatedAt: new Date().toISOString(),
        },
      ];
    };
    let nextRecords = ensureRecordFor(relSourceId, [...storedRecords]);
    nextRecords = ensureRecordFor(relTargetId, nextRecords);

    const newEdge: RelativeTemporalEdge = {
      id: `relt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sourceRecordId: relSourceId,
      targetRecordId: relTargetId,
      relation: relRelation,
      evidence: '',
      epistemicKind: 'user-authored',
      confirmedByAuthor: true,
      updatedAt: new Date().toISOString(),
    };
    onSaveChronology(nextRecords, [...storedEdges, newEdge]);
  };

  const allNodes = projection.presentationTrack;
  const maxNodes = Math.max(
    projection.presentationTrack.length,
    projection.chronologicalTrack.length,
    1
  );
  const svgHeight = maxNodes * 72 + 28;

  const presYByRecordId = new Map<string, number>();
  projection.presentationTrack.forEach((n, idx) => presYByRecordId.set(n.recordId, idx * 72 + 34));
  const worldYByRecordId = new Map<string, number>();
  projection.chronologicalTrack.forEach((n, idx) => worldYByRecordId.set(n.recordId, idx * 72 + 34));

  return (
    <div data-testid="world-dual-timeline-v4" className="flex h-full min-h-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-canvas/70 px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70">
        <div>
          <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Dual-Track Chronology (V4)
          </span>
          <span className="ml-2 text-pcc-muted dark:text-pcc-dark-muted">
            Presentation Order vs Story-World Time. Missing dates stay explicitly Undated — never alphabetized or guessed.
          </span>
        </div>
        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'dual' ? 'table' : 'dual'))}
          className="rounded border border-pcc-line bg-pcc-surface px-2.5 py-1 text-[11px] font-semibold dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
        >
          {viewMode === 'dual' ? 'Accessible Table View' : 'Dual-Track View'}
        </button>
      </div>

      {projection.conflicts.length > 0 && (
        <div
          role="alert"
          data-testid="temporal-conflict-alert"
          className="rounded-lg border border-pcc-danger-ink/50 bg-pcc-danger px-3 py-2 text-xs text-pcc-danger-ink dark:border-pcc-dark-danger-ink/50 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
        >
          <strong>Chronology Conflict(s):</strong>{' '}
          {projection.conflicts.map((c) => c.description).join(' ')}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,2.1fr)_minmax(260px,1fr)]">
        {/* Main Dual-Track Area */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {viewMode === 'table' ? (
            <div className="overflow-x-auto rounded-lg border border-pcc-line dark:border-pcc-dark-line">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-pcc-canvas text-pcc-muted dark:bg-pcc-dark-canvas dark:text-pcc-dark-muted">
                  <tr>
                    <th className="px-2.5 py-2">Pres. #</th>
                    <th className="px-2.5 py-2">Scene</th>
                    <th className="px-2.5 py-2">World Rank</th>
                    <th className="px-2.5 py-2">Story-World Time</th>
                    <th className="px-2.5 py-2">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pcc-line/60 dark:divide-pcc-dark-line/60">
                  {projection.presentationTrack.map((node) => (
                    <tr key={node.recordId}>
                      <td className="px-2.5 py-2 font-mono tabular-nums">#{node.presentationIndex}</td>
                      <th scope="row" className="px-2.5 py-2 font-semibold">
                        {node.sectionTitle}
                      </th>
                      <td className="px-2.5 py-2 font-mono tabular-nums">
                        {node.worldOrderRank ? `W#${node.worldOrderRank}` : 'Undated'}
                      </td>
                      <td className="px-2.5 py-2">{node.displayLabel}</td>
                      <td className="px-2.5 py-2 text-[11px]">
                        {node.isFlashback ? 'Flashback ' : ''}
                        {node.isFlashforward ? 'Flashforward ' : ''}
                        {node.inConflictCycle ? 'Cycle conflict' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_56px_minmax(0,1fr)] items-start gap-1 rounded-lg border border-pcc-line bg-pcc-canvas/50 p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/50">
              {/* Track 1: Presentation Order */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                  Presentation Order (Reading Sequence)
                </div>
                {projection.presentationTrack.map((node) => (
                  <div
                    key={node.recordId}
                    className={`min-h-[62px] rounded-lg border p-2 text-xs ${
                      editingSectionId === node.sectionId
                        ? 'border-pcc-action bg-pcc-draft dark:border-pcc-dark-action dark:bg-pcc-dark-draft'
                        : 'border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-surface'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-bold tabular-nums text-pcc-action dark:text-pcc-dark-action">
                        #{node.presentationIndex}
                      </span>
                      <span className="truncate font-semibold">{node.sectionTitle}</span>
                      {onJumpToSection && (
                        <button
                          type="button"
                          onClick={() => onJumpToSection(node.sectionId)}
                          className="text-[10px] text-pcc-action hover:underline dark:text-pcc-dark-action"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
                      <span>{node.displayLabel}</span>
                      <button
                        type="button"
                        onClick={() => setEditingSectionId(node.sectionId)}
                        className="underline"
                      >
                        Set time
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* SVG Connectors for non-linear links */}
              <svg width="56" height={svgHeight} className="mt-5 shrink-0" aria-hidden="true">
                {projection.nonLinearLinks.map((link) => {
                  const y1 = presYByRecordId.get(link.recordId);
                  const y2 = worldYByRecordId.get(link.recordId);
                  if (y1 === undefined || y2 === undefined) return null;
                  return (
                    <path
                      key={link.id}
                      d={`M 2 ${y1} C 28 ${y1}, 28 ${y2}, 54 ${y2}`}
                      fill="none"
                      stroke={link.kind === 'flashback' ? 'var(--accent-belief)' : 'var(--accent-primary)'}
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                    />
                  );
                })}
              </svg>

              {/* Track 2: Chronological World Order */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-pcc-muted dark:text-pcc-dark-muted">
                  Story-World Time ({projection.chronologicalTrack.length} Ordered)
                </div>
                {projection.chronologicalTrack.length === 0 ? (
                  <p className="rounded border border-dashed border-pcc-line p-3 text-[11px] text-pcc-muted dark:border-pcc-dark-line dark:text-pcc-dark-muted">
                    No anchored ISO dates or relative order links yet. Use the Date Helper on the right to extract dates from your prose or add relative order links.
                  </p>
                ) : (
                  projection.chronologicalTrack.map((node) => (
                    <div
                      key={node.recordId}
                      className={`min-h-[62px] rounded-lg border p-2 text-xs ${
                        node.inConflictCycle
                          ? 'border-pcc-danger-ink bg-pcc-danger dark:border-pcc-dark-danger-ink dark:bg-pcc-dark-danger'
                          : 'border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-bold tabular-nums text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
                          W#{node.worldOrderRank}
                        </span>
                        <span className="truncate font-semibold">{node.sectionTitle}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
                        <span>{node.displayLabel}</span>
                        <span>
                          {node.isFlashback ? 'Flashback' : node.isFlashforward ? 'Flashforward' : `Pres #${node.presentationIndex}`}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Undated / Ambiguous Lane */}
          {projection.undatedOrAmbiguousLane.length > 0 && (
            <div className="rounded-lg border border-pcc-line bg-pcc-surface p-2.5 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
              <div className="mb-1.5 text-[11px] font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                Undated / Ambiguous Timeline Lane ({projection.undatedOrAmbiguousLane.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {projection.undatedOrAmbiguousLane.map((n) => (
                  <button
                    key={n.recordId}
                    type="button"
                    onClick={() => setEditingSectionId(n.sectionId)}
                    className="rounded border border-dashed border-pcc-line bg-pcc-canvas px-2 py-0.5 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  >
                    #{n.presentationIndex} {n.sectionTitle} ({n.displayLabel})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Drawer: Multilingual Date Helper (UIC-03) & Relative Link Builder */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
          {!readOnly && onSaveChronology && activeSection ? (
            <>
              <form onSubmit={handleSaveSectionTime} className="space-y-2 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
                <div className="font-semibold">
                  Multilingual Date Helper
                </div>
                <select
                  aria-label="Select scene to date"
                  value={activeSection.id}
                  onChange={(e) => setEditingSectionId(e.target.value)}
                  className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                >
                  {sections.map((s, idx) => (
                    <option key={s.id} value={s.id}>
                      #{idx + 1} {s.title || `Untitled ${s.kind}`}
                    </option>
                  ))}
                </select>

                {dateCandidates.length > 0 && (
                  <div className="space-y-1 rounded border border-pcc-action/35 bg-pcc-draft p-2 dark:border-pcc-dark-action/35 dark:bg-pcc-dark-draft">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-pcc-action dark:text-pcc-dark-action">
                      Detected Date/Time Cues in Prose ({dateCandidates.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {dateCandidates.slice(0, 6).map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => applyCandidateToForm(cand)}
                          title={cand.ambiguityNote || cand.suggestedIsoStart || cand.suggestedDisplayLabel}
                          className="rounded border border-pcc-action/35 bg-pcc-surface px-1.5 py-0.5 text-[10px] hover:border-pcc-action dark:border-pcc-dark-action/35 dark:bg-pcc-dark-surface"
                        >
                          “{cand.matchedText}” ({cand.suggestedPrecision})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="World time kind"
                    value={dateFormKind}
                    onChange={(e) =>
                      setDateFormKind(e.target.value as SceneChronologyRecord['worldTimeKind'])
                    }
                    className="min-w-0 rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  >
                    <option value="absolute">Absolute Date</option>
                    <option value="interval">Date Interval</option>
                    <option value="relative">Relative Time</option>
                    <option value="uncertain">Uncertain</option>
                    <option value="unknown">Unknown</option>
                  </select>
                  <select
                    aria-label="Time precision"
                    value={datePrecision}
                    onChange={(e) =>
                      setDatePrecision(e.target.value as SceneChronologyRecord['precision'])
                    }
                    className="min-w-0 rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  >
                    <option value="exact">Exact Timestamp</option>
                    <option value="day">Day</option>
                    <option value="month">Month</option>
                    <option value="year">Year</option>
                    <option value="season">Season</option>
                    <option value="era">Era</option>
                    <option value="relative">Relative</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>

                <input
                  type="text"
                  value={dateDisplayLabel}
                  onChange={(e) => setDateDisplayLabel(e.target.value)}
                  placeholder="Story-world display label (e.g., 14 Ekim, Üçüncü Gün)"
                  className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                />
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={dateIsoStart}
                    onChange={(e) => setDateIsoStart(e.target.value)}
                    placeholder="ISO (YYYY-MM-DD)"
                    className="min-w-0 rounded border border-pcc-line bg-pcc-canvas px-2 py-1 font-mono text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  />
                  <input
                    type="text"
                    value={dateCalendar}
                    onChange={(e) => setDateCalendar(e.target.value)}
                    placeholder="Calendar (optional)"
                    className="min-w-0 rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                  />
                </div>

                <div className="flex flex-wrap gap-3 text-[11px]">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={isFlashback}
                      onChange={(e) => setIsFlashback(e.target.checked)}
                    />
                    Flashback
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={isFlashforward}
                      onChange={(e) => setIsFlashforward(e.target.checked)}
                    />
                    Flashforward
                  </label>
                </div>

                <button
                  type="submit"
                  className="w-full rounded bg-pcc-action px-3 py-1.5 text-xs font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
                >
                  Confirm &amp; Save Scene Time
                </button>
              </form>

              <form onSubmit={handleAddRelativeEdge} className="space-y-2">
                <div className="font-semibold">Relative Chronology Link</div>
                <select
                  aria-label="Earlier or source event"
                  value={relSourceId}
                  onChange={(e) => setRelSourceId(e.target.value)}
                  className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                >
                  <option value="">Select first scene…</option>
                  {allNodes.map((n) => (
                    <option key={n.recordId} value={n.recordId}>
                      #{n.presentationIndex} {n.sectionTitle}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Temporal relation"
                  value={relRelation}
                  onChange={(e) =>
                    setRelRelation(e.target.value as RelativeTemporalEdge['relation'])
                  }
                  className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                >
                  <option value="before">occurs BEFORE</option>
                  <option value="after">occurs AFTER</option>
                  <option value="simultaneous">SIMULTANEOUS with</option>
                  <option value="during">DURING</option>
                </select>
                <select
                  aria-label="Target scene"
                  value={relTargetId}
                  onChange={(e) => setRelTargetId(e.target.value)}
                  className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas"
                >
                  <option value="">Select second scene…</option>
                  {allNodes.map((n) => (
                    <option key={n.recordId} value={n.recordId}>
                      #{n.presentationIndex} {n.sectionTitle}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!relSourceId || !relTargetId || relSourceId === relTargetId}
                  className="w-full rounded border border-pcc-control/70 bg-pcc-canvas px-3 py-1.5 text-xs font-semibold hover:bg-pcc-mat disabled:opacity-45 dark:border-pcc-dark-control/70 dark:bg-pcc-dark-canvas dark:hover:bg-pcc-dark-mat"
                >
                  Save Relative Order Link
                </button>
              </form>
            </>
          ) : (
            <p className="rounded border border-pcc-stale-ink/35 bg-pcc-stale p-2 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
              Chronology editing is paused under the active Reader Boundary.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
};
