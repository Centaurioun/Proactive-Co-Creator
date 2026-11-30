# PCC-ARCH-04 — Gate B-R1 Corrective Implementation Plan

## 1. Purpose and Authority

This document defines the authoritative engineering execution plan for **Gate B-R1 Corrective Implementation (`R1-01` through `R1-06`)** under **`PCC-ARCH-04`**, governed by:

- `docs/implementation/codex-qualification/ARCH-04/GATE-B-R1-ASSIGNMENT.md`
- `docs/implementation/codex-qualification/ARCH-04/GAIS-ASSIGNMENT.md`
- `docs/engineering-reference/ARCH-04/SOURCE-MANIFEST.md`
- `docs/engineering-reference/ARCH-04/INTAKE-STATUS.md`
- `docs/engineering-reference/ARCH-04/OPEN-FINDINGS.md`
- `docs/engineering-reference/ARCH-04/DEPENDENCY-MAP.md`
- `docs/engineering-reference/ARCH-04/PREPARATION-REVIEW.md`

Gate B (`510a876cbd6c59460014bfeb60272adf349d91ac`, GitHub Actions run `46414218708`, `692/692` passing tests across `50` suites) is accepted as a foundation with limitations, and **Gate C remains blocked** until all six corrective work units (`R1-01` through `R1-06`) are implemented, verified with red-to-green behavioral regression tests and browser failure-injection journeys, documented with restored authoritative requirement IDs, and accepted by the Project Architect.

---

## 2. Authoritative Requirement Identity Baseline

### 2.1 Independent Architecture Review Findings (`AAR-01`–`AAR-07`)
Source pin: `docs/engineering-reference/ARCH-04/evidence/independent-review/docs/reviews/app-architecture-independent/04-FINDINGS-REGISTER.md` (`85bde294429152a18c7454a5cd9eb824da4beb26`).

- **`AAR-01` (`SOURCE-CONFIRMED DEFECT`, High)**: Reader companion pin strip bypasses the scoped projection (`App.tsx` pin strip rendering `activeProject.pinnedElements` directly instead of `readerScopedProject.pinnedElements` with safe generic type labels).
- **`AAR-02` (`SOURCE-CONFIRMED DEFECT`, Medium)**: Guarded navigation has pre-guard UI side effects (`handleNavigateToDestination` mutating `activeLabTab`, `activeMainTab`, `isSidebarOpen`, and `selectedChunkId` before `navigateToPrimaryArea` evaluates `guardUnsavedInlineDraftChanges()`).
- **`AAR-03` (`PERFORMANCE HYPOTHESIS`, Low-Medium)**: Alternative comparison is an unmeasured repeated-render cost (`activeAlternativeComparison` recomputing across chunks on unrelated App state transitions).
- **`AAR-04` (`STATIC RISK`, Medium)**: Inspected App interaction seams have limited behavior coverage (Reader pin visibility/click behavior, guarded destination rejection preserving tab/sidebar state, late async E3 commit completion after project switch, and metadata/draft save failure propagation).
- **`AAR-05` (`DESIGN IMPROVEMENT`, Medium)**: Root coordination has growing cross-workflow change cost (`App.tsx` coupling navigation, inline draft guard, E3 review lifecycle, metadata/draft persistence, and modal coordination).
- **`AAR-06` (`DESIGN IMPROVEMENT`, Low-Medium)**: Source-text App contracts do not fully establish behavior (tests reading `App.tsx` with `fs.readFileSync` and asserting substrings rather than executing behavior).
- **`AAR-07` (`REJECTED HYPOTHESIS`, Info)**: Rejected: file size or hidden editor alone proves a defect (rejected arbitrary line-count ceilings such as forcing `App.tsx` under 300 lines and rejected treating hidden `ChunkEditor` preservation as a bug without measurement).

### 2.2 `APP-01` Work Units (`APP-00`–`APP-07`) and Correctness Matrix (`CAS-01`–`CAS-15`)
Source pins:
- `docs/engineering-reference/ARCH-04/evidence/app01-assignment/docs/implementation/codex-qualification/APP-TSX-IMPROVEMENT.md` (`7047756ddc903d3751df8d5dffdabe0ca21b68e3`)
- `docs/engineering-reference/ARCH-04/evidence/int-preparation/docs/implementation/codex-qualification/INTEGRATION-01/PLAN.md` (`b0d0dadd994bfb18522b4796ab69628c6cc95af7`)

- **`APP-00`**: Baseline and traceability.
- **`APP-01`**: Reader-facing App projection (`CAS-01`, `CAS-08`; `AAR-01`).
- **`APP-02`**: Guarded navigation and lifecycle (`CAS-02`, `CAS-07`, `CAS-11`; `AAR-02`).
- **`APP-03`**: E3 and metadata safety at the App boundary (`CAS-03`–`CAS-07`).
- **`APP-04`**: Operation origin, cancellation and runtime containment (`CAS-09`, `CAS-11`).
- **`APP-05`**: Characterization and meaningful incremental extraction (`CAS-10`, `CAS-12`, `CAS-15`; `AAR-04`–`AAR-06`).
- **`APP-06`**: Measured performance (`CAS-13`–`CAS-14`; `AAR-03`, `AAR-07`).
- **`APP-07`**: Integrated verification and review.

