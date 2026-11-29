# PCC-ARCH-03 — Completion Report & Adoption Strategy

## 1. Summary

On isolated local branch `experiment/gemini-hotspot-refinement` (branched from pinned delivery HEAD `b4172ee830f2c8a8fd82c93b0d4c9269ab56b3af`), we completed a Six-Cycle cross-file architectural investigation across Clusters A–E and implemented bounded, TDD-verified improvements closing **6 confirmed defects** (`App.tsx:160` seed lint error, `GAPP-A01`, `GAPP-A06`, `GAPP-A08`, `GAPP-A10`, and `EpistemicMatrixWorkspaceV5` numeric hidden-count leak) without touching `package.json`, `package-lock.json`, schema/provider/credential contracts, or ongoing INT-05–08 / FQ02 ownership.

## 2. Six-Cycle Refinement Summary

| Cycle | Focus | Challenge & Key Outcome |
|---|---|---|
| **1. Scope & Inventory** | Clusters A–E + baseline gates | Verified baseline `npm run lint` failed (`App.tsx:160`), `typecheck` had 61 pre-existing diagnostics, `build` was blocked by `lightningcss.darwin-arm64.node`, and confirmed live Reader/export leaks in `WorldCanvasHost`, `EpistemicMatrixWorkspaceV5`, `ResumeWorkBanner`, `projectExports`, `ReviewDiffModal`, and `CommandPaletteModal`. |
| **2. Alternatives & Ordering** | Multi-perspective comparison | Rejected whole-patch adoption of unadopted `CompanionHost` (546 LOC) and `WorkspaceModalHost` (235 LOC) due to broad setter bags (25–28 commands) and INT conflict risk; selected bounded hardening + pure zero-import helpers. |
| **3. Contracts & TDD** | RED → GREEN implementation | Wrote 6 failing tests in `tests/arch03Refinement.test.ts` (6/6 RED), implemented minimal fixes across 6 production files, verified 6/6 GREEN + 90/90 across 8 targeted suites + 0 lint errors. |
| **4. Adversarial Failure** | Delayed async & Reader boundary | Exercised mid-flight Reader/project switch during dynamic `import(...)` export, forbidden future-section resume breadcrumbs, and save-before-navigate Studio flows. Preserved INT-S01–S04 and FQ02 read-only boundaries. |
| **5. Usability & Performance** | Measured 2k / 25k / 100k-word benchmarks | Measured `buildReaderScopedProjection` (0.179ms p50), `scopeResumeBreadcrumbForReader` (0.000ms p50), and `compareProjectsLocally` (0.092ms p50) at 100k words; rejected speculative memoization (GAPP-A09). |
| **6. Integration & Reviews** | Structured self-review (Evidence + Omission) | Explicitly labeled as multi-perspective self-review (subagents lacked Mac Connected Folder access). Omission Reviewer caught 2 additional Reader gaps (`WorldCanvasHost` `onRelationshipChange`/`onAttributeChange` guards and `original-reference` `Pin` button); both fixed and re-verified. |

## 3. Independent Review Findings & Dispositions (Structured Self-Review)

- **Evidence Reviewer:** Confirmed zero unsupported performance claims (isolated Node microbenchmarks separated from blocked browser/Vite profiling), verified `npm run lint` moved from 1 error to 0 errors/0 warnings, verified `npm run typecheck` stayed at exact 61 pre-existing diagnostics (0 in modified/added files), and confirmed `build` / browser E2E remain explicitly marked BLOCKED.
- **Omission Reviewer:** Caught two in-scope omissions in `App.tsx`:
  1. `WorldCanvasHost` `onRelationshipChange` / `onAttributeChange` callbacks were not wrapped in `guardAuthorWorkspaceWrite()` → **Fixed & re-verified**.
  2. `original-reference` companion still rendered an author `Pin` button in Reader mode → **Fixed & re-verified**.

## 4. Adoption Strategy on Eventual Qualified Baseline (`FQ01 + APP-01 + INT`)

**Do NOT merge this experimental branch directly into `main` or overwrite ongoing INT-05–08 work.** Instead, once the integration owner delivers the qualified `FQ01 + APP-01 + INT` baseline (with the darwin-arm64 Lightning CSS lockfile resolved):
1. Cherry-pick or re-apply the 4 independent, low-conflict units from `pcc-arch03-gemini.patch`:
   - `lib/workspacePreference.ts` (`scopeResumeBreadcrumbForReader`) + `App.tsx` breadcrumb wiring (`GAPP-A10`)
   - `lib/workspace/projectExports.ts` (`canExport`/`onBlocked`) + `App.tsx` export guards (`GAPP-A08`)
   - `components/world/WorldCanvasHost.tsx` + `EpistemicMatrixWorkspaceV5.tsx` (`GAPP-A01`)
   - `components/workspace/CommandPaletteModal.tsx` + `App.tsx` `ReviewDiffModal`/bottom-bar/Studio-nav guards (`GAPP-A06`)
2. Re-run `npm ci`, `npm run lint`, `npm run typecheck`, full `npm test`, `npm run build`, and serial browser E2E-A–I on the integrated baseline before any release approval.
3. Defer `ImportWorkflow.tsx` modularization (Cluster C) and shared `createCombinedSignal` extraction (Cluster D) to post-INT / FQ03–FQ07 tracks.
