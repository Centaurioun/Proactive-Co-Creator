/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { NarrativeRecords } from '../../../shared/narrativeTypes';
import {
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  AtelierAsyncBanner,
} from '../../ui/AtelierPrimitives';

type AutomationPrefs = NonNullable<NarrativeRecords['automationPreferences']>;

interface AutoAnalysisSettingsSectionProps {
  aiConfigured: boolean;
  autoPrefs: AutomationPrefs;
  autoAnalysisCallsUsed: number;
  onUpdateAutomationPreferences: (prefs: AutomationPrefs) => void;
}

export const AutoAnalysisSettingsSection: React.FC<AutoAnalysisSettingsSectionProps> = ({
  aiConfigured,
  autoPrefs,
  autoAnalysisCallsUsed,
  onUpdateAutomationPreferences,
}) => (
  <section aria-labelledby="auto-analysis-heading" className="pcc-canon-surface space-y-3 rounded-xl p-4 text-xs">
    <h2 id="auto-analysis-heading" className="text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
      Optional Semantic Auto-Analysis (Off by Default)
    </h2>
    <p className="text-pcc-secondary dark:text-pcc-dark-secondary">
      When explicitly enabled, runs a debounced semantic consistency check after edits within strict scope and session call caps. Never auto-edits your manuscript or canon.
    </p>
    {!aiConfigured && (
      <AtelierAsyncBanner
        tone="belief"
        phaseLabel="Disabled because no AI provider is currently connected in AI Settings."
      />
    )}
    <div className="flex flex-wrap items-center gap-4 text-pcc-ink dark:text-pcc-dark-ink">
      <label className="flex items-center gap-1.5 font-medium">
        <input
          type="checkbox"
          disabled={!aiConfigured}
          checked={aiConfigured && autoPrefs.semanticAutoAnalysisEnabled}
          onChange={(e) => onUpdateAutomationPreferences({ ...autoPrefs, semanticAutoAnalysisEnabled: e.target.checked })}
        />
        Enable bounded auto-analysis
      </label>
      <label className="flex items-center gap-1.5">
        <span className="text-pcc-secondary dark:text-pcc-dark-secondary">Scope</span>
        <select
          disabled={!aiConfigured || !autoPrefs.semanticAutoAnalysisEnabled}
          value={autoPrefs.scope}
          onChange={(e) => onUpdateAutomationPreferences({ ...autoPrefs, scope: e.target.value as 'changed' | 'scene' | 'full' })}
          className={`${ATELIER_SELECT} py-1 text-xs`}
        >
          <option value="changed">Changed scope</option>
          <option value="scene">Current scene</option>
          <option value="full">Full project</option>
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        <span className="text-pcc-secondary dark:text-pcc-dark-secondary">Session call cap</span>
        <input
          type="number"
          min={1}
          max={20}
          disabled={!aiConfigured || !autoPrefs.semanticAutoAnalysisEnabled}
          value={autoPrefs.maxCallsPerSession}
          onChange={(e) =>
            onUpdateAutomationPreferences({
              ...autoPrefs,
              maxCallsPerSession: Math.max(1, Math.min(20, Number(e.target.value) || 4)),
            })
          }
          className={`${ATELIER_INPUT} w-16 py-1 text-xs pcc-tabular`}
        />
      </label>
      <button
        type="button"
        disabled={!aiConfigured || !autoPrefs.semanticAutoAnalysisEnabled}
        onClick={() => onUpdateAutomationPreferences({ ...autoPrefs, paused: !autoPrefs.paused })}
        className={ATELIER_BTN_SECONDARY}
      >
        {autoPrefs.paused ? 'Resume auto-analysis' : 'Pause auto-analysis'}
      </button>
      <span className="pcc-tabular text-pcc-muted dark:text-pcc-dark-muted">
        Session usage: {autoAnalysisCallsUsed} / {autoPrefs.maxCallsPerSession} calls
      </span>
    </div>
  </section>
);
