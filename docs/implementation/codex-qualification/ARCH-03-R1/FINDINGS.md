# PCC-ARCH-03-R1 — Findings & Complete Disposition Register

## 1. Mandatory R1 Remediation Findings (`ARCH03-R01` – `ARCH03-R05`)

| ID | Work Package | Severity | Status | Evidence & Resolution |
|---|---|---|---|---|
| `ARCH03-R01` | `R1-WP01` | High | **Resolved** | `scopeResumeBreadcrumbForReader` (`lib/workspacePreference.ts`) now fails closed when `permittedSessionIds` is omitted, rejects `sandboxId`/`pendingProposalId`/`analysisRunId` and non-allowlisted `mode`, and strips author-only `companionKind`. `App.tsx` consolidates duplicated `Header`/`ResumeWorkBanner` resume logic into a single `handleResumeWork(dismissBanner)` that re-validates live against `activeProjectRef.current`, `readerPerspectiveRef.current`, and `filterCreativeSessionsForReaderScope`. |
| `ARCH03-R02` | `R1-WP02` | High | **Resolved** | `lib/workspace/projectExports.ts` derives `contentExports` from the same `project` snapshot, checks live `canExport()` synchronously and immediately before every download dispatch, adds guarded sync export helpers, and exposes injectable `sinks`/`loaders`. `StorageAlertBanner.tsx` removes direct `triggerProjectBackupDownload` and accepts `canExport`/`onExportStoredCopy`. `App.tsx` switches `guardProjectExport` to live `readerPerspectiveRef.current` and routes all `StorageAlertBanner`, `ProjectHub`, `HistoryPanel`, `ContextualInspector`, `NarrativeReview`, and `ManuscriptEditor` exports through it. Verified with controlled deferred async gates + download spies (0 downloads after mid-flight revoke). |
| `ARCH03-R03` | `R1-WP03` | High | **Resolved** | `createCanonicalPlanHandlers` (`lib/controller/useCanonicalPlanHandlers.ts`) enforces `canMutate()` in `commitTransaction`, `handleUndo`, `handleRedo`, and `handleRestoreRevision`. `useGlobalWorkspaceShortcuts` (`resolveWorkspaceUndoRedoShortcut`) blocks `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z` when `canMutate()` is false. `WorkspaceBottomBar.tsx` adds safe `readerMode` projection hiding `undoLabel`/`redoLabel`/`pendingDecisionCount`/`revisionCount`/`isOutdated` without mutating history. `App.tsx` gates `StorageAlertBanner` Undo and `ManuscriptEditor` Undo/Redo in Reader mode. |
| `ARCH03-R04` | `R1-WP04` | Medium-High | **Resolved** | `CommandPaletteModal.tsx` exports pure `buildCommandPaletteItems` & `filterCommandPaletteItems`, uses clipped `readerProjection.permittedSections` (eliminating unclipped word-count leaks on partial UTF-16 cutoffs) and `readerProjection.permittedEntities`, and omits author-only commands (`wp05-compass-dna`, `wp05-toolbelt`, `wp05-story-lab`, `wp05-preset-lab`) in Reader mode. `App.tsx` live-guards `onOpenStudioSubView`, `onApplyWorkspacePreset`, and `onOpenCreativeSession`. Verified with paired fixtures differing only in hidden post-cutoff prose and explicit search queries. |
| `ARCH03-R05` | `R1-WP05` | Medium-High | **Resolved** | `EpistemicMatrixWorkspaceV5.tsx` keys the neutral Reader Boundary notice strictly on public `readerCutoffOrder !== null` instead of `matrix.hiddenAssertionsCount > 0`. Verified byte-for-byte HTML indistinguishability across 0, 1, and 3 hidden post-cutoff assertions holding permitted data constant. |

## 2. Newly Discovered Cross-Cutting Omissions (`ARCH03-R06` – `ARCH03-R09`)

