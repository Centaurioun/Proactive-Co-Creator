# PCC-ARCH-03-R1 — Adversarial Architecture Refinement & Safety Closure Plan

- **Baseline Branch / Commit**: `review/gemini-arch03` (`f161c5e923345ca0c991901b7179644469dd30b4`)
- **Experimental Branch**: `experiment/gemini-arch03-r1`
- **Preserved Accepted ARCH-03 Changes**: `ARCH03-01` (unused `Relationship` import removal), `ARCH03-02` (`WorldCanvasHost`/`BeliefGraph` Reader scoping), `ARCH03-03` (`EpistemicMatrixWorkspaceV5` exact count removal), and existing `WorkspaceNavBar`, `ResumeWorkBanner`, `WorldCanvasHost`, `projectExports` boundaries.
- **Explicit Out-of-Scope Boundaries**: `package.json`, `package-lock.json`, `main`, `review/gemini-arch03`, Codex `INT-S01..S04`, `FQ02`, `FQ03`, `FQ07`, `SD-D01..08`, push/merge/deploy, live AI provider calls.

## 1. Architectural Alternatives Evaluated (Cycle 2)

### R1-WP02 (Export Authorization Contract)
1. **Alternative A — Per-button `guardProjectExport` closures in `App.tsx`**: Rejected. Already missed `StorageAlertBanner` (`Export Stored Copy`) and `ProjectHub` direct downloads; relies on React state closures that can go stale across async boundaries.
2. **Alternative B — Centralized live-ref export authorization & consistent snapshot executor in `lib/workspace/projectExports.ts`** (**Selected**):
   - `createProjectExportHandlers` derives `contentExports` from the same `project` snapshot if omitted (or validates consistency), enforces live `canExport()` synchronously AND immediately before every download dispatch (including after dynamic imports and async ZIP bundle assembly), and supports injectable download/loader sinks for deterministic async race testing.
   - Adds guarded synchronous export methods (`exportBackupJson`, `exportStoryBibleMarkdown`, `exportPromptText`, `exportText`, `exportBinary`) and routes `StorageAlertBanner` (`onExportStoredCopy`), `ProjectHub`, `HistoryPanel`, `ContextualInspector`, `NarrativeReview`, and `ManuscriptEditor` through live-ref `guardProjectExport` in `App.tsx`.
3. **Alternative C — Global React Context export manager**: Rejected. Introduces a competing global state layer prohibited by assignment scope.

### R1-WP05 (`EpistemicMatrixWorkspaceV5` Existence Disclosure)
1. **Alternative A — Conditional banner on `matrix.hiddenAssertionsCount > 0`**: Rejected. Acts as a 1-bit existence oracle distinguishing 0 hidden post-cutoff assertions from ≥1 hidden assertions.
2. **Alternative B — Constant neutral Reader Boundary notice keyed strictly on public Reader state (`readerCutoffOrder !== null`)** (**Selected**):
   - Output is invariant across 0, 1, and multiple hidden post-cutoff assertions when permitted data is held constant.
   - Preserves clear UX orientation that Reader Boundary filtering is active.
   - Paired with cross-cutting fix in `lib/narrative/intelligence/epistemicMatrix.ts` so `canonClaimsById` excludes post-cutoff canon claims when `readerCutoffOrder !== null`.
3. **Alternative C — Remove the Reader Boundary banner completely**: Rejected. Removes useful user orientation without offering any privacy advantage over Alternative B.

## 2. Work Package Implementation Map (Cycles 3–4, TDD RED → GREEN)

| WP | Finding ID | Target Files | Core Behavioral Contract |
|---|---|---|---|
| `R1-WP01` | `ARCH03-R01` | `lib/workspacePreference.ts`, `App.tsx` | `scopeResumeBreadcrumbForReader` fails closed when `permittedSessionIds` is missing/omitted, rejects `sandboxId`/`pendingProposalId`/`analysisRunId`/author-only `companionKind`/non-allowlisted `mode` in Reader/world-time scope; `App.tsx` consolidates `Header.onResumeWork` and `ResumeWorkBanner.onResume` into one live-revalidated `handleResumeWork` callback passing full `permittedSessionIds`. |
| `R1-WP02` | `ARCH03-R02` | `lib/workspace/projectExports.ts`, `components/workspace/StorageAlertBanner.tsx`, `App.tsx` | All export paths (including `StorageAlertBanner` `Export Stored Copy`, `ProjectHub`, `HistoryPanel`, `NarrativeReview`, `ManuscriptEditor`, `ContextualInspector`) enforce live-ref `readerPerspectiveRef.current` + active-project authorization synchronously and right before every download dispatch; consistent project snapshot + injectable loaders/sinks for async race tests. |
| `R1-WP03` | `ARCH03-R03` | `lib/controller/useCanonicalPlanHandlers.ts`, `components/WorkspaceBottomBar.tsx`, `components/workspace/StorageAlertBanner.tsx`, `App.tsx` | `createCanonicalPlanHandlers` enforces `canMutate()` on `commitTransaction`, `handleUndo`, `handleRedo`, and `handleRestoreRevision`; `useGlobalWorkspaceShortcuts` blocks `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z` in Reader mode; `WorkspaceBottomBar` uses a safe Reader presentation projection (`canUndo=false`, `canRedo=false`, `pendingDecisionCount=0`, hides author labels/counts/revision/outdated without mutating canonical history); `StorageAlertBanner` and `ManuscriptEditor` hide/disable undo/redo in Reader mode. |
| `R1-WP04` | `ARCH03-R04` | `components/workspace/CommandPaletteModal.tsx`, `App.tsx` | Pure `buildCommandPaletteItems` & `filterCommandPaletteItems` use clipped `readerProjection.permittedSections` (preventing unclipped word-count leaks on partial cutoff scenes) and `readerProjection.permittedEntities`; omit author-only commands (`wp05-toolbelt`, `wp05-story-lab`, `wp05-compass-dna`, `wp05-preset-lab`) in Reader mode; guard `onOpenStudioSubView` and `onApplyWorkspacePreset` in `App.tsx`. |
| `R1-WP05` | `ARCH03-R05` | `components/world/EpistemicMatrixWorkspaceV5.tsx`, `lib/narrative/intelligence/epistemicMatrix.ts` | Render neutral Reader Boundary notice strictly when `readerCutoffOrder !== null` (independent of `matrix.hiddenAssertionsCount`); filter `canonClaimsById` in `epistemicMatrix.ts` by Reader cutoff so post-cutoff canon claims cannot corroborate false beliefs or leak `contradictsCanonText`. |

## 3. Verification & Gate Plan (Cycles 5–6)
1. **TDD RED**: Add comprehensive behavioral, adversarial, paired-fixture, and async-race tests in `tests/arch03Refinement.test.ts` and verify they FAIL before production edits.
2. **TDD GREEN**: Implement minimal cohesive fixes across all 5 WPs and verify all tests PASS.
3. **Regression & Quality Gates**: Run `npm run lint`, `npm run typecheck` (confirm 0 new diagnostics vs. 61 pre-existing baseline), targeted Reader/persistence/workspace test suites, and full test suite (recording any sandbox-blocked loopback socket checks honestly).
4. **Independent 5-Reviewer Tribunal (Multi-Perspective Self-Review)**: Evidence, Omission, Security & Data Integrity, Architecture & Maintainability, Regression & Integration.
5. **Durable Docs & Patch**: Complete all 6 `ARCH-03-R1/*.md` files and generate binary-safe baseline-relative patch + SHA-256 digest.
