# Adversarial review

## Reviewer and scope

A fresh seventh agent, configured as GPT-6 Luna / medium, reviewed the initial synthesis against pinned source commit `d96a80b571746a0116ba7ac6c07a1c67ffd8ffe6`. It independently checked AAR-01 through AAR-07, source/test references, severity and recommendations. It made no file changes and did not rely on agreement with the initial investigators.

## Review disposition

No AAR finding was rejected as wholly unsupported. The reviewer accepted the source paths for the Reader pin projection bypass, guarded-navigation pre-state changes, repeated comparison calculation, bounded test seam concerns and root coordination cost. It accepted rejecting file size/hidden-editor cost as defects without evidence.

### Accepted corrections applied

1. **AAR-01 wording and severity:** Retained `SOURCE-CONFIRMED DEFECT` only as a source-visible projection bypass, explicitly marked runtime disclosure unverified. Severity remains moderate but provisional on the intended Reader-mode contract for the project-wide pin strip. The report distinguishes out-of-scope target labels from custom spoiler-bearing text on an otherwise permitted target.
2. **Pin kind alignment:** `buildReaderScopedProjectView` currently permits a pin if its `targetId` appears in either permitted ID set. The recommendation now requires matching `pin.kind` to the relevant permitted-ID set, and the verification plan tests click behavior as well as display.
3. **AAR-02 ordering:** Changed roadmap wording from “state atomic” to “align UI state changes with guarded navigation.” Source establishes that the search modal closes before a helper that may reject navigation; it does not establish an API guarantee of transactional state. The report keeps command-palette downstream effects qualified and does not claim data loss.
4. **AAR-04 scope:** Renamed and qualified it as limited behavior coverage at inspected App interaction seams, not a repository-wide finding. Helper/source tests remain useful but do not alone demonstrate runtime behavior in the App.
5. **AAR-03:** Kept as a performance hypothesis only. The source proves repeated synchronous derivation in the render branch; user impact requires profiling. Any memoization must invalidate on both compared projects.
6. **AAR-05:** Kept as an optional maintainability improvement, grounded in the architecture document’s composition-root role and existing extracted hooks. No rewrite/reducer is recommended.
7. **AAR-06/07:** Retained source-contract-test limitations with nuance and rejected performance/file-size assertions absent measurement. Unmounting the editor could alter draft/selection continuity.

## Additional strengths checked

- Reader scope explicitly calls for conservative pre-retrieval and UI gating (`readerScope.ts:16–18`), and its scoped-project docstring states it should not leave unscoped narrative arrays or spoiler Story Bible data exposed (`481–484`). This strengthens the projection-bypass interpretation while still leaving the precise pin-strip contract as a severity caveat.
- `executeNavigationWithFlush` preserves drafts on failed flush and checks restore/composition again after awaiting (`navigationFlush.ts:38–92`). The defect is at call-site ordering, not failure handling inside the helper.
- `compareProjectsLocally` performs section matching by repeated `find` calls (`alternativeProjectEngine.ts:886–903`), but that is not proof of visible slowdown for normal project sizes.
- The architecture specification explicitly identifies App as composition root and says not to add a mega reducer (`02-architecture-and-file-map.md:43–54`).

## Potential contamination and evidence limits

The reviewer observed the draft `docs/reviews/` and Trail-generated untracked `graft/` in the isolated worktree, but made no edits. Trail queries initially ran from the active main checkout; the report discloses that and relies on pinned direct source reads for evidence. The reviewer confirmed pinned HEAD and did not run tests. The separate initial test attempt could not import React, so no runtime disclosure, modal behavior or performance impact is claimed.

## Unresolved disagreement / owner interpretation

The reviewer did not resolve whether the project-wide pinned-elements convenience strip is intended to remain visible independent of Reader mode. The neighboring filtered companion views and the reader-scope implementation support applying the projection consistently, while the `D7` project-scoped pin label suggests the feature may have been conceived as project metadata. The code cannot settle this intent. The report therefore identifies a source-confirmed data-projection bypass, recommends consistent filtering, and marks user-facing severity conditional. Custom labels can contain spoilers even when their target is in scope; that separate display policy requires an explicit design choice.
