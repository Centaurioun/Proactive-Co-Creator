import type { CreativeProject } from '../../../shared/types.ts';
import type { CreativeIntensityLevel } from '../../../shared/creativeSessionTypes.ts';
import type { CreativeLock, CreativeLockTargetKind } from '../../../shared/unifiedProposalTypes.ts';
import {
  creativeCompassStateSchema,
  creativeDnaPreferencesSchema,
  type CreativeCompassState,
  type CreativeConstraintRow,
  type CreativeDnaPreferences,
  type CreativePreferenceMode,
} from '../../../shared/storyLabTypes.ts';
import { GENERAL_CREATIVE_DNA_KEY } from '../../workspacePreference.ts';
import { createCreativeLockRecord } from '../proposals/creativeLocks.ts';

/**
 * PCC-EV-WP05 D1 — Creative Compass, Project & Opt-In General Creative DNA,
 * Creative Intensity (Literary Risk Preference), and Repeatable Constraints.
 *
 * Guardrails:
 * - Creative Intensity controls literary/creative risk guidance ONLY — never provider reasoning or model temperature.
 * - Creative DNA is strictly explicit author input; it is NEVER auto-inferred from manuscripts
 *   and NEVER silently transferred across projects unless the author explicitly opts in.
 */

export interface CreativeIntensityDescriptor {
  level: CreativeIntensityLevel;
  label: string;
  trLabel: string;
  shortRule: string;
  exampleTransformation: string;
  riskNote: string;
}

export const CREATIVE_INTENSITY_DESCRIPTORS: Record<
  CreativeIntensityLevel,
  CreativeIntensityDescriptor
