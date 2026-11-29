# Current architecture

## Source and method

The source baseline is `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`. The full `App.tsx` was read in contiguous numbered ranges. Direct imports, hook composition, representative navigation, persistence, proposal-commit, reader projection and rendering paths were traced into their owning modules and selected tests. No source code was edited.

The repo’s `10-six-cycle-review.md` describes a six-cycle design/refinement method. Its historical cycles combine boundary/ownership, shared contracts, failure analysis, verification and integration. This review applies the assignment’s explicit analytical adaptation in six stages; it does not claim to repeat the historical implementation cycles.

## Responsibility map

| Responsibility | App.tsx evidence | Existing boundary |
|---|---|---|
| Startup project selection and root state | `App.tsx:201–303` | `canonicalModel`, storage engine |
| Navigation and draft protection | `App.tsx:336–359`, event wiring throughout render | `navigationFlush.ts` |
| Persistence/ref coordination | `App.tsx:422–557` | `useProjectPersistence`, `useDurableWorkspaceActions` |
| AI request orchestration | `App.tsx:559–720` | `useAiPlanActions`, ticket coordinator, API client |
| Narrative workflows | `App.tsx:576–600`, further handler use across UI | `useNarrativeWorkflowActions`, narrative engines |
| Derived project and reader views | `App.tsx:769–820`, `1552–1603` | `readerScope`, projections, consistency checker |
| Project lifecycle and proposal commits | `App.tsx:723–767`, `1144–1400` | project controller, storage engine, proposal engines |
| Workspace/screen composition | `App.tsx:1622–3319` | React workspace components; selected routes lazy-loaded |
| Export and activity UI | `App.tsx:828–967`, `1711–1728`, `2199–2258` | export helpers, activity controller |

The root owns coordination and many UI states; it does not own every underlying algorithm or persistence primitive. Several state concepts are passed to controller hooks through refs and setters, which preserves one project state owner but makes dependency contracts large and implicit across many arguments.

## Dependency sketch

```mermaid
flowchart TD
  UI[Workspace components and modals] -->|props and callbacks| APP[App.tsx composition and coordination]
  APP --> CTRL[Controller hooks]
  APP --> DOMAIN[Pure narrative, proposal, projection and export modules]
  CTRL --> STORAGE[Storage engine and IndexedDB]
  CTRL --> DOMAIN
  APP --> API[API client]
  API --> SERVER[Server provider boundary]
```

The desired dependency direction is mostly visible: view components receive data/callbacks; controllers coordinate state and I/O; pure domain functions implement projections and transformations. App remains the cross-boundary orchestrator.

## Representative flows

### Durable proposal application

`UnifiedProposalReviewModal` calls `handleApplyUnifiedProposal` (`App.tsx:1182–1230`). The handler resolves the target, checks the write gate, prepares an atomic proposal result, requests a durable flush with an expected persisted revision and intent ID, and only after success publishes the committed project and undo state. This is a strong commit-before-publish pattern worth preserving.

### Draft-aware navigation

`navigateWithFlush` passes live refs and the current editor flush callback to `executeNavigationWithFlush` (`App.tsx:348–359`). The helper blocks IME/restore, awaits draft persistence when dirty, reports failure without invoking the navigation action, and rechecks composition/restore before proceeding (`navigationFlush.ts:42–92`). Some call sites still perform associated state updates before calling the wrapper; see AAR-02.

### Reader-scoped companion content

`readerProjection` is built from the active project and reader perspective (`App.tsx:783–803`). Scene index and entity list use `permittedSections` and `permittedEntities` (`App.tsx:2859–2959`). A later pinned-element strip instead maps raw `activeProject.narrative.pinnedElements` (`App.tsx:2961–3014`), bypassing the scoped project projection. `buildReaderScopedProjectView` explicitly filters pins by permitted section/entity IDs (`readerScope.ts:486–495,742–766`).

## Measurable source metrics

Reproducible at the pinned checkout using `wc -l App.tsx` and `rg -c`:

| Metric | Result | Method and limit |
|---|---:|---|
| `App.tsx` physical lines | 3,322 | `wc -l App.tsx`; line count is not a defect metric |
| App function span | 3,120 lines | inclusive source lines 201–3320 |
| Top-level import declarations | 66 | `rg -c '^import ' App.tsx`; import count does not measure runtime coupling |
| `useState` occurrences | 61 | `rg -c '\buseState\b' App.tsx`; includes declarations/calls, not independent state domains |
| `useEffect` occurrences | 11 | `rg -c '\buseEffect\b' App.tsx` |
| `useMemo` occurrences | 25 | `rg -c '\buseMemo\b' App.tsx` |
| `useCallback` occurrences | 30 | `rg -c '\buseCallback\b' App.tsx` |
| `useRef` occurrences | 15 | `rg -c '\buseRef\b' App.tsx` |
| `const handle…` local declarations | 22 | `rg -c '^  const handle[A-Z]' App.tsx`; not all callbacks/handlers match this spelling |

These are descriptive source metrics only. No cyclomatic-complexity score was used to infer defects; the file’s coordination costs are grounded in cross-workflow state and callback behavior instead.

## Architectural strengths and constraints

The architecture file at `docs/implementation/narrative-workspace/02-architecture-and-file-map.md:43–54` assigns App the composition role, discourages a mega-reducer/state-library addition, and requires pure domain helpers and a single durable authority. The consolidated product specification (`01-consolidated-product-spec.md:5–12`) requires preservation of existing project/data operations, local-first behavior, author authority and safe persistence. These constrain the recommendation toward incremental extraction and explicit ownership, not a wholesale rewrite.
