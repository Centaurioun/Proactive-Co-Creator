import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CreativeProject } from '../../shared/types';
import { manuscriptSections } from '../../lib/narrative/manuscriptModel';
import type { CompanionPaneKind, WorkspaceMode } from '../../lib/workspacePreference';
import {
  filterCreativeSessionsForReaderScope,
  type ReaderScopedProjection,
} from '../../lib/narrative/readerScope';

export interface CommandPaletteActionItem {
  id: string;
  group: 'Navigation' | 'Scene' | 'Entity' | 'Creative Session' | 'Workspace Action';
  title: string;
  subtitle: string;
  keywords: string;
  run: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: CreativeProject;
  readerProjection?: ReaderScopedProjection;
  onNavigateWorkspace: (mode: WorkspaceMode) => void;
  onJumpToSection: (sectionId: string) => void;
  onInspectEntity: (entityId: string) => void;
  onOpenCreativeSession: (sessionId: string) => void;
  onOpenCompanion: (kind: CompanionPaneKind) => void;
  onOpenSearch: () => void;
  onOpenContextInspector: () => void;
  onOpenProposalsLocks: () => void;
  onOpenStudioSubView?: (subView: 'sessions' | 'compass' | 'toolbelt' | 'story-lab') => void;
  onOpenMultiverse?: () => void;
  onApplyWorkspacePreset?: (presetId: string) => void;
}

export interface BuildCommandPaletteItemsParams {
  project: CreativeProject;
  readerProjection?: ReaderScopedProjection;
  onNavigateWorkspace: (mode: WorkspaceMode) => void;
  onJumpToSection: (sectionId: string) => void;
  onInspectEntity: (entityId: string) => void;
  onOpenCreativeSession: (sessionId: string) => void;
  onOpenCompanion: (kind: CompanionPaneKind) => void;
  onOpenSearch: () => void;
  onOpenContextInspector: () => void;
  onOpenProposalsLocks: () => void;
  onOpenStudioSubView?: (subView: 'sessions' | 'compass' | 'toolbelt' | 'story-lab') => void;
  onOpenMultiverse?: () => void;
  onApplyWorkspacePreset?: (presetId: string) => void;
}

