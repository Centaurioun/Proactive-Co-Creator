/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { DecisionStatus } from '../../../shared/types';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
  ATELIER_SELECT,
} from '../../ui/AtelierPrimitives';

export type DecisionGroupFilter =
  | 'all'
  | 'clarification'
  | 'character'
  | 'setting'
  | 'story'
  | 'relationship';

interface DecisionFilterBarProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  statusFilter: 'pending' | 'all' | DecisionStatus;
  setStatusFilter: (status: 'pending' | 'all' | DecisionStatus) => void;
  groupFilter: DecisionGroupFilter;
  setGroupFilter: (group: DecisionGroupFilter) => void;
  pendingCount: number;
  filteredCount: number;
  selectedCount: number;
  onSelectAllVisible: () => void;
  onSelectNone: () => void;
  onBatchAction: (action: 'accept' | 'reject' | 'defer') => void;
}

const GROUP_FILTERS = [
  ['all', 'All'],
  ['clarification', 'Questions'],
  ['character', 'Characters'],
  ['relationship', 'Relations'],
  ['setting', 'Setting'],
  ['story', 'Story'],
] as const;

export const DecisionFilterBar: React.FC<DecisionFilterBarProps> = ({
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
  groupFilter,
  setGroupFilter,
  pendingCount,
  filteredCount,
  selectedCount,
  onSelectAllVisible,
  onSelectNone,
  onBatchAction,
}) => (
  <div className="p-3 border-b border-pcc-line dark:border-pcc-dark-line space-y-2 flex-shrink-0">
    <div className="flex gap-2">
      <input
        type="search"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search decisions, characters, traits..."
        aria-label="Search decisions"
        className={`${ATELIER_INPUT} flex-1 min-w-0 py-1.5 text-xs`}
      />
      <select
        aria-label="Filter decisions by status"
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
        className={ATELIER_SELECT}
      >
        <option value="pending">Pending ({pendingCount})</option>
        <option value="deferred">Deferred</option>
        <option value="accepted">Confirmed</option>
        <option value="rejected">Rejected</option>
        <option value="all">All Statuses</option>
      </select>
    </div>

    <div
      role="group"
      aria-label="Filter decisions by category"
      className={`${ATELIER_SEGMENT_GROUP} w-full overflow-x-auto`}
    >
      {GROUP_FILTERS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => setGroupFilter(key)}
          className={`${ATELIER_SEGMENT_TAB(groupFilter === key)} flex-1`}
        >
          {label}
        </button>
      ))}
    </div>

    {filteredCount > 0 && (
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSelectAllVisible}
            className="text-pcc-action dark:text-pcc-dark-action hover:underline font-medium whitespace-nowrap"
          >
            Select All ({filteredCount})
          </button>
          <span aria-hidden="true" className="text-pcc-line dark:text-pcc-dark-line">
            ·
          </span>
          <button
            type="button"
            onClick={onSelectNone}
            className="text-pcc-muted dark:text-pcc-dark-muted hover:underline whitespace-nowrap"
          >
            Select None
          </button>
        </div>

        {selectedCount > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onBatchAction('accept')}
              className={`${ATELIER_BTN_PRIMARY} min-h-7 px-2.5 py-1 text-xs tabular-nums`}
            >
              Accept Selected ({selectedCount})
            </button>
            <button
              type="button"
              onClick={() => onBatchAction('defer')}
              className={`${ATELIER_BTN_SECONDARY} min-h-7 px-2 py-1 text-xs`}
            >
              Defer
            </button>
            <button
              type="button"
              onClick={() => onBatchAction('reject')}
              className={`${ATELIER_BTN_DANGER} min-h-7 px-2 py-1 text-xs`}
            >
              Reject
            </button>
          </div>
        )}
      </div>
    )}
  </div>
);
