import { z } from 'zod';
import { creativeIntensityLevelSchema } from './creativeSessionTypes.ts';
import {
  proposalSpeculativeImpactSchema,
  unifiedManuscriptHunkSchema,
  unifiedModelOperationSchema,
} from './unifiedProposalTypes.ts';

/**
 * PCC-EV-WP05 — Shared Schemas & Types for:
 * - D1: Creative Compass, Project & Opt-In General Creative DNA, Intensity, Repeatable Constraints
 * - D2/D3: Connection Discovery, Story Seeds, Foreshadowing Architect, Mystery Builder, Tension Beats
 * - D4: Story Lab Durable Sandboxes & UIC-05 Sandbox-Only Lock Relaxations
 * - D5: Applied Proposal Receipts for Safe Selective Revert
 * - D6: Independent Alternative Project Lineage & Selective Transfer
 * - D7: Project-Scoped Pinned Story Elements & Workspace Presets
 */

export const CREATIVE_PREFERENCE_MODES = ['follow', 'challenge', 'blend'] as const;
export const creativePreferenceModeSchema = z.enum(CREATIVE_PREFERENCE_MODES);
export type CreativePreferenceMode = z.infer<typeof creativePreferenceModeSchema>;

export const creativeDnaPreferencesSchema = z.strictObject({
  favoriteThemes: z.array(z.string().min(1).max(120)).max(20).default([]),
  preferredPacing: z.string().max(160).default('Measured build with sharp turns'),
  toneKeywords: z.array(z.string().min(1).max(120)).max(20).default([]),
  narrativeStyle: z.string().max(240).default('Character-driven literary clarity'),
  favoriteArchetypes: z.array(z.string().min(1).max(120)).max(20).default([]),
  avoidTropes: z.array(z.string().min(1).max(160)).max(20).default([]),
  preferenceMode: creativePreferenceModeSchema.default('follow'),
  updatedAt: z.string().min(1),
});
export type CreativeDnaPreferences = z.infer<typeof creativeDnaPreferencesSchema>;

export const creativeConstraintRowSchema = z.strictObject({
  id: z.string().min(1).max(160),
  kind: z.enum(['hard-lock-candidate', 'advisory']).default('advisory'),
  label: z.string().min(1).max(200),
  detail: z.string().max(600).default(''),
  targetEntityOrSection: z.string().max(200).optional(),
  linkedLockId: z.string().max(160).optional(),
  active: z.boolean().default(true),
  createdAt: z.string().min(1),
});
export type CreativeConstraintRow = z.infer<typeof creativeConstraintRowSchema>;

export const creativeCompassHistoryEntrySchema = z.strictObject({
  id: z.string().min(1).max(160),
  timestamp: z.string().min(1),
  summary: z.string().min(1).max(400),
  intensity: creativeIntensityLevelSchema,
});
export type CreativeCompassHistoryEntry = z.infer<typeof creativeCompassHistoryEntrySchema>;

export const creativeCompassStateSchema = z.strictObject({
  currentDirection: z.string().max(500).default(''),
  desiredAtmosphere: z.string().max(300).default(''),
  activeFocus: z.string().max(300).default(''),
  intensity: creativeIntensityLevelSchema.default('balanced'),
  projectDna: creativeDnaPreferencesSchema,
  useGeneralDnaOptIn: z.boolean().default(false),
  constraints: z.array(creativeConstraintRowSchema).max(60).default([]),
  history: z.array(creativeCompassHistoryEntrySchema).max(30).default([]),
  updatedAt: z.string().min(1),
});
export type CreativeCompassState = z.infer<typeof creativeCompassStateSchema>;

// --- D2 & D3: Advanced Creative Toolbelt Durable Non-Canonical Artifacts ---

export const CONNECTION_LINK_CATEGORIES = [
  'causal',
  'temporal',
  'psychological',
  'scientific',
  'mystical',
  'symbolic',
] as const;
export const connectionLinkCategorySchema = z.enum(CONNECTION_LINK_CATEGORIES);
export type ConnectionLinkCategory = z.infer<typeof connectionLinkCategorySchema>;

