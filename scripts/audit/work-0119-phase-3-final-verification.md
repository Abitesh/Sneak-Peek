# WORK-0119 — Phase 3 recovery and final verification

## Recovered state

The owner had staged 58 files on `0cb73a94` with 2,105 insertions and 249 deletions. The working tree initially matched that index. The recovered staged-patch SHA-256 was `967d41149adf6fe2307dd7777cf057ba883167933810abe30072367fbf7f6a5e`. WORK-0114 through WORK-0118 reports, completed native suite logs and the original real-model outputs were present. Additional changes from this checkpoint stay unstaged. WORK-0114's deletion guard and ownership tests still exercise the original canonical storage boundary.

## Requirement status

| Scope | Implemented and exercised | Partial or externally blocked |
| --- | --- | --- |
| WORK-0114 / A3 deletion | Actual hard-delete call sites and explicit project ownership assertions. Native broad and targeted checks passed. | Physical storage forensics and private repository acceptance remain separate. |
| WORK-0115 / 6.4 speech | Separate channel attribution, exact recent final deduplication and conservative echo suppression, endpoint hints, unfinished-question handling, exact transcript-authorized judge, pending/queued cancellation and session-generation guards. Installed Moonshine Base recognized the injected WAV with a 1,378 ms first partial in the recovered run. | Vocabulary hints are limited to compatible local Whisper initialization. Physical mic/system capture, audio-device recovery, Bluetooth, simultaneous talk, acoustic isolation, background noise, WER and speech-to-answer p95 remain open. |
| WORK-0116 / V2-04 provider | Exact selected binding, verified precommit fallback opt-in, separate quota/rate/capability reasons, bounded same-binding cancellable retry, no fallback after commitment, and degraded/ready status through the existing registry. Real loopback Ollama verified actual outbound binding. | Capability discovery still relies on some reported/estimated capabilities. Full provider/endpoint/account operational metrics, cold and warm coverage across models, paid accounts and real vision remain open. |
| WORK-0117 / V2-02 and 6.6 preparation | Optional role/company/job text, language and preference snapshot, local save/relaunch/start/end, exact project and document revisions, mode reference versioning, stale rejection, no automatic recording or research. | Settings are inherited from their current workspaces. Physical prepared speech, attached live Calendar, provider probes, bounded research/preparation jobs, and prepared-versus-unprepared retrieval-heavy timing remain open. |
| WORK-0118 / 6.7 memory | Local opt-in, limited recall, revisions and expiry, correction, individual deletion and clear, cross-launch persistence and source revocation. Controlled external tests cover consent and pending abort, cutoff and optional provider outage. | Local notes support explicit recall. Live automatic memory and participant relationship extraction remain partial or absent. Configured Hindsight service and server-side erasure require separate acceptance. |
| Integrated Phase 3 | Controlled test covers speech deduplication, one question dispatch, exact local binding, STOP during retry, changed prepared document, revoked project and new session. Native desktop tests cover preparation without capture and local saved-memory lifecycle. | A single physical meeting exercising every stage and meeting V2-05 service targets remains open. |

## Corrections in this checkpoint

- Prepared mode references were read from the current mode inventory without a persisted revision grant. Drafts now hold hashes of selected mode references, older opted-in drafts require a resave, and requests exclude files added, altered or removed since preparation. Mode deletion also uses the existing source-change epoch, so canonical generation can stop a pending stream. Shared document IDs no longer broaden the prepared project set, and personal documents must be ready to count toward preparation.
- The Skills inspection dialog escaped the legacy Settings accent scope through a Radix portal. Its overlay and content now inherit the parent theme explicitly. The desktop workspace supplies its existing default theme. The source guard discovers Settings components from disk, verifies the deliberately scoped Skills portal, and verifies that My Files dialogs stay inline. The recovered baseline had two failures. Current focused renderer results are recorded below.
- The staged memory contract contained an extra trailing blank line. The working copy removes it while preserving the staged file exactly.

## Verification commands and evidence

```sh
npm run build && npm run build:electron && npm run typecheck:electron && npm run test:intelligence && CI=true npm test && npm run test:projects-practice
npm run test:lib
npm run verify:packaged-local-assets
```

The temporary checkpoint runner uses distinct application storage per checkpoint. Exact logs are under `/tmp/sneak-p3-UF5JNx`. Electron regression includes native audio tests, user storage and provider transport fixtures. The separately recovered 98 speech, 118 provider, 23 preparation and 24 memory-focused passes overlap the broad counts. Two new preparation checks failed against the staged implementation and passed after the correction. Retained-memory controls were exercised through the actual desktop renderer and main process with outbound network blocked. Packaged assets were checked in source mode.

### Final automated and native results

| Check | Result |
| --- | --- |
| Production renderer build, Electron build, Electron typecheck | Passed |
| Intelligence | 2,361 passed, 9 TODO, 0 failures |
| Electron | 9,085 passed, 88 skips, 0 failures |
| Projects & Practice | 119 passed, 0 failures |
| Total, three broad suites | 11,565 passed, 0 failures, 0 cancellations |
| Focused native regressions | 134 passed |
| Renderer library | 394 passed, 1 skip, 0 failures. |
| Related renderer source tests | 57 passed, 0 failures. Recovered before/after Phase 3 run had 53/54 passes and the same two failures. |
| macOS prepared session | Saved, started and ended a draft in Ambient Chat. No capture. |
| macOS saved memory | Opt-in, save, explicit recall, relaunch, correction and clear passed. |
| Native audio | Recovered actual Moonshine WAV injection and current automated audio regressions passed. Physical acceptance pending. |

