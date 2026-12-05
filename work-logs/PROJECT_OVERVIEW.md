## WORK-0139 / TASK-0025 — targeted local service retirement (2026-12-03)

Owner directed retirement of the standalone Desktop Local Intelligence HTTP API and managed Qwen/MLX generation. Baseline main bfe15de5bbc63f8221fb70d9f41c4d7bf5c49d8c matched remote main and was clean. Existing Cloud alpha.3 sandbox keeps the canonical request builder; the custom-provider stream parser, optional Ollama, local retrieval, speech and BYOK remain. Historical API specification and held-out evaluation records remain. User data and local model assets are untouched. Saved managed-model selection remains as an unavailable selection and must be explicitly changed. No model is substituted. The old LocalIntelligenceApi132 suite (11 tests) and local-only discovery case are retired with the feature; shared canonical and stream tests remain.

Verification in progress. Renderer build, Electron build and both TypeScript checks passed. Focused retained tests 31/31 and new retired-model selection regression 1/1 passed. Intelligence 2,366 pass / 9 TODO / 0 fail. Serial Electron suite 9,153 pass / 88 skipped / 0 failures; Projects & Practice 133/133. Final macOS ARM64 directory package, packaged retrieval assets and isolated startup/preflight smoke passed. Windows and installer verification remain open. Windows and real paid provider tests remain unverified. Full evidence and commands are recorded in scripts/audit/work-0139-retirement.md. Expenditure ₹0. No staging, commit or push.

## Desktop completion checkpoint · 2026-12-03

WORK-0135 owner-native evidence recovered and checked: nine passing stages, 25 provisioning and 51 focused passes. WORK-0136 hardens the loopback API and repairs caller-supplied conversation and explicit answer formats. WORK-0137 provisions pinned MLX assets outside app.asar and corrects the actual ARM64 native preflight and legacy smoke profile isolation. WORK-0138 connects the alpha.3 SDK to an opt-in loopback Cloud v0.2.0 sandbox through the canonical answer execution. Verified software paths do not close production intelligence quality, signed distribution, hosted Cloud, physical Windows or audio acceptance. [Acceptance matrix and evidence](../scripts/audit/work-0136-0138-desktop-completion.md).

# Sneak-Peek — project overview and setup

## WORK-0135 / TASK-0023 — reranker teardown and packaging boundary (in progress)

Baseline `c576a3786ab98b87fa3a8cda946f2df0a0270dcd`; TASK-0023 (parent TASK-0010), ERR-217. Coordinator accepted primary WORK-0134 provisioning and native runtime gate. Owner Mac 12,183 pass/0 fail/89 skip/9 TODO; hosted Mac 12,174/0/98/9, Windows 12,176/1/95/9 (all 12,281 total, 0 cancelled); Build Smoke 46850551825. Windows all 12 hashes and three local q8 load/dispose gates passed; prior system error 13 did not recur, original cause unknown. Windows Electron advisory ENOTEMPTY in packaged reranker test rmSync line 153. Confirmed test reset discarded asynchronous terminate; exact Windows filesystem mechanism unknown. Await worker exit via shared test-only barrier, fence late test requests, propagate termination failure, settle pending/slots, bounded fixture removal, preserve real inference assertions. macOS pinned BGE tokenizer restore moved before npm ci; postinstall hash/JSON recheck before required gates. Sandbox: new lifecycle 6/6, baseline negative 0/1 expected; provisioning 25/25; adjacent 22/22 incl 7 loopback API fixtures; worker isolation 14/15 same absent sharp dependency as baseline; packaged no assets 2/4, pointer fixture 1/1, real-model suite empty-input 1 pass/1 missing model skip. Production build/typecheck missing esbuild/TS7; focused TS5 global types same baseline TS2345. No native ONNX/Windows rerun or installed acceptance. [Audit](../scripts/audit/work-0135-reranker-teardown.md).

Installed MLX remains a separate open Change 18 requirement: LocalModelService(app.getAppPath()) requires project-local `.local-ai` and `.local-ai-venv` plus scripts/local-ai/serve.py, not established in the ordinary package. No model distribution change. Native/installed/physical Windows and wider API acceptance pending.


## WORK-0134 — Windows model provisioning (2026-12-01)

Owner git-archive ZIP identifies main `0fd3958a1c582358610e78bf14eaa8760be96c2b`; SHA-256 `5096e763a4e74df926cd1654d53c551f9bce175d42f4718798e7c46fec0748e7`, 19 relevant tracked blob hashes match GitHub. ERR-216: Windows Build Smoke 46667002950, MobileBERT load error 13 interrupted sequential provisioning before BGE q8; actual native error cause remains unknown. Original worker controlled fixture 2/3 attempted, exit 1. Windows standard q8 provisioning independently fetches exact known-hash assets without ONNX init, bounded attempts/deadline/size/HTTPS redirects, unique temporary transfer and verified rename; Windows required gate rejects invalid digests and LFS pointer, and a separate required local-only isolated native load/dispose gate preserves runtime-failure visibility. macOS/Linux provisioning and model identity unchanged; nonstandard dtype experiment retains original route. 25 focused passes (16 new); all scripts 121 pass/2 dependency failures vs unchanged baseline 105 pass/2 same failures (rimraf and Playwright absent), zero cancel/skip/TODO. JS syntax/YAML pass; native build/typecheck missing esbuild/TS7. Hosted macOS previous 12,158 pass; Windows intelligence 2,366 pass but required model gate failed. No actual candidate Windows/owner-native runtime or model downloads, no paid calls. No engine/data/API/Cloud integration changes; Changes 17–19 remain in progress. [Report](../scripts/audit/work-0134-windows-model-provisioning.md).

## WORK-0127 — Change 17.2 / V2-05 first performance checkpoint (2026-12-01)

Owner archive WORK-0126 matches GitHub main d6723f87 for 20 existing tracked rename/startup paths; local ignored AGENTS.md included. User-directed move to `work-logs/` preserves all nine log files, normalizes documentation/path references and the historical audit runner allowlist; local AGENTS remains ignored. ERR-209: main startup supplies ordered Gemini pool and env fallback, credential helper previously omitted pool/env OpenAI fallback; same effective startup inputs caused two resolver executions. Both callers now use one shared pure startup config builder preserving original main key order, default endpoint and scope. Explicit Settings key management, provider routing, RAG and answer pipeline unchanged. Matched boot-block/real pipeline controlled test 4 failures/1 pass before, 5/5 after; 31 selected passing including state-awareness/private scope/router; 19/20 adjacent WORK-0126 checks (one missing workflow file in archive); native build blocked by missing esbuild. Hosted WORK-0126 macOS success, Windows required intelligence step failed on retained-memory test directory cleanup (EPERM with reopened SQLite still open); test-only teardown correction closes both handles before deletion, controlled lock simulation passes. Windows Electron advisory had 18 failures; native rerun remains open under ERR-210. No provider requests, real latency claims, new dependencies, migrations or remote writes. V2-05/17.2 and overall Change 17 remain in progress. [Report](../scripts/audit/work-0127-startup-embedding-dedup.md).

