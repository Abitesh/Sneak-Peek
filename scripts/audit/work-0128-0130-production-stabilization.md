# WORK-0128–0130 — Change 17 production stabilization

Date: 2026-12-01. Status: In progress. TASK-0020; ERR-211/212/213. Native macOS development evidence only.

## Recovery and preserved work

Initial checkout: main at d6723f87 with 24 staged WORK-0127 files and no unstaged changes. Index snapshot `owner-staged.patch` SHA-256 `ac1ae57e3e9dbaa2644a82c92c9b06f3d17d516a02d37258731e9f1602e8ba92`. Fresh native Electron suite passed 9,137/9,225, 88 skips, zero failures/cancellations/TODO. The historical missing-module failure was not reproduced in that untouched run.

The owner subsequently committed prior work as fecf1be1 and 2702f23a. These commits were observed, not created by the agent. Continue from 2702f23a; no reset, restaging, commit or push performed by this execution.

## WORK-0128 — build ownership

Reproduced a real independent hazard: renderer `build` called shared `clean`, deleting `dist-electron` while consumers could still need it. Disposable sentinel check failed ENOENT before correction and passes after `clean:renderer` ownership separation. Explicit full `clean` remains available. `verify:production` runs build, Electron build, typecheck and suites serially, writes per-stage logs/results, owns a per-repository lock, stops on error, uses disposable user data. Four behavioral tests pass. This demonstrates the hazard, not the historical cause of the original WORK-0127 run. Raw build/clean commands outside the verifier are not mutually locked; keep other builds stopped during verification.

## WORK-0129 — Windows portability

Inspected GitHub Build Smoke run 46650627364 / Windows job 142653516869. Corrected drive-letter dynamic imports with pathToFileURL, file URL conversion with fileURLToPath, portable credential write/read-failure fixtures, and platform restriction on the existing pinned tokenizer restore. Assertions, denied writes, ownership and cleanup retained. The staged SQLite reopened-handle teardown fix remains intact. 94 targeted checks passed on macOS; not a native Windows claim. No remote CI rerun or push. Windows advisory and required jobs remain pending on a future authorized push.

## WORK-0130 — idle requests and privileged navigation

`prewarmPromptCache` previously sent a throwaway cloud message or created a charged cache from a startup caller. Now only content-free, exact-selected, installed, loopback Ollama readiness remains. Ordinary request caching is unchanged; no synthetic cloud generation at idle. Behavioral prewarm tests pass. One obsolete source assertion expected the removed cloud prewarm and was updated to assert local-only readiness; no test was disabled.

Launcher Chromium web security stays enabled in development. Privileged application renderer navigation/redirects are restricted to its exact entrypoint, popups/webviews denied. Public page-capture navigation remains separate. New Local AI control IPC independently validates visible application main-frame ownership. Existing IPC surface has not received a comprehensive new security audit.

## Remaining Change 17 acceptance

| Checkpoint | Actual status |
|---|---|
| 17.1 UI/privacy/CI | Targeted fixes and native regression evidence; Windows CI/installed GUI pending. |
| 17.2 AI speed/quality | Zero idle cloud calls fixed; new local candidate fails quality. No universal 2/3/6-second pass. |
| 17.3 startup/resources | Existing embedding dedup preserved. Disposable app logs show multiple prewarmed windows; no matched battery/thermal acceptance. Hindsight companion launch is denied by the test profile, not evidence of production health. |
| 17.4 database/recovery | Existing SQLite tests run with disposable data; no owner DB modified. Full power-loss/recovery acceptance not repeated. |
| 17.5 security/credentials | Targeted navigation/IPC/API controls and tests; independent broad audit pending. |
| 17.6 physical speech | Pending owner/hardware testing; synthetic tests are not physical reliability. |
| 17.7 desktop acceptance | Actual dev app controls/model/API exercised; Computer Use helper unavailable. Broader workflows remain open. |
| 17.8 installed macOS/Windows | Not verified; no installer/release/signing changes. |
| 17.9 maintenance/licensing | Upstream model/runtime provenance and local setup/security documentation added; no legal/commercial clearance implied. |
| 17.10 integrated production | Not Verified. See final acceptance report for exact run results and failures. |

Evidence: `/Users/abitesh/Downloads/sneak-peek-change17-evidence` and `/Users/abitesh/Downloads/Sneak-Peek-Final-Development`. Raw logs are local, not committed. All failed attempts retained.
