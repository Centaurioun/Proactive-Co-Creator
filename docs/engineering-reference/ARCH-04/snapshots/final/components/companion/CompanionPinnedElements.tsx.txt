import React from 'react';
import type { PinnedStoryElement } from '../../shared/storyLabTypes';
import { getPinnedStoryElementDisplayLabel } from '../../lib/narrative/readerScope';

export interface CompanionPinnedElementsProps {
  pins: readonly PinnedStoryElement[];
  readerScoped: boolean;
  projectName: string;
  onOpenPin: (pin: PinnedStoryElement) => void;
  onUnpin?: (pin: PinnedStoryElement) => void;
}

export const CompanionPinnedElements: React.FC<CompanionPinnedElementsProps> = ({
  pins,
  readerScoped,
  projectName,
  onOpenPin,
  onUnpin,
}) => {
  if (pins.length === 0) return null;

  return (
    <div
      data-testid="companion-pinned-elements"
      className="mb-3 rounded-lg border border-pcc-line bg-pcc-canvas p-2 space-y-1.5 dark:border-pcc-dark-line dark:bg-pcc-dark-canvas"
    >
      <div className="text-[10px] font-bold uppercase tracking-wide text-pcc-muted">
        {readerScoped
          ? `Pins in this reader scope (${pins.length})`
          : `Pinned in ${projectName} (${pins.length})`}
      </div>
      <div className="flex flex-wrap gap-1">
        {pins.map((pin) => {
          const label = getPinnedStoryElementDisplayLabel(pin, readerScoped);
          return (
            <span
              key={pin.id}
              className="inline-flex items-center gap-1 rounded border border-pcc-line bg-pcc-surface px-1.5 py-0.5 text-[10px] dark:border-pcc-dark-line dark:bg-pcc-dark-surface"
            >
              <button
                type="button"
                onClick={() => onOpenPin(pin)}
                className="font-semibold hover:underline"
              >
                {label}
              </button>
              {!readerScoped && onUnpin && (
                <button
                  type="button"
                  aria-label={`Unpin ${pin.label}`}
                  onClick={() => onUnpin(pin)}
                  className="text-pcc-muted transition-colors hover:text-pcc-danger-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-danger-ink"
                >
                  ×
                </button>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
};