> = {
  subtle: {
    level: 'subtle',
    label: 'Subtle',
    trLabel: 'İnce / Kontrollü',
    shortRule: 'Small shifts in subtext, gesture, and pacing while keeping every plot beat intact.',
    exampleTransformation:
      'Instead of revealing a betrayal aloud, a character hesitates before passing a key.',
    riskNote: 'Lowest structural disruption; ideal for late-stage polishing and quiet literary scenes.',
  },
  balanced: {
    level: 'balanced',
    label: 'Balanced',
    trLabel: 'Dengeli',
    shortRule: 'Clear dramatic turns and fresh causal links that stay faithful to established tone and rules.',
    exampleTransformation:
      'Connects an early forgotten object to a mid-chapter confrontation with a fair clue trail.',
    riskNote: 'Default creative risk level balancing surprise with continuity stability.',
  },
  bold: {
    level: 'bold',
    label: 'Bold',
    trLabel: 'Cesur',
    shortRule: 'Sharp reversals, unexpected allegiances, or structural reframing that challenge assumptions.',
    exampleTransformation:
      'Recasts a trusted mentor as the source of an earlier warning signal, shifting scene stakes.',
    riskNote: 'Higher structural ripple; review Visual Change Map (V7) or test in Story Lab first.',
  },
  radical: {
    level: 'radical',
    label: 'Radical',
    trLabel: 'Radikal',
    shortRule: 'High-contrast genre/structural experiments and major What-If divergences.',
    exampleTransformation:
      'Inverts the core mystery premise or restructures Act II around a parallel timeline reveal.',
    riskNote: 'Best explored in Story Lab or saved as an independent Alternative Project.',
  },
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultCreativeDna(now = new Date().toISOString()): CreativeDnaPreferences {
  return creativeDnaPreferencesSchema.parse({
    favoriteThemes: [],
    preferredPacing: 'Measured build with sharp dramatic turns',
    toneKeywords: [],
    narrativeStyle: 'Grounded literary voice with concrete sensory subtext',
    favoriteArchetypes: [],
    avoidTropes: [],
    preferenceMode: 'follow',
    updatedAt: now,
  });
}

export function createDefaultCreativeCompass(
  project?: CreativeProject,
  now = new Date().toISOString()
): CreativeCompassState {
  const genre = project?.snapshot.storyBible.genre?.value?.trim() ?? '';
  const tone = project?.snapshot.storyBible.tone?.value?.trim() ?? '';
  const themes = project?.snapshot.storyBible.themes?.value?.trim() ?? '';
  return creativeCompassStateSchema.parse({
    currentDirection: genre
      ? `Stay grounded in ${genre} while sharpening character agency.`
      : 'Sharpen character agency and causal continuity.',
    desiredAtmosphere: tone || 'Focused, atmospheric, character-true',
    activeFocus: themes || 'Core conflict and hidden motivations',
    intensity: 'balanced',
    projectDna: createDefaultCreativeDna(now),
    useGeneralDnaOptIn: false,
    constraints: [],
    history: [],
    updatedAt: now,
  });
}

export function getProjectCreativeCompass(project: CreativeProject): CreativeCompassState {
  if (project.narrative?.creativeCompass) {
    return project.narrative.creativeCompass;
  }
  return createDefaultCreativeCompass(project);
}

export function updateCreativeCompass(
  current: CreativeCompassState,
  patch: Partial<
    Pick<
      CreativeCompassState,
      'currentDirection' | 'desiredAtmosphere' | 'activeFocus' | 'intensity' | 'useGeneralDnaOptIn'
    >
  > & { projectDna?: Partial<CreativeDnaPreferences> },
  recordHistorySummary?: string
): CreativeCompassState {
  const now = new Date().toISOString();
  const nextDna: CreativeDnaPreferences = patch.projectDna
    ? creativeDnaPreferencesSchema.parse({
        ...current.projectDna,
        ...patch.projectDna,
        updatedAt: now,
      })
    : current.projectDna;

  const nextIntensity = patch.intensity ?? current.intensity;
  const nextHistory = recordHistorySummary
    ? [
        {
          id: makeId('chist'),
          timestamp: now,
          summary: recordHistorySummary.slice(0, 400),
          intensity: nextIntensity,
        },
        ...current.history,
      ].slice(0, 30)
    : current.history;

  return creativeCompassStateSchema.parse({
    ...current,
    ...(patch.currentDirection !== undefined ? { currentDirection: patch.currentDirection } : {}),
    ...(patch.desiredAtmosphere !== undefined ? { desiredAtmosphere: patch.desiredAtmosphere } : {}),
    ...(patch.activeFocus !== undefined ? { activeFocus: patch.activeFocus } : {}),
    intensity: nextIntensity,
    ...(patch.useGeneralDnaOptIn !== undefined ? { useGeneralDnaOptIn: patch.useGeneralDnaOptIn } : {}),
    projectDna: nextDna,
    history: nextHistory,
    updatedAt: now,
  });
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getBrowserLocalStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads optional user-level General Creative DNA preferences.
 * Never automatically applied to any project unless `compass.useGeneralDnaOptIn === true`.
 */
export function readGeneralCreativeDna(
  storage: StorageLike | null = getBrowserLocalStorage()
): CreativeDnaPreferences | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(GENERAL_CREATIVE_DNA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const res = creativeDnaPreferencesSchema.safeParse(parsed);
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

export function writeGeneralCreativeDna(
  dna: CreativeDnaPreferences,
  storage: StorageLike | null = getBrowserLocalStorage()
): boolean {
  if (!storage) return false;
  try {
    const validated = creativeDnaPreferencesSchema.parse({
      ...dna,
      updatedAt: new Date().toISOString(),
    });
    storage.setItem(GENERAL_CREATIVE_DNA_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

export function clearGeneralCreativeDna(
  storage: StorageLike | null = getBrowserLocalStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(GENERAL_CREATIVE_DNA_KEY);
    return true;
  } catch {
    return false;
  }
}

export function exportCreativeDnaJson(dna: CreativeDnaPreferences): string {
  return JSON.stringify(
    {
      format: 'pcc-creative-dna',
      version: 1,
      dna: creativeDnaPreferencesSchema.parse(dna),
    },
    null,
    2
  );
}

export function importCreativeDnaJson(rawJson: string): CreativeDnaPreferences {
  const parsed = JSON.parse(rawJson) as { format?: string; dna?: unknown };
  const candidate = parsed && typeof parsed === 'object' && 'dna' in parsed ? parsed.dna : parsed;
  return creativeDnaPreferencesSchema.parse({
    ...(candidate && typeof candidate === 'object' ? candidate : {}),
    updatedAt: new Date().toISOString(),
  });
}

export interface EffectiveCreativeDnaResolution {
  effective: CreativeDnaPreferences;
  sourceLabel: 'project-only' | 'project-overriding-general-opt-in' | 'general-opt-in-fallback';
  usedGeneralOptIn: boolean;
  preferenceMode: CreativePreferenceMode;
}

/**
 * Resolves effective Creative DNA with strict precedence:
 * 1. Project-scoped Creative DNA always takes precedence.
 * 2. General Creative DNA is ONLY consulted when `compass.useGeneralDnaOptIn === true`.
 *    When `useGeneralDnaOptIn === false`, general preferences NEVER leak into the project.
 */
export function resolveEffectiveCreativeDna(
  compass: CreativeCompassState,
  generalDna: CreativeDnaPreferences | null
): EffectiveCreativeDnaResolution {
  const proj = compass.projectDna;
  const hasProjectSpecific =
    proj.favoriteThemes.length > 0 ||
    proj.toneKeywords.length > 0 ||
    proj.favoriteArchetypes.length > 0 ||
    proj.avoidTropes.length > 0;

  if (!compass.useGeneralDnaOptIn || !generalDna) {
    return {
      effective: proj,
      sourceLabel: 'project-only',
      usedGeneralOptIn: false,
      preferenceMode: proj.preferenceMode,
    };
  }

  const mergeList = (primary: string[], secondary: string[]) =>
    Array.from(new Set([...primary, ...secondary])).slice(0, 20);

  const effective: CreativeDnaPreferences = {
    favoriteThemes:
      proj.favoriteThemes.length > 0
        ? proj.favoriteThemes
        : mergeList(proj.favoriteThemes, generalDna.favoriteThemes),
    preferredPacing: proj.preferredPacing.trim() || generalDna.preferredPacing,
    toneKeywords:
      proj.toneKeywords.length > 0
        ? proj.toneKeywords
        : mergeList(proj.toneKeywords, generalDna.toneKeywords),
    narrativeStyle: proj.narrativeStyle.trim() || generalDna.narrativeStyle,
    favoriteArchetypes:
      proj.favoriteArchetypes.length > 0
        ? proj.favoriteArchetypes
        : mergeList(proj.favoriteArchetypes, generalDna.favoriteArchetypes),
    avoidTropes: mergeList(proj.avoidTropes, generalDna.avoidTropes),
    preferenceMode: proj.preferenceMode,
    updatedAt: proj.updatedAt,
  };

  return {
    effective,
    sourceLabel: hasProjectSpecific
      ? 'project-overriding-general-opt-in'
      : 'general-opt-in-fallback',
    usedGeneralOptIn: true,
    preferenceMode: effective.preferenceMode,
  };
}

export function addCreativeConstraintRow(
  compass: CreativeCompassState,
  input: {
    kind: 'hard-lock-candidate' | 'advisory';
    label: string;
    detail?: string;
    targetEntityOrSection?: string;
  }
): CreativeCompassState {
  const now = new Date().toISOString();
  const row: CreativeConstraintRow = {
    id: makeId('cconst'),
    kind: input.kind,
    label: input.label.trim().slice(0, 200) || 'Custom Creative Constraint',
    detail: (input.detail ?? '').trim().slice(0, 600),
    targetEntityOrSection: input.targetEntityOrSection?.trim().slice(0, 200) || undefined,
    active: true,
    createdAt: now,
  };
  return creativeCompassStateSchema.parse({
    ...compass,
    constraints: [...compass.constraints, row],
    updatedAt: now,
  });
}

export function toggleCreativeConstraintRow(
  compass: CreativeCompassState,
  rowId: string
): CreativeCompassState {
  const now = new Date().toISOString();
  return creativeCompassStateSchema.parse({
    ...compass,
    constraints: compass.constraints.map((c) =>
      c.id === rowId ? { ...c, active: !c.active } : c
    ),
    updatedAt: now,
  });
}

export function removeCreativeConstraintRow(
  compass: CreativeCompassState,
  rowId: string
): CreativeCompassState {
  const now = new Date().toISOString();
  return creativeCompassStateSchema.parse({
    ...compass,
    constraints: compass.constraints.filter((c) => c.id !== rowId),
    updatedAt: now,
  });
}

/**
 * Promotes a repeatable constraint row into a canonical enforced Hard Structural Lock (`CE-06.6`)
 * so E3 deterministically blocks violating proposals rather than relying solely on prompt text.
 */
export function promoteConstraintRowToHardLock(
  project: CreativeProject,
  compass: CreativeCompassState,
  rowId: string,
  options?: {
    targetKind?: CreativeLockTargetKind;
    targetId?: string;
    expectedValue?: string;
  }
): { compass: CreativeCompassState; createdLock: CreativeLock } | null {
  const row = compass.constraints.find((c) => c.id === rowId);
  if (!row) return null;

  const createdLock = createCreativeLockRecord({
    projectId: project.id,
    scope: 'project',
    hardness: 'hard-structural',
    targetKind: options?.targetKind ?? (row.targetEntityOrSection ? 'entity' : 'custom-rule'),
    targetId: options?.targetId,
    targetLabel: row.targetEntityOrSection || row.label,
    expectedValue: options?.expectedValue,
    forbidMutation: true,
    ruleText: row.detail ? `${row.label}: ${row.detail}` : row.label,
  });

  const now = new Date().toISOString();
  const nextCompass = creativeCompassStateSchema.parse({
    ...compass,
    constraints: compass.constraints.map((c) =>
      c.id === rowId
        ? { ...c, kind: 'hard-lock-candidate', linkedLockId: createdLock.id }
        : c
    ),
    updatedAt: now,
  });

  return { compass: nextCompass, createdLock };
}

/**
 * Formats a concise, inspectable creative guidance summary for AI context injection
 * that clearly distinguishes hard structural locks from soft advisory preferences.
 */
export function buildCreativeGuidancePacket(params: {
  compass: CreativeCompassState;
  generalDna: CreativeDnaPreferences | null;
  projectLocks: readonly CreativeLock[];
}): {
  compassSummary: string;
  intensityDescriptor: CreativeIntensityDescriptor;
  dnaResolution: EffectiveCreativeDnaResolution;
  hardLockLines: string[];
  advisoryConstraintLines: string[];
} {
  const dnaResolution = resolveEffectiveCreativeDna(params.compass, params.generalDna);
  const intensityDescriptor = CREATIVE_INTENSITY_DESCRIPTORS[params.compass.intensity];
  const dna = dnaResolution.effective;

  const modeDirective =
    dna.preferenceMode === 'challenge'
      ? 'CHALLENGE preferences constructively (offer deliberate tonal/trope counter-options alongside grounded canon).'
      : dna.preferenceMode === 'blend'
        ? 'BLEND author preferences with one contrasting unexpected angle.'
        : 'FOLLOW author preferences closely.';

  const parts: string[] = [
    `Direction: ${params.compass.currentDirection || 'Preserve core canon'}`,
    `Atmosphere: ${params.compass.desiredAtmosphere || 'Natural literary tone'}`,
    `Focus: ${params.compass.activeFocus || 'Character & plot continuity'}`,
    `Creative Intensity (${intensityDescriptor.label}): ${intensityDescriptor.shortRule}`,
    `Preference Mode (${dna.preferenceMode.toUpperCase()}): ${modeDirective}`,
  ];
  if (dna.favoriteThemes.length > 0) parts.push(`Themes: ${dna.favoriteThemes.join(', ')}`);
  if (dna.toneKeywords.length > 0) parts.push(`Tone keywords: ${dna.toneKeywords.join(', ')}`);
  if (dna.avoidTropes.length > 0) parts.push(`Avoid tropes: ${dna.avoidTropes.join(', ')}`);

  const hardLockLines = params.projectLocks
    .filter((l) => l.active && l.hardness === 'hard-structural')
    .map((l) => `[HARD LOCK: ${l.targetLabel}] ${l.ruleText}`);

  const advisoryConstraintLines = [
    ...params.projectLocks
      .filter((l) => l.active && l.hardness === 'soft-advisory')
      .map((l) => `[Advisory Lock: ${l.targetLabel}] ${l.ruleText}`),
    ...params.compass.constraints
      .filter((c) => c.active && !c.linkedLockId)
      .map((c) => `[Advisory Constraint: ${c.label}] ${c.detail || c.label}`),
  ];

  return {
    compassSummary: parts.join(' | ').slice(0, 980),
    intensityDescriptor,
    dnaResolution,
    hardLockLines,
    advisoryConstraintLines,
  };
}
