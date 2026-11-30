# FQ01 — Engineering Baseline & Runtime Stabilization Report

**Assignment:** `PCC-CODEX-FQ01`, with Architect-authorized continuations `PCC-CODEX-FQ01-R1` and `PCC-CODEX-FQ01-R2`
**Baseline:** `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`
**Branch:** `codex/fq01-baseline-stabilization`
**R1 code commit:** `15527cf`
**R2 code commit:** `3d296e1729ce09732c298ad5a3e0b65fb4dbeb3d`
**Runtime matrix:** Node 22.13.0, 22.23.5, 24.22.3, and 26.12.1
**Updated:** 2026-11-29

CodeScene-informed observations from the Project Architect are recorded in [CODESCENE-REMEDIATION.md](../CODESCENE-REMEDIATION.md). The report keeps the analyzed commit and unavailable file-change metrics explicitly marked as unknown.

## Summary

FQ01-R1 closed the baseline typecheck errors, restored the nine browser smoke scenarios, investigated the non-reproducing IA-13 failure, and completed local macOS arm64 runtime-matrix verification. Independent review of the exact diff accepted those corrections with one bounded staging-safety correction required.

FQ01-R2 rejects stale or foreign Story Development sessions before E3 proposal construction and fails closed for ambiguous, duplicate, missing, or out-of-scope aggregate targets. Draft text remains editable and is retained when staging is blocked. The UI explains the block and the author can manually copy prose into a fresh session for review; it does not automatically transfer or revalidate the old draft. The available section digest covers only the first scoped section, and older sessions may have no digest; the independent reviewer accepted these as documented limitations relying on the project revision contract. Same-revision changes outside that digest and persisted target reassignment within a broad scope lack per-target provenance and remain follow-up work tracked for FQ02/FQ03. The reviewer accepted R2 with these limitations and authorized a local commit. Current-host verification passes: 673/673 tests, typecheck, lint, build, and all nine credential-free browser smoke scenarios. The R1 runtime matrix remains historical evidence at 672 tests per runtime; the matrix was not repeated for this bounded change.

The Project Architect accepted FQ01, including R1 and R2, for its bounded local engineering scope after inspecting the R2 source diff and qualification records. This is not release qualification or owner release approval. No remote publication, merge, deployment, or release approval occurred.

## Changes

- Regenerated `package-lock.json` in the initial FQ01 implementation after a clean `npm ci` failed with `EUSAGE` for missing platform-specific optional records. The resolver comparison added 45 package records and removed 39, with no version or `package.json` declaration changes. It also removes the optional `@modelcontextprotocol/sdk` peer subtree of `@google/genai`; repository source has no direct SDK imports, and no required application capability depends on that optional peer. The repaired lock has passed clean installs on this macOS arm64 host across all four runtime checks below; Linux remains unverified.
- Replaced the ambiguous Story Development preview builder overload with the single `(sections, plan)` contract; fixed persisted segment title, target, outline, and draft editing; and prevented undivided multi-section prose from being staged as a one-section replacement.
- Added Story Development regressions for empty and partial previews, multi-section staging rejection, exact per-segment section targets, stale revision rejection, hard Creative Lock enforcement, canonical non-mutation after durable write failure, and a successful session save followed by simulated process restart and IndexedDB reload.
- Added R2 staging guards for foreign-project and stale saved sessions, available source digest mismatch, invalid or duplicate segment identities, duplicate section targets, and missing targets in aggregate staging. Rejected staging retains editable saved drafts; the source revision is never refreshed automatically. The UI explains the block and the author must manually carry prose into a fresh session for review. The digest covers only the first scoped section; legacy sessions may lack one. Same-revision changes outside that digest and persisted target reassignment within a broad scope do not have per-target provenance and remain documented FQ02/FQ03 follow-up. Multi-section prose splitting remains deferred FQ03 functionality.
- Cleared the remaining type mismatches by using Zod input types for requests with defaulted input fields, adding source/impact kinds already produced by Story Lab, matching Reader Scope and reconciliation code to current persisted anchor and epistemic fields, using the canonical undo-history shape, adding required fields to the Salt Ledger sample, and removing unsupported restore remappings for fields not present in strict record schemas.
- Added Reader Mode regressions for cutoff-safe, section-only creative ideas and for current-schema epistemic assertions. The checks confirmed unsupported immutable-source data failed schema validation first, and that the prior projection could leak a later-plot idea before the cutoff correction.
- Refreshed `scripts/e2e-browser-smoke.sh` selectors to the current M6 UI, including the `World` workspace entry, current project form names, exact undo/redo controls, and exact mobile Inspector button. The API trap continues to block all non-metadata API requests. It permits only local capability discovery and the read-only provider status GET, which reports local connection/preferences/usage metadata and does not call an AI provider.
- Narrowed E2E-F's IndexedDB write counter to the canonical `projects` object store. The narrative memory index is a separate derived cache; counting its rebuild write had falsely failed the project-data preservation assertion. The test resets its project-store counter immediately before injecting the read fault. This asserts no canonical project-store put for that scenario; it does not assert that no IndexedDB store writes occur.
- Documented Story Lab's initialization behavior: existing active sandboxes are selected on view entry; an empty project starts with local form defaults; the `Create Sandbox` action is the point that creates and saves a sandbox. The earlier manual UI note that a default session was “created on open” was not supported by the component lifecycle and has been corrected: that observation may have been a pre-existing seeded sample sandbox. No cleanup of local sample data was performed.

