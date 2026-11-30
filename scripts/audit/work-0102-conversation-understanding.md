# WORK-0102 / TASK-0017 — 6.1 conversation understanding checkpoint

Date: 2026-11-30. Baseline: owner-uploaded `Sneak-Peek(4).zip` (WORK-0099, sampled against 044d8769) plus exact accepted WORK-0100 and WORK-0101 patches, applied in order. Owner confirms WORK-0101 committed and reports successful macOS builds/typecheck, 2,304 intelligence (9 TODO), 9,050 Electron (88 skips) and 46 Projects & Practice passes. No current owner Git checkout or new hosted run was inspected.

## Implementation

- `ProjectFileScope.ts`: stable project IDs and authorized descriptor matching, longest complete overlapping names, aliases, ambiguous exact/prefix names, explicit corrections, latest owning turn and completed same-source history, stable renamed identity (no same-name replacement), short component/referential questions, bounded tested multilingual patterns, preserve full retrieval question. A broad portfolio answer may supply a referent hint; it does not grant authority.
- `conversation-state-store.ts`: only finalized completed same-source exchanges advance derived referents.
- `ipcHandlers.ts`: pass ambiguity flag and persist stable focus hints at completed current manual/phone turn; ambiguous selection becomes empty scope. Actual IPC runtime is not tested in this environment.
- `types.ts`, `ContextTypes.ts`, `ContextPlanner.ts`: explicit ambiguity contract, original question routing, block planned evidence reads for ambiguity; preserve dedicated no-private and other surface contracts. Legacy fixtures lacking original question retain fallback.
- `PromptAssembler.ts`, `SneakPeekIntelligenceEngine.ts`, `AnswerValidation.ts`: no private-mode unfiltered derived referents; scoped ambiguity clarification (zero provider calls for recognized English cases, otherwise normal selected-model language-aware prompt without planned evidence reads); do not treat clarification as missing code. Empty/transport/artifact validation remains. No new classifier or verification model calls. No UI, schema, dependencies, provider selection or model assets changed.

ERR-166/167: synthetic regressions, not live production disclosures or observed personal project failures.

## Verification

Linux x64 Node v22.16.0, global TS 5.8.3. Project dependencies and Electron/macOS/native runtime absent. Relevant modules transpiled into disposable `dist-electron` with `tsc --noCheck --skipLibCheck --esModuleInterop --module commonjs --moduleResolution node --target ES2022 --rootDir . --outDir dist-electron` (module list in delivery README). Narrow strict `tsc --noEmit --strict --target ES2022 --skipLibCheck electron/intelligence/engine/ProjectFileScope.ts` passed. This is not a full project typecheck or production build.

- 31 selected engine/context test files: 338 pass, 0 fail, 0 skip, 0 TODO. Includes 21 new cases.
- New tests: 21 pass, 0 fail. Same test file against unmodified WORK-0101 compiled baseline: 1 pass, 20 fail. Selected regression and added coverage, not a general accuracy benchmark. Includes synthetic no-private canary in resolved question/prompt, exact project evidence and decoy rejection, overlapping names, corrections, cancellation/current-turn ownership, rename/revoke, clarification, query preservation and multilingual examples.
- Earlier partial runs: 81/82 (missing compiled memory dependency); 118/119 (legacy fixture lacks original question, fallback corrected); 286/288 (missing compiled legacy modules); extra 52/52. Recompiled and ran combined final 338/338. No test requirements weakened. Final and baseline logs included in delivery.
- Controlled retrieval/generation ports, not live inference. Zero actual model API calls in verification. No model latency or factual-quality improvement claimed.

## Remaining acceptance

Full Mac builds/typecheck and all required regression suites, actual manual/phone/live speech IPC and renderer, no-private and current permission boundary end-to-end, long sessions/compaction, broader language and ambiguous-entity coverage, and matched real-model benchmarks. No universal multilingual support or guarantee of natural clarification quality. Multiple separately named projects currently require clarification for scoped single-project follow-up, not automatic cross-project comparison. English deterministic clarification is limited to recognized patterns; other languages depend on the selected model. Current authorization remains final authority. A1, 6.8 and 6.1 remain in progress; no ≥90% quality or latency acceptance claimed. Owner applies patch and runs Mac checks. No commit/push/release.