export function buildCommandPaletteItems(
  params: BuildCommandPaletteItemsParams
): CommandPaletteActionItem[] {
  const {
    project,
    readerProjection,
    onNavigateWorkspace,
    onJumpToSection,
    onInspectEntity,
    onOpenCreativeSession,
    onOpenCompanion,
    onOpenSearch,
    onOpenContextInspector,
    onOpenProposalsLocks,
    onOpenStudioSubView,
    onOpenMultiverse,
    onApplyWorkspacePreset,
  } = params;

  const isReaderScoped = Boolean(readerProjection?.isReaderScoped);
  const isScopeRestricted = Boolean(
    readerProjection?.isReaderScoped || readerProjection?.isWorldTimeFiltered
  );

  const list: CommandPaletteActionItem[] = [
    {
      id: 'nav-write',
      group: 'Navigation',
      title: 'Go to Write (Manuscript Studio)',
      subtitle: 'Open Working Manuscript · Yaz / Taslak Alanı',
      keywords: 'write yaz manuscript editor taslak',
      run: () => onNavigateWorkspace('write'),
    },
    {
      id: 'nav-world',
      group: 'Navigation',
      title: 'Go to World (Story Bible, Graph & Relationships)',
      subtitle: 'Inspect canonical entities, relationships, and Story Bible · Evren',
      keywords: 'world plan evren story bible graph',
      run: () => onNavigateWorkspace('world'),
    },
    {
      id: 'nav-studio',
      group: 'Navigation',
      title: 'Go to Creative Studio (Discover, Grill Me, Focused, Lab)',
      subtitle: 'Persistent sessions, ideation & interview · Yaratıcı Stüdyo',
      keywords: 'studio creative grill me discover keşfet yaratıcı stüdyo',
      run: () => onNavigateWorkspace('studio'),
    },
    {
      id: 'nav-develop',
      group: 'Navigation',
      title: 'Go to Story Development',
      subtitle: 'Scoped craft development & preservation policies · Hikaye Geliştirme',
      keywords: 'develop story development geliştirme craft',
      run: () => onNavigateWorkspace('develop'),
    },
    {
      id: 'nav-review',
      group: 'Navigation',
      title: 'Go to Review (Issues, Sync & History)',
      subtitle: 'Continuity review, sync & revision history · İnceleme',
      keywords: 'review sync issues inceleme geçmiş',
      run: () => onNavigateWorkspace('review'),
    },
    ...(!isReaderScoped
      ? [
          {
            id: 'nav-projects',
            group: 'Navigation' as const,
            title: 'Go to Projects Hub',
            subtitle: 'Switch projects, backups & archives · Projeler',
            keywords: 'projects hub projeler yedek',
            run: () => onNavigateWorkspace('projects'),
          },
        ]
      : []),
    {
      id: 'act-qa',
      group: 'Workspace Action',
      title: 'Open Story Q&A Companion',
      subtitle: 'Source-grounded canon Q&A side-by-side · Hikaye Soru-Cevap',
      keywords: 'qa question answer soru cevap canon',
      run: () => onOpenCompanion('qa'),
    },
    {
      id: 'act-search',
      group: 'Workspace Action',
      title: 'Open Narrative Search & Memory (E1)',
      subtitle: 'Hybrid keyword & semantic retrieval · Bellek Arama',
      keywords: 'search memory index arama bellek',
      run: onOpenSearch,
    },
    ...(!isReaderScoped
      ? [
          {
            id: 'act-inspector',
            group: 'Workspace Action' as const,
            title: 'Open Context Inspector',
            subtitle: 'Inspect packed tokens, excluded sources & locks · Bağlam Denetçisi',
            keywords: 'context inspector token locks bağlam',
            run: onOpenContextInspector,
          },
          {
            id: 'act-e3',
            group: 'Workspace Action' as const,
            title: 'Open Unified Proposal Review & Creative Locks (E3)',
            subtitle: 'Stage diffs, Visual Change Map (V7), Selective Revert & locks · Öneriler ve Kilitler',
            keywords: 'proposal diff change map locks revert e3 öneri kilit geri al',
            run: onOpenProposalsLocks,
          },
          {
            id: 'wp05-compass-dna',
            group: 'Workspace Action' as const,
            title: 'Open Creative Compass, Intensity & Creative DNA',
            subtitle: 'Literary risk level, project/general DNA & constraints · Yaratıcı Pusula ve DNA',
            keywords: 'compass dna intensity constraint lock pusula yoğunluk yaratıcı dna kilit',
            run: () => onOpenStudioSubView?.('compass'),
          },
          {
            id: 'wp05-toolbelt',
            group: 'Workspace Action' as const,
            title: 'Open Advanced Creative Toolbelt (Connections, Seeds, Foreshadowing)',
            subtitle: 'Connection Discovery, Story Seeds, Mystery Builder & Tension Map · Bağlantı Keşfi ve Tohumlar',
            keywords: 'connection discovery story seeds foreshadowing mystery tension theme bağlantı keşfi tohum ipucu gizem',
            run: () => onOpenStudioSubView?.('toolbelt'),
          },
          {
            id: 'wp05-story-lab',
            group: 'Workspace Action' as const,
            title: 'Open Story Lab (What-If, Scene Simulator, Reverse Plotting)',
            subtitle: 'Non-destructive alternate scenario sandbox · Hikaye Laboratuvarı / Ne Olurdu',
            keywords: 'story lab what if butterfly scene simulator alternative endings reverse plotting ne olurdu hikaye laboratuvarı',
            run: () => onOpenStudioSubView?.('story-lab'),
          },
          {
            id: 'wp05-multiverse',
            group: 'Workspace Action' as const,
            title: 'Open Story Multiverse, Alternative Comparison & Selective Transfer',
            subtitle: 'Compare branches & merge chosen elements via E3 · Çoklu Evren ve Seçici Aktarım',
            keywords: 'multiverse alternative project compare merge selective transfer çoklu evren alternatif karşılaştır aktarım',
            run: () => onOpenMultiverse?.(),
          },
        ]
      : []),
    {
      id: 'wp05-companion-original',
      group: 'Workspace Action',
      title: 'Open Read-Only Original Story Side-by-Side Companion',
      subtitle: 'Compare current draft beside original story · Orijinal Hikaye Yan Yana',
      keywords: 'original story side by side dual pane reference orijinal hikaye yan yana',
      run: () => onOpenCompanion('original-reference'),
    },
    ...(!isReaderScoped
      ? [
          {
            id: 'wp05-companion-alt-compare',
            group: 'Workspace Action' as const,
            title: 'Open Alternative Project Diff Side-by-Side Companion',
            subtitle: 'Read-only alternative project diff beside active workspace · Alternatif Karşılaştırma',
            keywords: 'alternative compare dual pane diff alternatif karşılaştırma yan yana',
            run: () => onOpenCompanion('alternative-compare'),
          },
        ]
      : []),
    {
      id: 'wp05-preset-drafting',
      group: 'Workspace Action',
      title: 'Preset: Focused Drafting',
      subtitle: 'Calm manuscript editor with Story Bible companion · Odaklı Yazım Düzeni',
      keywords: 'preset layout focused drafting calm odaklı yazım düzen',
      run: () => onApplyWorkspacePreset?.('preset-drafting-calm'),
    },
    ...(!isReaderScoped
      ? [
          {
            id: 'wp05-preset-lab',
            group: 'Workspace Action' as const,
            title: 'Preset: Story Lab + Original Reference',
            subtitle: 'Creative Studio beside read-only original story · Yaratıcı Keşif Düzeni',
            keywords: 'preset layout creative exploration story lab keşif düzeni',
            run: () => onApplyWorkspacePreset?.('preset-lab-original'),
          },
        ]
      : []),
  ];

  const visibleSections =
    isScopeRestricted && readerProjection
      ? readerProjection.permittedSections
      : manuscriptSections(project);
  for (const sec of visibleSections.slice(0, 20)) {
    list.push({
      id: `sec-${sec.id}`,
      group: 'Scene',
      title: `Jump to Scene: ${sec.title || 'Untitled Scene'}`,
      subtitle: `${sec.kind} · ${(sec.text.match(/\S+/gu) ?? []).length} words`,
      keywords: `scene sahne chapter bölüm ${sec.title}`,
      run: () => onJumpToSection(sec.id),
    });
  }

  const visibleEntities =
    isScopeRestricted && readerProjection
      ? readerProjection.permittedEntities.filter((e) => !e.excluded)
      : (project.snapshot.entities ?? []).filter((e) => !e.excluded);
  for (const ent of visibleEntities.slice(0, 25)) {
    const entId = ent.id || ent.name;
    list.push({
      id: `ent-${entId}`,
      group: 'Entity',
      title: `Inspect Entity: ${ent.name}`,
      subtitle: `${ent.category || 'character'} · Open in World`,
      keywords: `entity karakter varlık ${ent.name} ${ent.category ?? ''}`,
      run: () => onInspectEntity(entId),
    });
  }

  const rawSessions = (project.narrative?.creativeSessions ?? []).filter(
    (s) => s.status !== 'dismissed'
  );
  const visibleSessions =
    isScopeRestricted && readerProjection
      ? filterCreativeSessionsForReaderScope(rawSessions, readerProjection)
      : rawSessions;
  for (const sess of visibleSessions.slice(0, 15)) {
    list.push({
      id: `sess-${sess.id}`,
      group: 'Creative Session',
      title: `Resume Session: ${sess.title}`,
      subtitle: `${sess.mode} · ${sess.scope.focusSummary}`,
      keywords: `session oturum ${sess.title} ${sess.mode} ${sess.scope.focusSummary}`,
      run: () => onOpenCreativeSession(sess.id),
    });
  }

  return list;
}

