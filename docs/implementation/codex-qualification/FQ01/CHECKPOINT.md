# FQ01 Checkpoint

- **Status:** FQ01 ACCEPTED for bounded local engineering scope; release approval NOT GRANTED
- **Pinned source baseline:** `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`
- **Branch:** `codex/fq01-baseline-stabilization`
- **R2 starting HEAD:** `536e5990461fad84df09401c2e05e38c7ed87279`
- **R1 runtime matrix:** Node `22.13.0`, `22.23.5`, `24.22.3`, and supplementary `26.12.1`; macOS arm64, 672 tests at each runtime
- **R2 verification environment:** Node `v26.12.1`, npm `11.20.0`, macOS arm64
- **Updated:** 2026-11-29
- **R2 code commit:** `3d296e1` (`3d296e1729ce09732c298ad5a3e0b65fb4dbeb3d`)
- **Report:** [REPORT.md](REPORT.md)
- **Findings:** [FINDINGS.md](FINDINGS.md)
- **CodeScene register:** [../CODESCENE-REMEDIATION.md](../CODESCENE-REMEDIATION.md)

## R2 changes

- The proposal builder rejects foreign-project sessions and any session whose `baseRevision` differs from the current project revision. It also checks the persisted first-scope section digest when present; it does not mint a current proposal base for stale draft text.
- The builder rejects missing or out-of-scope targets, duplicate section targets, duplicate or invalid saved segment indices, and selected segment indices that are missing or repeated. It no longer silently skips unresolved targets in Stage All. The original saved plan remains unmodified.
- The Story Development UI disables staging for stale/foreign sessions and displays a revalidation message; prose remains readable/editable. Recovery is manual: review the current manuscript, create a fresh session, and manually carry over/copy prose. There is no automatic transfer or rebase.
- Source digest coverage is limited to the first scoped section and may be absent in legacy sessions; these rely on `baseRevision`. Same-revision changes outside that digest and persisted target reassignment within a broad scope lack per-target provenance. The Project Architect accepted these documented limitations for FQ01 closeout; track for FQ02/FQ03.
- Multi-section undivided prose remains fail-closed. Per-section split and exact anchor mapping are deferred to FQ03.
- Report corrections: previous R1 patch inventory was 15 non-documentation paths and five documentation paths; Node 26 is in `engines` but supplementary to explicit CI; the lockfile drops an optional MCP SDK peer subtree with no required source consumer; E2E-F is scoped to canonical `projects` writes, not all IndexedDB writes.

## R2 verification

- TDD red: before the guard, a saved session at revision N built a new proposal from a project at N+1.
- `npx tsx --test tests/wp04StoryDevQaReview.test.ts`: 9/9 PASS.
- `npm run typecheck`: PASS, zero diagnostics.
- `npm run lint`: PASS.
- `npm test`: 673/673 PASS, 49 suites.
- `npm run build`: PASS, with existing large-chunk warnings.
- `bash scripts/e2e-browser-smoke.sh`: E2E-A–I PASS, zero page/console errors and no blocked provider/inference requests. Run 2026-11-29 17:39:25–17:39:46 UTC.
- Story Development reload remains synthetic `FakeIndexedDB`; browser UI reload is unverified. Linux/Ubuntu CI remains unverified. R1's full Node matrix was not repeated because R2 changed neither dependencies nor runtime requirements.

## R2 change inventory and local state

- Starting patch review: 20 paths, 15 non-documentation and five documentation paths (`+1,535 / -813`).
- R2 adds work in `components/workspace/StoryDevelopmentWorkspace.tsx`, `lib/narrative/development/storyDevelopmentEngine.ts`, and `tests/wp04StoryDevQaReview.test.ts`, plus FQ01 report/findings/checkpoint documentation only.
- The existing owner checkout remains untouched. The `graft/` directory remains untracked and untouched.
- No push, merge, deployment, release, or overlapping FQ02 work has occurred.

## Independent review disposition

- The Project Architect directly inspected the R2 source diff and updated documents.
- Disposition: **FQ01 ACCEPTED for bounded local engineering scope; release qualification is not granted.**
- Accepted limits: incomplete multi-target/legacy digest coverage; per-target provenance deferred to FQ02/FQ03; manual stale-draft recovery; no automatic draft transfer or rebase.
- The reviewer confirmed the six-file incremental patch is within the R2 boundary and found no unrelated application, dependency, CI, storage, or provider changes.
- R2 implementation commit: `3d296e1729ce09732c298ad5a3e0b65fb4dbeb3d`; final documentation closeout is a separate local commit.

## Deferred requirements recorded at final acceptance

- **SD-D01 / FQ02:** Verify revision advancement across supported canonical mutation paths; raise the source-freshness limitation if a supported edit can change manuscript data without changing the relevant revision.
- **SD-D02 / FQ03:** Add exact per-target source digest/version binding.
- **SD-D03 / FQ03:** Set a safe policy for legacy sessions without sufficient provenance.
- **SD-D04 / FQ03:** Implement explicit author-controlled revalidation/rebase without losing drafts or silently refreshing them.
- **SD-D05 / FQ03:** Implement exact multi-section prose mapping and staging.
- **SD-D06 / FQ03:** Align persisted session scope, generated plan, actual source context, and staged target set. The architect observed whole-story mode can retain prior narrow `sectionIds` while generating a broader plan; R2's out-of-scope rejection remains correct.
- **SD-D07 / FQ03:** Investigate Rebuild Plan's potential to discard drafts; preserve authored prose unless the author explicitly chooses to discard it.
- **SD-D08 / FQ03:** Qualify Story Development save/reload, stale-session recovery, and revalidation through browser UI.

These are deferred requirements, not authorization for overlapping implementation. The Architect states the separate PCC-APP-01 assignment may proceed under its existing isolated-worktree/integration rules. Do not begin FQ02 until the next coordinated assignment. Release approval remains NOT GRANTED.
