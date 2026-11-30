# Architectural alternatives

## Decision context

The source shows existing controller hooks and pure domain modules, a single shared active-project owner, and a root component that coordinates many workspaces. Product and architecture documents require existing capability/data preservation, one durable storage authority, pure domain helpers, no duplicate truth store, and explicitly name `App.tsx` as composition root. Alternatives are judged against those actual constraints rather than a preferred pattern.

## Strategies

### A. Baseline-preserving corrective work (recommended first)

Fix the narrow Reader pin filter and guarded-navigation side effects in current ownership boundaries. Add focused behavior tests at the App seam. Leave workspace composition and root state in App until later evidence supports extraction.

### B. Incremental composition extraction (recommended structural path)

After correctness coverage exists, move one cohesive render region at a time into focused workspace boundary components or small command modules. Keep shared project state and write authority in App/controllers; pass explicit projections and command callbacks. Candidate boundaries include companion content, project/library routes, and workspace shell sections. Avoid moving unrelated domain policy with the JSX.

### C. Workflow coordinator/state ownership refactor

Extract broader navigation and project lifecycle coordination into a coordinator or reducer-like state machine with explicit commands and transitions. This may clarify state transitions if multiple real inconsistencies emerge, but it is a larger change because refs, persistence hooks, ticket authority, draft flush and several child callbacks currently share one root state owner.

### D. Rewrite, new global state library, or wholesale route restructuring (rejected for this evidence)

Replace the root component/state model or migrate to a state library. This is not supported by a demonstrated inability of current hooks/modules to handle requirements and would create unnecessary migration and data-safety risk.

## Comparative decision matrix

| Dimension | A. Corrective baseline | B. Incremental extraction | C. Workflow state refactor | D. Rewrite/library |
|---|---|---|---|---|
| Correctness/reliability | High if focused tests cover defects | High when each seam keeps invariants | Potentially high after costly transition proof | Uncertain; replaces proven paths |
| Approved functionality preservation | Very high | High with contract tests | Medium; broad callback/state migration | Low-to-medium without exhaustive parity |
| Data safety | Lowest change risk | Low if storage ownership stays put | Medium due ordering/state migration | Highest risk to CAS/hydration/undo behavior |
| Maintainability | Immediate small improvement only | Gradual, evidence-based gains | Better conceptual model if justified | May improve shape, not automatically behavior |
| Testability | Improves critical seams | Improves boundary-level testability | Strong if explicit state machine is real need | New test surface and migration complexity |
| Performance | No claim; measure first | Neutral unless profiling selects hot view | Neutral/uncertain | No inherent improvement |
| Migration complexity | Low | Low to medium per boundary | High | Very high |
| Dependency impact | None | None required | None required | Likely new runtime dependency or substantial code |
| Refactoring risk | Low | Controlled/reversible | Medium to high | High |
| Reversibility | High | High per extracted slice | Medium | Low after broad adoption |
| Long-term development cost | Keeps root cost if no later evolution | Pays small costs where work repeats | Pays larger upfront cost and maintenance for explicit model | Highest, with no evidence-backed benefit today |

## Recommended target architecture

```mermaid
flowchart TD
  APP[App: shared project state and composition] --> CMD[App commands: guarded navigation and project transitions]
  APP --> SHELL[Focused workspace shell / companion components]
  APP --> HOOKS[Existing controller hooks: persistence and workflow coordination]
  SHELL -->|data projections + commands| UI[Workspace leaf views]
  HOOKS --> STORAGE[Single durable storage authority]
  HOOKS --> DOMAIN[Pure domain engines and projections]
  APP --> DOMAIN
```

Responsibility boundaries:

- **App:** one active-project/undo owner, route composition, shared modal state and wiring.
- **Controller hooks:** async orchestration, storage gates, ticket authority and durable lifecycle; retain explicit injected dependencies.
- **Pure domain modules:** proposal preparation, comparison, reader projections, validation and export shaping; no React or storage side effects.
- **Workspace components:** render one coherent screen/pane from explicit data and commands; do not read browser storage or bypass reader projections for restricted data.
- **Storage engine:** sole durable authority; UI does not write IndexedDB directly.

Dependency rule: a view consumes the narrowest permitted projection; an action that crosses workspace/project boundaries uses a named guarded command; a domain engine does not depend on React/controller/storage; only controller/storage commits canonical durable state.

## Rejected and deferred ideas

- **Extract everything because it is a large file:** rejected; line count is not a defect, and shared state can become duplicated.
- **Unmount the editor outside Write:** deferred; mounted state may preserve unsaved editing context, and no performance cost is measured.
- **Lazy-load every imported view:** deferred until emitted bundle and cold-start measurements identify valuable splits; static imports alone do not prove bundle cost.
- **Memoize all derived data:** rejected as blanket rule. Prioritize only measured repeated work; incorrect cache keys risk stale diffs.
- **Add a reducer/state-management dependency:** rejected without concrete state-transition behavior that current controller seams cannot express.
