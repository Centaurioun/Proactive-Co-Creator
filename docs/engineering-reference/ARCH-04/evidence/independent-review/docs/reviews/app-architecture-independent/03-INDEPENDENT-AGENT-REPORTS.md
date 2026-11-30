# Independent agent reports

The six investigations below were dispatched concurrently with separate scopes and no access to another investigator’s preliminary conclusions. They were all configured as GPT-6 Luna, medium reasoning. They returned initial reports before synthesis. Reports are preserved as independent observations; source-reference corrections and deduplication appear in the integrated findings and adversarial review.

## Agent 1 — Architectural structure

**Scope:** Responsibilities, boundaries, dependencies, cohesion/coupling and architecture strengths. **Execution:** pinned revision checked; static source inspection; no tests run; read-only.

**Initial conclusions:** No source defect established in this specialist scope. App combines composition, application coordination and substantial workflow hosting. Imports cover UI, narrative engines, preferences, controllers and services; root state covers project/undo, navigation, editor, proposal and reader concerns; render branches wire multiple workspaces. This creates change coupling and review cost, a medium maintainability concern with high confidence, but is partly justified by shared project state. Existing hooks (`useProjectPersistence`, `useDurableWorkspaceActions`, `useCanonicalPlanHandlers`, `useNarrativeWorkflowActions`, `useAiPlanActions`) and domain modules are meaningful strengths. Recommended incremental extraction of cohesive UI/workflow boundaries while retaining one owner for shared state and existing persistence/navigation guards. Premature state extraction risks duplicated sources of truth.

**Evidence correction:** The first report quoted several locations from a stale Trail graph/other checkout (for example, it said `App()` began at line 147 and inferred a 2,592-line function). The pinned source actually begins `App()` at line 201 and spans through 3320 (3,120 lines). Its architectural conclusion remains supported, but this report treats the exact numbered source reads and metrics in `02-CURRENT-ARCHITECTURE.md` as authoritative. This discrepancy is not counted as a product finding.

## Agent 2 — State and lifecycle

**Scope:** Root state transitions, lifecycle, asynchronous callbacks, guards and representative flows. **Execution:** pinned revision checked; static inspection; no tests run.

**Initial finding:** Some UI updates happen before the async navigation guard is known to have succeeded. For search-result navigation (`App.tsx:3204–3210`), closing the modal precedes `navigateWithFlush`; failed draft save blocks the workspace transition but leaves the modal closed. Command-palette callbacks pre-set active session/subview state before navigation (`3288–3310`). The helper itself correctly blocks and notifies, as tests show (`navigationFlush.ts:42–92`; `wp01PersistenceAndRecovery.test.ts:48–72`). The search case is source-confirmed, low severity, high confidence; stale selection effects are less certain. Recommended grouping destination state with the guarded action and testing failed/successful flush at App seam.

**Other checks:** Project switching retains/switches state through `prepareProjectSwitch`; ticket authority invalidates stale AI work on unmount/delete; hydration checks late publication. No other source-confirmed race was found in the bounded scope. The search modal’s independent dismissal may be intentional; no data loss was claimed.

## Agent 3 — Reliability and data integrity

**Scope:** Hydration, durable writes, project switch/delete/import/restore and failure recovery. **Execution:** pinned revision checked; static source and test assertions read; tests not run.

**Initial conclusion:** No demonstrated material defect in the persistence/lifecycle scope. The report found explicit hydration gates, write pausing after read error, revision CAS, localStorage-as-cache behavior, cache-failure warnings after IndexedDB commit, cancellation of autosave at switch, stale-write protection, guarded import/replacement, deletion tombstone handling and incomplete-cleanup reporting. Proposal commits persist before publishing state. Existing tests cover stale writes, same-revision divergence, failure/quota cases and deletion paths. The analysis did not exercise IndexedDB/browser behavior.

**Residual risk:** If IndexedDB deletion fails and the tombstone also cannot be persisted, a deleted project could reappear after restart. This is a static simultaneous-storage-failure path and the UI reports incomplete deletion; it was not classified as a separate defect. Stronger guarantees need a durable tombstone authority independent of both failing stores.

