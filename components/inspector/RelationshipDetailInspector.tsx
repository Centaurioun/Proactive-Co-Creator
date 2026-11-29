/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import type { Relationship } from '../../shared/types';
import {
  ATELIER_BTN_DANGER,
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface RelationshipDetailInspectorProps {
  selectedRelationship: Relationship;
  onSelectRelationship: (relationship: Relationship | null) => void;
  onUpdateRelationshipById: (
    relationshipId: string,
    updates: {
      label?: string;
      status?: 'confirmed' | 'rejected' | 'pending';
      reverseDirection?: boolean;
    }
  ) => void;
  onRemoveRelationship: (relIdOrSource: string, target?: string) => void;
}

const RelationshipDetailInspector: React.FC<RelationshipDetailInspectorProps> = ({
  selectedRelationship,
  onSelectRelationship,
  onUpdateRelationshipById,
  onRemoveRelationship,
}) => {
  const [labelDraft, setLabelDraft] = useState(selectedRelationship.label);
  const [prevRelLabel, setPrevRelLabel] = useState(selectedRelationship.label);

  if (selectedRelationship.label !== prevRelLabel) {
    setPrevRelLabel(selectedRelationship.label);
    setLabelDraft(selectedRelationship.label);
  }

  return (
    <div className="space-y-3 p-3 rounded-lg border border-pcc-action/35 bg-pcc-mat/45 dark:border-pcc-dark-action/35 dark:bg-pcc-dark-mat/45">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-pcc-action dark:text-pcc-dark-action">
            Directed Relationship Inspector
          </span>
          <h3 className="font-display text-sm font-bold text-pcc-ink dark:text-pcc-dark-ink mt-0.5">
            {selectedRelationship.source} &rarr; {selectedRelationship.target}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <AtelierStatusBadge
              tone={
                selectedRelationship.status === 'confirmed'
                  ? 'canon'
                  : selectedRelationship.status === 'rejected'
                    ? 'danger'
                    : 'belief'
              }
              label={selectedRelationship.status ?? 'confirmed'}
              className="text-[10px] uppercase"
            />
            {selectedRelationship.provenance && (
              <span className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                · {selectedRelationship.provenance}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSelectRelationship(null)}
          className="text-xs text-pcc-action dark:text-pcc-dark-action hover:underline font-medium shrink-0"
        >
          All Entities
        </button>
      </div>

      {/* Direction & Status Controls */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-pcc-line dark:border-pcc-dark-line">
        {selectedRelationship.id && (
          <>
            <button
              type="button"
              onClick={() =>
                onUpdateRelationshipById(selectedRelationship.id!, {
                  reverseDirection: true,
                })
              }
              className={`${ATELIER_BTN_SECONDARY} !min-h-7 !px-2.5 !py-1 !text-xs`}
              title="Reverse edge direction (Source ⇄ Target)"
            >
              ⇄ Reverse Direction
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateRelationshipById(selectedRelationship.id!, {
                  status: 'confirmed',
                })
              }
              className={
                selectedRelationship.status === 'confirmed'
                  ? `${ATELIER_BTN_PRIMARY} !min-h-7 !px-2.5 !py-1 !text-xs`
                  : `${ATELIER_BTN_SECONDARY} !min-h-7 !px-2.5 !py-1 !text-xs !border-pcc-evidence-ink/40 !text-pcc-evidence-ink dark:!border-pcc-dark-evidence-ink/40 dark:!text-pcc-dark-evidence-ink`
              }
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdateRelationshipById(selectedRelationship.id!, {
                  status: 'rejected',
                });
                onSelectRelationship(null);
              }}
              className={`${ATELIER_BTN_SECONDARY} !min-h-7 !px-2.5 !py-1 !text-xs !border-pcc-stale-ink/40 !text-pcc-stale-ink dark:!border-pcc-dark-stale-ink/40 dark:!text-pcc-dark-stale-ink`}
            >
              Reject
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            if (selectedRelationship.id) {
              onRemoveRelationship(selectedRelationship.id);
            } else {
              onRemoveRelationship(
                selectedRelationship.source,
                selectedRelationship.target
              );
            }
            onSelectRelationship(null);
          }}
          className={`${ATELIER_BTN_DANGER} !min-h-7 !px-2.5 !py-1 !text-xs ml-auto`}
        >
          Delete Edge
        </button>
      </div>

      {/* Edit Relationship Label */}
      {selectedRelationship.id && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!labelDraft.trim()) return;
            onUpdateRelationshipById(selectedRelationship.id!, {
              label: labelDraft.trim(),
              status: 'confirmed',
            });
          }}
          className="pt-2 border-t border-pcc-line dark:border-pcc-dark-line space-y-2"
        >
          <label
            htmlFor="inspector-rel-label"
            className="block text-xs font-semibold text-pcc-secondary dark:text-pcc-dark-secondary"
          >
            Relationship Predicate / Label
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="inspector-rel-label"
              type="text"
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              placeholder="Relationship label..."
              aria-label="Edit relationship label"
              className={`${ATELIER_INPUT} flex-1 !px-2.5 !py-1.5 !text-xs`}
            />
            <button
              type="submit"
              className={`${ATELIER_BTN_PRIMARY} !min-h-8 !px-3 !py-1.5 !text-xs`}
            >
              Save Label
            </button>
          </div>

          {selectedRelationship.alternatives &&
            selectedRelationship.alternatives.length > 0 && (
              <div className="pt-1">
                <span className="block text-[11px] text-pcc-muted dark:text-pcc-dark-muted mb-1">
                  Suggested Alternatives (click to apply):
                </span>
                <div className="flex flex-wrap gap-1">
                  {selectedRelationship.alternatives.map((alt) => (
                    <button
                      key={alt.name}
                      type="button"
                      onClick={() => {
                        setLabelDraft(alt.name);
                        onUpdateRelationshipById(selectedRelationship.id!, {
                          label: alt.name,
                          status: 'confirmed',
                        });
                      }}
                      className="text-xs px-2 py-0.5 rounded bg-pcc-surface hover:bg-pcc-mat text-pcc-secondary border border-pcc-line dark:bg-pcc-dark-surface dark:hover:bg-pcc-dark-mat dark:text-pcc-dark-secondary dark:border-pcc-dark-line transition-colors"
                    >
                      {alt.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
        </form>
      )}
    </div>
  );
};

export default RelationshipDetailInspector;
