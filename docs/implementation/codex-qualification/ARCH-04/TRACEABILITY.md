# PCC — ARCH-04 Requirement-to-Verification Traceability Matrix

- **Workpackage**: `PCC-ARCH-04`
- **Current Stage**: Gate A & Gate B Verified (Stopping at Gate B Handoff for Architectural Acceptance Before Gate C)
- **Last Updated**: 2026-11-30

---

## 1. Gate A Traceability Matrix

| Gate A Requirement | Governing Source | Artifact / Code Location | Verification Method & Result |
|---|---|---|---|
| **A1**: Environment & baseline config SHA inspection | `GAIS-ASSIGNMENT.md` §4.1 | `package.json` (`c5426565`), `package-lock.json` (`3535b6fd` post-FQ01), `tsconfig.json` (`cf2858c8`), `eslint.config.js` (`8b893805`) | Node `v22.23.5`, npm `10.9.9`; Git blob SHA-1 verification script (`0` mismatches) |
| **A2**: Reference package manifest & intake verification | `SOURCE-MANIFEST.md`, `INTAKE-STATUS.md` | `docs/engineering-reference/ARCH-04/**` | `95/95` manifest blob SHAs verified (`0` mismatches); `21/21` intake blob SHAs verified (`0` mismatches) |
| **A3**: Reference package non-execution & scanner isolation | `GAIS-ASSIGNMENT.md` §4.2, `PREPARATION-REVIEW.md` | `docs/engineering-reference/ARCH-04/**`, `tsconfig.json`, `eslint.config.js`, `index.css` | `0` executable files in reference package; identical `tsc --listFilesOnly` (`921` files), identical `eslint` (`373` files), byte-for-byte identical Vite production CSS (`index-BJXd5Eos.css`, `112,498` bytes, SHA-256 `798e58bd07d856fe3c9ca4c9149a3a0fb2c2c6feecbc66af928d830287c1b9fa`) with and without reference package |
| **A4**: Unmodified baseline vs clean `FQ01` control run | `GAIS-ASSIGNMENT.md` §4.3 | `snapshots/fq01/**` | Unmodified `d96a80b5` baseline recorded (`61` TS diagnostics); restored `FQ01` (`2603d890`) control passed `npm run typecheck` (`0` errors), `npm run lint` (`0` errors), `npm test` (`673/673` pass across `49` suites), `npm run build` (`1.36s`), and `bash scripts/e2e-browser-smoke.sh` (`E2E-A`–`E2E-I` pass) |
| **A5**: Durable `PLAN.md` and `CHECKPOINT.md` created before active code changes | `GAIS-ASSIGNMENT.md` §4.4 | `docs/implementation/codex-qualification/ARCH-04/{PLAN.md,CHECKPOINT.md}` | Created and timestamped prior to `FQ01` restoration and Gate B edits |

---

## 2. Gate B Traceability Matrix (`B1–B6` / `INT-05` / `INT-S01–05` / `APP-00–07` / `CAS-01–15`)

