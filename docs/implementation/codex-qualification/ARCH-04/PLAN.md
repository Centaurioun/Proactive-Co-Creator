# PCC — ARCH-04 Evidence-Guided Consolidation Plan

- **Workpackage**: `PCC-ARCH-04`
- **Status**: Gate A Completed / Gate B In Execution (Stopping at Gate B Handoff for Architectural Acceptance before Gate C)
- **Authoritative Assignment**: `docs/implementation/codex-qualification/ARCH-04/GAIS-ASSIGNMENT.md`
- **Engineering Reference Package**: `docs/engineering-reference/ARCH-04/`

---

## 1. Executive Approach & Architectural Boundaries

`PCC-ARCH-04` executes an evidence-guided consolidation across three sequential gates:

1. **Gate A — Source Intake, Non-Execution Verification & Baseline Control**
   - Verify environment (`node`, `npm`, OS, working directory state) and verify that `docs/engineering-reference/ARCH-04/` contains zero active executable files (`.txt` snapshots only), is excluded from TypeScript (`tsconfig.json`), ESLint (`eslint.config.js`), and Vite/Tailwind production CSS outputs, and matches all 95 blob SHAs in `SOURCE-MANIFEST.md` and all 21 blob SHAs in `INTAKE-STATUS.md`.
   - Record the raw diagnostics of the pulled baseline (`d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`, which has 61 pre-FQ01 TypeScript diagnostics across 9 files) and run the clean **FQ01 control suite** (`2603d8909838a2d09313e18a9bb430c299508851`) to establish a verified green baseline (`typecheck`, `lint`, `test`, `build`, `e2e-browser-smoke`) before integrating APP-01 and INT safety rules.

2. **Gate B — Pre-Architecture Safety & Baseline Integration (`FQ01 + APP-01 + INT-S01–05`)**
   - **Unit B1 (`INT-05`)**: Reconcile accepted FQ01 (`2603d8909838a2d09313e18a9bb430c299508851`) with final APP-01 (`d464cdb30e41fdbff46be108889745e366b6e865`). Apply the 15 non-overlapping APP-01 files, manually reconcile the 2 overlapping files (`lib/narrative/qa/storyQaEngine.ts` and `lib/narrative/readerScope.ts`) so 100% of both parent deltas survive, and document every resolution in `CONFLICT-REGISTER.md`.
   - **Unit B2 (`INT-S01`)**: Harden late E3 (`handleApplyUnifiedProposal`) completion against stale active-project publication across `A → B`, `A → B → A`, concurrent same-project edits, delete tombstones, and restore/reset epochs. Extract a pure helper seam (`resolveLateProposalCommitOutcome`) in `lib/controller/projectListSync.ts` and add deterministic red-green unit and integration tests.
   - **Unit B3 (`INT-S02`)**: Harden metadata persistence (`handleSaveCreativeData`, `handleSaveProposalDraft`) and caller UX (`UnifiedProposalReviewModal` draft save button, pin/lock/studio/review callers) so no caller reports optimistic durable save success when blocked by Reader perspective, hydration/write gate, collection cap, or storage failure; preserve in-memory author state on durable failure and surface actionable retry/reload/conflict recovery.
   - **Unit B4 (`INT-S03`)**: Enforce non-destructive collection caps (`20` saved proposal drafts, `60` applied proposal receipts, `12` story pins) with zero silent pruning, while guaranteeing `N+1` selective-revert (`originOperation === 'selective-revert'`) and explicit user-initiated recovery (replacing an existing draft ID, removing/pruning reverted receipts or drafts, unpinning) so users never hit an unapproved permanent lockout.
   - **Unit B5 (`INT-S04`)**: Qualify all Reader Perspective, navigation flush, operation activity, and AI ticket authority invariants across unit tests and real headless Chromium browser checks (`scripts/e2e-browser-smoke.sh` E2E-A through E2E-I plus failure-injection verification).
   - **Unit B6 (`INT-S05`, `INT-07`, `INT-08`)**: Produce the individual per-ID disposition report `docs/implementation/codex-qualification/APP-01/REPORT.md` covering `APP-00–07`, `CAS-01–15`, and `AAR-01–07`, complete theARCH-04 Gate B evidence package (`PLAN.md`, `CHECKPOINT.md`, `CONFLICT-REGISTER.md`, `FINDINGS.md`, `REPORT.md`, `TRACEABILITY.md`, `SIX-CYCLE-LEDGER.md`), and **stop at the Gate B handoff** for architectural acceptance before Gate C.

