export type WorkspaceMode =
  | 'write'
  | 'plan'
  | 'world'
  | 'studio'
  | 'develop'
  | 'review'
  | 'projects'
  | 'import';

export type WorkspaceDisclosureMode = 'calm' | 'deep';

export type CompanionPaneKind =
  | 'none'
  | 'entity'
  | 'story-bible'
  | 'source'
  | 'qa'
  | 'studio'
  | 'story-map'
  | 'citation'
  | 'original-reference'
  | 'alternative-compare';

export interface WorkspacePresetRecord {
  id: string;
  name: string;
  description: string;
  primaryMode: WorkspaceMode;
  companionKind: CompanionPaneKind;
  disclosureMode: WorkspaceDisclosureMode;
  builtIn?: boolean;
}

export interface CompanionPaneState {
  kind: CompanionPaneKind;
  targetId?: string;
  widthPercent: number;
}

export interface WorkspaceResumeBreadcrumb {
  projectId: string;
  mode: WorkspaceMode;
  label: string;
  sectionId?: string;
  entityId?: string;
  sessionId?: string;
  timestamp: number;
}

export interface WorkspacePreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const WORKSPACE_PREFERENCE_KEY = 'proactive_co_creator_workspace_preference_v1';
export const WORKSPACE_DISCLOSURE_KEY = 'proactive_co_creator_workspace_disclosure_v1';
export const WORKSPACE_COMPANION_KEY = 'proactive_co_creator_workspace_companion_v1';
export const WORKSPACE_RESUME_KEY = 'proactive_co_creator_workspace_resume_v1';
export const WORKSPACE_PRESETS_KEY = 'proactive_co_creator_workspace_presets_v1';
export const GENERAL_CREATIVE_DNA_KEY = 'proactive_co_creator_general_creative_dna_v1';

function browserPreferenceStorage(): WorkspacePreferenceStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

const isPersistableWorkspaceMode = (value: unknown): value is WorkspaceMode =>
  value === 'write' ||
  value === 'plan' ||
  value === 'world' ||
  value === 'studio' ||
  value === 'develop' ||
  value === 'review';

export function readWorkspacePreference(
  storage: WorkspacePreferenceStorage | null | undefined
): WorkspaceMode {
  if (!storage) return 'write';
  try {
    const raw = storage.getItem(WORKSPACE_PREFERENCE_KEY);
    if (!raw) return 'write';
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return 'write';
    const preference = parsed as { version?: unknown; mode?: unknown };
    return preference.version === 1 && isPersistableWorkspaceMode(preference.mode)
      ? preference.mode
      : 'write';
  } catch {
    return 'write';
  }
}

export function writeWorkspacePreference(
  storage: WorkspacePreferenceStorage | null | undefined,
  mode: WorkspaceMode
): boolean {
  if (!storage || !isPersistableWorkspaceMode(mode)) return false;
  try {
    storage.setItem(WORKSPACE_PREFERENCE_KEY, JSON.stringify({ version: 1, mode }));
    return true;
  } catch {
    return false;
  }
}

export function readBrowserWorkspacePreference(): WorkspaceMode {
  return readWorkspacePreference(browserPreferenceStorage());
}

export function writeBrowserWorkspacePreference(mode: WorkspaceMode): boolean {
  return writeWorkspacePreference(browserPreferenceStorage(), mode);
}

export function readBrowserDisclosurePreference(): WorkspaceDisclosureMode {
  const storage = browserPreferenceStorage();
  if (!storage) return 'calm';
  try {
    const raw = storage.getItem(WORKSPACE_DISCLOSURE_KEY);
    return raw === 'deep' ? 'deep' : 'calm';
  } catch {
    return 'calm';
  }
}

