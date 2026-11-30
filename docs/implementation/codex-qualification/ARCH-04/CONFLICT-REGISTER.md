# PCC — ARCH-04 Source Reconciliation & Conflict Register (`INT-05`)

- **Workpackage**: `PCC-ARCH-04`
- **Unit**: Gate B — Unit B1 (`INT-05`)
- **Reconciled Baselines**:
  - **Accepted `FQ01`**: `2603d8909838a2d09313e18a9bb430c299508851` (15 code/test/lockfile paths + 5 evidence docs)
  - **Final `APP-01`**: `d464cdb30e41fdbff46be108889745e366b6e865` (17 code/test paths + 4 evidence/assignment docs)
  - **Common Ancestor (`main`)**: `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`

---

## 1. Overlap Summary

Across the 15 non-documentation paths touched by `FQ01` and the 17 non-documentation paths touched by `APP-01`:
- **13 paths** are touched exclusively by `FQ01`.
- **15 paths** are touched exclusively by `APP-01`.
- **2 paths** are touched by both `FQ01` and `APP-01` and required manual hunk-by-hunk semantic reconciliation:
  1. `lib/narrative/qa/storyQaEngine.ts`
  2. `lib/narrative/readerScope.ts`

 Notably, the cumulative reference snapshot `docs/engineering-reference/ARCH-04/snapshots/final/lib/narrative/{qa/storyQaEngine.ts.txt,readerScope.ts.txt}` retained `APP-01`'s pre-`FQ01` type signatures (`response.usage?.inputTokens`, `undoHistory: []`, `a.endOffset`/`a.quote`, `assertion.evidenceExcerpt`, `transferReceipts: []`). Blindly copying `snapshots/final/` for those two files would have regressed `FQ01` strict TypeScript compilation and reader-cutoff anchor validation. Instead, both files were reconciled directly on top of the verified `FQ01` baseline so 100% of `FQ01` and 100% of `APP-01` survive.

---

## 2. Hunk-by-Hunk Conflict Resolution Ledger

### Conflict 1: `lib/narrative/qa/storyQaEngine.ts`

| Hunk / Region | `FQ01` (`2603d890`) Delta | `APP-01` (`d464cdb3`) Delta | Reconciled Gate B Resolution | Verification |
|---|---|---|---|---|
| `buildPermittedQaEvidencePacket` — Step 6 Chronology filtering (`L231–239`) | Unchanged from `d96a80b5` | Skips chronology records belonging to a partially visible Reader cutoff section (`projection.isReaderScoped && projection.state.readerCutoffCharOffset !== null && chrono.sectionId === projection.state.readerCutoffSectionId`) | **Preserved `APP-01` filter** so partial-cutoff scene chronology never leaks into Q&A evidence packets (`CAS-06`) | `tests/appTxxImprovement.test.ts` + `npm run typecheck` |
| `buildPermittedQaEvidencePacket` — `omittedCount` (`L255–260`) | `Math.max(0, candidates.length - selected.length) + projection.hiddenSectionCount` | `Math.max(0, candidates.length - selected.length)` (never adds `projection.hiddenSectionCount`) | **Preserved `APP-01` formula** so `omittedCount` never discloses how many manuscript sections exist beyond the Reader boundary (`CAS-05`) | `tests/appTxxImprovement.test.ts` + `tests/wp04StoryDevQaReview.test.ts` |
| `runLocalStoryQaLookup` — `coverageNote` (`L337`) | `${packet.omittedCount} omitted/out-of-scope.` | `${packet.omittedCount} permitted block(s) left outside this packet.` | **Preserved `APP-01` wording** matching permitted-only packet omission semantics (`CAS-05`) | `tests/appTxxImprovement.test.ts` |
| `executeRemoteStoryQa` — `transitionContextInspectorReportStage` token usage (`L439–443`) | `response.usage?.providerInputTokens ?? response.usage?.actualPromptTokens` (strict `StoryQaAskResponse['usage']` schema) | `response.usage?.inputTokens` (pre-FQ01 stale property name causing `TS2339`) | **Preserved `FQ01` token accounting expression** (`providerInputTokens ?? actualPromptTokens`), eliminating `TS2339` while keeping accurate Context Inspector telemetry | `npm run typecheck` (0 diagnostics) + `tests/fq01QualificationReadiness.test.ts` |