## Agent 4 — React engineering and performance

**Scope:** Rendering, hook stability, derivations, hidden children, lazy loading and performance hypotheses. **Execution:** pinned revision checked; static source; no profiling/build/bundle check.

**Strengths:** Memoized derived project/projection/export values; stable shared callbacks; lazy loading/error recovery for import, review, project hub and AI settings; bounded operation history; long text truncated in reference preview.

**Initial hypotheses:**

1. The alternative comparison filters projects and calls `compareProjectsLocally` inline (`App.tsx:3068–3078`) while rendered; unrelated parent updates can repeat it. The engine compares sections/entities with repeated searches. High confidence the code repeats when that branch renders, low confidence of user-visible impact; medium preliminary severity, no measurement. Profile with increasing project sizes before memoization.
2. `ManuscriptEditor` is kept mounted beneath a `hidden` wrapper (`App.tsx:1911–1976`). Parent renders may still reconcile it, but keeping it mounted likely preserves editor state. No cost measured; low-to-medium hypothesis only. Profile before considering unmounting.
3. Several major workspaces are statically imported while four are lazy. This may affect initial bundle transfer/parse, but source imports alone do not prove emitted bundle cost. Check build graph and cold-start metrics before changing.

All impact claims remain hypotheses, not measured bottlenecks. The integrated report carries the alternative comparison hypothesis and treats hidden-editor/file-size concerns as rejected absent performance evidence. Bundle splitting remains an optional measured follow-up, not a finding.

## Agent 5 — Tests and evolution readiness

**Scope:** Direct App test coverage, protected/unprotected behaviors and safe evolution. **Execution:** source/test references inspected; targeted test attempt failed before execution because `react` is missing; no full suite claim.

**Initial conclusion:** Direct App coverage is narrow. `w4AppOrchestrationRegressions.test.ts` renders App in server rendering for startup resilience and includes source-characterization checks. Release-qualification and startup-boundary tests inspect selected source contracts. Controller/storage/navigation tests provide meaningful lower-level coverage but do not establish all App callback wiring. Dirty-draft navigation, Reader-mode pin display and modal/callback sequencing were not shown by the inspected direct App tests. This is a medium regression-detection risk, not evidence all such flows fail. A narrow browser or rendered journey is preferred over a broad test rewrite.

**Verification attempt:** `npm exec tsx -- --test tests/w4AppOrchestrationRegressions.test.ts` failed with `ERR_MODULE_NOT_FOUND` importing `react`; no tests were executed. The worktree has no installed React or local `tsx` binary. Detailed exit evidence appears in `08-VERIFICATION-AND-LIMITATIONS.md`.

## Agent 6 — Holistic generalist

**Scope:** Unrestricted holistic review, strengths and independent priority. **Execution:** pinned revision checked; read-only source review; no tests/runtime.

**Initial finding:** The companion pin strip displays every raw pinned label from `activeProject.narrative.pinnedElements` (`App.tsx:2961–2971,2994`) even when Reader mode is active. Other companion content uses `readerProjection.permittedSections` and `permittedEntities`; `buildReaderScopedProjectView` filters pins by allowed target IDs (`readerScope.ts:742–766`). This is a moderate local spoiler disclosure with high confidence in the source path. The filter cannot sanitize an explicitly spoiler-bearing custom label attached to an otherwise permitted target. Recommended filtering and click-target alignment, plus a decision about labels.

**Strengths:** Hydration gating, durable proposal save before canonical state publish, create-only alternative projects and dedicated hooks/domain engines. **Architecture assessment:** large root coordination role means accidental divergence across projections is easier, but not a defect by size alone. No production or test edits were made.

## Independence and synthesis note

No preliminary finding was exposed across investigators. After all six initial reports arrived, the coordinator independently cross-checked the two highest-consequence findings against the pinned App and reader-scope sources, inspected the helper/test behavior, then drafted the integrated register. Any differences in classification, severity or source references are resolved in `04-FINDINGS-REGISTER.md` and discussed in `07-ADVERSARIAL-REVIEW.md`.
