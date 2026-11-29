/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import type { Clarification } from '../shared/types';
import { ATELIER_BTN_SECONDARY, ATELIER_INPUT } from './ui/AtelierPrimitives';

interface ClarificationCardProps {
  clarifications: Clarification[];
  onRefresh: () => void;
  isLoading: boolean;
  error?: string | null;
  pendingAnswers: Record<string, string>;
  setPendingAnswers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  prompt?: string;
}

const ThinkingProcess: React.FC<{ prompt: string }> = ({ prompt = '' }) => {
  const [step, setStep] = useState(0);

  const steps = useMemo(() => {
    const baseSteps = [
      'Analyzing prompt for ambiguities...',
      'Identifying vague attributes...',
      'Detecting implicit entities...',
      'Evaluating semantic uncertainties...',
      'Drafting clarification questions...',
    ];

    if (prompt.length > 0) {
      const lowerPrompt = prompt.toLowerCase();
      if (lowerPrompt.includes('image') || lowerPrompt.includes('picture') || lowerPrompt.includes('scene')) {
        baseSteps.splice(1, 0, 'Scanning visual descriptors...');
      }
      if (lowerPrompt.includes('story') || lowerPrompt.includes('narrative') || lowerPrompt.includes('write')) {
        baseSteps.splice(1, 0, 'Evaluating narrative gaps...');
      }
      if (lowerPrompt.includes('video') || lowerPrompt.includes('movie')) {
        baseSteps.splice(1, 0, 'Checking temporal dynamics...');
      }
    }

    return baseSteps;
  }, [prompt]);

  useEffect(() => {
    const interval = setInterval(() => {
      setStep((s) => (s + 1) % steps.length);
    }, 2200);
    return () => clearInterval(interval);
  }, [steps]);

  return (
    <span className="min-w-[240px] text-center text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink">
      {steps[step]}
    </span>
  );
};

const ClarificationCard: React.FC<ClarificationCardProps> = ({
  clarifications,
  onRefresh,
  isLoading,
  error,
  pendingAnswers,
  setPendingAnswers,
  prompt = '',
}) => {
  const handleSelectOption = (question: string, option: string) => {
    setPendingAnswers((prev) => {
      if (prev[question] === option) {
        const next = { ...prev };
        delete next[question];
        return next;
      }
      return { ...prev, [question]: option };
    });
  };

  const handleCustomAnswerChange = (question: string, value: string) => {
    setPendingAnswers((prev) => {
      const next = { ...prev, [question]: value };
      if (!value.trim()) delete next[question];
      return next;
    });
  };

  return (
    <div className="pcc-sheet relative flex h-full flex-col overflow-hidden rounded-lg transition-colors duration-200">
      {isLoading && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center rounded-lg bg-pcc-canvas/85 backdrop-blur-sm dark:bg-pcc-dark-canvas/85"
          role="status"
          aria-live="polite"
        >
          <div className="pcc-sheet mx-4 flex w-full max-w-sm flex-col items-center rounded-xl p-6 shadow-lg">
            <svg
              className="mb-3 h-9 w-9 animate-spin text-pcc-action dark:text-pcc-dark-action"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            <ThinkingProcess prompt={prompt} />
          </div>
        </div>
      )}

      <div className={`flex h-full min-h-0 flex-col ${isLoading ? 'pointer-events-none opacity-30' : ''}`}>
        {error && !isLoading ? (
          <div className="flex flex-grow flex-col items-center justify-center p-4 text-center" role="alert">
            <div className="w-full max-w-md rounded-lg border border-pcc-danger-ink/40 bg-pcc-danger p-6">
              <p className="mb-1 text-sm font-semibold text-pcc-danger-ink dark:text-pcc-dark-danger-ink">
                Could not load clarifications
              </p>
              <p className="mb-4 text-xs text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{error}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="rounded-lg bg-pcc-danger-ink px-4 py-2 text-xs font-semibold text-white transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:bg-pcc-dark-danger-ink dark:text-pcc-dark-canvas"
              >
                Retry Clarifications
              </button>
            </div>
          </div>
        ) : clarifications.length === 0 && !isLoading ? (
          <div className="flex flex-grow flex-col p-4">
            <div className="pcc-mat flex flex-grow flex-col items-center justify-center rounded-lg p-8 text-center text-pcc-muted dark:text-pcc-dark-muted">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="mb-3 h-11 w-11 text-pcc-muted dark:text-pcc-dark-muted"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
                />
              </svg>
              <p className="text-sm font-medium">
                Clarifying questions will appear here after analyzing or generating a prompt.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex-grow space-y-5 overflow-y-auto p-4">
              {clarifications.map((item, index) => {
                const selectedAnswer = pendingAnswers[item.question] ?? '';
                const customText =
                  selectedAnswer && !item.options.includes(selectedAnswer) ? selectedAnswer : '';

                return (
                  <div
                    key={`${item.question}-${index}`}
                    className="border-b border-pcc-line pb-4 last:border-0 last:pb-0 dark:border-pcc-dark-line"
                  >
                    <p className="mb-2.5 text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink">
                      {item.question}
                    </p>
                    <div className="mb-2.5 flex flex-wrap gap-2" role="group" aria-label={item.question}>
                      {item.options.map((option) => {
                        const isSelected = selectedAnswer === option;
                        return (
                          <button
                            key={option}
                            type="button"
                            onClick={() => handleSelectOption(item.question, option)}
                            disabled={isLoading}
                            aria-pressed={isSelected}
                            className={`min-h-[34px] rounded-md border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus ${
                              isSelected
                                ? 'border-pcc-action bg-pcc-action text-pcc-action-contrast font-semibold dark:border-pcc-dark-action dark:bg-pcc-dark-action dark:text-pcc-dark-action-contrast'
                                : 'border-pcc-control bg-pcc-canvas text-pcc-ink hover:bg-pcc-mat dark:border-pcc-dark-control dark:bg-pcc-dark-canvas dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-mat'
                            }`}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={customText}
                      onChange={(e) => handleCustomAnswerChange(item.question, e.target.value)}
                      placeholder="Or type a custom answer..."
                      aria-label={`Custom answer for: ${item.question}`}
                      disabled={isLoading}
                      className={ATELIER_INPUT}
                    />
                  </div>
                );
              })}
            </div>

            {clarifications.length > 0 && (
              <div className="pcc-mat flex flex-shrink-0 flex-col items-center justify-between gap-3 border-t border-pcc-line p-3.5 sm:flex-row dark:border-pcc-dark-line">
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isLoading}
                  className={`${ATELIER_BTN_SECONDARY} min-h-[38px] shrink-0 whitespace-nowrap`}
                  title="Get different questions"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                    />
                  </svg>
                  <span>Refresh Questions</span>
                </button>
                <span className="text-center text-xs text-pcc-muted dark:text-pcc-dark-muted sm:text-right">
                  Select options, then click &ldquo;Update Prompt&rdquo;.
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ClarificationCard;