export function writeBrowserDisclosurePreference(
  mode: WorkspaceDisclosureMode
): boolean {
  const storage = browserPreferenceStorage();
  if (!storage) return false;
  try {
    storage.setItem(WORKSPACE_DISCLOSURE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

export function readBrowserCompanionState(): CompanionPaneState {
  const storage = browserPreferenceStorage();
  if (!storage) return { kind: 'none', widthPercent: 38 };
  try {
    const raw = storage.getItem(WORKSPACE_COMPANION_KEY);
    if (!raw) return { kind: 'none', widthPercent: 38 };
    const parsed = JSON.parse(raw) as Partial<CompanionPaneState>;
    const validKinds = new Set<CompanionPaneKind>([
      'none',
      'entity',
      'story-bible',
      'source',
      'qa',
      'studio',
      'story-map',
      'citation',
      'original-reference',
      'alternative-compare',
    ]);
    const kind = validKinds.has(parsed.kind as CompanionPaneKind)
      ? (parsed.kind as CompanionPaneKind)
      : 'none';
    const widthPercent =
      typeof parsed.widthPercent === 'number' &&
      parsed.widthPercent >= 25 &&
      parsed.widthPercent <= 60
        ? parsed.widthPercent
        : 38;
    return {
      kind,
      targetId: typeof parsed.targetId === 'string' ? parsed.targetId : undefined,
      widthPercent,
    };
  } catch {
    return { kind: 'none', widthPercent: 38 };
  }
}

export function writeBrowserCompanionState(state: CompanionPaneState): boolean {
  const storage = browserPreferenceStorage();
  if (!storage) return false;
  try {
    storage.setItem(WORKSPACE_COMPANION_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function readBrowserResumeBreadcrumb(
  projectId: string
): WorkspaceResumeBreadcrumb | null {
  const storage = browserPreferenceStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${WORKSPACE_RESUME_KEY}:${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceResumeBreadcrumb;
    if (!parsed || parsed.projectId !== projectId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeBrowserResumeBreadcrumb(
  crumb: WorkspaceResumeBreadcrumb
): boolean {
  const storage = browserPreferenceStorage();
  if (!storage) return false;
  try {
    storage.setItem(`${WORKSPACE_RESUME_KEY}:${crumb.projectId}`, JSON.stringify(crumb));
    return true;
  } catch {
    return false;
  }
}

export const BUILTIN_WORKSPACE_PRESETS: WorkspacePresetRecord[] = [
  {
    id: 'preset-drafting-calm',
    name: 'Focused Drafting',
    description: 'Manuscript editor in calm mode with Story Bible reference pane.',
    primaryMode: 'write',
    companionKind: 'story-bible',
    disclosureMode: 'calm',
    builtIn: true,
  },
  {
    id: 'preset-studio-map',
    name: 'Studio + Story Map',
    description: 'Creative Studio & Story Lab paired with read-only Story Map.',
    primaryMode: 'studio',
    companionKind: 'story-map',
    disclosureMode: 'deep',
    builtIn: true,
  },
  {
    id: 'preset-lab-original',
    name: 'Story Lab + Original Story',
    description: 'Sandbox experimentation alongside read-only original manuscript.',
    primaryMode: 'studio',
    companionKind: 'original-reference',
    disclosureMode: 'deep',
    builtIn: true,
  },
  {
    id: 'preset-develop-source',
    name: 'Development + Source Reference',
    description: 'Story Development craft lenses beside original source excerpts.',
    primaryMode: 'develop',
    companionKind: 'source',
    disclosureMode: 'deep',
    builtIn: true,
  },
  {
    id: 'preset-multiverse-compare',
    name: 'Alternative Compare',
    description: 'Projects & Story Multiverse paired with read-only original/alternative diff.',
    primaryMode: 'projects',
    companionKind: 'alternative-compare',
    disclosureMode: 'deep',
    builtIn: true,
  },
];

export function readBrowserCustomWorkspacePresets(): WorkspacePresetRecord[] {
  const storage = browserPreferenceStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(WORKSPACE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is WorkspacePresetRecord =>
        Boolean(p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string')
    );
  } catch {
    return [];
  }
}

export function writeBrowserCustomWorkspacePresets(presets: WorkspacePresetRecord[]): boolean {
  const storage = browserPreferenceStorage();
  if (!storage) return false;
  try {
    storage.setItem(WORKSPACE_PRESETS_KEY, JSON.stringify(presets.filter((p) => !p.builtIn).slice(0, 12)));
    return true;
  } catch {
    return false;
  }
}
