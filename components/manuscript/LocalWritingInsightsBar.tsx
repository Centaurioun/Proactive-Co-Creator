import React, { useMemo, useState } from 'react';
import type { ManuscriptSection, WritingMotifRecord } from '../../shared/narrativeTypes';

interface LocalWritingInsightsBarProps {
  projectId: string;
  section: ManuscriptSection | undefined;
  permittedSections?: ManuscriptSection[];
  writingMotifs?: WritingMotifRecord[];
  onSaveWritingMotifs?: (motifs: WritingMotifRecord[]) => void;
}

export interface LocalSceneInsightMetrics {
  wordCount: number;
  sentenceCount: number;
  avgSentenceWords: number;
  shortSentenceCount: number;
  longSentenceCount: number;
  dialogueRatioPercent: number;
  paragraphCount: number;
  repeatedPhrases: Array<{ phrase: string; variants: string[]; count: number }>;
}

const STOPWORDS = new Set([
  'the', 'and', 'that', 'with', 'from', 'this', 'they', 'their', 'were', 'been',
  'have', 'had', 'for', 'not', 'but', 'she', 'him', 'her', 'his', 'into', 'over',
  'then', 'when', 'what', 'there', 'would', 'could', 'about', 'which', 'your',
  'bir', 've', 'ile', 'ama', 'fakat', 'gibi', 'daha', 'olan', 'olarak', 'için',
  'ancak', 'kadar', 'sonra', 'önce', 'bunu', 'şunu', 'onun', 'benim', 'senin',
]);

// Light Turkish inflectional suffix stripper (strictly for descriptive echo grouping with caveat)
const TR_SUFFIX_RX =
  /(?:larımız|lerimiz|larınız|leriniz|lardan|lerden|ları|leri|ndan|nden|daki|deki|ında|inde|ıyla|iyle|ımız|imiz|umuz|ümüz|lar|ler|dır|dir|dur|dür|tır|tir|tur|tür|mış|miş|muş|müş|yor|acak|ecek|dan|den|tan|ten|nın|nin|nun|nün|ını|ini|unu|ünü|da|de|ta|te|ya|ye|yı|yi|yu|yü|la|le)$/u;

function normalizeLocaleLower(word: string): string {
  return word.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
}

function stemForEchoGrouping(rawWord: string): string {
  let stem = normalizeLocaleLower(rawWord);
  for (let pass = 0; pass < 2; pass += 1) {
    if (stem.length <= 5) break;
    const stripped = stem.replace(TR_SUFFIX_RX, '');
    if (stripped === stem || stripped.length < 4) break;
    stem = stripped;
  }
  return stem;
}

/**
 * Pure local narrative cadence & TR/EN echo calculator (`UI-NEW-05`, `UI-NEW-07`, `D-16`).
 * Supports quoted dialogue (`"..."`, `“...”`, `«...»`) and line-leading dialogue dashes (`—`/`–`/`-`).
 * Zero AI calls, zero scores or ratings — descriptive cadence observations only.
 */
