# PCC-INTEGRATION-01 — FQ01 Baseline Custody and Integration Preparation

**Status:** Read-only preparation complete; actual integration NOT STARTED.

**Preparation branch:** `codex/pcc-integration-01-preparation`

**Preparation worktree:** `/Users/yusuf/Repos/Proactive-Co-Creator-INTEGRATION-01`

**Preparation base / accepted FQ01:** `2603d8909838a2d09313e18a9bb430c299508851`

**Analysis common ancestor:** `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`

**APP-01 committed snapshot observed:** `0dbf53b19a88efadb10faffac11d4ad8bcc57d11` on `codex/app-tsx-improvement`.

**Assignment and review pins:** implementation assignment `7047756ddc903d3751df8d5dffdabe0ca21b68e3`; nine-document independent review `85bde294429152a18c7454a5cd9eb824da4beb26`.

## Authority and stopping boundary

The APP-01 implementation owner retains exclusive ownership of `/Users/yusuf/.codex/worktrees/pcc-app01`. Do not edit, reset, clean, rebase, merge into, or take over that worktree. The owner has reported substantial uncommitted implementation and documentation work; the observed committed head is a snapshot, not final APP-01 delivery. Refresh its committed head, full diff and status only after the owner supplies a local commit handoff.

This document records read-only preparation from the accepted FQ01 worktree, the committed APP-01 snapshot, the pinned assignment and all nine pinned independent-review documents. No source was changed in either implementation worktree. No branch merge, cherry-pick, rebase, FQ02 work, remote publication, main integration, deployment or release is authorized here. Stop until (1) the APP-01 owner supplies its final local commit(s), complete changed-file inventory and verification/reviewer evidence, and (2) the Project Architect issues an explicit integration execution directive.

## INT-01 — Source and ownership inventory

### Committed histories

The two branches diverged at the pinned analysis baseline `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`:

| Ref | Observed commit | Unique commits from common ancestor | Evidence |
|---|---|---:|---|
| Accepted FQ01, `codex/fq01-baseline-stabilization` | `2603d8909838a2d09313e18a9bb430c299508851` | 7 | FQ01 local acceptance report and commit graph |
| APP-01, `codex/app-tsx-improvement` | `0dbf53b19a88efadb10faffac11d4ad8bcc57d11` | 2 | Read-only local branch/worktree inspection |

`git merge-base` returned the analysis baseline. `git rev-list --left-right --count FQ01...APP-01` returned `7 2`. The APP-01 worktree was dirty at the observed snapshot: eight tracked files modified (`App.tsx`, `components/workspace/hub/EncryptedAndR2BackupSection.tsx`, `components/world/DualAxisScrubberBar.tsx`, its `CHECKPOINT.md`, `PLAN.md`, `lib/controller/useOperationActivity.ts`, `lib/narrative/qa/storyQaEngine.ts`, `tests/appTxxImprovement.test.ts`), staged diff empty, plus untracked `FINDINGS.md` and `graft/`. Its unstaged diff was 379 insertions / 79 deletions across those eight paths. These are a time-bounded observation, not a complete or committed APP-01 deliverable; the untracked cache is excluded from product scope.

The committed APP-01 branch delta from the common ancestor contains 13 paths (+731/-318): `App.tsx`; `components/companion/CompanionPinnedElements.tsx`; `components/workspace/ProjectHub.tsx`; `components/workspace/hub/EncryptedAndR2BackupSection.tsx`; APP-01 `CHECKPOINT.md` and `PLAN.md`; `lib/controller/aiTicketCoordinator.ts`, `navigationFlush.ts`, `projectListSync.ts`, `useOperationActivity.ts`; `lib/narrative/readerScope.ts`; `tests/appTxxImprovement.test.ts`; and `tests/wp03CreativeSessionsAndStudio.test.ts`.

The FQ01 branch adds the accepted toolchain/schema and Story Development corrections, including `package-lock.json`, `lib/narrative/readerScope.ts`, Story Development UI/engine, recovery/review/schema files, regression suites, and the FQ01 qualification/deferred-work documents. A two-tree comparison also shows paths that exist only on FQ01 (such as its qualification reports); these are not merge deletions because APP-01 did not delete them relative to the common ancestor.