### 2.3 Deferred `FQ01` Story Development Findings (`SD-D01`–`SD-D08`)
Source pin: `docs/implementation/codex-qualification/FQ01/FINDINGS.md` (`2603d8909838a2d09313e18a9bb430c299508851`).
All eight deferred findings (`SD-D01` mapped to `FQ02`, `SD-D02`–`SD-D08` mapped to `FQ03`) must be preserved verbatim in all active findings registers.

### 2.4 Carried-Forward Findings for Gate C
- **`GAPP-A01`–`GAPP-A10`** from `SEED-REVIEW.md` (`b4172ee830f2c8a8fd82c93b0d4c9269ab56b3af`).
- **`R01`–`R09`** from `ARCH-03-R1/FINDINGS.md` (`4265c6faea7bcf1c21c41ab912d490d6949bf918`) and `OPEN-FINDINGS.md`.
- **`IR-01`–`IR-06`** from `OPEN-FINDINGS.md` (`INT-R1-01` through `INT-R1-06`).
- **Gate C units `C1`–`C6`** from `GAIS-ASSIGNMENT.md`.

---

## 3. Corrective Work Units (`R1-01`–`R1-06`)

### 3.1 `R1-01` — Truthful Metadata and Proposal-Draft Persistence (`INT-S02`, Blocking)
- **Inventory of Persistence Paths & Callers**:
  1. `handleSaveCreativeData` (`App.tsx`) and derived helpers (`handleSaveCreativeLocks`, `handleDeleteProposalDraft`, `handleClearRevertedProposalReceipts`, `handleTogglePinElement`).
  2. `handleSaveProposalDraft` (`App.tsx`).
  3. `UnifiedProposalReviewModal.tsx`: Save Proposal Draft button (`e3-save-draft-btn`), Add Creative Lock (`handleAddCreativeLock`), Toggle/Remove Creative Lock (`handleToggleLockActive`, `handleRemoveLock`), Clear Reverted Receipts (`e3-clear-reverted-receipts-btn`), Delete Saved Draft (`remove-proposal-draft-*`).
  4. `CreativeStudioWorkspace.tsx`: New Session creation (`handleCreateNewSession`), Compass save (`onSaveCompass`), Creative Locks save (`onSaveLocks`), AI session runs (`onUpdateSession`).
  5. `StoryDevelopmentWorkspace.tsx`, `StoryLabWorkspace.tsx`, `AdvancedCreativeToolbelt.tsx`: creative metadata updates routed through `onSaveCreativeData`.
- **Corrective Design**:
  - Introduce `coordinateMetadataPersistence` and same-revision metadata awareness in `lib/controller/projectListSync.ts` and `lib/controller/useDurableWorkspaceActions.ts`.
  - When in-memory metadata or proposal drafts change at the same canonical `revision`, bump `updatedAt` monotonically (`Math.max(Date.now(), (current.updatedAt ?? 0) + 1)`), clear `persistedRevision` on the dirty in-memory copy until durable save resolves, and pass `expectedPersistedRevision: current.persistedRevision ?? current.revision` to `flushProjectDurably`.
  - Never treat `undefined` or `false` as durable success.
  - Before `flushProjectDurably` resolves with `saved: true`, report pending/in-memory state only (never `"Saved ..."`, `"Created persistent session ..."`, `"Added ... Creative Lock"`, `"Removed saved proposal draft"`, `"Cleared ... reverted proposal receipt(s)"`, or `"Pinned ..."`).
  - Transition status to durable success **only** when the specific operation's durable promise resolves with `saved: true` while the project save epoch is current, the active project has not switched or been deleted, and no newer conflicting edit has superseded it.
  - On rejection (`saved: false` or thrown promise — quota, CAS conflict, hydration block, Reader guard, storage error), emit an explicit failure notice, preserve pending in-memory author state in Author mode without clobbering newer edits, and keep export/retry recovery paths available.

