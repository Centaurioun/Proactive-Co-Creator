# PCC-ARCH-03 — Cross-File Architecture Findings & Evidence Register

## 1. Executive Evidence Summary

This investigation audited `App.tsx` and all five architectural clusters (A–E) on the Architect's selective Gemini seed (`b4172ee830f2c8a8fd82c93b0d4c9269ab56b3af`). Because background subagents on this harness do not inherit Mac Connected Folder access, all multi-perspective cluster analyses and the final Evidence/Omission reviews were conducted as **structured multi-perspective self-review** with direct primary-source inspection and executable test/benchmark verification.

### Verified Defects Fixed in This Experiment

| ID | Cluster | File:Line Evidence | Defect | Fix & Proof |
|---|---|---|---|---|
| **ARCH03-01** | A | `App.tsx:160` | Unused `Relationship` import from selective seed extraction caused `npm run lint` to fail (exit 1). | Removed unused import; `npm run lint` now exits 0 (0 errors, 0 warnings). |
| **ARCH03-02 (GAPP-A01)** | A, E | `App.tsx:2351`, `WorldCanvasHost.tsx:96-97`, `BeliefGraph.tsx:169,230`, `RelationshipTableView.tsx:98,172`, `EgoMapView.tsx:93` | Raw `snapshot.originalIdea` (`currentPrompt`) and unfiltered `consistencyIssues` were passed into `WorldCanvasHost` → `BeliefGraph`, leaking hidden issue counts/warnings in Table/Ego views under Reader mode. Also `App.tsx:856` computed a redundant `consistencyIssues` memo. | Wired `displayedConsistencyIssues` to `WorldCanvasHost`; gated `currentPrompt` and `consistencyIssues` in `WorldCanvasHost` when `readerProjection.isReaderScoped`; removed dead `consistencyIssues` memo in `App.tsx`. Verified via RED→GREEN test in `tests/arch03Refinement.test.ts`. |
| **ARCH03-03 (GAPP-A01 / E)** | E | `EpistemicMatrixWorkspaceV5.tsx:161-168` | Reader Boundary banner rendered exact `{matrix.hiddenAssertionsCount}` count (`2 post-cutoff assertion(s)`), contradicting APP-01's no-hidden-count Reader policy. | Replaced numeric count with generic non-numeric concealment notice while preserving `data-testid="epistemic-hidden-count"`. Verified via SSR test. |
| **ARCH03-04 (GAPP-A10)** | A | `App.tsx:1622-1748`, `lib/workspacePreference.ts` | `validateResumeBreadcrumbAgainstProject` checked the full `activeProject`, ignoring `readerProjection`. `Header` and `ResumeWorkBanner` displayed forbidden future chapter titles and allowed navigating to out-of-scope sections/entities/modes in Reader mode. | Added zero-import pure helper `scopeResumeBreadcrumbForReader` in `lib/workspacePreference.ts`; suppressed forbidden modes/targets and scrubbed raw author labels in Reader mode; skipped writing author breadcrumbs in Reader mode; re-validated against live `readerPerspectiveRef.current` inside `onResume`. Verified via unit + SSR tests with Author negative control. |
| **ARCH03-05 (GAPP-A08)** | A, C | `lib/workspace/projectExports.ts:171-225`, `App.tsx:1012-1028,1762,2031` | `createProjectExportHandlers` had no sync/async authorization or project-origin check across dynamic `import(...)` awaits; `StorageAlertBanner.onExportBackupJson` and `NarrativeReview.exportReport` bypassed `guardProjectExport`. | Added `canExport` and `onBlocked` checks synchronously on entry and asynchronously before every download in `createProjectExportHandlers`; wired live ref-backed origin/perspective guard in `App.tsx` (without violating `react-hooks/refs`); wrapped `StorageAlertBanner` and `NarrativeReview` exports in `guardProjectExport`. Verified via sync + delayed-async race test. |
| **ARCH03-06 (GAPP-A06)** | A | `App.tsx:2002,2398,2598,2640,3075,3212`, `CommandPaletteModal.tsx:82-215` | `ReviewDiffModal` lacked `!readerProjection.isReaderScoped` gating and received unfiltered `consistencyIssues`; `CommandPaletteModal` exposed author-only commands (`Projects`, `Context Inspector`, `E3`, `Multiverse`, `Alternative Compare`) in Reader mode; `WorkspaceBottomBar` actions, companion dropdown options, and `original-reference` `Pin` button were unguarded; Studio navigation did not check `handleSaveCreativeData` return value. | Gated `ReviewDiffModal`, `WorkspaceBottomBar`, `CommandPaletteModal` items & callbacks, `WorldCanvasHost` mutation callbacks, companion options/Pin button, and Studio save-before-navigate. Verified via SSR + negative control tests. |

## 2. Five-Cluster Architectural Inventory & Temporal Coupling Analysis