export function filterCommandPaletteItems(
  items: readonly CommandPaletteActionItem[],
  query: string
): CommandPaletteActionItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice(0, 14);
  return items
    .filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    )
    .slice(0, 18);
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  project,
  readerProjection,
  onNavigateWorkspace,
  onJumpToSection,
  onInspectEntity,
  onOpenCreativeSession,
  onOpenCompanion,
  onOpenSearch,
  onOpenContextInspector,
  onOpenProposalsLocks,
  onOpenStudioSubView,
  onOpenMultiverse,
  onApplyWorkspacePreset,
}) => {
  const [query, setQuery] = useState('');
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setQuery('');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  const items = useMemo<CommandPaletteActionItem[]>(
    () =>
      buildCommandPaletteItems({
        project,
        readerProjection,
        onNavigateWorkspace,
        onJumpToSection,
        onInspectEntity,
        onOpenCreativeSession,
        onOpenCompanion,
        onOpenSearch,
        onOpenContextInspector,
        onOpenProposalsLocks,
        onOpenStudioSubView,
        onOpenMultiverse,
        onApplyWorkspacePreset,
      }),
    [
      project,
      readerProjection,
      onNavigateWorkspace,
      onJumpToSection,
      onInspectEntity,
      onOpenCreativeSession,
      onOpenCompanion,
      onOpenSearch,
      onOpenContextInspector,
      onOpenProposalsLocks,
      onOpenStudioSubView,
      onOpenMultiverse,
      onApplyWorkspacePreset,
    ]
  );

  const filtered = useMemo(() => filterCommandPaletteItems(items, query), [items, query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      data-testid="command-palette-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-pcc-line bg-pcc-surface text-pcc-ink shadow-2xl dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink">
        <div className="flex items-center gap-2 border-b border-pcc-line bg-pcc-mat px-4 py-3 dark:border-pcc-dark-line dark:bg-pcc-dark-mat">
          <span className="rounded border border-pcc-control bg-pcc-surface px-1.5 py-0.5 font-mono text-[10px] text-pcc-secondary dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary">
            ⌘/Ctrl+K
          </span>
          <input
            ref={inputRef}
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') handleClose();
              if (e.key === 'Enter' && filtered[0]) {
                filtered[0].run();
                handleClose();
              }
            }}
            placeholder="Search scenes, characters, sessions, or jump anywhere (EN / TR)…"
            className="w-full bg-transparent text-sm text-pcc-ink outline-none placeholder:text-pcc-muted dark:text-pcc-dark-ink dark:placeholder:text-pcc-dark-muted"
          />
          <button
            type="button"
            onClick={handleClose}
            className="rounded border border-pcc-control bg-pcc-surface px-2 py-1 text-xs font-medium text-pcc-secondary hover:bg-pcc-canvas hover:text-pcc-ink dark:border-pcc-dark-control dark:bg-pcc-dark-surface dark:text-pcc-dark-secondary"
          >
            Esc
          </button>
        </div>

        <div className="max-h-[55vh] divide-y divide-pcc-line/70 overflow-y-auto dark:divide-pcc-dark-line/70">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-pcc-muted dark:text-pcc-dark-muted">
              No matching command, scene, entity, or creative session.
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`command-item-${item.id}`}
                onClick={() => {
                  item.run();
                  handleClose();
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-pcc-mat focus-visible:bg-pcc-mat focus-visible:outline-none dark:hover:bg-pcc-dark-mat dark:focus-visible:bg-pcc-dark-mat"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-pcc-ink dark:text-pcc-dark-ink">
                    {item.title}
                  </div>
                  <div className="truncate text-[11px] text-pcc-muted dark:text-pcc-dark-muted">
                    {item.subtitle}
                  </div>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-pcc-secondary dark:text-pcc-dark-secondary">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