3. **Gate C — Architectural Consolidation (`AAR-01–07`, contingent on Gate B acceptance)**
   - Planned and mapped in Section 4 below, but **not executed until Gate B receives explicit architectural acceptance**.

---

## 2. Gate A Verification Plan

| Step | Verification Target | Method | Success Criterion |
|---|---|---|---|
| A1 | Environment & baseline state | Inspect `node -v`, `npm -v`, `uname -a`, file tree, and baseline config blob SHAs | Exact environment recorded; note `.git` directory absence in GAIS container and use Git blob SHA-1 verification |
| A2 | Reference package non-execution & scanner isolation | Check executable extensions under `docs/engineering-reference/ARCH-04/`; compare `tsc --listFilesOnly`, `eslint .`, and `vite build` CSS output with and without the reference package | Zero executable files in reference package; identical `tsc` file count (921), identical `eslint` file count (373), and byte-for-byte identical production CSS (`112,498` bytes) |
| A3 | Manifest & intake integrity | Verify all 95 blob SHAs in `SOURCE-MANIFEST.md` and all 21 blob SHAs in `INTAKE-STATUS.md` | `95/95` and `21/21` exact Git blob SHA matches (`0` mismatches) |
| A4 | Unmodified pulled baseline vs FQ01 control | Record `npm run typecheck` on unmodified `d96a80b5` (61 diagnostics), then apply exact FQ01 control (`2603d890`) from `snapshots/fq01/` and run `typecheck`, `lint`, `test`, `build`, and `e2e-browser-smoke.sh` | Pulled baseline diagnostics documented; FQ01 control passes `typecheck` (0 errors), `lint` (0 errors), `test` (0 failures), `build`, and `E2E-A–I` |

---

## 3. Gate B Detailed Implementation & Test Plan (B1–B6)

### Unit B1 — Source Reconciliation (`INT-05`)
- **Non-Overlapping FQ01 Paths (13 paths)**:
  - `package-lock.json`, `components/workspace/StoryDevelopmentWorkspace.tsx`, `lib/ai/ByokProviderRouter.ts`, `lib/narrative/creative/advancedCreativeTools.ts`, `lib/narrative/development/storyDevelopmentEngine.ts`, `lib/narrative/recovery/fullFidelityRecovery.ts`, `lib/narrative/review/analysisRunEngine.ts`, `lib/narrative/sample/saltLedgerSample.ts`, `lib/narrative/storyLab/storyLabEngine.ts`, `server/gemini.ts`, `shared/aiNormalize.ts`, `tests/fq01QualificationReadiness.test.ts`, `tests/wp04StoryDevQaReview.test.ts`.
- **Non-Overlapping APP-01 Paths (15 paths)**:
  - `App.tsx`, `components/companion/CompanionPinnedElements.tsx`, `components/inspector/ContextualInspector.tsx`, `components/inspector/TimelinePanel.tsx`, `components/world/DualAxisScrubberBar.tsx`, `components/world/DualTrackTimelineV4.tsx`, `components/workspace/ContextInspectorModal.tsx`, `components/workspace/ManuscriptEditor.tsx`, `components/workspace/ProjectHub.tsx`, `components/workspace/hub/EncryptedAndR2BackupSection.tsx`, `lib/controller/aiTicketCoordinator.ts`, `lib/controller/navigationFlush.ts`, `lib/controller/projectListSync.ts`, `lib/controller/useOperationActivity.ts`, `tests/appTxxImprovement.test.ts`.
