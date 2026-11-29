# PCC-EV-WP08 — Live Qualification Guide (`D-02`, `D-04`, `D-08`, `D-21`, `D-27`, `D-29`)

## 1. Purpose & Authorization Boundary

This guide defines the exact, repeatable protocol for an authorized operator or release owner to perform **Live External Qualification** and **Fresh-Machine Native Binary Qualification** outside the local offline/hermetic engineering environment.

- **Security & Cost Rule:** No automated CI pipeline or AI agent may execute live external provider calls without explicit operator authorization and budget limits.
- **No Secrets in Repository:** All API keys, OAuth tokens, Cloudflare API tokens, and R2 S3 credentials must be supplied interactively in memory for the current session or via ephemeral operator environment variables; never commit secrets to `.env`, git history, or test logs.
- **Synthetic Test Data Only:** All live qualification prompts, embedding inputs, and R2 backup payloads must use synthetic test content (such as *The Salt Ledger / Tuz Defteri* sample project).

---

## 2. Fresh-Machine & Native Dependency Qualification (`D-01`, `D-29`)

### 2.1 Prerequisites
- Clean Linux (`x86_64` or `arm64`) or macOS workstation/runner with:
  - Node.js `v22.23.x+` (or current LTS `v22.x`)
  - npm `10.9.x+`
  - Standard C/C++ build toolchain (`python3`, `make`, `g++` / Xcode CLT) if rebuilding `@napi-rs/canvas` from source

### 2.2 Exact Commands
```bash
# 1. Verify lockfile synchronization without lifecycle scripts
npm ci --dry-run --ignore-scripts

# 2. Perform full clean install including native binary postinstall scripts
npm ci

# 3. Verify TypeScript, ESLint, production build, and Node 22 native strip-types startup
npm run typecheck
npm run lint
npm run build
npx tsx --test tests/securityAndNodeCompat.test.ts

# 4. Run full 80-file automated test suite (670 tests)
npm test
```

### 2.3 Expected Evidence & Failure Handling
- **Expected Evidence:** `npm ci` exits `0` with `@napi-rs/canvas` native binding loaded cleanly; `npm run typecheck`, `npm run lint`, `npm run build`, and `npm test` (`670/670`) exit `0`.
- **Stop / Failure Behavior:** If `npm ci` fails on a platform-specific optional dependency (`@napi-rs/canvas-*` or `@rolldown/binding-*`), record the OS/arch tuple, npm log output, and halt release qualification until the target platform binding is verified.

---

## 3. Text & Image Provider Live Qualification (`D-04`, `D-05`, `D-06`, `D-08`)

### 3.1 Host-Managed Gemini (`gemini-managed`)
1. Start the application with a valid operator-authorized `GEMINI_API_KEY`:
   ```bash
   GEMINI_API_KEY="<OPERATOR_SYNTHETIC_TEST_GEMINI_KEY>" npm run dev
   ```
2. Verify catalog & status endpoint:
   ```bash
   curl -sS http://127.0.0.1:3000/api/ai/provider-hub/status | jq '.connections[] | select(.id=="gemini-managed") | {state, modelCount: (.models | length)}'
   ```
3. In the browser (`http://127.0.0.1:3000`), load **The Salt Ledger / Tuz Defteri (Sample)**, open **Story Q&A**, and submit the synthetic question:
   - `"On what date did Marmara III dock at the Lighthouse Pier, and how many crates were listed?"`
4. **Expected Evidence:** Status is `"connected"`, live model catalog is non-empty, Story Q&A returns an answer citing `Scene 2: Flashback — 14 Ağustos 1954` (`14 Ağustos 1954`, `40` vs `28` crates), and `usage.observedByConnection["gemini-managed"]` increments by `1`.

### 3.2 Personal Gemini API Key (`gemini-personal`) — Atomic Save-and-Verify (`D-05`)
1. Execute the atomic save-and-verify endpoint from loopback:
   ```bash
   curl -sS -X POST http://127.0.0.1:3000/api/ai/provider-hub/connections/save-and-verify \
     -H "Content-Type: application/json" \
     -H "Origin: http://127.0.0.1:3000" \
     -d '{"connectionId":"gemini-personal","apiKey":"<OPERATOR_GEMINI_KEY>","rollbackOnVerifyFailure":true}' | jq .
   ```
