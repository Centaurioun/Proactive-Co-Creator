# PCC-ARCH-03 — Implementation Plan & Six-Cycle Refinement Ledger

> **Status:** Experimental architecture refinement plan on isolated local branch `experiment/gemini-hotspot-refinement` (cut from pinned delivery HEAD `b4172ee830f2c8a8fd82c93b0d4c9269ab56b3af`).
> **Not authorized for merge, push, deploy, FQ02/FQ03 implementation, or INT-05–08 duplication.**

## Goal

Conduct an independent, evidence-backed cross-file architectural investigation of `App.tsx` and all five hotspot clusters (A–E), challenge prior Codex/Gemini/Architect assumptions across Six-Cycle Iterative Refinement, and implement bounded, TDD-verified improvements that close confirmed Reader Perspective, export-authorization, navigation-state, and seed-lint defects without duplicating ongoing INT-05–08 or FQ02/FQ03 work.

## Architecture & Global Constraints

- **Single Canonical Authority:** Preserve `App.tsx` as the single active-project/undo composition root and IndexedDB/CAS durable persistence owner. No competing global store, mega-controller, or wholesale rewrite.
- **No INT / FQ02 / FQ03 Duplication:** Keep `GAPP-A02` (INT-S01), `GAPP-A03` (INT-S02), `GAPP-A04` (INT-S04), `SD-D01` (FQ02), and provider/schema refactors (FQ03/FQ07) strictly read-only and documented for post-integration adoption.
- **Zero Manifest/Lockfile Changes:** Keep `package.json` and `package-lock.json` untouched; install via `npx npm@10.9.4 ci` to work around the inherited npm 11 optional-dependency lock validation failure.
- **Test-First Discipline:** Every production fix follows RED → GREEN TDD in flat `tests/*.test.ts` files while keeping all existing static and behavioral contracts passing.
- **Honest Harness Disclosure:** Background subagents on this host do not inherit Mac Connected Folder access; all multi-perspective analyses and final Evidence/Omission reviews are executed as structured multi-perspective self-review and explicitly labeled as such.

## Cluster-by-Cluster Alternative Selection (Cycle 2)

| Cluster | Alternatives Considered | Selected Approach | Rationale |
|---|---|---|---|
| **A — Composition / Navigation** | (1) Keep seed as-is; (2) Adopt unadopted Gemini `CompanionHost` (546 LOC) & `WorkspaceModalHost` (235 LOC); (3) Bounded hardening + pure leaf helpers | **Option 3 (Bounded hardening + pure leaf helpers)** | Fixes confirmed `App.tsx:160` lint error, GAPP-A08 delayed export auth, GAPP-A10 Reader resume breadcrumb leak, GAPP-A06 Reader modal/palette leaks, and unguarded Studio navigation without introducing 25–28 callback setter bags or INT merge conflicts. |
| **B — Persistence / Transactions** | (1) Rewrite optimistic metadata saves; (2) Read-only audit & boundary map | **Option 2 (Read-only audit)** | Directly overlaps ongoing INT-S01–S04 and FQ02/SD-D01 ownership. Document exact `file:line` traces and handoff contracts instead of racing the integration owner. |
| **C — Editor / Import / Review** | (1) Split `ImportWorkflow` (1202 LOC) / `NarrativeReview` (698 LOC); (2) Guard unguarded `NarrativeReview.exportReport` at App boundary & preserve IME/editor lifecycle | **Option 2 (Boundary guard + preserve lifecycle)** | IME composition gating (`isComposingRef`), hidden-editor persistence, guarded remount key, and per-action `AbortController` are sound; splitting `ImportWorkflow` now adds high churn without an observed defect. |
| **D — Provider / AI / Schema** | (1) Consolidate `aiService`/`narrativeAiService` & schemas; (2) Read-only audit & FQ03/FQ07 map | **Option 2 (Read-only audit)** | Prohibited from provider/schema/credential changes in this experiment; document duplicated `createCombinedSignal` helper and coupling map for FQ03/FQ07. |
| **E — Graph / Reader / Rendering** | (1) Rewrite `BeliefGraph` layout; (2) Fix confirmed Reader leaks in `WorldCanvasHost`/`BeliefGraph`/`EpistemicMatrixWorkspaceV5` + benchmark 100k-word workloads | **Option 2 (Fix confirmed leaks + measured benchmark)** | Closes GAPP-A01 (`consistencyIssues` and `currentPrompt` leaking into `BeliefGraph` table/ego views in Reader mode; exact hidden assertion count in `EpistemicMatrixWorkspaceV5`) and measures real projection/diff costs before proposing any memoization. |

## Ordered Implementation Tasks (Cycle 3)