### Provisional overlap and conflict inventory

The inventory below describes **textual path overlap** at the observed commits. It is not a complete semantic-conflict assessment. After APP-01 delivery, also trace the combined behavior when two changes touch different files but share state, callback, schema or persistence contracts; a clean Git merge does not establish semantic compatibility.

| Area | Committed overlap at observed SHAs | Expected integration handling / risk |
|---|---|---|
| Shared modified source | `lib/narrative/readerScope.ts` is the only same path changed on both sides from `d96a80b`. The three-way content needs a deliberate resolution. | Preserve both changes: FQ01's current persisted anchor fields/range validation, undo-history shape, and schema-compatible projection; APP-01's kind-matched pin filtering, reader-safe pin labels and `author-workspace-write` guard. Re-read the final APP commit because its dirty work may further change this contract. Add/retain tests for all combined invariants. Do not resolve with wholesale `ours` or `theirs`. |
| App composition | APP-01 changes `App.tsx`; FQ01 has no committed App.tsx change relative to the common ancestor. | Likely no textual conflict from the current commits, but FQ01 changes callbacks/controllers/types used by App. Recheck reader guard wiring, route/bridge sequencing, operation origin, explicit proposal-target behavior, hydration and single state ownership. |
| Schema/type contracts | APP-01 shares `readerScope.ts`; FQ01 updates strict schemas, persisted anchor fields, undo history and restore mappings across other paths. | Compile and run affected projection, recovery, workspace and integration tests. A textual merge is not proof the current-schema shapes agree. Do not alter schemas/manifest outside authorization. |
| Controller/persistence interfaces | Current committed path overlap is absent; APP-01 changes navigation/ticket/list/activity controllers while FQ01 changes persistence, API and narrative-domain seams. | Confirm APP caller signatures and report/ticket identities against FQ01 API payloads and controller invalidation. Preserve durable commit-before-publish, project queues/CAS, stale acknowledgements and project-delete invalidation. |
| Reader Perspective | Both branches change `readerScope.ts`; FQ01 also changes `StoryDevelopmentWorkspace.tsx` and reader-related engines/tests, while APP-01 adds `CompanionPinnedElements` and App-level gated actions. | Test future section/entity pins, same ID across kinds, generic restricted labels, allowed/unknown kinds, cutoff/world-time changes, blocked author writes, unchanged canonical pin records, exact section/entity eligibility, author-mode labels/actions, and R2 stale-session/target guards together. No broad retrieval-engine or FQ02/03 expansion. |
| Story Development R2 | FQ01 adds R2 changes in `StoryDevelopmentWorkspace.tsx`, `storyDevelopmentEngine.ts` and `wp04StoryDevQaReview.test.ts`; current APP-01 committed branch does not change those paths. | Preserve R2 stale/foreign-session, identity, target uniqueness/scope, fail-closed aggregate staging and draft-retention tests. Exercise these after integrating APP Reader/action guards. Do not infer complete multi-target provenance or browser save/reload; preserve SD-D01–D08. |
| Tests | No same test path in the two committed branch deltas. APP-01 adds `appTxxImprovement.test.ts`, modifies WP03 tests; FQ01 modifies WP04/WP08 tests and harness. | Run each focused suite and full flat suite. Add conflict-resolution regression coverage for combined readerScope/Story Development contracts where existing tests do not prove their interaction. Ensure test discovery remains `tests/*.test.ts`; do not weaken source guards to hide real behavior changes. |
| Dependency / lockfile | FQ01 changed `package-lock.json`; APP-01 made no committed or observed dirty manifest/lockfile change. | Accepted FQ01 lockfile is authoritative. Do a clean install from the integration candidate using that lockfile. Reject unexplained APP-01 manifest/lockfile changes at handoff; no dependency updates as part of merge resolution. |
| Deferred SD-D01–D08 | Recorded in FQ01 final `FINDINGS.md` and `REPORT.md`; the APP-01 contract excludes broad storage/E0–E3 and FQ03 work. | Carry forward verbatim and preserve ownership (SD-D01 to FQ02; SD-D02–08 to FQ03). APP-01 integration may not silently mark them solved. Reopen SD-D01 only with direct evidence that a supported canonical mutation fails to advance freshness revision. |

