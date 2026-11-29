# Findings register

All locations refer to source baseline `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`. Severity describes user/product or engineering consequence, not confidence. Confidence describes strength of the source/test trace. No finding below was runtime reproduced.

## AAR-01 — Reader companion pin strip bypasses the scoped projection

- **Classification:** SOURCE-CONFIRMED DEFECT (source-visible projection bypass; runtime disclosure unverified)
- **Severity:** Moderate, provisional on Reader mode treating this companion strip as reader-facing
- **Confidence:** High
- **References:** `App.tsx:783–803,2859–3014`, especially `2961–2994`; `lib/narrative/readerScope.ts:481–495,742–766`; `tests/wp04NarrativeIntelligence.test.ts:456–477`.
- **Execution path:** The app computes a `readerProjection`; adjacent scene/entity and Story Bible views use filtered projection fields. The pinned strip always maps `activeProject.narrative?.pinnedElements` and displays each `pin.label`. The existing reader-scoped project builder filters pinned elements by `permittedSectionIds` or `permittedEntityIds`, but this render path does not consume that scoped project or filter list. The builder currently accepts a pin when its `targetId` is in either permitted-ID set without also requiring `pin.kind` to match that set; any reused helper should enforce the pin-kind relationship.
- **Trigger/preconditions:** Companion pane is open with pinned elements present and Reader mode / a restrictive world-time scope is active; at least one pin targets a section/entity outside the permitted boundary.
- **Impact:** A stored label can reveal a future plot point, character or scene title even though neighboring Reader views withhold the target. Pin clicks also use the original target ID. This is a source-confirmed UI projection bypass; whether it is an actual user-visible disclosure depends on the intended Reader-mode contract for the project-wide pin strip. It is not a server authorization bypass.
- **Why design may exist / alternative:** The strip was introduced as a project-scoped convenience (`D7`) and may have been intended to remain a general author utility. However, it is rendered in a pane that otherwise consistently uses Reader projections, and the scoped project builder specifically filters pins. The label may itself contain spoilers even when its target is allowed; target filtering alone cannot guarantee spoiler-safe free text.
- **Protection/tests:** `buildReaderScopedProjectView` filters target IDs; tests exercise section, entity, Story Bible and Q&A boundary behavior but do not assert companion pin rendering. `App` passes `readerProjection` to multiple children, but this strip bypasses it.
- **Recommended action:** Derive the rendered pin list from the reader-scoped project or filter by both `pin.kind` and the corresponding permitted target ID; ensure click targets are restricted by the same list. Decide whether custom pin labels must be hidden/replaced in Reader mode, including on allowed targets.
- **Verification:** Add a component/browser test with a future section pin, future entity pin, permitted pin and a permitted target with a spoiler-bearing custom label; assert visibility and click behavior at cutoff values before/after the boundary.
- **Dependencies and risks:** Keep author-mode pin management intact. A narrow display projection is reversible. Do not mutate persisted pins or assume target filtering sanitizes user-authored labels.

## AAR-02 — Guarded navigation has pre-guard UI side effects

- **Classification:** SOURCE-CONFIRMED DEFECT
- **Severity:** Low
- **Confidence:** High for the search-modal case; medium for other state updates’ downstream effect.
- **References:** `App.tsx:348–359,3200–3214,3267–3315`; `lib/controller/navigationFlush.ts:42–92`; `tests/wp01PersistenceAndRecovery.test.ts:48–72`.
- **Execution path:** `navigateWithFlush` returns `void` while invoking an async helper. The helper does not call its action after a dirty-draft flush failure. The search result callback first calls `setShowSearchModal(false)` and only then calls `navigateWithFlush` to change workspace. Command-palette callbacks similarly set session, subview or initial-hub state before guarded navigation (`3288–3314`).
- **Trigger/preconditions:** Dirty manuscript, failed/missing durable flush, IME composition or active restore; user chooses a search result or one of the affected command-palette destinations.
- **Impact:** Workspace transition is rejected, but the search closes while the user remains on the original workspace. Other pre-set selection state can persist despite navigation failure. The manuscript remains protected; no data loss was established.
- **Why design may exist / alternative:** Closing a search dialog may be intentionally independent from navigation, but the failed transition notification says the user stays with the open draft. Command-palette child behavior may also close itself independently; only the parent state mutation is source-confirmed here.
- **Protection/tests:** The helper correctly blocks transition and tests cover flush success/failure and guard ordering (`wp01PersistenceAndRecovery.test.ts:20–117`). Those tests do not exercise App callback ordering.
- **Recommended action:** Put state changes belonging to the destination inside the guarded action; when dismissal is an independent action, document that intent and ensure failed navigation leaves a usable recovery path.
- **Verification:** Render App with a dirty draft and a controlled failing `flushDraftRef`; invoke search result and command palette callbacks; assert current workspace, modal state, focused target and draft contents. Repeat with successful flush and IME/restore guards.
- **Dependencies and risks:** Preserve modal-dismissal semantics for non-navigation actions. Avoid making `navigateWithFlush` return a boolean unless call sites need the result; prefer transactionally grouping destination state changes.

