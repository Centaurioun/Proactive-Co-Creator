# PCC-APP-01 Implementation Plan

> **For agentic workers:** implementation is coordinated by the root agent. Parallel specialists are read-only; the two required final reviewers are independent Evidence and Omission reviewers. Each bounded correction uses red/green evidence where executable.

**Goal:** Improve App composition correctness, data integrity, Reader Perspective boundaries, lifecycle safety, testability, modularity, and measured performance while preserving the pinned product contracts.

**Architecture:** Keep `App.tsx` as the single active-project/undo composition root and extend only existing immediate seams. Use explicit reader projections and guarded named commands; preserve durable commit-before-publish, hydration/CAS/ticket authorities, M6, and existing UI behavior. Extract cohesive presentation only after the current boundary is characterized.

**Tech Stack:** Existing React 19, TypeScript 6, Vite 8, flat `tests/*.test.ts` runner; no package changes or new dependencies.

**Spec:** Owner-supplied `APP-TSX-IMPROVEMENT.md` pinned at `7047756ddc903d3751df8d5dffdabe0ca21b68e3`; source baseline `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`.

## Global Constraints

- Preserve E0–E3, M6, Atelier Linen & Indigo Hybrid, four distinct data authorities, explicit author consent, local-first IndexedDB/CAS, undo/revert, source anchors, privacy, provider budgets, and current user-visible behavior.
- Keep one shared active-project/undo coordinator; no mega reducer, second state authority, broad engine rewrite, feature expansion, or metric targets.
- Canonical mutations remain durable-before-publish; failed persistence retains truthful retry/recovery state.
- Reader mode uses a conservative, single safe display projection, does not reveal author labels/counts or permit unsafe author-data writes, and never mutates persisted pins merely by filtering.
- Use synthetic data only. No providers, credentials, cloud, deployment, release approval, merge to main, or work in the FQ01 tree.
- Change only App and immediately required helpers/components/tests/task docs. Do not edit manifests or lockfiles to repair the inherited install baseline.

## Review Focus

- A reader pin reusing an ID across kinds must be filtered by both kind and allowed target; test same-ID/different-kind and cutoff/world-time cases.
- A delayed workspace save must not report an author mutation as saved when persistence is blocked; exercise explicit recovery or fail-closed behavior.
- A late report from project A must remain associated with A after switching to B; test delayed completion and activity attribution.
- A user canceling one visible operation must not abort another ticket; test concurrent action types and repeat cancel.
- Search and destination selection must remain coherent after failed flush and must not apply stale intents after project/destination changes.

## Ordered Work

1. **APP-00 baseline/traceability:** confirm pinned SHA/blob/toolchain; reconcile CAS-01–15 and AAR-01–07 against current App/source/tests and original requirements; record confirmed, already-resolved, hypothesis, deferred, and blocked items. Baseline `npm ci` and checks without unrelated lock/toolchain edits. Write this plan and checkpoint before source edits.
2. **APP-01 Reader projection:** correct `buildReaderScopedProjectView` pin-kind matching and create one safe rendered pin projection in App. Reader mode hides free-form pin labels and excludes targets not proven allowed; author mode preserves original labels/actions. Guard App-originated author data saves in Reader mode, with a truthful exit-to-author notice and a regression test scoped to the exact callback. Preserve search/Q&A scoped contracts.
3. **APP-02 navigation/lifecycle:** move search dismissal and destination-only state into successful guarded callbacks. Revalidate source/target after awaits, supersede stale navigation intents, and avoid nested fire-and-forget switching. Characterize the existing navigation helper contract and exercise failed/successful flush and rapid/stale destination cases where the current harness supports them.
4. **APP-03 data integrity:** make explicit-target proposal preview fail closed if the project disappears. Confirm whether bounded proposal/receipt/pin collections represent author history or approved capacity; preserve history or reject visibly without destructive truncation. Test N+1 and reload behavior for any changed policy. Do not alter durable transaction authority.
5. **APP-04 operation lifecycle:** bind backup operation reports/activity to the originating project and revision; cancel only the currently matching AI ticket for the requested operation ID. Test A→B delayed report and two concurrent ticket actions; preserve project-wide invalidation for project deletion.
6. **APP-05 characterization/extraction:** add behavioral evidence before moving any render boundary. Extract a cohesive, typed companion-pane/pin presentation boundary only if test evidence and review show lower coupling without generic setter bags or duplicate state. Preserve responsive layout, keys, focus, callback ordering, error boundaries, editor lifetime, Reader gating, and M6 routes.
7. **APP-06 performance:** measure representative local comparison work/render behavior and emitted chunks if the dependency/browser environment permits. Optimize only if a before/after measurement shows benefit, with both project identity/content invalidation covered. Otherwise record measured/no-benefit or blocked, and retain current editor/lazy-loading behavior.
8. **APP-07 integration/review:** run all affected and full required checks, serial synthetic browser journeys where available; review changed-file allowlist; request independent Evidence and Omission reviews, resolve valid findings, update durable checkpoint/report, commit coherent milestones, publish branch, verify remote SHA and remain unmerged.

## Six-Cycle Refinement Ledger

| Cycle | Challenge | Evidence required | Decision/result |
|---|---|---|---|
| 1. Scope and inventory | Stale review lines, duplicate fixes, scope drift | Exact pinned source/doc SHA and current code/test traces | Complete; baseline and six specialist traces recorded in CHECKPOINT.md. |
| 2. Dependency order and alternatives | Small direct fix vs existing controller seam vs rewrite | Existing owners, tests, mutation path | Complete; App remains composition root; existing navigation/ticket/persistence seams extended. |
| 3. Module and contract design | Ambiguous origin, reader scope, async authority | Typed prop/callback and durable contracts | Complete; reader pins and project-bound async reports use typed immediate boundaries. |
| 4. Failure/recovery challenge | Stale target, storage failure, cross-project late completion | Deferred promises, CAS/storage tests, scope adversarial tests | Complete for helper seams: stale nav, missing explicit target, storage gate, per-ticket cancel, A→B report attribution covered. Browser restore/recovery journeys remain blocked by CSS binary. |
| 5. Usability and measured engineering | Cosmetic split or unmeasured optimization | Render behavior, journeys, profiler/build evidence | Complete with limits: typed pin strip SSR behavior characterized and extracted; App LOC 3,322→3,490 (+168), 63-line typed pin component extracted; no speculative performance rewrite; browser/profile measurement blocked. |
| 6. Integration and independent challenge | Omitted paths, inherited failures, false completion | Full checks, Evidence and Omission findings, remote SHA | Complete: independent reviewers' Reader findings were closed and re-reviewed; 42 targeted tests pass; branch published and remote SHA verified. Full suite retains one environment-blocked pre-discovery file. |

## Planned File Ownership

- `App.tsx`: navigation sequencing, reader-safe callback binding, proposal target and operation origin/cancel integration.
- `lib/narrative/readerScope.ts`: exact pin-kind target filtering contract.
- Immediate companion UI component only if the testable boundary is clear after baseline characterization.
- Focused existing/new `tests/*.test.ts` for behavior; maintain flat test discovery.
- `docs/implementation/codex-qualification/APP-01/{PLAN,CHECKPOINT,FINDINGS,REPORT}.md` and concise evidence index/logs.
- No other production file without a recorded necessity and rationale.
