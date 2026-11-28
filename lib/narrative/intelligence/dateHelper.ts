import type { WorldTimeKind, WorldTimePrecision } from '../../../shared/narrativeIntelligenceTypes.ts';

/**
 * UIC-03 — Deterministic Multilingual (Turkish + English) Date & Time Candidate Extractor.
 *
 * Strictly preserves literal prose and uncertainty. Never coerces fictional calendars
 * or missing years into fabricated Gregorian ISO timestamps.
 */

export interface TemporalCandidate {
  id: string;
  matchedText: string;
  startOffset: number;
  endOffset: number;
  sectionId?: string;
  language: 'tr' | 'en' | 'iso' | 'neutral';
  suggestedKind: WorldTimeKind;
  suggestedPrecision: WorldTimePrecision;
  suggestedIsoStart?: string;
  suggestedIsoEnd?: string;
  suggestedDisplayLabel: string;
  isRelativePhrase: boolean;
  isFlashbackCue: boolean;
  ambiguityNote?: string;
}

const TURKISH_MONTHS: Record<string, string> = {
  ocak: '01',
  şubat: '02',
  subat: '02',
  mart: '03',
  nisan: '04',
  mayıs: '05',
  mayis: '05',
  haziran: '06',
  temmuz: '07',
  ağustos: '08',
  agustos: '08',
  eylül: '09',
  eylul: '09',
  ekim: '10',
  kasım: '11',
  kasim: '11',
  aralık: '12',
  aralik: '12',
};

const ENGLISH_MONTHS: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
};