### Conflict 2: `lib/narrative/readerScope.ts`

| Hunk / Region | `FQ01` (`2603d890`) Delta | `APP-01` (`d464cdb3`) Delta | Reconciled Gate B Resolution | Verification |
|---|---|---|---|---|
| Pin & boundary helpers (`L5`, `L30–74`) | Not present | Adds `filterPinnedStoryElementsForReaderScope`, `getPinnedStoryElementDisplayLabel`, and `resetReaderBoundaryForProject` | **Preserved `APP-01` helpers** enforcing kind+target pin matching, generic Reader pin labels, and zero-offset first-section cutoff reset on project switch (`APP-05`, `CAS-01`, `CAS-02`, `CAS-09`) | `tests/appTxxImprovement.test.ts` |
| `buildReaderScopedProjection` — `isWorldTimeFiltered` (`L163–170`) | `!(state.worldTimeFilter === 'sync-to-reader' && !isReaderScoped)` | Adds `partialReaderCutoff` guard: `!(state.worldTimeFilter === 'sync-to-reader' && (!isReaderScoped || partialReaderCutoff))` | **Preserved `APP-01` guard** so hidden partial-cutoff scene chronology is never used as a `sync-to-reader` world-time threshold (`CAS-07`) | `tests/appTxxImprovement.test.ts` |
| `buildReaderScopedProjection` — `withheldStoryBibleNotice` (`L373–376`) | Interpolated `${withheldCount}` and field names `(conflict, themes, setting, continuity)` | Generic notice: `'Author-only Story Bible details are hidden in Reader Perspective.'` | **Preserved `APP-01` generic notice** so Reader mode does not disclose withheld field counts or category names (`CAS-08`) | `tests/appTxxImprovement.test.ts` + `tests/wp04StoryDevQaReview.test.ts` |
| `guardActionUnderReaderScope` (`L454–533`) | Includes `'project-export'` in union type but had no `if (actionKind === 'project-export')` branch and no `'author-workspace-write'` kind | Adds `'author-workspace-write'` and explicit `if (actionKind === 'project-export')` fail-closed branches | **Preserved `APP-01` branches** so author writes and project exports fail closed in Reader mode (`APP-01`, `APP-06`, `CAS-03`, `CAS-10`) | `tests/appTxxImprovement.test.ts` |
| `buildReaderScopedProjectView` — `isAnchorWithinReaderCutoff` (`L556–596`) | Hardens partial-cutoff quote validation when `startOffset`/`endOffset` are missing or present (verifying unique substring position `<= cutoffChar` and range inclusion) | Kept baseline `textAppearsIn(quote.slice(0, 32), cutoffSection.text)` | **Preserved `FQ01` hardened `isAnchorWithinReaderCutoff`** so anchors without offsets or with mismatched quotes cannot leak post-cutoff content in a partially visible cutoff section | `tests/fq01QualificationReadiness.test.ts` + `tests/wp08FinalIntegrationAndRemediation.test.ts` |
| `buildReaderScopedProjectView` — `scopedSnapshot` (`L622–636`) | Kept `originalIdea`, `refinedPrompt`, `freeformNotes`, `decisions` on `project.snapshot` | Clears `{ originalIdea: '', refinedPrompt: '', freeformNotes: '', decisions: [] }` when `projection.isReaderScoped` | **Preserved `APP-01` snapshot scrubbing** so author prompt notes and decisions never leak into Reader-scoped project views (`CAS-08`) | `tests/appTxxImprovement.test.ts` |
| `buildReaderScopedProjectView` — `undoHistory` (`L645`, `L825`) | `undoHistory: { past: [], future: [] }` matching `CreativeProject['undoHistory']` type | `undoHistory: []` (pre-FQ01 invalid array literal causing `TS2322`) | **Preserved `FQ01` `{ past: [], future: [] }`** | `npm run typecheck` (0 diagnostics) |
| `buildReaderScopedProjectView` — `scopedIdeas` patchBlueprint (`L675–681`) | Calls `isAnchorWithinReaderCutoff(ver.patchBlueprint.targetSectionId)` (matching `CreativeIdeaPatchBlueprint` schema which has no `startOffset`/`endOffset`) | Passed nonexistent `ver.patchBlueprint.endOffset` / `startOffset` (causing `TS2339`) | **Preserved `FQ01` call signature** | `npm run typecheck` (0 diagnostics) |
| `buildReaderScopedProjectView` — `scopedChronology` & `scopedRelativeTemporalEdges` (`L706–719`) | Filtered `chronologyRecords` by `permittedSectionIds` only; did not filter `relativeTemporalEdges` | Excludes `partialCutoffSectionId` from `scopedChronology` and filters `scopedRelativeTemporalEdges` to records present in `scopedChronologyRecordIds` | **Preserved `APP-01` partial-cutoff chronology and temporal-edge filtering** (`CAS-06`, `CAS-08`) | `tests/appTxxImprovement.test.ts` |
| `buildReaderScopedProjectView` — `scopedEpistemic`, `scopedClaims`, `scopedIssues`, `transferReceipts` (`L735`, `L779`, `L787`, `L850`) | Uses schema-valid `assertion.evidenceQuote`, `a.end`/`a.start`/`a.excerpt`, and omits non-existent `transferReceipts` property on `NarrativeProjectState` | Used stale pre-FQ01 field names (`evidenceExcerpt`, `endOffset`, `quote`, `transferReceipts: []`) | **Preserved `FQ01` schema-aligned properties** | `npm run typecheck` (0 diagnostics) |
| `buildReaderScopedProjectView` — `scopedPinnedElements` (`L817–821`) | Filtered by `permittedSectionIds.has(pin.targetId) \|\| permittedEntityIds.has(pin.targetId)` (allowing cross-kind ID collisions or unsupported pin kinds) | Calls `filterPinnedStoryElementsForReaderScope(narrative.pinnedElements ?? [], permittedSectionIds, permittedEntityIds)` | **Preserved `APP-01` kind-aware `filterPinnedStoryElementsForReaderScope`** (`APP-05`, `CAS-01`) | `tests/appTxxImprovement.test.ts` |