## Verification evidence

All four clean installs used temporary source copies of this branch, leaving the owner checkout and this FQ01 worktree's package files unchanged. Tests use local/synthetic fixtures unless the row says otherwise.

| Runtime / command | Result | Evidence and limits |
|---|---|---|
| Node `22.13.0` / npm `10.9.2` | PASS | Clean `npm ci --no-audit --no-fund`, typecheck, all 672 tests, lint, and production build. This is the declared minimum Node runtime. |
| Node `22.23.5` / npm `10.9.2` | PASS | Same checks; all 672 tests passed. This was the current `node@22` package resolved on 2026-11-29. |
| Node `24.22.3` / npm `11.20.0` | PASS | Same checks; all 672 tests passed. npm printed an install-script allow-list notice for `fsevents`, `protobufjs`, and `esbuild`; no install-script exception was approved. The installed packages still supported the passing checks and build. |
| Node `26.12.1` / npm `11.20.0` | PASS (supplementary) | Same checks; all 672 tests passed. Node 26 is within the declared `engines` range but supplementary to the explicit CI matrix. The same npm install-script notice appeared. |
| Lockfile / manifest review | PASS, with platform limit | The qualification commits did not modify either package manifest or lockfile. The resolver change restores platform-specific binary records and removes the optional MCP SDK peer subtree. Repository source has no direct SDK imports and no required application consumer depends on that optional peer. `npm ci` succeeded in each clean runtime copy on this macOS arm64 host; Linux/Ubuntu remains unverified. |
| `npm run typecheck` | PASS | Zero diagnostics. Baseline at `d96a80b` had 61 diagnostics; after the first FQ01 Story Development work, 48 remained; R1 resolved those 48. No compiler flags or schema strictness were weakened. |
| `npm test` (R1 runtime-matrix runs) | PASS, 672/672 per runtime | Includes IA-13. The earlier one-off 404 from the legacy IA-13 rate-limit test did not reproduce in focused or full reruns. No route or test expectation was changed. |
| `npm run lint` | PASS | Passes on all four Node matrix copies and the primary worktree. |
| `npm run build` | PASS | Passes on all four Node matrix copies and the primary worktree. The known production bundle warning remains: main JS is about 1.75 MB minified, and the PDF worker is about 1.05 MB. |
| Story Development regression | PASS | Focused tests and the full suite cover empty/partial expansion preview, rejection of a combined segment with multiple section IDs, exact independent section targets, stale revision blocking, foreign-project session rejection, source digest mismatch, invalid/duplicate segment identities, missing/duplicate/out-of-scope targets, Creative Lock blocking, failed durable save preserving the stored project, and successful session reload from fake IndexedDB after process-state reset. The Story Development session reload test uses synthetic `FakeIndexedDB`; it is not a browser UI reload test. |
| `scripts/e2e-browser-smoke.sh` | PASS, E2E-A–I (R1) | Chromium at `http://127.0.0.1:3000`; E2E-A through E2E-I all passed with zero page errors, zero console errors, and zero blocked provider/inference requests in the final R1 run. Browser workflows verified rapid project switching and reload, Story Bible edits, batch review/undo, canonical project-store read-error recovery, deletion quota preservation, generation-mode persistence, keyboard focus, and 390×844 mobile behavior. Metadata status/capability reads were allowed; no provider inference, credential entry, or paid call occurred. The full E2E-A–I suite was rerun after R2 on 2026-11-29; it passed with the same zero page/console errors and no blocked provider/inference calls. It does not exercise Story Development save/reload UI persistence. |
| Story Lab initialization | Code review | `StoryLabWorkspace` initializes component state from saved active sandboxes or local draft defaults. `onSaveSandboxes` is invoked by explicit create/update handlers, not on mount. No new browser end-to-end Story Lab creation scenario was run in R1. |
| Prior manual local UI inspection | PARTIAL, historical | The earlier FQ01 inspection rendered the main workspaces and Story Lab without generation or backup actions. Its note about a “default local session” being created on view entry is unverified and is not treated as evidence of a mount-time write. |

