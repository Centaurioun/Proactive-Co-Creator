# PCC-ARCH-04 — Gate B-R1 Durable Checkpoint

- **Work Package**: `PCC-ARCH-04 — Gate B-R1 Corrective Implementation`
- **Governing Assignments**:
  - `docs/implementation/codex-qualification/ARCH-04/GATE-B-R1-ASSIGNMENT.md`
  - `docs/implementation/codex-qualification/ARCH-04/GAIS-ASSIGNMENT.md`
- **Foundation Commit**: `510a876cbd6c59460014bfeb60272adf349d91ac` (Gate B candidate, `692/692` passing tests across `50` suites)
- **Current Phase**: Gate B-R1 Corrective Execution (`R1-01` through `R1-06`)
- **Gate C Authorization Status**: **NOT GRANTED** (Stop at Gate B-R1 handoff)

---

## Milestone Status

| Work Unit | Title | Status | Notes |
| --- | --- | --- | --- |
| Pre-Execution | Authority reading & Gate B-R1 plan/checkpoint setup | **COMPLETED** | All archived reference pins read; `GATE-B-R1/PLAN.md` and `CHECKPOINT.md` created before source code edits. |
| `R1-01` (`INT-S02`) | Truthful metadata and proposal-draft persistence | **IN PROGRESS** | Updating `projectListSync.ts`, `useDurableWorkspaceActions.ts`, `App.tsx`, `UnifiedProposalReviewModal.tsx`, and `CreativeStudioWorkspace.tsx`. |
| `R1-02` (`INT-S01`) | Late E3 commit publication and actual lifecycle | **PENDING** | Strengthening `resolveLateProposalCommitPublication`, adding `selectionEpoch`, and coordinating `flushProjectDurably`. |
| `R1-03` (`INT-S03`) | Collection-limit recovery semantics | **PENDING** | Tightening `evaluateProposalReceiptCapacity` and `filterClearedRevertedReceipts`, wiring truthful durable cleanup, adding full `N+1` E3 tests. |
| `R1-04` (`INT-S04`) | Behavior-level Reader and navigation verification | **PENDING** | Expanding behavioral tests and Playwright failure-injection journeys. |
| `R1-05` (`INT-S05`) | Restore requirement identity and evidence integrity | **PENDING** | Restoring exact `AAR-01–07`, `APP-00–07`, `CAS-01–15`, `SD-D01–08`, `GAPP-A01–10`, `R01–09`, `IR-01–06`, and Gate C `C1–C6`. |
| `R1-06` (`INT-07/08`) | Verification, self-review, and Gate B-R1 handoff | **PENDING** | Full CI/test/E2E verification and Turkish executive handoff. |
