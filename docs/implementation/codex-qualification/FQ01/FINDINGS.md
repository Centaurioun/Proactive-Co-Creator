# FQ01 Findings

## Confirmed

### FQ01-01 — Clean install lock omits platform optional packages

- **Priority:** P1
- **Reproduction:** Node `v26.12.1`, npm `11.20.0`; clean `npm ci` failed with `EUSAGE` and listed omitted platform packages, including Tailwind Oxide, Lightning CSS, and esbuild binaries.
- **Affected file:** `package-lock.json`
- **Status:** Repaired in the initial FQ01 implementation using npm's resolver. It added 45 package records and removed 39, with no package version or manifest changes. Clean installs pass on the tested Node 22.13.0, 22.23.5, 24.22.3, and supplementary 26.12.1 matrix on macOS arm64.

### FQ01-02 — Story Development editor passed the wrong value to the segment updater

- **Priority:** P1
- **Reproduction:** `updateWholeStoryExpansionSegment` requires a segment-plan array, but title/target/outline/draft callbacks passed the whole session object. The updater would call `.map` on the session at runtime.
- **Affected file:** `components/workspace/StoryDevelopmentWorkspace.tsx`
- **Status:** Repaired in the initial FQ01 implementation; edits now update the persisted plan array. Unit regressions cover segment editing.

### FQ01-03 — Multi-section expansion could replace only the first section

- **Priority:** P0
- **Reproduction:** A whole-story segment contains one undivided prose block, while the old staging path selected `sectionIds[0]` and replaced only that section with all segment text.
- **Affected file:** `lib/narrative/development/storyDevelopmentEngine.ts`
- **Status:** Repaired in the initial FQ01 implementation. A segment can be staged only when it targets exactly one section; multiple independently drafted sections retain exact E3 targets. Tests cover the blocked combined draft and valid one-to-one section mapping.

### FQ01-04 — Strict typecheck failed at baseline

- **Priority:** P1
- **Reproduction:** Baseline `npm run typecheck` reported 61 diagnostics across nine files. After the first FQ01 implementation, 48 cross-schema/model diagnostics remained.
- **Affected files:** `lib/narrative/readerScope.ts`, `lib/narrative/review/analysisRunEngine.ts`, `lib/narrative/recovery/fullFidelityRecovery.ts`, `lib/narrative/creative/advancedCreativeTools.ts` (baseline Story Lab schema producers), `lib/narrative/sample/saltLedgerSample.ts`, and `lib/narrative/storyLab/storyLabEngine.ts` (baseline proposal impact categories), plus the original Story Development files.
- **Status:** Resolved in FQ01 R1. Current typecheck reports zero diagnostics on Node 22.13.0, 22.23.5, 24.22.3, and 26.12.1. Fixes align call sites and schemas with actual persisted/input shapes; compiler settings and schema strictness were preserved.

### FQ01-05 — IA-13 rate-limit test once received 404

- **Priority:** P2
- **Reproduction:** An earlier full suite observed a single 404 for the test's legacy `/api/generate/story` request.
- **Status:** Not reproduced in the focused IA-13 rerun or final full suite. The final suite passes 672/672 without a route or expectation change; no source correction was supported by evidence.

### FQ01-06 — Automated browser smoke selectors were stale

- **Priority:** P2
- **Reproduction:** The old E2E-A selector scoped the Projects button under a banner that no longer contains it. The remaining script also used the old Plan button and stale form/button names.
- **Affected file:** `scripts/e2e-browser-smoke.sh`
- **Status:** Corrected to current M6 controls. E2E-A through E2E-I passed in the final Chromium run with zero page/console errors and zero blocked provider requests.

### FQ01-07 — E2E-F counted a derived index-cache write as a canonical write

- **Priority:** P2
- **Reproduction:** The smoke script instrumented every `IDBObjectStore.put`. A read-error test observed an unrelated write to the derived `narrative-memory-index` cache, then reported it as an unsolicited project-record save.
- **Affected file:** `scripts/e2e-browser-smoke.sh`
- **Status:** Corrected the counter to observe only the canonical `projects` store and reset it before injecting the read fault. E2E-F now confirms that an IndexedDB read error and offline edit cause no project-store put, then verifies read recovery.

### FQ01-08 — Story Development durable session behavior and E3 targets needed stronger qualification

- **Priority:** P1
- **Reproduction:** The previous tests covered plan construction and unsafe multi-section staging but did not qualify the current schema's exact target preservation, stale revision blocking, Creative Lock enforcement, failed durable save, or reload of a saved session.
- **Affected files:** `tests/wp04StoryDevQaReview.test.ts`
- **Status:** Added exact per-section E3 assertions, stale revision and hard-lock blocks, failed-save canonical non-mutation, and a successful session save followed by fake IndexedDB reload after simulated process restart. A real browser UI save/reload path remains unverified.

## Recorded limitation

Story Lab view initialization was documented from `StoryLabWorkspace`: saved active sandboxes are selected; a project with none gets local form defaults; mount does not call the persistence callback; clicking `Create Sandbox` creates and saves the first sandbox. The prior manual smoke's “default local session created on open” note cannot distinguish an existing sample sandbox from a new write and is not treated as a verified mount-time mutation.
