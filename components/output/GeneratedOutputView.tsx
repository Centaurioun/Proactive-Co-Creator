/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { GenerationMode } from '../../shared/types';
import { ATELIER_BTN_PRIMARY } from '../ui/AtelierPrimitives';

interface StoryProviderUsage {
  storyText: string;
  usage: {
    inputTokens?: number;
    outputTokens?: number;
    source: 'provider-observed' | 'estimate' | 'unknown';
  };
}

interface GeneratedOutputViewProps {
  mode: GenerationMode;
  isLoading: boolean;
  error: string | null;
  displayedOutdated: boolean;
  displayedStory: string | null;
  displayedImages: string[];
  imageWarning?: string | null;
  storyProviderSelection: { connectionId: string; modelId?: string; reasoningLevel?: string };
  chatGptStorySelected: boolean;
  chatGptStoryBlocked: boolean;
  chatGptStoryBlockReason: string;
  storyProviderUsage: StoryProviderUsage | null;
  onGenerate: () => void;
  onSelectImage: (image: string) => void;
}

const PLACEHOLDER_COUNT = 4;

const StoryBody: React.FC<{
  isLoading: boolean;
  displayedStory: string | null;
  chatGptStoryBlocked: boolean;
  storyProviderSelection: { connectionId: string };
  storyProviderUsage: StoryProviderUsage | null;
  onGenerate: () => void;
}> = ({
  isLoading,
  displayedStory,
  chatGptStoryBlocked,
  storyProviderSelection,
  storyProviderUsage,
  onGenerate,
}) => {
  if (isLoading) {
    return (
      <div className="py-8 text-center text-xs font-medium text-pcc-muted dark:text-pcc-dark-muted">
        Writing story from your confirmed Story Bible and Belief Graph...
      </div>
    );
  }
  if (!displayedStory) {
    return (
      <div className="pcc-mat flex flex-col items-center justify-center gap-2 rounded-md p-6 text-center">
        <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
          No story generated yet. Confirm your creative decisions or click Generate Story when ready.
        </p>
        <button
          type="button"
          onClick={onGenerate}
          disabled={chatGptStoryBlocked}
          className={ATELIER_BTN_PRIMARY}
        >
          Generate Story from Confirmed Plan
        </button>
      </div>
    );
  }
  return (
    <article className="pcc-editorial pcc-mat space-y-2.5 rounded-md p-4 text-sm leading-relaxed text-pcc-ink dark:text-pcc-dark-ink">
      {displayedStory
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      {storyProviderSelection.connectionId === 'chatgpt-plan' &&
        storyProviderUsage &&
        displayedStory === storyProviderUsage.storyText && (
          <p className="border-t border-pcc-line pt-2 font-sans text-xs text-pcc-muted dark:border-pcc-dark-line dark:text-pcc-dark-muted">
            {storyProviderUsage.usage.source === 'provider-observed'
              ? `Provider-observed usage: input ${storyProviderUsage.usage.inputTokens ?? 'not reported'} tokens; output ${storyProviderUsage.usage.outputTokens ?? 'not reported'} tokens.`
              : 'The provider did not report token usage for this response.'}
          </p>
        )}
    </article>
  );
};

const ImageGridBody: React.FC<{
  isLoading: boolean;
  displayedImages: string[];
  onSelectImage: (image: string) => void;
}> = ({ isLoading, displayedImages, onSelectImage }) => {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: PLACEHOLDER_COUNT }, (_, index) => (
          <div
            key={index}
            className="pcc-mat flex aspect-square items-center justify-center rounded-md text-xs text-pcc-muted dark:text-pcc-dark-muted"
          >
            Generating...
          </div>
        ))}
      </div>
    );
  }
  if (displayedImages.length > 0) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {displayedImages.map((image, index) => (
          <button
            key={index}
            type="button"
            onClick={() => onSelectImage(image)}
            aria-label={`Preview generated image ${index + 1}`}
            className="pcc-mat group relative aspect-square cursor-zoom-in overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus"
          >
            <img
              src={image}
              alt={`Generated output ${index + 1}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Array.from({ length: PLACEHOLDER_COUNT }, (_, index) => (
        <div
          key={index}
          className="pcc-mat flex aspect-square items-center justify-center rounded-md p-2 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted"
        >
          Image Slot {index + 1} (Explicit user trigger required)
        </div>
      ))}
    </div>
  );
};

const GeneratedOutputView: React.FC<GeneratedOutputViewProps> = ({
  mode,
  isLoading,
  error,
  displayedOutdated,
  displayedStory,
  displayedImages,
  imageWarning,
  storyProviderSelection,
  chatGptStorySelected,
  chatGptStoryBlocked,
  chatGptStoryBlockReason,
  storyProviderUsage,
  onGenerate,
  onSelectImage,
}) => {
  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto">
      {mode === 'story' && (
        <div
          className="pcc-mat mb-3 rounded-md px-3 py-2 text-xs text-pcc-ink dark:text-pcc-dark-ink"
          role="status"
        >
          <p className="font-semibold">
            Effective Story route:{' '}
            {storyProviderSelection.connectionId === 'chatgpt-plan'
              ? 'ChatGPT plan'
              : storyProviderSelection.connectionId}{' '}
            · model {storyProviderSelection.modelId ?? 'provider default / not selected'} · reasoning{' '}
            {storyProviderSelection.reasoningLevel ?? 'not selected'}.
          </p>
          {chatGptStorySelected && (
            <>
              <p className="mt-1 text-pcc-muted dark:text-pcc-dark-muted">
                A request may consume included ChatGPT allowance or eligible credits. Failed, cancelled, incomplete, or uncertain requests may still count. PCC will not retry, continue, or fall back to Gemini or API billing; local cancellation may not stop work already received upstream.
              </p>
              <p className="mt-1">
                {chatGptStoryBlocked ? chatGptStoryBlockReason : 'This local server is enabled for explicit Story requests.'}
              </p>
            </>
          )}
        </div>
      )}
      {displayedOutdated && !isLoading && (displayedImages.length > 0 || displayedStory) && (
        <div className="mb-2.5 flex items-center justify-between gap-2 rounded-md border border-pcc-stale/45 bg-pcc-stale/15 px-3 py-2 text-xs text-pcc-stale-ink dark:border-pcc-dark-stale/45 dark:bg-pcc-dark-stale/15 dark:text-pcc-dark-stale-ink">
          <span>
            Story plan has been updated since this output was generated. Previous output is preserved below.
          </span>
          <button
            type="button"
            onClick={onGenerate}
            disabled={chatGptStoryBlocked}
            className="whitespace-nowrap rounded-md bg-pcc-stale-ink px-2.5 py-1 font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-pcc-dark-stale-ink dark:text-pcc-dark-canvas"
          >
            Regenerate Now
          </button>
        </div>
      )}

      {mode === 'image' && imageWarning && !isLoading && !error && (
        <div
          className="mb-2.5 rounded-md border border-pcc-stale/45 bg-pcc-stale/15 px-3 py-2 text-xs text-pcc-stale-ink dark:border-pcc-dark-stale/45 dark:bg-pcc-dark-stale/15 dark:text-pcc-dark-stale-ink"
          role="status"
        >
          {imageWarning}
        </div>
      )}

      {error ? (
        <div
          className="rounded-md border border-pcc-danger-ink/40 bg-pcc-danger p-4 text-xs text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
          role="alert"
        >
          <p className="mb-1 font-semibold">Generation Failed</p>
          <p>{error}</p>
        </div>
      ) : mode === 'story' ? (
        <StoryBody
          isLoading={isLoading}
          displayedStory={displayedStory}
          chatGptStoryBlocked={chatGptStoryBlocked}
          storyProviderSelection={storyProviderSelection}
          storyProviderUsage={storyProviderUsage}
          onGenerate={onGenerate}
        />
      ) : (
        <ImageGridBody
          isLoading={isLoading}
          displayedImages={displayedImages}
          onSelectImage={onSelectImage}
        />
      )}
    </div>
  );
};

export default GeneratedOutputView;
