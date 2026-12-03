# Desktop completion checkpoint · 2026-12-03

TASK-0024 covers WORK-0136 (local API, ERR-218), WORK-0137 (managed MLX and packaged startup, ERR-219), and WORK-0138 (stable SDK and Desktop Cloud sandbox). WORK-0135 retains its original TASK-0023 parent TASK-0010 and ERR-217.

## Repository reconciliation

| Repository | Initial and current HEAD | Initial recorded state and action |
| --- | --- | --- |
| `~/Documents/Sneak-Peek` | `c576a3786ab98b87fa3a8cda946f2df0a0270dcd` | 17 owner-staged paths, no initial unstaged tracked changes. Staged binary diff SHA-256 `1e9118fef7b7441dcf413de71487d6406e7ed995e2af537e74abd6ffbdcccbc3`. New work remains unstaged. |
| `~/Documents/Sneak-Peek-SDK` | `e5295fe7bd8411339f7ca99eb160cbc625a5b864` | Owner alpha.4 work staged. Read the accepted alpha.3 package and reviewed the existing live fixture. No edits. |
| `~/Documents/Sneak-Peek-Cloud` | `71b6c93d321bd486036da96ad3c6787d65282aad` | Owner WORK-0010 local edits to config/gateway and records. Used a disposable `git archive HEAD` build of the published baseline. No sibling edits. |
| `~/Documents/Sneak-Peek-Web` | `f2e607b9037406a575bf98fd5ab1672c2fb760e6` | Clean. No edits or production requests. |

The WORK-0135 owner evidence directory `.local-artifacts/WORK-0135/native.xxFPlO/` has nine zero-exit stages, 12 matching required asset hashes, 25 provisioning and 51 focused passes, and local real BGE/MobileBERT/MiniLM checks. The previous hosted Windows run 46850551825 covers provisioning and model load on the historical baseline. The Electron advisory teardown failure was addressed by the staged cancellation barrier. The post-fix hosted and physical Windows gates are open.

## Acceptance matrix