During repeated development smoke attempts, the shared local server briefly returned 429 responses on metadata polling after earlier runs. The final E2E-A–I run was clean; this local rate-limiter history is not presented as production-provider evidence.

## Findings and disposition

- **FQ01-01 — Clean install lock omission:** repaired in the initial FQ01 implementation; clean installs pass on the tested runtime matrix for macOS arm64.
- **FQ01-02 — Story Development segment editor passed the wrong updater value:** repaired through the persisted plan-array updater; covered by unit regressions.
- **FQ01-03 — Multi-section expansion could replace only the first section:** safely contained by rejecting undivided multi-section drafts; exact per-section draft mapping remains deferred FQ03 functionality, so full multi-section expansion support is not complete.
- **FQ01-04 — Strict typecheck failed at baseline:** resolved. Diagnostic count moved from 61 at baseline to zero on the current branch.
- **FQ01-05 — IA-13 rate-limit test once observed 404:** not reproduced in the final full suite (672/672). No implementation or test change was needed.
- **FQ01-06 — Browser smoke used selectors from the prior shell:** corrected. E2E-A–I passed on the final run.
- **FQ01-07 — E2E-F counted a derived cache write as a canonical project write:** corrected the harness to measure only writes to the `projects` store; the read-error and offline-edit protections pass.
- **FQ01-08 — Story Development durability and E3 target checks:** synthetic durable-storage tests cover save/reload, failure non-mutation and exact single-section targets. Browser UI session reload remains unverified.

## R2 findings and disposition

- **FQ01-R2-01 — Stale saved sessions could receive a fresh proposal base:** corrected by requiring project identity, base revision and available source digest compatibility before staging; saved drafts are retained and the UI explains revalidation.
- **FQ01-R2-02 — Aggregate staging could omit unresolved or duplicate targets:** corrected to fail closed on missing, duplicate or out-of-scope section targets and duplicate, invalid or unresolved segment identities.
- **FQ01-R2-03 — Multi-section expansion staging remains incomplete:** safe containment remains in place; exact per-section mapping is deferred FQ03 functionality.
- **FQ01-R2-04 — Per-target source provenance is incomplete:** the session digest covers only its first scoped section and can be absent in legacy saved sessions. The project base revision blocks ordinary intervening canonical edits; same-revision edits outside the anchor and persisted target reassignment within a broad scope are not independently detected. The Project Architect accepted these as documented limitations: canonical revision integrity is follow-up SD-D01/FQ02; exact per-target source binding is SD-D02/FQ03; legacy-session policy is SD-D03/FQ03. No staging-time source revision or draft is silently refreshed.
## Limitations and next work

The prior supplied patch inventory was 20 paths: 15 non-documentation paths and five documentation paths. The exact R2 inventory is recorded in `CHECKPOINT.md`.