export function computeLocalSceneInsights(text: string): LocalSceneInsightMetrics {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      wordCount: 0,
      sentenceCount: 0,
      avgSentenceWords: 0,
      shortSentenceCount: 0,
      longSentenceCount: 0,
      dialogueRatioPercent: 0,
      paragraphCount: 0,
      repeatedPhrases: [],
    };
  }

  const words = trimmed.match(/\S+/gu) ?? [];
  const sentences = trimmed
    .split(/[.!?…]+(?:\s+|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
  const sentenceLengths = sentences.map((s) => (s.match(/\S+/gu) ?? []).length);
  const shortSentenceCount = sentenceLengths.filter((len) => len > 0 && len <= 7).length;
  const longSentenceCount = sentenceLengths.filter((len) => len >= 24).length;

  const avgSentenceWords =
    sentenceLengths.length > 0
      ? Math.round(
          (sentenceLengths.reduce((acc, n) => acc + n, 0) / sentenceLengths.length) * 10
        ) / 10
      : 0;

  // Estimate dialogue share across curly/straight/guillemet quotes AND TR/European dialogue dashes
  let dialogueChars = 0;
  for (const m of trimmed.matchAll(/(?:"[^"]+"|“[^”]+”|«[^»]+»)/g)) {
    dialogueChars += m[0].length;
  }
  const lines = trimmed.split(/\r?\n/);
  for (const line of lines) {
    // Only count line-leading dialogue dashes not already dominated by inline quotes
    if (/^\s*[—–-]\s+\S/.test(line) && !/["“«]/.test(line)) {
      dialogueChars += line.trim().length;
    }
  }

  const dialogueRatioPercent = Math.min(
    100,
    Math.round((dialogueChars / Math.max(1, trimmed.length)) * 100)
  );

  const paragraphCount = trimmed
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean).length;

  const normWords = trimmed
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .map(normalizeLocaleLower)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));

  const stemGroups = new Map<string, { count: number; variants: Set<string> }>();
  for (const w of normWords) {
    const stem = stemForEchoGrouping(w);
    const entry = stemGroups.get(stem) ?? { count: 0, variants: new Set<string>() };
    entry.count += 1;
    entry.variants.add(w);
    stemGroups.set(stem, entry);
  }

  const repeatedPhrases = Array.from(stemGroups.entries())
    .filter(([, data]) => data.count >= 3)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([stem, data]) => {
      const variants = Array.from(data.variants);
      const display = variants.length === 1 ? variants[0] : `${stem} (${variants.slice(0, 2).join(', ')})`;
      return { phrase: display, variants, count: data.count };
    });

  return {
    wordCount: words.length,
    sentenceCount: sentences.length,
    avgSentenceWords,
    shortSentenceCount,
    longSentenceCount,
    dialogueRatioPercent,
    paragraphCount,
    repeatedPhrases,
  };
}

