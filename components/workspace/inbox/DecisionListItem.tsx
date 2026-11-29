/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { DecisionItem } from '../../../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_QUIET,
  ATELIER_INPUT,
} from '../../ui/AtelierPrimitives';

interface DecisionListItemProps {
  item: DecisionItem;
  isChecked: boolean;
  activeValue: string;
  isCustomOpen: boolean;
  onToggleSelect: (id: string) => void;
  onInspectTarget: (item: DecisionItem) => void;
  onChangeDraftValue: (id: string, value: string) => void;
  onToggleCustomOpen: (id: string | null) => void;
  onSingleAction: (id: string, action: 'accept' | 'reject' | 'defer', overrideValue?: string) => void;
}

export const DecisionListItem: React.FC<DecisionListItemProps> = ({
  item,
  isChecked,
  activeValue,
  isCustomOpen,
  onToggleSelect,
  onInspectTarget,
  onChangeDraftValue,
  onToggleCustomOpen,
  onSingleAction,
}) => (
  <div
    className={`p-3.5 transition-colors ${
      isChecked
        ? 'bg-pcc-action/8 dark:bg-pcc-dark-action/12'
        : 'hover:bg-pcc-mat/70 dark:hover:bg-pcc-dark-mat/70'
    }`}
  >
    <div className="flex items-center justify-between gap-2 text-[11px] text-pcc-muted dark:text-pcc-dark-muted mb-1">
      <div className="flex items-center gap-1.5 truncate">
        <input
          type="checkbox"
          checked={isChecked}
          onChange={() => onToggleSelect(item.id)}
          aria-label={`Select decision: ${item.title}`}
          className="rounded border-pcc-control focus:ring-pcc-focus dark:border-pcc-dark-control mr-1"
        />
        <span className="capitalize">{item.category.replace('-', ' ')}</span>
        <span aria-hidden="true">·</span>
        <span className="capitalize">{item.status}</span>
        {item.targetEntityName && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onInspectTarget(item)}
              className="text-pcc-action dark:text-pcc-dark-action hover:underline truncate"
            >
              {item.targetEntityName}
            </button>
          </>
        )}
      </div>
    </div>

    <h3 className="text-xs sm:text-sm font-semibold text-pcc-ink dark:text-pcc-dark-ink mb-1 leading-snug">
      {item.title}
    </h3>

    <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary mb-2.5">
      {item.description}
    </p>

    {item.options && item.options.length > 0 && (
      <div
        role="group"
        aria-label={`Options for ${item.title}`}
        className="flex flex-wrap gap-1.5 mb-2.5"
      >
        {item.options.map((opt) => {
          const isSelectedOpt = activeValue === opt;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChangeDraftValue(item.id, opt)}
              aria-pressed={isSelectedOpt}
              className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                isSelectedOpt
                  ? 'bg-pcc-action/12 dark:bg-pcc-dark-action/18 border-pcc-action dark:border-pcc-dark-action text-pcc-ink dark:text-pcc-dark-ink font-semibold'
                  : 'bg-pcc-surface dark:bg-pcc-dark-surface border-pcc-control dark:border-pcc-dark-control text-pcc-secondary dark:text-pcc-dark-secondary hover:bg-pcc-mat dark:hover:bg-pcc-dark-mat'
              }`}
            >
              {opt}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onToggleCustomOpen(isCustomOpen ? null : item.id)}
          className="px-2 py-1 text-xs rounded-md border border-dashed border-pcc-control dark:border-pcc-dark-control text-pcc-muted dark:text-pcc-dark-muted hover:text-pcc-ink dark:hover:text-pcc-dark-ink"
        >
          Custom...
        </button>
      </div>
    )}

    {isCustomOpen && (
      <div className="mb-2.5 flex gap-1.5">
        <input
          type="text"
          value={activeValue}
          onChange={(e) => onChangeDraftValue(item.id, e.target.value)}
          placeholder="Enter custom value..."
          aria-label={`Custom value for ${item.title}`}
          className={`${ATELIER_INPUT} flex-1 py-1 text-xs`}
        />
        <button
          type="button"
          onClick={() => {
            onToggleCustomOpen(null);
            onSingleAction(item.id, 'accept', activeValue);
          }}
          className={`${ATELIER_BTN_PRIMARY} min-h-8 px-2.5 py-1 text-xs`}
        >
          Save &amp; Accept
        </button>
      </div>
    )}

    <div className="flex items-center justify-between gap-2 pt-1">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSingleAction(item.id, 'accept', activeValue)}
          className={`${ATELIER_BTN_PRIMARY} min-h-7 px-2.5 py-1 text-xs`}
        >
          Accept
        </button>
        <button
          type="button"
          onClick={() => onSingleAction(item.id, 'defer')}
          className={`${ATELIER_BTN_QUIET} min-h-7 px-2 py-1 text-xs`}
        >
          Defer
        </button>
        <button
          type="button"
          onClick={() => onSingleAction(item.id, 'reject')}
          className="min-h-7 px-2 py-1 text-xs font-medium text-pcc-muted hover:text-pcc-danger-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-danger-ink rounded transition-colors whitespace-nowrap"
        >
          Reject
        </button>
      </div>

      {(item.targetEntityName || item.targetStoryField || item.targetRelationshipId) && (
        <button
          type="button"
          onClick={() => onInspectTarget(item)}
          className="text-xs text-pcc-muted dark:text-pcc-dark-muted hover:text-pcc-action dark:hover:text-pcc-dark-action whitespace-nowrap"
        >
          Inspect &rarr;
        </button>
      )}
    </div>
  </div>
);