## WORK-0126 — Change 17 / A4–A6 first reliability, privacy and CI checkpoint (2026-12-01)

Owner WORK-0125 native focused 16/16; builds/typecheck passed; Intelligence 2,366, Electron 9,129, Projects & Practice 133, library 394 = 12,022 passing, zero failed/cancelled, 89 skips and 9 TODOs. Owner screenshots show local coaching, adaptive follow-up, saved progress and actual configured-model feedback; full provider matrix, voice and technical execution remain open. WORK-0126 opens Change 17 (A4–A6) with practice action acknowledgement, duplicate-click lock and settled-only success/error/cancel notifications using existing toast provider, reduced-motion-aware press/focus states and no redundant list reload after acknowledged local writes. Removed ElevenLabs implicit development PCM dump and raw provider payload/error logging; preserved transcript and PCM delivery, emits safe typed errors. Existing file not removed. Added enforcing Projects & Practice smoke step on both platforms; Windows Electron advisory unchanged. Corrected stale structural-validator import-only script assertion to verify named import and actual invocation. 18 new tests (15 library, 3 Electron), 9 matched baseline failures pass after. 15 focused renderer + 12 audio/privacy + 133 project/practice + 160 engine/prep/research + 120 meeting + 2 build-wiring = 442 selected controlled passes. Full isolated library 345 pass/1 dependency failure/1 skip (unified unavailable); scripts 102 pass/1 dependency failure (Playwright unavailable); native build missing esbuild. Strict helper/TS emit pass; five ordinary prompt hashes match. Native renderer/toast and speech acceptance and hosted CI pending. No model/provider calls, new deps, schema changes or automatic user-data removal. [Report](../scripts/audit/work-0126-production-action-reliability.md).


## WORK-0125 — Change 16 / 6.10 adaptive text-practice checkpoint (2026-12-01)

Owner WORK-0124 native verification: focused 120/120; builds/typecheck passed; Intelligence 2,366, Electron 9,129, Projects & Practice 119, library 394 = 12,008 passing, zero failures. Native synthetic fixture and desktop review show the expected decision, corrected deadline, completed/cancelled actions, unknown owner and follow-up. Clipboard and transcript navigation not independently confirmed. Disposable profile AI summary requires a configured model; Hindsight companion exited code 1 (root cause not inspected). Extend existing practice drafts with optional topic/role focus, explicit local wording-cue checklist, bounded one follow-up per original question and saved progress. Cues are not correctness grades. Editing answers invalidates previous feedback; version check binds answer revision, project revision and source content identities. Existing optional feedback now uses a request-owned canonical execution from main process, exact selected project sources and no conversation/profile/meeting/memory grants, respects provider data-scope policy, disables fallback, commits only current completed validated output. No automatic model/audio calls, UI redesign or new database tables. 14 new tests; 133 Projects & Practice + 160 selected engine/research/preparation + 120 meeting = 413 controlled passes. Narrow helper strict check and IPC/preload/renderer emit pass, five ordinary prompt hashes identical; native build blocked by missing esbuild. Real provider feedback, physical voice, semantic correctness/coding execution, richer unseen questions and production performance remain open. [Report](../scripts/audit/work-0125-adaptive-practice.md).


## WORK-0124 — Change 15 / 6.9 saved meeting action review (2026-12-01)

Owner WORK-0123 focused 89/89; builds/typecheck passed; 2,366 Intelligence / 9,113 Electron / 119 Projects & Practice / 394 library = 11,992 passing, zero failures. Local briefing, public company research and saved draft visible; 0 selected ready sources. Implement explicit saved-meeting action review in existing Summary, bounded exact SQLite transcript read, assistant exclusion, literal source-backed decisions/commitments/open questions, owner and deadline as stated, exact-task correction/terminal/conflict handling, version-bound explicit clipboard report/draft and deletion/clear invalidation. No live path changes or model/remote operations. 16 new tests; 120 meeting/post-call + 160 existing engine/research/preparation + 5 renderer recovery = 285 selected controlled passes; strict helper and emit passed; five ordinary prompt hashes identical. Native build blocked by missing esbuild; native Mac fixture, GUI, persistent corrections, broader semantics and calendar/task integration remain open. [Report](../scripts/audit/work-0124-meeting-action-review.md).


## WORK-0123 — Change 14 preparation briefing checkpoint (2026-12-01)

Owner WORK-0122 native verification: production/Electron builds and typecheck passed, Intelligence 2,366 pass/9 TODO, Electron 9,100 pass/88 skip, Projects & Practice 119 pass, library 394 pass/1 skip (11,979 total, zero failures/cancellations). Owner live General research confirmation and six PostgreSQL excerpts succeeded; main commit 6ed3716993c1e0e67f3e322e05db84da6f87c712 verified. Live cache, STOP, Company Intel and broader synthesis acceptance remain open. WORK-0123 extends existing saved preparation with an explicitly requested local briefing, bounded ready project references, JD-topic practice questions and optional company-only Tavily research under the existing consent dialog and key-scoped cache. Current snapshot and provider rechecked before search and before release; owner cancellation and supersession bound jobs. Preview only, no new persistent research, automatic scheduling, live prompt injection, model calls or source-authority changes. 13 new and 160 selected controlled tests pass including 6 existing storage tests with Node SQLite bridge; five ordinary prompt hashes identical. Narrow strict helper check and IPC/preload/renderer transpilation pass; native build blocked by missing esbuild. Native desktop, connected calendar, actual prep research, scheduled jobs, richer project pack and production acceptance remain open. [Report](../scripts/audit/work-0123-preparation-briefing.md).


## WORK-0122 — General research compatibility correction