### 3.2 `R1-02` — Late E3 Commit Publication and Actual Lifecycle (`INT-S01`, Blocking)
- **Corrective Design**:
  - Add a monotonic active-project selection/lifecycle epoch (`selectionEpoch`) in `useDurableWorkspaceActions.ts` and `App.tsx`, distinct from per-project `saveEpoch`. Increment `selectionEpoch` on project switch (`A -> B`), perspective switch (`Author -> Reader`), project reset/reload, and project deletion.
  - Make all safety parameters of `resolveLateProposalCommitPublication` in `lib/controller/projectListSync.ts` required (`originProject`, `committedProject`, `currentActiveProject`, `currentSavedProjects`, `saveEpochCurrent`, `selectionEpochCurrent`, `canMutateCurrent` — no default-allow).
  - Coordinate `flushProjectDurably` (via `skipAutoReconcile` or baseline identity validation in `reconcileAsyncSaveAcknowledgement`) so `flushProjectDurably`'s internal acknowledgement handler does not overwrite newer same-revision metadata edits or bypass `resolveLateProposalCommitPublication`.
  - **Explicit Unchanged `A -> B -> A` Policy**:
    - When `A -> B -> A` occurs without editing `A`, `selectionEpochCurrent` is `false` while `saveEpochCurrent` is `true` and `sameProjectVersion(currentActiveProject, originProject)` is `true`.
    - Obsolete pre-switch UI intent (`activeUnifiedProposal` modal clearance/feedback, stale undo snapshot overwrite from the pre-switch workflow context) is **suppressed** (`shouldPublishUiIntent: false`, `staleReason: 'selection-epoch-changed'`).
    - Authoritative durable persistence of `committedProject` (`A` at `rev + 1`) is reconciled into `savedProjects` (and exposed to the unchanged active project state without resurrecting stale modal/undo UI state) so valid persisted data is never discarded.
    - When `A` was modified (canonical revision or same-revision metadata edit) during `A` or `A -> B -> A`, neither `activeProject` nor `savedProjects` is clobbered by the stale commit snapshot (`shouldPublishActive: false`, `shouldPublishSavedList: false`, `staleReason: 'active-project-diverged'`).

### 3.3 `R1-03` — Collection-Limit Recovery Semantics (`INT-S03`, Blocking for Claimed Closure)
- **Corrective Design**:
  - Strengthen `evaluateProposalReceiptCapacity` in `lib/controller/projectListSync.ts` so a `selective-revert` proposal at the 60-receipt cap (`N+1`) is permitted **only** when `proposal.provenance?.revertedReceiptId` matches an **existing, non-reverted** (`!r.revertedByRevision`) receipt in `existingReceipts`. Invalid, missing, or already-reverted target receipt IDs must be rejected at capacity.
  - Strengthen `filterClearedRevertedReceipts` in `lib/controller/projectListSync.ts` to verify receipt dependency/inverse integrity: only clear closed revert pairs (a receipt with `revertedByRevision` whose revert receipt exists, and `selective-revert` receipts that have not themselves been left as the sole active inverse dependency of an unresolved chain), preserving active receipts required for future selective reverts.
  - Route `handleDeleteProposalDraft` and `handleClearRevertedProposalReceipts` through the truthful durability contract (`R1-01`) so UI notices and modal feedbacks reflect pending vs. durable storage resolution accurately.
  - Add behavioral tests exercising actual `20`-draft, `60`-receipt, and `12`-pin `N+1` bounds with real `prepareUnifiedProposalAtomicCommit`, `buildSafeSelectiveRevertProposal`, durable cleanup, and reload.

### 3.4 `R1-04` — Behavior-Level Reader and Navigation Verification (`INT-S04`)
- Preserve all 19 existing `tests/appTxxImprovement.test.ts` tests and all `FQ01` protections.
- Add rendered/callback behavioral tests and headless Chromium Playwright failure-injection journeys covering:
  - Reader companion pin filtering (`visibleInReaderIndices`) and safe generic labels (`Pinned Type`).
  - Partial passage cutoff rendering and project switch cutoff reset (`handleSelectProject` resetting `readerProgressIndex`).
  - Stale destination rejection after async flush when project changes (`startProjectId !== currentProjectId`).
  - IME composition / dirty inline editor guard rejecting navigation while preserving active tab, sidebar, selected chunk, and draft content.
  - Citation jump, export, and write operations blocked in Reader mode.
  - Normal Author mode pin navigation, passage viewing, citation opening, and editing.

### 3.5 `R1-05` — Requirement Identity and Evidence Integrity (`INT-S05`)
- Reconcile and update:
  - `docs/implementation/codex-qualification/APP-01/REPORT.md`
  - `docs/implementation/codex-qualification/ARCH-04/PLAN.md`
  - `docs/implementation/codex-qualification/ARCH-04/CHECKPOINT.md`
  - `docs/implementation/codex-qualification/ARCH-04/FINDINGS.md`
  - `docs/implementation/codex-qualification/ARCH-04/REPORT.md`
  - `docs/implementation/codex-qualification/ARCH-04/TRACEABILITY.md`
  - `docs/implementation/codex-qualification/ARCH-04/SIX-CYCLE-LEDGER.md`
  - `docs/implementation/codex-qualification/ARCH-04/GATE-B-R1/{PLAN,CHECKPOINT,FINDINGS,REPORT,SIX-CYCLE-LEDGER}.md`

### 3.6 `R1-06` — Verification, Self-Review, and Gate B-R1 Handoff (`INT-07/08`)
- Execute full verification protocol (`npm ci`, `npm run typecheck`, `npm run lint`, focused suites, `npm test`, `npm run build`, `bash scripts/e2e-browser-smoke.sh`, and Gate B-R1 failure-injection browser journeys).
- Document multi-perspective self-review and stop at the Gate B-R1 handoff without starting Gate C.