## AAR-03 — Alternative comparison is an unmeasured repeated-render cost

- **Classification:** PERFORMANCE HYPOTHESIS
- **Severity:** Low pending evidence (potentially medium only if profiling shows user-visible blocking)
- **Confidence:** High that calculation occurs in the render branch; low that it is perceptible.
- **References:** `App.tsx:3058–3119`, especially `3068–3078`; `lib/narrative/multiverse/alternativeProjectEngine.ts:886`.
- **Execution path:** While the companion is in `alternative-compare`, parent renders filter saved projects twice, select a target, and synchronously call `compareProjectsLocally`. Parent state changes unrelated to the comparison can re-enter this render branch.
- **Trigger/preconditions:** Companion comparison is active; project list or unrelated App state changes cause renders; projects have enough sections/entities for local diff work to matter.
- **Impact:** Repeated synchronous work may consume main-thread time for larger projects. No measured bottleneck, bundle impact or user delay was found.
- **Why design may exist / alternative:** This is a simple inline derivation in an infrequent utility view; ordinary projects may be small, and React may render infrequently enough that no user effect exists.
- **Protection/tests:** Domain comparison is extracted into a pure engine. No profile or performance threshold test was found in this bounded pass.
- **Recommended action:** Do not optimize preemptively. Profile commits and main-thread time with representative increasing project sizes. If material, memoize the target and diff by active/target project revisions or move the comparison into a focused child.
- **Verification:** React Profiler + browser performance trace for repeated unrelated state updates with the comparison open; record input size, render count and time. Preserve invalidation on either project revision/identity.
- **Risks:** Stale diff if memoization keys omit revisions; extra abstraction/loading complexity may outweigh savings for small projects.

## AAR-04 — Inspected App interaction seams have limited behavior coverage

- **Classification:** STATIC RISK
- **Severity:** Medium regression-detection risk
- **Confidence:** High for the inspected direct App tests; medium for repository-wide coverage because not every indirect test path was audited.
- **References:** `tests/w4AppOrchestrationRegressions.test.ts:82–100,456–487`; `tests/releaseQualification.test.ts:69+`; `tests/startupAnalysisProviderBoundary.test.ts:78+`; `tests/wp01PersistenceAndRecovery.test.ts:20–117`; App integration ranges referenced in AAR-01 and AAR-02.
- **Evidence:** The direct render test covers narrow server-render startup resilience; selected App contracts use source-text assertions. Important helper tests exercise controller behavior but not necessarily App callback wiring/ordering. The two findings above illustrate seams not protected by those helper tests. This finding is limited to the inspected App interaction seams; the repository-wide indirect test surface was not exhausted.
- **Trigger/preconditions:** A refactor or feature changes App-level wiring, callback order, reader-filter usage or navigation sequencing.
- **Impact:** A unit/helper suite can remain green while user-visible composition is inconsistent. This is a testability/evolution risk, not proof current flows broadly fail.
- **Alternative explanation:** App is intentionally an integration shell and lower-level logic is tested in domain/controller modules; source contract assertions may be a temporary practical choice in the flat runner.
- **Existing protections:** Targeted controller, reader-projection, persistence and import tests exist. Project spec quality section requires synthetic fixtures and affected journeys.
- **Recommended action:** Add focused rendered or browser tests only for critical root-owned seams: Reader-mode pin visibility and dirty-draft guarded navigation. Keep pure-controller tests for policy logic; reduce reliance on source substring tests where a small behavior-level seam is feasible.
- **Verification:** Demonstrate test failure with the bypass/state-ordering behavior, then pass after bounded correction; verify helper and App seam separately.
- **Dependencies and risks:** The current checkout lacks React/tsx dependencies, so installing dependencies or using a browser harness must be a separately isolated test setup; don't confuse source-characterization tests with runtime coverage.