Reproduced the real empty-mode migration and saved mixed/clarify contracts being rejected by the research eligibility gate. Admit those nonexclusive policies only for empty General, retain rejection of custom/strict/private/file modes and explicit attachments, reject required grounding, and surface a specific safe denial reason. No policy writes, new provider operations, model selection or ordinary prompt changes. Exact owner persisted mode state not inspected, so the reproduction is a demonstrated possible cause, not confirmation of the specific runtime state. Three targeted tests red on WORK-0121 and green after correction; 70 affected tests and 141 selected tests pass under controlled Node 22.16.0; strict research helper typecheck and IPC transpilation pass. Five ordinary prompt outputs match WORK-0120 byte-for-byte. Native and live acceptance of WORK-0122 pending. [Report](../scripts/audit/work-0122-general-research-compatibility.md).

## WORK-0120 — Public Research Engine (Change 13, first checkpoint; 2026-12-01)

Explicit confirmed public queries use the existing canonical planner and retrieval coordinator; cited provider excerpts are presented deterministically with no answer-model generation. Company Intel shares the bounded in-memory user-key search cache. Ordinary answers retain their existing path. [WORK-0120 research checkpoint](../scripts/audit/work-0120-public-research.md).


## WORK-0119 — Phase 3 recovery and final verification (2026-12-01)

Phase 3 uses the existing canonical engine, SQLite data and provider routing. Prepared scopes now check mode-file revisions and exact project selection. The real macOS app passed prepared Ambient Chat start/end and the saved-memory lifecycle in an isolated profile. [Phase 3 recovery and final verification](../scripts/audit/work-0119-phase-3-final-verification.md).

## WORK-0118 — Saved memory and Phase 3 integration (2026-12-01)

TASK-0017 / ERR-195. Canonical explicit local recall, versioned user-confirmed notes on the existing database, source-aware corrections and deletion, and opt-in Hindsight cancellation. Both builds, native checkpoint and disposable macOS memory save/relaunch/correct/clear passed. Two selected renderer source failures reproduce on the input tree; physical, connected-service, packaged and production workload acceptance remain open. [Verification report](../scripts/audit/work-0118-retained-memory.md).

## WORK-0117 — Session preparation (2026-11-30)

V2-02 / 6.6 / ERR-194. Save versioned preparation locally, select exact project and document sources, check current model and languages, and start separately. Native automated suites passed, with 23 focused passes. Disposable macOS desktop save and relaunch confirmed capture stayed inactive. Connected calendar, physical prepared capture and matched model timing remain open. [Verification report](../scripts/audit/work-0117-session-preparation.md).

## WORK-0116 — Provider selection and recovery (2026-11-30)

TASK-0016 / ERR-193. Canonical generation pins the selected binding by default. Verified fallback requires opt-in, and vision asks for an explicit compatible selection. Rate limiting can retry once on that binding with a bounded, cancellable Retry-After, and unavailable speech credentials do not select another provider. All native automated suites passed. The disposable macOS desktop verified the fallback control and settings persistence. Live-provider and broader capability acceptance remain open. [Verification report](../scripts/audit/work-0116-provider-intelligence.md).

## WORK-0115 — Live speech and Auto Answer (2026-11-30)

TASK-0007 / ERR-192. Live transcript reconciliation preserves labels, suppresses close duplicate finals and holds explicitly incomplete candidates. STOP invalidates pending detection. The speech judge uses the selected authorized transport. macOS builds, typecheck and all automated suites passed, including 98 focused checks. Installed Moonshine Base transcribed an injected WAV. Physical audio and technical vocabulary acceptance remain open. [Verification report](../scripts/audit/work-0115-advanced-speech.md).

## WORK-0114 — Canonical deletion boundary (2026-11-30)

TASK-0013 / ERR-191. The Phase 5 test now checks actual hard-delete references and the explicit project purge path. Native macOS builds and typecheck passed, along with 42 focused, 2,351 intelligence, 9,073 Electron and 119 Projects & Practice tests. All suites had zero failures. The Phase 3 automated prerequisite passed. [Verification report](../scripts/audit/work-0114-canonical-deletion-boundary.md).

## WORK-0113 — Change 8 provenance, ownership and stale evidence (2026-11-30)

WORK-0113 / TASK-0013 / ERR-188–190 — **Implemented, unverified** (2026-11-30). Owner WORK-0112 native builds/typecheck and 2,351 intelligence / 9,071 Electron / 111 Projects & Practice passed; 20 focused graph passes with one shared-test-database SQLITE_BUSY initialization error. Bind imported citation locators to exact indexed excerpt digest and current persisted file identity; reject corrupted prior anchors and unproved managed chunks; use current chunk text rather than stale FTS text. Reject deleted/modified personal hits and non-cached in-flight source epoch changes, include manifest digest in completed-cache key. Reindex mismatch revokes parent and active revision pending verified refresh. Explicit project deletion removes exclusively owned current and newly tracked retired canonical source rows; shared/independent sources and external originals remain. Durable application-copy cleanup journal retries on manager creation. Local status queries use injected database instead of opening global singleton. 119 Projects & Practice, 405 selected engine, 101 selected RAG/extraction/Ollama passes = 625; all 10 new regressions red on WORK-0112, green on candidate. Two compiler-string assertions fail identically on both under isolated TS-only emit. Native verification, older untracked retired history, forensic disk erasure, external backups, all production race/real-model acceptance remain open. [Report](../scripts/audit/work-0113-provenance-ownership.md).

## WORK-0112 — 6.3 targeted project graph checkpoint (2026-11-30)

WORK-0112 / TASK-0013 / ERR-187 — **Implemented, unverified** (2026-11-30). Owner WORK-0111 native build/typecheck, 2,351 intelligence / 9,071 Electron / 101 Projects & Practice passes and 10 focused graph passes. Add explicit literal endpoint selection, conservative method-anchored JS/Python continuation and Spring declared-field calls, JpaRepository entity relationships, supporting declaration locations, graph v2 input identity and unchanged-input graph reuse; batch persisted membership checks and index traversal adjacency. 111 Projects & Practice (10 new), 405 selected engine, 99 selected RAG/extraction/Ollama passes = 615; all ten new tests red on WORK-0111, green on candidate. Two source-string failures reproduced on both under isolated TS-only compilation. Controlled direct graph-read coverage: JS generic 5/5→5/5; JS specific 1/2→2/2 with extra files 4→0; Spring GET 0/4→4/4, POST 0/3→3/3, zero unauthorized hits. Generic legacy median 0.883→0.665 ms but p95 1.973→4.161 ms; no broad latency claim. Native verification, dynamic DI/ORM/event analysis, changed-edge-only rebuild, session prep and real-model/large-repo acceptance remain open. Old snapshots require explicit refresh to restore anchored continuation. [Report](../scripts/audit/work-0112-targeted-project-graph.md).