| Cluster | Audited Files (Actual LOC / Imports / React Hooks at Baseline) | Architectural Assessment & Coupling Disposition |
|---|---|---|
| **A — Composition / Navigation** | `App.tsx` (3247 / 65 / 137), `WorkspaceNavBar.tsx` (233 / 2 / 0), `WorldCanvasHost.tsx` (179 / 12 / 0), `projectExports.ts` (233 / 5 / 0), `ContextualInspector.tsx` (303 / 13 / 11), `ContextInspectorModal.tsx` (549 / 7 / 15), `NarrativeSearchModal.tsx` (592 / 11 / 22), `navigationFlush.ts` (149 / 1 / 0), `projectListSync.ts` (185 / 4 / 0), `workspacePreference.ts` (573 / 0 / 0) | `WorkspaceNavBar`, `WorldCanvasHost`, and `projectExports` are valid narrow seams. Unadopted Gemini `CompanionHost` (546 LOC, ~16 view inputs, 25 commands) and `WorkspaceModalHost` (235 LOC, ~20 view inputs, 28 commands) remain **REJECTED/DEFERRED**: they trade root JSX length for wide setter bags and high rebase conflict risk against INT-05–08. `ContextInspectorModal`/`NarrativeSearchModal` 100% historical coupling is justified co-evolution around `readerProjection` and citation contracts, not a defect. |
| **B — Persistence & Transactions** | `projectController.ts` (450 / 8 / 0), `storageEngine.ts` (636 / 12 / 0), `useProjectPersistence.ts` (232 / 6 / 10), `useDurableWorkspaceActions.ts` (818 / 15 / 11), `historyEngine.ts` (535 / 4 / 0), `storageLifecycle.test.ts` (1607 / 12 / 0) | **Read-only audit only (INT / FQ02 ownership respected).** Confirmed CAS (`expectedPersistedRevision`), serialized save queue, save-epoch registry, and `computeSnapshotDigest`. Confirmed inherited `GAPP-A02` (INT-S01), `GAPP-A03` (INT-S02 optimistic metadata publish before durable flush in `App.tsx:1084,1135`), `GAPP-A04` (INT-S04 nested `navigateWithFlush` in `ProjectHub.onOpenProject`), and `SD-D01` (FQ02). Historical coupling (`projectController`/`storageEngine` 81%, `historyEngine`/`projectController` 66%) reflects tight transactional cohesion, not accidental debt. |
| **C — Editor / Import / Review** | `ManuscriptEditor.tsx` (653 / 23 / 21), `useManuscriptDraftSave.ts` (221), `ImportWorkflow.tsx` (1202 / 18 / 61), `NarrativeReview.tsx` (698 / 22 / 35) | IME composition safety (`isComposingRef`, `shouldBlockActionDuringComposition`), hidden-editor persistence, guarded remount key (`${activeProject.id}:${isReaderScoped}`), and per-action `AbortController` are solid. Fixed unguarded `NarrativeReview.exportReport` at App boundary. `ImportWorkflow` (1202 LOC, 61 hooks) is a deferred post-INT modularization candidate (split file-intake/preview from checkpointed extraction runner) once browser E2E is unblocked. |
| **D — Provider / AI / Schema** | `narrativeAiService.ts` (1344 / 8 / 0), `AiConnectionsPanel.tsx` (893 / 14 / 27), `apiClient.ts` (611 / 6 / 0), `routes.ts` (546 / 23 / 0), `providerHubRoutes.ts` (408 / 11 / 0), `aiService.ts` (752 / 10 / 0), `narrativeAiSchemas.ts` (815 / 1 / 0), `narrativeSchemas.ts` (273 / 6 / 0), `extractionService.ts` (255 / 9 / 0) | **Read-only audit only (FQ03/FQ07 boundary respected).** Loopback guards (`requireLoopback`, `requireLoopbackOAuthCallback`), `attachRequestAbortSignal`, budget checks (`evaluateOperationBudget`, `maxAttemptsWithinOperationBudget`), and JSON-escaped `encodeNarrativeSourceData` are intact. Identified non-urgent duplication: `createCombinedSignal` is duplicated between `server/aiService.ts:52` and `server/narrative/narrativeAiService.ts:418` — recommended for shared `server/providers/abortSignal.ts` during FQ03/FQ07. |
| **E — Graph / Reader / Rendering** | `BeliefGraph.tsx` (280 / 12 / 19), `readerScope.ts` (853 / 8 / 0), `storyQaEngine.ts` (471 / 7 / 0), `alternativeProjectEngine.ts` (1074 / 13 / 0), `MindMapWorkspaceV1`–`ThreadsPromisesWorkspaceV6` | Closed `GAPP-A01` in `WorldCanvasHost`/`BeliefGraph` and exact hidden count in `EpistemicMatrixWorkspaceV5`. Verified `MindMapWorkspaceV1`, `CausalityWorkspaceV3`, `DualTrackTimelineV4`, `ThreadsPromisesWorkspaceV6` filter via `allowedEntityIds`/`allowedSectionIds` and `readOnly`. Cycle 5 synthetic benchmarks up to 100k words show sub-millisecond projection and diff timings (no speculative memoization needed). |