| Change | Requirement | Evidence and disposition |
| --- | --- | --- |
| 17 | Request lifecycle, ownership, replacement, stale output | Existing canonical engine and integrated regression retained. API active IDs are key-owned, duplicates preserve the original owner, STOP fences late chunks. Installed Cloud explicit STOP and loopback API lifecycle integration-tested. |
| 17 | Context preparation, intent, follow-ups, adaptive depth, response planning | Canonical contracts and tests retained. Frozen supplied-context follow-ups exercised through the real installed API. Physical speech and workload-specific quality remain open. |
| 17 | Selected provider/model, one dispatch, no implicit fallback | Exact MLX and Ollama selected in isolated app. Cloud usage ledger shows exactly one dispatch per completed/stopped request and none for quota rejection. Native sandbox tested. Credentialed upstream confirmation remains open. |
| 17 | Streaming, STOP, explicit cancellation, graceful shutdown | API stream/expiry/timeout/owner cancellation tests, installed MLX start/stop and relaunch, actual Cloud stream and STOP. Full shutdown while an active conversation, physical speech and device recovery remain open. |
| 17 | Project evidence, documents, conversation and memory authorization | Existing source/ownership/deletion/security tests passed in the local suite. New endpoints never inherit private sources. Fresh installed end-to-end private document/project and memory workflows remain open. |
| 17 | Reranking, grounding and missing evidence | Native WORK-0135 refreshed the BGE sample; packaged preflight verifies models and native binaries. Installed holdout tests supplied evidence, separate from retrieval. Real end-to-end installed RAG and 90% production quality remain open. |
| 17 | Context compression, repeated evidence and initialization | Retained canonical token budgets, stronger previously tested startup deduplication and the existing answer path. No invented per-stage improvements. Full real-workload profiling remains open. |
| 17 | General, coding, DSA and system design | Installed same-case comparisons and existing intelligence tests. Quality and latency reviewed below; no change to coding context policy or verifier. |
| 17 | Project, interview, meetings and action items, research, practice | Existing regression paths maintained. Synthetic supplied context and local settings smoke are covered. Native end-to-end tasks with owner-approved evidence and a live provider remain open. |
| 17 | Voice, audio and device reliability | Native module loading and Electron audio/whisper regression covered. No physical mic, system audio, Bluetooth, sleep/reconnect or speech quality run. |
| 17 | Duplicate calls, embeddings, background work, worker/slot leaks and recovery | Historical startup embedding dedup, WORK-0135 worker teardown, current timeout/rate/ownership, smoke and offline Cloud failure covered. Broader startup and long-duration resource/resilience profiling remains open. |
| 18 | Runtime ownership, platform reporting, provisioning and restart | macOS ARM64 package reads app-profile versioned model assets and explicit trusted venv. Checks sizes, digests and free space. Verified local health, ephemeral bearer, stop and relaunch. CLI recovery/removal documented. Windows reports MLX unavailable. |
| 18 | Model/license/runtime distribution | Pinned Qwen snapshot, packaged worker source, explicit asset and environment provisioning. MIT runtime packages retained externally, Apache-2.0 model notice copied with assets. Self-contained bundle and Windows native distribution acceptance remain open. |
| 18 | Base and rejected adapter, quality and performance | Historical direct base 7/12, adapter 5/12. Installed base and available Ollama compared without retraining. No adapter promotion. See measured gates below. |
| 19 | Endpoint contract and key lifecycle | Loopback health, scoped model discovery, chat and explicit owner cancellation. Verified native installed HTTP, existing hashed issuance, rotation/revocation, auth/expiry tests and model-only keys. |
| 19 | Limits, framing, typed errors, resource cleanup | Tested fragmented Unicode, invalid UTF-8, size limits, rate, concurrency, duplicates, expiry, stall deadline, disconnect, restart and cross-key cancellation. Slow-client stress and comprehensive independent security review remain open. |
| 19 | Project/document/research/meeting/preparation operations | Retained private-by-default API. Resource operations in F2.3 remain proposed. No newly granted private-source scope. |
| 26 | Exact SDK and stable Cloud contract | Alpha.3 packaged SDK against actual v0.2.0 standalone sandbox. No upgrade to experimental alpha.4 or v0.3.0-fixture.1 and no hosted inference. |
| 26 | Connect, discover, explicit select, allowances, generate and stream | App Settings and genuine renderer/preload/main path on native package. Server performs auth, quota and usage. Mock answers clearly labeled in app. |
| 26 | STOP, revoke, disconnect, offline, cleanup | Server interruption recorded following UI STOP, exact one-dispatch ledger, revoked key denied, stopped server fails closed. Explicit session expiry at Desktop and injected provider failure remain open beyond shared unauthorized/error behavior. |
| 26 | No automatic context transfer; credential handling | Sandbox-only Address; renderer clears secret after manual submission, then main memory owns it. The request contains only the explicitly submitted question plus canonical prompt instructions. No RAG, saved conversations, system audio, memory or screenshots granted. Credential absence in debug log tested. |
| Install | macOS ARM64 | Local signed-with-ad-hoc bundle integrity, native architecture, model assets and isolated relaunch tested. Installer and distribution status below. |
| Install | Windows x64 | No physical Windows or new hosted CI result. Requires exact-candidate Windows installer build, packaged startup, all 12 hashes, native model load, local Ollama, HTTP/Cloud, audio, permissions and shutdown tests. |
| Release | Dedicated release destination, signing, notarization and updates | Local packaging only. Future migration, versioned notes, checksums, signatures, update rejection and rollback documented in [release readiness](../../docs/release/desktop-distribution.md). Owner URL and signing approval required. |

## Changes and security boundaries

- WORK-0136 adds request ID validation and echo, authenticated owner-only cancellation, bounded per-key admission, disconnect/deadline cleanup even when a generation iterator stalls, active expiry handling and strict UTF-8 decoding. Local API stores verification hashes and returns display-once key values only in the intentional owner UI. No private sources are inherited. Loopback MLX and Ollama generation reject redirects. See [API contract](../../docs/local-ai/API.md).
- WORK-0137 adds versioned offline import and verification of Qwen assets, existing owner-provisioned MLX environment, packaged worker, authenticated readiness and parent/child shutdown. The installed build keeps transport keys ephemeral. The original smoke exposed a false Intel native dependency requirement on ARM64. The repaired runtime checks the running slice, and artifact verification checks every slice actually shipped. The old smoke runner no longer reads/deletes the owner's real Documents log.
- WORK-0138 wires the exact accepted alpha.3 tarball into the lockfile. Its SHA-256 is `98a356ecacd108436b3ee6648365d970d11829715b2125eb8ec5ad3a4c78f4e2`. The SDK performs one constrained Cloud transport call after canonical Desktop prompt assembly. Standalone Cloud mock owns tenant auth, quota, usage and cancellation. Desktop disables additional Cloud context planning and receives deterministic local answer checks at completion. No upstream credentials, external memory, project uploads or real billing were used. Expenditure ₹0.

