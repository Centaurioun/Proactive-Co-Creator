# Independent App.tsx architecture review

**Source baseline:** `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`  
**Review branch:** `analysis/independent-app-architecture`  
**Scope:** `App.tsx` and directly relevant controllers, reader projection, tests and approved product/design documents.  
**Status:** Independent source review and six initial parallel investigations completed; final adversarial review and publication are tracked separately from the source baseline.

## Integrated assessment

`App.tsx` is a React composition root and cross-workspace coordinator. It loads initial projects, owns shared active-project and transient UI state, wires persistence and workflow hooks, applies navigation guards, derives shared views and renders the major workspaces. The file is large (3,322 lines; `App()` spans 3,120 lines), but much persistence, AI, narrative and domain logic already lives behind dedicated hooks and pure modules. A wholesale rewrite or new state library is not justified by the source evidence.

The most consequential source-confirmed issue is a Reader projection bypass: the companion pin strip renders raw `activeProject.narrative.pinnedElements` labels while adjacent sections use the filtered reader projection. Whether this becomes a user-visible spoiler depends on the intended Reader-mode contract for the project-wide pin strip; severity is provisional. A second lower-severity source-confirmed issue is pre-guard UI state change, most clearly the search modal closing before a failed draft flush. Neither was runtime reproduced because the isolated checkout had no installed React/tsx dependencies.

The recommended path is baseline-preserving correctness work first, then optional boundary extraction in small steps. Add focused tests for reader-scope pin filtering and App-level guarded navigation. Profile the alternative-project comparison before optimizing it; do not treat static render patterns as measured bottlenecks.

## Finding counts

The deduplicated register contains:

- 2 SOURCE-CONFIRMED DEFECTS (one moderate information disclosure, one low-severity partial-navigation state change).
- 1 STATIC RISK (medium App integration coverage gap).
- 1 PERFORMANCE HYPOTHESIS (alternative project diff recomputation; user-visible impact unmeasured).
- 2 DESIGN IMPROVEMENTS (incremental App boundary extraction; source-string checks should be supplemented with behavior tests).
- 1 REJECTED HYPOTHESIS (large-file size alone or keeping the editor mounted alone establishes a performance/correctness defect).
- 0 REPRODUCED DEFECTS.

These are distinct concerns, not a count of every agent mention. The six initial reports and adversarial corrections are in their dedicated documents.

## Report index

- [Executive summary](01-EXECUTIVE-SUMMARY.md)
- [Current architecture](02-CURRENT-ARCHITECTURE.md)
- [Six independent agent reports](03-INDEPENDENT-AGENT-REPORTS.md)
- [Findings register](04-FINDINGS-REGISTER.md)
- [Architectural alternatives](05-ARCHITECTURAL-ALTERNATIVES.md)
- [Refactoring roadmap](06-REFACTORING-ROADMAP.md)
- [Adversarial review](07-ADVERSARIAL-REVIEW.md)
- [Verification and limitations](08-VERIFICATION-AND-LIMITATIONS.md)

All line references in the integrated findings refer to the pinned source commit. This report is analysis only; it proposes no owner-approved implementation decision and changes no product code.
