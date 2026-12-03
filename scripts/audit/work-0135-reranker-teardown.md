# WORK-0135 / TASK-0023 / parent TASK-0010 / ERR-217 — reranker teardown and acceptance

Status: **In progress — implementation and bounded sandbox verification complete; owner-native and hosted acceptance pending.**

Baseline: published `c576a3786ab98b87fa3a8cda946f2df0a0270dcd` (2.8.7, Electron 43.1.0); predecessor `0fd3958a1c582358610e78bf14eaa8760be96c2b`. Owner reconciliation: main equals origin/main, no staged, unstaged or non-ignored untracked changes, both diff checks exit 0. Owner ZIP source and exact GitHub workflow reconstructed in disposable workspace. All 14 modified existing blobs match the pinned GitHub tree; three new paths absent from that tree. Owner AGENTS.md SHA-256 `e0b0f79bb2574d50b1488d006a791f1f8bfc84c93da338dbcf99b945db64895f`. No private logs, credentials, models or generated outputs included in the patch.

## Accepted WORK-0134 evidence (not new candidate runs)

All 14 prior changes published in baseline. Owner-native Mac (owner-reported, coordinator accepted): 12,281 total, 12,183 pass, 0 fail/cancel, 89 skip, 9 TODO. Hosted [Build Smoke 46850551825](https://github.com/Abitesh/Sneak-Peek/actions/runs/46850551825), exact baseline, Windows job 143353843352 and Mac job 143353842961 both completed successfully. Mac 12,281 total / 12,174 pass / 0 fail/cancel / 98 skip / 9 TODO. Windows 12,281 total / 12,176 pass / 1 fail / 0 cancel / 95 skip / 9 TODO. Windows required asset SHA-256 gate (12 assets), source-mode asset check, build/typecheck and separate local-only q8 MiniLM, MobileBERT, BGE load/dispose all passed. Prior MobileBERT system error 13 did not recur; underlying original native cause remains unknown. Primary WORK-0134 provisioning/runtime scope coordinator-accepted, not complete Windows regression or physical/install acceptance.

## ERR-217 and correction

Windows job log lines 34876–34886 (2026-12-02 UTC): `LocalRerankerPackagedBuildSimulation2026_07_25.test.mjs`, test `packaged LFS pointers fail closed; genuine model assets must actually run inference`, `ENOTEMPTY` errno 41 during recursive `rmSync` at line 153 on the simulated packaged resources directory; Electron suite exit 1, advisory on Windows. Required separate native load/dispose immediately afterward passed. Exact cause (which native handle, filesystem/antivirus interaction, concurrent writer, etc.) unconfirmed. The exception in finally is not independent proof that every inference assertion passed.

Actual source: `LocalReranker.__resetForTests()` requested Worker.terminate(), discarded rejection, nulled worker and released slot before awaiting exit. Packaged test removed copied model directory immediately. `localRerankerWorker.ts` awaits model/tokenizer initialization and forward pass, then posts scores; it retains tokenizer/model inside the worker. Preflight closes its sampled file descriptor in finally. Worker termination is asynchronous; results alone do not establish exit. Unique temp roots/process-isolated test files reduce inter-test collision but do not prove the cause of ENOTEMPTY. No worker-protocol or native runtime changes warranted.

Correction: `LocalReranker.ts` test-only reset returns a shared Promise, awaits actual worker exit, propagates termination rejection, settles pending requests and releases gate after confirmed exit; epoch fences stale test load/request continuations including queued slot, and expected cancelled init is settled. Ordinary production paths see epoch 0/no test barrier. Existing exit/error handlers and inference/model protocol unchanged. Every actual reset caller awaits the barrier. Packaged fixture registers cleanup before asset copy, isolates HOME/model overrides to exercise real packaged path, restores original module/global/env state in finally and uses test-only helper `fixtures/rerankerFixtureCleanup.mjs` to attempt both directories with Node's recursive maxRetries=3/retryDelay=100ms, throwing AggregateError on exhaustion; failed exit preserves fixture directories. Real inference assertions and pointer rejection unchanged. No claim that retry tests reproduce Windows ENOTEMPTY.

Mac CI log lines 219–230: postinstall attempted BGE tokenizer JSON parse of LFS pointer before verified restoration; subsequent checks and restoration passed. Move the existing macOS-only pinned restore after setup-node and before npm ci in electron-entry-smoke; preserve original hash, revision, curl limits, JSON validation, atomic move and gates; verify hash and JSON again after postinstall, before required asset checks. No additional asset download on cache hit. Weekly API-smoke job unchanged. Windows provisioning/runtime gate and advisory policy unchanged. Static ordering test extended.

## Verification executed in isolated Linux sandbox

Node 22.16.0; TypeScript 5.8.3 transpileModule of 13 actual TS modules (not esbuild or full project typecheck). New lifecycle suite 6/6: delayed exit, shared reset, pending inference/slot, termination failure/retry, pending initialization, queued gate, bounded rm options/persistent errors, actual Node worker exit before deleting a fixture with open fd. The last test is real Node worker but not ONNX/Windows; retries delegated to Node, injected failures verify options and propagation, not Windows OS retry timing. Negative overlay of new test on unchanged compiled baseline: 0/1 (expected failure, reset returned undefined rather than Promise). Focused provisioning 25/25 including order/gates; adjacent reranker/dead-latch/sentinel/budget and LocalIntelligenceApi132 actual loopback server with fixture generator 22/22 (7 API tests). Worker-isolation 14/15 (same missing installed sharp/detect-libc closure failure in baseline 14/15). Packaged test without supplying absent assets: 2 source-config passes, 2 missing-model failures; separate explicit synthetic LFS-pointer fixture, selected pointer test 1/1 pass, no genuine inference. Real-model suite with sandbox Electron stub: 1 empty-input pass, 1 existing missing-model skip, no real inference. No native downloads. No cancellation/TODO in candidate batches. Separate historical seven extracted-method checks are not counted again. YAML parse and bash -n both revised shell steps pass. Full `npm run build:electron` blocked missing esbuild; `npm run typecheck:electron` blocked missing TS7. Focused strict TS5 with minimal sandbox Electron declarations and global @types/node 25.1.0 (repo pins 22.19.19) reports same pre-existing Worker error callback unknown-to-Error TS2345 as baseline, no new diagnostic. Full Electron, real ONNX inference, native Mac build/typecheck and installed app not claimed. Exact commands and sanitized evidence accompany owner patch. No remote writes/triggers or paid operations.

## Installed app / Changes 18–19 — open

`verify-macos-bundle.cjs <app> arm64 --launch` uses disposable HOME/profile, mock keychain and waits for startup marker; it terminates process, not a graceful GUI quit proof. `verify-packaged-local-assets.mjs --app` checks the actual copied app layout; also compare all 12 hashes using pinned asset table. Do not run old `smoke-packaged-local-fallback.mjs` against owner HOME: it deletes Documents/natively_debug.log. Local packaging only, no publication/signing credentials; copy to isolated local install directory, not replacing installed owner app. Use offline/loopback tests, disposable HOME and profile, no actual BYOK keys; manually test startup, local models, selection, no paid calls, synthetic workflows, STOP, graceful quit, port/process cleanup, persisted disposable settings, original data untouched. See owner patch native plan. Physical Windows remains open: run same actual packaged and local GUI/permissions/audio/STOP/lifecycle checks on Windows x64; verify 12 asset hashes and native model load, inspect actual Windows Electron result post-publication. Existing Windows advisory remains visible; do not close until exact candidate run passes.

Change 18 MLX packaging limitation: `registerLocalAi` constructs `LocalModelService(app.getAppPath())`. Availability requires macOS arm64 and `.local-ai/base/config.json`, `.local-ai-venv/bin/python` relative to that root; starting launches `scripts/local-ai/serve.py` from same root. Ordinary electron-builder files are dist, dist-electron, native-module, package.json, node_modules, extraResources assets and bundled retrieval ONNX models; the project-local experimental MLX runtime/model/script are not established as shipped, and app.asar is not a normal external Python executable location. Installed MLX remains unavailable/unverified until separate scoped runtime/model distribution, path, license, integrity, offline startup/shutdown/resource and packaging acceptance. Do not bundle full env as workaround; adapter rejected. Historical base correctness/completeness 7/12, adapter 5/12; next separately authorized investigation: larger frozen held-out cohorts, factual/scope failure classification, base-only comparison and latency/memory on exact hardware; no training/promotion in WORK-0135.

Change 19: existing controlled local HTTP tests cover auth/scopes, revoke/expiry/rotation, invalid request/Host/Origin, stream/nonstream, disconnect, 2-job cap, stop/start; full canonical API focused test and installed API remain owner-native pending. Installed selected existing local Ollama where available (no model pull), no cloud fallback, session/key lifecycle, slow body/backpressure/deadline, concurrent request/revoke/rotate/disconnect, restart no auto-start, synthetic private context isolation, unsupported endpoint 404, STOP and graceful shutdown remain acceptance needs. No new endpoints or Change 26 integration. Missing WORK-0133 final acceptance evidence remains open. No roadmap completion claimed. Local evidence retained under `.local-artifacts/WORK-0135/` via local Git exclude; preserve only required evidence/recovery patch until verified publication. Owner publishes only after native review; then inspect exact new hosted Windows run. Cost ₹0.

## Owner-native Mac acceptance (2026-12-03)

Owner applied WORK-0135 against the exact published baseline.
All archive checksums and patch application checks passed.
All nine native verification stages exited 0.

- Required pinned assets: 12/12 verified.
- Required model verification: passed.
- Electron TypeScript 7 and TypeScript 5: passed.
- Electron build: passed.
- Provisioning regressions: 25/25 passed.
- Focused Electron regressions: 51/51 passed.
- Combined: 76/76 passed, zero failures, cancellations, skips or TODOs.
- All six new teardown regression tests passed.
- Genuine bundled BGE ranking and packaged-layout inference passed.
- Authenticated loopback API regression scenarios passed.
- MiniLM, MobileBERT and BGE local q8 load/dispose passed.
- Source-mode packaged asset verification passed.

Controlled fixture warnings were present in passing tests.
No full historical regression rerun was required.

Local evidence retained under:
.local-artifacts/WORK-0135/native.xxFPlO/

Owner-native focused acceptance passed. Post-publication hosted
Windows acceptance, installed GUI acceptance, physical Windows
acceptance and the remaining Changes 18-19 requirements remain open.
The original native Windows ENOTEMPTY mechanism is unconfirmed.

## Native recovery evidence · 2026-12-03

The owner-native evidence at `.local-artifacts/WORK-0135/native.xxFPlO/` confirms all nine stages exited zero. The 12 pinned assets matched. The provisioning suite passed 25/25, focused Electron passed 51/51 and the native model gate loaded the three required q8 models. The next hosted Windows advisory and physical installed Windows acceptance remain open. The installed Mac and the smoke helper correction are recorded in [the Desktop completion checkpoint](work-0136-0138-desktop-completion.md).