## 3. GAPP-A01–10 & CAS-01–15 Crosswalk

| ID | Disposition | Evidence / Owner |
|---|---|---|
| **GAPP-A01** | **FIXED** (World/Graph/Epistemic) | `App.tsx`, `WorldCanvasHost.tsx`, `EpistemicMatrixWorkspaceV5.tsx`, `tests/arch03Refinement.test.ts` |
| **GAPP-A02** | **RETAINED (INT-S01 owned)** | Read-only traced; do not duplicate integration engineer's late E3 ack fix. |
| **GAPP-A03** | **RETAINED (INT-S02 owned)** | Read-only traced (`App.tsx:1084,1135`); do not duplicate durable metadata fix. |
| **GAPP-A04** | **RETAINED (INT-S04 owned)** | Read-only traced (`ProjectHub.onOpenProject` nested `navigateWithFlush`); rebind after INT. |
| **GAPP-A05** | **VERIFIED PASS** | `tests/architectureSeed.test.ts` passes independently varying Author/Reader × Calm/Deep. |
| **GAPP-A06** | **FIXED (Scoped Surfaces)** | Added populated `WorldCanvasHost` & `CommandPaletteModal` Reader/Author negative controls; gated `ReviewDiffModal`. |
| **GAPP-A07** | **DEFERRED / REJECTED** | Unadopted `CompanionHost`/`WorkspaceModalHost` rejected due to broad setter bags & INT conflict risk. |
| **GAPP-A08** | **FIXED** | `lib/workspace/projectExports.ts` (`canExport`/`onBlocked` sync+async) + `App.tsx` export guards + test. |
| **GAPP-A09** | **NOT A DEFECT (Measured)** | 100k-word `compareProjectsLocally` measured at **0.092ms p50**; speculative memoization rejected. |
| **GAPP-A10** | **FIXED** | `scopeResumeBreadcrumbForReader` in `lib/workspacePreference.ts` + `App.tsx` + RED→GREEN test. |
| **CAS-01–15 / AAR-01–07** | **PRESERVED** | All 17 `tests/appTxxImprovement.test.ts` cases remain green; no accepted invariant weakened. |
| **SD-D01–08** | **PRESERVED (FQ02/FQ03)** | Untouched; not closed by this experiment. |

## 4. Before / After Metrics & Cycle 5 Measured Performance

### Structural Metrics

| File | Baseline LOC / Imports / Hooks | Final LOC / Imports / Hooks | Delta |
|---|---:|---:|---|
| `App.tsx` | 3,247 / 65 / 137 | 3,313 / 65 / 142 | +66 LOC (net Reader/export/nav guards; 0 lint errors vs 1 baseline error; removed dead `consistencyIssues` memo) |
| `components/world/WorldCanvasHost.tsx` | 179 / 12 / 0 | 179 / 12 / 0 | 0 LOC (scoped `currentPrompt` & `consistencyIssues`) |
| `components/world/EpistemicMatrixWorkspaceV5.tsx` | 375 / 5 / 12 | 375 / 5 / 12 | 0 LOC (removed numeric hidden count leak) |
| `components/workspace/CommandPaletteModal.tsx` | 369 / 5 / 6 | 405 / 5 / 6 | +36 LOC (Reader command filtering) |
| `lib/workspacePreference.ts` | 573 / 0 / 0 | 627 / 0 / 0 | +54 LOC (pure zero-import `scopeResumeBreadcrumbForReader`) |
| `lib/workspace/projectExports.ts` | 233 / 5 / 0 | 280 / 5 / 0 | +47 LOC (sync+async `canExport`/`onBlocked` guards) |
| `tests/arch03Refinement.test.ts` | — | 351 / 16 / 0 | +351 LOC (6 new RED→GREEN tests) |

### Cycle 5 Synthetic Performance Benchmarks (Node v26.12.1, Apple Silicon, 5 warmups, n=30 / n=15)

| Operation | Small (2k w, 5ch, 10e) p50 / p95 | Medium (25k w, 25ch, 50e) p50 / p95 | Large (100k w, 50ch, 120e) p50 / p95 |
|---|---:|---:|---:|
| `buildReaderScopedProjection` | 0.009 ms / 0.016 ms | 0.087 ms / 0.222 ms | 0.179 ms / 0.325 ms |
| `buildReaderScopedProjectView` | 0.004 ms / 0.009 ms | 0.004 ms / 0.013 ms | 0.004 ms / 0.004 ms |
| `scopeResumeBreadcrumbForReader` | 0.000 ms / 0.001 ms | 0.000 ms / 0.000 ms | 0.000 ms / 0.000 ms |
| `compareProjectsLocally` | 0.010 ms / 0.020 ms | 0.042 ms / 0.071 ms | 0.092 ms / 0.102 ms |

*Note: These are isolated Node microbenchmarks of pure domain projections, NOT browser DOM render or Vite production bundle measurements (both remain BLOCKED by missing `lightningcss.darwin-arm64.node`).*
