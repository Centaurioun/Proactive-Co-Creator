# Architecture experiment — seed review and evidence register

**Status:** source-reviewed experimental seed; runtime qualification pending; NOT approved for integration or release.
**APP-01 parent:** d464cdb30e41fdbff46be108889745e366b6e865
**Selective source/test seed:** ce00863ee8535155754c06359560e78a5247a0aa
**Branch:** experiment/pcc-architecture-hotspots
**Historical analysis base:** d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6
**Accepted FQ01 (owner-local; not imported):** 2603d8909838a2d09313e18a9bb430c299508851
**Original input:** owner-uploaded pcc-app02-gemini.patch, 157434 bytes, SHA-256 1b5748ac69bf447581407f44fa1aee8085c118b1d6d546bda3f56266fef6c0d9. It is a review reference, not a patch to apply wholesale. Request the original attachment from the owner for the unadopted source if needed.

## What has actually been adopted

Selective extraction from the Gemini patch, not a reconstruction of FQ01 or a merge of ongoing INT-05–08. Exact old source lines of the four selected App hunks and one export hunk matched the pinned GitHub files before writing. Only the necessary imports were changed. The original bodies of handleSaveCreativeData, handleSaveProposalDraft and handleApplyUnifiedProposal were checked for exact preservation. No changes to package manifests, lockfile, schema, provider, storage or CI files.

| File | Change |
|---|---|
| App.tsx | 3490 → 3246 physical lines; nav/banner, world and export wiring extracted |
| components/workspace/WorkspaceNavBar.tsx | 232 lines; Gemini nav/banner presentation |
| components/world/WorldCanvasHost.tsx | 178 lines; Gemini six-world-view presentation |
| lib/workspace/projectExports.ts | +63 lines; shared export handler factory |
| tests/appTxxImprovement.test.ts | existing source-location assertions adapted for nav and world; other assertions retained |
| tests/architectureSeed.test.ts | 209 lines; four SSR/characterization tests adapted from Gemini, including controlled Author/Reader × Calm/Deep comparisons |

Net production LOC +229, root LOC -244; not a measured reduction of complexity or runtime cost. No independent install/typecheck/lint/test/build/browser execution performed by the Architect for this seed. Source review only. The APP-01 parent had known historical npm11 lock/native Lightning CSS and typecheck problems; the local accepted FQ01 fixes have not been imported. The experiment must not claim zero diagnostics, full test pass, measured render gains or CodeHealth improvements without fresh evidence.

## Gemini APP-02 review (six cycles)

1. Scope/inventory: Original 8-file patch +2138/-1054; App 3490→2808, total production net +572. All 17 old-source hunks in the three modified existing files matched pinned source in the earlier review. It is a genuine presentation-boundary experiment, not a complete architecture rewrite.
2. Dependencies/alternatives: preserve single root project/undo authority; reject whole-patch replacement, global context/mega-controller rewrite, arbitrary LOC targets. Selective extraction is preferred. New components must not recreate competing write authority.
3. Contracts: nav/banner is the strongest narrow seam; world/export adopted as presentation/factory candidates with inherited restrictions explicitly unresolved. CompanionHost (546 lines, ~16 view inputs and 25 commands) and WorkspaceModalHost (235 lines, ~20 view inputs and 28 commands) remain unadopted conditional candidates. Separate contracts by actual feature/perspective needs; do not mechanically split every panel.
4. Failure/recovery: old App callbacks and raw data inputs are not evidence of safety. Preserve reader gating, proposal target identity, E3, durable commit, recovery, source provenance, operation origin, editor lifecycle. INT-S01–S04 are owned by the existing integration engineer. Never restore old callback implementations over newer fixes.
5. Usability/performance: the reported microbenchmark (0.012 ms small, 0.059 ms ~100k words) is not independently verified; no general O(N) complexity conclusion, no browser performance or bundle benefit established. Static imports do not create lazy chunks. SSR tests are useful characterization, not interaction or IndexedDB proof. Keep hidden editor and guarded remount behavior.
6. Integration/review: preserve exact original patch and branch; do not merge wholesale. Rebind adopted module interfaces to eventual accepted integration source, rerun affected behavior and all gates. No second competing implementation of active INT work.

## Outstanding review register

These are evidence categories, not ten independently reproduced defects. Maintain the original IDs when reporting dispositions.

| ID | Evidence / status | Required evaluation |
|---|---|---|
| GAPP-A01 | inherited risk: raw project/snapshot/other projects reach Reader-facing hosts | distinguish permissible domain use from render/payload leak; use narrower safe contracts when evidence warrants; inspect all six world modes, currentPrompt/consistencyIssues, source/citation/navigation/counts. |
| GAPP-A02 | inherited App late E3 acknowledgement source risk | INT-S01 ownership; investigate read-only; do not duplicate the integration engineer's correction. |
| GAPP-A03 | inherited optimistic metadata acceptance/durable-result distinction | INT-S02 ownership; inspect caller contracts, retry and no-loss; do not duplicate. |
| GAPP-A04 | inherited nested navigation and early destination state | INT-S04 ownership; evaluate schedule and rebind after integration, not wholesale callback copy. |
| GAPP-A05 | original Gemini test confounded perspective and disclosure | seed test now varies both independently and preserves existing AI Settings deep/calm policy; test not executed by Architect. |
| GAPP-A06 | original modal/citation SSR tests lacked strong negative cases | unadopted; test actual populated proposal and anchor in both modes, plus interaction when feasible. |
| GAPP-A07 | broad Companion/Modal view/commands contracts | unadopted; evaluate feature-specific views, stable identity, no generic setter bag, no arbitrary further split. |
| GAPP-A08 | export authorization/origin across delayed callbacks | hypothesis; guard remains at App boundary; verify captured project, perspective changes and no unexpected export. |
| GAPP-A09 | memoization invalidation under changed project/target/same-revision metadata | hypothesis in unadopted Companion; measure representative workloads; avoid speculative optimization. |
| GAPP-A10 | resume breadcrumb label and target across Reader scope/switch | inherited risk in adopted banner; test real forbidden label/target and guard; do not infer a leak solely from raw prop. |

Preserve CAS-01–15, AAR-01–07 and FQ01 SD-D01–08 as separate registers. SD-D01 is an open FQ02 revision-contract verification requirement; SD-D02–08 remain FQ03 work, not closed by this experiment. No release authorization.

## Source documents

- Original APP-01 assignment: https://github.com/Centaurioun/Proactive-Co-Creator/blob/7047756ddc903d3751df8d5dffdabe0ca21b68e3/docs/implementation/codex-qualification/APP-TSX-IMPROVEMENT.md
- Independent nine-document review: https://github.com/Centaurioun/Proactive-Co-Creator/tree/85bde294429152a18c7454a5cd9eb824da4beb26/docs/reviews/app-architecture-independent
- APP-01 findings: https://github.com/Centaurioun/Proactive-Co-Creator/blob/d464cdb30e41fdbff46be108889745e366b6e865/docs/implementation/codex-qualification/APP-01/FINDINGS.md
- Six-Cycle methodology: docs/implementation/narrative-workspace/10-six-cycle-review.md
- Historical CodeScene snapshot: https://codescene.io/projects/88207/jobs/8653033/results (analyzed SHA unknown; scores are investigation leads, not current measurements).
