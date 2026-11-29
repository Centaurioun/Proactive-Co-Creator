/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ATELIER_INPUT } from '../ui/AtelierPrimitives';

interface PromptNotesViewProps {
  originalIdea: string;
  refinedPrompt: string;
  freeformNotes: string;
  onChangeFreeformNotes: (notes: string) => void;
}

const PromptNotesView: React.FC<PromptNotesViewProps> = ({
  originalIdea,
  refinedPrompt,
  freeformNotes,
  onChangeFreeformNotes,
}) => {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          <span>Derived Refined Prompt (From Confirmed Decisions)</span>
          <span className="text-[11px] font-normal text-pcc-muted dark:text-pcc-dark-muted">
            Original idea: &ldquo;{originalIdea.slice(0, 38)}...&rdquo;
          </span>
        </div>
        <pre className="pcc-mat flex-1 overflow-y-auto whitespace-pre-wrap rounded-md p-3 font-mono text-xs leading-relaxed text-pcc-ink dark:text-pcc-dark-ink">
          {refinedPrompt}
        </pre>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="freeform-author-notes"
          className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink"
        >
          Freeform Author Notes (Preserved Across AI Reanalysis)
        </label>
        <textarea
          id="freeform-author-notes"
          value={freeformNotes}
          onChange={(e) => onChangeFreeformNotes(e.target.value)}
          placeholder="Add custom dialogue snippets, stylistic instructions, or pacing notes that AI reanalysis must never overwrite..."
          className={`${ATELIER_INPUT} min-h-[90px] flex-1 resize-none`}
        />
      </div>
    </div>
  );
};

export default PromptNotesView;
