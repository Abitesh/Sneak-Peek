# WORK-0100 / TASK-0012 — A1 conversation preparation optimization

Date: 2026-11-30. ERR-163. Status: implemented; focused synthetic verification passed; A1/V2-05 remains In progress. Baseline: owner-uploaded `Sneak-Peek(4).zip`, SHA-256 `8c750ff2112245fcebc34c2bbd4e720fa387c2f0e912ba3b4bbc2500dc3fc2ba`, associated with WORK-0099 / GitHub `044d8769` (not a full Git checkout).

## Diagnosis and retained changes

WORK-0095's real local model benchmark identifies model loading/prefill/decode as the dominant cost; understanding, planning, retrieval and assembly typically took milliseconds. WORK-0096's distinct 18-turn cohort had 5/18 strict review and 10.79 s median completion. Do not compare those different cohorts as an isolated regression. The original 90% quality and 2/3/6-second criteria remain unchanged.

- `electron/context-intelligence/question/conversation-state.ts`, `conversation-state-store.ts`, `question-resolver.ts`: narrow conversation referent snapshot instead of cloning stored turn bodies for understanding. Reverse bounded window scan preserves ordering, cutoff, finalized filtering, cloning and out-of-order timestamps. Count omitted stored turns without deep copying the entire state.
- `electron/intelligence/engine/TranscriptContext.ts`, `SneakPeekIntelligenceEngine.ts`: use the lightweight count and referents; avoid building a redundant stored window when pinned history is authoritative. Keep source permissions, actual history selection, plan, evidence, exact provider/model and cancellation semantics.
- `electron/intelligence/engine/PromptAssembler.ts`: suppress only the redundant current user turn in eligible manual-chat prompts with matching identity and exact trimmed wording. Preserve prior repetitions, rewritten questions, live/transcript/screen/retrieval/repair contexts and source authority. No blanket token cap, output truncation, evidence loss, additional provider calls or model change.
- New regression suite `electron/intelligence/engine/__tests__/A1PreparationPerformance.test.mjs` and reproducible provider-free benchmark `scripts/audit/benchmark-a1-preparation.mjs`.

## Matched measurements

Linux x64, Node v22.16.0, TypeScript 5.8.3; 40 warmups and 200 measured iterations for each compiled source tree, alternating baseline/candidate order. Synthetic histories, no actual provider dispatch, retrieval, renderer or audio. Benchmarked contracts (window, resolved question, plans, context and evidence IDs) match exactly for the exercised fixtures.

| Stored turns | Measurement (ms) | Baseline p50 | Candidate p50 | Baseline p95 | Candidate p95 | Baseline max | Candidate max |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 | Window | .091074 | .051606 | .166235 | .090023 | 1.858099 | .171684 |
| 20 | Engine preparation | .309947 | .160446 | .517814 | .273473 | 1.558979 | 1.707277 |
| 500 | Window | 1.170084 | .054690 | 1.639387 | .094229 | 3.821274 | .175759 |
| 500 | Engine preparation | 2.536750 | .178453 | 3.254958 | .285892 | 4.448678 | .690628 |

500-turn engine median preparation fell about 93.0%, approximately 14.2x faster on this fixture. The 20-turn engine maximum increased slightly. Main engine benchmark prompts were unchanged; a separate eligible assembly fixture fell from 865 to 754 UTF-8 bytes and from two to one exact current-question occurrence. Bytes are not model tokens. No inference speed or real factual-quality improvement is claimed.

## Verification

`npm ci --offline --ignore-scripts --no-audit --no-fund` in the disposable source copy failed ENOTCACHED (zwitch tarball); the local environment lacks the project's dependencies, Electron and Ollama. No packages/models downloaded, no paid/API calls, no owner profile accessed. Used the globally installed compiler to transpile the relevant source and dependencies into a disposable `dist-electron`:

```sh
tsc --noCheck --skipLibCheck --esModuleInterop --module commonjs --moduleResolution node --target ES2022 --rootDir . --outDir dist-electron electron/intelligence/engine/{PromptAssembler,TranscriptContext,SneakPeekIntelligenceEngine,GenerationController,RetrievalCoordinator,ResponsePlanner,SavedMeetingEvidence}.ts electron/context-intelligence/question/{conversation-state-store,question-resolver}.ts
node --test electron/intelligence/engine/__tests__/{SneakPeekIntelligenceEngine,GenerationController,PhaseOneContinuity,ContextPlanner,ResponsePlanner,AnswerQuality,RealWorldFollowupAndMeeting,TranscriptContext,PromptAssembler,PromptAssemblerResponsePlan,PhaseOneAdaptiveResponse,TurnUnderstanding,RetrievalCoordinator,GenerationLifecycle,A1PreparationPerformance}.test.mjs
```

Final result: **123 pass, 0 fail, 0 skip, 0 TODO**, including nine new tests. First focused 43 passed; initial expanded run had a missing compiled SavedMeetingEvidence module (transpilation scope), subsequently compiled and final expanded tests passed. This is not the complete Electron suite. Narrow strict typecheck of conversation-state, store, question-resolver and TranscriptContext passed (`tsc --strict --noEmit --skipLibCheck --target ES2022 --module commonjs --moduleResolution node` with those four source paths). No full project typecheck/build. Benchmark invoked with separately compiled original and candidate source roots. JSON benchmark and final TAP output supplied outside the repository in delivery evidence.

## Acceptance still open

No new model calls introduced; synthetic preparation ran without a provider. Actual application idle-call monitoring not repeated. Ready ~1 s, useful visible p95 <=2 s, complete short <=3 s, complete longer <=6 s, >=90% factual quality, real streaming, full regressions, macOS physical audio, Windows and hosted CI on this revision remain unverified. No target changed. Do not claim benchmark preparation milliseconds as answer latency. Next: run full suites and matched macOS local-model renderer cohorts under identical hardware, readiness, model and workload; measure real prompt tokens/prefill/decode, first useful and final visible frames, strict answer rubric. Optimize the dominant remaining stage from that evidence; do not cut evidence or silently alter the selected model.
