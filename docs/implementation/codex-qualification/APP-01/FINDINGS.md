# PCC-APP-01 Findings

## Baseline and scope

- Source baseline: `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`; assignment and independent review-set pins are in `PLAN.md` and `CHECKPOINT.md`.
- Baseline `App.tsx`: 3,322 lines, 68 React hook call sites, 66 top-level imports.
- Environment: Node `v26.12.1`, npm `11.20.0`. `npm ci` fails lock validation; `npx npm@10.9.4 ci` installed dependencies without manifest or lock changes.
- Baseline full tests: 667 passed; `tests/securityAndNodeCompat.test.ts` failed before discovery because Vite could not load `lightningcss.darwin-arm64.node`.
- Baseline typecheck: 61 diagnostics in nine existing files; no `App.tsx` diagnostic. Baseline lint passed; build was blocked by the same absent native module.

## Implementation

- Reader pins are filtered by supported kind plus permitted target. The Reader display uses generic labels and hides author-only unpin actions; source records remain unchanged.
- Reader mode now blocks App-owned author writes and project exports. This covers the editor and margin-note callbacks, review/inspector mutations, project import/create/delete, restore, and export handlers. ProjectHub’s project list, multiverse, recovery, archive, backup and history views are replaced with a generic notice. Header import/new/sample controls, Context Inspector, and Proposals & Locks entry points are hidden or blocked.
- Reader projection filters partial-cutoff chronology, temporal edges, margin notes, pins, QA evidence and timeline rows. The scrubber no longer enumerates future section names or hidden counts; it uses a normalized 0–100 position without exposing the hidden cutoff scene length. World-time sync is withheld at a partial cutoff.
- Switching projects while in Reader resets to the target project’s first section at UTF-16 offset zero and clears the previous project’s world-time filter. The manuscript editor key includes Reader/Author projection mode, so the guarded draft flush is followed by a fresh scoped editor instance; unsaved full-author draft export is disabled and guarded in Reader.
- Navigation intents are superseded while draft flush is pending and targets are revalidated against the latest active project and Reader projection. Search dismissal and passage destination state now occur only on accepted navigation. Missing explicit proposal targets fail closed.
- Proposal, receipt and pin collection limits now reject new additions visibly instead of silently truncating older records. Async backup reports/activity remain bound to the originating project and revision; per-operation cancellation targets the matching active ticket.
- A typed `CompanionPinnedElements` presentation component was extracted without state authority. App remains the shared active-project/undo composition root.
- Independent Evidence and Omission reviews identified Reader callback and display leaks; all reported findings were corrected and re-reviewed. The reviewers also confirmed the limits of the evidence: source-wiring checks and helper tests are not browser interaction proof.

## Metrics

| Measure | Baseline | Current | Change |
|---|---:|---:|---:|
| `App.tsx` lines | 3,322 | 3,490 | +168 |
| React hook call sites | 68 | 77 | +9 |
| top-level imports | 66 | 69 | +3 |
| companion pin presentation | embedded | 63-line typed component | extracted |
| focused PCC regression cases | 0 | 17 | +17 |

The root file grew because the assignment’s cross-surface safeguards require explicit callback and rendered-surface wiring. The change prioritizes named boundaries and data safety over line-count reduction. No performance improvement is claimed: the repository has no representative App-render benchmark, and local browser/build profiling was blocked before Vite startup.

## Verification

- `npx tsx --test tests/appTxxImprovement.test.ts tests/w4AppOrchestrationRegressions.test.ts tests/w6ResidualUiRegressions.test.ts tests/wp03CreativeSessionsAndStudio.test.ts` — **42/42 pass** (17 new PCC cases included).
- Full `npm test` — **684 pass, 1 failed file before suite discovery** (685 reported total); same missing Darwin Lightning CSS binary as baseline.
- `npm run typecheck` — **61 diagnostics across nine files**, matching the checkpoint’s baseline count. No diagnostics in App, the changed UI components, or the new test. Seventeen current diagnostics remain in modified `readerScope.ts` and `storyQaEngine.ts` at pre-existing incompatible type spans, outside the new code. The baseline count was recorded earlier; it was not freshly rerun on a clean baseline worktree.
- `npm run lint` — **pass**.
- `npm run build` — **blocked** while loading `vite.config.ts`: missing `lightningcss.darwin-arm64.node`.
- `git diff --check` — pending final pre-commit pass.
- No browser E2E, live provider, external service, persistence reload journey, or performance profile ran. The local app cannot start through the inherited Vite failure.
- Manifests and lockfile are unchanged. No main merge or FQ01 worktree access occurred.
