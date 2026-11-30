/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { manuscriptSections } from '../narrative/manuscriptModel';
import { safeFilename } from '../narrative/recovery';
import type { ContentExportSelection } from '../narrative/recovery/contentExport';
import {
  exportProjectToJson,
  exportStoryBibleMarkdown,
} from '../storageEngine';
import type { CreativeProject } from '../../shared/types';

export interface ContentExportEntry {
  id: string;
  label: string;
  selection: ContentExportSelection;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string = 'text/plain;charset=utf-8'
): void {
  const element = document.createElement('a');
  const file = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(file);
  element.href = url;
  element.download = filename;
  document.body.appendChild(element);
  element.click();
  document.body.removeChild(element);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

export function downloadBinaryFile(
  filename: string,
  content: Uint8Array,
  mimeType: string
): void {
  const blob = new Blob([content as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const element = document.createElement('a');
  element.href = url;
  element.download = filename;
  document.body.appendChild(element);
  element.click();
  document.body.removeChild(element);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

export function buildContentExportEntries(project: CreativeProject): ContentExportEntry[] {
  return [
    ...(project.snapshot.manuscriptVersionId
      ? [
          {
            id: 'manuscript:full',
            label: 'Working manuscript · Markdown',
            selection: { kind: 'manuscript', format: 'md' } as const,
          },
          {
            id: 'manuscript:txt',
            label: 'Working manuscript · Plain Text',
            selection: { kind: 'manuscript', format: 'txt' } as const,
          },
        ]
      : []),
    ...manuscriptSections(project).map((section) => ({
      id: `manuscript-section:${section.id}`,
      label: `${section.kind === 'chapter' ? 'Chapter' : 'Scene'} · ${section.title}`,
      selection: { kind: 'manuscript' as const, sectionIds: [section.id] },
    })),
    ...project.artifacts.flatMap((artifact) =>
      artifact.mode === 'story' && artifact.storyText
        ? [
            {
              id: `artifact:${artifact.id}`,
              label: `Generated story · ${new Date(artifact.createdAt).toLocaleString()}`,
              selection: { kind: 'generated-story', artifactId: artifact.id } as const,
            },
          ]
        : []
    ),
    ...(project.narrative?.sources ?? []).map((source) => ({
      id: `source:${JSON.stringify([source.id, source.version])}`,
      label: `Original source text · ${source.id} / ${source.version}`,
      selection: {
        kind: 'source-text',
        sourceId: source.id,
        version: source.version,
      } as const,
    })),
    { id: 'story-bible:md', label: 'Story Bible · Markdown', selection: { kind: 'story-bible' } },
    { id: 'prompt:txt', label: 'Refined Prompt · Text', selection: { kind: 'prompt' } },
    {
      id: 'issues-audit:md',
      label: 'Issues & Audit · Markdown',
      selection: { kind: 'issues-audit', format: 'md' },
    },
    {
      id: 'evidence-report:md',
      label: 'Evidence report · Markdown',
      selection: { kind: 'evidence-report', format: 'md' },
    },
    {
      id: 'evidence-report:json',
      label: 'Evidence report · JSON',
      selection: { kind: 'evidence-report', format: 'json' },
    },
  ];
}

export async function triggerManuscriptMarkdownDownload(project: CreativeProject): Promise<void> {
  const { projectContentExport } = await import('../narrative/recovery/contentExport');
  const file = projectContentExport(project, { kind: 'manuscript', format: 'md' });
  downloadTextFile(file.name, file.text, file.mediaType);
}

export async function triggerManuscriptTextDownload(project: CreativeProject): Promise<void> {
  const { projectContentExport } = await import('../narrative/recovery/contentExport');
  const file = projectContentExport(project, { kind: 'manuscript', format: 'txt' });
  downloadTextFile(file.name, file.text, file.mediaType);
}

export async function triggerManuscriptDocxDownload(project: CreativeProject): Promise<void> {
  const { buildDeterministicExportFilename, buildManuscriptDocxBytes } = await import('../narrative/recovery/docxExport');
  const sections = manuscriptSections(project);
  const bytes = buildManuscriptDocxBytes(project.name, sections);
  const filename = buildDeterministicExportFilename({
    projectName: project.name,
    projectId: project.id,
    kind: 'manuscript',
    revision: project.revision,
    ext: 'docx',
  });
  downloadBinaryFile(
    filename,
    bytes,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

export function triggerProjectBackupDownload(
  project: CreativeProject,
  suffix = 'project'
): void {
  downloadTextFile(
    safeFilename(project.name, suffix, 'json'),
    exportProjectToJson(project),
    'application/json;charset=utf-8'
  );
}

export function triggerStoryBibleMarkdownDownload(project: CreativeProject): void {
  downloadTextFile(
    safeFilename(project.name, 'story-bible', 'md'),
    exportStoryBibleMarkdown(project),
    'text/markdown;charset=utf-8'
  );
}

export function triggerRefinedPromptDownload(project: CreativeProject): void {
  downloadTextFile(
    safeFilename(project.name, 'refined-prompt', 'txt'),
    project.snapshot.refinedPrompt,
    'text/plain;charset=utf-8'
  );
}

export interface ProjectExportSinks {
  downloadText?: (filename: string, content: string, mimeType?: string) => void;
  downloadBinary?: (filename: string, content: Uint8Array, mimeType: string) => void;
}

export interface ProjectExportLoaders {
  loadContentExport?: () => Promise<typeof import('../narrative/recovery/contentExport')>;
  loadDocxExport?: () => Promise<typeof import('../narrative/recovery/docxExport')>;
  loadBundleExporter?: () => Promise<typeof import('../narrative/recovery/bundleExporter')>;
}

export interface ProjectExportHandlers {
  exportManuscript: () => void;
  exportManuscriptText: () => void;
  exportManuscriptDocx: () => void;
  exportContent: (id: string) => void;
  exportContentBundle: (ids: string[]) => Promise<void>;
  exportBackupJson: (suffix?: string) => void;
  exportStoryBibleMarkdown: () => void;
  exportPromptText: () => void;
  exportText: (filename: string, content: string, mimeType?: string) => void;
  exportBinary: (filename: string, content: Uint8Array, mimeType: string) => void;
}

export function createProjectExportHandlers(params: {
  project: CreativeProject;
  contentExports?: readonly ContentExportEntry[];
  onError: (message: string) => void;
  canExport?: () => boolean;
  onBlocked?: () => void;
  sinks?: ProjectExportSinks;
  loaders?: ProjectExportLoaders;
}): ProjectExportHandlers {
  const { project, onError, canExport, onBlocked, sinks, loaders } = params;
  const contentExports = params.contentExports ?? buildContentExportEntries(project);
  const emitText = sinks?.downloadText ?? downloadTextFile;
  const emitBinary = sinks?.downloadBinary ?? downloadBinaryFile;
  const loadContentExport =
    loaders?.loadContentExport ?? (() => import('../narrative/recovery/contentExport'));
  const loadDocxExport =
    loaders?.loadDocxExport ?? (() => import('../narrative/recovery/docxExport'));
  const loadBundleExporter =
    loaders?.loadBundleExporter ?? (() => import('../narrative/recovery/bundleExporter'));

  const checkAllowed = (): boolean => {
    if (canExport && !canExport()) {
      onBlocked?.();
      return false;
    }
    return true;
  };

  return {
    exportBackupJson: (suffix = 'project') => {
      if (!checkAllowed()) return;
      emitText(
        safeFilename(project.name, suffix, 'json'),
        exportProjectToJson(project),
        'application/json;charset=utf-8'
      );
    },
    exportStoryBibleMarkdown: () => {
      if (!checkAllowed()) return;
      emitText(
        safeFilename(project.name, 'story-bible', 'md'),
        exportStoryBibleMarkdown(project),
        'text/markdown;charset=utf-8'
      );
    },
    exportPromptText: () => {
      if (!checkAllowed()) return;
      emitText(
        safeFilename(project.name, 'refined-prompt', 'txt'),
        project.snapshot.refinedPrompt,
        'text/plain;charset=utf-8'
      );
    },
    exportText: (filename: string, content: string, mimeType = 'text/plain;charset=utf-8') => {
      if (!checkAllowed()) return;
      emitText(filename, content, mimeType);
    },
    exportBinary: (filename: string, content: Uint8Array, mimeType: string) => {
      if (!checkAllowed()) return;
      emitBinary(filename, content, mimeType);
    },
    exportManuscript: () => {
      if (!checkAllowed()) return;
      void loadContentExport()
        .then(({ projectContentExport }) => {
          if (!checkAllowed()) return;
          const file = projectContentExport(project, { kind: 'manuscript', format: 'md' });
          if (!checkAllowed()) return;
          emitText(file.name, file.text, file.mediaType);
        })
        .catch((cause) =>
          onError(cause instanceof Error ? cause.message : 'Manuscript export failed.')
        );
    },
    exportManuscriptText: () => {
      if (!checkAllowed()) return;
      void loadContentExport()
        .then(({ projectContentExport }) => {
          if (!checkAllowed()) return;
          const file = projectContentExport(project, { kind: 'manuscript', format: 'txt' });
          if (!checkAllowed()) return;
          emitText(file.name, file.text, file.mediaType);
        })
        .catch((cause) =>
          onError(cause instanceof Error ? cause.message : 'Manuscript export failed.')
        );
    },
    exportManuscriptDocx: () => {
      if (!checkAllowed()) return;
      void loadDocxExport()
        .then(({ buildDeterministicExportFilename, buildManuscriptDocxBytes }) => {
          if (!checkAllowed()) return;
          const sections = manuscriptSections(project);
          const bytes = buildManuscriptDocxBytes(project.name, sections);
          const filename = buildDeterministicExportFilename({
            projectName: project.name,
            projectId: project.id,
            kind: 'manuscript',
            revision: project.revision,
            ext: 'docx',
          });
          if (!checkAllowed()) return;
          emitBinary(
            filename,
            bytes,
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          );
        })
        .catch((cause) =>
          onError(cause instanceof Error ? cause.message : 'DOCX export failed.')
        );
    },
    exportContent: (id: string) => {
      if (!checkAllowed()) return;
      const entry = contentExports.find((item) => item.id === id);
      if (!entry) return;
      void loadContentExport()
        .then(({ projectContentExport }) => {
          if (!checkAllowed()) return;
          const file = projectContentExport(project, entry.selection);
          if (!checkAllowed()) return;
          emitText(file.name, file.text, file.mediaType);
        })
        .catch((cause) => {
          onError(
            cause instanceof Error ? cause.message : 'Selected content could not be exported.'
          );
        });
    },
    exportContentBundle: async (ids: string[]) => {
      if (!checkAllowed()) return;
      try {
        const selections = ids
          .map((id) => contentExports.find((item) => item.id === id))
          .filter((entry): entry is ContentExportEntry => Boolean(entry))
          .map((entry) => entry.selection);
        const { projectContentBundle } = await loadBundleExporter();
        if (!checkAllowed()) return;
        const bundle = await projectContentBundle(project, selections);
        if (!checkAllowed()) return;
        emitBinary(bundle.name, bundle.bytes, 'application/zip');
      } catch (cause) {
        onError(
          cause instanceof Error ? cause.message : 'Selected content bundle could not be exported.'
        );
      }
    },
  };
}