---

## 3. Non-Overlapping Path Inventory

- **13 `FQ01`-only paths preserved verbatim from `2603d8909838a2d09313e18a9bb430c299508851`**:
  - `package-lock.json`
  - `components/workspace/StoryDevelopmentWorkspace.tsx`
  - `lib/ai/ByokProviderRouter.ts`
  - `lib/narrative/creative/advancedCreativeTools.ts`
  - `lib/narrative/development/storyDevelopmentEngine.ts`
  - `lib/narrative/recovery/fullFidelityRecovery.ts`
  - `lib/narrative/review/analysisRunEngine.ts`
  - `lib/narrative/sample/saltLedgerSample.ts`
  - `lib/narrative/storyLab/storyLabEngine.ts`
  - `server/gemini.ts`
  - `shared/aiNormalize.ts`
  - `tests/fq01QualificationReadiness.test.ts`
  - `tests/wp04StoryDevQaReview.test.ts`
- **15 `APP-01`-only code/test paths integrated from `d464cdb30e41fdbff46be108889745e366b6e865`** (and further hardened in Units B2–B4 where required by `INT-S01–04`):
  - `App.tsx` (further hardened in B2–B4)
  - `components/companion/CompanionPinnedElements.tsx`
  - `components/inspector/ContextualInspector.tsx`
  - `components/inspector/TimelinePanel.tsx`
  - `components/world/DualAxisScrubberBar.tsx`
  - `components/world/DualTrackTimelineV4.tsx`
  - `components/workspace/ContextInspectorModal.tsx`
  - `components/workspace/ManuscriptEditor.tsx`
  - `components/workspace/ProjectHub.tsx`
  - `components/workspace/hub/EncryptedAndR2BackupSection.tsx`
  - `lib/controller/aiTicketCoordinator.ts`
  - `lib/controller/navigationFlush.ts`
  - `lib/controller/projectListSync.ts` (further extended in B2)
  - `lib/controller/useOperationActivity.ts`
  - `tests/appTxxImprovement.test.ts`
