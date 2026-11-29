# PCC-APP-01 Durable Checkpoint

## Identity

- Pinned source baseline: `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`.
- Assignment pin: `7047756ddc903d3751df8d5dffdabe0ca21b68e3`; independent review set pin: `85bde294429152a18c7454a5cd9eb824da4beb26`.
- Branch: `codex/app-tsx-improvement`.
- Worktree: `/Users/yusuf/.codex/worktrees/pcc-app01`.
- Runtime: Node `v26.12.1`, npm `11.20.0`.
- Initial worktree clean at source baseline. Trail generated an untracked `graft/` cache during graph queries; remove it before commit/push.
- Initial App metrics: 3,322 lines, 68 hook call sites, 66 top-level imports. Current: 3,490 lines, 77 hook call sites, 69 imports; `CompanionPinnedElements.tsx` is 63 lines.

## Baseline verification

- `npm ci` failed before install: npm 11 lock validation reported omitted optional platform packages. `npx npm@10.9.4 ci` installed 328 packages from the unchanged lockfile.
- Baseline `npm test`: 667 passed; one test file failed before test discovery because the environment lacks `lightningcss.darwin-arm64.node`.
- Baseline `npm run typecheck`: 61 diagnostics across nine pre-existing files; no App diagnostic. This is the checkpoint’s recorded baseline; a second clean-baseline checkout was not rerun for this task.
- Baseline `npm run lint`: pass. Baseline `npm run build`: blocked by the same absent Lightning CSS binary.

## Implementation and review

- [x] Isolated worktree and dedicated branch created from the pinned base; FQ01 tree and main were not touched.
- [x] Assignment source and all nine independent review documents read; PLAN/checkpoint committed before source edits.
- [x] Six specialist investigations completed read-only; no investigator changed files.
- [x] Superpowers used for worktree/plan/TDD/debugging/review/verification/subagent workflows; six-cycle ledger maintained in `PLAN.md`.
- [x] APP-00–05 implemented within App and immediate boundaries; APP-06 browser profiling blocked by local Vite native dependency; APP-07 verification/review done, publication still pending.
- [x] Evidence reviewer and Omission reviewer completed independent final passes. Reader surface leaks they found (ProjectHub metadata/history/exports, project-switch cutoff, inspector/proposals, partial chronology/counts, margin notes and retained draft export) were corrected and re-reviewed. Both reviews report no remaining finding in their final targeted scope.
- [x] New focused PCC test file: 17 cases. A→B reset and partial passage projection are helper-tested; most surface wiring is checked via static source assertions; no browser interaction/remount proof.
- [x] Targeted regression command passes 42/42; full suite result, typecheck, lint, and build are in `FINDINGS.md`.
- [x] Final diff/allowlist check, trail check, and coherent implementation/evidence commits.
- [x] Published only `codex/app-tsx-improvement`; remote branch tip was checked against the final local HEAD. Main remains at the recorded source baseline; no merge was made.

## Durable decisions and limits

- Use pinned `d96a80b` rather than newer unverified FQ01/main candidates to keep findings traceable and isolate the work.
- Preserve project-wide invalidation on deletion; UI cancel is exact-ticket because the user cancels a specific displayed operation.
- When changing active projects in Reader mode, reset to a zero-length first passage and clear the old world-time filter. This is intentionally conservative because cutoff IDs/offsets belong to the previous project's narrative.
- Reader project management currently shows a generic notice and requires switching to Author Perspective to see other projects, backups, history, or exports.
- Current typecheck remains at the recorded baseline count (61), but the count comparison uses the checkpoint rather than a fresh clean-baseline rerun. Reviewer inspection found no new diagnostics in App, editor/header, ProjectHub/context modal, or tests; 17 existing diagnostics remain in modified `readerScope.ts` and `storyQaEngine.ts`.
- No browser journeys, native persistence reload, build, performance profile, production workload, provider, or external service were exercised. No merge, release approval, or deploy.
