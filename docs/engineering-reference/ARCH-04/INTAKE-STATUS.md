# ARCH-04 source intake — ACCEPTED FOR PREPARATION (2026-11-30)

Remote source recovery is complete. Both branch tips, exact commit identities, verified signatures and parent relationships were checked using GitHub. This supersedes historical "missing local-only" statements in archived evidence. It does not certify integrated application behavior.

- FQ01: [2603d8909838a2d09313e18a9bb430c299508851](https://github.com/Centaurioun/Proactive-Co-Creator/commit/2603d8909838a2d09313e18a9bb430c299508851), branch codex/fq01-baseline-stabilization; parent d0b8f9193514ce495814795c3a4a512029a07192; verified signature. Seven commits from original baseline d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6. Accepted bounded local engineering scope, not a release.
- INT preparation: [b0d0dadd994bfb18522b4796ab69628c6cc95af7](https://github.com/Centaurioun/Proactive-Co-Creator/commit/b0d0dadd994bfb18522b4796ab69628c6cc95af7), branch codex/pcc-integration-01-preparation; parent 164e82a117d8f6db8d3badc68414e3de789d70a2; verified signature. Two additional commits from FQ01; **the cumulative delta is exactly one added plan document**. Actual integration NOT STARTED, no execution candidate or INT test evidence. Owner confirms Codex inactive; GAIS now owns bounded integration under the current assignment, not the historical stopped local plan.
- Final APP-01: d464cdb30e41fdbff46be108889745e366b6e865, five commits from original baseline, superseding the older APP snapshot in the INT plan.
- Exact FQ01/APP-01 path overlap on final pins: lib/narrative/qa/storyQaEngine.ts, lib/narrative/readerScope.ts. Inspect semantic cross-file conflicts as well. [FQ01 delta](https://github.com/Centaurioun/Proactive-Co-Creator/compare/d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6...2603d8909838a2d09313e18a9bb430c299508851); [INT delta](https://github.com/Centaurioun/Proactive-Co-Creator/compare/2603d8909838a2d09313e18a9bb430c299508851...b0d0dadd994bfb18522b4796ab69628c6cc95af7); [APP-01 delta](https://github.com/Centaurioun/Proactive-Co-Creator/compare/d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6...d464cdb30e41fdbff46be108889745e366b6e865).

## Exact supplementary archive

All entries below are the original immutable Git blobs, with executable/non-doc material renamed to terminal .txt, including the lockfile and shell script. No active application file has been changed. All paths relative to docs/engineering-reference/ARCH-04/.

| Stage | Original path | Status | + / − | Blob SHA | Local reference |
|---|---|---|---:|---|---|
| fq01 | components/workspace/StoryDevelopmentWorkspace.tsx | modified | 86 / 33 | 1d796790df3ec5c77509b2e8369dca569ff36624 | snapshots/fq01/components/workspace/StoryDevelopmentWorkspace.tsx.txt |
| fq01 | docs/implementation/codex-qualification/CODESCENE-REMEDIATION.md | added | 62 / 0 | 227c19bab113806dea83bbcb78fedd9d42c7b1b5 | evidence/fq01/docs/implementation/codex-qualification/CODESCENE-REMEDIATION.md |
| fq01 | docs/implementation/codex-qualification/FQ01/CHECKPOINT.md | added | 61 / 0 | 316f07e4da51d8f1ae56b5d6ea73e91dd319d798 | evidence/fq01/docs/implementation/codex-qualification/FQ01/CHECKPOINT.md |
| fq01 | docs/implementation/codex-qualification/FQ01/FINDINGS.md | added | 105 / 0 | 428b2ce6af152b31158532de40b7b1dcf982af10 | evidence/fq01/docs/implementation/codex-qualification/FQ01/FINDINGS.md |
| fq01 | docs/implementation/codex-qualification/FQ01/PLAN.md | added | 29 / 0 | 73e1940efb12bd32ba1566b8c9d0d9c79638c60c | evidence/fq01/docs/implementation/codex-qualification/FQ01/PLAN.md |
| fq01 | docs/implementation/codex-qualification/FQ01/REPORT.md | added | 117 / 0 | 36c6edbd11a3ae6f815a166d23855ecbf86985e2 | evidence/fq01/docs/implementation/codex-qualification/FQ01/REPORT.md |
| fq01 | lib/narrative/development/storyDevelopmentEngine.ts | modified | 66 / 37 | d86c27e79b9eed2745821826c43968a8a0613710 | snapshots/fq01/lib/narrative/development/storyDevelopmentEngine.ts.txt |
| fq01 | lib/narrative/qa/storyQaEngine.ts | modified | 1 / 1 | db75152f92d18079cc34fcb39e02eeacaafad698 | snapshots/fq01/lib/narrative/qa/storyQaEngine.ts.txt |
| fq01 | lib/narrative/readerScope.ts | modified | 23 / 17 | f63feeb3067f5188113f1efc495b70bde95c5331 | snapshots/fq01/lib/narrative/readerScope.ts.txt |
| fq01 | lib/narrative/recovery/fullFidelityRecovery.ts | modified | 1 / 49 | 5caea44fc59f7ec97b12388153fbcd01d94bb86d | snapshots/fq01/lib/narrative/recovery/fullFidelityRecovery.ts.txt |
| fq01 | lib/narrative/review/analysisRunEngine.ts | modified | 15 / 21 | b36b3d11c5c72f196accf63ab09c58244080a60b | snapshots/fq01/lib/narrative/review/analysisRunEngine.ts.txt |
| fq01 | lib/narrative/sample/saltLedgerSample.ts | modified | 2 / 0 | 6c5f7081665ccd7f6332f254c7c334dd095db6f8 | snapshots/fq01/lib/narrative/sample/saltLedgerSample.ts.txt |
| fq01 | package-lock.json | modified | 892 / 641 | cec14845ef37bdeea3783c060be6397276770694 | snapshots/fq01/package-lock.json.txt |
| fq01 | scripts/e2e-browser-smoke.sh | modified | 26 / 19 | 8e377adcf8a2e81db4a1bf8cae13a862922a257c | snapshots/fq01/scripts/e2e-browser-smoke.sh.txt |
| fq01 | services/apiClient.ts | modified | 2 / 2 | d59411e339edc18dac4375c17ae56156d90633b7 | snapshots/fq01/services/apiClient.ts.txt |
| fq01 | shared/creativeSessionTypes.ts | modified | 3 / 1 | 1580cef9b05b4e2de6eec7c5912ee9976fd07c74 | snapshots/fq01/shared/creativeSessionTypes.ts.txt |
| fq01 | shared/narrativeAiSchemas.ts | modified | 3 / 0 | be89eee98de58e344303559a83fe9fddae0e1803 | snapshots/fq01/shared/narrativeAiSchemas.ts.txt |
| fq01 | shared/unifiedProposalTypes.ts | modified | 1 / 1 | 4a0e71ea4d9f77c20b9d7557bd4908033d2fab00 | snapshots/fq01/shared/unifiedProposalTypes.ts.txt |
| fq01 | tests/wp04StoryDevQaReview.test.ts | modified | 273 / 0 | c2b4d7feeee07bddb9255e3f20a4c8b18032555b | snapshots/fq01/tests/wp04StoryDevQaReview.test.ts.txt |
| fq01 | tests/wp08FinalIntegrationAndRemediation.test.ts | modified | 95 / 0 | 1162d8d3b0072168938d8235a4282fe66b53a414 | snapshots/fq01/tests/wp08FinalIntegrationAndRemediation.test.ts.txt |
| int-preparation | docs/implementation/codex-qualification/INTEGRATION-01/PLAN.md | added | 136 / 0 | e81fcb66976978fd284fe82a9b45c46939148fb1 | evidence/int-preparation/docs/implementation/codex-qualification/INTEGRATION-01/PLAN.md |

## Required usage

Use the FQ01 snapshots to reconstruct the exact FQ01 control from the unchanged original baseline (every changed non-doc path is present); verify resulting blobs when tooling permits. Restore the accepted lockfile exactly, not a newly resolved approximation. Retain original tests and current M6 E2E script. Then reconcile APP-01 relative to the same baseline. Non-overlapping exact changes may be adopted if contracts match; manually reconcile both overlapping paths. Do not replace the live integrated readerScope or storyQaEngine with either branch wholesale. The INT preparation plan is historical evidence, not an execution candidate; perform Gate B rather than wait for a nonexistent active Codex integration. Record missing APP individual evidence and close it in Gate B. No original manuscript or paid provider activity.

Authoritative SD-D01–08 wording lives in the exact FQ01 FINDINGS.md archived above; preserve verbatim and ownership. R1 matrix and R2 673 tests are historical local reports, not fresh GAIS qualification. Linux/Ubuntu remains unverified for FQ01. No actual tests were rerun during publication or this documentation supplement.

Gate A remote availability is resolved; GAIS must still verify that the pulled files are visible, source integrity and control environment. Gate B qualification and architect acceptance remain required before Gate C. No release approval.