| Requirement / Finding ID | Unit | Code Files Modified / Verified | Automated Tests | Browser / Build Verification | Status |
|---|---|---|---|---|---|
| **B1 (`INT-05`)**: Reconcile `FQ01` + `APP-01` without losing either parent delta | B1 | `lib/narrative/qa/storyQaEngine.ts`, `lib/narrative/readerScope.ts`, 13 `FQ01`-only paths, 15 `APP-01`-only paths, `CONFLICT-REGISTER.md` | `tests/fq01QualificationReadiness.test.ts`, `tests/wp04StoryDevQaReview.test.ts`, `tests/appTxxImprovement.test.ts` | `npm run typecheck` (`0` errors), `npm run lint` (`0` errors), `npm run build` | **VERIFIED** |
| **B2 (`INT-S01`)**: Late E3 (`handleApplyUnifiedProposal`) publication safety across `A→B`, `A→B→A`, concurrent edits, delete, and epoch resets | B2 | `lib/controller/projectListSync.ts` (`resolveLateProposalCommitPublication`), `lib/controller/useDurableWorkspaceActions.ts` (`getProjectSaveEpoch`, `isProjectSaveEpochCurrent`), `App.tsx` (`handleApplyUnifiedProposal`) | `tests/appTxxImprovement.test.ts` (`INT-S01 (B2): fences late E3 proposal commits across A->B, A->B->A, concurrent edits, delete, and epoch resets`) | `bash scripts/e2e-browser-smoke.sh` (`E2E-A`–`E2E-I`) | **VERIFIED** |
| **B3 (`INT-S02`)**: Metadata persistence truthfulness (`handleSaveCreativeData`, `handleSaveProposalDraft`, modal/studio callers) & durable failure recovery | B3 | `App.tsx` (`handleSaveCreativeData`, `handleSaveProposalDraft`), `components/workspace/UnifiedProposalReviewModal.tsx`, `components/workspace/CreativeStudioWorkspace.tsx` | `tests/appTxxImprovement.test.ts` (`INT-S02 & INT-S03 (B3/B4)...`), `tests/wp04StoryDevQaReview.test.ts` (`FQ01 Story Development sessions survive durable reload...`) | `bash scripts/e2e-browser-smoke.sh` (`E2E-E`, `E2E-F` storage conflict/failure recovery) | **VERIFIED** |
| **B4 (`INT-S03`, `APP-07`)**: Collection caps (`20` drafts, `60` receipts, `12` pins), zero silent pruning, `N+1` selective revert, and explicit user-initiated recovery | B4 | `lib/controller/projectListSync.ts` (`evaluateProposalReceiptCapacity`, `filterClearedRevertedReceipts`, `removeSavedProposalDraftById`), `App.tsx` (`handleDeleteProposalDraft`, `handleClearRevertedProposalReceipts`, `handleApplyUnifiedProposal`, `handleTogglePinElement`), `components/workspace/UnifiedProposalReviewModal.tsx` | `tests/appTxxImprovement.test.ts` (`INT-S02 & INT-S03 (B3/B4)...`) | `npm run build` + `bash scripts/e2e-browser-smoke.sh` | **VERIFIED** |
| **B5 (`INT-S04`, `APP-00–06`, `CAS-01–15`)**: Reader Perspective, partial-cutoff isolation, cutoff reset on project switch, editor flush/remount, navigation cancellation, AI ticket & operation activity scoping | B5 | `lib/narrative/readerScope.ts`, `lib/narrative/qa/storyQaEngine.ts`, `lib/controller/navigationFlush.ts`, `lib/controller/aiTicketCoordinator.ts`, `lib/controller/useOperationActivity.ts`, `App.tsx`, `components/companion/CompanionPinnedElements.tsx`, `components/world/DualAxisScrubberBar.tsx`, `components/world/DualTrackTimelineV4.tsx`, `components/inspector/TimelinePanel.tsx`, `components/workspace/ProjectHub.tsx`, `components/workspace/ContextInspectorModal.tsx`, `components/manuscript/ManuscriptEditor.tsx`, `components/ContextualInspector.tsx`, `components/workspace/hub/EncryptedAndR2BackupSection.tsx` | `tests/appTxxImprovement.test.ts` (17 tests), `tests/wp08FinalIntegrationAndRemediation.test.ts` (`G5 (D-18, D-19)`) | `bash scripts/e2e-browser-smoke.sh` (`E2E-A`–`E2E-I`) | **VERIFIED** |
| **B6 (`INT-S05`, `INT-07`, `INT-08`)**: Individual `APP-01/REPORT.md` + `ARCH-04` Gate B evidence package & Handoff Stop | B6 | `docs/implementation/codex-qualification/APP-01/{PLAN.md,CHECKPOINT.md,FINDINGS.md,REPORT.md}`, `docs/implementation/codex-qualification/ARCH-04/{PLAN.md,CHECKPOINT.md,CONFLICT-REGISTER.md,FINDINGS.md,REPORT.md,TRACEABILITY.md,SIX-CYCLE-LEDGER.md}` | Full suite (`690` tests across `50` suites) | Gate B handoff stop respected prior to Gate C | **VERIFIED** |

---

## 3. Gate C Traceability Matrix (Deferred Pending Gate B Architectural Acceptance)

| Gate C Requirement | Planned Unit | Target Files | Current Status |
|---|---|---|---|
| **AAR-01**: `App.tsx` < 300 lines via shell & controller decomposition | C1, C2 | `App.tsx`, `lib/controller/useAppShellOrchestrator.ts`, `components/workspace/AppWorkspaceChrome.tsx`, `components/workspace/AppWorkspaceMain.tsx`, `components/workspace/AppCompanionDock.tsx`, `components/workspace/AppModalsHost.tsx` | **DEFERRED TO GATE C** |
| **AAR-02**: Eliminate `window.confirm` browser dialogs | C2, C4 | `components/NarrativeReview.tsx`, `components/manuscript/ManuscriptEditor.tsx` | **DEFERRED TO GATE C** |
| **AAR-03**: Extract `useReaderScopedWorkspace` | C1 | `lib/controller/useReaderScopedWorkspace.ts` | **DEFERRED TO GATE C** |
| **AAR-04**: Reactive CAS (`expectedBaseProject`) across all 5 workspaces | C3 | `lib/controller/useDurableWorkspaceActions.ts`, `lib/controller/useManuscriptWorkspaceController.ts`, `lib/controller/useProposalLifecycleController.ts`, `lib/controller/useNarrativeWorkspacesController.ts` | **DEFERRED TO GATE C** |
| **AAR-05**: Typed operational failure & status notices (`OperationFailureNotice`, `OperationStatusNotice`) | C3 | `components/ui/OperationFailureNotice.tsx`, `components/ui/OperationStatusNotice.tsx`, `lib/controller/operationFailureNotice.ts` | **DEFERRED TO GATE C** |
| **AAR-06**: Modal/drawer accessibility (`ModalShell`, `useModalSurfaceA11y`) | C1, C4 | `components/ui/ModalShell.tsx`, `lib/ui/useModalSurfaceA11y.ts` | **DEFERRED TO GATE C** |
| **AAR-07**: Responsive layout & design token discipline (`1440×900` & `375×812`) | C4 | `index.css`, `components/ContextualInspector.tsx`, `components/WorkspaceBottomBar.tsx`, `components/manuscript/ManuscriptHeaderBar.tsx` | **DEFERRED TO GATE C** |