- **Overlapping Paths Requiring Manual Hunk-by-Hunk Semantic Merge (2 paths)**:
  1. `lib/narrative/qa/storyQaEngine.ts`:
     - Preserve FQ01 L432 token accounting fix (`response.usage?.providerInputTokens ?? response.usage?.actualPromptTokens`).
     - Preserve APP-01 L231–236 partial-cutoff chronology filter in Reader mode, L254–256 permitted-only `omittedCount` calculation, and L334 `coverageNote` update.
  2. `lib/narrative/readerScope.ts`:
     - Preserve FQ01 strict anchor offset/quote validation in `isAnchorWithinReaderCutoff`, `undoHistory: { past: [], future: [] }` initialization in scoped views, `ver.patchBlueprint.targetSectionId` check, `assertion.evidenceQuote` check, `isAnchorWithinReaderCutoff(a.sourceId, a.end, a.start, a.excerpt)` calls, and removal of invalid `transferReceipts` from `NarrativeProjectState`.
     - Preserve APP-01 `filterPinnedStoryElementsForReaderScope`, `getPinnedStoryElementDisplayLabel`, `resetReaderBoundaryForProject`, partial-cutoff `isWorldTimeFiltered` exclusion, generic `withheldStoryBibleNotice`, `'author-workspace-write'` and `'project-export'` guards in `guardActionUnderReaderScope`, `scopedSnapshot` clearing `originalIdea`/`refinedPrompt`/`freeformNotes`/`decisions`, partial-cutoff `scopedChronology` and `scopedRelativeTemporalEdges`, and `filterPinnedStoryElementsForReaderScope` in `scopedPinnedElements`.

### Unit B2 — Late E3 Publication Safety (`INT-S01`)
- **Failure Mode**: `handleApplyUnifiedProposal` captures `target` and `isActive` before `await flushProjectDurably(...)`. If the user switches projects (`A → B`), switches back after an edit (`A → B → A`), edits `A` concurrently, deletes `A`, or triggers a restore/reset epoch while the durable flush is in flight, the post-`await` callback could overwrite the current workspace (`publishCurrentProject`), overwrite `lastUndoProposal` / `activeUnifiedProposal`, or resurrect a deleted/stale project in `savedProjects`.
- **Design**:
  - Extract a pure, unit-testable helper `resolveLateProposalCommitPublication` in `lib/controller/projectListSync.ts` that evaluates:
    - `originProject`: the exact `CreativeProject` reference and revision captured before `await flushProjectDurably`.
    - `committedProject`: the durably saved project returned by `flushProjectDurably`.
    - `currentActiveProject`: `activeProjectRef.current` after `await`.
    - `currentSavedProjects`: `savedProjectsRef.current` after `await`.
    - `deletedProjectIds`: `getDeletedProjectIds()` after `await`.
    - `epochMatched`: whether the save/restore epoch before `await` still matches current epoch.
  - Rules enforced:
    1. If `!epochMatched` or `deletedProjectIds.has(committedProject.id)`, do **not** publish to active workspace and do **not** insert into `savedProjects`.
    2. Always update `savedProjects` via `upsertProjectInSavedList(currentSavedProjects, committedProject, deletedProjectIds)` so a durable commit on project `A` while project `B` is active is safely recorded in `savedProjects` (unless `A` already has a newer revision in memory or was deleted).
    3. Only publish to the active workspace (`publishCurrentProject`, `setLastUndoProposal`, `setActiveUnifiedProposal`) when `epochMatched && currentActiveProject === originProject` (same project ID, same object identity, and same revision as the pre-await base).
    4. Pass `selectProject: false` to `flushProjectDurably` inside `handleApplyUnifiedProposal` and update cached project selection only when `shouldPublishActive` is true after completion (preventing `setCachedProjectSelection(A)` from clobbering `B` during an in-flight switch).

### Unit B3 — Metadata Persistence & Caller Truthfulness (`INT-S02`)
- **Failure Modes**:
  1. `UnifiedProposalReviewModal.tsx` L1487 (`Save as Draft` button) calls `onSaveProposalDraft(workingProposal)` and unconditionally sets `actionFeedback` to `Saved "..." as a non-canonical proposal draft.` even when `onSaveProposalDraft` returns `false` (e.g. blocked by 20-draft cap, Reader mode, or storage write gate).
  2. `handleSaveCreativeData` and `handleSaveProposalDraft` update `savedProjectsRef` using `.map(...)` instead of `upsertProjectInSavedList`, and when `flushProjectDurably` resolves with `{ saved: false }`, the caller has no post-flush feedback if a background durable save failed or hit a same-revision conflict.
