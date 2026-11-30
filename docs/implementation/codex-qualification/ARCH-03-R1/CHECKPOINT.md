# PCC-ARCH-03-R1 — Checkpoint & Verification Ledger

- **Date**: 2026-11-29
- **Repository**: `/Users/yusuf/Repos/Proactive-Co-Creator-Gemini-Architecture`
- **Authoritative Starting Baseline**: `review/gemini-arch03` at `f161c5e923345ca0c991901b7179644469dd30b4`
- **Isolated Experimental Branch**: `experiment/gemini-arch03-r1`
- **Status**: All 5 mandatory remediation work packages (`R1-WP01` through `R1-WP05`) and 4 cross-cutting omissions (`ARCH03-R06..R09`) implemented, tested (TDD RED → GREEN), lint-clean, zero new TypeScript diagnostics, and reviewed via 5-reviewer multi-perspective self-review.

## Modified Files (Code & Tests — 10 Files)
1. `lib/workspacePreference.ts` (`R1-WP01`) — Fail-closed `scopeResumeBreadcrumbForReader` on omitted `permittedSessionIds`, `sandboxId`, `pendingProposalId`, `analysisRunId`, non-allowlisted `mode`, and strips author-only `companionKind`.
2. `lib/workspace/projectExports.ts` (`R1-WP02`) — Consistent snapshot `contentExports` derivation, live authorization check before every sync/async download dispatch, guarded synchronous export methods, injectable `sinks` & `loaders` for deterministic async race testing.
3. `components/workspace/StorageAlertBanner.tsx` (`R1-WP02`, `R1-WP03`) — Removed direct `triggerProjectBackupDownload` call; added `canExport` and `onExportStoredCopy` contract.
4. `lib/controller/useCanonicalPlanHandlers.ts` (`R1-WP03`) — Added `canMutate` Reader guard to `commitTransaction`, `handleUndo`, `handleRedo`, `handleRestoreRevision`, `useStableRefDeps`, and `useGlobalWorkspaceShortcuts` (`resolveWorkspaceUndoRedoShortcut`).
5. `components/WorkspaceBottomBar.tsx` (`R1-WP03`) — Added `readerMode` safe presentation projection hiding author `undoLabel`/`redoLabel`/`pendingDecisionCount`/`revisionCount`/`isOutdated` and disabling mutating controls without touching canonical history.
6. `components/workspace/CommandPaletteModal.tsx` (`R1-WP04`) — Extracted pure `buildCommandPaletteItems` & `filterCommandPaletteItems`; uses clipped `readerProjection.permittedSections` and `readerProjection.permittedEntities`; omits author-only Studio commands/presets in Reader mode.
7. `components/world/EpistemicMatrixWorkspaceV5.tsx` (`R1-WP05`) — Keyed neutral Reader Boundary notice strictly on public `readerCutoffOrder !== null` (independent of `matrix.hiddenAssertionsCount`), eliminating existence disclosure across 0, 1, and multiple hidden assertions.
8. `lib/narrative/intelligence/epistemicMatrix.ts` (`R1-WP05` cross-cutting `ARCH03-R08`) — Scoped `canonClaimsById` by Reader cutoff (`anchor.sourceId`, `anchor.start`, `anchor.end`) so post-cutoff canon claims cannot corroborate false beliefs or leak `contradictsCanonText`.
9. `App.tsx` (`R1-WP01..R1-WP04` + `ARCH03-R09`) — Consolidated `handleResumeWork(dismissBanner)` with live `permittedSessionIds`; updated `guardProjectExport`/`guardAuthorWorkspaceWrite` to read live `readerPerspectiveRef.current`; routed all `StorageAlertBanner` & `ProjectHub`/`HistoryPanel` exports through `guardProjectExport`; wired `canMutate` into `useCanonicalPlanHandlers` & `useGlobalWorkspaceShortcuts`; gated `ManuscriptEditor`, `StorageAlertBanner`, `WorkspaceBottomBar`, `CommandPaletteModal.onOpenCreativeSession`, `onOpenStudioSubView`, and `onApplyWorkspacePreset` in Reader mode.
10. `tests/arch03Refinement.test.ts` — Preserved all 6 ARCH-03 tests and added 5 comprehensive R1 behavioral, paired-fixture, async-race download-spy, and keyboard-shortcut tests (11/11 pass).

## Executed Verification Commands & Exact Results

| Command | Exit Code | Verified Result | Notes |
|---|---:|---|---|
| `node --import tsx --test tests/arch03Refinement.test.ts` | `0` | **11/11 PASS** (2 suites, 286 ms) | 6 ARCH-03 + 5 ARCH-03-R1 behavioral/adversarial tests |
| `node --import tsx --test tests/arch03Refinement.test.ts tests/architectureSeed.test.ts tests/appTxxImprovement.test.ts tests/readerPerspective.test.ts tests/workspacePreference.test.ts tests/storageLifecycle.test.ts tests/releaseQualification.test.ts` | `0` | **79/79 PASS** (7 suites, 740 ms) | Zero regressions across Reader, workspace, storage, and release suites |
| `node --import tsx --test <all 51 non-socket test suites>` | `0` (for non-socket subset) | **656/656 PASS** non-socket tests | 30 loopback HTTP tests failed strictly with `Error: listen EPERM 127.0.0.1 / 0.0.0.0` in non-network sandbox |
| `npm run lint` (`eslint .`) | `0` | **0 errors, 0 warnings** | Full repo ESLint pass |
| `npm run typecheck` (`tsc --noEmit`) | `1` | **61 pre-existing diagnostics** across 9 untouched files | **0 new diagnostics** across all 10 touched production & test files |
| `npm run build` | Blocked | `NOT VERIFIED` (`MODULE_NOT_FOUND` `lightningcss.darwin-arm64.node`) | Pre-existing lockfile darwin-arm64 optional dep mismatch; `package.json`/`package-lock.json` kept untouched per scope |
| Live Browser E2E / Live AI Providers | Not Run | `NOT TESTED` | Prohibited / unavailable in non-network sandbox |

## Scope & Boundary Integrity
- `package.json`, `package-lock.json`, `main`, `review/gemini-arch03`: **Untouched**.
- Codex `INT-S01..S04`, `FQ02`, `FQ03`, `FQ07`, `SD-D01..08`: **Untouched** (`storageLifecycle.test.ts` & `releaseQualification.test.ts` pass 100%).
- Push / merge / deploy / release approval: **None performed**.
