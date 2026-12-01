# WORK-0118 — Saved memory and Phase 3 integration

6.7 / TASK-0017 / ERR-195. The existing memory architecture has three active responsibilities. ConversationMemoryService is a facade over the bounded conversation state. SessionTracker and LiveTranscriptBrain own current-session speech. MeetingMemoryService and CrossMeetingRecall derive or read saved meeting history. LongTermMemoryService is the optional durable provider facade. Hindsight keeps meeting source IDs and local summary revisions, but there was no way to manage personally confirmed local memory. Existing Context OS recall, provenance, deadlines and the SQLite meeting store remain in use.

## Implemented

- Intelligence settings can enable saved memory, add an explicitly confirmed fact, preference, project reference, meeting decision or open task, and edit, delete or clear records. Memory defaults off. Its bounded notes are stored in the existing SQLite database. Records carry an ID, source binding, revision, timestamps and 30/90/365-day expiry. Corrections replace the active revision without keeping a stale claim available. A genuine historical migration can be saved as a distinct dated topic. Assistant answers and generic turns are never admitted automatically.
- The canonical chat engine handles an explicit recall request with a bounded local lexical lookup. A project request requires the exact project label, matching current authorized revision and prepared scope where applicable. Saved-meeting chat can recall notes from that meeting only. Local recall returns at most four records and stays out of provider prompts, rolling assistant context and phone mirroring. Coding/DSA and CS Fundamentals cannot read saved notes.
- Hindsight processing requires explicit consent and the existing transcript/summary data policies. Turning it off aborts active and pending work. Clear deletes local notes and sets a durable cutoff for older Hindsight entries. Local authorization checks reject changed or deleted summaries and expired meetings. This does not claim deletion of server copies or cancellation of remote jobs that had already been accepted.
- Session preparation and memory now share source revocation checks. The cross-feature test chains speech final deduplication, one stable Auto Answer dispatch, an exact selected model, cancelled retry, changed document, revoked project and a new session.

## Verification

| Check | Actual result |
| --- | --- |
| Prior focused memory, conversation and readiness baseline | 44 passed |
| New focused saved memory, cross-feature and Hindsight checks | 24 passed |
| macOS renderer build, Electron build, Electron typecheck | Passed |
| Intelligence | 2,361 passed, 9 TODO, 0 failed |
| Electron | 9,083 passed, 88 skipped, 0 failed |
| Projects & Practice | 119 passed, 0 failed |
| Relevant renderer source checks | 54 passed, two failures reproduced before the changes |
| Packaged local-asset source preflight | Passed |
| Disposable macOS Electron | Opt-in, save, recall in real chat, relaunch, correction and clear passed |

Exact checkpoint command:

```sh
npm run build && npm run build:electron && npm run typecheck:electron && npm run test:intelligence && CI=true npm test && npm run test:projects-practice
```

The first full intelligence attempt exposed a fixture calling a nonexistent speech teardown method and two isolated source-evaluation fixtures without the import binding for the new optional memory route. The test now uses `onMeetingStop`, the production hook lazily loads the optional memory service when used, and all three pass. The renderer failures both predate Phase 3: the Skills dialog portal and the pre-existing incomplete inventory of Settings files. The new Saved memory section passed the portal guard.

The controlled 100- and 500-turn scenario retained 12 recent turns, at most four recalled entries and 200 durable records. A matched run of `scripts/audit/benchmark-a1-preparation.mjs` compared the unchanged conversation path from the input tree and the Phase 3 candidate over 200 iterations per case. With 20 turns, engine CPU preparation p50/p95 was 0.175/0.544 → 0.182/0.445 ms. With 500 turns it was 0.082/0.396 → 0.083/0.416 ms. Prompt bytes remained identical at 2,193 and 2,195, respectively. The benchmark does not establish inference, retrieval-heavy, audio or rendering latency.

## Acceptance still open

Physical macOS microphone and system-audio capture, headset/device changes, connected Calendar, paid providers and configured Hindsight were not exercised. Real remote erasure, retention while a remote extraction continues, and production knowledge recall quality require the owner's approved service and test data. Saved notes are explicit recall only. Automatic extraction of user-confirmed facts, participant relationship memory, live speech-driven recall and a full production workload remain open. The focused benchmark and development Electron runs do not certify macOS installer signing or Windows.

For physical acceptance run `npm start` on macOS. Use a disposable profile and a synthetic meeting. Prepare one project and one supporting document, start capture explicitly, speak overlapping questions on two channels, switch input or headset, use STOP before a retry, and confirm the prior meeting cannot update the new session. Repeat with microphone permission denied and then granted. For connected-calendar and authorized external-provider coverage, use a disposable account and synthetic meeting, confirm the selected model and scope, then change the source or revoke memory consent before retry. Clear should hide older remote results even after re-enabling consent. Confirm remote deletion separately in the provider.
