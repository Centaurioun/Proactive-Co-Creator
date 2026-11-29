/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { StoryBible, StoryBibleFields } from '../../shared/types';
import {
  STORY_BIBLE_CONFIG,
  STORY_BIBLE_DOMAINS,
  type StoryBibleDomain,
} from './storyBibleConfig';
import StoryBibleFieldEditor from './StoryBibleFieldEditor';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
} from '../ui/AtelierPrimitives';

export type StoryBibleStatusFilter = 'all' | 'confirmed' | 'pending' | 'unset';

export interface StoryBiblePanelProps {
  storyBible: StoryBible;
  storyBibleErrors?: Partial<Record<keyof StoryBibleFields, string>>;
  viewMode: 'grid' | 'list';
  domainFilter: 'all' | StoryBibleDomain;
  statusFilter: StoryBibleStatusFilter;
  onChangeViewMode: (mode: 'grid' | 'list') => void;
  onChangeDomainFilter: (domain: 'all' | StoryBibleDomain) => void;
  onChangeStatusFilter: (status: StoryBibleStatusFilter) => void;
  onUpdateStoryBible: (field: keyof StoryBibleFields, value: string) => void;
  onConfirmPendingStoryBible?: (
    items: Array<{ field: keyof StoryBibleFields; value: string }>
  ) => void;
}

const DOMAIN_FILTERS = [
  ['all', 'All'],
  ['core', 'World'],
  ['narrative', 'Arc & Voice'],
  ['constraints', 'Rules'],
  ['visual', 'Visual'],
] as const;

