# Refactoring roadmap

This is a proposal, not an implementation plan approved by the owner. It follows the Writing Plans principle of explicit work units, dependencies, behavior to preserve and acceptance evidence. No product code was changed during this review.

## Phase 0 — Close Reader-mode pin disclosure

- **Objective:** Ensure reader-facing companion content exposes only permitted pins and targets.
- **Findings:** AAR-01, AAR-04.
- **Files/responsibilities:** `App.tsx` companion pin rendering; `lib/narrative/readerScope.ts` projection contract only if a reusable helper is needed; focused test in existing `tests/` flat runner.
- **Prerequisites:** Decide whether custom pin labels on otherwise permitted targets are trusted or should be replaced/hidden in Reader mode.
- **Boundary:** UI derives `visiblePins` from `readerProjection.permittedSectionIds` and `permittedEntityIds` or a reader-scoped view; persisted records remain unchanged.
- **Preserve:** Author-mode pin creation, removal, project-scoped persistence, local Reader filtering of other views.
- **Required tests/evidence:** Future section pin hidden; future entity pin hidden; allowed pins render and navigate; reader cutoff and world-time filter cases; custom spoiler label behavior explicitly pinned.
- **Risk/rollback:** Low, display-only. Revert view filtering if it breaks Author mode; never mutate source pins as a side effect.

## Phase 1 — Align UI state changes with guarded navigation

- **Objective:** Avoid stale/dismissed UI state if a guarded navigation action does not run.
- **Findings:** AAR-02, AAR-04.
- **Files/responsibilities:** `App.tsx` search and command-palette handlers; `lib/controller/navigationFlush.ts` only if the contract needs a return value or richer outcome; App integration tests.
- **Prerequisites:** Decide which overlays should remain open on failed navigation and which dismissal is independent.
- **Boundary:** Destination-specific state setters execute inside the action passed to `navigateWithFlush`; preserve independent close behavior for non-navigation actions.
- **Preserve:** Draft data on failed flush, existing IME/restore guards, successful route and focus/session selection.
- **Required tests/evidence:** Failed flush leaves current route and intended overlay/selection state coherent; successful flush commits draft before route; IME and restore block; no stale target opens on a later unrelated navigation.
- **Risk/rollback:** Low. Revert call-site grouping without weakening the helper’s guard.

## Phase 2 — Qualify root-owned seams

- **Objective:** Establish behavior-level tests for root contracts before any structural move.
- **Findings:** AAR-04, AAR-06.
- **Files/responsibilities:** `tests/w4AppOrchestrationRegressions.test.ts` or a focused new test; test setup only if current runner can support React after proper dependencies are available.
- **Prerequisites:** Isolated dependency installation/CI environment with React present; do not modify lockfiles just for this review.
- **Boundary:** Test actual composition/callback effects at the smallest practical rendered/browser layer; retain unit tests for pure helpers.
- **Preserve:** Existing flat test runner and synthetic-only test data.
- **Required tests/evidence:** Reader pin and failed draft navigation journeys plus one existing project/persistence route smoke. Report exact browser/runtime boundary.
- **Risk/rollback:** Medium if introducing heavy browser setup. Prefer a narrow existing harness; if none is feasible, state the limitation rather than claiming integration coverage.

## Phase 3 — Incremental composition extraction (optional)

- **Objective:** Reduce cross-workflow review burden without creating duplicate project state.
- **Findings:** AAR-05.
- **Files/responsibilities:** Start with a cohesive component such as companion content or Project Hub route composition; new component owns rendering only, App retains project state and commands.
- **Prerequisites:** Phase 0–2 behavior tests and an extraction boundary with stable props.
- **Boundary:** Move JSX and local presentation-only helpers first; don't move persistence, ticket authority or shared project state in the same change.
- **Preserve:** Exact workspace content, Reader projections, navigation flush, errors/retry/loading states, responsive semantics, keys and callback ordering.
- **Required tests/evidence:** Before/after route behavior tests; source diff review; typecheck/build in a dependency-complete environment; project-switch/draft smoke.
- **Risk/rollback:** Medium. Extract one region per change and revert independently. Do not add context/reducer abstractions unless an observed duplication justifies them.

## Phase 4 — Measure, then optimize

- **Objective:** Decide whether alternative compare rendering, hidden editor reconciliation or bundle loading warrants work.
- **Findings:** AAR-03 and rejected hypothesis AAR-07.
- **Files/responsibilities:** Profile current `App.tsx`, `alternativeProjectEngine.ts`, child render behavior and built Vite chunks; no implementation target until evidence exists.
- **Prerequisites:** Representative synthetic small/large projects, reproducible browser and build environment.
- **Boundary:** Capture baseline render count/time, main-thread time and emitted transfer size before proposing code changes.
- **Preserve:** Editor draft/selection continuity, comparison invalidation on either project revision, lazy-load recovery behavior.
- **Required tests/evidence:** Profile traces and build analyzer output with project sizes/tool versions; if changed, repeat exact measurement and add cache invalidation test.
- **Risk/rollback:** Low to medium; performance changes can regress stale-data behavior or add loading delay. Keep each measured optimization reversible.

## Immediate correctness vs optional structure/performance

- **Immediate correctness:** Phases 0 and 1.
- **Regression qualification:** Phase 2.
- **Optional structural improvement:** Phase 3, only as future changes need it.
- **Measured performance work:** Phase 4, only if a baseline shows material cost.
