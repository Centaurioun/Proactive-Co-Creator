import { z } from 'zod';

/**
 * PCC-EV-WP04 — Narrative Intelligence, Temporal/Epistemic Metadata,
 * V1–V6 Visualizations, Reader Perspective, Q&A History, Checkpointed Analysis Runs,
 * and Story Development Sessions.
 */

const nonEmptyId = z.string().min(1);
const nonNegInt = z.number().int().min(0);

export const intelligenceEpistemicKindSchema = z.enum([
  'explicit',
  'interpretation',
  'belief',
  'reported',
  'ambiguous',
  'user-authored',
  'confirmed-fact',
  'hypothesis',
]);
export type IntelligenceEpistemicKind = z.infer<typeof intelligenceEpistemicKindSchema>;

export const sourceSpanRefSchema = z.strictObject({
  sectionId: nonEmptyId,
  startOffset: nonNegInt.optional(),
  endOffset: nonNegInt.optional(),
  excerpt: z.string().max(1_000).optional(),
  sourceId: z.string().optional(),
});
export type SourceSpanRef = z.infer<typeof sourceSpanRefSchema>;

// ---------------------------------------------------------------------------
// 1. Temporal Foundation (Presentation Order vs Story World Time)
// ---------------------------------------------------------------------------

export const WORLD_TIME_KINDS = [
  'absolute',
  'interval',
  'relative',
  'uncertain',
  'unknown',
] as const;
export const worldTimeKindSchema = z.enum(WORLD_TIME_KINDS);
export type WorldTimeKind = z.infer<typeof worldTimeKindSchema>;

export const WORLD_TIME_PRECISIONS = [
  'exact',
  'day',
  'month',
  'year',
  'season',
  'era',
  'relative',
  'unknown',
] as const;
export const worldTimePrecisionSchema = z.enum(WORLD_TIME_PRECISIONS);
export type WorldTimePrecision = z.infer<typeof worldTimePrecisionSchema>;

export const sceneChronologyRecordSchema = z.strictObject({
  id: nonEmptyId,
  sectionId: nonEmptyId,
  eventLabel: z.string().max(240).optional(),
  worldTimeKind: worldTimeKindSchema.default('unknown'),
  isoStart: z.string().max(64).optional(),
  isoEnd: z.string().max(64).optional(),
  displayLabel: z.string().max(300).default(''),
  calendar: z.string().max(80).optional(),
  precision: worldTimePrecisionSchema.default('unknown'),
  timezone: z.string().max(64).optional(),
  isFlashback: z.boolean().default(false),
  isFlashforward: z.boolean().default(false),
  epistemicKind: intelligenceEpistemicKindSchema.default('user-authored'),
  provenance: z.enum(['authored', 'imported', 'date-helper', 'derived']).default('authored'),
  confirmedByAuthor: z.boolean().default(false),
  sourceAnchors: z.array(sourceSpanRefSchema).default([]),
  notes: z.string().max(1_000).optional(),
  updatedAt: z.string().min(1),
});
export type SceneChronologyRecord = z.infer<typeof sceneChronologyRecordSchema>;

export const relativeTemporalEdgeSchema = z.strictObject({
  id: nonEmptyId,
  sourceRecordId: nonEmptyId,
  targetRecordId: nonEmptyId,
  relation: z.enum(['before', 'after', 'simultaneous', 'during']),
  evidence: z.string().max(600).default(''),
  epistemicKind: intelligenceEpistemicKindSchema.default('user-authored'),
  confirmedByAuthor: z.boolean().default(false),
  updatedAt: z.string().min(1),
});
export type RelativeTemporalEdge = z.infer<typeof relativeTemporalEdgeSchema>;

// ---------------------------------------------------------------------------
// 2. Explicit Causality / Dependency Graph (V3)
// ---------------------------------------------------------------------------