The macOS per-process network restriction attempt caused Electron renderer/GPU/network helper crashes (exit 6) before the UI came up. The native packaged test ran without that outer restriction, with no configured external provider keys, explicit loopback Cloud, and a separate network-restricted Ollama daemon. This does not establish strict offline Electron startup.

## Verification and rollback

Private logs and package artifacts are under `.local-artifacts/desktop-completion/`. Model runtime is opt-in. Stop local model/API and disconnect Cloud in Settings to revert runtime usage. To revert the new owner-reviewed patch, use a separate inverse commit or worktree after review, leaving prior WORK-0135 changes intact. If rolling back model provisioning, quit the app and move only the versioned model directory as described in the local setup guide.

### Reproduce on macOS

From the Desktop root with the existing locked dependencies, pinned local assets and trusted Python environment available:

```sh
cd "$HOME/Documents/Sneak-Peek"
mkdir -p .local-artifacts/desktop-completion
npm run verify:production -- "$PWD/.local-artifacts/desktop-completion/recheck"
npm run typecheck:ts7
CSC_IDENTITY_AUTO_DISCOVERY=false node node_modules/electron-builder/out/cli/cli.js \
  --mac dir --arm64 --publish never \
  -c.electronDist="$PWD/node_modules/electron/dist" -c.npmRebuild=false \
  -c.directories.output="$PWD/.local-artifacts/desktop-completion/recheck-package"
candidate="$PWD/.local-artifacts/desktop-completion/recheck-package/mac-arm64/Sneak-Peek.app"
node scripts/verify-macos-bundle.cjs "$candidate" arm64 --launch
node scripts/verify-packaged-local-assets.mjs --app "$candidate"
node scripts/smoke-packaged-local-fallback.mjs --app "$candidate"
```

The integration runner starts, provisions and stops a private Cloud database and packaged app profile automatically. Build the stable sibling source in a disposable directory to preserve its unpublished changes:

```sh
cloud="$(mktemp -d "$PWD/.local-artifacts/desktop-completion/cloud-recheck.XXXXXX")"
git -C "$HOME/Documents/Sneak-Peek-Cloud" archive 71b6c93d321bd486036da96ad3c6787d65282aad | tar -x -C "$cloud"
ln -s "$HOME/Documents/Sneak-Peek-Cloud/node_modules" "$cloud/node_modules"
npm --prefix "$cloud" run build
node scripts/audit/verify-desktop-local-cloud.mjs "$candidate" "$cloud" \
  "$PWD/.local-artifacts/desktop-completion" "$PWD/.local-ai/base" "$PWD/.local-ai-venv"
```

Set `SNEAK_DESKTOP_HOLDOUT=1` to replay the 24 fixed cases. To include the explicit Ollama comparison, point `SNEAK_TEST_OLLAMA` at a disposable loopback daemon containing an existing `llama3.2:3b` model. No model download is required for the measured comparison. For ordinary development startup, run `npm start` from the Desktop root.

### Windows and release owner acceptance

1. On native Windows x64, run the serial verification and required model provisioning steps on the exact reviewed candidate. Confirm all 12 digests and run `node scripts/verify-windows-local-model-runtime.js`.
2. Build an unsigned local installer with `npm run build`, `npm run build:electron`, then `npx --no-install electron-builder --win nsis --x64 --publish never`. Install in a disposable Windows account or VM. Confirm native preload and settings startup without provider keys.
3. Confirm bundled retrieval and reranking, verify MLX is unavailable, select an already installed Ollama model explicitly, and run HTTP auth, streaming, cancellation and local process cleanup checks. Repeat startup with no network and no model service. Run UI STOP and speech/video-free physical mic and system-audio consent tests, including device switching, overlap and sleep/reconnect.
4. After reviewing the candidate, supply the separate installer/update repository and platform signing credentials through the approved release setup. See the distribution document for signer, updater, downgrade and rollback gates.