The first resumed renderer build located the shared theme constant in a helper without workspace scope. The final build passed after moving it to the Settings component. Its only size warning was the existing large renderer bundle. The current broad intelligence suite measured SQLite recall at 2.27 ms for the 100-turn case and 3.02 ms for the 500-turn case. The context stayed capped at 12 recent turns, four recall results and 200 retained notes. These single controlled samples are not user-facing latency measurements.

## Matched local Ollama verification

The recovered unseeded macOS runs had three complete answers per build and confirmed the selected `ollama / llama3.2:3b` binding. The resumed run reused the production renderer and IPC with the previously installed model, a loopback-only service, a distinct disposable profile per build, a fixed sampling seed of 42, and a prewarm attempt per run. No new model was downloaded. The baseline is the pre-Phase-3 owner tree. All four outbound payload hashes, model IDs, prompt token counts and all three final answers matched across the two builds. Each scripted answer was present in the renderer. The workload is three synthetic general-CS turns with no retrieval or private context.

| Prompt | First provider token before → after | First useful paint before → after | Final paint before → after | Input tokens / context |
| --- | --- | --- | --- | --- |
| Define a bounded queue | 6.22 → 5.29 s | 8.21 → 7.06 s | 8.82 → 8.19 s | 557 / 4,096 |
| Does full capacity remove the oldest item? | 22.27 → 19.38 s | 23.51 → 22.32 s | 27.60 → 27.37 s | 1,978, then 2,098 for the repair / 8,192 |
| Compare rejecting versus blocking, with an example | 5.52 → 8.43 s | 8.22 → 11.07 s | 20.38 → 24.23 s | 642 / 4,096 |

First useful paint was reviewed from the actual visible prefixes for a substantive technical statement. The first character, incomplete answer opening and GIST marker do not count. The candidate median was 11.07 s to first useful paint and 24.23 s to final paint. Background scheduling and runtime context changes limit performance attribution. No speed gain is claimed. Native engine planning and prompt preparation stayed in the millisecond range and the three turns made zero RAG calls. The follow-up's 8,192-token context allocation reloaded the runner for 3.40 s and its first payload spent 15.95 s in prefill. The longer answer spent 13.58 s decoding 190 tokens. These are the measured bottlenecks. Retrieval-heavy and speech-to-paint workloads require separate measurements.

Strict correctness and completeness was 1/3 in both builds. The definition was correct. The follow-up correctly said removal is not automatic, then overstated that removal always needs an explicit operation. The last answer omitted the requested reject-versus-block comparison and gave an inconsistent example. There were zero empty or failed question responses. The seeded before/after quality was identical. This sample missed the first-useful, short, long and quality targets, and is too small to certify a production percentile. Follow-up intent/prompt sizing and repair cost are the next V2-05 investigation.

The seeded answers and renderer timing were written before teardown. The baseline's optional screenshot step stalled and the candidate's initial STOP probe expected a completion event that STOP deliberately suppresses. Both desktop harnesses were closed after recovering all three answer records. This is separate from the full automated chain. The corrected STOP probe passed. After three tokens, the renderer sent STOP through the preload bridge, the real Ollama HTTP request aborted, and the following 600 ms produced zero additional tokens or completion callbacks.

## Owner-side acceptance

1. On the Mac, launch Sneak-Peek with `npm start` in a disposable OS account or test profile. Use a synthetic practice call and confirm audio capture is authorized by all participants. Grant microphone and system-audio permissions. Record the selected speech provider, answer provider/model, device names and languages.
2. Upload one synthetic source, select it in Prepare session, save the draft and relaunch. Confirm saving leaves capture inactive. Start explicitly. Ask one known project question on system audio, repeat it once immediately, then ask a distinct follow-up. Verify channel labels, one answer per question and current citations. Repeat after editing a selected mode file, after editing a selected document, and after revoking a project.
3. Read a fixed reference passage with technical terms into the microphone. Repeat with overlapping remote speech and background noise. Switch wired/Bluetooth devices during the synthetic call, disconnect and reconnect the headset, and test macOS permissions denied and restored. Record recognition errors, dropouts and timestamped first useful paint.
4. Use STOP once before first visible text and once during streaming. End the session and start a fresh one while an old response is pending. Confirm neither delayed text nor old memory can enter the new session. Enable a saved note, correct it after relaunch, then delete it and confirm explicit recall returns no old value.
5. For paid-provider acceptance, use an explicitly approved disposable account and a small synthetic workload. Check the provider and model shown on each answer, then exercise quota, rate limits, missing credentials and unsupported vision where safely reproducible. Configure Hindsight only with explicit approval, revoke its processing permission with synthetic work pending, and confirm local recall exclusion and remote erasure separately.

## Repository state

The staged patch still has the original SHA-256 and remains the owner’s 58-file set. Both working-tree whitespace checks passed. The staged-only check still reports the original trailing blank line in `RetainedMemoryTypes.ts`. The unstaged correction fixes the combined tree. Exact Git output is in `/tmp/sneak-p3-UF5JNx/0119-final-git.txt`.