export const explicitCausalEdgeSchema = z.strictObject({
  id: nonEmptyId,
  causeId: nonEmptyId,
  causeLabel: z.string().min(1).max(240),
  effectId: nonEmptyId,
  effectLabel: z.string().min(1).max(240),
  relationKind: z.enum(['causes', 'enables', 'blocks', 'motivates', 'hypothesis']).default('causes'),
  epistemicKind: z.enum(['confirmed-fact', 'explicit', 'hypothesis', 'interpretation', 'reported']).default('hypothesis'),
  evidenceQuote: z.string().max(600).optional(),
  sectionId: z.string().optional(),
  confirmedByAuthor: z.boolean().default(false),
  updatedAt: z.string().min(1),
});
export type ExplicitCausalEdge = z.infer<typeof explicitCausalEdgeSchema>;

// ---------------------------------------------------------------------------
// 3. Epistemic Knowledge & Belief Matrix (V5)
// ---------------------------------------------------------------------------

export const EPISTEMIC_KNOWLEDGE_STATES = [
  'knows',
  'suspects',
  'believes',
  'reported',
  'explicit-nonknowledge',
  'unrecorded',
] as const;
export const epistemicKnowledgeStateSchema = z.enum(EPISTEMIC_KNOWLEDGE_STATES);
export type EpistemicKnowledgeState = z.infer<typeof epistemicKnowledgeStateSchema>;

export const epistemicStateAssertionSchema = z.strictObject({
  id: nonEmptyId,
  holderId: nonEmptyId, // entityId or 'reader'
  holderName: z.string().min(1).max(180),
  claimKey: nonEmptyId,
  claimLabel: z.string().min(1).max(240),
  claimText: z.string().min(1).max(800),
  state: epistemicKnowledgeStateSchema,
  asOfPresentationOrder: nonNegInt.optional(),
  asOfSectionId: z.string().optional(),
  asOfCharOffset: nonNegInt.optional(),
  asOfWorldTime: z.string().max(120).optional(),
  contradictsCanonClaimId: z.string().optional(),
  evidenceQuote: z.string().max(600).optional(),
  sectionId: z.string().optional(),
  confirmedByAuthor: z.boolean().default(false),
  updatedAt: z.string().min(1),
});
export type EpistemicStateAssertion = z.infer<typeof epistemicStateAssertionSchema>;

// ---------------------------------------------------------------------------
// 4. Narrative Threads, Promises, Themes, Motifs & Character Goals (V6)
// ---------------------------------------------------------------------------

export const narrativeThreadRecordSchema = z.strictObject({
  id: nonEmptyId,
  kind: z.enum(['promise', 'thread', 'theme', 'motif', 'goal']).default('promise'),
  title: z.string().min(1).max(240),
  description: z.string().max(1_200).default(''),
  status: z.enum([
    'open',
    'escalated',
    'paid-off',
    'resolved',
    'abandoned',
    'deliberate-mystery',
  ]).default('open'),
  characterEntityId: z.string().optional(),
  tensionNotes: z.string().max(600).optional(),
  setupAnchors: z.array(sourceSpanRefSchema).default([]),
  reminderAnchors: z.array(sourceSpanRefSchema).default([]),
  payoffAnchors: z.array(sourceSpanRefSchema).default([]),
  updatedAt: z.string().min(1),
});
export type NarrativeThreadRecord = z.infer<typeof narrativeThreadRecordSchema>;

// ---------------------------------------------------------------------------
// 5. Spatial Associative Mind Map State (V1)
// ---------------------------------------------------------------------------

export const mindMapNodeRecordSchema = z.strictObject({
  id: nonEmptyId,
  label: z.string().min(1).max(240),
  nodeKind: z.enum(['root', 'theme', 'plot', 'character', 'setting', 'rule', 'idea', 'note']).default('idea'),
  parentId: z.string().optional(),
  linkedEntityId: z.string().optional(),
  linkedSectionId: z.string().optional(),
  linkedStoryField: z.string().optional(),
  epistemicStatus: z.enum(['accepted', 'exploratory']).default('exploratory'),
  note: z.string().max(800).default(''),
  x: z.number().optional(),
  y: z.number().optional(),
  collapsed: z.boolean().default(false),
  updatedAt: z.string().min(1),
});
export type MindMapNodeRecord = z.infer<typeof mindMapNodeRecordSchema>;