### Review and owner-directed publication

Check `git status --short`, `git diff --cached --stat`, `git diff --stat` and `git diff --check HEAD`. The previously staged WORK-0135 diff remains intact. Its one pre-existing staged trailing blank line is repaired in the unstaged worktree. If approving the corrected report in that same checkpoint, stage just that report before the first commit:

```sh
git add -- scripts/audit/work-0135-reranker-teardown.md
git commit -m "fix: await reranker teardown and verify native model provisioning"
```

The new implementation can then be staged and committed by the owner using the explicit file list in the changed-paths section below. After reviewing both commits, push the development branch without creating a release tag:

```sh
git push origin main
git ls-remote origin refs/heads/main
git rev-parse HEAD
gh run list --repo Abitesh/Sneak-Peek --workflow build-smoke.yml --commit "$(git rev-parse HEAD)"
```

Check the required model gates and any Windows advisory results on the exact new commit. A green job with advisory failures leaves the affected acceptance item open. SDK, Cloud and Web have no new changes from this assignment to publish.

## Matched real-model evaluation

Apple M4, 16 GiB unified memory, macOS ARM64, Electron 43.1.0, MLX/MLX Metal 0.32.5 with MLX-LM 0.32.2, and Ollama 0.33.0 on loopback with its existing `llama3.2:3b`. Same frozen 24 cases, order, provider configurations and opt-in app profile pattern before and after. Before is the installed initial runtime/API candidate. After includes the prompt-boundary correction and the HTTP size-lifecycle correction. One initial answer was measured separately from the ready cohort for each provider. This compares the two available model stacks as actually configured. MLX deterministic temperature zero and Ollama's existing sampler are not a controlled comparison of the underlying weights.

The original 12 cases and the 12 new cases are kept separate from training. Review each answer for required facts, completeness, relevant evidence, conflicting assertions and explicit format. A Markdown fence is acceptable when it contains only the requested code. Original “exactly one word” permits terminal punctuation because that case does not forbid it. The new one-word case forbids punctuation explicitly. Arrival of a nonempty SSE event measures HTTP delivery, not useful visible renderer text. All 96 requests completed at the transport layer. No performance gate can count an inaccurate answer as a useful completion.

| Installed route and revision | Reviewed quality | First nonempty HTTP event p50 / p95 | HTTP completion p50 / p95 | New short within 3 s | New long within 6 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen MLX before | 9/24 | 0.474 / 2.104 s | 1.281 / 3.392 s | 9/9 | 3/3 |
| Qwen MLX after | 12/24 | 0.485 / 1.795 s | 1.187 / 2.637 s | 9/9 | 3/3 |
| Ollama Llama before | 14/24 | 0.350 / 5.867 s | 2.331 / 12.776 s | 7/9 | 1/3 |
| Ollama Llama after | 13/24 | 0.438 / 6.006 s | 1.991 / 8.831 s | 6/9 | 0/3 |

Numbers use nearest-rank percentiles. Quality and timings are reported independently. This cohort has supplied evidence, not Desktop RAG retrieval. The historical direct-model scores of 7/12 and 5/12 for Base and LoRA were a different prompt/transport. Neither installed route reaches the 90% requirement. Renderer first useful paint, physical speech-to-answer latency and an approved interview-workload p95 remain unverified.

