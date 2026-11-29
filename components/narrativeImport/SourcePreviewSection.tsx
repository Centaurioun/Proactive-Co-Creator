import {
  countNarrativeWords,
  MAX_RETAINED_ORIGINAL_BYTES,
  type ParsedNarrativeSource,
} from '../../lib/narrative/import/sourceParser';
import { ATELIER_BTN_PRIMARY, ATELIER_INPUT, AtelierStatusBadge } from '../ui/AtelierPrimitives';

interface SourcePreviewSectionProps {
  file: File | null;
  pastedText: string;
  retainOriginal: boolean;
  confirmExtractedOnly: boolean;
  busy: boolean;
  source: ParsedNarrativeSource | null;
  sourceError: string;
  parsedHasFileRetentionGap: boolean;
  onFileChange: (next: File | null) => void;
  onPastedTextChange: (next: string) => void;
  onRetainOriginalChange: (checked: boolean) => void;
  onConfirmExtractedOnlyChange: (checked: boolean) => void;
  onInspectSource: () => void;
}

export function SourcePreviewSection({
  file,
  pastedText,
  retainOriginal,
  confirmExtractedOnly,
  busy,
  source,
  sourceError,
  parsedHasFileRetentionGap,
  onFileChange,
  onPastedTextChange,
  onRetainOriginalChange,
  onConfirmExtractedOnlyChange,
  onInspectSource,
}: SourcePreviewSectionProps) {
  return (
    <section
      className="pcc-sheet space-y-3 rounded-xl p-4 sm:p-5"
      aria-labelledby="import-source-title"
    >
      <h2 id="import-source-title" className="font-display text-xl font-semibold text-pcc-ink dark:text-pcc-dark-ink">
        1. Choose and inspect a story source
      </h2>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,1.1fr)]">
        <div className="space-y-3">
          <label className="block text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink" htmlFor="import-file">
            Choose a manuscript file
          </label>
          <input
            id="import-file"
            type="file"
            accept=".txt,.md,.markdown,.docx,.pdf,.epub,application/pdf,application/epub+zip"
            onChange={(event) => onFileChange(event.currentTarget.files?.[0] ?? null)}
            className="block min-h-12 w-full rounded-lg border border-pcc-control bg-pcc-mat p-3 text-sm text-pcc-ink file:mr-3 file:min-h-9 file:rounded-md file:border file:border-pcc-control file:bg-pcc-surface file:px-3 file:font-semibold file:text-pcc-action dark:border-pcc-dark-control dark:bg-pcc-dark-mat dark:text-pcc-dark-ink dark:file:border-pcc-dark-control dark:file:bg-pcc-dark-surface dark:file:text-pcc-dark-action"
          />
          <label className="block text-sm font-medium text-pcc-ink dark:text-pcc-dark-ink" htmlFor="import-pasted-text">
            Or paste narrative text
          </label>
          <textarea
            id="import-pasted-text"
            className={`${ATELIER_INPUT} pcc-editorial min-h-32 p-3 text-sm`}
            value={pastedText}
            onChange={(event) => onPastedTextChange(event.target.value)}
            placeholder="Paste text to preview locally"
          />
          {file && (
            <label className="flex items-center gap-2 text-sm text-pcc-ink dark:text-pcc-dark-ink">
              <input
                type="checkbox"
                checked={retainOriginal}
                onChange={(event) => onRetainOriginalChange(event.target.checked)}
                className="accent-pcc-action"
              />
              Keep the original file alongside extracted text in the project and backups (up to {Math.round(MAX_RETAINED_ORIGINAL_BYTES / 1024 / 1024)} MiB)
            </label>
          )}
          <button
            type="button"
            className={`${ATELIER_BTN_PRIMARY} min-h-11 px-4 py-2 text-sm`}
            onClick={onInspectSource}
            disabled={(!file && !pastedText.trim()) || busy}
          >
            {busy ? 'Reading source…' : 'Inspect source'}
          </button>
          {sourceError && <p role="alert" className="text-sm font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{sourceError}</p>}
          {source && (
            <div className="pcc-mat space-y-2 rounded-md p-3 text-sm">
              <p className="font-medium text-pcc-ink dark:text-pcc-dark-ink">
                {source.filename} · {source.text.length.toLocaleString()} characters · {countNarrativeWords(source.text).toLocaleString()} words
              </p>
              <p className="break-all font-mono text-xs text-pcc-muted dark:text-pcc-dark-muted">
                Source SHA-256: {source.digest} · {source.retention === 'original-and-extracted' ? 'Original bytes retained' : 'Extracted text only'}
              </p>
              {source.warnings.map((warning, index) => (
                <p key={index} className="text-sm text-pcc-stale-ink dark:text-pcc-dark-stale-ink">{warning}</p>
              ))}
              {parsedHasFileRetentionGap && (
                <label className="flex items-center gap-2 text-sm text-pcc-ink dark:text-pcc-dark-ink">
                  <input type="checkbox" checked={confirmExtractedOnly} onChange={(event) => onConfirmExtractedOnlyChange(event.target.checked)} className="accent-pcc-action" />
                  I understand this import will not preserve the original file bytes.
                </label>
              )}
              <details>
                <summary className="cursor-pointer font-medium text-pcc-ink dark:text-pcc-dark-ink">Extracted text preview</summary>
                <pre className="pcc-editorial pcc-sheet mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded p-3 text-xs">
                  {source.text.slice(0, 12_000)}{source.text.length > 12_000 ? '\n… preview shortened; full source remains available to the import pipeline.' : ''}
                </pre>
              </details>
              {source.blocks.some((block) => block.kind === 'heading') && (
                <p className="text-sm text-pcc-muted dark:text-pcc-dark-muted">
                  Detected {source.blocks.filter((block) => block.kind === 'heading').length} source heading(s). Plain text structure is not inferred.
                </p>
              )}
            </div>
          )}
        </div>
        <aside className="pcc-mat space-y-3 rounded-lg p-4 text-sm" aria-label="Source inspection guidance">
          {source ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Source inspected</h3>
                  <p className="mt-1 break-words text-pcc-muted dark:text-pcc-dark-muted">{source.filename}</p>
                </div>
                <AtelierStatusBadge tone="neutral" label="Read-Only Reference" />
              </div>
              <dl className="grid grid-cols-2 gap-3 border-y border-pcc-line py-3 dark:border-pcc-dark-line">
                <div>
                  <dt className="text-xs text-pcc-muted dark:text-pcc-dark-muted">Words</dt>
                  <dd className="pcc-tabular font-semibold text-pcc-ink dark:text-pcc-dark-ink">{countNarrativeWords(source.text).toLocaleString()}</dd>
                </div>
                <div>
                  <dt className="text-xs text-pcc-muted dark:text-pcc-dark-muted">Characters</dt>
                  <dd className="pcc-tabular font-semibold text-pcc-ink dark:text-pcc-dark-ink">{source.text.length.toLocaleString()}</dd>
                </div>
              </dl>
              <p className="break-all font-mono text-xs text-pcc-muted dark:text-pcc-dark-muted">SHA-256 · {source.digest}</p>
              <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">
                {source.retention === 'original-and-extracted' ? 'Original file and extracted text are retained separately.' : 'Only extracted text is retained for this import.'}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-pcc-ink dark:text-pcc-dark-ink">Supported sources</h3>
                <AtelierStatusBadge tone="neutral" label="Local First" />
              </div>
              <p className="text-pcc-muted dark:text-pcc-dark-muted">DOCX, Markdown, TXT, PDF, EPUB, or pasted text.</p>
              <p className="text-xs text-pcc-muted dark:text-pcc-dark-muted">PDFs need selectable text. EPUB extraction is text based and may be partial. Image-only or unsupported archive content is not reconstructed.</p>
              <p className="rounded-md border border-pcc-stale/40 bg-pcc-stale/15 px-3 py-2 text-xs font-semibold text-pcc-stale-ink dark:border-pcc-dark-stale/40 dark:bg-pcc-dark-stale/15 dark:text-pcc-dark-stale-ink">
                Preview does not create a project.
              </p>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