### Evidence classification

- **Committed and inspected:** exact parent/branch SHAs, merge base and commit counts; committed path overlaps and diffs above; FQ01 acceptance/deferred register; pinned assignment; all nine independent architectural-review documents.
- **Reported, not independently qualified in this preparation:** APP-01 implementation behavior, six initial investigations, current tests and metrics; these are in its dirty `PLAN.md`/`CHECKPOINT.md`/`FINDINGS.md` and must be re-evaluated from final commits and fresh execution.
- **Not established:** APP-01 final source/patch, any final APP reviewer conclusions, combined behavior, conflict resolution, combined test results, release readiness.

### CAS-01–15 integration crosswalk

The assignment groups CAS requirements as follows. This is an integration crosswalk, not a replacement for the APP-01 owner's required per-ID disposition. The owner’s dirty findings and current committed branch are not accepted as final evidence; after handoff, map every original ID to the final changed code, test/evidence, and disposition.

| CAS IDs | Assignment area | Integration check |
|---|---|---|
| CAS-01, CAS-08 | Reader projection / pin safety | Combine the FQ01 `readerScope.ts` anchor/schema behavior with APP-01's pin-kind, restricted-label, Reader write-gate and App wiring. Verify target, kind, cutoff and persisted-record invariants. |
| CAS-02, CAS-07, CAS-11 | Navigation guards, lifecycle and cross-cutting operation boundaries | Verify guarded action ordering, destination revalidation, project origin, stale completion behavior and no duplicate/stale bridge action. Do not weaken FQ01 durable authority. |
| CAS-03–CAS-06 | E3 proposal, metadata, draft retention and persistence failures | Verify explicit target resolution and canonical commit-before-publish with FQ01 schemas and persistence; exercise failures/reload; preserve author drafts and receipts without unapproved pruning. |
| CAS-09, CAS-11 | Operation origin/cancellation and containment | Verify project/revision attribution and exact requested ticket cancellation, including project deletion invalidation. CAS-11 appears in both assignment clusters; preserve both navigation/lifecycle and operation-related obligations rather than deduplicating it away. |
| CAS-10, CAS-12, CAS-15 | App behavior coverage and bounded extraction | Confirm behavior-level tests cover the composition seam, extracted UI owns no canonical state, and existing FQ01 paths/tests remain unchanged in meaning. |
| CAS-13, CAS-14 | Measured performance / preserve if no benefit | Use comparable post-integration measurements only if the environment permits; no performance gain is inferred from source size or line counts. |

CAS evidence remains a required handoff item and final integration-report checklist. If the assignment’s mapping does not name an individual CAS definition, do not invent one: follow the authoritative APP-01 register and retain its exact IDs.

## INT-02 — Recommended controlled integration

1. Wait for the APP-01 owner’s local commit handoff. Capture exact final commit SHA(s), branch/worktree, full `git status`, complete diff against its recorded `d96a80b` base, changed-file inventory, patch artifact/hash, APP-00–07/CAS dispositions, independent Evidence and Omission reviews, and command outputs. Keep the existing APP-01 worktree untouched.
2. Refresh local refs without publishing anything, verify `2603d8909838a2d09313e18a9bb430c299508851` is unchanged, and calculate merge-base, per-branch commit counts, path overlap and a read-only merge preview against the delivered APP commit. If its base/changed files differ from this snapshot, replace—not assume—the provisional inventory.
3. After the Architect’s explicit execution directive, create a **third isolated worktree** on a new integration-candidate branch from accepted FQ01 HEAD. Never rewrite/squash/amend FQ01 or the APP-01 owner’s history. Prefer a no-fast-forward merge of the delivered APP-01 commit(s) into this candidate so the two histories and FQ01 ancestry remain visible. Do not integrate into `main`.
4. Resolve only genuine three-way conflicts. For `readerScope.ts`, retain the union of FQ01 schema/anchor/undo corrections and APP-01 pin/action-scope behavior, checking against the final current contract and tests. Do not choose one side wholesale. Review every non-conflicting file whose consumers or types changed on the other branch.
5. Add narrowly scoped conflict-resolution tests only where the existing combined suites do not prove an invariant. Record each resolution with the two source blobs/SHAs and its test. Keep the candidate reversible and local until the Architect reviews the exact combined diff.