export const connectionHypothesisRecordSchema = z.strictObject({
  id: z.string().min(1).max(160),
  selectedTargetIds: z.array(z.string().min(1).max(160)).min(2).max(12),
  selectedTargetLabels: z.array(z.string().min(1).max(200)).min(2).max(12),
  linkCategory: connectionLinkCategorySchema,
  title: z.string().min(1).max(240),
  explanation: z.string().min(1).max(2000),
  sourceRefs: z.array(z.string().max(240)).max(12).default([]),
  epistemicLabel: z.literal('hypothesis').default('hypothesis'),
  status: z.enum(['draft', 'saved', 'staged', 'dismissed']).default('draft'),
  createdAt: z.string().min(1),
});
export type ConnectionHypothesisRecord = z.infer<typeof connectionHypothesisRecordSchema>;

export const storySeedRecordSchema = z.strictObject({
  id: z.string().min(1).max(160),
  sectionId: z.string().min(1).max(160),
  sectionTitle: z.string().max(240).default(''),
  excerpt: z.string().max(500),
  detailLabel: z.string().min(1).max(200),
  reason: z.string().max(600),
  coverageScope: z.string().max(300),
  status: z.enum(['open', 'intentional', 'dismissed', 'developed']).default('open'),
  createdAt: z.string().min(1),
});
export type StorySeedRecord = z.infer<typeof storySeedRecordSchema>;

export const foreshadowingPlanRecordSchema = z.strictObject({
  id: z.string().min(1).max(160),
  direction: z.enum(['forward-from-clue', 'reverse-from-ending']),
  anchorLabel: z.string().min(1).max(240),
  setupStep: z.string().min(1).max(600),
  reminderSteps: z.array(z.string().min(1).max(500)).max(6).default([]),
  misdirectionStep: z.string().max(500).default(''),
  payoffStep: z.string().min(1).max(600),
  linkedThreadId: z.string().max(160).optional(),
  status: z.enum(['draft', 'staged', 'applied', 'dismissed']).default('draft'),
  createdAt: z.string().min(1),
});
export type ForeshadowingPlanRecord = z.infer<typeof foreshadowingPlanRecordSchema>;

export const mysteryBoardItemSchema = z.strictObject({
  id: z.string().min(1).max(160),
  kind: z.enum(['suspect', 'motive', 'clue', 'red-herring', 'reveal-window']),
  label: z.string().min(1).max(200),
  detail: z.string().max(1000).default(''),
  linkedEntityId: z.string().max(160).optional(),
  linkedSectionId: z.string().max(160).optional(),
  linkedThreadId: z.string().max(160).optional(),
  revealTiming: z.string().max(200).default('Unscheduled'),
  createdAt: z.string().min(1),
});
export type MysteryBoardItem = z.infer<typeof mysteryBoardItemSchema>;

export const TENSION_QUALITATIVE_LEVELS = [
  'calm',
  'rising',
  'tense',
  'climax',
  'aftermath',
] as const;
export const tensionQualitativeLevelSchema = z.enum(TENSION_QUALITATIVE_LEVELS);
export type TensionQualitativeLevel = z.infer<typeof tensionQualitativeLevelSchema>;

export const tensionBeatAnnotationSchema = z.strictObject({
  sectionId: z.string().min(1).max(160),
  tensionLevel: tensionQualitativeLevelSchema,
  authorNote: z.string().max(400).default(''),
  updatedAt: z.string().min(1),
});
export type TensionBeatAnnotation = z.infer<typeof tensionBeatAnnotationSchema>;

// --- D4: Story Lab Durable Non-Destructive Sandbox ---

export const STORY_LAB_WORKFLOW_KINDS = [
  'what-if',
  'butterfly-effect',
  'scene-simulator',
  'alternative-endings',
  'reverse-plotting',
  'creative-crossroads',
] as const;
export const storyLabWorkflowKindSchema = z.enum(STORY_LAB_WORKFLOW_KINDS);
export type StoryLabWorkflowKind = z.infer<typeof storyLabWorkflowKindSchema>;

export const sandboxLockRelaxationSchema = z.strictObject({
  lockId: z.string().min(1).max(160),
  lockLabel: z.string().min(1).max(240),
  reason: z.string().min(1).max(400),
  relaxedAt: z.string().min(1),
});
export type SandboxLockRelaxation = z.infer<typeof sandboxLockRelaxationSchema>;

export const storyLabScenarioVersionSchema = z.strictObject({
  versionId: z.string().min(1).max(160),
  versionNumber: z.number().int().min(1),
  label: z.string().min(1).max(200),
  premise: z.string().min(1).max(2000),
  hypothesisSummary: z.string().max(4000).default(''),
  branchDecisions: z.array(z.string().max(400)).max(12).default([]),
  manuscriptHunks: z.array(unifiedManuscriptHunkSchema).default([]),
  modelOperations: z.array(unifiedModelOperationSchema).default([]),
  speculativeConsequences: z.array(proposalSpeculativeImpactSchema).default([]),
  createdAt: z.string().min(1),
});
export type StoryLabScenarioVersion = z.infer<typeof storyLabScenarioVersionSchema>;

