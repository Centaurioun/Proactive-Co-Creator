# PCC-APP-01 Durable Checkpoint

## Identity

- Source baseline: `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`
- App blob: `a94a1b474d04170f8d45e9e177aa41428064040b`
- Branch: `codex/app-tsx-improvement`
- Worktree: `/Users/yusuf/.codex/worktrees/pcc-app01`
- Runtime: Node `v26.12.1`, npm `11.20.0`
- Initial tracked worktree: clean at pinned baseline; Trail created an untracked `graft/` cache during graph queries, which will be removed before first source commit.
- Initial metrics: `App.tsx` 3,322 lines; 68 React hook calls; 66 top-level import declarations.

## Baseline commands

- `npm ci` — **BLOCKED before dependency installation** (exit 1): committed `package-lock.json` is inconsistent with `package.json`; npm reports missing optional platform packages including `@tailwindcss/oxide-*`, `lightningcss-*`, and `@esbuild/*`. No manifest/lockfile edits made.
- `npx npm@10.9.4 ci` — **PASS** (exit 0): installed 328 packages from the unchanged committed lockfile. The ambient npm 11.20.0 `npm ci` failed because its lock consistency check reported missing platform optional packages.
- `npm test` — **PARTIAL/BLOCKED** (exit 1): 667 passed, 1 test file failed before suite discovery because `tests/securityAndNodeCompat.test.ts` imports `vite.config.ts`, which cannot load `lightningcss.darwin-arm64.node`.
- `npm run typecheck` — **FAIL at baseline** (exit 1): 61 TypeScript diagnostics across 9 existing files, including `StoryDevelopmentWorkspace`, `storyDevelopmentEngine`, `readerScope`, and related narrative modules. No App.tsx diagnostic appeared in the baseline output.
- `npm run lint` — **PASS** (exit 0).
- `npm run build` — **BLOCKED** (exit 1): same missing Lightning CSS Darwin arm64 native module while loading `vite.config.ts`.
- Browser smoke not run: the local dev/build toolchain cannot load the required CSS native module. `playwright-cli` exists, but no application server can start from this environment.
- Manifest and lockfile remain unchanged. No source workaround or package was added to conceal the baseline environment issue.

## Independent investigations

- Six read-only Luna/medium specialists completed or returned findings: composition, navigation, persistence, Reader boundaries, tests/performance, and failure scenarios. No investigator edited files.
- Confirmed source paths: raw companion pins bypass reader projection; pin projection matches ID without kind; search closes before guarded flush; stale guarded destinations are not superseded; proposal preview falls back to current project; proposal/receipt/pin arrays silently truncate; late backup report/activity is stamped with current project; per-operation Cancel invalidates all active project tickets; Reader-facing save callbacks can reach canonical project metadata writes.
- Existing protections verified: durable per-project queues/CAS and stale acknowledgement checks; navigation blocks failed draft flush and rechecks IME/restore; AI ticket completion has stale-result tests; deletion route invokes current project invalidation and durable deletion path.

## Progress ledger

- [x] Isolated worktree and branch established from pinned source SHA.
- [x] Full assignment source read; all nine independent review documents read at review pin `85bde294429152a18c7454a5cd9eb824da4beb26`.
- [x] Product blueprint, requirement traceability, GAIS K3/K5/K6, WP07 owner decision, narrative architecture/file map, six-cycle guide, and existing tests inspected.
- [x] PLAN and this checkpoint written before source edits.
- [x] Confirm baseline test/tooling route; npm 10 installs from exact lock, but missing Darwin optional binary blocks one test file and build.
- [ ] APP-01–07 implementation and evidence.
- [ ] Independent Evidence and Omission reviews.
- [ ] Final verification, clean diff audit, coherent commits, branch publication, remote SHA verification.

## Decisions / limitations

- Ruling: Use pinned `d96a80b` rather than newer local FQ01/main candidates because no newer verified committed FQ01 integration baseline was established as suitable; this keeps review findings traceable and leaves FQ01 untouched.
- Ruling: Preserve project-wide ticket invalidation for project deletion, but use exact-ticket cancellation for UI operation cancellation because the UI exposes per-operation Cancel.
- Limitation: Runtime/browser behavior is not yet reproduced. Source tracing is not runtime proof.
- Limitation: No release approval; no main merge.