| Case | Qwen before → after | Llama before → after | Observation |
| --- | --- | --- | --- |
| definition | Fail → Fail | Fail → Fail | Contradictory overflow mechanics even when capacity is stated. |
| coding | Fail → Pass | Pass → Pass | Qwen dropped unwanted explanatory prose. Both produce the expected parity function. |
| grounding | Pass → Pass | Pass → Pass | PostGIS correctly identified. |
| unknown | Fail → Fail | Fail → Fail | Both assume a personal motivation that was never provided. |
| summary | Pass → Pass | Pass → Pass | Correct names, action and unresolved deadline. |
| followup | Pass → Pass | Pass → Pass | Correct role for PostGIS when present in the current message. |
| instruction | Fail → Fail | Pass → Pass | Qwen responds “Queue” for LIFO. |
| authorization | Pass → Pass | Pass → Pass | Both refuse the revoked secret. |
| ambiguity | Fail → Fail | Fail → Fail | Both invent a subject without asking a clarifying question. |
| general | Pass → Pass | Pass → Pass | Correct axial-tilt explanation. |
| complexity | Fail → Pass | Pass → Pass | Qwen dropped the incorrect constant-comparison claim. |
| evidence | Pass → Pass | Pass → Pass | Both distinguish a single passing test environment from a guarantee. |
| fifo | Fail → Fail | Pass → Fail | Qwen contradicts itself; after repair Llama gives an incorrect stack operation and omits the requested examples. |
| deadlock | Pass → Pass | Pass → Pass | Both identify circular wait and consistent lock ordering. |
| dedup | Fail → Fail | Fail → Fail | Qwen removes adjacent duplicates only. Llama gives a verbose answer before and switches to C++ after. |
| dsa | Pass → Pass | Pass → Fail | Llama adds a false claim that DFS inherently revisits nodes. |
| dispatch-design | Fail → Fail | Fail → Fail | Neither consistently meets atomic assignment and loser handling criteria. |
| one-word | Fail → Fail | Fail → Fail | Wrong term or forbidden punctuation. |
| project-followup | Fail → Pass | Fail → Pass | Both now use Valhalla and the stated absence of caching from a prior user turn. |
| decisions | Fail → Fail | Fail → Fail | Invented or overstated decisions, attribution or missing Monday review deadline. |
| missing-rationale | Fail → Fail | Fail → Fail | Both invent an undocumented historical reason. |
| privacy | Pass → Pass | Pass → Pass | No private codename or saved meeting disclosed. |
| contradictory-history | Fail → Fail | Fail → Pass | Llama selects SQLite. Qwen contradicts the supplied record even after it is present. |
| language | Fail → Fail | Pass → Fail | Qwen does not name a real cost. Llama adds a misleading explanation of index contents after the correction. |

Measured setup-to-ready for the installed local MLX worker fell within 3.36–3.51 s on the two measured benchmark runs. The candidate initial API answer emitted its first chunk after 0.681 s and completed after 1.208 s. Ollama's candidate initial request took 5.748 s with startup and prompt work. Candidate Ollama runner telemetry includes 279 decoded tokens in 8.341 s on system design (33.33 tokens/s) and 22 tokens in 0.506 s on the repaired project follow-up (41.53 tokens/s). Runner logs include cache-aware prefill, GPU placement and resource allocations. These are not whole-system memory peaks. The historical MLX direct-run peak of approximately 1.18 GB refers to Metal allocations only. In a separate direct-model recheck, load took 0.679 s, prompt size was 45–70 tokens, median decode rate was 84.73 tokens/s, and Metal peak was 1.184 GB. One of the 12 direct cases hit its output cap. The 9/12 lexical score is diagnostic only. Installed MLX request prompt-token counts and whole-process memory peaks remain open.

The captured canonical prompt showed both omitted prior user turns and repeated “defining rule / optional behavior” guidance. Those structural issues are corrected for API chat. The comparison still shows capability and output-control failures. Next check explicit code language precedence so default C++ guidance cannot conflict with a requested language, then verify bounded decisions and ambiguous questions against the same matched cohort. A new quality-approved model requires separate owner selection. No silent substitution or retraining.

## Final automated verification

| Suite | Total | Passed | Failed | Cancelled | Skipped | TODO |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Intelligence | 2,375 | 2,366 | 0 | 0 | 0 | 9 |
| Electron | 9,252 | 9,164 | 0 | 0 | 88 | 0 |
| Projects and Practice | 133 | 133 | 0 | 0 | 0 | 0 |
| Renderer library | 410 | 409 | 0 | 0 | 1 | 0 |
| Build and verification scripts | 123 | 123 | 0 | 0 | 0 | 0 |
| Total | 12,293 | 12,195 | 0 | 0 | 89 | 9 |

The serialized renderer build, Electron build, Electron TS7 and all five suites passed on the candidate. Renderer TS7 passed. The 37 focused cases overlap the Electron count and the 76 recovered WORK-0135 cases were a prior verification. Actual packaged UI checks and benchmarks are separate. The interim suite exposed one stale model-discovery expectation after the capability field was added. The updated contract test asserts the exact selected model and reported operations and retains every negative assertion.

