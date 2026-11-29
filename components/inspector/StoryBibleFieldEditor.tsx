/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { StoryBibleField, StoryBibleFields } from '../../shared/types';
import type { StoryBibleFieldConfig } from './storyBibleConfig';
import { ATELIER_BTN_PRIMARY, AtelierStatusBadge } from '../ui/AtelierPrimitives';

interface StoryBibleFieldEditorProps {
  config: StoryBibleFieldConfig;
  field: StoryBibleField<string>;
  fieldError?: string;
  variant: 'grid' | 'list';
  onUpdateStoryBible: (field: keyof StoryBibleFields, value: string) => void;
}

const StoryBibleFieldEditor: React.FC<StoryBibleFieldEditorProps> = ({
  config,
  field,
  fieldError,
  variant,
  onUpdateStoryBible,
}) => {
  const { key, label, shortLabel, span, placeholder, multiline, examples } = config;
  const inputErrorId = `bible-error-${key}`;
  const hasValue = field.value.trim().length > 0;
  const isConfirmed = hasValue && field.status === 'confirmed';
  const isPending = hasValue && field.status === 'pending';

  const inputClassBase =
    variant === 'grid'
      ? 'w-full text-xs bg-pcc-surface dark:bg-pcc-dark-surface border rounded text-pcc-ink dark:text-pcc-dark-ink placeholder:text-pcc-muted dark:placeholder:text-pcc-dark-muted focus-visible:outline-none focus-visible:ring-2'
      : 'w-full text-xs bg-pcc-surface dark:bg-pcc-dark-surface border rounded-md text-pcc-ink dark:text-pcc-dark-ink placeholder:text-pcc-muted dark:placeholder:text-pcc-dark-muted focus-visible:outline-none focus-visible:ring-2';
  const errorRing = fieldError
    ? 'border-pcc-danger-ink focus-visible:ring-pcc-danger-ink dark:border-pcc-dark-danger-ink dark:focus-visible:ring-pcc-dark-danger-ink'
    : 'border-pcc-control focus-visible:ring-pcc-focus dark:border-pcc-dark-control dark:focus-visible:ring-pcc-dark-focus';

  const control = multiline ? (
    <textarea
      id={`bible-${key}`}
      rows={2}
      value={field.value}
      onChange={(e) => onUpdateStoryBible(key, e.target.value)}
      placeholder={placeholder}
      aria-invalid={Boolean(fieldError)}
      aria-describedby={fieldError ? inputErrorId : undefined}
      className={`${inputClassBase} p-2 ${variant === 'grid' ? 'resize-y' : ''} ${errorRing}`}
    />
  ) : (
    <input
      id={`bible-${key}`}
      type="text"
      value={field.value}
      onChange={(e) => onUpdateStoryBible(key, e.target.value)}
      onBlur={(e) => {
        if (e.target.value !== e.target.value.trim()) {
          onUpdateStoryBible(key, e.target.value.trim());
        }
      }}
      placeholder={placeholder}
      aria-invalid={Boolean(fieldError)}
      aria-describedby={fieldError ? inputErrorId : undefined}
      className={`${inputClassBase} ${variant === 'grid' ? 'px-2 py-1.5' : 'px-2.5 py-1.5'} ${errorRing}`}
    />
  );

  if (variant === 'list') {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label
            htmlFor={`bible-${key}`}
            className="font-semibold text-pcc-ink dark:text-pcc-dark-ink"
          >
            {label}
          </label>
          <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted flex items-center gap-1.5">
            <span className="capitalize">{hasValue ? field.status : 'unset'}</span>
            <span aria-hidden="true">·</span>
            <span>{field.provenance}</span>
            {field.status !== 'confirmed' && hasValue && (
              <button
                type="button"
                onClick={() => onUpdateStoryBible(key, field.value)}
                className="text-pcc-action dark:text-pcc-dark-action font-semibold hover:underline ml-1"
              >
                Confirm
              </button>
            )}
            {hasValue && (
              <button
                type="button"
                onClick={() => onUpdateStoryBible(key, '')}
                className="text-pcc-secondary hover:text-pcc-danger-ink dark:text-pcc-dark-secondary dark:hover:text-pcc-dark-danger-ink font-medium ml-1"
                title={`Clear ${shortLabel}`}
              >
                Clear
              </button>
            )}
          </div>
        </div>
        {control}
        {fieldError && (
          <p
            id={inputErrorId}
            role="alert"
            className="text-[11px] font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink"
          >
            {fieldError}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`${
        span === 'full' ? 'sm:col-span-2' : 'col-span-1'
      } min-w-0 overflow-hidden rounded-md border p-2.5 flex flex-col justify-between gap-1.5 transition-colors ${
        isConfirmed
          ? 'border-pcc-evidence-ink/35 bg-pcc-evidence/40 dark:border-pcc-dark-evidence-ink/35 dark:bg-pcc-dark-evidence/35'
          : isPending
            ? 'border-pcc-stale-ink/45 border-dashed bg-pcc-stale/50 dark:border-pcc-dark-stale-ink/45 dark:bg-pcc-dark-stale/40'
            : 'border-pcc-line bg-pcc-mat/55 dark:border-pcc-dark-line dark:bg-pcc-dark-mat/55'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <label
          htmlFor={`bible-${key}`}
          title={label}
          className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink truncate"
        >
          {shortLabel}
        </label>

        <AtelierStatusBadge
          tone={isConfirmed ? 'canon' : isPending ? 'belief' : 'neutral'}
          label={isConfirmed ? 'Confirmed' : isPending ? 'Pending' : 'Unset'}
          className="text-[10px] uppercase tracking-wide shrink-0"
        />
      </div>

      {control}

      {fieldError && (
        <p
          id={inputErrorId}
          role="alert"
          className="text-[11px] font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink"
        >
          {fieldError}
        </p>
      )}

      {/* Provenance, Quick Suggestion Chips & Confirm/Clear Actions */}
      <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 min-w-0">
        {!hasValue && examples && examples.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {examples.slice(0, 1).map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => onUpdateStoryBible(key, example)}
                className="text-[10px] px-1.5 py-0.5 rounded border border-pcc-line bg-pcc-surface text-pcc-secondary hover:border-pcc-action hover:text-pcc-action dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary dark:hover:border-pcc-dark-action dark:hover:text-pcc-dark-action truncate max-w-full"
                title={`Set ${shortLabel} to "${example}"`}
              >
                + {example}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-[10px] text-pcc-muted dark:text-pcc-dark-muted truncate">
            {field.provenance}
          </span>
        )}

        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          {isPending && (
            <button
              type="button"
              onClick={() => onUpdateStoryBible(key, field.value)}
              className={`${ATELIER_BTN_PRIMARY} !min-h-6 !px-1.5 !py-0.5 !text-[10px]`}
              title={`Confirm ${label}`}
            >
              Confirm
            </button>
          )}
          {hasValue && (
            <button
              type="button"
              onClick={() => onUpdateStoryBible(key, '')}
              className="text-[10px] text-pcc-muted hover:text-pcc-danger-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-danger-ink"
              title={`Clear ${shortLabel}`}
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default StoryBibleFieldEditor;