## AAR-05 — Root coordination has growing cross-workflow change cost

- **Classification:** DESIGN IMPROVEMENT
- **Severity:** Medium maintainability concern
- **Confidence:** High that responsibilities and state are centralized; impact is architectural judgment.
- **References:** `App.tsx:201–303,336–359,422–622,723–767,1144–1603,1622–3320`.
- **Evidence:** One component owns root project/undo state, dozens of UI states, navigation policy, project lifecycle handlers, workflow sequencing, derived views and render wiring for Write, World, Studio, Develop, Review, Import, Projects, companion and modals. This is demonstrated scope, not a complexity score.
- **Trigger/preconditions:** New cross-workspace features, fixes touching shared persistence/navigation state, or parallel edits to distant portions of the render tree.
- **Impact:** More callbacks and latent state coupling to reason about; increased review burden and risk of inconsistent projection/flush wiring.
- **Why it may exist / alternative:** Shared active project state and user journeys span every workspace; central composition prevents duplicate sources of truth. Dedicated controller hooks already extract meaningful behavior.
- **Protections:** Explicit domain modules, injected controller dependencies, component props, lazy routes and pure engines provide seams. Product architecture doc names App as composition root and rejects a mega reducer/state-library addition.
- **Recommended action:** Retain App as the single project/workspace composition point; optionally extract cohesive render boundaries or small command modules once testable interfaces are clear. Extract state ownership only with evidence of duplicated ownership or a concrete testability problem.
- **Verification:** For each extraction, compare behavior and props across affected routes; preserve navigation flush, reader projection, durable commit-before-publish and project selection invariants. Add focused tests before moving callbacks.
- **Risks:** Creating duplicate source-of-truth state, bypassing guards, expanding props/context abstractions or moving policy without clear ownership. Smaller files alone are not success criteria.

## AAR-06 — Source-text App contracts do not fully establish behavior

- **Classification:** DESIGN IMPROVEMENT
- **Severity:** Low to medium test-maintenance concern
- **Confidence:** High for the located source tests.
- **References:** `tests/w4AppOrchestrationRegressions.test.ts:456–487`, `tests/releaseQualification.test.ts`, `tests/startupAnalysisProviderBoundary.test.ts`.
- **Evidence:** Several tests assert source patterns or ordering in `App.tsx`. Such checks can preserve a desired code shape without proving the rendered callback runs under failed storage/draft/reader conditions.
- **Trigger/preconditions:** Implementation is reorganized but semantically wrong, or source assertion is satisfied while runtime branch behavior regresses.
- **Impact:** False confidence and refactor friction; not evidence that those tests are currently failing or useless.
- **Alternative explanation:** A source guard is inexpensive and can enforce a release contract while full React setup is unavailable.
- **Action/verification:** Keep source guards for structural release constraints when intentional; pair them with focused runtime tests at the narrowest feasible seam for behavior requirements.

## AAR-07 — Rejected: file size or hidden editor alone proves a defect

- **Classification:** REJECTED HYPOTHESIS
- **Severity:** None
- **Confidence:** High that source alone cannot substantiate performance impact.
- **References:** `App.tsx:1911–1976`; full component span `201–3320`.
- **Reason:** The hidden editor remains mounted, plausibly to preserve draft/editor state; its render cost was not measured. Likewise, 3,322 physical lines do not establish a correctness defect. Treat hidden-child render cost as a measurement question only if profiling identifies a problem; conditional unmounting could risk draft or selection loss.
