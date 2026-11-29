import React, { useState } from 'react';
import {
  DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE,
  clampProseTypographyPreference,
  type ProseFontChoice,
  type ProseTypographyPreference,
} from '../../lib/workspacePreference';
import { ATELIER_BTN_SECONDARY, ATELIER_INPUT } from '../ui/AtelierPrimitives';

interface ProseTypographyControlProps {
  preference: ProseTypographyPreference;
  onChange: (next: ProseTypographyPreference) => void;
}

const FONT_OPTIONS: Array<{ id: ProseFontChoice; label: string }> = [
  { id: 'literata', label: 'Literata (Serif)' },
  { id: 'dm-sans', label: 'DM Sans (Sans)' },
  { id: 'system-serif', label: 'System Serif' },
];

export const ProseTypographyControl: React.FC<ProseTypographyControlProps> = ({
  preference,
  onChange,
}) => {
  const [open, setOpen] = useState(false);

  const update = (patch: Partial<ProseTypographyPreference>) => {
    onChange(clampProseTypographyPreference({ ...preference, ...patch }));
  };

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="prose-typography-toggle-btn"
        aria-expanded={open}
        aria-controls="prose-typography-panel"
        onClick={() => setOpen((prev) => !prev)}
        className={ATELIER_BTN_SECONDARY}
      >
        Typography ({preference.fontSizePx}px · {preference.measureCh}ch)
      </button>

      {open && (
        <section
          id="prose-typography-panel"
          data-testid="prose-typography-panel"
          aria-label="Prose typography controls"
          className="pcc-sheet absolute right-0 z-30 mt-2 w-72 rounded-lg p-3.5 text-xs shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-pcc-line pb-2 dark:border-pcc-dark-line">
            <h2 className="font-display text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink">
              Prose Reading &amp; Writing
            </h2>
            <button
              type="button"
              onClick={() => onChange(DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE)}
              className="text-[11px] font-medium text-pcc-action hover:underline dark:text-pcc-dark-action"
            >
              Reset
            </button>
          </div>

          <p className="mt-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
            Local display only. Adjusts prose typeface, scale, and line measure without touching story canon.
          </p>

          <div className="mt-3 space-y-2.5">
            <label className="block space-y-1">
              <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Typeface</span>
              <select
                data-testid="prose-font-select"
                className={ATELIER_INPUT}
                value={preference.font}
                onChange={(e) => update({ font: e.target.value as ProseFontChoice })}
              >
                {FONT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Font size</span>
                <span className="pcc-tabular font-mono text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                  {preference.fontSizePx}px
                </span>
              </div>
              <input
                type="range"
                min={15}
                max={22}
                step={1}
                value={preference.fontSizePx}
                onChange={(e) => update({ fontSizePx: Number(e.target.value) })}
                className="w-full accent-pcc-action"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Line spacing</span>
                <span className="pcc-tabular font-mono text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                  {preference.lineHeight.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={1.55}
                max={1.95}
                step={0.05}
                value={preference.lineHeight}
                onChange={(e) => update({ lineHeight: Number(e.target.value) })}
                className="w-full accent-pcc-action"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Line width</span>
                <span className="pcc-tabular font-mono text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                  {preference.measureCh}ch
                </span>
              </div>
              <input
                type="range"
                min={58}
                max={82}
                step={2}
                value={preference.measureCh}
                onChange={(e) => update({ measureCh: Number(e.target.value) })}
                className="w-full accent-pcc-action"
              />
            </label>
          </div>
        </section>
      )}
    </div>
  );
};
