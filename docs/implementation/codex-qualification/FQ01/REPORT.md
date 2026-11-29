# FQ01 — Engineering Baseline & Runtime Stabilization Report

**Assignment:** `PCC-CODEX-FQ01`
**Baseline:** `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`
**Branch:** `codex/fq01-baseline-stabilization`
**Runtime:** Node `v26.12.1`, npm `11.20.0`
**Date:** 2026-11-29

CodeScene-informed observations from the Project Architect have been recorded in [CODESCENE-REMEDIATION.md](../CODESCENE-REMEDIATION.md), with the exact analyzed commit and some per-file change-frequency metrics explicitly marked unknown.

## Summary

FQ01 repaired a reproducible clean-install lockfile failure and a Story Development editor/staging defect. Story Development's edited paths now typecheck, and regression tests cover preview construction, segment editing, and the multi-section staging guard. The qualification is **not fully green**: strict typecheck still reports 48 out-of-scope schema/model diagnostics; the full test suite has one unrelated failing legacy rate-limit test; and the scripted browser smoke is blocked by a stale navigation selector. No release approval is implied.

## Changes

- Regenerated `package-lock.json` after clean `npm ci` failed with `EUSAGE` because npm could not find platform-specific optional dependency lock records (Tailwind Oxide, Lightning CSS, and esbuild). Resolver comparison found 45 package records added and 39 removed, with zero version changes and no `package.json` changes. A subsequent clean `npm ci --no-audit --no-fund` installed 292 packages successfully.
- Replaced the ambiguous Story Development preview builder overload with the single `(sections, plan)` contract and removed duplicate singular count aliases.
- Fixed Story Development's segment title, target, outline, and draft callbacks to update the persisted plan array through the session updater. Corrected chapter word count fields.
- Prevented undivided prose for a multi-section segment from being staged as one-section replacement. The UI disables unsafe segment and aggregate staging and explains why; single-section staging remains supported.
- Corrected token-usage field reads in Story Development and Story Q&A to use provider-reported input usage with the existing actual-prompt fallback.
- Added targeted regression coverage in `tests/wp04StoryDevQaReview.test.ts`.

## Verification evidence

| Check | Result | Evidence and limits |
|---|---|---|
| Clean install before lock repair | FAIL, reproduced | npm `EUSAGE`, omitted platform optional package records. |
| Clean install after lock repair | PASS | `npm ci --no-audit --no-fund`; 292 packages installed. npm emitted an install-script notice; no scripts were manually invoked. |
| `npm run lint` | PASS | Final source state. |
| `npm run typecheck` | FAIL, 48 diagnostics | Final source state. There are no remaining diagnostics in `StoryDevelopmentWorkspace.tsx`, `storyDevelopmentEngine.ts`, or `storyQaEngine.ts`. Remaining diagnostics are in `readerScope.ts`, `analysisRunEngine.ts`, `fullFidelityRecovery.ts`, `advancedCreativeTools.ts`, `saltLedgerSample.ts`, and `storyLabEngine.ts`; they concern cross-domain schema/model mismatches and were left for follow-up rather than broadening this assignment. |
| Focused Story Development/QA test | PASS, 7/7 | New test failed before fix by producing a replacement against only `sec-1` from a segment targeted at `sec-1` and `sec-2`; passed after fix. |
| Focused Story Development + WP08 tests | PASS, 15/15 | `tsx --test tests/wp04StoryDevQaReview.test.ts tests/wp08FinalIntegrationAndRemediation.test.ts`. |
| `npm test` | FAIL, 670/671 | One existing `IA-13` rate-limit test in `tests/independentAuditRemediation.test.ts:532` received 404 where it expects 200 from legacy `/api/generate/story`. No production route changes were made in this work. The other 670 tests passed. |
| `npm run build` | PASS | Production bundle built; existing warning remains for >500 kB chunks (main JS 1,751.29 kB). |
| Automated browser smoke (`scripts/e2e-browser-smoke.sh`) | FAIL / incomplete | E2E-A timed out after 30 seconds looking for a `banner`-scoped `Projects` button. The running M6 shell exposes Projects as a button outside that expected banner selector. The script did not exercise the remaining flows; no page errors were recorded, and its two console 500s came from its deliberate API blockers. |
| Manual local browser smoke | PARTIAL PASS | Chromium in the in-app browser rendered Projects, Write, World, Creative Studio, Story Development, Review, Search, AI Settings, Story Lab, and Recovery Assistant. Inspected controls/state only; no generation, backup, restore, export, provider setup, or external call was triggered. The app showed its pre-existing sample workspace and no cloud backup. Opening Story Lab created its default local session; this browser-state side effect is disclosed here. No manuscript was entered or changed. |

The server health endpoint was checked with a dummy `GEMINI_API_KEY=fq01-disabled-sentinel` sentinel solely to start the UI smoke server. It is not a credential. The server reports configured based on presence; this did not establish provider reachability and no AI request was made.

## Findings and disposition

- **FQ01-01:** clean install lock omission — repaired.
- **FQ01-02:** segment editor used an incompatible updater input — repaired with durable session update path and targeted regression.
- **FQ01-03:** combined multi-section prose could replace only its first section — fail-closed staging guard and explanatory UI added.
- **FQ01-04:** baseline strict typecheck failure — in-scope Story Development errors resolved; 48 cross-domain type diagnostics remain out of scope.
- **FQ01-05:** full suite has one unrelated legacy rate-limit test failure — recorded for a separate assignment.
- **FQ01-06:** scripted browser smoke uses a stale selector and stops at E2E-A — recorded; a manual credential-free UI pass covered the assigned visible entry points but not end-to-end persistence, provider behavior, or full scripted workflows.

## Limitations and next work

1. Resolve the remaining 48 strict TypeScript diagnostics as a separately scoped schema/model remediation, without weakening `tsconfig` or compiler gates.
2. Review the legacy IA-13 route expectation against the current API contract and repair the test or implementation in a separate bounded task.
3. Update browser smoke selectors to the current M6 shell, then rerun the full browser suite; the current run is not a pass.
4. Qualify persisted segment edits across an actual reload with dedicated browser coverage. Unit regressions cover plan mutation and unsafe staging, but this report does not claim that full browser reload scenario was exercised.
5. Remove the default Story Lab session created during the manual feature-open smoke only if the owner explicitly wants that local test data removed.

No push, merge, deployment, live-provider call, or release approval occurred. The CodeScene register records reported metrics as historical leads because job 8653033's source SHA is not verified; the App.tsx analysis items remain follow-up hypotheses rather than confirmed FQ01 defects.
