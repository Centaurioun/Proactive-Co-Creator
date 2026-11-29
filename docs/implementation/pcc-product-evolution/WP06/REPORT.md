# PCC-EV-WP06 Report — Projects, Resume, Recovery & Optional Cloudflare R2 Backups

**Package:** `PCC-EV-WP06`  
**Status:** Completed (local verification complete; live remote Cloudflare R2 bucket calls intentionally unverified per policy)  
**Date:** 2026-11-29  
**Baseline:** `NO_GIT_HEAD` (built directly on verified WP05 codebase)

---

## 1. Scope & Requirement Traceability

| Requirement ID | Delivered Capability | Verified Files |
|---|---|---|
| **GS-05, UID-08, CE-05** | Projects Library with adaptive launch doors (From Premise, Blank Manuscript, Import Existing Draft, secondary Optional Sample), search/filter/sort, non-switching inspection, factual computed multilingual overview counts (no fabricated quality/streak scores), and `D-18` Reader Mode gating | `lib/narrative/projects/projectOverviewEngine.ts`, `components/workspace/hub/ProjectLibrarySection.tsx`, `lib/narrative/readerScope.ts` |
| **IR-05, UI-NEW-08, UIRF-01/02/03** | `Resume My Work` preference (`resume-last` vs `open-library`), persisted active project & workspace resume breadcrumb, bounded (40-entry) non-prose local activity log, stale/Reader breadcrumb validation with zero automatic AI calls on launch/resume | `lib/workspacePreference.ts`, `App.tsx`, `components/workspace/hub/ProjectLibrarySection.tsx` |
| **UID2-07** | Deterministic, schema-validated optional sample story *The Salt Ledger / Tuz Defteri* (bilingual EN/TR, 1954 flashback + 1968 frame, retained synthetic source with SHA-256, hard lock, epstemic claim/mystery, unreviewed E3 proposal, studio/development/sandbox fixtures) | `lib/narrative/sample/saltLedgerSample.ts` |
| **GS-07, D-22, D-23** | Full-fidelity v2 backup manifest (`pcc-project-backup` v2) preserving all WP01–WP05 collections (`creativeSessions`, `creativeIdeas`, `readingMarginNotes`, `unifiedProposals`, `analysisRuns`, `developmentSessions`, `storyLabSandboxes`, `creativeLocks`, `qaHistory`, retained original bytes), corrupt-record diagnostics, side-by-side comparison, default Restore as Copy with full `projectId` remapping, and confirmed same-identity replacement | `shared/recoveryAndR2Types.ts`, `lib/narrative/recovery/fullFidelityRecovery.ts`, `lib/narrative/recovery.ts`, `components/workspace/hub/RecoveryAssistantSection.tsx`, `components/workspace/ProjectHub.tsx` |
| **UIC-04** | Client-side Web Crypto AES-256-GCM `.pccenc.json` envelopes (unique 96-bit IV, AAD-bound header metadata, SHA-256 ciphertext digest, PBKDF2-HMAC-SHA-256 KDF `[210k, 1M]` iterations / 16-byte salt or 256-bit portable Recovery Key file) + synthetic `UIC-04` local key recovery drill | `lib/narrative/recovery/encryptedSnapshot.ts`, `components/workspace/hub/EncryptedAndR2BackupSection.tsx` |
| **NEW-R2, UID-07** | Optional OFF-by-default Cloudflare R2 S3-compatible private bucket adapter separate from Workers AI, memory-only session credentials, same-origin loopback guard, SSRF endpoint pinning, conditional `PutObject` (`If-None-Match: *`), scoped `ListObjectsV2` / `HEAD` / `GET` / `DELETE`, explicit `412` collision defense | `server/r2/r2SigV4.ts`, `server/r2/r2Runtime.ts`, `server/r2/r2Routes.ts`, `server/routes.ts`, `server.ts`, `lib/narrative/recovery/r2SnapshotClient.ts` |
| **GS-08, IR-01** | Manual snapshot push/reconcile/download-verify-restore lifecycle, manual retention planner protecting pinned/newest-verified/foreign objects, session-scoped Class A/B/bytes caveat, and persistent non-secret Unified Operation Center history | `lib/controller/useOperationActivity.ts`, `components/workspace/OperationActivityStrip.tsx`, `components/settings/AiConnectionsPanel.tsx`, `components/workspace/hub/EncryptedAndR2BackupSection.tsx` |

---

## 2. Cryptographic Format, KDF Contract & Recovery Guarantees

- **Cipher:** Web Crypto `AES-256-GCM` with fresh cryptographically random 12-byte (96-bit) IV per encryption and AAD binding canonical header fields (`format`, `version`, `cipher`, `kdf`, `kdfIterations`, `saltBase64`, `ivBase64`, `keyFingerprint`, `opaqueSnapshotId`, `schemaVersion`, `createdAt`).
- **Key Derivation & Portable Key:**
  - *Passphrase mode:* Minimum 12 characters; `PBKDF2-HMAC-SHA-256` with random 16-byte salt and iteration count bounded strictly to `[210,000, 1,000,000]` (default `310,000`).
  - *Portable Recovery Key mode:* Cryptographically random 256-bit (`32`-byte) key exported/imported as local JSON (`pcc-recovery-key` v1) with SHA-256 key fingerprint.
- **Zero-Knowledge & Fail-Closed Boundaries:**
  - Plaintext project names, prose, source excerpts, passphrases, and keys never leave the browser in `.pccenc.json` envelopes or R2 requests; only opaque snapshot IDs, salt/IV/KDF metadata, byte size, ciphertext SHA-256, and timestamp are visible externally.
  - Decryption validates envelope schema, KDF iteration bounds, ciphertext byte length/SHA-256, AAD/GCM auth tag, and inner v2 manifest/source SHA-256 integrity before accepting payload data.
  - `UIC-04` runs against a fixed synthetic local fixture to verify passphrase/key derivation and decryption offline and explicitly discloses that it verifies local key recovery only (not remote R2 upload/restore).