## WORK-0111 — 6.3 project graph checkpoint (2026-11-30)

WORK-0111 / TASK-0013 / ERR-186 — **In progress** (2026-11-30). Owner WORK-0110 native build/typecheck, 2,351 intelligence / 9,071 Electron / 91 Projects & Practice passes, 27 focused passes and real PDF OCR smoke passed. Persist bounded typed repository observations and source-linked edges in existing verified snapshot; explicit generic project-flow requests enrich existing canonical/legacy retrieval with current authorized chunks, without new model calls. 101 Projects & Practice (10 new), 405 selected engine, 99 selected RAG/extraction/Ollama passes = 605; two source-string failures reproduced unchanged on baseline and candidate under TS-only compilation. Synthetic JS and Django flow target coverage 0/5→5/5 each; legacy median 4.30→7.11 ms / 3.77→5.43 ms; Django legacy p95 5.51→43.59 ms, so latency acceptance remains open. Native full verification pending. Older snapshots require explicit refresh. Per-edge incremental rebuild, function-precise and Java/Spring/event/ORM traversal, session prep and real model/large-repo acceptance remain open. [Report](../scripts/audit/work-0111-project-graph.md).

## WORK-0110 — A3 Part 3 (2026-11-30)

WORK-0110 **In progress**: owner WORK-0109 native 2,350 intelligence / 9,069 Electron / 87 project tests and 38 focused checks passed. Extend opt-in local PDF OCR to My Files, project attachments and premium profile, persist byte-bound recognized text, use actual ingestion ownership outcomes and retire failed partial indexes, compact local evidence diagnostics. 620 selected passes; native PDF case and two baseline-identical compiler-string failures disclosed. Matched 12-document compact prompt 18,667→16,087 bytes, estimated window 12,288→8,192; no live-model claim. Native verification, physical history deletion and production acceptance remain open. [Report](../scripts/audit/work-0110-persistent-ocr-context.md).

## WORK-0109 — A3.1–A3.3 document OCR and provenance checkpoint (2026-11-30)

**In progress.** Owner WORK-0108 native builds/typecheck and 2,350 intelligence / 9,065 Electron / 84 projects passed. Opt-in bounded local Modes PDF OCR, persisted import-authority locators, unverified legacy metadata constraints, and repeated-attachment ownership preservation. 596 selected passes across controlled/source checks, seven new tests, actual synthetic raster OCR helper tested. Two BLOB assertions fail identically on baseline and candidate with substitute SQLite; native full verification pending. Other document surfaces, Windows/images, historical deletion, A3.4 and live acceptance remain open. [Report](../scripts/audit/work-0109-document-ocr-provenance.md).

## WORK-0107 — Scoped canonical evidence retrieval (2026-11-30)

Canonical project reads reserve lexical/vector candidate opportunity before the existing reranker, remove common question-word-only lexical decoys, and use revision/status/policy-aware completed retrieval keys. Newly indexed repository excerpts retain bounded symbol and offset metadata. Partial known PDF extraction is not published as complete. No new RAG engine or OCR runtime. [Report](../scripts/audit/work-0107-canonical-rag.md).

## WORK-0105 — Authorized repository snapshots (2026-11-30)

Per-file sources use existing canonical personal-file indexing, stable immutable citation anchors and persisted Git manifest. Optional one-shot read credential with explicit local-copy/provider consent; no token storage or background refresh. [Report](../scripts/audit/work-0105-repository-indexing.md).

## WORK-0104 — Source-backed repository relationships (2026-11-30)

The existing public importer validates Git blob bytes before source admission, balances deployment and implementation coverage and reuses bounded complete public blobs after fresh repository/tree reads. The project outline and evidence map now include same-revision static module/route relationships with both source locations; the canonical authorized project read handles deployment/authentication topics. No persistent graph store, private import or file-level embedding reuse yet. [Report](../scripts/audit/work-0104-repository-understanding.md).

## WORK-0099 — Desktop UI 3.0 (2026-11-30)

The desktop shell shares navy color and motion tokens. The palette combines local session, document and settings results. Saved sessions expose Summary, Transcript and AI History. Meeting-specific and all-meeting chat share the composer and keep their existing scoped retrieval and STOP paths. Settings reads provider, retention and shortcut state from existing services. Audio cache recovery is recorded beside the affected cached model. [WORK-0099 report](../scripts/audit/work-0099-ui-3.0.md).

## WORK-0098 — Desktop history, search and session preferences (2026-11-29)

The launcher owns a bounded navigation history across workspaces and saved sessions. The command palette sends document queries to My Files keyword search and meeting queries to the saved-metadata plus transcript search. Both use existing SQLite data. Modes retains drafts in the launcher and shares presentation targets with the canonical prompt. Auto Answer and retention write together. Provider, mode and presentation changes remain in their existing stores. [WORK-0098 report](../scripts/audit/work-0098-desktop-follow-up.md).

## WORK-0097 — UI 2.0 desktop workspace (2026-11-28)

App renders the desktop shell only in the launcher route. Shared launcher navigation hosts Session History, Profile Intelligence, Modes and Settings. Saved meetings use the existing meeting database. File preview and retry read and index through the existing document service. [Reference checklist](UI-2.0-CHECKLIST.md).

## WORK-0096 — Canonical answer review (2026-11-28)

The canonical engine checks selected claims against the evidence included in the prompt, holds sensitive drafts for targeted review and records advisory findings without a verified label. It uses existing request ownership, source IDs and provider routing. The desktop and regression results leave quality and latency acceptance open. [WORK-0096 report](../scripts/audit/work-0096-answer-verification.md).

## WORK-0094 / TASK-0017 — Phase 1 stabilization (2026-11-26)

**Implemented checkpoint; full Phase 1 In progress.** Implicit project-component followups, Unicode identities, explicit project corrections, adaptive response/reasoning budgets, explicit duration precedence, bounded optional memory, provenance, snapshot-safe retain/flush, and zero-history limits are repaired. Production memory reads revalidate current completed meeting revision and retention; deletion/correction revoke old recall. Legacy untraceable memories are excluded. Remote erasure, complete cross-session structured facts/relationships and broader multilingual understanding remain open.

