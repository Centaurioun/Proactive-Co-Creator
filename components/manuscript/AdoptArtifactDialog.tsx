import { useRef, useState } from 'react';
import type { ArtifactAnchor, ManuscriptSection } from '../../shared/narrativeTypes';
import type { CreativeProject } from '../../shared/types';
import { adoptGeneratedText, manuscriptSections, narrativeBase, type NarrativeBase } from '../../lib/narrative/manuscriptModel';
import {
  ATELIER_BTN_PRIMARY,
  ATELIER_BTN_SECONDARY,
  ATELIER_INPUT,
  AtelierStatusBadge,
} from '../ui/AtelierPrimitives';

interface Props {
  project: CreativeProject;
  sectionId: string;
  initialArtifactId?: string;
  busy: boolean;
  onCancel: () => void;
  onApply: (sections: ManuscriptSection[], anchor: ArtifactAnchor, base: NarrativeBase) => void;
}

export default function AdoptArtifactDialog({ project, sectionId, initialArtifactId, busy, onCancel, onApply }: Props) {
  const [base] = useState(() => narrativeBase(project));
  const artifacts = project.artifacts.filter(artifact => artifact.mode === 'story' && artifact.storyText);
  const [prevInitialArtifactId, setPrevInitialArtifactId] = useState(initialArtifactId);
  const [artifactId, setArtifactId] = useState(initialArtifactId ?? artifacts[0]?.id ?? '');
  const [operation, setOperation] = useState<'append' | 'new-scene' | 'replace'>('new-scene');
  const [preview, setPreview] = useState<{ sections: ManuscriptSection[]; anchor: ArtifactAnchor } | null>(null);
  const [error, setError] = useState('');
  const source = useRef<HTMLTextAreaElement>(null);

  if (initialArtifactId !== prevInitialArtifactId) {
    setPrevInitialArtifactId(initialArtifactId);
    if (initialArtifactId) {
      setArtifactId(initialArtifactId);
      setPreview(null);
      setError('');
    }
  }

  const text = artifacts.find(({ id }) => id === artifactId)?.storyText ?? '';
  const section = manuscriptSections(project).find(({ id }) => id === sectionId);

  function previewAdoption(selection: boolean) {
    const start = selection ? source.current?.selectionStart ?? 0 : 0;
    const end = selection ? source.current?.selectionEnd ?? 0 : text.length;
    const anchor = { artifactId, start, end, excerpt: text.slice(start, end) };
    try {
      setPreview({ anchor, sections: adoptGeneratedText(project, anchor, operation, sectionId) });
      setError('');
    } catch (cause) {
      setPreview(null);
      setError(cause instanceof Error ? cause.message : 'Cannot preview passage.');
    }
  }

  return (
    <section aria-label="Adopt generated story" className="pcc-draft-surface mb-4 space-y-3 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold text-pcc-ink dark:text-pcc-dark-ink">
          Adopt generated story
        </h2>
        <AtelierStatusBadge tone="inference" label="Preview Before Adopting" />
      </div>
      <fieldset disabled={busy} className="grid gap-3 text-sm">
        <label className="grid gap-1">
          <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Generated story</span>
          <select
            className={ATELIER_INPUT}
            value={artifactId}
            onChange={event => { setArtifactId(event.target.value); setPreview(null); }}
          >
            {artifacts.map(artifact => <option key={artifact.id} value={artifact.id}>{new Date(artifact.createdAt).toLocaleString()} · {artifact.id.slice(-8)}</option>)}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Original generated text</span>
          <textarea ref={source} readOnly value={text} rows={4} className={`${ATELIER_INPUT} pcc-editorial`} />
        </label>
        <label className="grid gap-1">
          <span className="font-medium text-pcc-ink dark:text-pcc-dark-ink">Destination</span>
          <select
            className={ATELIER_INPUT}
            value={operation}
            onChange={event => { setOperation(event.target.value as typeof operation); setPreview(null); }}
          >
            <option value="new-scene">New scene</option>
            <option value="append" disabled={!section}>Append to selected scene</option>
            <option value="replace" disabled={!section}>Replace selected scene</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ATELIER_BTN_SECONDARY} onClick={() => previewAdoption(false)}>Preview full story</button>
          <button type="button" className={ATELIER_BTN_SECONDARY} onClick={() => previewAdoption(true)}>Preview selection</button>
          <button type="button" className={ATELIER_BTN_SECONDARY} onClick={onCancel}>Close adoption</button>
        </div>
        {error && <p role="alert" className="text-xs font-medium text-pcc-danger-ink dark:text-pcc-dark-danger-ink">{error}</p>}
        {preview && (
          <div className="pcc-sheet space-y-2 rounded-md p-3">
            {operation !== 'new-scene' && <p className="text-xs font-semibold text-pcc-muted dark:text-pcc-dark-muted">Before</p>}
            {operation !== 'new-scene' && <pre className="pcc-editorial max-h-48 overflow-auto whitespace-pre-wrap rounded border border-pcc-line bg-pcc-canvas p-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">{section?.text}</pre>}
            <p className="text-xs font-semibold text-pcc-evidence-ink dark:text-pcc-dark-evidence-ink">After</p>
            <pre className="pcc-editorial max-h-48 overflow-auto whitespace-pre-wrap rounded border border-pcc-line bg-pcc-canvas p-2 text-xs dark:border-pcc-dark-line dark:bg-pcc-dark-canvas">{(operation === 'new-scene'
              ? preview.sections.at(-1)
              : preview.sections.find(({ id }) => id === sectionId))?.text}</pre>
            <button type="button" className={ATELIER_BTN_PRIMARY} onClick={() => onApply(preview.sections, preview.anchor, base)}>Apply adoption</button>
          </div>
        )}
      </fieldset>
    </section>
  );
}