This is a proposed later procedure only. No merge preview mutation, merge, cherry-pick, conflict resolution, or integration test was performed in this preparation.

## INT-03 — Combined qualification sequence

Run after authorized integration and final conflict resolution, serially in the isolated candidate with synthetic fixtures and no provider calls. Record host/architecture, Node/npm versions, exact commit, command, exit code, test counts/failures and output artifact path.

1. **Clean dependency install:** `npm ci --no-audit --no-fund` from the accepted FQ01 manifest/lockfile. Confirm lockfile is the accepted FQ01 version and no APP-only dependency drift. Install afresh in the integration worktree; never copy `node_modules` from either source worktree. If install fails, preserve the exact error; do not repair dependencies as a side task.
2. **Typecheck:** `npm run typecheck`; require zero diagnostics. Report inherited failures only after comparison against the exact accepted FQ01 candidate under the same toolchain.
3. **Lint:** `npm run lint`; report all diagnostics and identify whether they exist on the FQ01 control.
4. **Focused behavioral suites:** run the flat-runner focused APP-01, Reader-scope, navigation/persistence, WP03, WP04 Story Development/R2, recovery/schema and WP08 suites. Include `tests/appTxxImprovement.test.ts`, `tests/wp03CreativeSessionsAndStudio.test.ts`, `tests/wp04StoryDevQaReview.test.ts`, and `tests/wp08FinalIntegrationAndRemediation.test.ts`; use exact file/script invocation discovered in the final branch's `package.json`. Verify reader kind matching, generic labels, no persisted-pin mutation, reader write block, failed/successful/rapid guarded navigation, project-A late save/report while B is active, missing explicit E3 target, failed metadata persistence/recovery, exact operation cancel, and R2 stale/foreign/ambiguous target protections.
5. **Full suite:** `npm test`; capture discovered suite count and every failing test/file.
6. **Production build:** `npm run build`; record chunk warnings and ensure no missing native dependency or new bundle regression is misreported as an APP behavior failure.
7. **Browser smoke:** `bash scripts/e2e-browser-smoke.sh` (E2E-A–I), then run isolated, synthetic App journeys for Reader pin visibility/cutoff/kind/author round-trip; failed and successful draft-guarded search/command/passage/Q&A navigation; project switch with delayed A completion and B state; missing E3 target and metadata-save recovery. Confirm zero provider/inference dispatches, page errors and console errors. Do not use personal data, credentials, cloud backup or live providers.
8. **Integration-specific checks:** `git diff --check`; verify FQ01-R2 tests remain present and pass; test the merged readerScope behavior including schema-valid anchor offsets and undo-history shape; inspect lockfile equality to FQ01; audit changed-file allowlist; confirm `SD-D01–D08` remain explicitly deferred. Add/execute only focused merge-regression tests required to prove a resolution.
9. **Independent review:** request distinct Evidence and Omission reviews of the exact integration diff after checks. Resolve substantive issues and rerun relevant checks. Architect’s final combined acceptance remains a separate gate; no FQ02 or release authorization follows automatically.

### Failure attribution protocol

Classify every final failure into one of four buckets and preserve its evidence:

| Classification | Attribution rule |
|---|---|
| **Historical baseline defect** | The same failure is present at `d96a80b`. Use a separate disposable control when feasible, on the same host/runtime/toolchain. Known historical lock/type/native-binary failures belong here until a later branch proves otherwise. |
| **FQ01 regression** | Behavior that passes on the accepted FQ01 control fails on the combined candidate. Verify the FQ01 behavior with the same test/fixture; do not mislabel it as an inherited baseline issue. |
| **APP-01 implementation defect** | The failure is introduced by the delivered APP-01 commits and reproduces independently of the merge resolution where the needed FQ01 contracts are available. Attribute using the final APP patch and focused behavioral test, not the pre-handoff report. |
| **Integration regression** | FQ01 control and APP-01 source behavior each pass their applicable controls, but the combined candidate fails. Localize to semantic interaction or conflict resolution, even if Git reported no textual conflict. |

Establish the clean accepted-FQ01 control from its exact commit using the same host, Node/npm, install command and runner; prior FQ01 evidence is historical, not a substitute. Record actual results on each control. If an APP-only test cannot run against FQ01 because the test or required code does not exist there, identify that limitation and use the nearest behavioral control rather than claiming a direct pass comparison. A failure before suite discovery (for example, the reported Lightning CSS binary error) is an environment/setup failure, not a behavioral assertion; report passed counts separately from unexecuted suites. Never “fix” a control to make comparison pass.

## INT-04 — Evidence and verification for this preparation

Read-only inspection confirmed merge-base `d96a80b…`, FQ01/APP-01 committed counts `7/2`, a single overlapping committed path (`lib/narrative/readerScope.ts`), and accepted FQ01’s SD-D01–D08 register. At the observed APP-01 snapshot, its worktree contained eight modified tracked files (+379/-79), untracked `FINDINGS.md` and `graft/`, and no staged changes. All nine independent-review documents at pin `85bde294429152a18c7454a5cd9eb824da4beb26` and the assignment at `7047756ddc903d3751df8d5dffdabe0ca21b68e3` were read. The complete status/path lists and limitations are recorded above.

This document was created in a separate local worktree from the accepted FQ01 HEAD. No application tests, install, build, browser journey or provider operation was required or run for this documentation-only preparation. No remote action occurred. The FQ01 worktree retains its pre-existing untracked `graft/` cache; the owner checkout’s pre-existing dirty/untracked files remain untouched.

## Six-cycle preparation ledger

| Cycle | Challenge | Evidence / decision | Result and remaining uncertainty |
|---|---|---|---|
| 1 — Scope and inventory | Avoid conflating committed diffs with active local edits. | Pinned assignment/review docs; Git graph and APP worktree status. | Common ancestor and path overlap established; final APP commit remains unknown. |
| 2 — Dependencies and alternatives | Preserve both baselines without rewriting either. | Two diverged histories; FQ01 is accepted and APP is historically based. | Recommend later third-worktree no-ff merge after explicit directive; no integration performed. |
| 3 — Contracts | Reconcile reader/schema/controller/persistence seams. | `readerScope.ts` is the only committed shared path; related contracts cross several other files. | Union-based deliberate resolution and behavior checks required; final APP work may alter this. |
| 4 — Failure/recovery challenge | Prevent regression in async, durable, privacy, and R2 behavior. | Assignment scenarios, APP checkpoint claims, FQ01 tests/limitations and deferred register. | Exact combined regressions listed; no runtime behavior claimed. |
| 5 — Usability/performance | Do not extend integration into feature/performance scope. | APP plan says profiling is blocked at historical baseline; FQ01 report documents existing bundle warning. | Measure after integrated environment runs; preserve editor lifetime unless measured/authorized. |
| 6 — Integration/review | Prevent premature merge, publication or release claim. | Architect explicitly gated integration on APP handoff plus directive. | Stop at preparation document; combined independent reviews and acceptance remain pending. |

## Outstanding gates

- APP-01 owner final local commits and complete evidence/reviewer handoff.
- Architect’s explicit integration execution directive.
- Fresh integrated qualification, merge-specific tests, Evidence review, Omission review and Architect acceptance.
- Remote publication, main merge, deployment, and release approval remain unauthorized/not granted.
