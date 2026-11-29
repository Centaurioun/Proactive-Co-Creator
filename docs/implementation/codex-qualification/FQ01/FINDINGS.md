# FQ01 Findings

## Confirmed

### FQ01-01 — Clean install lock omits platform optional packages

- **Priority:** P1
- **Reproduction:** Node `v26.12.1`, npm `11.20.0`; clean `npm ci` failed with `EUSAGE` and listed platform packages omitted from the lock, including Tailwind Oxide, Lightning CSS, and esbuild binaries.
- **Affected file:** `package-lock.json`
- **Status:** Repaired using `npm install --package-lock-only --ignore-scripts --no-audit --no-fund`; resolver added the omitted platform records without changing package versions or manifest declarations. Clean `npm ci` then passed.

### FQ01-02 — Story Development editor passes the wrong value to the segment updater

- **Priority:** P1
- **Reproduction:** `updateWholeStoryExpansionSegment` requires a segment-plan array, but title/target/outline/draft callbacks pass the whole `StoryDevelopmentSession`. Strict TypeScript reports the mismatch at those call sites; at runtime the updater would call `.map` on the session object.
- **Affected file:** `components/workspace/StoryDevelopmentWorkspace.tsx`
- **Status:** Repaired; targeted tests and manual UI inspection passed. Reload-level browser persistence still needs dedicated end-to-end verification.

### FQ01-03 — Multi-section expansion can replace only the first section

- **Priority:** P0
- **Reproduction:** `buildUnifiedProposalFromWholeStorySegments` builds one manuscript hunk per plan segment, chooses `sectionIds[0]`, and puts the full segment draft into that single section replacement. A multi-section segment can therefore erase or misplace content from its other sections if applied.
- **Affected file:** `lib/narrative/development/storyDevelopmentEngine.ts`
- **Status:** Repaired; multi-section segment staging is disabled and combined staging is disabled when any drafted segment lacks exactly one section target. Unit regressions cover rejection and safe single-section staging.

### FQ01-04 — Strict typecheck fails at baseline

- **Priority:** P1
- **Reproduction:** `npm run typecheck` reports 61 TypeScript diagnostics across nine files on Node `v26.12.1` / npm `11.20.0` after clean installation.
- **Affected files:** `components/workspace/StoryDevelopmentWorkspace.tsx`, `lib/narrative/readerScope.ts`, `lib/narrative/review/analysisRunEngine.ts`, `lib/narrative/recovery/fullFidelityRecovery.ts`, `lib/narrative/creative/advancedCreativeTools.ts`, `lib/narrative/sample/saltLedgerSample.ts`, `lib/narrative/development/storyDevelopmentEngine.ts`, `lib/narrative/storyLab/storyLabEngine.ts`, `lib/narrative/qa/storyQaEngine.ts`.
- **Status:** Story Development subset resolved; final typecheck reports 48 remaining diagnostics across six files: `readerScope.ts`, `analysisRunEngine.ts`, `fullFidelityRecovery.ts`, `advancedCreativeTools.ts`, `saltLedgerSample.ts`, and `storyLabEngine.ts`. These unrelated schema/model mismatches are recorded for separate follow-up.

### FQ01-05 — Legacy rate-limit test expects removed route

- **Priority:** P2
- **Reproduction:** Full `npm test`; `tests/independentAuditRemediation.test.ts:532` expects `/api/generate/story` to return 200 but the request receives 404.
- **Status:** 670/671 tests pass; no production API route edits were made in FQ01. Separate contract/test follow-up needed.

### FQ01-06 — Automated browser smoke selector is stale

- **Priority:** P2
- **Reproduction:** `scripts/e2e-browser-smoke.sh` E2E-A waits 30 seconds for `banner` scoped Projects button; current M6 UI exposes Projects outside that banner.
- **Status:** Automated smoke incomplete. Manual browser inspection rendered the assigned primary views, Search, AI Settings, Story Lab, and Recovery Assistant without live provider calls. Opening Story Lab created its default local session; no manuscript content was altered.