| ID | Discovered In | Severity | Status | Evidence & Resolution |
|---|---|---|---|---|
| `ARCH03-R06` | `StorageAlertBanner.tsx` | High | **Resolved** | `Export Stored Copy` invoked `triggerProjectBackupDownload(conflictProj, ...)` directly inside the banner component, bypassing `guardProjectExport`. Replaced with `onExportStoredCopy` + `canExport` prop routed through live-ref `guardProjectExport`. |
| `ARCH03-R07` | `App.tsx` (`ProjectHub` & `HistoryPanel`) | Medium-High | **Resolved** | 10 direct export callbacks (`onExportJsonBackup`, `onExportJson`, `onExportStoryBibleMarkdown`, `onExportPromptText`, `downloadBackup`, `onExportStoryBible`, `onExportPrompt`, `onExportIssuesAudit`, `onDownloadAllProjectsArchive`) and `HistoryPanel` mutation callbacks (`onRestoreRevision`, `onCreateNewProject`, `onDeleteProject`, `onImportProjectJson`) inside `ProjectHub` bypassed `guardProjectExport`/`guardAuthorWorkspaceWrite`. All now live-guarded in `App.tsx`. |
| `ARCH03-R08` | `lib/narrative/intelligence/epistemicMatrix.ts` | High | **Resolved** | `canonClaimsById` indexed all confirmed `project.narrative?.claims` without Reader cutoff filtering, allowing an early belief with `contradictsCanonClaimId` pointing to a post-cutoff canon claim to render `isFalseBelief: true` and leak `contradictsCanonText` in Reader mode. Fixed by filtering claim anchors against `cutoffOrder` and `cutoffChar` (`anchor.start` / `anchor.end`). |
| `ARCH03-R09` | `App.tsx` (`CommandPaletteModal.onOpenCreativeSession`) | Medium | **Resolved** | Caught during Omission Reviewer self-review: `onOpenCreativeSession` checked raw `creativeSessions` instead of live Reader-scoped `filterCreativeSessionsForReaderScope`. Hardened to re-validate live against `readerPerspectiveRef.current`. |

## 3. Preserved Prior ARCH-03 Findings (`ARCH03-01` – `ARCH03-06`)

| ID | Disposition | Notes |
|---|---|---|
| `ARCH03-01` | **Preserved** | Unused `Relationship` import removal in `App.tsx` retained. |
| `ARCH03-02` | **Preserved** | `WorldCanvasHost` / `BeliefGraph` Reader scoping of `originalIdea` and `consistencyIssues` retained and verified. |
| `ARCH03-03` | **Preserved & Strengthened** | Exact hidden assertion count removal retained and upgraded by `ARCH03-R05` to eliminate existence disclosure completely. |
| `ARCH03-04` | **Superseded / Closed by `ARCH03-R01`** | Initial Reader breadcrumb scoping strengthened to fail closed on omitted `permittedSessionIds`, `sandboxId`, author-only fields, and consolidated live re-validation. |
| `ARCH03-05` | **Superseded / Closed by `ARCH03-R02`** | Initial export guard strengthened with live-ref authorization, consistent snapshot derivation, complete `StorageAlertBanner`/`ProjectHub` coverage, and controlled async race tests. |
| `ARCH03-06` | **Superseded / Closed by `ARCH03-R04`** | Initial Command Palette filtering strengthened with clipped `permittedSections` word counts, hidden Studio subviews/presets, and query-filtering paired-fixture tests. |

## 4. Historical Audit & Qualification ID Dispositions

### `GAPP-A01` – `GAPP-A10`
- `GAPP-A01`: **Resolved & Preserved** (`WorldCanvasHost` + `EpistemicMatrixWorkspaceV5` + `epistemicMatrix.ts` canon corroboration).
- `GAPP-A02` – `GAPP-A05`: **Preserved / Verified No Regression** (persistence, hydration, and controller boundaries intact; 79/79 targeted suite pass).
- `GAPP-A06`: **Resolved & Strengthened** (`CommandPaletteModal`, `ReviewDiffModal`, `WorkspaceBottomBar`, `StorageAlertBanner` Reader gating).
- `GAPP-A07`: **Out of Scope / Deferred** (no new global state or speculative refactor).
- `GAPP-A08`: **Resolved & Strengthened** (`projectExports.ts`, `StorageAlertBanner`, `ProjectHub`, `NarrativeReview`, `ManuscriptEditor` export gating + live-ref checks).
- `GAPP-A09`: **Preserved / No Regression** (existing `WorkspaceNavBar`, `WorldCanvasHost` decomposition retained).
- `GAPP-A10`: **Resolved & Strengthened** (`scopeResumeBreadcrumbForReader` fail-closed + consolidated `handleResumeWork`).

### `CAS-01` – `CAS-15` (Codex Architecture & Safety Series)
- `CAS-01` – `CAS-15`: **Preserved / Respected**. No Codex persistence/CAS/transaction ownership modified; `tests/storageLifecycle.test.ts` and `tests/releaseQualification.test.ts` verified 100% passing.

### `AAR-01` – `AAR-07` (AI Audit Remediation Series)
- `AAR-01` – `AAR-07`: **Preserved / Out of Scope**. No server provider/OAuth/AI route contracts weakened or altered. (Loopback HTTP server tests blocked by non-network sandbox `listen EPERM` and honestly marked `NOT TESTED` here.)

### `SD-D01` – `SD-D08` (Story Development / Codex Ownership Series)
- `SD-D01` – `SD-D08`: **Explicitly Out of Scope / Untouched** per assignment boundaries.