1. The project remains on a local, unpushed engineering branch. No merge, deployment, or release approval occurred.
2. Story Development's session durability was verified with the repository's synthetic IndexedDB helper. Add a browser UI save/reload journey if the next qualification gate requires direct browser evidence.
3. Story Lab initialization was checked against source and documented; no new Story Lab sandbox was created in the final browser smoke run.
4. Clean installs ran on macOS arm64 only. Windows and Linux package resolution were not tested.
5. npm 11's install-script allow-list notice appeared during clean installs under Node 24 and Node 26; the checks and build passed with those installs. No approval was granted to alter npm's script policy.
6. Existing bundle-size warnings remain; bundle decomposition was not part of R1 or R2.
7. Story Development recovery from a stale saved draft is manual: the author can read, edit, and copy its prose, but must create a fresh session and manually revalidate/carry the prose. Automatic draft transfer/rebase is not implemented. Exact target provenance and per-section mapping are follow-up FQ02/FQ03 work.

## Architect-deferred Story Development register

These are requirements recorded at final FQ01 acceptance, not additional R2 defects or implementation authorization:

| ID | Deferred requirement | Follow-up |
|---|---|---|
| SD-D01 | Verify canonical revision advancement across supported mutation paths. If supported manuscript edits can avoid advancing the relevant revision, elevate the freshness limitation to a safety defect. | FQ02 |
| SD-D02 | Bind each drafted target to exact source digest and version, reusing existing source-anchor/version contracts where possible. | FQ03 |
| SD-D03 | Define conservative compatibility for legacy sessions without sufficient provenance. | FQ03 |
| SD-D04 | Implement explicit author-controlled draft revalidation/rebasing; preserve drafts and avoid silent refresh. | FQ03 |
| SD-D05 | Implement exact per-section prose mapping and staging for multi-section expansion. | FQ03 |
| SD-D06 | Keep persisted session scope, generated plan, actual source context, and staged targets consistent. | FQ03 |
| SD-D07 | Investigate Rebuild Plan behavior and prevent discarding authored drafts without explicit intent. | FQ03 |
| SD-D08 | Exercise Story Development save, reload, stale-session recovery, and revalidation in browser UI. | FQ03 |

These deferred requirements do not authorize overlapping FQ02 implementation before a coordinated engineering assignment. The separate PCC-APP-01 assignment remains outside this report and follows its existing isolated-worktree and integration rules.

The initial FQ01 CodeScene register remains a qualified set of historical leads, not a replacement for source evidence. No live provider operation, credential handling, paid external operation, push, merge, deployment, or release approval occurred.

## R2 verification addendum

Environment: Node `v26.12.1`, npm `11.20.0`, macOS arm64. This is supplementary to the R1 Node matrix and is within the package `engines` range. The supported CI matrix and Linux/Ubuntu execution remain unverified for this R2 delta.

| Command | Result |
|---|---|
| `npx tsx --test tests/wp04StoryDevQaReview.test.ts` | PASS, 9/9 focused tests. |
| `npm run typecheck` | PASS, zero diagnostics. |
| `npm run lint` | PASS. |
| `npm test` | PASS, 673/673 tests across 49 suites. |
| `npm run build` | PASS; existing large-chunk warnings remain (about 1.75 MB main JS and 1.05 MB PDF worker). |
| `bash scripts/e2e-browser-smoke.sh` | PASS, E2E-A–I, run 2026-11-29 17:39:25–17:39:46 UTC. Zero page errors, zero console errors, and zero blocked provider/inference calls. Only local capability and read-only provider status metadata were allowed; no inference, credential entry, or paid operation occurred. |
| `git diff --check` | PASS with `GIT_CONFIG_COUNT=0` to bypass the host's malformed Git config injection. |

The red test was first observed before the production correction: staging a session created at revision N against project revision N+1 returned a new proposal based on N+1. The focused regression then passed after the correction. The suite includes the same-revision source-digest mismatch for the first scoped section, foreign project, stale revision, one-valid/one-missing target, duplicate target, invalid/duplicate selected identity, current single-section draft, two independently targeted drafts, Creative Lock and stale-proposal cases. It does not establish digest coverage for every section in a multi-target session or detect target reassignment within a broad scope; legacy sessions without a digest rely on `baseRevision`. The independent Project Architect reviewed the actual incremental patch, accepted these as documented limitations, and authorized the local commit. A real browser UI reload of a Story Development session remains unverified.
