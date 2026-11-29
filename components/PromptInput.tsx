/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import type { GenerationMode } from '../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SEGMENT_GROUP,
  ATELIER_SEGMENT_TAB,
} from './ui/AtelierPrimitives';

interface PromptInputProps {
  prompt: string;
  setPrompt: (prompt: string) => void;
  onSubmit: () => void;
  onAnalyze: () => void;
  isLoading: boolean;
  isGenerating: boolean;
  isFirstRun: boolean;
  mode: GenerationMode;
  setMode: (mode: GenerationMode) => void;
  compiledPromptLength?: number;
  maxPromptChars?: number;
}

const PromptInput: React.FC<PromptInputProps> = ({
  prompt,
  setPrompt,
  onSubmit,
  onAnalyze,
  isLoading,
  isGenerating,
  mode,
  setMode,
  compiledPromptLength,
  maxPromptChars = 8000,
}) => {
  const [validationError, setValidationError] = useState<string | null>(null);
  const hasPromptText = prompt.trim().length > 0;
  const effectiveLength = compiledPromptLength ?? prompt.trim().length;
  const isOverLimit = effectiveLength > maxPromptChars;

  const handleAnalyzeClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!hasPromptText) {
      setValidationError('Enter a story or scene idea before analyzing.');
      return;
    }
    setValidationError(null);
    onAnalyze();
  };

  const handleSubmitClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!hasPromptText) {
      setValidationError('Enter a story or scene idea before generating.');
      return;
    }
    setValidationError(null);
    onSubmit();
  };

  return (
    <div className="pcc-sheet flex flex-shrink-0 flex-col gap-1.5 rounded-lg px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <label
            htmlFor="prompt-textarea"
            className="font-display whitespace-nowrap text-xs font-bold text-pcc-ink dark:text-pcc-dark-ink"
          >
            Original Story / Scene Seed
          </label>
          <span aria-hidden="true" className="text-pcc-line dark:text-pcc-dark-line">
            ·
          </span>
          <span
            className={`pcc-tabular max-w-[48vw] break-words text-right font-mono text-[11px] leading-tight sm:max-w-none sm:whitespace-nowrap ${
              isOverLimit
                ? 'font-semibold text-pcc-danger-ink dark:text-pcc-dark-danger-ink'
                : 'text-pcc-muted dark:text-pcc-dark-muted'
            }`}
            title="Seed characters and compiled prompt character limit (max 8,000 chars)"
          >
            {prompt.length.toLocaleString()} seed · {effectiveLength.toLocaleString()}/{maxPromptChars.toLocaleString()} compiled chars
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Workspace mode"
            className={ATELIER_SEGMENT_GROUP}
          >
            <button
              type="button"
              onClick={() => setMode('story')}
              disabled={isLoading}
              aria-pressed={mode === 'story'}
              className={ATELIER_SEGMENT_TAB(mode === 'story')}
            >
              Story Mode
            </button>
            <button
              type="button"
              onClick={() => setMode('image')}
              disabled={isLoading}
              aria-pressed={mode === 'image'}
              className={ATELIER_SEGMENT_TAB(mode === 'image')}
            >
              Image Mode
            </button>
          </div>

          <button
            type="button"
            onClick={handleAnalyzeClick}
            disabled={isLoading || !hasPromptText}
            className={`${ATELIER_BTN_SECONDARY} whitespace-nowrap px-2.5 py-1`}
          >
            Reanalyze Idea
          </button>

          <button
            type="button"
            onClick={handleSubmitClick}
            disabled={isLoading || !hasPromptText}
            className={`${ATELIER_BTN_PRIMARY} whitespace-nowrap px-2.5 py-1`}
          >
            {isGenerating
              ? 'Generating...'
              : mode === 'story'
                ? 'Generate Story'
                : 'Generate Images'}
          </button>
        </div>
      </div>

      <textarea
        id="prompt-textarea"
        rows={2}
        value={prompt}
        onChange={(e) => {
          setPrompt(e.target.value);
          if (validationError && e.target.value.trim().length > 0) {
            setValidationError(null);
          }
        }}
        placeholder="Describe your story or scene idea (e.g. A cat hosting a party for its animal friends, sitting around a table eating and chatting)..."
        className={`${ATELIER_INPUT} resize-none leading-relaxed sm:text-sm`}
        disabled={isLoading}
        aria-invalid={Boolean(validationError)}
      />

      {validationError && (
        <p className="text-xs font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink" role="alert">
          {validationError}
        </p>
      )}
    </div>
  );
};

export default PromptInput;