2. **Expected Evidence:** HTTP `200` with `{"acceptedForThisSession":true,"persistentStorage":false,"connectionId":"gemini-personal","verified":true,"state":"connected"}` and a populated `models` array.
3. **Stop / Failure Behavior:** If the key is invalid or upstream verification fails, HTTP `503` is returned with `"acceptedForThisSession": false` and `"state": "unconfigured"`.

### 3.3 OpenAI API Key (`openai-api`) — Atomic Save-and-Verify (`D-05`, `D-08`)
1. Execute the atomic save-and-verify endpoint from loopback:
   ```bash
   curl -sS -X POST http://127.0.0.1:3000/api/ai/provider-hub/connections/save-and-verify \
     -H "Content-Type: application/json" \
     -H "Origin: http://127.0.0.1:3000" \
     -d '{"connectionId":"openai-api","apiKey":"<OPERATOR_OPENAI_KEY>","rollbackOnVerifyFailure":true}' | jq .
   ```
2. Select `openai-api` in **AI Settings → Provider Hub**, open **Creative Studio**, enable `Use Live AI`, and click `Suggest More Directions` on `Chapter 1: The Brass Key (1968)`.
3. **Expected Evidence:** HTTP `200` with `"verified": true`, `"state": "connected"`, live OpenAI models discovered, and Creative Studio returns grounded direction cards with provenance `"remote-ai"`.

### 3.4 ChatGPT Plan OAuth (`chatgpt-plan`) & Multi-Tab Coordination (`D-04`, `D-07`, `D-08`)
1. Open two browser tabs at `http://127.0.0.1:3000`, open **AI Settings → Provider Hub**, and initiate **Connect ChatGPT Plan (OAuth)** in Tab A.
2. Complete the OpenAI PKCE authorization flow in the browser.
3. **Expected Evidence:**
   - Tab A transitions through `waiting-authorization → loading-models → ready`.
   - Tab B receives the `BroadcastChannel` (`pcc:chatgpt-oauth-coordination`) completion event and transitions to `ready` without issuing a duplicate `POST /connections/chatgpt-plan/refresh-models` request.
   - If the upstream subscription endpoint returns `401`/`403` or model entitlement restriction, the UI surfaces an actionable entitlement/re-authentication error without silent fallback to another paid provider.

---

## 4. Embedding Providers Live Qualification (`D-02`, `D-11`)

### 4.1 LM Studio Local (`lm-studio-local` — Default Priority #1)
1. Start LM Studio locally on `http://127.0.0.1:1234` with an embedding model loaded (e.g., `text-embedding-nomic-embed-text-v1.5` or `text-embedding-qwen3-embedding-0.6b`).
2. Probe via loopback API:
   ```bash
   curl -sS -X POST http://127.0.0.1:3000/api/ai/embeddings/probe \
     -H "Content-Type: application/json" \
     -H "Origin: http://127.0.0.1:3000" \
     -d '{"providerId":"lm-studio-local"}' | jq .
   ```
3. Run a synthetic passage embedding batch:
   ```bash
   curl -sS -X POST http://127.0.0.1:3000/api/ai/embeddings/embed \
     -H "Content-Type: application/json" \
     -H "Origin: http://127.0.0.1:3000" \
     -d '{"projectId":"proj_salt_ledger_sample","projectRevision":1,"taskType":"passage","items":[{"id":"chk_1","chunkDigest":"dig_1","text":"14 Ağustos 1954 tarihinde Marmara III fener iskelesine yanaştı."}]}' | jq '{providerId: .results[0].providerId, status: .results[0].status, dimensions: (.results[0].vector | length), namespaceKey: .results[0].namespace.namespaceKey}'
   ```
4. **Expected Evidence:** `status: "ok"`, non-empty float vector, and full tuple `namespaceKey` (`providerId|modelId|rev:...|dim:...|norm:...|task:...|chunker:...`).