function normalizeTrLower(value: string): string {
  return value
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidDayForMonth(day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}

export function extractTemporalCandidates(
  text: string,
  sectionId?: string,
  maxCandidates = 40
): TemporalCandidate[] {
  if (!text || !text.trim()) return [];
  const results: TemporalCandidate[] = [];
  const occupied: Array<{ start: number; end: number }> = [];

  const overlaps = (start: number, end: number) =>
    occupied.some((span) => !(end <= span.start || start >= span.end));

  const pushCandidate = (candidate: Omit<TemporalCandidate, 'id'>) => {
    if (results.length >= maxCandidates) return;
    if (overlaps(candidate.startOffset, candidate.endOffset)) return;
    occupied.push({ start: candidate.startOffset, end: candidate.endOffset });
    results.push({
      id: `tc_${candidate.startOffset}_${candidate.endOffset}`,
      ...candidate,
    });
  };

  // 1. ISO Full Date & Year-Month (1954-08-14 or 1954-08)
  const isoRegex = /\b(\d{4})-(\d{2})(?:-(\d{2}))?(?:[T\s](\d{2}:\d{2}))?\b/g;
  for (const match of text.matchAll(isoRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const year = match[1];
    const month = Number(match[2]);
    const day = match[3] ? Number(match[3]) : undefined;
    if (month < 1 || month > 12) continue;
    if (day !== undefined && !isValidDayForMonth(day)) continue;
    const isoStart = day !== undefined ? `${year}-${pad2(month)}-${pad2(day)}${match[4] ? `T${match[4]}` : ''}` : `${year}-${pad2(month)}`;
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: 'iso',
      suggestedKind: 'absolute',
      suggestedPrecision: match[4] ? 'exact' : day !== undefined ? 'day' : 'month',
      suggestedIsoStart: isoStart,
      suggestedDisplayLabel: match[0],
      isRelativePhrase: false,
      isFlashbackCue: false,
    });
  }

  // 2. Year Intervals (1950–1954, 1950-1954, between 1950 and 1954, 1950 ile 1954 arası)
  const intervalRegex =
    /(?:\b(?:between|from)\s+(\d{3,4})\s+(?:and|to)\s+(\d{3,4})\b|\b(\d{3,4})\s*(?:ile|-)\s*(\d{3,4})\s+aras[ıi](?:nda)?\b|\b(\d{4})\s*[–—-]\s*(\d{4})\b)/giu;
  for (const match of text.matchAll(intervalRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const y1 = match[1] ?? match[3] ?? match[5];
    const y2 = match[2] ?? match[4] ?? match[6];
    if (!y1 || !y2) continue;
    const n1 = Number(y1);
    const n2 = Number(y2);
    if (n1 > n2) continue;
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: match[3] ? 'tr' : match[1] ? 'en' : 'neutral',
      suggestedKind: 'interval',
      suggestedPrecision: 'year',
      suggestedIsoStart: y1.padStart(4, '0'),
      suggestedIsoEnd: y2.padStart(4, '0'),
      suggestedDisplayLabel: match[0],
      isRelativePhrase: false,
      isFlashbackCue: false,
    });
  }

  // 3. Turkish & English Day-Month(-Year): "14 Ağustos 1954", "14 Ağustos", "14 August 1954", "August 14, 1954"
  const monthNamesAll = [...Object.keys(TURKISH_MONTHS), ...Object.keys(ENGLISH_MONTHS)];
  const escapedMonths = monthNamesAll
    .sort((a, b) => b.length - a.length)
    .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const dmyRegex = new RegExp(
    `\\b(\\d{1,2})\\s+(${escapedMonths})(?:\\s+(\\d{3,4}))?\\b`,
    'giu'
  );
  for (const match of text.matchAll(dmyRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const day = Number(match[1]);
    const rawMonth = normalizeTrLower(match[2]);
    const monthCode = TURKISH_MONTHS[rawMonth] ?? ENGLISH_MONTHS[rawMonth];
    const year = match[3];
    if (!monthCode || !isValidDayForMonth(day)) continue;
    const isTr = rawMonth in TURKISH_MONTHS;
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: isTr ? 'tr' : 'en',
      suggestedKind: year ? 'absolute' : 'uncertain',
      suggestedPrecision: 'day',
      ...(year ? { suggestedIsoStart: `${year.padStart(4, '0')}-${monthCode}-${pad2(day)}` } : {}),
      suggestedDisplayLabel: match[0],
      isRelativePhrase: false,
      isFlashbackCue: false,
      ...(year ? {} : { ambiguityNote: isTr ? 'Yıl belirtilmemiş; bağlamdan veya yazar onayıyla ekleyin.' : 'Year omitted; confirm year before anchoring on world timeline.' }),
    });
  }

  const mdyRegex = new RegExp(
    `\\b(${escapedMonths})\\s+(\\d{1,2})(?:,?\\s+(\\d{3,4}))?\\b`,
    'giu'
  );
  for (const match of text.matchAll(mdyRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const rawMonth = normalizeTrLower(match[1]);
    const monthCode = ENGLISH_MONTHS[rawMonth] ?? TURKISH_MONTHS[rawMonth];
    const day = Number(match[2]);
    const year = match[3];
    if (!monthCode || !isValidDayForMonth(day)) continue;
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: rawMonth in TURKISH_MONTHS ? 'tr' : 'en',
      suggestedKind: year ? 'absolute' : 'uncertain',
      suggestedPrecision: 'day',
      ...(year ? { suggestedIsoStart: `${year.padStart(4, '0')}-${monthCode}-${pad2(day)}` } : {}),
      suggestedDisplayLabel: match[0],
      isRelativePhrase: false,
      isFlashbackCue: false,
      ...(year ? {} : { ambiguityNote: 'Year omitted; confirm year before fixing on world timeline.' }),
    });
  }

  // 4. Month + Year ("Ağustos 1954", "August 1954") & Season + Year ("1954 Kışı", "Winter 1954")
  const myRegex = new RegExp(`\\b(${escapedMonths})\\s+(\\d{4})\\b`, 'giu');
  for (const match of text.matchAll(myRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const rawMonth = normalizeTrLower(match[1]);
    const monthCode = TURKISH_MONTHS[rawMonth] ?? ENGLISH_MONTHS[rawMonth];
    const year = match[2];
    if (!monthCode) continue;
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: rawMonth in TURKISH_MONTHS ? 'tr' : 'en',
      suggestedKind: 'absolute',
      suggestedPrecision: 'month',
      suggestedIsoStart: `${year}-${monthCode}`,
      suggestedDisplayLabel: match[0],
      isRelativePhrase: false,
      isFlashbackCue: false,
    });
  }

  const seasonYearRegex =
    /\b(?:(spring|summer|autumn|fall|winter)\s+(?:of\s+)?(\d{4})|(\d{4})\s+(?:kış[ıi]|yaz[ıi]|bahar[ıi]|ilkbahar[ıi]|sonbahar[ıi]))\b/giu;
  for (const match of text.matchAll(seasonYearRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const year = match[2] ?? match[3];
    const isTr = Boolean(match[3]);
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: isTr ? 'tr' : 'en',
      suggestedKind: 'interval',
      suggestedPrecision: 'season',
      suggestedIsoStart: year,
      suggestedDisplayLabel: match[0],
      isRelativePhrase: false,
      isFlashbackCue: false,
      ambiguityNote: isTr
        ? 'Mevsimsel aralık; kesin ay/gün varsayılmaz.'
        : 'Seasonal timeframe; exact month/day left open.',
    });
  }

  // 5. Turkish & English Relative Time / Flashback Phrases
  const numWord = '(?:\\d+|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|one|two|three|four|five|six|seven|eight|nine|ten|several|birkaç)';
  const trRelRegex = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${numWord}\\s+(?:dakika|saat|gün|hafta|ay|yıl|sene)\\s+(?:önce|sonra|evvel)|ertesi\\s+(?:gün|sabah|akşam|gece)|bir\\s+(?:gün|gece|hafta)\\s+(?:önce|sonra)|dün\\s+(?:gece|akşam|sabah)|yıllar\\s+(?:önce|sonra|evvel)|geçmişe\\s+dönüş|o\\s+sıralar)(?![\\p{L}\\p{N}])`,
    'giu'
  );
  for (const match of text.matchAll(trRelRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const low = normalizeTrLower(match[0]);
    const isFlashbackCue = /önce|evvel|dün|geçmişe/.test(low);
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: 'tr',
      suggestedKind: 'relative',
      suggestedPrecision: 'relative',
      suggestedDisplayLabel: match[0],
      isRelativePhrase: true,
      isFlashbackCue,
      ambiguityNote: 'Göreli zaman ifadesi; referans sahneye bağlanmadan takvim tarihi türetilmez.',
    });
  }

  const enRelRegex = new RegExp(
    `\\b(?:${numWord}\\s+(?:minutes?|hours?|days?|weeks?|months?|years?)\\s+(?:earlier|before|later|after|ago)|the\\s+(?:next|following|previous)\\s+(?:morning|day|night|evening)|yesterday|the\\s+night\\s+before|years\\s+(?:ago|later|earlier)|flashback|earlier\\s+that\\s+(?:year|summer|winter|week))\\b`,
    'giu'
  );
  for (const match of text.matchAll(enRelRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const low = match[0].toLowerCase();
    const isFlashbackCue = /earlier|before|ago|previous|yesterday|flashback/.test(low);
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: 'en',
      suggestedKind: 'relative',
      suggestedPrecision: 'relative',
      suggestedDisplayLabel: match[0],
      isRelativePhrase: true,
      isFlashbackCue,
      ambiguityNote: 'Relative cue; attach to an anchor scene or confirm world date manually.',
    });
  }

  // 6. Standalone approximate / explicit 4-digit years (e.g., "1954'te", "in 1954", "c. 1954")
  const approxYearRegex =
    /(?:\b(?:c\.|ca\.|approx\.?|yaklaşık|tahminen)\s*(\d{4})\b|\b(?:in\s+)(\d{4})\b|\b(\d{4})'(?:te|ta|de|da|ten|tan|den|dan)\b)/giu;
  for (const match of text.matchAll(approxYearRegex)) {
    const startOffset = match.index ?? 0;
    const endOffset = startOffset + match[0].length;
    const year = match[1] ?? match[2] ?? match[3];
    if (!year) continue;
    const uncertain = Boolean(match[1]);
    pushCandidate({
      matchedText: match[0],
      startOffset,
      endOffset,
      sectionId,
      language: match[3] || /yaklaşık|tahminen/i.test(match[0]) ? 'tr' : 'en',
      suggestedKind: uncertain ? 'uncertain' : 'absolute',
      suggestedPrecision: 'year',
      suggestedIsoStart: year,
      suggestedDisplayLabel: match[0],
      isRelativePhrase: false,
      isFlashbackCue: false,
      ...(uncertain ? { ambiguityNote: 'Approximate year marker.' } : {}),
    });
  }

  return results.sort((a, b) => a.startOffset - b.startOffset);
}

/**
 * Converts an ISO-like world date string (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`)
 * into a deterministic comparable numeric key (days since year 0 * 1440 + minutes) without locale or JS Date rollover drift.
 * Returns null if not safely comparable.
 */
export function parseComparableIsoKey(iso?: string): number | null {
  if (!iso) return null;
  const match = /^\s*(-?\d{1,6})(?:-(\d{2})(?:-(\d{2})(?:[T\s](\d{2}):(\d{2}))?)?)?\s*$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : 1;
  const day = match[3] ? Number(match[3]) : 1;
  const hour = match[4] ? Number(match[4]) : 0;
  const min = match[5] ? Number(match[5]) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || min > 59) return null;
  // Precision tie-breaker ensures year-only sorts conservatively at start of year while remaining distinct
  return ((year * 13 + month) * 32 + day) * 1440 + hour * 60 + min;
}