- **Design**:
  1. In `UnifiedProposalReviewModal.tsx`, inspect the boolean return of `onSaveProposalDraft(workingProposal)`: only show the `"Saved ... as a non-canonical proposal draft."` banner when `onSaveProposalDraft` returns `true`; when it returns `false`, surface an explicit non-saved message so modal feedback and global status notification never contradict each other.
  2. In `App.tsx`, ensure `handleSaveCreativeData` and `handleSaveProposalDraft` use `upsertProjectInSavedList(savedProjectsRef.current, updatedProject, getDeletedProjectIds())`, preserve the in-memory edit on durable failure (no data loss), and in the `flushProjectDurably(...).then(...)` handler:
     - When `saveResult.saved` is `true`, reconcile `persistedRevision` on `activeProjectRef` (if still at the same revision/project) and `savedProjectsRef` so `savePresentation` transitions cleanly from pending to persisted without clobbering newer edits.
     - When `saveResult.saved` is `false`, surface a clear status notification (`saveResult.error || 'Durable storage write failed; changes remain in memory until you retry storage or export a backup.'`) while `flushProjectDurably` raises the `storageAlert` banner (conflict or failed).

### Unit B4 — Collection Caps & N+1 Selective Revert / Recovery (`INT-S03`)
- **Failure Modes**:
  1. In APP-01 `App.tsx` L1321, `if ((target.narrative?.appliedProposalReceipts?.length ?? 0) >= 60)` blocks **all** proposal applications at 60 receipts, including `proposal.originOperation === 'selective-revert'` (`N+1` selective revert of an existing receipt!).
  2. Furthermore, when `appliedProposalReceipts.length >= 60` for a normal proposal, if there is no non-destructive way to free or Compact reverted receipts or if selective revert adds a 61st entry, what should happen?
     - Let's check the exact requirement in `GAIS-ASSIGNMENT.md`:
       - *"Never silently prune proposal drafts (`unifiedProposals`), applied proposal receipts (`appliedProposalReceipts`), or pinned elements (`pinnedElements`)."*
       - *"Verify behavior at cap and at `N+1`: proposal drafts at `20` and `21`; applied proposal receipts at `60` and `61`, including selective revert; pinned story elements at `12` and `13`."*
       - *"Do not leave an unapproved permanent user lockout where the user has no truthful recovery path. If a cap is reached, the user must receive an actionable message and have a non-destructive path to continue or recover (for example, selective revert / explicit user-initiated cleanup / existing draft replacement / pin removal, within approved scope). Broader retention/archiving policy remains tracked under `FQ02`."*
- **Design**:
  1. **Zero silent pruning**: Never automatically slice/drop older drafts, receipts, or pins on normal insert.
  2. **Selective Revert (`originOperation === 'selective-revert'`) at 60 receipts (`N+1`)**:
     - Selective revert is a recovery action (`proposal.originOperation === 'selective-revert' && Boolean(proposal.provenance?.revertedReceiptId)`). It must **never** be blocked by the 60-receipt cap! When applying a selective revert at cap (`>= 60` receipts), `attachReceiptToCommittedProject` marks the target receipt `revertedByRevision` / `revertedAt` and records the revert receipt (or folds/updates in place if at cap, or appends the revert receipt so audit lineage is 100% preserved). Even better: if we allow `selective-revert` to execute at `>= 60` receipts AND if a user has already-reverted receipts (`Boolean(r.revertedByRevision)`), or via an explicit user-initiated `"Remove draft"` / `"Clear reverted receipts"` action in `UnifiedProposalReviewModal` (and helper `removeProposalDraft` / `clearRevertedProposalReceipts`), the user has an explicit, user-initiated non-destructive recovery path for both drafts (20) and receipts (60) without any silent pruning!
     - Let's also check: for proposal drafts (`unifiedProposals` cap 20), updating an existing draft ID (`existingList.some((item) => item.id === draftProposal.id)`) is already allowed at 20, and adding an explicit user-initiated draft removal callback (`onDeleteProposalDraft` / `handleDeleteProposalDraft`) or clearing reverted receipts gives the user a direct in-app recovery path alongside backup export.