### 4.2 Cloudflare Workers AI (`cloudflare-workers-ai` — `@cf/qwen/qwen3-embedding-0.6b` & `@cf/baai/bge-m3`)
1. Configure session-only Cloudflare credentials and explicit project consent in **AI Settings → Embeddings & Memory**:
   ```bash
   curl -sS -X POST http://127.0.0.1:3000/api/ai/embeddings/cloudflare-config \
     -H "Content-Type: application/json" \
     -H "Origin: http://127.0.0.1:3000" \
     -d '{"accountId":"<CF_ACCOUNT_ID_32_HEX>","apiToken":"<CF_WORKERS_AI_TOKEN>"}' | jq .
   ```
2. Probe `cloudflare-workers-ai` for both `@cf/qwen/qwen3-embedding-0.6b` and `@cf/baai/bge-m3`.
3. **Expected Evidence:** Both models return HTTP `200` with `1024`-dimension vectors and distinct `namespaceKey` values so vector similarity never mixes namespaces.

### 4.3 Gemini Embedding (`gemini-embedding` — `gemini-embedding-001` / `gemini-embedding-2-preview`)
1. With `gemini-managed` or `gemini-personal` connected and explicit project consent enabled, probe `gemini-embedding`:
   ```bash
   curl -sS -X POST http://127.0.0.1:3000/api/ai/embeddings/probe \
     -H "Content-Type: application/json" \
     -H "Origin: http://127.0.0.1:3000" \
     -d '{"providerId":"gemini-embedding"}' | jq .
   ```
2. **Expected Evidence:** Probe succeeds (`state: "ready"`), returning the verified embedding dimension and isolated namespace descriptor.

---

## 5. Cloudflare R2 Encrypted Snapshot Vault Live Qualification (`D-21`, `D-26`)

### 5.1 Prerequisites & Safety Rules
- Use a dedicated, empty or non-production Cloudflare R2 bucket (e.g., `pcc-qualification-vault`) and a prefix scoped strictly to `pcc-backups/`.
- Only client-side encrypted `.pccenc.json` envelopes (`AES-256-GCM` + `PBKDF2-SHA-256` with `600,000` iterations) are accepted by `/api/storage/r2/upload`.

### 5.2 Qualification Steps
1. Open **AI Settings → Cloudflare R2 Backup Vault** (or **Projects → Recovery Assistant & Encrypted Backups**).
2. Enter session-only R2 credentials (`Account ID`, `Bucket`, `Prefix: pcc-backups/`, `Access Key ID`, `Secret Access Key`, and check explicit remote upload consent).
3. Click **Save & Test R2 Connection** (`POST /api/storage/r2/test`).
4. Export an encrypted backup of **The Salt Ledger / Tuz Defteri (Sample)** with a synthetic recovery passphrase, verify the passphrase via **Test Recovery Key**, and click **Upload Encrypted Snapshot to R2**.
5. List remote snapshots, download the snapshot, and click **Restore as New Project Copy**.
6. Execute a retention prune preview (`dryRun: true`) followed by an explicit prune confirmation.
7. Clear the R2 session (`POST /api/storage/r2/clear`) and verify credentials are wiped from memory.

### 5.3 Expected Evidence
- `POST /api/storage/r2/test` returns `{"ok":true,"status":"connected"}`.
- Uploaded object key matches `pcc-backups/<projectId>/<snapshotId>.pccenc.json` with `If-None-Match: "*"` immutability header.
- Restored project copy receives a fresh `projectId`, preserves all chapters, locks, timeline records, and sessions, fences any unapplied draft proposals from an older digest as `'stale'`, and leaves the original project untouched.

---

## 6. Post-Font-Swap Real-Browser Visual & Contrast Qualification (`D-27`)

Already verified locally in headless Chromium (`playwright-cli`) during WP08 `G8`, and repeatable on any operator workstation:
1. Run `npm run dev` and open `http://127.0.0.1:3000` in Chromium at `1440×900`, `1024×768`, and `390×844`.
2. Confirm self-hosted WOFF2 fonts (`Newsreader`, `Plus Jakarta Sans`, `JetBrains Mono`) load with HTTP `200` and `document.fonts.status === 'loaded'`.
3. Verify Turkish diacritics (`ğ, ü, ş, ı, ö, ç, İ, Ğ, Ü, Ş, Ö, Ç`) in *The Salt Ledger / Tuz Defteri* render without fallback glyph substitution across light and dark modes.
