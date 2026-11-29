/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import AttributeEditor from '../AttributeEditor';
import type { Entity, Relationship } from '../../shared/types';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  ATELIER_SELECT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

export function canAddCustomAttribute(name: string, value: string): boolean {
  return Boolean(name.trim() && value.trim());
}

interface EntityDetailInspectorProps {
  selectedEntity: Entity;
  objectEntities: Entity[];
  entityRelationships: Relationship[];
  isLoading: boolean;
  onSelectEntity: (entity: Entity | null) => void;
  onSelectRelationship: (relationship: Relationship | null) => void;
  onAttributeChange: (entityName: string, attributeName: string, newValue: string) => void;
  onRenameEntity: (entityIdOrName: string, newName: string) => void;
  onUpsertRelationship: (source: string, target: string, label: string) => void;
  onRemoveRelationship: (relIdOrSource: string, target?: string) => void;
}

const EntityDetailInspector: React.FC<EntityDetailInspectorProps> = ({
  selectedEntity,
  objectEntities,
  entityRelationships,
  isLoading,
  onSelectEntity,
  onSelectRelationship,
  onAttributeChange,
  onRenameEntity,
  onUpsertRelationship,
  onRemoveRelationship,
}) => {
  const [renameDraft, setRenameDraft] = useState('');
  const [newAttrName, setNewAttrName] = useState('');
  const [newAttrValue, setNewAttrValue] = useState('');
  const [newRelTarget, setNewRelTarget] = useState('');
  const [newRelLabel, setNewRelLabel] = useState('');

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2 border-b border-pcc-line dark:border-pcc-dark-line pb-3">
        <div>
          <div className="text-[11px] text-pcc-muted dark:text-pcc-dark-muted mb-0.5">
            <span className="capitalize">{selectedEntity.category ?? 'entity'}</span>
            <span aria-hidden="true"> · </span>
            <span>
              {selectedEntity.presence_in_prompt ? 'Explicit in prompt' : 'AI Inferred'}
            </span>
            <span aria-hidden="true"> · </span>
            <span className="capitalize">{selectedEntity.status ?? 'confirmed'}</span>
          </div>
          <h3 className="font-display text-base font-bold text-pcc-ink dark:text-pcc-dark-ink">
            {selectedEntity.name}
          </h3>
          {selectedEntity.description && (
            <p className="text-xs text-pcc-secondary dark:text-pcc-dark-secondary mt-1">
              {selectedEntity.description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onSelectEntity(null)}
          className={`${ATELIER_BTN_SECONDARY} !min-h-7 !px-2 !py-1 !text-xs`}
        >
          All Entities
        </button>
      </div>

      {/* Rename Entity (preserves stable ID and relationships) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (renameDraft.trim()) {
            onRenameEntity(selectedEntity.id ?? selectedEntity.name, renameDraft.trim());
            setRenameDraft('');
          }
        }}
        className="flex gap-1.5 items-center"
      >
        <input
          type="text"
          value={renameDraft}
          onChange={(e) => setRenameDraft(e.target.value)}
          placeholder={`Rename "${selectedEntity.name}"...`}
          aria-label={`Rename ${selectedEntity.name}`}
          className={`${ATELIER_INPUT} flex-1 min-w-0 !px-2.5 !py-1.5 !text-xs`}
        />
        <button
          type="submit"
          disabled={!renameDraft.trim()}
          className={`${ATELIER_BTN_SECONDARY} !min-h-8 !px-2.5 !py-1.5 !text-xs`}
        >
          Rename
        </button>
      </form>

      {/* Attributes List */}
      <div>
        <h4 className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink mb-2">
          Attributes &amp; Existence
        </h4>
        <div className="divide-y divide-pcc-line dark:divide-pcc-dark-line border border-pcc-line dark:border-pcc-dark-line rounded-md bg-pcc-surface dark:bg-pcc-dark-surface px-2">
          {selectedEntity.attributes.map((attr) => (
            <AttributeEditor
              key={attr.id ?? attr.name}
              attribute={attr}
              entity={selectedEntity}
              onChange={onAttributeChange}
              isLoading={isLoading}
              pendingValue={attr.confirmedValue}
            />
          ))}
        </div>

        {/* Add Custom Attribute */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canAddCustomAttribute(newAttrName, newAttrValue)) {
              onAttributeChange(
                selectedEntity.name,
                newAttrName.trim(),
                newAttrValue.trim()
              );
              setNewAttrName('');
              setNewAttrValue('');
            }
          }}
          className="mt-2.5 flex gap-1.5"
        >
          <input
            type="text"
            value={newAttrName}
            onChange={(e) => setNewAttrName(e.target.value)}
            placeholder="New attribute (e.g. outfit)"
            aria-label="New attribute name"
            className={`${ATELIER_INPUT} w-1/2 !px-2 !py-1.5 !text-xs`}
          />
          <input
            type="text"
            value={newAttrValue}
            onChange={(e) => setNewAttrValue(e.target.value)}
            placeholder="Value (e.g. velvet vest)"
            aria-label="New attribute value"
            className={`${ATELIER_INPUT} w-1/2 !px-2 !py-1.5 !text-xs`}
          />
          <button
            type="submit"
            disabled={!canAddCustomAttribute(newAttrName, newAttrValue)}
            className={`${ATELIER_BTN_PRIMARY} !min-h-8 !px-2.5 !py-1.5 !text-xs`}
          >
            Add
          </button>
        </form>
      </div>

      {/* Connected Relationships */}
      <div>
        <h4 className="text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink mb-2">
          Connected Relationships ({entityRelationships.length})
        </h4>
        {entityRelationships.length > 0 ? (
          <div className="space-y-1.5">
            {entityRelationships.map((rel) => (
              <div
                key={rel.id ?? `${rel.source}-${rel.target}-${rel.label}`}
                className="flex items-center justify-between gap-2 text-xs p-2 rounded border border-pcc-line dark:border-pcc-dark-line bg-pcc-mat/50 dark:bg-pcc-dark-mat/50"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectEntity(null);
                    onSelectRelationship(rel);
                  }}
                  className="truncate text-left flex-1 hover:text-pcc-action dark:hover:text-pcc-dark-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus dark:focus-visible:ring-pcc-dark-focus rounded"
                  title="Inspect & edit this directed relationship"
                >
                  <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {rel.source}
                  </span>{' '}
                  <span className="text-pcc-action dark:text-pcc-dark-action font-medium">
                    {rel.label}
                  </span>{' '}
                  <span className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {rel.target}
                  </span>
                  {rel.status === 'pending' && (
                    <AtelierStatusBadge
                      tone="belief"
                      label="pending"
                      className="ml-1.5 text-[10px]"
                    />
                  )}
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectEntity(null);
                      onSelectRelationship(rel);
                    }}
                    className="text-pcc-action dark:text-pcc-dark-action hover:underline text-xs px-1 font-medium"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      rel.id
                        ? onRemoveRelationship(rel.id)
                        : onRemoveRelationship(rel.source, rel.target)
                    }
                    className="text-pcc-muted hover:text-pcc-danger-ink dark:text-pcc-dark-muted dark:hover:text-pcc-dark-danger-ink text-xs px-1"
                    aria-label={`Remove relationship ${rel.source} ${rel.label} ${rel.target}`}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">No relationships linked yet.</p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newRelTarget && newRelLabel.trim()) {
              onUpsertRelationship(selectedEntity.name, newRelTarget, newRelLabel.trim());
              setNewRelLabel('');
            }
          }}
          className="mt-2.5 flex gap-1.5"
        >
          <select
            aria-label="Target entity for relationship"
            value={newRelTarget}
            onChange={(e) => setNewRelTarget(e.target.value)}
            className={`${ATELIER_SELECT} w-2/5 !min-h-8 !px-2 !py-1.5 !text-xs`}
          >
            <option value="">Target entity...</option>
            {objectEntities
              .filter((e) => (e.id && selectedEntity.id ? e.id !== selectedEntity.id : e.name !== selectedEntity.name))
              .map((e) => (
                <option key={e.id ?? e.name} value={e.name}>
                  {e.name}
                </option>
              ))}
          </select>
          <input
            type="text"
            value={newRelLabel}
            onChange={(e) => setNewRelLabel(e.target.value)}
            placeholder="Relationship (e.g. seated beside)"
            aria-label="Relationship label"
            className={`${ATELIER_INPUT} flex-1 min-w-0 !px-2 !py-1.5 !text-xs`}
          />
          <button
            type="submit"
            disabled={!newRelTarget || !newRelLabel.trim()}
            className={`${ATELIER_BTN_PRIMARY} !min-h-8 !px-2.5 !py-1.5 !text-xs`}
          >
            Link
          </button>
        </form>
      </div>
    </div>
  );
};

export default EntityDetailInspector;
