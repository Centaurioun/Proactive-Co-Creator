# CodeScene-Informed Remediation Register

**Purpose:** Preserve the CodeScene observations relayed by the Project Architect and map them to evidence-backed, bounded follow-up work. The numbers below describe CodeScene project `88207`, analysis job `8653033`; the exact Git revision analyzed by that job has not been established. They are historical investigation leads, not current-branch measurements, acceptance gates, or proof of a defect. The register does not set a mandatory Code Health target.

**Source:** [CodeScene analysis job 8653033](https://codescene.io/projects/88207/jobs/8653033/results). File-level X-Ray pages are linked below. The CodeScene results were summarized in the project conversation; this task did not change CodeScene settings or run a new analysis.

## Observed baseline (reported)

- System Code Health: **7.69/10** (reported as Problematic), across **376 analyzed files**.
- `App.tsx`: **3/10**, 3,183 lines in that analysis, `App` function complexity **284**, reported change frequency **7**. The Project Architect's separate source snapshot at `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6` counted 3,323 lines; the difference reinforces that the analysis revision and metric scope must be verified before comparison.
- `components/manuscript/ManuscriptEditor.tsx`: **6/10**; main function complexity **86**.
- `server/narrative/narrativeAiService.ts`: **6/10**; `runBudgetedJsonOperation` complexity **58**.
- `lib/storageEngine.ts`: **6/10**.
- `lib/projectController.ts`: **6/10**.
- `components/narrativeImport/ImportWorkflow.tsx` and `components/settings/AiConnectionsPanel.tsx`: **7/10** each.
- No per-function change-frequency numbers for these files, nor exact CodeScene metric definitions, were available in the evidence relayed here. Do not infer them from the system's general change-coupling report.

Relevant X-Ray links: [App.tsx](https://codescene.io/projects/88207/jobs/8653033/results/files/hotspots?file-name=Proactive-Co-Creator%2FApp.tsx), [ManuscriptEditor.tsx](https://codescene.io/projects/88207/jobs/8653033/results/files/hotspots?file-name=Proactive-Co-Creator%2Fcomponents%2Fmanuscript%2FManuscriptEditor.tsx), [narrativeAiService.ts](https://codescene.io/projects/88207/jobs/8653033/results/files/hotspots?file-name=Proactive-Co-Creator%2Fserver%2Fnarrative%2FnarrativeAiService.ts), [storageEngine.ts](https://codescene.io/projects/88207/jobs/8653033/results/files/hotspots?file-name=Proactive-Co-Creator%2Flib%2FstorageEngine.ts), [projectController.ts](https://codescene.io/projects/88207/jobs/8653033/results/files/hotspots?file-name=Proactive-Co-Creator%2Flib%2FprojectController.ts), [ImportWorkflow.tsx](https://codescene.io/projects/88207/jobs/8653033/results/files/hotspots?file-name=Proactive-Co-Creator%2Fcomponents%2FnarrativeImport%2FImportWorkflow.tsx), [AiConnectionsPanel.tsx](https://codescene.io/projects/88207/jobs/8653033/results/files/hotspots?file-name=Proactive-Co-Creator%2Fcomponents%2Fsettings%2FAiConnectionsPanel.tsx).

## Reported change coupling

These percentages are copied from the Project Architect's summary; exact measurement period and analysis revision are not established. Coupling can represent a legitimate shared contract. It is a prompt to inspect the boundary, not a target to lower mechanically.

| Pair | Reported coupling | Review destination |
|---|---:|---|
| `ContextInspectorModal` ↔ `NarrativeSearchModal` | 100% | FQ03: determine whether shared retrieval/context contracts explain the coupling. |
| `projectController` ↔ `storageEngine` | 81% | FQ02: inspect transaction, CAS, revision, history and persistence ownership. |
| `server/routes` ↔ `services/apiClient` | 75% | FQ03: validate the intentional API contract and error/cancellation paths. |
| `AiConnectionsPanel` ↔ provider hub routes | 72% | FQ03/FQ04: validate provider status and settings contracts across client/server. |
| AI service ↔ shared schemas | 71% | FQ03: preserve schema-first request/response boundaries; likely contract coupling must be distinguished from accidental coupling. |
| `extractionService` ↔ `narrativeAiService` | 58% | FQ03: inspect extraction-to-operation orchestration and typed handoff. |
| `App.tsx` ↔ `storageEngine` | 53% | FQ02/FQ05: verify App uses controller boundaries consistently before modularizing. |

[CodeScene change-coupling report](https://codescene.io/projects/88207/jobs/8653033/results/code/temporal-coupling/by-commits).

## Current repository evidence at FQ01 base

These are source-grounded observations from the isolated worktree at baseline `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`, not claims about CodeScene's analyzed revision.

- `App.tsx` owns both project data state (`savedProjects`, `project`, `undoState`) and a broad set of UI/workspace state, including active Studio session, selected/focused manuscript scope, citations, modal visibility and auto-backup preference. See [App.tsx](../../../App.tsx#L201).
- `useProjectPersistence` owns IndexedDB hydration, reconciliation, hydration gating and autosave coordination, while `useDurableWorkspaceActions` owns durable workspace actions and `clearTransientProjectUiState`. The reset helper clears selected entity/relationship, Story Bible errors, artifact, focused section, history target and resumed proposal review. These existing boundaries are a foundation to strengthen, not replace. See [useProjectPersistence.ts](../../../lib/controller/useProjectPersistence.ts#L41) and [useDurableWorkspaceActions.ts](../../../lib/controller/useDurableWorkspaceActions.ts#L71).
- `navigationFlush` defines dirty-draft, restore-pending and composition-pending checks, optional draft flush, and notification dependency. See [navigationFlush.ts](../../../lib/controller/navigationFlush.ts#L14).
- FQ01's independent defects are already repaired and regression-covered: Story Development segment updates now pass the plan array and persist the containing session; multi-section whole-story prose cannot be staged as a one-section replacement. The correction is in [StoryDevelopmentWorkspace.tsx](../../../components/workspace/StoryDevelopmentWorkspace.tsx#L178) and [storyDevelopmentEngine.ts](../../../lib/narrative/development/storyDevelopmentEngine.ts#L527). This is direct correctness work, not a Code Health refactor.
- The Architect's deeper `App.tsx` observations about asynchronous publish ordering, reader-scope propagation, retention limits, transient-state completeness, and operation attribution are **not independently qualified by this FQ01 pass**. Treat them as FQ02/FQ05 investigation hypotheses. Add characterization tests and reproduce material behavior before changing ownership or APIs.

## Bounded remediation proposals

| Package | Candidate scope | Required evidence before edits | Regression coverage / exit evidence |
|---|---|---|---|
| FQ02 — Data Integrity & Trust | `storageEngine`, `projectController`, CAS/persistence transaction boundaries, history/undo-redo; App callers only where required | Pin actual baseline and document each write path, acknowledgment order, project/revision identity, retry/conflict outcome. Reproduce any suspected data-loss or stale-project publication issue. | Durable commit/reload tests, stale concurrent write/CAS tests, operation completion after project switch, undo/redo/recovery round trips; no lost or cross-project writes. |
| FQ03 — Narrative Intelligence & Creative Engines | `narrativeAiService`, `apiClient`, provider routes, shared schemas, context inspector/search, extraction integration | Map operation request/response contracts and provider policy; separate legitimate synchronized contract edits from unnecessary temporal coupling. | Contract tests, fail-closed provider/cancellation/budget tests, source/context scope tests, no billing fallback. |
| FQ04 — Integrated Author Experience | `ManuscriptEditor`, `ImportWorkflow`, `AiConnectionsPanel`, relevant World/Review components | Characterize author journeys and editor selection, IME, save, import review and provider-setting states before extraction. | Browser coverage for dirty state, navigation, IME, undo/redo, import preview/commit and AI settings without live providers. |
| FQ05 — Performance & Maintainability | Incremental `App.tsx` responsibility boundaries and confirmed high-risk hotspots | Profile real render cost; inventory state ownership and asynchronous command lifecycles. Verify App's current source and compare with CodeScene's exact analyzed revision. | Characterization tests around project switch, durable mutations, E3 approval, reader scope, navigation and transient state; compare CodeScene on equivalent analysis scope. |
| FQ08 — Final Acceptance | Before/after quality evidence | Run comparable CodeScene analysis only when available and authorized; record revisions, scope, metrics and limitations. | No score-only success criterion; confirm behavioral quality, release gates and owner acceptance separately. |

## Rules for follow-up

- Preserve E0–E3, M6, author approval, durable data, project isolation, provider/security boundaries and existing approved UX.
- Do not optimize a score by moving complexity, weakening type checks, deleting valid tests, or changing contracts without evidence.
- Prefer small, coherent changes. Establish characterization/regression coverage before consequential extraction.
- Treat `9.0+` as a Project Architect's suggested long-term aspiration only, not an owner-approved release threshold.
- No CodeScene account settings, integrations, paid service, repository publication or production action was changed by creating this register.
