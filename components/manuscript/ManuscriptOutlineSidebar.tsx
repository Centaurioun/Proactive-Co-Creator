/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import type { ManuscriptSection } from '../../shared/narrativeTypes';
import { describeEmptyOutlineState } from '../../lib/controller/navigationFlush';

export interface ManuscriptOutlineSidebarProps {
  outlineOpen: boolean;
  sections: ManuscriptSection[];
  visibleSections: ManuscriptSection[];
  chapters: ManuscriptSection[];
  chronologyMarkers: string[];
  selectedSectionId?: string;
  search: string;
  chapterFilter: string;
  chronologyFilter: string;
  enabled: boolean;
  saving: boolean;
  adopting: boolean;
  buttonClassName: string;
  fieldClassName: string;
  onAddSection: (kind: 'scene' | 'chapter') => void;
  onChangeSearch: (value: string) => void;
  onChangeChapterFilter: (value: string) => void;
  onChangeChronologyFilter: (value: string) => void;
  onSelectSection: (sectionId: string) => void;
}

const ManuscriptOutlineSidebar: React.FC<ManuscriptOutlineSidebarProps> = ({
  outlineOpen,
  sections,
  visibleSections,
  chapters,
  chronologyMarkers,
  selectedSectionId,
  search,
  chapterFilter,
  chronologyFilter,
  enabled,
  saving,
  adopting,
  buttonClassName,
  fieldClassName,
  onAddSection,
  onChangeSearch,
  onChangeChapterFilter,
  onChangeChronologyFilter,
  onSelectSection,
}) => {
  const sectionIndexById = new Map(sections.map((section, idx) => [section.id, idx]));

  return (
    <aside
      id="manuscript-outline"
      className={`${outlineOpen ? 'block' : 'hidden'} pcc-mat min-w-0 rounded-xl p-4 lg:block`}
      aria-label="Manuscript outline"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          Outline
        </h2>
        <span className="pcc-tabular text-xs text-pcc-muted dark:text-pcc-dark-muted">
          {sections.length} {sections.length === 1 ? 'part' : 'parts'}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClassName}
          disabled={!enabled || saving || adopting}
          onClick={() => onAddSection('chapter')}
        >
          Add chapter
        </button>
        <button
          type="button"
          className={buttonClassName}
          disabled={!enabled || saving || adopting}
          onClick={() => onAddSection('scene')}
        >
          Add scene
        </button>
      </div>
      <label className="mt-4 block text-xs font-medium text-pcc-ink dark:text-pcc-dark-ink">
        Find in manuscript
        <input
          className={`${fieldClassName} mt-1`}
          value={search}
          onChange={(event) => onChangeSearch(event.target.value)}
        />
      </label>
      <label className="mt-3 block text-xs font-medium text-pcc-ink dark:text-pcc-dark-ink">
        Chapter
        <select
          className={`${fieldClassName} mt-1`}
          value={chapterFilter}
          onChange={(event) => onChangeChapterFilter(event.target.value)}
        >
          <option value="">All sections</option>
          {chapters.map((chapter, position) => (
            <option key={chapter.id} value={chapter.id}>
              {chapter.title || `Chapter ${position + 1}`}
            </option>
          ))}
          <option value="__unchaptered">Unchaptered scenes</option>
        </select>
      </label>
      <label className="mt-3 block text-xs font-medium text-pcc-ink dark:text-pcc-dark-ink">
        Story chronology
        <select
          className={`${fieldClassName} mt-1`}
          value={chronologyFilter}
          onChange={(event) => onChangeChronologyFilter(event.target.value)}
        >
          <option value="">All chronology markers</option>
          {chronologyMarkers.map((marker) => (
            <option key={marker} value={marker}>
              {marker}
            </option>
          ))}
        </select>
      </label>
      <ol className="mt-3 space-y-1">
        {visibleSections.map((section) => (
          <li key={section.id} className={section.chapterId ? 'pl-3' : ''}>
            <button
              type="button"
              disabled={adopting}
              onClick={() => onSelectSection(section.id)}
              aria-current={section.id === selectedSectionId ? 'true' : undefined}
              className="w-full rounded-md px-2.5 py-1.5 text-left text-sm text-pcc-ink transition-colors break-words hover:bg-pcc-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pcc-focus aria-[current=true]:border aria-[current=true]:border-pcc-action/35 aria-[current=true]:bg-pcc-surface aria-[current=true]:font-semibold aria-[current=true]:text-pcc-action dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-surface/70 dark:aria-[current=true]:border-pcc-dark-action/40 dark:aria-[current=true]:bg-pcc-dark-surface dark:aria-[current=true]:text-pcc-dark-action"
            >
              {section.title ||
                `${section.kind === 'chapter' ? 'Chapter' : 'Scene'} ${(sectionIndexById.get(section.id) ?? 0) + 1}`}
              {section.kind === 'scene' && !section.chapterId ? (
                <span className="ml-2 text-xs font-normal text-pcc-muted dark:text-pcc-dark-muted">
                  Unchaptered
                </span>
              ) : null}
              {section.kind === 'scene' &&
              section.chapterId &&
              !chapters.some((chapter) => chapter.id === section.chapterId) ? (
                <span className="ml-2 text-xs font-medium text-pcc-stale-ink dark:text-pcc-dark-stale-ink">
                  Orphaned chapter link
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
      {visibleSections.length === 0 && (
        <p className="mt-2 text-sm text-pcc-muted dark:text-pcc-dark-muted">
          {describeEmptyOutlineState(
            sections.length,
            Boolean(search.trim() || chapterFilter || chronologyFilter)
          )}
        </p>
      )}
    </aside>
  );
};

export default ManuscriptOutlineSidebar;