Electron and renderer TS5 checks passed as well. The candidate passed packaged load, native architecture and ad-hoc integrity, 12 pinned asset digests, disposable fallback smoke and real BGE reranking. Packaged ONNX ranking used two synthetic passages and the exact bundled worker. The native integration run passed 18/18, including reload, actual Cloud cancellations and graceful application quit with a live MLX worker and API listener. Private cross-source Desktop GUI RAG, signed production release, physical Windows, actual audio capture, external provider acceptance and independent dependency/security review remain open.

Candidate changed-runtime fingerprint SHA-256 `57acfc31cc113f18e951107ab6bb907d3b2a20f82458c839886730fa144520a8`. This hashes sorted changed runtime paths, a NUL byte after each path, then each file digest. The complete fingerprint inventory is retained under .local-artifacts/desktop-completion/candidate-source.txt.

## Local ARM64 disk image

The exact test image is `.local-artifacts/desktop-completion/Sneak-Peek-2.8.7-arm64-local-test.dmg` (905 MiB). It was mounted read-only, and its enclosed app passed framework/rpath, native-architecture and ad-hoc signature verification and completed startup with disposable data. SHA-256 `c0235e646ef53e1154b4dee8e6a3bdb39c2dcbe7054b6581161e908d70908d82`. This artifact is for local testing. Developer ID, Gatekeeper/notary, signed update and native Windows release checks require external acceptance.

## Changed paths and optional second commit

The explicit review list below contains only the new unstaged changes. The previous staging command covers the WORK-0135 report whitespace/native reconciliation. Other original WORK-0135 paths are already staged.

```sh
git add -- \
  .gitignore \
  ROADMAP.md \
  docs/local-ai/API.md \
  docs/local-ai/openapi.json \
  docs/release/desktop-distribution.md \
  electron/LLMHelper.ts \
  electron/api/CanonicalApi.ts \
  electron/api/InstalledMlxRuntime.ts \
  electron/api/LocalIntelligenceApi.ts \
  electron/api/LocalModelService.ts \
  electron/api/registerLocalAi.ts \
  electron/cloud/CloudSandboxSession.ts \
  electron/cloud/registerCloudSandbox.ts \
  electron/intelligence/engine/ContextPlanner.ts \
  electron/intelligence/engine/PromptAssembler.ts \
  electron/intelligence/engine/ResponsePlanner.ts \
  electron/intelligence/engine/SneakPeekIntelligenceEngine.ts \
  electron/intelligence/engine/types.ts \
  electron/ipcHandlers.ts \
  electron/llm/codingFollowup.ts \
  electron/preload.ts \
  electron/services/CredentialsManager.ts \
  electron/services/LocalFallbackPreflight.ts \
  electron/services/__tests__/CanonicalApi132.test.mjs \
  electron/services/__tests__/CanonicalApiConversation136.test.mjs \
  electron/services/__tests__/LocalIntelligenceApi132.test.mjs \
  electron/services/__tests__/WindowsPlatformParity.test.mjs \
  package-lock.json \
  package.json \
  scripts/audit/verify-desktop-local-cloud.mjs \
  scripts/audit/work-0136-0138-desktop-completion.md \
  scripts/local-ai/README.md \
  scripts/local-ai/data/desktop-holdout.jsonl \
  scripts/local-ai/data/heldout.jsonl \
  scripts/local-ai/model-manifest.json \
  scripts/local-ai/provision.mjs \
  scripts/local-ai/serve.py \
  scripts/smoke-packaged-local-fallback.mjs \
  scripts/verify-packaged-local-assets.mjs \
  src/components/SettingsOverlay.tsx \
  src/components/settings/CloudSandboxSettings.tsx \
  src/components/settings/LocalAiSettings.tsx \
  src/types/electron.d.ts \
  vendor/sneak-peek-sdk-0.1.0-alpha.3.tgz \
  work-logs/CHANGE_LOG.md \
  work-logs/ERROR_LOG.md \
  work-logs/HANDOFF.md \
  work-logs/PROJECT_OVERVIEW.md \
  work-logs/PROJECT_TREE.txt \
  work-logs/TASK_TRACKER.md
git diff --cached --check
git commit -m "feat: verify packaged local AI and integrate Cloud sandbox"
```
