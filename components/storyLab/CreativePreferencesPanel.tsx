import React, { useMemo, useState } from 'react';
import {
  Compass,
  Dna,
  Download,
  Flame,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from './StoryLabIcons';
import type { CreativeProject } from '../../shared/types';
import type { CreativeIntensityLevel } from '../../shared/creativeSessionTypes';
import type { CreativeLock } from '../../shared/unifiedProposalTypes';
import type {
  CreativeCompassState,
  CreativeDnaPreferences,
  CreativePreferenceMode,
} from '../../shared/storyLabTypes';
import {
  CREATIVE_INTENSITY_DESCRIPTORS,
  addCreativeConstraintRow,
  clearGeneralCreativeDna,
  createDefaultCreativeDna,
  exportCreativeDnaJson,
  getProjectCreativeCompass,
  importCreativeDnaJson,
  promoteConstraintRowToHardLock,
  readGeneralCreativeDna,
  removeCreativeConstraintRow,
  resolveEffectiveCreativeDna,
  toggleCreativeConstraintRow,
  updateCreativeCompass,
  writeGeneralCreativeDna,
} from '../../lib/narrative/creative/creativePreferencesEngine';

interface CreativePreferencesPanelProps {
  project: CreativeProject;
  onSaveCompass: (nextCompass: CreativeCompassState) => void;
  onSaveLocks: (nextLocks: CreativeLock[]) => void;
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
}

export const CreativePreferencesPanel: React.FC<CreativePreferencesPanelProps> = ({
  project,
  onSaveCompass,
  onSaveLocks,
}) => {
  const compass = useMemo(() => getProjectCreativeCompass(project), [project]);
  const [generalDna, setGeneralDna] = useState<CreativeDnaPreferences | null>(() =>
    readGeneralCreativeDna()
  );

  // Local draft fields for smooth editing before saving
  const [direction, setDirection] = useState(compass.currentDirection);
  const [atmosphere, setAtmosphere] = useState(compass.desiredAtmosphere);
  const [focus, setFocus] = useState(compass.activeFocus);

  const [themesText, setThemesText] = useState(compass.projectDna.favoriteThemes.join(', '));
  const [toneText, setToneText] = useState(compass.projectDna.toneKeywords.join(', '));
  const [archetypesText, setArchetypesText] = useState(
    compass.projectDna.favoriteArchetypes.join(', ')
  );
  const [avoidTropesText, setAvoidTropesText] = useState(compass.projectDna.avoidTropes.join(', '));
  const [pacingText, setPacingText] = useState(compass.projectDna.preferredPacing);
  const [styleText, setStyleText] = useState(compass.projectDna.narrativeStyle);

  // Repeatable constraint inputs
  const [newConstraintLabel, setNewConstraintLabel] = useState('');
  const [newConstraintDetail, setNewConstraintDetail] = useState('');
  const [newConstraintTarget, setNewConstraintTarget] = useState('');
  const [newConstraintKind, setNewConstraintKind] = useState<'advisory' | 'hard-lock-candidate'>(
    'advisory'
  );

  // Import/Export JSON feedback
  const [dnaImportOpen, setDnaImportOpen] = useState(false);
  const [dnaImportJson, setDnaImportJson] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resolution = useMemo(
    () => resolveEffectiveCreativeDna(compass, generalDna),
    [compass, generalDna]
  );
  const projectLocks = project.narrative?.creativeLocks ?? [];

  const handleSaveDirectionAndDna = () => {
    setErrorMessage(null);
    const next = updateCreativeCompass(
      compass,
      {
        currentDirection: direction,
        desiredAtmosphere: atmosphere,
        activeFocus: focus,
        projectDna: {
          favoriteThemes: parseCommaList(themesText),
          toneKeywords: parseCommaList(toneText),
          favoriteArchetypes: parseCommaList(archetypesText),
          avoidTropes: parseCommaList(avoidTropesText),
          preferredPacing: pacingText.trim(),
          narrativeStyle: styleText.trim(),
        },
      },
      `Updated Compass ("${direction.slice(0, 60)}") & Project Creative DNA`
    );
    onSaveCompass(next);
    setStatusMessage('Saved Creative Compass & Project Creative DNA to this project.');
  };

  const handleIntensityChange = (level: CreativeIntensityLevel) => {
    const next = updateCreativeCompass(
      compass,
      { intensity: level },
      `Set Creative Intensity to ${CREATIVE_INTENSITY_DESCRIPTORS[level].label}`
    );
    onSaveCompass(next);
    setStatusMessage(
      `Creative Intensity set to ${CREATIVE_INTENSITY_DESCRIPTORS[level].label} (literary risk preference only).`
    );
  };

  const handlePreferenceModeChange = (mode: CreativePreferenceMode) => {
    const next = updateCreativeCompass(
      compass,
      { projectDna: { preferenceMode: mode } },
      `Creative DNA preference mode set to "${mode}"`
    );
    onSaveCompass(next);
    setStatusMessage(`Creative DNA mode switched to "${mode.toUpperCase()}".`);
  };

  const handleToggleGeneralOptIn = (enabled: boolean) => {
    const next = updateCreativeCompass(
      compass,
      { useGeneralDnaOptIn: enabled },
      enabled
        ? 'Opted in to General Creative DNA fallback for this project'
        : 'Isolated project from General Creative DNA'
    );
    onSaveCompass(next);
    setStatusMessage(
      enabled
        ? 'General Creative DNA opt-in enabled (project settings still take priority).'
        : 'General Creative DNA isolated — this project uses ONLY its own settings.'
    );
  };

  const handleSaveToGeneralDna = () => {
    const ok = writeGeneralCreativeDna(compass.projectDna);
    if (ok) {
      setGeneralDna(readGeneralCreativeDna());
      setStatusMessage(
        'Copied current Project Creative DNA to your browser General Profile (other projects must opt in explicitly).'
      );
    } else {
      setErrorMessage('Could not persist General Creative DNA in browser storage.');
    }
  };

  const handleClearGeneralDna = () => {
    clearGeneralCreativeDna();
    setGeneralDna(null);
    setStatusMessage('Cleared General Creative DNA profile.');
  };

  const handleResetProjectDna = () => {
    const fresh = createDefaultCreativeDna();
    setThemesText('');
    setToneText('');
    setArchetypesText('');
    setAvoidTropesText('');
    setPacingText(fresh.preferredPacing);
    setStyleText(fresh.narrativeStyle);
    const next = updateCreativeCompass(
      compass,
      { projectDna: fresh },
      'Reset Project Creative DNA to neutral defaults'
    );
    onSaveCompass(next);
    setStatusMessage('Reset Project Creative DNA to neutral defaults.');
  };

  const handleExportDna = () => {
    const exported = exportCreativeDnaJson(compass.projectDna);
    setDnaImportJson(exported);
    setDnaImportOpen(true);
    setStatusMessage('Exported Project Creative DNA JSON below.');
  };

  const handleImportDna = () => {
    setErrorMessage(null);
    try {
      const parsed = importCreativeDnaJson(dnaImportJson);
      setThemesText(parsed.favoriteThemes.join(', '));
      setToneText(parsed.toneKeywords.join(', '));
      setArchetypesText(parsed.favoriteArchetypes.join(', '));
      setAvoidTropesText(parsed.avoidTropes.join(', '));
      setPacingText(parsed.preferredPacing);
      setStyleText(parsed.narrativeStyle);
      const next = updateCreativeCompass(
        compass,
        { projectDna: parsed },
        'Imported Project Creative DNA from JSON'
      );
      onSaveCompass(next);
      setDnaImportOpen(false);
      setStatusMessage('Imported Project Creative DNA JSON cleanly.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? `Invalid Creative DNA JSON: ${err.message}` : 'Invalid JSON format.'
      );
    }
  };

  const handleAddConstraint = () => {
    if (!newConstraintLabel.trim()) return;
    const next = addCreativeConstraintRow(compass, {
      kind: newConstraintKind,
      label: newConstraintLabel,
      detail: newConstraintDetail,
      targetEntityOrSection: newConstraintTarget,
    });
    onSaveCompass(next);
    setNewConstraintLabel('');
    setNewConstraintDetail('');
    setNewConstraintTarget('');
    setStatusMessage('Added creative constraint row.');
  };

  const handlePromoteToHardLock = (rowId: string) => {
    const res = promoteConstraintRowToHardLock(project, compass, rowId);
    if (!res) return;
    onSaveCompass(res.compass);
    onSaveLocks([...projectLocks, res.createdLock]);
    setStatusMessage(
      `Promoted constraint into an enforced Hard Structural Lock ("${res.createdLock.targetLabel}"). E3 will deterministically block violations.`
    );
  };

  return (
    <div className="space-y-6" data-testid="creative-preferences-panel">
      {/* Status / Error Banner */}
      {statusMessage && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
          {errorMessage}
        </div>
      )}

      {/* 1. Creative Compass */}
      <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-stone-900">Creative Compass</h3>
              <p className="text-xs text-stone-500">
                Explicit, editable story direction guiding Creative Studio and Story Lab.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSaveDirectionAndDna}
            className="rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
          >
            Save Compass &amp; DNA
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">Current Story Direction</span>
            <textarea
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs text-stone-900 focus:border-amber-600 focus:bg-white focus:outline-none"
              placeholder="e.g., Slow-burn mystery anchored in character guilt"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">Desired Atmosphere</span>
            <textarea
              value={atmosphere}
              onChange={(e) => setAtmosphere(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs text-stone-900 focus:border-amber-600 focus:bg-white focus:outline-none"
              placeholder="e.g., Rain-soaked archival tension, understated dialogue"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">Active Focus</span>
            <textarea
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs text-stone-900 focus:border-amber-600 focus:bg-white focus:outline-none"
              placeholder="e.g., Connect the stopped 03:17 watch with Chapter 7's signal"
            />
          </label>
        </div>
      </section>

      {/* 2. Creative Intensity (Literary Risk ONLY — NOT model temperature/reasoning) */}
      <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-700" />
            <div>
              <h3 className="text-sm font-semibold text-stone-900">
                Creative Intensity (Literary Risk Preference)
              </h3>
              <p className="text-xs text-stone-500">
                Controls creative boldness of suggestions ONLY. Never overrides provider model,
                reasoning depth, or temperature.
              </p>
            </div>
          </div>
          <span className="rounded-md bg-stone-100 px-2 py-1 text-[11px] font-medium text-stone-700">
            Active: {CREATIVE_INTENSITY_DESCRIPTORS[compass.intensity].label}
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          {(['subtle', 'balanced', 'bold', 'radical'] as CreativeIntensityLevel[]).map((level) => {
            const desc = CREATIVE_INTENSITY_DESCRIPTORS[level];
            const selected = compass.intensity === level;
            return (
              <button
                key={level}
                type="button"
                onClick={() => handleIntensityChange(level)}
                aria-pressed={selected}
                className={`flex flex-col items-start rounded-lg border p-3 text-left transition ${
                  selected
                    ? 'border-amber-600 bg-amber-50/70 ring-1 ring-amber-600'
                    : 'border-stone-200 bg-stone-50/50 hover:border-stone-300 hover:bg-white'
                }`}
              >
                <span className="text-xs font-semibold text-stone-900">{desc.label}</span>
                <span className="mt-1 text-[11px] leading-snug text-stone-600">
                  {desc.shortRule}
                </span>
                <span className="mt-2 border-t border-stone-200/70 pt-1.5 text-[10px] italic text-stone-500">
                  Ex: {desc.exampleTransformation}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Project Creative DNA + Strict Opt-In General Creative DNA */}
      <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2">
            <Dna className="h-4 w-4 text-teal-700" />
            <div>
              <h3 className="text-sm font-semibold text-stone-900">
                Creative DNA (Explicit Author Preferences)
              </h3>
              <p className="text-xs text-stone-500">
                Strictly author-entered; never auto-inferred or leaked across projects without
                explicit opt-in.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['follow', 'blend', 'challenge'] as CreativePreferenceMode[]).map((mode) => {
              const active = compass.projectDna.preferenceMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handlePreferenceModeChange(mode)}
                  aria-pressed={active}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize ${
                    active
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {mode === 'follow'
                    ? 'Follow Preferences'
                    : mode === 'blend'
                      ? 'Blend'
                      : 'Challenge Me'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">
              Favorite Themes (comma-separated)
            </span>
            <input
              type="text"
              value={themesText}
              onChange={(e) => setThemesText(e.target.value)}
              placeholder="memory, betrayal, fractured time"
              className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs text-stone-900"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">
              Tone Keywords (comma-separated)
            </span>
            <input
              type="text"
              value={toneText}
              onChange={(e) => setToneText(e.target.value)}
              placeholder="noir, restrained, atmospheric"
              className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs text-stone-900"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">
              Favorite Archetypes (comma-separated)
            </span>
            <input
              type="text"
              value={archetypesText}
              onChange={(e) => setArchetypesText(e.target.value)}
              placeholder="reluctant archivist, unreliable mentor"
              className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs text-stone-900"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">
              Avoided Tropes (comma-separated)
            </span>
            <input
              type="text"
              value={avoidTropesText}
              onChange={(e) => setAvoidTropesText(e.target.value)}
              placeholder="amnesia reset, deus ex machina"
              className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs text-stone-900"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">Preferred Pacing</span>
            <input
              type="text"
              value={pacingText}
              onChange={(e) => setPacingText(e.target.value)}
              className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs text-stone-900"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">Narrative Style Note</span>
            <input
              type="text"
              value={styleText}
              onChange={(e) => setStyleText(e.target.value)}
              className="w-full rounded-lg border border-stone-200 px-3 py-1.5 text-xs text-stone-900"
            />
          </label>
        </div>

        {/* General Profile Isolation Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-3">
          <div className="space-y-0.5">
            <label className="flex items-center gap-2 text-xs font-medium text-stone-800">
              <input
                type="checkbox"
                checked={compass.useGeneralDnaOptIn}
                onChange={(e) => handleToggleGeneralOptIn(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-stone-300 text-teal-700"
              />
              Opt in to General Creative DNA fallback for this project
            </label>
            <p className="text-[11px] text-stone-500">
              Active resolution:{' '}
              <span className="font-medium text-stone-700">{resolution.sourceLabel}</span>
              {generalDna
                ? ` · Browser General Profile saved (${generalDna.favoriteThemes.length} theme(s))`
                : ' · No General Profile saved yet'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveToGeneralDna}
              className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
            >
              Copy to General Profile
            </button>
            {generalDna && (
              <button
                type="button"
                onClick={handleClearGeneralDna}
                className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100"
              >
                Clear General Profile
              </button>
            )}
            <button
              type="button"
              onClick={handleExportDna}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
            >
              <Download className="h-3 w-3" /> Export JSON
            </button>
            <button
              type="button"
              onClick={() => setDnaImportOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
            >
              <Upload className="h-3 w-3" /> Import JSON
            </button>
            <button
              type="button"
              onClick={handleResetProjectDna}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        </div>

        {dnaImportOpen && (
          <div className="mt-3 space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
            <label className="block text-xs font-medium text-stone-700">
              Creative DNA JSON (Inspect, copy, or paste to import)
            </label>
            <textarea
              value={dnaImportJson}
              onChange={(e) => setDnaImportJson(e.target.value)}
              rows={5}
              className="w-full rounded border border-stone-300 bg-white p-2 font-mono text-[11px] text-stone-800"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDnaImportOpen(false)}
                className="rounded-md border border-stone-300 px-3 py-1 text-xs text-stone-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleImportDna}
                className="rounded-md bg-teal-700 px-3 py-1 text-xs font-medium text-white hover:bg-teal-800"
              >
                Apply Imported DNA
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 4. Repeatable Constraints + Promote to Hard Structural Lock */}
      <section className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <Lock className="h-4 w-4 text-stone-800" />
          <div>
            <h3 className="text-sm font-semibold text-stone-900">
              Repeatable Constraints &amp; Hard Structural Locks
            </h3>
            <p className="text-xs text-stone-500">
              Advisory rows guide prompts; promote any critical rule to a Hard Structural Lock so
              E3 deterministically blocks violations.
            </p>
          </div>
        </div>

        <div className="mb-4 grid gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 md:grid-cols-12">
          <input
            type="text"
            value={newConstraintLabel}
            onChange={(e) => setNewConstraintLabel(e.target.value)}
            placeholder="Constraint rule (e.g., Elena must survive Act III)"
            aria-label="New constraint rule label"
            className="rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs md:col-span-4"
          />
          <input
            type="text"
            value={newConstraintTarget}
            onChange={(e) => setNewConstraintTarget(e.target.value)}
            placeholder="Target character/scene (optional)"
            aria-label="New constraint target"
            className="rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs md:col-span-3"
          />
          <select
            value={newConstraintKind}
            onChange={(e) =>
              setNewConstraintKind(e.target.value as 'advisory' | 'hard-lock-candidate')
            }
            aria-label="Constraint type"
            className="rounded-md border border-stone-200 bg-white px-2 py-1.5 text-xs md:col-span-3"
          >
            <option value="advisory">Advisory Guidance</option>
            <option value="hard-lock-candidate">Hard Lock Candidate</option>
          </select>
          <button
            type="button"
            onClick={handleAddConstraint}
            className="inline-flex items-center justify-center gap-1 rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
          <input
            type="text"
            value={newConstraintDetail}
            onChange={(e) => setNewConstraintDetail(e.target.value)}
            placeholder="Optional detail or condition..."
            aria-label="New constraint detail"
            className="rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs md:col-span-12"
          />
        </div>

        {compass.constraints.length === 0 ? (
          <p className="text-xs text-stone-500">
            No repeatable creative constraints added yet. Add as many rows as needed above.
          </p>
        ) : (
          <div className="space-y-2">
            {compass.constraints.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="checkbox"
                      checked={row.active}
                      onChange={() => onSaveCompass(toggleCreativeConstraintRow(compass, row.id))}
                      aria-label={`Toggle constraint ${row.label}`}
                    />
                    <span
                      className={`text-xs font-medium ${
                        row.active ? 'text-stone-900' : 'text-stone-400 line-through'
                      }`}
                    >
                      {row.label}
                    </span>
                    {row.linkedLockId ? (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                        <ShieldAlert className="h-3 w-3" /> Enforced Hard Lock
                      </span>
                    ) : (
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                        {row.kind === 'hard-lock-candidate' ? 'Lock Candidate' : 'Advisory'}
                      </span>
                    )}
                  </div>
                  {(row.targetEntityOrSection || row.detail) && (
                    <p className="mt-0.5 pl-5 text-[11px] text-stone-500">
                      {row.targetEntityOrSection ? `[${row.targetEntityOrSection}] ` : ''}
                      {row.detail}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {!row.linkedLockId && (
                    <button
                      type="button"
                      onClick={() => handlePromoteToHardLock(row.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100"
                    >
                      <Lock className="h-3 w-3" /> Promote to Hard Lock
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSaveCompass(removeCreativeConstraintRow(compass, row.id))}
                    aria-label={`Remove constraint ${row.label}`}
                    className="rounded-md border border-stone-200 p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Recent Compass Evolution History */}
      {compass.history.length > 0 && (
        <section className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-stone-700">
            <Sparkles className="h-3.5 w-3.5 text-amber-700" />
            Recent Direction History
          </div>
          <ul className="space-y-1 text-[11px] text-stone-600">
            {compass.history.slice(0, 6).map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2">
                <span className="truncate">{h.summary}</span>
                <span className="shrink-0 text-[10px] text-stone-400">
                  {h.intensity} · {new Date(h.timestamp).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
