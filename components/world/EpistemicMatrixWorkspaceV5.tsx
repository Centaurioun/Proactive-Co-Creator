import React, { useMemo, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import type {
  EpistemicKnowledgeState,
  EpistemicStateAssertion,
} from '../../shared/narrativeTypes';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import {
  buildEpistemicMatrixProjection,
  type EpistemicMatrixCell,
} from '../../lib/narrative/intelligence/epistemicMatrix';

export interface EpistemicMatrixWorkspaceV5Props {
  project: CreativeProject;
  readerCutoffOrder: number | null;
  readerCutoffCharOffset: number | null;
  allowedEntityIds?: ReadonlySet<string>;
  readOnly?: boolean;
  onSaveEpistemicAssertions?: (next: EpistemicStateAssertion[]) => void;
  onJumpToSection?: (sectionId: string) => void;
}

const STATE_DISPLAY: Record<EpistemicKnowledgeState, { label: string; glyph: string; tone: string }> = {
  knows: {
    label: 'Knows',
    glyph: '●',
    tone: 'bg-pcc-evidence text-pcc-evidence-ink border-pcc-evidence-ink/35 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink dark:border-pcc-dark-evidence-ink/35',
  },
  suspects: {
    label: 'Suspects',
    glyph: '◆',
    tone: 'bg-pcc-stale text-pcc-stale-ink border-pcc-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink dark:border-pcc-dark-stale-ink/35',
  },
  believes: {
    label: 'Believes',
    glyph: '◐',
    tone: 'bg-pcc-draft text-pcc-action border-pcc-action/35 dark:bg-pcc-dark-draft dark:text-pcc-dark-action dark:border-pcc-dark-action/35',
  },
  reported: {
    label: 'Reported',
    glyph: '◇',
    tone: 'bg-pcc-inference text-pcc-inference-ink border-pcc-inference-ink/35 dark:bg-pcc-dark-inference dark:text-pcc-dark-inference-ink dark:border-pcc-dark-inference-ink/35',
  },
  'explicit-nonknowledge': {
    label: 'Explicitly Unaware',
    glyph: '✕',
    tone: 'bg-pcc-danger text-pcc-danger-ink border-pcc-danger-ink/35 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink dark:border-pcc-dark-danger-ink/35',
  },
  unrecorded: {
    label: 'Unrecorded',
    glyph: '◌',
    tone: 'bg-pcc-canvas text-pcc-muted border-pcc-line dark:bg-pcc-dark-canvas dark:text-pcc-dark-muted dark:border-pcc-dark-line',
  },
};

export const EpistemicMatrixWorkspaceV5: React.FC<EpistemicMatrixWorkspaceV5Props> = ({
  project,
  readerCutoffOrder,
  readerCutoffCharOffset,
  allowedEntityIds,
  readOnly = false,
  onSaveEpistemicAssertions,
  onJumpToSection,
}) => {
  const [stateFilter, setStateFilter] = useState<'all' | EpistemicKnowledgeState | 'false-belief'>('all');
  const [selectedCell, setSelectedCell] = useState<EpistemicMatrixCell | null>(null);

  const [holderId, setHolderId] = useState('reader');
  const [claimLabel, setClaimLabel] = useState('');
  const [claimText, setClaimText] = useState('');
  const [newState, setNewState] = useState<EpistemicKnowledgeState>('knows');
  const [sectionId, setSectionId] = useState('');
  const [evidenceQuote, setEvidenceQuote] = useState('');
  const [contradictsCanonClaimId, setContradictsCanonClaimId] = useState('');

  const sections = useMemo(() => manuscriptSections(project), [project]);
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

  const matrix = useMemo(
    () =>
      buildEpistemicMatrixProjection(project, {
        readerCutoffOrder,
        readerCutoffCharOffset,
        allowedEntityIds,
        stateFilter,
      }),
    [project, readerCutoffOrder, readerCutoffCharOffset, allowedEntityIds, stateFilter]
  );

  const storedAssertions = project.narrative?.epistemicAssertions ?? [];
  const allRows = [matrix.readerRow, ...matrix.characterRows];

  const handleAddAssertion = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !onSaveEpistemicAssertions || !claimLabel.trim()) return;
    const holderName =
      holderId === 'reader'
        ? 'Reader (Presentation Knowledge)'
        : characters.find((c) => (c.id ?? c.name) === holderId)?.name ?? holderId;
    const secIdx = sectionId ? sections.findIndex((s) => s.id === sectionId) : -1;
    const assertion: EpistemicStateAssertion = {
      id: `ep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      holderId,
      holderName,
      claimKey: claimLabel.trim().toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/gi, '_').slice(0, 48) || `claim_${Date.now()}`,
      claimLabel: claimLabel.trim(),
      claimText: claimText.trim() || claimLabel.trim(),
      state: newState,
      asOfSectionId: sectionId || undefined,
      asOfPresentationOrder: secIdx >= 0 ? secIdx + 1 : undefined,
      sectionId: sectionId || undefined,
      evidenceQuote: evidenceQuote.trim() || undefined,
      contradictsCanonClaimId: contradictsCanonClaimId.trim() || undefined,
      confirmedByAuthor: true,
      updatedAt: new Date().toISOString(),
    };
    onSaveEpistemicAssertions([...storedAssertions, assertion]);
    setClaimLabel('');
    setClaimText('');
    setEvidenceQuote('');
    setContradictsCanonClaimId('');
  };

  return (
    <div data-testid="world-epistemic-matrix-v5" className="flex h-full min-h-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-canvas/70 px-3 py-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70">
        <div>
          <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
            Character &amp; Reader Knowledge Matrix (V5)
          </span>
          <span className="ml-2 text-pcc-muted dark:text-pcc-dark-muted">
            Separates canon facts from character beliefs, suspicions, explicit ignorance, and dramatic irony.
          </span>
        </div>
        <select
          aria-label="Filter epistemic states"
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value as typeof stateFilter)}
          className="rounded border border-pcc-line bg-pcc-surface px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
        >
          <option value="all">All States</option>
          <option value="knows">Knows</option>
          <option value="suspects">Suspects</option>
          <option value="believes">Believes</option>
          <option value="reported">Reported</option>
          <option value="explicit-nonknowledge">Explicitly Unaware</option>
          <option value="false-belief">False Belief (Contradicts Canon)</option>
          <option value="unrecorded">Unrecorded</option>
        </select>
      </div>

      {matrix.hiddenAssertionsCount > 0 && (
        <div
          data-testid="epistemic-hidden-count"
          className="rounded border border-pcc-stale-ink/35 bg-pcc-stale px-3 py-1.5 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink"
        >
          Reader Boundary active: {matrix.hiddenAssertionsCount} post-cutoff assertion(s) and their claims are concealed.
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(250px,0.95fr)]">
        {/* Matrix Grid */}
        <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-pcc-line bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
          {matrix.columns.length === 0 ? (
            <div className="flex h-full min-h-[200px] items-center justify-center p-6 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
              No knowledge claims recorded within the current scope. Record character or Reader knowledge assertions on the right (or verify Canon beliefs in World).
            </div>
          ) : (
            <table role="grid" className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-pcc-mat text-pcc-secondary dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary">
                <tr>
                  <th scope="col" className="border-b border-r border-pcc-line px-3 py-2 font-semibold dark:border-pcc-dark-line">
                    Holder
                  </th>
                  {matrix.columns.map((col) => (
                    <th
                      key={col.claimKey}
                      scope="col"
                      className="min-w-[140px] border-b border-r border-pcc-line px-2.5 py-2 dark:border-pcc-dark-line"
                    >
                      <div className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                        {col.claimLabel}
                      </div>
                      <div className="text-[10px] font-normal">
                        {col.canonStatus}
                        {col.firstRevealedOrder ? ` · Scene #${col.firstRevealedOrder}` : ''}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-pcc-line/60 dark:divide-pcc-dark-line/60">
                {allRows.map((row) => (
                  <tr
                    key={row.holderId}
                    className={
                      row.isReaderRow
                        ? 'bg-pcc-draft/60 dark:bg-pcc-dark-draft/60'
                        : undefined
                    }
                  >
                    <th
                      scope="row"
                      className="border-r border-pcc-line px-3 py-2 font-semibold dark:border-pcc-dark-line"
                    >
                      {row.holderName}
                    </th>
                    {matrix.columns.map((col) => {
                      const cell = row.cellsByClaimKey[col.claimKey];
                      const meta = STATE_DISPLAY[cell?.state ?? 'unrecorded'];
                      return (
                        <td
                          key={col.claimKey}
                          className="border-r border-pcc-line p-1.5 align-top dark:border-pcc-dark-line"
                        >
                          {cell && (
                            <button
                              type="button"
                              onClick={() => setSelectedCell(cell)}
                              className={`w-full rounded border px-2 py-1 text-left text-[11px] transition hover:ring-1 hover:ring-pcc-focus dark:hover:ring-pcc-dark-focus ${
                                cell.isFalseBelief
                                  ? 'border-pcc-danger-ink/60 bg-pcc-danger text-pcc-danger-ink dark:border-pcc-dark-danger-ink/60 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink'
                                  : meta.tone
                              }`}
                            >
                              <div className="font-semibold">
                                <span aria-hidden="true" className="mr-1">{cell.isFalseBelief ? '⚠' : meta.glyph}</span>
                                {cell.isFalseBelief ? `False Belief (${meta.label})` : meta.label}
                              </div>
                              {cell.asOfPresentationOrder && (
                                <div className="text-[10px] opacity-80">
                                  As of Scene #{cell.asOfPresentationOrder}
                                </div>
                              )}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Right Panel: Inspected Cell + Assertion Form */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-lg border border-pcc-line bg-pcc-surface p-3 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-surface">
          {selectedCell && (
            <div className="space-y-1.5 rounded border border-pcc-line bg-pcc-mat/60 p-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/60">
              <div className="text-[10px] font-semibold uppercase text-pcc-muted dark:text-pcc-dark-muted">
                {selectedCell.holderName} · {selectedCell.state}
              </div>
              <div className="font-semibold">{selectedCell.claimKey}</div>
              {selectedCell.isFalseBelief && selectedCell.contradictsCanonText && (
                <div className="rounded border border-pcc-danger-ink/40 bg-pcc-danger p-1.5 text-[11px] text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink">
                  <strong>Corroborated False Belief:</strong> Contradicts canon ({selectedCell.contradictsCanonText})
                </div>
              )}
              {selectedCell.evidenceQuote && (
                <blockquote className="rounded border border-pcc-line bg-pcc-surface px-2.5 py-1.5 text-[11px] italic text-pcc-secondary dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary">
                  “{selectedCell.evidenceQuote}”
                </blockquote>
              )}
              {selectedCell.sectionId && onJumpToSection && (
                <button
                  type="button"
                  onClick={() => onJumpToSection(selectedCell.sectionId!)}
                  className="text-[11px] font-semibold text-pcc-action hover:underline dark:text-pcc-dark-action"
                >
                  Open Source Scene →
                </button>
              )}
            </div>
          )}

          {!readOnly && onSaveEpistemicAssertions ? (
            <form onSubmit={handleAddAssertion} className="space-y-2">
              <div className="font-semibold">Record Knowledge Assertion</div>
              <select
                aria-label="Knowledge holder"
                value={holderId}
                onChange={(e) => setHolderId(e.target.value)}
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              >
                <option value="reader">Reader (Presentation Knowledge)</option>
                {characters.map((c) => (
                  <option key={c.id ?? c.name} value={c.id ?? c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={claimLabel}
                onChange={(e) => setClaimLabel(e.target.value)}
                placeholder="Claim title (e.g., Identity of the Informant)"
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
              <textarea
                rows={2}
                value={claimText}
                onChange={(e) => setClaimText(e.target.value)}
                placeholder="Claim detail / proposition…"
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Epistemic state"
                  value={newState}
                  onChange={(e) => setNewState(e.target.value as EpistemicKnowledgeState)}
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="knows">Knows</option>
                  <option value="suspects">Suspects</option>
                  <option value="believes">Believes</option>
                  <option value="reported">Reported</option>
                  <option value="explicit-nonknowledge">Explicitly Unaware</option>
                </select>
                <select
                  aria-label="As-of scene"
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  className="rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
                >
                  <option value="">As-of scene (required for Reader mode)</option>
                  {sections.map((s, idx) => (
                    <option key={s.id} value={s.id}>
                      #{idx + 1} {s.title || s.kind}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={evidenceQuote}
                onChange={(e) => setEvidenceQuote(e.target.value)}
                placeholder="Supporting quote…"
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
              <input
                type="text"
                value={contradictsCanonClaimId}
                onChange={(e) => setContradictsCanonClaimId(e.target.value)}
                placeholder="Optional contradicted canon ID / note"
                className="w-full rounded border border-pcc-line bg-pcc-canvas px-2 py-1 text-[11px] dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
              />
              <button
                type="submit"
                disabled={!claimLabel.trim()}
                className="w-full rounded bg-pcc-action px-3 py-1.5 text-xs font-semibold text-pcc-action-contrast hover:bg-pcc-action-hover disabled:opacity-45 dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover"
              >
                Save Assertion
              </button>
            </form>
          ) : (
            <p className="rounded border border-pcc-stale-ink/35 bg-pcc-stale p-2 text-[11px] text-pcc-stale-ink dark:border-pcc-dark-stale-ink/35 dark:bg-pcc-dark-stale dark:text-pcc-dark-stale-ink">
              Assertion authoring is disabled while Reader Perspective filtering is active.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
};
