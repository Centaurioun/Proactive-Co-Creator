# FQ01 — Engineering Baseline & Runtime Stabilization Report

**Assignment:** `PCC-CODEX-FQ01`, with Architect-authorized continuation `PCC-CODEX-FQ01-R1`
**Baseline:** `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`
**Branch:** `codex/fq01-baseline-stabilization`
**Code commit:** `15527cf`
**Runtime matrix:** Node 22.13.0, 22.23.5, 24.22.3, and 26.12.1
**Updated:** 2026-11-29

CodeScene-informed observations from the Project Architect are recorded in [CODESCENE-REMEDIATION.md](../CODESCENE-REMEDIATION.md). The report keeps the analyzed commit and unavailable file-change metrics explicitly marked as unknown.

## Summary

The FQ01 continuation repaired all 48 remaining strict TypeScript diagnostics without weakening compiler settings, aligned stale persisted-field assumptions with current schemas, and strengthened Story Development proposal and persistence qualification. The full test suite and browser smoke now pass. Clean install, typecheck, tests, lint, and build also pass across the declared Node 22.13.0 minimum, current Node 22, Node 24, and supplementary Node 26.

This is engineering qualification evidence for the isolated branch. It does not imply owner acceptance, merge, deployment, or release approval.

## Changes

- Regenerated `package-lock.json` in the initial FQ01 implementation after a clean `npm ci` failed with `EUSAGE` for missing platform-specific optional records. The resolver comparison added 45 package records and removed 39, with no version or `package.json` declaration changes. The repaired lock has now passed clean installs on this macOS arm64 host across all four runtime checks below.
- Replaced the ambiguous Story Development preview builder overload with the single `(sections, plan)` contract; fixed persisted segment title, target, outline, and draft editing; and prevented undivided multi-section prose from being staged as a one-section replacement.
- Added Story Development regressions for empty and partial previews, multi-section staging rejection, exact per-segment section targets, stale revision rejection, hard Creative Lock enforcement, canonical non-mutation after durable write failure, and a successful session save followed by simulated process restart and IndexedDB reload.
- Cleared the remaining type mismatches by using Zod input types for requests with defaulted input fields, adding source/impact kinds already produced by Story Lab, matching Reader Scope and reconciliation code to current persisted anchor and epistemic fields, using the canonical undo-history shape, adding required fields to the Salt Ledger sample, and removing unsupported restore remappings for fields not present in strict record schemas.
- Added Reader Mode regressions for cutoff-safe, section-only creative ideas and for current-schema epistemic assertions. The checks confirmed unsupported immutable-source data failed schema validation first, and that the prior projection could leak a later-plot idea before the cutoff correction.
- Refreshed `scripts/e2e-browser-smoke.sh` selectors to the current M6 UI, including the `World` workspace entry, current project form names, exact undo/redo controls, and exact mobile Inspector button. The API trap continues to block all non-metadata API requests. It permits only local capability discovery and the read-only provider status GET, which reports local connection/preferences/usage metadata and does not call an AI provider.
- Narrowed E2E-F's IndexedDB write counter to the canonical `projects` object store. The narrative memory index is a separate derived cache; counting its rebuild write had falsely failed the project-data preservation assertion. The test resets its project-store counter immediately before injecting the read fault.
- Documented Story Lab's initialization behavior: existing active sandboxes are selected on view entry; an empty project starts with local form defaults; the `Create Sandbox` action is the point that creates and saves a sandbox. The earlier manual UI note that a default session was “created on open” was not supported by the component lifecycle and has been corrected: that observation may have been a pre-existing seeded sample sandbox. No cleanup of local sample data was performed.

## Verification evidence

All four clean installs used temporary source copies of this branch, leaving the owner checkout and this FQ01 worktree's package files unchanged. Tests use local/synthetic fixtures unless the row says otherwise.

