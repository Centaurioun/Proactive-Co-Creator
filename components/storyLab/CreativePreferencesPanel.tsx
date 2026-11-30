import React, { useMemo, useState } from 'react';
import {
  Compass,
  Dna,
  Download,
  Flame,
  Lock,
  Plus,
  RotateCcw,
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
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
  AtelierAsyncBanner,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface CreativePreferencesPanelProps {
  project: CreativeProject;
  onSaveCompass: (nextCompass: CreativeCompassState) => boolean | Promise<boolean> | void;
  onSaveLocks: (nextLocks: CreativeLock[]) => boolean | Promise<boolean> | void;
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

  const applySaveFeedback = (
    result: boolean | Promise<boolean> | void,
    pendingMsg: string,
    persistedMsg: string,
    failedMsg = 'Change remains in memory, but durable storage failed. Retry storage or export a backup.'
  ) => {
    if (result === false) {
      setStatusMessage(null);
      setErrorMessage('Workspace writes are currently blocked.');
      return false;
    }
    if (typeof result === 'object' && result !== null && 'then' in result) {
      setErrorMessage(null);
      setStatusMessage(pendingMsg);
      void result.then(
        (persisted) => {
          if (persisted === true) {
            setErrorMessage(null);
            setStatusMessage(persistedMsg);
          } else {
            setStatusMessage(null);
            setErrorMessage(failedMsg);
          }
        },
        () => {
          setStatusMessage(null);
          setErrorMessage(failedMsg);
        }
      );
      return true;
    }
    setErrorMessage(null);
    setStatusMessage(persistedMsg);
    return true;
  };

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
    applySaveFeedback(
      onSaveCompass(next),
      'Staging Creative Compass & Project Creative DNA in memory (pending durable storage)…',
      'Saved Creative Compass & Project Creative DNA to this project.'
    );
  };

  const handleIntensityChange = (level: CreativeIntensityLevel) => {
    const next = updateCreativeCompass(
      compass,
      { intensity: level },
      `Set Creative Intensity to ${CREATIVE_INTENSITY_DESCRIPTORS[level].label}`
    );
    applySaveFeedback(
      onSaveCompass(next),
      `Setting Creative Intensity to ${CREATIVE_INTENSITY_DESCRIPTORS[level].label} in memory (pending durable storage)…`,
      `Creative Intensity set to ${CREATIVE_INTENSITY_DESCRIPTORS[level].label} (literary risk preference only).`
    );
  };

  const handlePreferenceModeChange = (mode: CreativePreferenceMode) => {
    const next = updateCreativeCompass(
      compass,
      { projectDna: { preferenceMode: mode } },
      `Creative DNA preference mode set to "${mode}"`
    );
    applySaveFeedback(
      onSaveCompass(next),
      `Switching Creative DNA mode to "${mode.toUpperCase()}" in memory (pending durable storage)…`,
      `Creative DNA mode switched to "${mode.toUpperCase()}".`
    );
  };

  const handleToggleGeneralOptIn = (enabled: boolean) => {
    const next = updateCreativeCompass(
      compass,
      { useGeneralDnaOptIn: enabled },
      enabled
        ? 'Opted in to General Creative DNA fallback for this project'
        : 'Isolated project from General Creative DNA'
    );
    applySaveFeedback(
      onSaveCompass(next),
      'Updating General Creative DNA opt-in in memory (pending durable storage)…',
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
    applySaveFeedback(
      onSaveCompass(next),
      'Resetting Project Creative DNA in memory (pending durable storage)…',
      'Reset Project Creative DNA to neutral defaults.'
    );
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
      setDnaImportOpen(false);
      applySaveFeedback(
        onSaveCompass(next),
        'Importing Project Creative DNA in memory (pending durable storage)…',
        'Imported Project Creative DNA JSON cleanly.'
      );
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
    const ok = applySaveFeedback(
      onSaveCompass(next),
      'Staging creative constraint row in memory (pending durable storage)…',
      'Added creative constraint row.'
    );
    if (!ok) return;
    setNewConstraintLabel('');
    setNewConstraintDetail('');
    setNewConstraintTarget('');
  };

  const handlePromoteToHardLock = (rowId: string) => {
    const res = promoteConstraintRowToHardLock(project, compass, rowId);
    if (!res) return;
    void onSaveCompass(res.compass);
    applySaveFeedback(
      onSaveLocks([...projectLocks, res.createdLock]),
      `Promoting constraint "${res.createdLock.targetLabel}" to Hard Structural Lock in memory (pending durable storage)…`,
      `Promoted constraint into an enforced Hard Structural Lock ("${res.createdLock.targetLabel}"). E3 will deterministically block violations.`
    );
  };

  return (
    <div className="space-y-6 text-pcc-ink dark:text-pcc-dark-ink" data-testid="creative-preferences-panel">
      {/* Status / Error Banner */}
      {statusMessage && (
        <AtelierAsyncBanner tone="canon" phaseLabel={statusMessage} />
      )}
      {errorMessage && (
        <AtelierAsyncBanner tone="danger" role="alert" phaseLabel={errorMessage} />
      )}

      {/* 1. Creative Compass */}
      <section className="pcc-canon-surface rounded-xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-pcc-action dark:text-pcc-dark-action" />
            <div>
              <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Creative Compass
              </h3>
              <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                Explicit, editable story direction guiding Creative Studio and Story Lab.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSaveDirectionAndDna}
            className={ATELIER_BTN_PRIMARY}
          >
            Save Compass &amp; DNA
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Current Story Direction
            </span>
            <textarea
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              rows={2}
              className={`${ATELIER_INPUT} text-xs`}
              placeholder="e.g., Slow-burn mystery anchored in character guilt"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Desired Atmosphere
            </span>
            <textarea
              value={atmosphere}
              onChange={(e) => setAtmosphere(e.target.value)}
              rows={2}
              className={`${ATELIER_INPUT} text-xs`}
              placeholder="e.g., Rain-soaked archival tension, understated dialogue"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Active Focus
            </span>
            <textarea
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              rows={2}
              className={`${ATELIER_INPUT} text-xs`}
              placeholder="e.g., Connect the stopped 03:17 watch with Chapter 7's signal"
            />
          </label>
        </div>
      </section>

      {/* 2. Creative Intensity (Literary Risk ONLY — NOT model temperature/reasoning) */}
      <section className="pcc-canon-surface rounded-xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-pcc-stale-ink dark:text-pcc-dark-stale-ink" />
            <div>
              <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Creative Intensity (Literary Risk Preference)
              </h3>
              <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                Controls creative boldness of suggestions ONLY. Never overrides provider model,
                reasoning depth, or temperature.
              </p>
            </div>
          </div>
          <AtelierStatusBadge
            tone="action"
            hideGlyph
            label={`Active: ${CREATIVE_INTENSITY_DESCRIPTORS[compass.intensity].label}`}
          />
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
                    ? 'border-pcc-action bg-pcc-action/10 ring-1 ring-pcc-action dark:border-pcc-dark-action dark:bg-pcc-dark-action/15 dark:ring-pcc-dark-action'
                    : 'border-pcc-line bg-pcc-mat/70 hover:border-pcc-control hover:bg-pcc-surface dark:border-pcc-dark-line dark:bg-pcc-dark-mat/70 dark:hover:border-pcc-dark-control dark:hover:bg-pcc-dark-surface'
                }`}
              >
                <span className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                  {desc.label}
                </span>
                <span className="mt-1 text-[11px] leading-snug text-pcc-secondary dark:text-pcc-dark-secondary">
                  {desc.shortRule}
                </span>
                <span className="mt-2 border-t border-pcc-line/70 pt-1.5 text-[10px] italic text-pcc-muted dark:border-pcc-dark-line/70 dark:text-pcc-dark-muted">
                  Ex: {desc.exampleTransformation}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Project Creative DNA + Strict Opt-In General Creative DNA */}
      <section className="pcc-canon-surface rounded-xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-pcc-line pb-3 dark:border-pcc-dark-line">
          <div className="flex items-center gap-2">
            <Dna className="h-4 w-4 text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink" />
            <div>
              <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                Creative DNA (Explicit Author Preferences)
              </h3>
              <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
                Strictly author-entered; never auto-inferred or leaked across projects without
                explicit opt-in.
              </p>
            </div>
          </div>

          <div className={ATELIER_SEGMENT_GROUP}>
            {(['follow', 'blend', 'challenge'] as CreativePreferenceMode[]).map((mode) => {
              const active = compass.projectDna.preferenceMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handlePreferenceModeChange(mode)}
                  aria-pressed={active}
                  className={ATELIER_SEGMENT_TAB(active)}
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
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Favorite Themes (comma-separated)
            </span>
            <input
              type="text"
              value={themesText}
              onChange={(e) => setThemesText(e.target.value)}
              placeholder="memory, betrayal, fractured time"
              className={`${ATELIER_INPUT} py-1.5 text-xs`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Tone Keywords (comma-separated)
            </span>
            <input
              type="text"
              value={toneText}
              onChange={(e) => setToneText(e.target.value)}
              placeholder="noir, restrained, atmospheric"
              className={`${ATELIER_INPUT} py-1.5 text-xs`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Favorite Archetypes (comma-separated)
            </span>
            <input
              type="text"
              value={archetypesText}
              onChange={(e) => setArchetypesText(e.target.value)}
              placeholder="reluctant archivist, unreliable mentor"
              className={`${ATELIER_INPUT} py-1.5 text-xs`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Avoided Tropes (comma-separated)
            </span>
            <input
              type="text"
              value={avoidTropesText}
              onChange={(e) => setAvoidTropesText(e.target.value)}
              placeholder="amnesia reset, deus ex machina"
              className={`${ATELIER_INPUT} py-1.5 text-xs`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Preferred Pacing
            </span>
            <input
              type="text"
              value={pacingText}
              onChange={(e) => setPacingText(e.target.value)}
              className={`${ATELIER_INPUT} py-1.5 text-xs`}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Narrative Style Note
            </span>
            <input
              type="text"
              value={styleText}
              onChange={(e) => setStyleText(e.target.value)}
              className={`${ATELIER_INPUT} py-1.5 text-xs`}
            />
          </label>
        </div>

        {/* General Profile Isolation Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-pcc-line bg-pcc-mat px-3.5 py-3 dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
          <div className="space-y-0.5">
            <label className="flex items-center gap-2 text-xs font-medium text-pcc-ink dark:text-pcc-dark-ink">
              <input
                type="checkbox"
                checked={compass.useGeneralDnaOptIn}
                onChange={(e) => handleToggleGeneralOptIn(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-pcc-control focus:ring-pcc-focus dark:border-pcc-dark-control"
              />
              Opt in to General Creative DNA fallback for this project
            </label>
            <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
              Active resolution:{' '}
              <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">
                {resolution.sourceLabel}
              </span>
              {generalDna
                ? ` · Browser General Profile saved (${generalDna.favoriteThemes.length} theme(s))`
                : ' · No General Profile saved yet'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveToGeneralDna}
              className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
            >
              Copy to General Profile
            </button>
            {generalDna && (
              <button
                type="button"
                onClick={handleClearGeneralDna}
                className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
              >
                Clear General Profile
              </button>
            )}
            <button
              type="button"
              onClick={handleExportDna}
              className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
            >
              <Download className="h-3 w-3" /> Export JSON
            </button>
            <button
              type="button"
              onClick={() => setDnaImportOpen((v) => !v)}
              className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
            >
              <Upload className="h-3 w-3" /> Import JSON
            </button>
            <button
              type="button"
              onClick={handleResetProjectDna}
              className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2.5 py-1 text-[11px]`}
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        </div>

        {dnaImportOpen && (
          <div className="mt-3 space-y-2 rounded-lg border border-pcc-line bg-pcc-mat p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
            <label className="block text-xs font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
              Creative DNA JSON (Inspect, copy, or paste to import)
            </label>
            <textarea
              value={dnaImportJson}
              onChange={(e) => setDnaImportJson(e.target.value)}
              rows={5}
              className={`${ATELIER_INPUT} font-mono text-[11px]`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDnaImportOpen(false)}
                className={`${ATELIER_BTN_SECONDARY} min-h-7 px-3 py-1 text-xs`}
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleImportDna}
                className={`${ATELIER_BTN_PRIMARY} min-h-7 px-3 py-1 text-xs`}
              >
                Apply Imported DNA
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 4. Repeatable Constraints + Promote to Hard Structural Lock */}
      <section className="pcc-canon-surface rounded-xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <Lock className="h-4 w-4 text-pcc-ink dark:text-pcc-dark-ink" />
          <div>
            <h3 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Repeatable Constraints &amp; Hard Structural Locks
            </h3>
            <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary">
              Advisory rows guide prompts; promote any critical rule to a Hard Structural Lock so
              E3 deterministically blocks violations.
            </p>
          </div>
        </div>

        <div className="mb-4 grid gap-2 rounded-lg border border-pcc-line bg-pcc-mat p-3 dark:border-pcc-dark-line dark:bg-pcc-dark-mat md:grid-cols-12">
          <input
            type="text"
            value={newConstraintLabel}
            onChange={(e) => setNewConstraintLabel(e.target.value)}
            placeholder="Constraint rule (e.g., Elena must survive Act III)"
            aria-label="New constraint rule label"
            className={`${ATELIER_INPUT} py-1.5 text-xs md:col-span-4`}
          />
          <input
            type="text"
            value={newConstraintTarget}
            onChange={(e) => setNewConstraintTarget(e.target.value)}
            placeholder="Target character/scene (optional)"
            aria-label="New constraint target"
            className={`${ATELIER_INPUT} py-1.5 text-xs md:col-span-3`}
          />
          <select
            value={newConstraintKind}
            onChange={(e) =>
              setNewConstraintKind(e.target.value as 'advisory' | 'hard-lock-candidate')
            }
            aria-label="Constraint type"
            className={`${ATELIER_SELECT} text-xs md:col-span-3`}
          >
            <option value="advisory">Advisory Guidance</option>
            <option value="hard-lock-candidate">Hard Lock Candidate</option>
          </select>
          <button
            type="button"
            onClick={handleAddConstraint}
            className={`${ATELIER_BTN_PRIMARY} md:col-span-2`}
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
          <input
            type="text"
            value={newConstraintDetail}
            onChange={(e) => setNewConstraintDetail(e.target.value)}
            placeholder="Optional detail or condition..."
            aria-label="New constraint detail"
            className={`${ATELIER_INPUT} py-1.5 text-xs md:col-span-12`}
          />
        </div>

        {compass.constraints.length === 0 ? (
          <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
            No repeatable creative constraints added yet. Add as many rows as needed above.
          </p>
        ) : (
          <div className="space-y-2">
            {compass.constraints.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pcc-line bg-pcc-surface px-3 py-2.5 dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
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
                        row.active
                          ? 'text-pcc-ink dark:text-pcc-dark-ink'
                          : 'text-pcc-muted line-through dark:text-pcc-dark-muted'
                      }`}
                    >
                      {row.label}
                    </span>
                    {row.linkedLockId ? (
                      <AtelierStatusBadge tone="danger" label="Enforced Hard Lock" />
                    ) : (
                      <AtelierStatusBadge
                        tone="neutral"
                        hideGlyph
                        label={row.kind === 'hard-lock-candidate' ? 'Lock Candidate' : 'Advisory'}
                      />
                    )}
                  </div>
                  {(row.targetEntityOrSection || row.detail) && (
                    <p className="mt-0.5 pl-5 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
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
                      className={`${ATELIER_BTN_DANGER} min-h-7 px-2.5 py-1 text-[11px]`}
                    >
                      <Lock className="h-3 w-3" /> Promote to Hard Lock
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSaveCompass(removeCreativeConstraintRow(compass, row.id))}
                    aria-label={`Remove constraint ${row.label}`}
                    className={`${ATELIER_BTN_SECONDARY} min-h-7 p-1.5`}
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
        <section className="pcc-reference-surface rounded-xl p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-pcc-secondary dark:text-pcc-dark-secondary">
            <Sparkles className="h-3.5 w-3.5 text-pcc-action dark:text-pcc-dark-action" />
            Recent Direction History
          </div>
          <ul className="space-y-1 text-[11px] text-pcc-secondary dark:text-pcc-dark-secondary">
            {compass.history.slice(0, 6).map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2">
                <span className="truncate">{h.summary}</span>
                <span className="shrink-0 font-mono text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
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