function readLegacyLocalMotifs(projectId: string): string[] {
  try {
    const raw = window.localStorage?.getItem(`pcc.motifs.${projectId}`);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function createWritingMotifRecord(
  phrase: string,
  sectionId?: string
) {
  return {
    id: `motif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    phrase,
    sectionId,
    note: 'Deliberate motif',
    createdAt: new Date().toISOString(),
  };
}

export const LocalWritingInsightsBar: React.FC<LocalWritingInsightsBarProps> = ({
  projectId,
  section,
  permittedSections,
  writingMotifs,
  onSaveWritingMotifs,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [scope, setScope] = useState<'scene' | 'all-permitted'>('scene');
  const [legacyMotifs, setLegacyMotifs] = useState<string[]>(() =>
    readLegacyLocalMotifs(projectId)
  );

  const activeMotifRecords = writingMotifs ?? [];
  const activeMotifPhrases = useMemo(() => {
    if (writingMotifs) {
      return new Set(writingMotifs.map((m) => m.phrase.toLowerCase()));
    }
    return new Set(legacyMotifs.map((m) => m.toLowerCase()));
  }, [writingMotifs, legacyMotifs]);

  const combinedText = useMemo(() => {
    if (scope === 'scene' || !permittedSections || permittedSections.length === 0) {
      return section?.text ?? '';
    }
    return permittedSections.map((s) => s.text).join('\n\n');
  }, [scope, section?.text, permittedSections]);

  const metrics = useMemo(
    () => computeLocalSceneInsights(combinedText),
    [combinedText]
  );

  const handleToggleMotif = (phrase: string) => {
    const lower = phrase.toLowerCase();
    if (onSaveWritingMotifs) {
      const exists = activeMotifRecords.some((m) => m.phrase.toLowerCase() === lower);
      const next = exists
        ? activeMotifRecords.filter((m) => m.phrase.toLowerCase() !== lower)
        : [
            ...activeMotifRecords,
            createWritingMotifRecord(phrase, scope === 'scene' ? section?.id : undefined),
          ];
      onSaveWritingMotifs(next);
      return;
    }

    const next = legacyMotifs.some((m) => m.toLowerCase() === lower)
      ? legacyMotifs.filter((m) => m.toLowerCase() !== lower)
      : [...legacyMotifs, phrase];
    setLegacyMotifs(next);
    try {
      window.localStorage?.setItem(`pcc.motifs.${projectId}`, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  if (!section) return null;

  return (
    <div
      data-testid="local-writing-insights-footer"
      className="mt-4 rounded-xl border border-pcc-line bg-pcc-canvas/70 px-3.5 py-2 text-xs text-pcc-muted dark:border-pcc-dark-line dark:bg-pcc-dark-canvas/70 dark:text-pcc-dark-muted"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span>
            <strong className="text-pcc-ink dark:text-pcc-dark-ink">
              {metrics.wordCount}
            </strong>{' '}
            words
          </span>
          <span>·</span>
          <span>
            {metrics.paragraphCount} paragraphs · {metrics.sentenceCount} sentences
          </span>
          <span>·</span>
          <span>Avg {metrics.avgSentenceWords} w/sentence</span>
          <span>·</span>
          <span>Dialogue {metrics.dialogueRatioPercent}%</span>
        </div>
        <button
          type="button"
          data-testid="toggle-writing-insights-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="rounded-md border border-pcc-line px-2 py-0.5 text-[11px] font-medium text-pcc-ink hover:bg-pcc-surface dark:border-pcc-dark-line dark:text-pcc-dark-ink dark:hover:bg-pcc-dark-surface"
        >
          {expanded ? 'Hide Writing Insights' : 'Scene Rhythm & Motifs (Local)'}
        </button>
      </div>

      {expanded && (
        <div className="mt-2.5 space-y-2.5 border-t border-pcc-line pt-2.5 dark:border-pcc-dark-line">
          {permittedSections && permittedSections.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium">Analysis Scope:</span>
              <div role="group" aria-label="Insights scope" className="flex rounded bg-pcc-surface p-0.5 dark:bg-pcc-dark-surface">
                <button
                  type="button"
                  aria-pressed={scope === 'scene'}
                  onClick={() => setScope('scene')}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    scope === 'scene' ? 'bg-pcc-action text-white' : 'text-pcc-muted'
                  }`}
                >
                  Current Scene
                </button>
                <button
                  type="button"
                  aria-pressed={scope === 'all-permitted'}
                  onClick={() => setScope('all-permitted')}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                    scope === 'all-permitted' ? 'bg-pcc-action text-white' : 'text-pcc-muted'
                  }`}
                >
                  All Permitted ({permittedSections.length})
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-pcc-ink dark:text-pcc-dark-ink">
                Scene Rhythm &amp; Pacing Cadence
              </div>
              <p className="text-[11px] tabular-nums">
                Short punchy sentences (≤7 words):{' '}
                <strong>{metrics.shortSentenceCount}</strong> · Long complex sentences (≥24 words):{' '}
                <strong>{metrics.longSentenceCount}</strong>
              </p>
              <p className="text-[11px] tabular-nums">
                Dialogue vs. narration balance: <strong>{metrics.dialogueRatioPercent}%</strong> quoted/dash
                dialogue / <strong>{100 - metrics.dialogueRatioPercent}%</strong> prose &amp; interiority.
              </p>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-pcc-ink dark:text-pcc-dark-ink">
                Repeated Words &amp; Deliberate Motifs (TR/EN)
              </div>
              {metrics.repeatedPhrases.length === 0 ? (
                <p className="text-[11px]">
                  No frequent word echoes detected (3+ occurrences) in this scope.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {metrics.repeatedPhrases.map(({ phrase, count }) => {
                    const isMotif = activeMotifPhrases.has(phrase.toLowerCase());
                    return (
                      <button
                        key={phrase}
                        type="button"
                        onClick={() => handleToggleMotif(phrase)}
                        title={
                          isMotif
                            ? 'Saved deliberate motif (click to unmark)'
                            : 'Click to mark & save as a deliberate motif'
                        }
                        className={`rounded-md border px-2 py-0.5 text-[11px] ${
                          isMotif
                            ? 'border-pcc-evidence-ink/45 bg-pcc-evidence text-pcc-evidence-ink dark:border-pcc-dark-evidence-ink/45 dark:bg-pcc-dark-evidence dark:text-pcc-dark-evidence-ink'
                            : 'border-pcc-line bg-pcc-surface text-pcc-ink dark:border-pcc-dark-line dark:bg-pcc-dark-surface dark:text-pcc-dark-ink'
                        }`}
                      >
                        {phrase} ({count}×) {isMotif ? '✓ Motif' : '+ Mark Motif'}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="text-[10px] text-pcc-muted dark:text-pcc-dark-muted">
                Note: Turkish/English echo grouping uses lightweight suffix stripping; inspect context before trimming intentional echoes.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