- **Full-Fidelity Recovery (`D-22`, `D-23`):**
  - Unlike WP05's intentional Alternative Project branch clone, `prepareFullFidelityRestoreCopy` preserves every WP01–WP05 authority (`creativeSessions`, `creativeIdeas`, `readingMarginNotes`, `unifiedProposals`, `analysisRuns` with any `'in-progress'` safely paused, `developmentSessions`, `storyLabSandboxes`, `creativeLocks`, `qaHistory`, retained source bytes, and audit history) while issuing a new `projectId` and validating against `validateNarrativeRecords`.

---

## 3. Optional Cloudflare R2 Contract & Manual User Setup

- **Architecture:** Strictly OFF by default (`R2_STATUS = OFF / Local-Only`), decoupled from Workers AI embeddings and excluded from AI Settings tabs.
- **Server Security Boundary (`server/r2/*`):**
  - Endpoints strictly pinned to official Cloudflare R2 S3 origins (`https://<32-hex-accountId>.<jurisdiction>.r2.cloudflarestorage.com`) via `buildPinnedR2Endpoint` with `redirect: 'error'` and bucket/prefix validation (`assertR2ObjectKeyInScope`).
  - Mutating and operational routes (`/configure`, `/clear-session`, `/test-connection`, `/upload`, `/head`, `/list`, `/download`, `/delete`) enforce `requireLoopback` (`hasSameOriginLocalRequest`). Credentials live in process memory only for the active server session and are cleared explicitly via `/api/backup/r2/clear-session`.
  - Conditional `PutObject` sends `If-None-Match: *` and maps `409`/`412` to non-overwriting collision errors (`412`); uncertain uploads prompt `HEAD`/list reconciliation instead of blind overwrite.
- **Manual User Setup Guide (When Enabling Optionally):**
  1. Create your own private Cloudflare R2 bucket (zero bucket creation or token minting happens inside PCC).
  2. Create a bucket-scoped R2 S3 API token with Object Read & Write permissions restricted solely to that bucket (do not use account-wide tokens or public/R2.dev buckets).
  3. Open **Projects -> Backup & export -> Optional Cloudflare R2 Private Cloud Backup**, inspect the setup instructions, explicitly check consent, and enter Account ID (32-hex), Jurisdiction (`default` / `eu` / `fedramp`), Bucket Name, Prefix (`pcc-backups/`), S3 Access Key ID, and S3 Secret Access Key.
  4. Encrypt/download your offline Recovery Key or passphrase first, verify with **UIC-04 Drill**, then test metadata connectivity and push snapshots manually.

---

## 4. Verification Results

### Automated Unit & Integration Tests
Command run:
`npx --yes tsx --test tests/wp06OverviewResumeSampleAndRecovery.test.ts tests/wp06EncryptedAndR2Backup.test.ts tests/wp05CreativeLabAndImpact.test.ts tests/wp05MultiverseAndTransfer.test.ts tests/wp04NarrativeIntelligence.test.ts tests/wp04StoryDevQaReview.test.ts tests/wp03CreativeSessionsAndStudio.test.ts tests/wp02NarrativeMemoryAndSearch.test.ts tests/wp02UnifiedProposalAndContext.test.ts tests/wp01OperationActivity.test.ts tests/wp01PersistenceAndRecovery.test.ts tests/narrativeRecovery.test.ts tests/workspacePreference.test.ts tests/retentionPlanner.test.ts tests/routes.test.ts tests/schemas.test.ts`

- **Result:** **102/102 tests passed, 0 failures** across 16 test files (covering all WP01–WP06 suites and WP06 unit + Express R2 integration tests with synthetic R2 HTTP transport: `If-None-Match: *` 412 collision, HEAD reconcile, `ListObjectsV2` pagination, scoped delete `204`, same-origin loopback `403`, AES-256-GCM + AAD tamper rejection, KDF bounds, full-fidelity restore copy remapping, Salt Ledger hydration parity, and Unified Operation Center crash recovery).

### Build & Lint
- Co-executed `compile_applet` and `lint_applet` after final source edits (verified in final step below).

### Live Chromium Verification (`playwright-cli` on `http://localhost:3000`)
- Verified **Projects Library** & factual **Project Overview**, **Optional Sample** creation (*The Salt Ledger / Tuz Defteri*), durable persistence across page reload with zero false `Storage hydration conflict` banner, **Backup & export** tab starting with **Optional Cloudflare R2 = OFF / Local-Only** (zero external network calls on launch/view), **UIC-04 Local Key Recovery Drill** pass + Operation Center recording, **AI Settings -> Usage & Limits** showing **Unified Operation Center History** without R2 controls inside AI settings, and **390x844 mobile viewport** with zero horizontal overflow and `0` browser console errors/warnings.

### Remaining Limitations & Unverified Scope
- **Live Remote Cloudflare R2 Bucket Calls:** Intentionally unverified — per project safety constraints, no personal Cloudflare credentials, real R2 buckets, or external network requests were executed during development. Live remote connectivity/permissions rely on verified official Cloudflare R2 S3 API contracts (`SigV4`, `If-None-Match: *`, `ListObjectsV2`, `HeadObject`, `GetObject`, `DeleteObject`) tested locally end-to-end against a real Express server and synthetic fake R2 HTTP transport.
- **Stop Boundary:** Work stops cleanly at WP06 completion (`WP07` and `WP08` untouched).
