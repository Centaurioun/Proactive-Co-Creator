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

export type LaunchBehaviorPreference = 'resume-last' | 'open-library';

export type LocalActivityEventType =
  | 'durable-save'
  | 'proposal-applied'
  | 'backup-created'
  | 'r2-snapshot-uploaded'
  | 'r2-snapshot-verified'
  | 'restore-copy'
  | 'alternative-created'
  | 'session-saved'
  | 'sample-opened'
  | 'import-completed';

export interface LocalActivityRecord {
  id: string;
  timestamp: number;
  projectId: string;
  revision: number;
  eventType: LocalActivityEventType;
  /** Brief factual summary — must never contain raw manuscript prose or credentials. */
  summary: string;
  targetMode?: WorkspaceMode;
  targetId?: string;
}

export interface WorkspaceResumeBreadcrumb {
  projectId: string;
  mode: WorkspaceMode;
  label: string;
  sectionId?: string;
  entityId?: string;
  sessionId?: string;
  developmentSessionId?: string;
  sandboxId?: string;
  pendingProposalId?: string;
  analysisRunId?: string;
  cursorOffset?: number;
  selectionEnd?: number;
  companionKind?: CompanionPaneKind;
  companionTargetId?: string;
  revision?: number;
  timestamp: number;
}

export interface ResumeTargetValidationResult {
  valid: boolean;
  staleReasons: string[];
  resolvedMode: WorkspaceMode;
  resolvedSectionId?: string;
  resolvedEntityId?: string;
  resolvedSessionId?: string;
  resolvedSandboxId?: string;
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
export const WORKSPACE_LAUNCH_BEHAVIOR_KEY = 'proactive_co_creator_launch_behavior_v1';
export const WORKSPACE_LOCAL_ACTIVITY_KEY = 'proactive_co_creator_local_activity_v1';
export const GENERAL_CREATIVE_DNA_KEY = 'proactive_co_creator_general_creative_dna_v1';
export const PROSE_TYPOGRAPHY_KEY = 'proactive_co_creator_prose_typography_v1';

export type ProseFontChoice = 'literata' | 'dm-sans' | 'system-serif';

export interface ProseTypographyPreference {
  font: ProseFontChoice;
  fontSizePx: number;
  lineHeight: number;
  measureCh: number;
}

export const DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE: ProseTypographyPreference = {
  font: 'literata',
  fontSizePx: 17,
  lineHeight: 1.7,
  measureCh: 70,
};

export function clampProseTypographyPreference(
  input: Partial<ProseTypographyPreference> | null | undefined
): ProseTypographyPreference {
  const font: ProseFontChoice =
    input?.font === 'dm-sans' || input?.font === 'system-serif' || input?.font === 'literata'
      ? input.font
      : DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE.font;
  const rawSize = typeof input?.fontSizePx === 'number' && Number.isFinite(input.fontSizePx)
    ? input.fontSizePx
    : DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE.fontSizePx;
  const rawLh = typeof input?.lineHeight === 'number' && Number.isFinite(input.lineHeight)
    ? input.lineHeight
    : DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE.lineHeight;
  const rawMeasure = typeof input?.measureCh === 'number' && Number.isFinite(input.measureCh)
    ? input.measureCh
    : DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE.measureCh;
  return {
    font,
    fontSizePx: Math.min(22, Math.max(14, Math.round(rawSize))),
    lineHeight: Number(Math.min(2.0, Math.max(1.4, rawLh)).toFixed(2)),
    measureCh: Math.min(84, Math.max(56, Math.round(rawMeasure))),
  };
}

export function proseFontStack(font: ProseFontChoice): string {
  if (font === 'dm-sans') return '"DM Sans", ui-sans-serif, system-ui, sans-serif';
  if (font === 'system-serif') return 'Georgia, Cambria, "Times New Roman", Times, serif';
  return '"Literata", Georgia, Cambria, "Times New Roman", serif';
}

export function readProseTypographyPreference(
  storage: WorkspacePreferenceStorage | null | undefined = browserPreferenceStorage()
): ProseTypographyPreference {
  if (!storage) return DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE;
  try {
    const raw = storage.getItem(PROSE_TYPOGRAPHY_KEY);
    if (!raw) return DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE;
    const parsed = JSON.parse(raw) as Partial<ProseTypographyPreference>;
    return clampProseTypographyPreference(parsed);
  } catch {
    return DEFAULT_PROSE_TYPOGRAPHY_PREFERENCE;
  }
}

export function writeProseTypographyPreference(
  pref: ProseTypographyPreference,
  storage: WorkspacePreferenceStorage | null | undefined = browserPreferenceStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PROSE_TYPOGRAPHY_KEY, JSON.stringify(clampProseTypographyPreference(pref)));
    return true;
  } catch {
    return false;
  }
}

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

