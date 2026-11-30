# PCC-ARCH-03-R1 — Final Technical Report

## Executive Summary
`PCC-ARCH-03-R1` closed all five Architect review findings (`ARCH03-R01` through `ARCH03-R05`) on an isolated branch `experiment/gemini-arch03-r1` created cleanly from the published `review/gemini-arch03` commit (`f161c5e923345ca0c991901b7179644469dd30b4`), plus four newly uncovered cross-cutting safety omissions (`ARCH03-R06` through `ARCH03-R09`), without touching manifests, lockfiles, Codex persistence ownership, or accepted `ARCH03-01..03` improvements.

## Architectural Improvements & Root-Cause Closures
1. **Fail-Closed Reader Resume & Navigation (`R1-WP01` / `ARCH03-R01`)**:
   - Eliminated the silent bypass in `scopeResumeBreadcrumbForReader` when `permittedSessionIds` was omitted.
   - Blocked `sandboxId`, `pendingProposalId`, `analysisRunId`, and non-allowlisted workspace modes in Reader/world-time scope, and stripped author-only `companionKind` (`citation`, `alternative-compare`).
   - Consolidated duplicated `Header.onResumeWork` and `ResumeWorkBanner.onResume` callbacks in `App.tsx` into a single `handleResumeWork(dismissBanner)` callback with live `permittedSessionIds` re-validation.
2. **Complete Live-Ref Export Authorization (`R1-WP02` / `ARCH03-R02`, `ARCH03-R06`, `ARCH03-R07`)**:
   - Upgraded `createProjectExportHandlers` (`lib/workspace/projectExports.ts`) to derive `contentExports` from the same `project` snapshot, check live `canExport()` synchronously and immediately before every download dispatch, expose guarded sync helpers, and accept injectable `sinks`/`loaders`.
   - Removed the direct `triggerProjectBackupDownload` bypass inside `StorageAlertBanner.tsx` (`Export Stored Copy`) and routed all `StorageAlertBanner`, `ProjectHub`, `HistoryPanel`, `ContextualInspector`, `NarrativeReview`, and `ManuscriptEditor` export paths through live-ref `guardProjectExport` in `App.tsx`.
3. **Canonical Undo/Redo/Restore & Shortcut Protection (`R1-WP03` / `ARCH03-R03`)**:
   - Enforced `canMutate()` in `createCanonicalPlanHandlers` (`commitTransaction`, `handleUndo`, `handleRedo`, `handleRestoreRevision`) and in `useGlobalWorkspaceShortcuts` (`resolveWorkspaceUndoRedoShortcut`) so neither UI buttons nor `Cmd/Ctrl+Z` / `Cmd/Ctrl+Shift+Z` can mutate canonical state in Reader mode.
   - Added a safe `readerMode` presentation projection to `WorkspaceBottomBar.tsx` hiding `undoLabel`, `redoLabel`, `pendingDecisionCount`, `revisionCount`, and `isOutdated` without mutating canonical history.
   - Gated `StorageAlertBanner` status Undo and `ManuscriptEditor` Undo/Redo in Reader mode.
4. **Partial-Cutoff Command Palette Scoping (`R1-WP04` / `ARCH03-R04`, `ARCH03-R09`)**:
   - Extracted pure `buildCommandPaletteItems` and `filterCommandPaletteItems` in `CommandPaletteModal.tsx`.
   - Switched section entries to clipped `readerProjection.permittedSections` (preventing unclipped word-count leaks on partial UTF-16 cutoffs) and entity entries to `readerProjection.permittedEntities`.
   - Removed author-only Studio commands/presets (`wp05-compass-dna`, `wp05-toolbelt`, `wp05-story-lab`, `wp05-preset-lab`) in Reader mode and added live Reader guards to `onOpenStudioSubView`, `onApplyWorkspacePreset`, and `onOpenCreativeSession` in `App.tsx`.
5. **Epistemic Matrix Indistinguishability & Canon Corroboration Scoping (`R1-WP05` / `ARCH03-R05`, `ARCH03-R08`)**:
   - Keyed the neutral Reader Boundary notice in `EpistemicMatrixWorkspaceV5.tsx` strictly on public `readerCutoffOrder !== null` rather than `matrix.hiddenAssertionsCount > 0`, making 0, 1, and N hidden post-cutoff assertions render identically byte-for-byte.
   - Filtered `canonClaimsById` in `lib/narrative/intelligence/epistemicMatrix.ts` against `cutoffOrder` and `cutoffChar` (`anchor.start` / `anchor.end`), preventing early beliefs from disclosing post-cutoff canon claims via `isFalseBelief` / `contradictsCanonText`.

## Before / After Quantitative Metrics

| Metric | Baseline (`f161c5e`) | After R1 (`experiment/gemini-arch03-r1`) | Delta |
|---|---:|---:|---:|
| `tests/arch03Refinement.test.ts` passing tests | 6 / 6 | **11 / 11** | +5 adversarial/behavioral tests |
| Targeted 7-suite regression tests | 74 / 74 | **79 / 79** | +5 pass, 0 regressions |
| Full non-socket repository tests | 651 / 651 | **656 / 656** | +5 pass, 0 regressions |
| ESLint (`npm run lint`) errors / warnings | 0 / 0 | **0 / 0** | 0 |
| TypeScript (`npm run typecheck`) diagnostics | 61 (9 untouched files) | **61** (exact same 9 files) | **0 new diagnostics** |
| Direct unguarded export calls in `components/` | 1 (`StorageAlertBanner.tsx`) | **0** | -1 bypass eliminated |
| Direct unguarded `ProjectHub`/`HistoryPanel` exports in `App.tsx` | 10 | **0** | -10 bypasses eliminated |
| Duplicated live resume callbacks in `App.tsx` | 2 (`Header`, `ResumeWorkBanner`) | **1** (`handleResumeWork`) | -1 duplicate |
| `App.tsx` lines | 3,328 | 3,367 | +39 (net live guards & consolidation) |

## Verification Honesty & Blocked Checks
- **Verified**: `npm run lint` (exit 0), `npm run typecheck` (0 new diagnostics; 61 pre-existing in untouched files), `tests/arch03Refinement.test.ts` (11/11), 7 targeted suites (79/79), and 51 non-socket suites (656/656).
- **Blocked / Not Tested**:
  - `npm run build`: Blocked by pre-existing `MODULE_NOT_FOUND` for `lightningcss.darwin-arm64.node` (lockfile optional dependency mismatch; `package.json`/`package-lock.json` kept untouched per scope).
  - 30 loopback HTTP tests across server/OAuth/R2 suites: Blocked in non-network sandbox (`Error: listen EPERM 127.0.0.1 / 0.0.0.0`).
  - Live browser E2E and live AI provider calls: Not executed (`NOT TESTED`).
  - Independent child subagents: Unavailable on this host without losing local Connected Folder access; all specialist and tribunal reviews were executed rigorously as **multi-perspective self-review** and explicitly labeled as such.