Verification: Electron **9,070 pass / 0 fail / 67 skipped**; intelligence **2,263 pass / 0 fail / 9 TODO**; new focused **11/11**; Projects/Practice **46/46**; library **391 pass / 1 skip**; scripts **103/103**. Both builds and five typechecks pass. Disposable macOS Session Controls passes phases 1/2 including relaunch using controlled transports. No real-model six-second/quality, physical audio, Windows GUI, hosted CI or live Hindsight acceptance claim. Failed fixture/typecheck/build-overlap attempts are preserved in [report](../scripts/audit/work-0094-phase-one-stabilization.md). Evidence: `/Users/abitesh/Downloads/sneak-peek-work-0094`. No staging, commit or publication.

## WORK-0093 — Session preferences and model selection (2026-11-24)

Launcher session controls replace the explicitly retired standalone Notes feature. Migration 39 removes only that Notes table, preserving meetings/profile/custom modes/project sources. Preferences persist in SQLite and freeze at the canonical request boundary. Coding / DSA and CS Fundamentals deny private retrieval; Resume & Projects requests only authorized current project evidence.

Shared account-model discovery excludes non-chat and confirmed inaccessible choices while preserving provider permissions. AI Providers manages three ordered favorites per provider; all answer menus show those favorites. Opening a picker/preview does not generate answers or restart Ollama. The active stream retains its binding when the next model changes. Project URL save imports automatically; uploads and bounded GitHub source excerpts share existing source/revision ownership. Actual answering metadata is exposed separately. See [WORK-0093 report](../scripts/audit/work-0093-modes-models-projects.md) for final checks and limitations; V2-05 quality/speed acceptance is still open.

## V2-05 retrieval and idle setup (2026-11-20)

The canonical RetrievalCoordinator starts independent planned capabilities concurrently and combines them in canonical source order. Each capability retains the request's source permission, exact source identity and cancellation checks. Results are scoped to one request; no shared evidence cache was added. Built-in/default mode seeding uses stored titles and descriptions without LLM compilation. User-created modes retain section compilation. WORK-0089 records measured scope and the remaining live-quality acceptance gaps.

## Roadmap 2.0 and live audio ownership (2026-11-18)

[Roadmap 2.0](../ROADMAP.md) is authoritative. [Roadmap v1](../ROADMAP-v1.md) holds CHG-01–23 and their unchanged historical evidence. The product continues on the canonical Intelligence Engine.

An authorized meeting's existing mic/system STT supplies live Them and You captions and a bounded recent text window. Listen automatically seeds its new owner with that text. Ambient AI Chat keeps audio off before Listen. There is no new recorder or raw pre-roll replay. Each Listen owns fresh recognizers and sender/request IDs. Stop closes the turn and Analyze finalizes it. Ambient Stop releases the devices. In a recording meeting, fresh background recognizers resume the independently authorized live captions while old callbacks are rejected. Permission cards show observed OS results and keep provider configuration separate. See WORK-0084 and the reliability track for verification boundaries.

## Screenshot path cleanup — WORK-0082 (2026-11-17)

