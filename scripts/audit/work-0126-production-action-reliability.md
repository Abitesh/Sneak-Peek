# WORK-0126 — Change 17 / Phase 5 first production stabilization checkpoint

## Baseline and owner evidence

Reconstructed from the supplied `Sneak-Peek-Baseline-eb1c54a7.zip` plus the exact WORK-0120 through WORK-0125 patches; no access to owner checkout/index. Owner WORK-0125 full log: builds/typecheck passed, 16 focused, 2,366 Intelligence + 9,129 Electron + 133 Projects & Practice + 394 library = 12,022 broad passes, zero failures/cancellations, 89 skips, 9 TODO. Screenshots show local coaching, adaptive question (2/4 saved answers), saved answer and actual provider feedback. No claim of all voice, scoring, execution, provider or project acceptance. User reported clicks/saves lacked clear acknowledgement.

## Changes and reasons

- Existing `PracticePanel` now uses `createPracticeActionController`, synchronous per-panel lease, current-operation guards, pressed/hover/focus states, reduced-motion behavior, pending text, existing Radix toast provider and safe action-specific notices. Green success only after successful IPC with matching returned saved answer (and nonempty persisted feedback for AI review); deletion must actually report true. Red error on rejection; neutral STOP acknowledgement when the pending request settles. No success inferred from a click, no raw provider failure text in notifications. STOP before save acknowledgement skips generation, STOP during generation uses existing sender cancellation, late UI delivery suppressed. Already committed feedback is not retroactively erased by STOP. On unmount stale results suppressed. Initial list loading disables conflicting actions. Local list updates preserve 100-session bound; no three-read refresh after confirmed create/save/delete. Reopen panel for fresh project/meeting list; source-authority checks still in main. No change to canonical prompt, model, provider permissions, request adapter or UI layout. Toast visuals require real desktop acceptance.
- `ElevenLabsStreamingSTT`: owner log exposed two channels opening the same `~/elevenlabs_debug.raw` on development prewarm. Removed implicit raw PCM file creation/write and first ten raw websocket-message logs; omit config, payload, close reason and raw error objects from adapter diagnostics. Fixed typed safe errors preserve authentication/quota/rate limit/timeout/general categories, with no provider text echoed. Original PCM sending and partial/final delivery remain intact in controlled socket fixtures. Existing owner debug file not deleted; other provider paths not audited here. No physical capture or API call performed.
- `.github/workflows/build-smoke.yml`: add missing required `npm run test:projects-practice` step to both existing matrix legs, with `!cancelled()`, no `continue-on-error`. No matrix reduction or change to existing Windows advisory. Fixed pre-existing `chg20-build-wiring` source test requiring sole named import: actual current code imports several helpers from the same validator. New check requires exact named validator from same module, actual invocation and existing export. No engine change.

## Results (controlled environment, not native Electron)

Node 22.16.0 / TS 5.8.3. Six actual renderer-callback cases (mock hooks/JSX, no DOM) failed before, passed after. Three actual adapter cases (VM-transpiled source, socket and filesystem spies) failed before, passed after. Single successful save: 1 write + 3 read IPCs before, 1 write + 0 read IPCs after. Duplicate clicks: 2 writes before, 1 after. Strict helper check, TS transpilation of actual modified component and adapter passed. Ordinary prompt 5/5 exact hash comparison (reused unchanged compiled engine, no engine changes).

| Selected group | Passed | Failed |
|---|---:|---:|
| Action state/renderer callbacks/CI guard | 15 | 0 |
| Audio privacy/adjacent teardown/redaction | 12 | 0 |
| Complete Projects & Practice (controlled SQLite bridge) | 133 | 0 |
| Selected intelligence/research/preparation | 160 | 0 |
| Meeting/post-call | 120 | 0 |
| Build wiring source tests | 2 | 0 |
| Total selected disjoint executions | 442 | 0 |

18 new tests: 15 renderer library and 3 Electron. Full isolated library attempt: 345 pass/1 fail/1 skip, missing `unified` prevents streaming markdown test file load; not a green full run. Script suite initial 101 pass/2 fail (stale import pin plus missing Playwright); after correction 102 pass/1 fail (missing Playwright), native build fails missing `esbuild`. No fake dependencies installed, no skipped test modifications. Test-only Node SQLite bridge and unavailable module guards included in evidence, not product dependencies. Native projected broad totals if otherwise unchanged: 2,366 + 9,132 + 133 + 409 = 12,040. Full native script suite expected 103 pass, separately counted. Do not report projection as measured.

## Open Phase 5 work

Owner current normal-profile startup log shows duplicate embedding initialization/probes and eventual Gemini selection, Hindsight ready after ~45 seconds, Calendar placeholder client ID, multiple prewarmed renderer windows and process RSS samples. Previous disposable Hindsight exit code 1 remains unresolved; readiness is not recall acceptance. RSS sums are not unique memory or leak measurements. No latency causality established. Next: reproduce startup work with disposable profile and matched provider/model inputs, distinguish cold/warm inference/prefill/decode/repair, fix only measured duplicated work, preserve exact selected model and evidence. Existing WORK-0119 quality and latency targets still missed. Finish actual installed Mac/Windows, database recovery, security/privacy/retention, physical speech, provider integrations, packaging, CI gates and licensing; do not mark A4–A6 complete. External integrations remain optional future opportunities; current sequencing retains Change 14 preparation, Change 15 action review, Change 16 practice. No UI redesign. No new dependencies, migrations, paid calls, commits/pushes or owner DB mutations.