export function readLaunchBehaviorPreference(
  storage: WorkspacePreferenceStorage | null | undefined = browserPreferenceStorage()
): LaunchBehaviorPreference {
  if (!storage) return 'resume-last';
  try {
    const raw = storage.getItem(WORKSPACE_LAUNCH_BEHAVIOR_KEY);
    return raw === 'open-library' ? 'open-library' : 'resume-last';
  } catch {
    return 'resume-last';
  }
}

export function writeLaunchBehaviorPreference(
  behavior: LaunchBehaviorPreference,
  storage: WorkspacePreferenceStorage | null | undefined = browserPreferenceStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(WORKSPACE_LAUNCH_BEHAVIOR_KEY, behavior);
    return true;
  } catch {
    return false;
  }
}

const MAX_LOCAL_ACTIVITY_RECORDS = 40;

export function readProjectLocalActivity(
  projectId: string,
  storage: WorkspacePreferenceStorage | null | undefined = browserPreferenceStorage()
): LocalActivityRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(`${WORKSPACE_LOCAL_ACTIVITY_KEY}:${projectId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LocalActivityRecord =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              item.projectId === projectId &&
              typeof item.timestamp === 'number' &&
              typeof item.summary === 'string'
          )
      )
      .slice(0, MAX_LOCAL_ACTIVITY_RECORDS);
  } catch {
    return [];
  }
}

/**
 * Records a bounded non-secret, non-prose meaningful local activity milestone for a project.
 */
export function appendProjectLocalActivity(
  record: Omit<LocalActivityRecord, 'id' | 'timestamp'> & { timestamp?: number },
  storage: WorkspacePreferenceStorage | null | undefined = browserPreferenceStorage()
): LocalActivityRecord[] {
  const ts = typeof record.timestamp === 'number' ? record.timestamp : Date.now();
  const sanitizedSummary = record.summary.replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
  const entry: LocalActivityRecord = {
    ...record,
    timestamp: ts,
    id: `act_${ts}_${Math.random().toString(36).slice(2, 8)}`,
    summary: sanitizedSummary,
  };
  const existing = readProjectLocalActivity(record.projectId, storage);
  const next = [entry, ...existing].slice(0, MAX_LOCAL_ACTIVITY_RECORDS);
  if (storage) {
    try {
      storage.setItem(`${WORKSPACE_LOCAL_ACTIVITY_KEY}:${record.projectId}`, JSON.stringify(next));
    } catch {
      // Ignore quota failures; activity log is auxiliary and never blocks durable saves
    }
  }
  return next;
}

export interface ProjectResumeValidationSnapshot {
  id: string;
  sectionIds: ReadonlySet<string>;
  entityIds: ReadonlySet<string>;
  sessionIds: ReadonlySet<string>;
  sandboxIds: ReadonlySet<string>;
}

/**
 * Validates a persisted WorkspaceResumeBreadcrumb against the actual loaded project
 * so stale/deleted targets or cross-project mismatches never crash or silently misroute.
 */
export function validateResumeBreadcrumbAgainstProject(
  crumb: WorkspaceResumeBreadcrumb | null,
  project: ProjectResumeValidationSnapshot
): ResumeTargetValidationResult & { resolved: WorkspaceResumeBreadcrumb | null } {
  if (!crumb) {
    return {
      valid: false,
      staleReasons: ['No prior workspace position recorded.'],
      resolvedMode: 'write',
      resolved: null,
    };
  }
  if (crumb.projectId !== project.id) {
    return {
      valid: false,
      staleReasons: ['Saved resume breadcrumb belongs to a different project and was ignored.'],
      resolvedMode: 'write',
      resolved: null,
    };
  }
  const staleReasons: string[] = [];
  let resolvedSectionId = crumb.sectionId;
  if (resolvedSectionId && !project.sectionIds.has(resolvedSectionId)) {
    staleReasons.push('Previously open chapter or scene no longer exists.');
    resolvedSectionId = undefined;
  }
  let resolvedEntityId = crumb.entityId;
  if (resolvedEntityId && !project.entityIds.has(resolvedEntityId)) {
    staleReasons.push('Previously selected story element was removed or renamed.');
    resolvedEntityId = undefined;
  }
  let resolvedSessionId = crumb.sessionId;
  if (resolvedSessionId && !project.sessionIds.has(resolvedSessionId)) {
    staleReasons.push('Previously active Creative Studio session is no longer present.');
    resolvedSessionId = undefined;
  }
  let resolvedSandboxId = crumb.sandboxId;
  if (resolvedSandboxId && !project.sandboxIds.has(resolvedSandboxId)) {
    staleReasons.push('Previously open Story Lab sandbox was archived or removed.');
    resolvedSandboxId = undefined;
  }
  const resolvedMode = isPersistableWorkspaceMode(crumb.mode) ? crumb.mode : 'write';
  const resolved: WorkspaceResumeBreadcrumb = {
    ...crumb,
    mode: resolvedMode,
    sectionId: resolvedSectionId,
    entityId: resolvedEntityId,
    sessionId: resolvedSessionId,
    sandboxId: resolvedSandboxId,
  };
  return {
    valid: staleReasons.length === 0,
    staleReasons,
    resolvedMode,
    resolvedSectionId,
    resolvedEntityId,
    resolvedSessionId,
    resolvedSandboxId,
    resolved,
  };
}

export interface ReaderBreadcrumbScope {
  isReaderScoped: boolean;
  isWorldTimeFiltered: boolean;
  permittedSectionIds: ReadonlySet<string>;
  permittedEntityIds: ReadonlySet<string>;
  permittedSessionIds?: ReadonlySet<string>;
}

const READER_SAFE_WORKSPACE_MODES = new Set<WorkspaceMode>([
  'write',
  'world',
  'plan',
  'studio',
  'develop',
  'review',
]);

const AUTHOR_ONLY_COMPANION_KINDS = new Set<CompanionPaneKind>([
  'citation',
  'alternative-compare',
]);

const READER_SAFE_MODE_LABELS: Record<WorkspaceMode, string> = {
  write: 'Write Studio',
  world: 'World & Canon',
  plan: 'World & Canon',
  studio: 'Creative Studio',
  develop: 'Story Development',
  review: 'Review & Sync',
  projects: 'Projects',
  import: 'Import',
};

/**
 * Filters and scrubs a validated WorkspaceResumeBreadcrumb under Reader Perspective
 * so forbidden modes, out-of-scope targets, author-only fields, or free-form author
 * chapter labels never leak. Fails closed when permittedSessionIds is omitted.
 */
export function scopeResumeBreadcrumbForReader(
  crumb: WorkspaceResumeBreadcrumb | null,
  scope: ReaderBreadcrumbScope
): WorkspaceResumeBreadcrumb | null {
  if (!crumb) return null;
  if (!scope.isReaderScoped && !scope.isWorldTimeFiltered) {
    return crumb;
  }
  if (!READER_SAFE_WORKSPACE_MODES.has(crumb.mode)) {
    return null;
  }
  if (crumb.sandboxId || crumb.pendingProposalId || crumb.analysisRunId) {
    return null;
  }
  if (crumb.sectionId && !scope.permittedSectionIds.has(crumb.sectionId)) {
    return null;
  }
  if (crumb.entityId && !scope.permittedEntityIds.has(crumb.entityId)) {
    return null;
  }
  if (
    crumb.sessionId &&
    (!scope.permittedSessionIds || !scope.permittedSessionIds.has(crumb.sessionId))
  ) {
    return null;
  }
  const hasRestrictedCompanion = Boolean(
    crumb.companionKind && AUTHOR_ONLY_COMPANION_KINDS.has(crumb.companionKind)
  );
  return {
    ...crumb,
    label: READER_SAFE_MODE_LABELS[crumb.mode] ?? 'Workspace',
    ...(hasRestrictedCompanion ? { companionKind: undefined, companionTargetId: undefined } : {}),
  };
}