### Task 1: Seed Lint Fix & GAPP-A01 Reader World/Graph Hardening
- **Files:** `App.tsx`, `components/world/WorldCanvasHost.tsx`, `components/world/EpistemicMatrixWorkspaceV5.tsx`
- **Test:** `tests/arch03Refinement.test.ts` (RED → GREEN)
- **Changes:**
  - Remove unused `Relationship` import in `App.tsx:160`.
  - Pass `displayedConsistencyIssues` to `WorldCanvasHost` from `App.tsx`; inside `WorldCanvasHost.tsx`, pass `currentPrompt={readerProjection.isReaderScoped ? '' : snapshot.originalIdea}` and `consistencyIssues={readerProjection.isReaderScoped ? [] : consistencyIssues}` (or scoped `consistencyIssues`) to `BeliefGraph`.
  - In `EpistemicMatrixWorkspaceV5.tsx`, conceal exact `matrix.hiddenAssertionsCount` numeric value in the Reader Boundary banner while preserving `data-testid="epistemic-hidden-count"`.

### Task 2: GAPP-A10 Reader-Safe Resume Breadcrumb Scoping
- **Files:** `lib/workspacePreference.ts`, `App.tsx`
- **Test:** `tests/arch03Refinement.test.ts` (RED → GREEN)
- **Changes:**
  - Add pure, zero-import helper `scopeResumeBreadcrumbForReader(crumb, scope)` in `lib/workspacePreference.ts` that suppresses forbidden modes (`projects`, `import`) or out-of-scope targets (`sectionId`, `entityId`, `sessionId`) and replaces raw author labels with safe mode-only labels in Reader mode.
  - Wire `visibleResumeBreadcrumb` into `Header` and `ResumeWorkBanner` in `App.tsx`, skip writing raw author breadcrumbs while in Reader mode, and re-validate against `readerPerspectiveRef.current` inside `onResume`.

### Task 3: GAPP-A08 Delayed Async Export Authorization & Origin Guard
- **Files:** `lib/workspace/projectExports.ts`, `App.tsx`
- **Test:** `tests/arch03Refinement.test.ts` (RED → GREEN)
- **Changes:**
  - Add optional `canExport?: () => boolean` and `onBlocked?: () => void` to `createProjectExportHandlers`, enforced both synchronously on invocation and asynchronously right before `downloadTextFile`/`downloadBinaryFile` after dynamic `import(...)` resolves.
  - Pass live ref-backed `canExport` (verifying Author Perspective and originating `activeProject.id`) from `App.tsx`.
  - Wrap `StorageAlertBanner.onExportBackupJson` and `NarrativeReview.exportReport` in `guardProjectExport`.

### Task 4: GAPP-A06 Reader Modal, Command Palette, Companion & Studio-Nav Hardening
- **Files:** `App.tsx`, `components/workspace/CommandPaletteModal.tsx`
- **Test:** `tests/arch03Refinement.test.ts` (RED → GREEN)
- **Changes:**
  - Gate `ReviewDiffModal` with `isOpen={isReviewModalOpen && !readerProjection.isReaderScoped}` and pass `displayedConsistencyIssues`; guard `WorkspaceBottomBar` author actions in Reader mode.
  - Filter author-only items (`nav-projects`, `act-inspector`, `act-e3`, `wp05-multiverse`, `wp05-companion-alt-compare`, `preset-multiverse-compare`) in `CommandPaletteModal` when `readerProjection?.isReaderScoped` is true, and guard `App.tsx` palette callbacks.
  - Hide `citation` / `alternative-compare` select options and `Pin` button in `original-reference` companion when `readerProjection.isReaderScoped` is true.
  - Check `handleSaveCreativeData(...)` return value before navigating to Studio in `WorldCanvasHost.onSendMindMapNodeToStudio` and `StoryDevelopmentWorkspace.onOpenInCreativeStudio`.

### Task 5: Cycle 4 Adversarial Failure Tests & Cycle 5 Measured Performance Benchmarks
- **Test/Script:** `tests/arch03Refinement.test.ts` + repeatable Node benchmark across small / medium / 100k-word synthetic fixtures with warmups and percentiles.

### Task 6: Cycle 6 Independent Evidence & Omission Reviews, Durable Docs & Patch
- Conduct structured Evidence Reviewer and Omission Reviewer passes, resolve any substantive in-scope findings, re-run verification gates, write `CHECKPOINT.md`, `FINDINGS.md`, `REPORT.md`, and generate the baseline-relative reviewable patch.

## Review Focus (Uncovered Edge Cases to Pin in Tests)
1. Populated `BeliefGraph` in Table & Ego modes under Reader Perspective with future-entity consistency issues and raw `originalIdea` (with Author negative control).
2. `ResumeWorkBanner` with a forbidden future chapter title and out-of-scope `sectionId`/`entityId` in Reader mode (with Author negative control).
3. Delayed async `exportContent` / `exportContentBundle` where perspective switches to Reader or `activeProject.id` changes mid-flight before dynamic import resolves.
4. `CommandPaletteModal` rendered in Reader mode vs Author mode (verifying author-only actions are absent in Reader mode and present in Author mode).
5. `EpistemicMatrixWorkspaceV5` rendered in Reader mode with post-cutoff assertions (verifying no exact hidden count leaks while preserving the Reader Boundary notice).