### Unit B5 — Reader Perspective, Navigation & Browser Qualification (`INT-S04`)
- Verify all 7 Reader/Navigation invariants in unit tests (`tests/appTxxImprovement.test.ts` + `tests/arch04GateBQualification.test.ts`) and headless Chromium (`scripts/e2e-browser-smoke.sh` + Playwright failure-injection journeys):
  1. Pin kind + target matching (`section` vs `entity`) and generic Reader labels (`Pinned section` / `Pinned entity`).
  2. Partial passage cutoff at `charOffset < fullText.length`: hides cutoff-scene chronology records, dangling relative temporal edges, margin notes past `charOffset`, future section names/counts in scrubber (normalized `0–100`), and disables world-time sync threshold leakage from partial scenes.
  3. Reader source/citation eligibility: no author-only claims, citations, omitted buckets, or Story Bible category counts/names leaked.
  4. Project switch in Reader mode resets cutoff to first section offset `0` (`worldTimeFilter: 'all'`).
  5. Editor flush + remount key (`${activeProject.id}:${readerProjection.isReaderScoped ? 'reader' : 'author'}`), IME composition guard, dirty draft flush before navigation, and stale navigation cancellation (`isNavigationCurrent`).
  6. Denied exports and writes in Reader mode (`guardAuthorWorkspaceWrite`, `guardProjectExport`, read-only `ManuscriptEditor`, hidden ProjectHub backups/exports/history, disabled New Project / Import / Reset Sample / Unified Proposal Engine).
  7. Allowed author actions in Author mode remain 100% functional.

### Unit B6 — Individual APP-01 Disposition Report & Gate B Evidence Package (`INT-S05`, `INT-07`, `INT-08`)
- Author `docs/implementation/codex-qualification/APP-01/REPORT.md` with individual per-ID evidence for `APP-00–07`, `CAS-01–15`, and `AAR-01–07`.
- Copy/sync `PLAN.md`, `CHECKPOINT.md`, `FINDINGS.md` under `docs/implementation/codex-qualification/APP-01/` from the verified intake evidence so the `APP-01` folder is complete.
- Author `CONFLICT-REGISTER.md`, `FINDINGS.md`, `REPORT.md`, `TRACEABILITY.md`, and `SIX-CYCLE-LEDGER.md` under `docs/implementation/codex-qualification/ARCH-04/`.
- Stop at Gate B handoff for architectural acceptance.

---

## 4. Gate C Plan (Deferred Until Gate B Architectural Acceptance)

Gate C (`AAR-01–07`) will only execute after explicit architectural acceptance of Gate B:
- **C1**: Extract shared shell contract (`lib/controller/appShellContracts.ts`), reader-scoped projection hook (`lib/controller/useReaderScopedWorkspace.ts`), modal/drawer accessibility primitives (`components/ui/ModalShell.tsx`, `lib/ui/useModalSurfaceA11y.ts`), and shell chrome (`components/workspace/AppWorkspaceChrome.tsx`, `components/workspace/AppModalsHost.tsx`).
- **C2**: Extract workspace router (`components/workspace/AppWorkspaceMain.tsx`), companion dock (`components/workspace/AppCompanionDock.tsx`), and controller hooks (`useWorkspaceCommandController.ts`, `useManuscriptWorkspaceController.ts`, `useProposalLifecycleController.ts`, `useProjectLifecycleController.ts`, `useNarrativeWorkspacesController.ts`, `useAppShellOrchestrator.ts`) reducing `App.tsx` below 300 lines.
- **C3**: Enforce reactive CAS (`useDurableWorkspaceActions.ts`) and typed operational error recovery (`OperationFailureNotice`, `OperationStatusNotice`) across all 5 intent workspaces.
- **C4**: Close modal accessibility, responsive layout, and Tailwind design token discipline across desktop (`1440×900`) and mobile (`375×812`).
- **C5**: Final regression, browser matrix, and traceability closure.