export const storyLabSandboxSchema = z.strictObject({
  id: z.string().min(1).max(160),
  projectId: z.string().min(1).max(160),
  title: z.string().min(1).max(240),
  workflowKind: storyLabWorkflowKindSchema,
  targetSectionId: z.string().max(160).optional(),
  targetEntityIds: z.array(z.string().max(160)).max(12).default([]),
  status: z.enum(['active', 'archived', 'discarded']).default('active'),
  baseRevision: z.number().int().min(1),
  baseSnapshotDigest: z.string().min(1).max(240),
  baseManuscriptVersionId: z.string().min(1).max(160),
  activeVersionId: z.string().min(1).max(160),
  versions: z.array(storyLabScenarioVersionSchema).min(1),
  parentSandboxId: z.string().max(160).optional(),
  relaxedLocks: z.array(sandboxLockRelaxationSchema).default([]),
  lastImpactSummary: z.string().max(1000).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type StoryLabSandbox = z.infer<typeof storyLabSandboxSchema>;

// --- D5: Applied Proposal Receipts for Safe Selective Revert ---

export const appliedProposalReceiptSchema = z.strictObject({
  id: z.string().min(1).max(160),
  proposalId: z.string().min(1).max(160),
  title: z.string().min(1).max(320),
  originOperation: z.string().min(1).max(80),
  baseRevision: z.number().int().min(1),
  appliedAtRevision: z.number().int().min(1),
  appliedAt: z.number().int().nonnegative(),
  patchDigest: z.string().min(1).max(240),
  appliedManuscriptHunks: z.array(unifiedManuscriptHunkSchema).default([]),
  appliedModelOperations: z.array(unifiedModelOperationSchema).default([]),
  inverseManuscriptHunks: z.array(unifiedManuscriptHunkSchema).default([]),
  inverseModelOperations: z.array(unifiedModelOperationSchema).default([]),
  sourceTransferFromProjectId: z.string().max(160).optional(),
  sourceTransferFromProjectName: z.string().max(240).optional(),
  revertedByRevision: z.number().int().min(1).optional(),
  revertedAt: z.number().int().nonnegative().optional(),
});
export type AppliedProposalReceipt = z.infer<typeof appliedProposalReceiptSchema>;

// --- D6: Independent Alternative Project Lineage ---

export const alternativeProjectLineageSchema = z.strictObject({
  parentProjectId: z.string().min(1).max(160),
  parentProjectName: z.string().min(1).max(240),
  parentBaseRevision: z.number().int().min(1),
  parentBaseDigest: z.string().min(1).max(240),
  originSessionId: z.string().max(160).optional(),
  originSandboxId: z.string().max(160).optional(),
  originProposalId: z.string().max(160).optional(),
  appliedPatchSummary: z.string().max(1000).default(''),
  copyPolicy: z.literal('full-independent-clone').default('full-independent-clone'),
  excludedCollections: z.array(z.string().max(120)).max(20).default([]),
  idempotencyKey: z.string().min(1).max(240),
  variantLockPolicyNote: z.string().max(400).default('Copied canonical project locks independently.'),
  /** Maps parentEntityId -> clonedEntityId for stable ancestry matching in Selective Transfer */
  entityIdMap: z.record(z.string(), z.string()).default({}),
  /** Maps parentSectionId -> clonedSectionId for stable ancestry matching in Selective Transfer */
  sectionIdMap: z.record(z.string(), z.string()).default({}),
  createdAt: z.string().min(1),
});
export type AlternativeProjectLineage = z.infer<typeof alternativeProjectLineageSchema>;

// --- D7: Project-Scoped Pinned Story Elements ---

export const pinnedStoryElementSchema = z.strictObject({
  id: z.string().min(1).max(160),
  kind: z.enum(['section', 'entity', 'relationship', 'session', 'sandbox', 'thread']),
  targetId: z.string().min(1).max(160),
  label: z.string().min(1).max(240),
  subtitle: z.string().max(240).optional(),
  pinnedAt: z.string().min(1),
});
export type PinnedStoryElement = z.infer<typeof pinnedStoryElementSchema>;