| Runtime / command | Result | Evidence and limits |
|---|---|---|
| Node `22.13.0` / npm `10.9.2` | PASS | Clean `npm ci --no-audit --no-fund`, typecheck, all 672 tests, lint, and production build. This is the declared minimum Node runtime. |
| Node `22.23.5` / npm `10.9.2` | PASS | Same checks; all 672 tests passed. This was the current `node@22` package resolved on 2026-11-29. |
| Node `24.22.3` / npm `11.20.0` | PASS | Same checks; all 672 tests passed. npm printed an install-script allow-list notice for `fsevents`, `protobufjs`, and `esbuild`; no install-script exception was approved. The installed packages still supported the passing checks and build. |
| Node `26.12.1` / npm `11.20.0` | PASS (supplementary) | Same checks; all 672 tests passed. The same npm install-script notice appeared. Node 26 is outside the declared `engines` range and is supplementary evidence only. |
| Lockfile / manifest review | PASS | The qualification commits did not modify either package manifest or lockfile. The pre-existing FQ01 lock repair remains in place and `npm ci` succeeded in each clean runtime copy on macOS arm64. Other OS/package-manager combinations were not exercised. |
| `npm run typecheck` | PASS | Zero diagnostics. Baseline at `d96a80b` had 61 diagnostics; after the first FQ01 Story Development work, 48 remained; R1 resolved those 48. No compiler flags or schema strictness were weakened. |
| `npm test` | PASS, 672/672 | Includes IA-13. The earlier one-off 404 from the legacy IA-13 rate-limit test did not reproduce in focused or full reruns. No route or test expectation was changed. |
| `npm run lint` | PASS | Passes on all four Node matrix copies and the primary worktree. |
| `npm run build` | PASS | Passes on all four Node matrix copies and the primary worktree. The known production bundle warning remains: main JS is about 1.75 MB minified, and the PDF worker is about 1.05 MB. |
| Story Development regression | PASS | Focused tests and the full suite cover empty/partial expansion preview, rejection of a combined segment with multiple section IDs, exact independent section targets, stale revision blocking, Creative Lock blocking, failed durable save preserving the stored project, and successful session reload from the fake IndexedDB test store after process-state reset. The Story Development session reload test uses the repository's synthetic `FakeIndexedDB`; it is not a browser UI reload test. |
| `scripts/e2e-browser-smoke.sh` | PASS, E2E-A–I | Chromium at `http://127.0.0.1:3000`; E2E-A through E2E-I all passed with zero page errors, zero console errors, and zero blocked provider/inference requests in the final run. Browser workflows verified rapid project switching and reload, Story Bible edits, batch review/undo, IndexedDB read-error recovery, deletion quota preservation, generation-mode persistence, keyboard focus, and 390×844 mobile behavior. Metadata status/capability reads were allowed; no provider inference, credential entry, or paid call occurred. |
| Story Lab initialization | Code review | `StoryLabWorkspace` initializes component state from saved active sandboxes or local draft defaults. `onSaveSandboxes` is invoked by explicit create/update handlers, not on mount. No new browser end-to-end Story Lab creation scenario was run in R1. |
| Prior manual local UI inspection | PARTIAL, historical | The earlier FQ01 inspection rendered the main workspaces and Story Lab without generation or backup actions. Its note about a “default local session” being created on view entry is unverified and is not treated as evidence of a mount-time write. |

During repeated development smoke attempts, the shared local server briefly returned 429 responses on metadata polling after earlier runs. The final E2E-A–I run was clean; this local rate-limiter history is not presented as production-provider evidence.

## Findings and disposition

- **FQ01-01 — Clean install lock omission:** repaired in the initial FQ01 implementation; clean installs pass on the tested runtime matrix for macOS arm64.
- **FQ01-02 — Story Development segment editor passed the wrong updater value:** repaired through the persisted plan-array updater; covered by unit regressions.
- **FQ01-03 — Multi-section expansion could stage only the first section:** staging fails closed unless a drafted segment has exactly one section target; tests assert both rejection and exact targets for separately drafted segments.
- **FQ01-04 — Strict typecheck failed at baseline:** resolved. Diagnostic count moved from 61 at baseline to zero on the current branch.
- **FQ01-05 — IA-13 rate-limit test once observed 404:** not reproduced in the final full suite (672/672). No implementation or test change was needed.
- **FQ01-06 — Browser smoke used selectors from the prior shell:** corrected. E2E-A–I passed on the final run.
- **FQ01-07 — E2E-F counted a derived cache write as a canonical project write:** corrected the harness to measure only writes to the `projects` store; the read-error and offline-edit protections pass.
- **FQ01-08 — Story Development durability and E3 target checks:** covered by synthetic durable-storage tests and E3 proposal preview tests. The actual browser UI session reload remains unverified.

## Limitations and next work

1. The project remains on a local, unpushed engineering branch. No merge, deployment, or release approval occurred.
2. Story Development's session durability was verified with the repository's synthetic IndexedDB helper. Add a browser UI save/reload journey if the next qualification gate requires direct browser evidence.
3. Story Lab initialization was checked against source and documented; no new Story Lab sandbox was created in the final browser smoke run.
4. Clean installs ran on macOS arm64 only. Windows and Linux package resolution were not tested.
5. npm 11's install-script allow-list notice appeared during clean installs under Node 24 and Node 26; the checks and build passed with those installs. No approval was granted to alter npm's script policy.
6. Existing bundle-size warnings remain; bundle decomposition was not part of R1.

The initial FQ01 CodeScene register remains a qualified set of historical leads, not a replacement for source evidence. No live provider operation, credential handling, paid external operation, push, merge, deployment, or release approval occurred.
