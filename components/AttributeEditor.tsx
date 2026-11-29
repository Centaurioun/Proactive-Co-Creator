/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useId } from 'react';
import { getHighestProbabilityValue } from '../lib/beliefGraphUtils';
import type { Attribute, Entity } from '../shared/types';

export interface AttributeEditorProps {
  attribute: Attribute;
  entity: Entity;
  onChange: (entityName: string, attributeName: string, newValue: string) => void;
  isLoading: boolean;
  pendingValue?: string;
}

const AttributeEditor: React.FC<AttributeEditorProps> = ({
  attribute,
  entity,
  onChange,
  isLoading,
  pendingValue,
}) => {
  const [customDraft, setCustomDraft] = useState<{ attr: Attribute; value: string } | null>(
    null
  );
  const isCustomMode = customDraft?.attr === attribute;
  const customValue = isCustomMode ? customDraft.value : '';
  const controlId = useId();

  const isExistence =
    attribute.name === 'existence' || attribute.name === 'existence_in_image';

  let currentValue = pendingValue;
  if (currentValue === undefined) {
    if (isExistence) {
      currentValue = getHighestProbabilityValue(attribute);
      if (currentValue === 'Unknown') currentValue = 'true';
    } else {
      currentValue = attribute.presence_in_prompt
        ? getHighestProbabilityValue(attribute)
        : 'Unknown';
    }
  }

  const isModified = pendingValue !== undefined;

  if (isExistence) {
    const isPresent = currentValue === 'true';
    return (
      <div className="grid grid-cols-[110px_1fr] sm:grid-cols-[130px_1fr] gap-3 items-center py-2.5 border-b border-pcc-line/60 dark:border-pcc-dark-line/60 last:border-0 px-2 rounded-lg">
        <span className="text-pcc-secondary dark:text-pcc-dark-secondary font-medium text-xs sm:text-sm">
          Existence
        </span>
        <div
          role="group"
          aria-label={`${entity.name} existence`}
          className={`flex rounded-md border overflow-hidden w-full ${
            isModified
              ? 'border-pcc-action ring-1 ring-pcc-action/30 dark:border-pcc-dark-action dark:ring-pcc-dark-action/30'
              : 'border-pcc-control/70 dark:border-pcc-dark-control/70'
          }`}
        >
          <button
            type="button"
            onClick={() => onChange(entity.name, attribute.name, 'true')}
            disabled={isLoading}
            aria-pressed={isPresent}
            className={`w-1/2 text-xs font-semibold py-2 px-2 transition-colors truncate disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
              isPresent
                ? 'bg-pcc-evidence-ink text-white dark:bg-pcc-dark-evidence-ink dark:text-pcc-dark-canvas'
                : 'bg-pcc-surface dark:bg-pcc-dark-surface text-pcc-secondary dark:text-pcc-dark-secondary hover:bg-pcc-mat dark:hover:bg-pcc-dark-mat'
            }`}
          >
            Present
          </button>
          <button
            type="button"
            onClick={() => onChange(entity.name, attribute.name, 'false')}
            disabled={isLoading}
            aria-pressed={!isPresent}
            className={`w-1/2 text-xs font-semibold py-2 px-2 transition-colors truncate disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus ${
              !isPresent
                ? 'bg-pcc-danger-ink text-white dark:bg-pcc-dark-danger-ink dark:text-pcc-dark-canvas'
                : 'bg-pcc-surface dark:bg-pcc-dark-surface text-pcc-secondary dark:text-pcc-dark-secondary hover:bg-pcc-mat dark:hover:bg-pcc-dark-mat'
            }`}
          >
            Absent
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[110px_1fr] sm:grid-cols-[130px_1fr] gap-3 items-center py-2.5 border-b border-pcc-line/60 dark:border-pcc-dark-line/60 last:border-0 px-2 rounded-lg">
      <label
        htmlFor={controlId}
        className="text-pcc-secondary dark:text-pcc-dark-secondary font-medium text-xs sm:text-sm capitalize leading-tight flex flex-col"
      >
        <span>{attribute.name.replace(/_/g, ' ')}</span>
        {isModified && (
          <span className="text-[11px] font-semibold text-pcc-action dark:text-pcc-dark-action normal-case">
            Edited
          </span>
        )}
      </label>

      <div className="w-full">
        {isCustomMode ? (
          <div className="flex gap-1.5 items-center">
            <input
              id={controlId}
              type="text"
              autoFocus
              value={customValue}
              onChange={(e) => setCustomDraft({ attr: attribute, value: e.target.value })}
              placeholder="Type value..."
              className="w-full bg-pcc-surface dark:bg-pcc-dark-surface border border-pcc-action dark:border-pcc-dark-action text-pcc-ink dark:text-pcc-dark-ink text-sm rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-pcc-focus dark:focus:ring-pcc-dark-focus"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && customValue.trim()) {
                  onChange(entity.name, attribute.name, customValue.trim());
                  setCustomDraft(null);
                } else if (e.key === 'Escape') {
                  setCustomDraft(null);
                }
              }}
              disabled={isLoading}
            />
            <button
              type="button"
              onClick={() => {
                if (customValue.trim()) {
                  onChange(entity.name, attribute.name, customValue.trim());
                  setCustomDraft(null);
                }
              }}
              disabled={isLoading || !customValue.trim()}
              className="bg-pcc-action text-pcc-action-contrast hover:bg-pcc-action-hover dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast dark:hover:bg-pcc-dark-action-hover text-xs font-semibold px-2.5 py-2 rounded-md disabled:opacity-45 whitespace-nowrap"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setCustomDraft(null)}
              className="text-pcc-muted hover:text-pcc-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-ink px-2 py-1.5 rounded-md text-sm"
              aria-label="Cancel custom value"
              disabled={isLoading}
            >
              &times;
            </button>
          </div>
        ) : (
          <div className="relative">
            <select
              id={controlId}
              value={currentValue}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setCustomDraft({ attr: attribute, value: '' });
                } else {
                  onChange(entity.name, attribute.name, e.target.value);
                }
              }}
              disabled={isLoading}
              className={`w-full text-pcc-ink dark:text-pcc-dark-ink text-sm rounded-md px-3 py-2 pr-8 appearance-none focus:outline-none focus:ring-2 focus:ring-pcc-focus dark:focus:ring-pcc-dark-focus cursor-pointer transition-colors ${
                isModified
                  ? 'border-pcc-action bg-pcc-draft dark:border-pcc-dark-action dark:bg-pcc-dark-draft border'
                  : 'border-pcc-control/70 dark:border-pcc-dark-control/70 bg-pcc-surface dark:bg-pcc-dark-surface border hover:border-pcc-action/60 dark:hover:border-pcc-dark-action/60'
              }`}
            >
              <option value="Unknown" disabled={currentValue !== 'Unknown'}>
                Unknown
              </option>
              {attribute.value.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
              {isModified &&
                currentValue !== 'Unknown' &&
                !attribute.value.some((v) => v.name === currentValue) && (
                  <option value={currentValue}>{currentValue}</option>
                )}
              <option
                value="__custom__"
                className="font-semibold text-pcc-action dark:text-pcc-dark-action bg-pcc-mat dark:bg-pcc-dark-mat"
              >
                + Type custom...
              </option>
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-pcc-muted dark:text-pcc-dark-muted">
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AttributeEditor;
