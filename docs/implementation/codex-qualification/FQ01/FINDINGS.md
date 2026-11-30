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

- **Priority:** P1 containment; deferred functionality tracked separately
- **Reproduction:** A whole-story segment contains one undivided prose block, while the old staging path selected `sectionIds[0]` and replaced only that section with all segment text.
- **Affected file:** `lib/narrative/development/storyDevelopmentEngine.ts`
- **Status:** Safely contained in FQ01 R1: a segment stages only with one section target and independently drafted sections preserve exact E3 targets. The engine deliberately fails closed for undivided prose spanning multiple sections. Exact editable per-section draft mapping is deferred FQ03; full multi-section expansion support is not complete.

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
- **Status:** Synthetic durable-storage tests cover exact targets, stale proposal checks, Creative Locks, failed-save non-mutation and simulated session reload. A real browser UI session reload remains unverified. R2 separately closes stale saved-session staging and aggregate target-integrity gaps.

### FQ01-R2-01 — Stale development sessions could acquire a fresh proposal base

- **Priority:** P1
- **Evidence:** Reproduced by a red regression before correction: a session at revision N could construct a proposal from the project at N+1.
- **Affected files:** `lib/narrative/development/storyDevelopmentEngine.ts`, `components/workspace/StoryDevelopmentWorkspace.tsx`
- **Status:** Builder requires matching project identity and base revision and checks the session's available source-section digest. It returns no proposal for stale or foreign sessions, retains the draft, and shows an explicit revalidation message.

### FQ01-R2-02 — Aggregate staging could silently omit invalid targets

- **Priority:** P1
- **Evidence:** Source-confirmed silent skip for a missing section; covered by regression alongside duplicate section targets, duplicate/invalid segment identities, missing selected identities and out-of-scope targets.
- **Affected files:** `lib/narrative/development/storyDevelopmentEngine.ts`, `tests/wp04StoryDevQaReview.test.ts`
- **Status:** All requested aggregate targets must resolve uniquely and remain in session scope; otherwise staging fails closed and retains the saved text.

### FQ01-R2-03 — Per-target source provenance is incomplete

- **Priority:** P2, accepted limitation for FQ01 closeout
- **Evidence:** The saved session digest is optional and covers only the first scoped section. A same-revision edit outside that anchor or a persisted segment target reassignment within a broad scope is not independently detected. Ordinary canonical project edits are blocked when `baseRevision` changes.
- **Affected files:** `lib/narrative/development/storyDevelopmentEngine.ts`, `shared/narrativeIntelligenceTypes.ts`
- **Status:** The Project Architect independently reviewed these cases and accepted them as documented limitations, tracked for FQ02/FQ03. The current UI has no segment-target reassignment control. Staging does not silently refresh revision or draft data. Older sessions without a digest rely on `baseRevision`.

### FQ01-R2-04 — Stale-draft recovery requires author action

- **Priority:** P2, accepted temporary containment
- **Evidence:** The draft textarea remains readable and editable when staging is blocked; the status message explains the stale-session block.
- **Affected file:** `components/workspace/StoryDevelopmentWorkspace.tsx`
- **Status:** Recovery is manual: the author reviews the current manuscript, creates a fresh development session and manually carries over/copies prose for revalidation. No automatic transfer or rebase is implemented. Exact revalidation and per-section target mapping remain deferred.

## Architect-deferred requirements

The Project Architect's final review accepted FQ01 and recorded these requirements for future coordinated assignments. They are not additional R2 defects or permission to start overlapping implementation:

- **SD-D01 / FQ02:** Verify that every supported canonical mutation advances the revision used by proposal freshness; elevate the residual same-revision drift concern if that invariant fails.
- **SD-D02 / FQ03:** Bind each draft target to its source version and digest using existing anchor/version contracts.
- **SD-D03 / FQ03:** Define safe compatibility for legacy sessions missing required provenance.
- **SD-D04 / FQ03:** Provide explicit author-controlled revalidation/rebase while retaining drafts; no silent refresh.
- **SD-D05 / FQ03:** Map multi-section draft prose to exact per-section targets and hunks.
- **SD-D06 / FQ03:** Keep persisted scope, generated expansion plan, actual source context and staged targets consistent.
- **SD-D07 / FQ03:** Investigate Rebuild Plan and preserve authored prose unless the author explicitly discards it.
- **SD-D08 / FQ03:** Verify browser UI save/reload, stale recovery and revalidation.

The architect also observed that switching to whole-story mode can leave a prior narrower `sectionIds` selection while constructing a broader expansion plan; R2 correctly rejects targets outside persisted scope. Review this as part of SD-D06. Release approval remains not granted.

## Recorded limitation

Story Lab view initialization was documented from `StoryLabWorkspace`: saved active sandboxes are selected; a project with none gets local form defaults; mount does not call the persistence callback; clicking `Create Sandbox` creates and saves the first sandbox. The prior manual smoke's “default local session created on open” note cannot distinguish an existing sample sandbox from a new write and is not treated as a verified mount-time mutation.
