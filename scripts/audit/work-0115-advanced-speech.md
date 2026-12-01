# WORK-0115 / TASK-0007 / ERR-192 — Live speech and Auto Answer

## Production path

The native microphone and system-audio capture feed their own recognizers. Manual Listen owns its private recognizers and leading transcript. Meeting callbacks already reject detached recognizers, permit a bounded final drain and feed SessionTracker, live RAG and the renderer. Native VAD, provider endpoint events and the quiet window supply separate endpoint hints. Auto Answer automatically evaluates candidates only while enabled and uses the established suggestion path into the canonical Intelligence Engine.

The same accepted meeting event now carries one receipt timestamp, channel, final flag and optional provider speaker ID across the live consumers. The final-event filter keeps up to 12 recent identities, collapses verbatim same-channel repeats within 1,500 ms, and suppresses a matching mic copy of a preceding remote final only for six or more words. Short acknowledgements, nonverbatim overlap and distinct diarization labels survive. Unknown speakers stay unknown. The original admitted text is retained.

A partial word cut or definitively unfinished connector can hold across a provider endpoint until completion. STOP and disabling Auto Answer invalidate the judge, pending candidate and parked dispatch. An old verdict cannot be restored after cancellation. The speech judge uses the exact currently selected transcript-authorized transport and forwards an abort signal. It uses speech turns only, so earlier assistant content cannot be fed back as speech. Classification failure retains the conservative existing fallback. The automatic answer uses the existing answer ownership and cancellation mechanisms.

## Evidence

On the original compiled code the added fake-clock cases failed 3/3. The duplicate produced two judge calls, the unfinished clause produced one judge call and STOP had no pending-detector operation. The corrected cases gave one call for the duplicate, zero before the continuation and zero dispatches from both the cancelled judge and cancelled parked answer. A subsequent independent question could dispatch. Selected speech, routing and lifecycle tests passed 98/98 on macOS 26.4.1 arm64, including exact selected-model routing, cloud transcript denial and the overlap filter. Logs are under `/tmp/sneak-p3-UF5JNx`.

In isolated native Electron, installed Moonshine Base transcribed the injected known English phrase with correct final text. One run logged 1,378 ms to first partial. This is one worker fixture and does not establish WER, physical capture reliability, acoustic diarization or useful answer paint latency. No paid provider was called.

## Remaining acceptance

Physical microphone, system audio, permissions, device switches, sleep/wake, overlapping speakers and Bluetooth tests remain open. The overlap filter uses verbatim recognized text and does not substitute for waveform echo cancellation or verified multi-speaker diarization. Transcript timestamps represent receipt order. Technical vocabulary and context-hint integration still need explicit prepared-session input and production verification. The speech provider factory still contains a legacy unconfigured Google substitution to address in the provider checkpoint. Distinguish that audio-provider boundary from the repaired text judge. Longer candidate timing and measured real-model precision/recall remain open.

Full native checkpoint passed. Renderer and Electron builds and Electron typecheck passed. Intelligence passed 2,351 with 9 TODO. Electron passed 9,079 with 88 skips. Projects & Practice passed 119. All suites had zero failures.