export const mindMapEdgeRecordSchema = z.strictObject({
  id: nonEmptyId,
  sourceNodeId: nonEmptyId,
  targetNodeId: nonEmptyId,
  label: z.string().max(160).default('associates with'),
  epistemicStatus: z.enum(['accepted', 'exploratory']).default('exploratory'),
});
export type MindMapEdgeRecord = z.infer<typeof mindMapEdgeRecordSchema>;

export const mindMapStateSchema = z.strictObject({
  customNodes: z.array(mindMapNodeRecordSchema).default([]),
  customEdges: z.array(mindMapEdgeRecordSchema).default([]),
  collapsedBranchIds: z.array(nonEmptyId).default([]),
  positionsByNodeId: z.record(z.string(), z.strictObject({ x: z.number(), y: z.number() })).default({}),
  updatedAt: z.string().optional(),
});
export type MindMapState = z.infer<typeof mindMapStateSchema>;

// ---------------------------------------------------------------------------
// 6. Story Q&A Persistent Grounded History (C5)
// ---------------------------------------------------------------------------

export const qaVerifiedClaimSchema = z.strictObject({
  statement: z.string().min(1).max(1_200),
  supportingSourceIds: z.array(z.string()).default([]),
  unverifiedSourceIds: z.array(z.string()).default([]),
  epistemicStatus: z.enum([
    'grounded-fact',
    'reported-or-belief',
    'inferred',
    'unverified',
    'absence-of-evidence',
  ]),
  uncertaintyNote: z.string().max(400).optional(),
});
export type QaVerifiedClaim = z.infer<typeof qaVerifiedClaimSchema>;

export const qaEvidencePacketItemSchema = z.strictObject({
  sourceId: nonEmptyId,
  sourceKind: z.enum(['manuscript-section', 'entity', 'relationship', 'story-bible', 'chronology', 'memory-chunk']),
  label: z.string().min(1).max(240),
  sectionId: z.string().optional(),
  startOffset: nonNegInt.optional(),
  endOffset: nonNegInt.optional(),
  excerpt: z.string().max(1_600),
  sectionDigest: z.string().optional(),
});
export type QaEvidencePacketItem = z.infer<typeof qaEvidencePacketItemSchema>;

export const qaHistoryEntrySchema = z.strictObject({
  id: nonEmptyId,
  projectId: nonEmptyId,
  question: z.string().min(1).max(1_500),
  mode: z.enum(['local', 'ai']),
  scopeKind: z.enum(['project', 'scene', 'entity', 'selection']),
  scopeTargetId: z.string().optional(),
  scopeLabel: z.string().max(240),
  readerCutoffOrder: nonNegInt.nullable().default(null),
  readerCutoffCharOffset: nonNegInt.nullable().default(null),
  worldTimeFilter: z.string().nullable().default(null),
  baseRevision: nonNegInt,
  answerSummary: z.string(),
  claims: z.array(qaVerifiedClaimSchema).default([]),
  openGaps: z.array(z.string().max(500)).default([]),
  conflictingAccounts: z.array(z.string().max(500)).default([]),
  coverageNote: z.string().max(600),
  omittedCount: nonNegInt.default(0),
  providerLabel: z.string().max(160).default('Local Canon Index'),
  evidencePacket: z.array(qaEvidencePacketItemSchema).default([]),
  suggestedStudioDirection: z.string().max(600).default(''),
  errorMessage: z.string().max(600).optional(),
  createdAt: z.string().min(1),
});
export type QaHistoryEntry = z.infer<typeof qaHistoryEntrySchema>;

// ---------------------------------------------------------------------------
// 7. Complete-Scope Checkpointed Analysis Runs (C6)
// ---------------------------------------------------------------------------

