# FQ01 — Engineering Baseline & Runtime Stabilization

Assignment: `PCC-CODEX-FQ01`
Baseline: `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`
Branch: `codex/fq01-baseline-stabilization`

## Scope

1. Preserve the existing Phase 2 checkout and establish an isolated baseline worktree.
2. Reproduce dependency installation and required verification commands on the available Node/npm runtime; repair the lock only when an actual resolver failure is confirmed.
3. Replace the Story Development hotfix's flexible preview API with one typed contract, verify the render and persisted-session paths, and add regressions for confirmed failures.
4. Prevent E3 staging from replacing one manuscript section with undivided prose intended for multiple sections.
5. Run credential-free local application smoke verification across the assigned workspaces where the available browser/runtime permits it.
6. Record actual evidence, limitations, findings, and exact remaining work in this directory.

## Guardrails

- Do not modify the original Phase 2 checkout or its pre-existing `.gitignore`, `.ignore`, `graphify-out/`, or `scripts/qa/` changes.
- Do not read private manuscripts or expose provider credentials. Use synthetic sample data and no live provider calls.
- Do not change declared dependencies, weaken CI/typechecking, suppress errors broadly, overwrite historical reports, push, merge, deploy, or grant release approval.
- Keep edits limited to failures reproduced within FQ01; record unrelated baseline failures for independent follow-up.

## Acceptance evidence

- Clean `npm ci` succeeds from the resulting lock on the available runtime.
- Typecheck, lint, unit suite, and build results are recorded individually, including failures.
- Story Development preview, segment editing, multi-section staging safety, and saved-session reload have targeted regression coverage.
- Application smoke results distinguish automated checks from manually exercised UI behavior.
- `CHECKPOINT.md`, `FINDINGS.md`, and `REPORT.md` agree with the final source state.