The screenshot shortcut still enters the renderer WTA action. Typed manual image attachments continue through allowed-path validation, the canonical screenshot scope, pinned routing and outbound image policy. The unused rolling-script/debug helpers and their ephemeral problem state were removed. Existing screenshot queues, shortcut settings and IPC remain available. [Caller and runtime evidence](../scripts/audit/chg20-surface-map.md#work-0082--verified-dead-screenshot-path-and-manual-chat-trial).

## Manual chat provider recovery — WORK-0081 (2026-11-17)

The canonical pipeline uses the exact streaming model that passed the eligible provider's live connection probe. Canonical Groq text dispatch attempts the pinned model without SDK retry or internal model switching. Supported hosted providers on the ordinary manual text path are bounded to seven seconds per attempt before their first token. The existing authorization and commitment rules govern every transition. Fixed categories and HTTP status explain failures without submitting vendor error bodies to the renderer. [Real-app and regression evidence](../scripts/audit/chg21-quality-evaluation.md#work-0081--production-chat-recovery-and-physical-microphone-2026-11-17).

## Local model and global overlay behavior — WORK-0080 (2026-11-17)

The app can load an already installed selected local Ollama model during applicable startup or before a turn. This sends an empty message list to loopback and uses a bounded lease. The global overlay releases only the request it owns and accepts scoped completion events. Meeting explanations distinguish a reported decision from a supported reason. Auto language derives the response language from the current request without sample-language cues. [Current verification and limitations](../scripts/audit/chg21-quality-evaluation.md#work-0080--meeting-attribution-model-residency-and-desktop-timing-2026-11-17).

## Current intelligence checks — WORK-0079 (2026-11-17)

The canonical engine can ground a completed project follow-up against exact current project IDs independently of résumé availability. Scoped project prompts exclude prior untyped project answers. Global search keeps meeting identities separate even when recorded text is identical. Desktop verification now exercises Analyze and STOP from the actual controls using injected transcript events and a deterministic transport. See the [current evaluation](../scripts/audit/chg21-quality-evaluation.md#work-0079--acceptance-evidence-2026-11-17) for the real-model and synthetic coverage.

## Current intelligence checks — WORK-0078 (2026-11-17)

The canonical engine now gates stored history before resolving references, uses authorized uncitable snapshots on explicit follow-ups, recognizes selected multilingual screen phrases and separates meeting retrieval terms from formatting instructions. Global search presents meeting title and speaker separately while retaining internal provenance. The isolated desktop harness can measure actual Ollama responses through the rendered global overlay and the production transport using an opt-in loopback policy. See [current evidence](../scripts/audit/chg21-quality-evaluation.md#work-0078--repeated-local-model-and-rendered-acceptance-2026-11-17).

## Canonical intelligence and evaluation — WORK-0077 (2026-11-16)

CHG-20 passed its two acceptance checks. The production entry points and supported compatibility paths are mapped in [the surface audit](../scripts/audit/chg20-surface-map.md#work-0077--final-chg-20-acceptance-2026-11-16). For CHG-21, the shared prompt assembler now uses rendered factual evidence to say when a requested source did not yield support. It keeps retrieved directives separate from facts and keeps raw meeting timestamps in app provenance. The local evaluation runner exercises the canonical engine and stream controller with synthetic retrieval fixtures and an installed Ollama model. See the task tracker for CHG-21 acceptance status.

## Current intelligence architecture — WORK-0073 (2026-11-15)

Desktop chat, live WTA, meeting/global RAG, Phone Mirror, conversation actions, Code Hint and document drafts enter the same planning, retrieval, evidence, prompt and streaming lifecycle. Desktop checks in an isolated macOS profile exercised Electron preload and renderer delivery, including two launches, source isolation and cancellation. The [surface map](../scripts/audit/chg20-surface-map.md#work-0073--production-dispatch-and-macos-evidence-2026-11-15) distinguishes those observed routes from compiled checks and the still-open acceptance items.

## CHG-20 partial architecture patch — WORK-0055, 2026-11-12

In the isolated WORK-0055 build, eligible text refinements, recaps, follow-up questions, clarification and brainstorming enter `SneakPeekIntelligenceEngine` through a bounded session-snapshot adapter. They reuse canonical planning, evidence assembly, provider selection/commitment and stream settlement while preserving existing events. Global meeting search reports scoped unavailability if its backend cannot serve a request. The [CHG-20 surface map](../scripts/audit/chg20-surface-map.md) identifies compatibility paths still in production. Owner application of this patch is pending.

Updated: 2026-11-01. This pack contains **eight files: seven Markdown files and one tree text file**. It is a documentation/bootstrap deliverable, not an application patch.

## Verified local architecture update — WORK-0026, 2026-11-08

Local main/86923ac5 plus the current uncommitted WORK-0025/0026 tree supersedes the historical public-snapshot observations below for these facts:

- `rag:query-meeting`, `rag:query-global` and accepted live RAG turns use `streamSneakPeekMeetingAnswer` → `RagIpcStream` → `SneakPeekIntelligenceEngine`. ContextPlanner/RetrievalCoordinator authorize planned source reads, EvidencePack preserves locators/revisions, PromptAssembler builds the final prompt, and GenerationController uses ProviderRouter and the selected provider transport.
- Persisted meeting queries are meeting-scoped; global queries are meetings-only. Cancellation/session keys include sender and surface. Existing preload API names and chunk/error/complete events are preserved; clearContext is an additive cancellation option.
- Canonical RAG still owns documents/revisions/chunks/embeddings/indexing/hybrid retrieval/provenance. Source deletion revokes its derived searchable projection in the same source transaction while retaining revision history. Canonical read flags remain default-off with source-local fallback; no new store/migration.
- Authorized project follow-ups carry revalidated project identity and original file IDs into retrieval-only query resolution. Old project answer text is excluded from exact-file scoped factual prompts; original user question and private-source permissions remain intact.
- RAGManager queryMeeting/queryGlobal/smart query/streamRagAnswer and unused rag/prompts.ts are removed after caller inspection. setLLMHelper survives only as a local-private policy configuration hook. Non-RAG image/skill/caller-owned prompt and other legacy provider APIs remain compatibility paths; this is not a claim of app-wide migration.

Evidence: fresh focused native tests 284/284, intelligence 2,099 pass/9 TODO, both typechecks/build and routing/isolation 20/20. A minimal real Electron BrowserWindow uses production preload plus engine/canonical retrieval and deterministic generation; screenshot inspected after a paint barrier. Full product/manual/real-provider/latency/Windows acceptance remains pending. See WORK-0026 in CHANGE_LOG and current TASK_TRACKER. The remaining overview is a dated historical snapshot, not current execution status.

## Evidence boundary

- Owner: developing on macOS, VS Code/Copilot; wants to understand the project while improving it; reports roughly 80 commits and work in progress on Change 17.
- Source inspected: public repository [Abitesh/Sneak-Peek](https://github.com/Abitesh/Sneak-Peek), branch `main`, commit `6837a7a5d1eaa2531c878f05bb4f873c23af3859`. Latest inspected commit subject: `CHANGE 16: MIGRATE PROJECT / MY FILES / PERSONAL KNOWLEDGE INTO THE NEW CONTEXT MODEL`.
- Inspection date: 2026-11-01. This was a targeted static review of architecture, package scripts, selected answer/retrieval/model paths, guidance, license, workflow, and tests. It was NOT an exhaustive audit.
- Local owner branch, HEAD, uncommitted Change 17 code, macOS version, CPU architecture, installed dependencies, and credentials were unavailable. Reconcile before implementation.
- No application dependencies were installed; no build, app, model request, runtime test, packaged launch, or latency benchmark was executed for this pack.
- The four supplied screenshots show ChatGPT settings/Project Sources, not the Sneak-Peek application UI. Do not invent app-UI findings from them. Obtain current app screenshots for FEAT-009.
- User requirements and the supplied `Changes-roadmap.rtf` define desired behavior; they do not prove implementation or test success.

## What the application is

The inspected manifest identifies a desktop AI meeting-notes assistant, still internally named `natively`, version 2.8.7. The owner wants a reliable Sneak-Peek assistant with transcription, grounded personal/project answers, configurable models, and fast responses.

Observed stack: Electron 43.1.0, React 19, TypeScript, Vite, Tailwind, SQLite (`better-sqlite3`, `sqlite-vec`), document parsing, local inference/model assets, cloud provider SDKs, and native desktop/audio dependencies. Package engines require Node >=22.6.0. Versions and requirements must be rechecked on the actual branch.

The repository guidance requires macOS AND Windows impact analysis. Owner's macOS environment is the primary hands-on verification target; other platforms must not be falsely reported as tested.

## Architecture in plain language

- **Renderer/UI:** `src/main.tsx`, `src/App.tsx`, `src/components/`; displays listening, chat, model choices, documents, and answer streams.
- **Desktop/main process:** `electron/main.ts`; owns Electron/native lifecycle and desktop services.
- **Safe bridge:** `electron/preload.ts` exposes approved APIs; `electron/ipcHandlers.ts` receives renderer requests and wires services. Follow the existing IPC contract instead of allowing arbitrary renderer file/process access.
- **Intelligence engine:** `electron/intelligence/engine/`; contains request contracts, conversation windowing, context planning, retrieval coordination, response/prompt assembly, and generation lifecycle.
- **Conversation/routing:** `electron/context-intelligence/`; contains question resolution, turn classification, policies, retrieval ports, observability, and compatibility orchestration.
- **Evidence:** `electron/intelligence/context-os/`; retains source scope/provenance and helps render scoped evidence.
- **Retrieval:** `electron/rag/`, especially `electron/rag/canonical/`; owns persistent documents/revisions/chunks/embeddings/indexing/search. Canonical retrieval should serve the engine, not independently decide an answer.
- **Personal/mode knowledge:** `electron/personalKnowledge/`, `electron/services/ModesManager.ts`, and retrieval ports; supply authorized profile/project/document evidence.
- **Providers:** `electron/llm/ProviderRouter.ts`, `electron/LLMHelper.ts`, provider modules; perform generation and cancellation under the engine's plan.
- **Audio/STT:** `electron/audio/`, native modules, and existing capture lifecycle. Intelligence consumes transcript data. Capture internals are protected during the intelligence migration.
- **Build/release:** `scripts/`, package.json, Electron Builder config, native-module assets, and `.github/workflows/`; development success does not prove an installable artifact works.

Target request flow:

```text
UI / authorized transcript / optional screen context
  -> preload -> IPC
  -> intelligence engine
  -> structured conversation + turn understanding
  -> context plan + permissions
  -> retrieval coordinator -> canonical RAG / other required sources
  -> evidence pack with scope, revisions, provenance
  -> response plan -> one final prompt
  -> provider router + generation lifecycle
  -> one answer stream -> UI
```

This is the TARGET, not a claim that every current surface follows it.

## Snapshot source links

Use these immutable links to check the observations against the inspected snapshot, then compare with the current local implementation:

- [Engine implementation](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/electron/intelligence/engine/NativelyIntelligenceEngine.ts), [retrieval coordinator](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/electron/intelligence/engine/RetrievalCoordinator.ts).
- [IPC wiring and answer-surface handlers](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/electron/ipcHandlers.ts), [RAG manager](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/electron/rag/RAGManager.ts).
- [Model selector](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/src/components/ModelSelectorWindow.tsx), [AI provider settings](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/src/components/settings/AIProvidersSettings.tsx).
- [Build Smoke workflow](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/.github/workflows/build-smoke.yml), [existing repository instructions](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/CLAUDE.md).

These links are reference evidence, not a promise that the owner local branch matches that commit. No proprietary source text is reproduced in this workpack; architecture descriptions are original summaries.

## Specific static observations

| Observation at inspected snapshot | Consequence |
|---|---|
| `createPrimaryManualNativelyEngine` in IPC wires project/My Files retrieval capabilities through `ragManager.search`. | Change 17 must inspect/adapt existing wiring, not create a second storage/retrieval system. |
| Meeting/live RAG IPC handlers use the new engine, but `rag:query-global` still calls `ragManager.queryGlobal`. | Change 18 appears partially migrated; trace actual remaining callers instead of rewriting already migrated meeting paths. |
| RAGManager still contains `queryMeeting`, `queryGlobal`, `buildRAGPrompt`, and `streamRagAnswer`. | Their existence is cleanup evidence, NOT proof each function is still active. Prove usage and replacement before deletion. |
| `CanonicalRagReadAdapter` cautions against treating lexical scores as hybrid/rerank parity. | Preserve score semantics when changing adapters. |
| Model selector already has allow-list filtering and credential/model subscriptions. | “Only four models” needs end-to-end reproduction, not blind removal of filters. |
| AI provider settings already maintain fast-response state and credential-dependent eligibility. | Diagnose state persistence and effective request routing; do not add another disconnected toggle. |
| `build:electron` uses esbuild transpilation. | Run an actual typecheck separately. |
| `test:intelligence` names intelligence root tests and context-intelligence tests, not the engine test directory explicitly. | Run engine tests explicitly and verify aggregate discovery; do not label the suite complete from its name. |

## Workpack installation — merge, do not overwrite

Proposed installed layout:

```text
AGENTS.md
ROADMAP.md                         # existing repository file: merge carefully
work-logs/
  PROJECT_OVERVIEW.md
  PROJECT_TREE.txt
  TASK_TRACKER.md
  CHANGE_LOG.md
  ERROR_LOG.md
  HANDOFF.md
```

1. Extract the download into a temporary folder OUTSIDE the live repository.
2. Open the actual existing repository in VS Code. Do not replace it with the inspected public clone or discard local changes.
3. Ask Copilot Agent to inspect existing guidance and worktree first, then propose a documentation-only merge. Existing root ROADMAP.md and CLAUDE.md require reconciliation. Preserve unrelated work and historical backlog; do not silently replace an existing file.
4. After approval, install/merge these eight files. Record the actual branch/commit/worktree state in the tracker and handoff. No app-source edits or dependency installs in this bootstrap task.
5. Verify instruction discovery in the selected VS Code agent harness. The official VS Code documentation supports root AGENTS.md for compatible Copilot/Codex harnesses; it also explains using References/Agent Customizations to verify discovery. Inline suggestions do not use these custom instructions in the same way. See [VS Code documentation](https://code.visualstudio.com/docs/agent-customization/custom-instructions).
6. Where the harness needs `.github/copilot-instructions.md`, use a small link to `../AGENTS.md` rather than a conflicting second rulebook; create this only if needed and approved. Attach AGENTS.md manually if discovery cannot be confirmed.
7. Keep these repository copies authoritative. ChatGPT uploads are snapshots; do not assume local-folder write access or automatic upload synchronization.

Suggested first prompt:

```text
Read the proposed AGENTS.md and work-logs files, and inspect the current
repository guidance, branch, HEAD, and uncommitted edits.

First propose a documentation-only merge of this workpack. Preserve my
existing ROADMAP.md content as historical backlog where relevant; do not
replace or revert my current Change 17 or chat/RAG edits. Do not install
packages or modify app code. Identify instruction conflicts before editing.

After I approve installation, update the tracking files yourself and verify
the saved files. Then show a small Change 17 continuation plan based on the
actual current code. Do not assume Changes 1–16 are verified.
```

## Running and verifying — inspect before execution

The following scripts were read from [the inspected package.json](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/package.json). They were NOT run. Installation executes extensive native rebuild/model-download hooks; get authorization and inspect the current lockfile/scripts before `npm ci` or `npm install`.

| Command | Purpose and caution |
|---|---|
| `npm run app:dev` / `npm start` | Starts the desktop development flow; not proof packaging works. |
| `npm run typecheck:electron` | Electron typecheck; distinct from transpilation. |
| `npm run typecheck:ts5` | Existing alternate frontend TypeScript check. |
| `npm run build` | Frontend/type build; clears `dist` and `dist-electron`. |
| `npm run build:electron` | Electron transpilation, not a typecheck. |
| `node --test "electron/intelligence/engine/__tests__/*.test.mjs"` | Explicit engine tests, AFTER building Electron; confirm current runner compatibility. |
| `npm run test:intelligence` | Observed aggregate; verify actual discovery, especially engine tests. |
| `npm run test:llm` | LLM-related tests; inspect mocks/live flags first. |
| `npm run test:lib`, `npm run test:scripts` | Targeted shared-library/script suites. |
| `npm run test:e2e` | Playwright tests; inspect required setup first. |
| `npm run test:ci` | Broad regression flow; not a latency or packaged-runtime certificate. |
| `npm run verify:packaged-local-assets` | Existing local-assets verification script. Source mode and packaged checks are distinct. |
| `npm run app:build` | Native/model-aware packaging pipeline; separate approved packaging task. |

Typical scoped order, AFTER prerequisites/authorization: typechecks → frontend build if needed → Electron build → focused engine/retrieval/provider tests → relevant runtime smoke test. If a later command clears output, rebuild it before dependent tests. Do not bypass failed tests by deleting them.

The observed `postinstall` runs patch-package, sharp rebuild, native Electron rebuild, model downloads, sqlite-vec/canvas preparation, plist patching, and architecture verification. Native compatibility depends on CPU architecture, Node/Electron ABI, local assets, and packaged paths; no single failure cause is established here.

## CI evidence, not a root-cause diagnosis

The latest retrieved Build Smoke run at this inspection was [40354373940](https://github.com/Abitesh/Sneak-Peek/actions/runs/40354373940) for the inspected commit. The API reported macOS and Windows entry-smoke jobs failed at `Verify packaged local fallback assets (source mode)` and `Run intelligence unit tests`; the weekly API smoke job succeeded. Job annotations also included a missing private-premium token/submodule warning. These facts do NOT establish that the warning caused those failed steps. Full failing output is still needed.

Track this as ERR-003/ERR-004 and a separate packaging/CI workstream, not an excuse to alter signing or native modules during Change 17. Recheck current runs before claiming the issue persists.

## Licensing and rebranding

The inspected [LICENSE](https://github.com/Abitesh/Sneak-Peek/blob/6837a7a5d1eaa2531c878f05bb4f873c23af3859/LICENSE) identifies a source-available personal-use license, not an open-source license, and imposes attribution/notice and rebranding conditions. The owner's contribution history does not by itself establish ownership of upstream rights. Preserve legal notices and licensing mechanisms. Treat the requested complete removal of Natively as permission-dependent FEAT-010, not a search-and-replace instruction. This is a project risk flag, not legal advice.

## Tree regeneration and privacy

PROJECT_TREE.txt is an observed, sanitized navigation snapshot, not the owner's live tree. Its generated sections describe the inspected public commit; the proposed workpack layout is separately labeled. Regenerate on the actual branch after installation and structural changes.

Use Git's tracked and non-ignored untracked path inventory, never file contents. Exclude `.git`, node_modules, generated outputs, caches, personal-files, user-data folders, private logs, credentials, `.env` files, model binaries, and local recordings. Collapse test directories if needed; state exclusions/depth and preserve metadata. Do not install a tree dependency merely for this.

Safe command to obtain candidate paths from the repository root:

```bash
git ls-files -co --exclude-standard -z
```

The output is only an input: sanitize/filter it before writing the tree. Do not expose private filenames or recursively walk ignored personal directories. Record branch, commit, whether dirty, generation time, and filters without asserting that the snapshot is current after code changes.

## Open decisions

- Current local branch/commit and actual Change 17 diff.
- Exact macOS version/CPU, enabled provider/model IDs, sanitized failure messages.
- Complete answer vs first useful token: the owner requested completion within six seconds. Retain that requirement; confirm output length and realistic benchmark conditions.
- One-second audio wording: default proposal is NO pre-roll/no old audio and no artificial one-second delay; optional <=1-second pre-roll requires explicit confirmation.
- Final product spelling/logo and legal permission for rebranding.
- App screenshots and supported PDF characteristics, including scanned documents/OCR expectations.
- Whether live assistance is permitted in each intended use. Use recordings/transcripts with consent; this plan is for authorized assistance, practice, and permitted interview workflows, not bypassing assessment rules.

## Local worktree update — 2026-11-04 (WORK-0020)

The preceding architecture review is a historical public-snapshot record and is not overwritten here. Current local application evidence is from branch `main` at `d53f1ac11f32769a35d3305a963915b1659fc0fd`, with pre-existing staged work preserved.

- Planned project knowledge now carries the engine-selected original file IDs and project-only scope into canonical lexical/vector retrieval; the compatibility fallback is constrained by the same scope. The structured-knowledge IPC path uses a planned-source read rather than starting the global planner again.
- Canonical reads remain disabled by default. `RAGManager` still retains legacy `queryMeeting`, `queryGlobal`, and `buildRAGPrompt`; a `rag:query-global` IPC caller remains active and is deferred to CHG-18. Do not remove these paths based solely on their age.
- WORK-0020 added type-filtered/source-ID-filtered canonical retrieval coverage and project capability tests. The one actual production legacy comparison in the current evidence is a synthetic meeting lexical comparison; it does not establish mode/personal, semantic/vector, or reranker parity.
- WORK-0020 typechecks, isolated Electron build, six-file focused Electron-ABI suite (70/70), and `test:intelligence` (2,076/0/9 TODO) passed. The full suite has 170 failures; identity comparison finds no new failing identity. Meeting/live RAG IPC source-regex failures assert an obsolete direct-handler shape; synthetic personal/profile grounding failures remain behavior failures with unresolved cause. Invalid/missing PDF fixtures do not establish parser behavior. See [TASK_TRACKER.md](./TASK_TRACKER.md), [CHANGE_LOG.md](./CHANGE_LOG.md), and [ERROR_LOG.md](./ERROR_LOG.md).
- Owner Mac desktop acceptance, actual mode/personal parity, valid synthetic résumé/PDF behavior, Windows checks, and end-to-end six-second completion latency remain unverified; CHG-18 is not yet safe to start. `PROJECT_TREE.txt` was not regenerated because it contains pre-existing staged owner changes.


## WORK-0091 implementation checkpoint (2026-11-21)

Profile Intelligence now includes Projects and Practice & Review. Projects add identity/alias/availability and source-association metadata; searchable notes/documents reuse personal_files and canonical RAG revisions. App-owned diagram copies are stored locally and processed only on explicit request. The importer reads bounded public GitHub sources without executing code. Anonymous live access returned 403 and private authenticated import is not implemented. Practice uses local question banks and SQLite drafts, optional feedback through the existing canonical chat pipeline, and deterministic exact-meeting review of transcripts/saved generation. Neither practice drafts nor idle project views start microphone capture or generation. These are implemented surfaces with scoped desktop evidence, not fully Verified V2 milestones. The owner stopped further improvements; HANDOFF.md owns the current continuation pointer.

WORK-0140 connects the native optional Cloud sandbox to stable and coordinated fixtures through the trusted main-process SDK. Explicit file and research transfers stay separate from default BYOK and local retrieval.
