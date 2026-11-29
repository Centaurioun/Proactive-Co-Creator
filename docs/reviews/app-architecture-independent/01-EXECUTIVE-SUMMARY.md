# Executive summary

## Conclusion

At `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`, `App.tsx` is a deliberately broad application shell that coordinates project state, workflow navigation and shared UI. It also contains meaningful existing boundaries: project persistence, durable actions, narrative actions, canonical plan handlers and AI planning are supplied by dedicated controller hooks; proposal, reader-scope, export and project-diff behavior use domain modules. Some heavy screens are lazy-loaded with recoverable chunk boundaries.

The main architectural weakness is the amount of cross-cutting state and callback sequencing concentrated in the root component. This increases review and regression cost, but file size alone does not prove a functional defect. The strongest evidence-backed findings are narrow and actionable:

1. The companion pinned-elements strip reads raw project pins and displays their labels even when a restrictive Reader projection is active. This is a source-confirmed projection bypass; its severity as a user-visible spoiler depends on whether the project-wide pin strip is intended to obey Reader mode. Treat as a moderate, provisional local disclosure concern.
2. Some callbacks mutate UI state before `executeNavigationWithFlush` has succeeded. In particular, a search result closes the search modal before navigation; if a dirty-draft flush fails, the user remains on the old workspace with the search closed. This is a low-severity state-transition defect; the draft itself remains protected.
3. The inspected App interaction seams have limited behavior-level coverage relative to their coordination role. Existing controller tests provide valuable lower-level protection, but do not prove every App callback is wired and sequenced correctly. This is bounded to the inspected seams, not an exhaustive repository-wide test audit.
4. The alternative-project companion comparison is recomputed inline during parent render. This is a performance hypothesis only; profiling is required before an optimization decision.

No defect was independently reproduced through an application/test execution. The test attempt in the agent investigation could not import React because dependencies are absent in the isolated checkout. Source-confirmed means the relevant control/data path is directly visible and consistent with an explicit code contract; it does not claim browser reproduction.

## Strengths to preserve

- Hydration gates prevent writes from racing an unresolved or failed IndexedDB read.
- Durable changes use explicit persistence results and revision expectations; proposal application publishes canonical state only after successful persistence.
- Draft-aware navigation handles IME composition, pending restore, failed save, and rechecks guards after awaiting the save.
- Reader-scoped projections filter a broad set of project data and are passed into reader-facing views.
- AI work has scoped ticket authority and invalidation paths; lazy-loaded workspaces have loading and retry boundaries.
- Product requirements explicitly preserve existing capabilities, local-first storage, author control, and honest failure reporting.

## Recommended strategy

Use a conservative, staged strategy. First close the pin disclosure path and the pre-guard state changes, with tests that exercise the real App boundary and existing projection/flush helpers. Then leave `App` as the shared-state composition root while extracting only cohesive render sections or commands whose contracts can be independently qualified. Measure comparison and bundle costs before changing render or loading behavior. Avoid a rewrite, broad state-library migration, or abstraction created solely to reduce lines.

## Priority actions

1. Filter pinned elements by the active reader projection before rendering, and decide whether custom labels on otherwise permitted targets also need spoiler-safe treatment.
2. Move state changes associated with guarded transitions inside the successful navigation action; test failed and successful draft flushes at the App seam.
3. Add a narrow rendered/browser journey for Reader mode and draft-protected navigation, in addition to helper-level tests.
4. Profile `compareProjectsLocally` under representative project sizes before memoizing or moving it.
5. Consider incremental composition extraction only where it reduces duplicated coordination without creating a second state owner.

## Uncertainties

No browser execution, React Profiler run, bundle analysis, full test suite, or live provider activity was performed. The isolated worktree lacked `react` and `tsx` in `node_modules`; hosted results are outside this review. Reader-mode behavior for spoiler-bearing custom labels on otherwise allowed targets remains a product-level interpretation to settle during implementation planning. See [verification limitations](08-VERIFICATION-AND-LIMITATIONS.md).