const StoryBiblePanel: React.FC<StoryBiblePanelProps> = ({
  storyBible,
  storyBibleErrors,
  viewMode,
  domainFilter,
  statusFilter,
  onChangeViewMode,
  onChangeDomainFilter,
  onChangeStatusFilter,
  onUpdateStoryBible,
  onConfirmPendingStoryBible,
}) => {
  const bibleStats = STORY_BIBLE_CONFIG.reduce(
    (acc, item) => {
      const f = storyBible[item.key];
      const hasValue = f.value.trim().length > 0;
      if (!hasValue) {
        acc.unset += 1;
      } else if (f.status === 'confirmed') {
        acc.confirmed += 1;
      } else if (f.status === 'pending') {
        acc.pending += 1;
      } else {
        acc.unset += 1;
      }
      return acc;
    },
    { confirmed: 0, pending: 0, unset: 0 }
  );

  const pendingWithValues = STORY_BIBLE_CONFIG.filter(({ key }) => {
    const f = storyBible[key];
    return f.status === 'pending' && f.value.trim().length > 0;
  });

  const filteredItems = STORY_BIBLE_CONFIG.filter((item) => {
    if (domainFilter !== 'all' && item.domain !== domainFilter) return false;
    const f = storyBible[item.key];
    const hasValue = f.value.trim().length > 0;
    if (statusFilter === 'confirmed') return hasValue && f.status === 'confirmed';
    if (statusFilter === 'pending') return hasValue && f.status === 'pending';
    if (statusFilter === 'unset') return !hasValue;
    return true;
  });

  const handleConfirmPending = () => {
    const updates = pendingWithValues.map((item) => ({
      field: item.key,
      value: storyBible[item.key].value,
    }));
    if (onConfirmPendingStoryBible) {
      onConfirmPendingStoryBible(updates);
      return;
    }
    for (const item of updates) {
      onUpdateStoryBible(item.field, item.value);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
      {/* Story Bible Header & View Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-pcc-line dark:border-pcc-dark-line">
        <div>
          <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink">
            Synchronized Story Bible
          </h3>
          <p className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted mt-0.5 tabular-nums">
            <span className="font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">
              {bibleStats.confirmed} confirmed
            </span>
            <span aria-hidden="true"> · </span>
            <span className="font-semibold text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
              {bibleStats.pending} pending
            </span>
            <span aria-hidden="true"> · </span>
            <span>{bibleStats.unset} unset</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {pendingWithValues.length > 0 && (
            <button
              type="button"
              onClick={handleConfirmPending}
              className={`${ATELIER_BTN_PRIMARY} !min-h-7 !px-2.5 !py-1 !text-[11px]`}
            >
              Confirm Pending ({pendingWithValues.length})
            </button>
          )}

          <div
            role="group"
            aria-label="Story Bible layout mode"
            className={ATELIER_SEGMENT_GROUP}
          >
            {(['grid', 'list'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeViewMode(mode)}
                aria-pressed={viewMode === mode}
                className={`${ATELIER_SEGMENT_TAB(viewMode === mode)} !min-h-7 !px-2 !py-0.5 !text-[11px]`}
              >
                {mode === 'grid' ? 'Grid' : 'List'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Domain & Status Filters */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div
          role="group"
          aria-label="Filter Story Bible by domain"
          className="flex flex-wrap gap-1"
        >
          {DOMAIN_FILTERS.map(([domainKey, domainLabel]) => (
            <button
              key={domainKey}
              type="button"
              onClick={() => onChangeDomainFilter(domainKey)}
              aria-pressed={domainFilter === domainKey}
              className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
                domainFilter === domainKey
                  ? 'border-pcc-action bg-pcc-action text-pcc-action-contrast font-semibold dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                  : 'border-pcc-line bg-pcc-mat text-pcc-secondary hover:text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-mat dark:text-pcc-dark-secondary dark:hover:text-pcc-dark-ink'
              }`}
            >
              {domainLabel}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter Story Bible by status"
          value={statusFilter}
          onChange={(e) => onChangeStatusFilter(e.target.value as StoryBibleStatusFilter)}
          className={`${ATELIER_SELECT} !min-h-7 !px-2 !py-0.5 !text-[11px]`}
        >
          <option value="all">All ({STORY_BIBLE_CONFIG.length})</option>
          <option value="confirmed">Confirmed ({bibleStats.confirmed})</option>
          <option value="pending">Pending ({bibleStats.pending})</option>
          <option value="unset">Unset ({bibleStats.unset})</option>
        </select>
      </div>

      {filteredItems.length === 0 ? (
        <div className="pcc-reference-surface p-4 text-center rounded-md text-xs text-pcc-muted dark:text-pcc-dark-muted">
          No Story Bible fields match the active filter.
        </div>
      ) : viewMode === 'grid' ? (
        <div
          className="space-y-4"
          role="region"
          aria-label="Story Bible structured grid"
        >
          {STORY_BIBLE_DOMAINS.map((domainMeta) => {
            const domainFields = filteredItems.filter(
              (item) => item.domain === domainMeta.id
            );
            if (domainFields.length === 0) return null;

            return (
              <section
                key={domainMeta.id}
                aria-label={domainMeta.label}
                className="space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4
                    title={domainMeta.description}
                    className="text-[11px] font-bold uppercase tracking-wider text-pcc-secondary dark:text-pcc-dark-secondary"
                  >
                    {domainMeta.label}
                  </h4>
                  <span className="text-[10px] text-pcc-muted dark:text-pcc-dark-muted tabular-nums">
                    {domainFields.length} {domainFields.length === 1 ? 'field' : 'fields'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {domainFields.map((config) => (
                    <StoryBibleFieldEditor
                      key={config.key}
                      config={config}
                      field={storyBible[config.key]}
                      fieldError={storyBibleErrors?.[config.key]}
                      variant="grid"
                      onUpdateStoryBible={onUpdateStoryBible}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3" role="region" aria-label="Story Bible list">
          {filteredItems.map((config) => (
            <StoryBibleFieldEditor
              key={config.key}
              config={config}
              field={storyBible[config.key]}
              fieldError={storyBibleErrors?.[config.key]}
              variant="list"
              onUpdateStoryBible={onUpdateStoryBible}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default StoryBiblePanel;