export const analysisSegmentCheckpointSchema = z.strictObject({
  segmentIndex: nonNegInt,
  sectionIds: z.array(nonEmptyId),
  sectionTitles: z.array(z.string()),
  attemptKey: nonEmptyId,
  attemptCount: nonNegInt.default(0),
  status: z.enum(['pending', 'running', 'completed', 'failed', 'cancelled']).default('pending'),
  inputChars: nonNegInt.default(0),
  estimatedTokens: nonNegInt.default(0),
  findingsCount: nonNegInt.default(0),
  findingIds: z.array(z.string()).default([]),
  errorMessage: z.string().max(600).optional(),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
});
export type AnalysisSegmentCheckpoint = z.infer<typeof analysisSegmentCheckpointSchema>;

export const analysisRunCheckpointSchema = z.strictObject({
  id: nonEmptyId,
  projectId: nonEmptyId,
  mode: z.enum(['diagnostics', 'sync']),
  scope: z.enum(['full', 'changed', 'scene', 'entity']),
  scopeTargetId: z.string().optional(),
  syncDirection: z.enum(['manuscript-to-model', 'model-to-manuscript']).optional(),
  baseRevision: nonNegInt,
  baselineRevision: nonNegInt.nullable().default(null),
  executionMode: z.enum(['manual-step', 'bounded-batch']).default('manual-step'),
  status: z.enum(['planned', 'in-progress', 'paused', 'completed', 'partial-failure', 'stale']).default('planned'),
  providerLabel: z.string().max(160),
  maxCallsBudget: z.number().int().min(1).max(20).default(1),
  maxTokensBudget: z.number().int().min(500).max(40_000).default(12_000),
  callsExecuted: nonNegInt.default(0),
  tokensEstimatedTotal: nonNegInt.default(0),
  segments: z.array(analysisSegmentCheckpointSchema).default([]),
  reconciliationSummary: z.string().max(2_000).optional(),
  crossSegmentLinks: z.array(z.string().max(400)).default([]),
  uncoveredNotes: z.array(z.string().max(400)).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type AnalysisRunCheckpoint = z.infer<typeof analysisRunCheckpointSchema>;

// ---------------------------------------------------------------------------
// 8. Story Development Sessions & Versioned Development Outputs (C1)
// ---------------------------------------------------------------------------

export const DEVELOPMENT_LENS_FAMILIES = [
  'expand-continue',
  'character-depth',
  'scene-dialogue',
  'pacing-structure',
  'voice-tighten',
] as const;
export const developmentLensFamilySchema = z.enum(DEVELOPMENT_LENS_FAMILIES);
export type DevelopmentLensFamily = z.infer<typeof developmentLensFamilySchema>;

export const developmentPreservationPolicySchema = z.strictObject({
  preservePlotBeats: z.boolean().default(true),
  preserveCharacterMotives: z.boolean().default(true),
  preserveEnding: z.boolean().default(true),
  preserveTimeline: z.boolean().default(true),
  preserveRelationships: z.boolean().default(true),
  preservePov: z.boolean().default(true),
  preserveVoice: z.boolean().default(true),
  preserveGenreTone: z.boolean().default(true),
  preserveWorldRules: z.boolean().default(true),
  allowNewSubplots: z.boolean().default(false),
  allowReorderEvents: z.boolean().default(false),
  targetLengthRange: z.enum(['tighter', 'match', 'moderate-expansion', 'full-expansion', 'custom']).default('match'),
  targetWordCount: nonNegInt.optional(),
  customConstraints: z.array(z.string().max(400)).default([]),
});
export type DevelopmentPreservationPolicy = z.infer<typeof developmentPreservationPolicySchema>;

export const developmentOperationHunkSchema = z.strictObject({
  id: nonEmptyId,
  kind: z.enum(['replace', 'insert', 'delete', 'model']),
  sectionId: z.string().optional(),
  sectionTitle: z.string().optional(),
  startOffset: nonNegInt.optional(),
  endOffset: nonNegInt.optional(),
  beforeText: z.string().default(''),
  afterText: z.string().default(''),
  rationale: z.string().max(600).default(''),
  targetEntityId: z.string().optional(),
  targetEntityName: z.string().optional(),
  validatedAgainstSectionDigest: z.string().optional(),
  compatible: z.boolean().default(true),
  incompatibilityReason: z.string().max(400).optional(),
  selected: z.boolean().default(true),
});
export type DevelopmentOperationHunk = z.infer<typeof developmentOperationHunkSchema>;

export const wholeStoryExpansionSegmentPlanSchema = z.strictObject({
  segmentIndex: nonNegInt,
  title: z.string().min(1).max(240),
  sectionIds: z.array(nonEmptyId).default([]),
  beatOutline: z.string().max(800).default(''),
  targetWordCount: nonNegInt.default(600),
  actualWordCount: nonNegInt.default(0),
  status: z.enum(['planned', 'drafted', 'applied']).default('planned'),
  draftText: z.string().default(''),
});
export type WholeStoryExpansionSegmentPlan = z.infer<typeof wholeStoryExpansionSegmentPlanSchema>;

export const storyDevelopmentVersionSchema = z.strictObject({
  versionId: nonEmptyId,
  versionNumber: z.number().int().min(1),
  lensFamily: developmentLensFamilySchema,
  subAction: nonEmptyId,
  executionKind: z.enum(['ai', 'local-guidance']),
  providerLabel: z.string().max(160),
  beforeSnapshotExcerpt: z.string().max(4_000).default(''),
  craftAdvice: z.string().max(4_000).default(''),
  hypotheses: z.array(z.string().max(500)).default([]),
  sceneOutline: z.string().max(4_000).default(''),
  proposedProse: z.string().max(24_000).default(''),
  assumptions: z.array(z.string().max(400)).default([]),
  operations: z.array(developmentOperationHunkSchema).default([]),
  coverageNote: z.string().max(600).default(''),
  sourceRefs: z.array(z.object({
    sourceId: nonEmptyId,
    label: z.string().max(240),
    excerpt: z.string().max(1_000),
  })).default([]),
  editedByAuthor: z.boolean().default(false),
  stagedProposalId: z.string().optional(),
  createdAt: z.string().min(1),
});
export type StoryDevelopmentVersion = z.infer<typeof storyDevelopmentVersionSchema>;

export const storyDevelopmentSessionSchema = z.strictObject({
  id: nonEmptyId,
  projectId: nonEmptyId,
  title: z.string().min(1).max(240),
  lensFamily: developmentLensFamilySchema,
  subAction: nonEmptyId,
  scopeKind: z.enum(['passage', 'scene', 'chapter', 'multi-scene', 'multi-chapter', 'entity', 'whole-story']),
  sectionIds: z.array(nonEmptyId).default([]),
  chapterId: z.string().optional(),
  chapterIds: z.array(nonEmptyId).default([]),
  entityId: z.string().optional(),
  passageStartOffset: nonNegInt.optional(),
  passageEndOffset: nonNegInt.optional(),
  passageExcerpt: z.string().max(8_000).optional(),
  sectionDigest: z.string().optional(),
  baseRevision: nonNegInt,
  customInstruction: z.string().max(2_000).default(''),
  preservationPolicy: developmentPreservationPolicySchema,
  wholeStoryPlan: z.array(wholeStoryExpansionSegmentPlanSchema).default([]),
  versions: z.array(storyDevelopmentVersionSchema).default([]),
  activeVersionId: z.string().optional(),
  lastError: z.string().max(600).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type StoryDevelopmentSession = z.infer<typeof storyDevelopmentSessionSchema>;

// ---------------------------------------------------------------------------
// 9. Deliberate Writing Motifs (C7)
// ---------------------------------------------------------------------------

export const writingMotifRecordSchema = z.strictObject({
  id: nonEmptyId,
  phrase: z.string().min(1).max(160),
  sectionId: z.string().optional(),
  note: z.string().max(400).default('Deliberate motif'),
  createdAt: z.string().min(1),
});
export type WritingMotifRecord = z.infer<typeof writingMotifRecordSchema>;
