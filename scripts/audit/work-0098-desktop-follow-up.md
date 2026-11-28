# WORK-0098 / TASK-0019 — UI 2.0 follow-up

November 29, 2026. Baseline `ca6ad3d8`. Changes are local and unstaged. Related records are ERR-160 and ERR-161. V2-03 remains In progress at milestone scope.

## Implemented

- Home uses SNEAK PEEK, the existing eye artwork at the reference size and position, and the larger START SESSION treatment. The brand goes home and shows Sneak-Peek on hover. Dock tips follow the pointer. Back and forward sit below the native window controls on macOS and restore visited workspaces, subsections and saved sessions.
- Saved-session heading, tabs and content have adjusted spacing and the bottom composer has its own space. Confirmation, preview, chat and rating states share desktop colors. Completed chats render list formatting, including a literal bullet from the model. Media controls and the active live overlay are outside these changes.
- My Files accepts the palette query, searches filenames and indexed contents locally, and uses the existing file preview, retry and delete operations. Meeting-notes search merges saved metadata hits and literal transcript segment hits. Search results show one excerpt per matched session. Common SQLite case-insensitive matching covers ASCII and exact matching covers other characters. Phrases spanning separate transcript segments are outside this query.
- Modes preserves drafts through navigation and offers Do not save, 7 days, 30 days and Keep indefinitely as explicit session-retention choices. Auto Answer and retention write together before publishing state. Other preferences retain their existing stores. Save validates selections, attempts to restore already-written values if a later write fails and reports any restore failure. Session presentation stays pinned to an in-flight answer. The desktop removes the blank custom-mode manager link and the About notice panel. License files remain.
- Preview and canonical prompt share targets. Script + bullets calls for a 19–22/25–36/40+ word opening and 1/2/3 bullets. Bullets-only calls for 2/4/6. The default behavioral script is 40/65/85 words in Short/Balanced/Long. Other illustrations target the same lengths. Models receive these as generation guidance alongside source rules, explicit requests and complete coding requirements.

## macOS and model evidence

An actual macOS 26.4.1 arm64 Electron launch used a disposable profile, synthetic meeting and synthetic document. The display constrained the reference-size capture to a 1,350 × 900 content window. At that size the logo was 78 × 78 at x19.7/y91 and the button was 249.75 × 61 at y102. The app was also captured at 800 × 600. One-run dock-to-paint observations are logged individually and are not a before/after benchmark.

The smoke checked the dock hover after leaving a selected button, logo hover and click, back/forward, palette focus, all three saved-session tabs, meeting chat and model-picker bounds, transcript-only search, document-content-only search, preview and the remove confirmation. It verified draft isolation, Reset, the save toast and absence of the removed notices. Relaunch confirmed the selected format, Auto Answer and seven-day retention in a second process.

My Files uploaded and extracted the synthetic file, then reported Ready with one indexed chunk. The installed Ollama nomic-embed-text model produced actual embeddings. The existing personal-file retrieval adapter returned the requested scoped content with semantic score 0.80547, and the same query with a different authorized ID returned no results. A more distant paraphrase returned no admitted hit in an earlier run. No readiness guard was bypassed.

A local llama3.2:3b standalone chat tested the saved Short Script + bullets preference. A cold attempt hit Ollama runner errors before a useful result. A warm run rendered a 19-word opening and one literal bullet in 8.823 s, which exposed the display normalization gap. A repeat rendered a 21-word opening and one actual list item in 3.760 s. These are individual functional checks and do not establish A1 latency, factual quality or provider-wide compliance.

## CI and regressions

The [failed GitHub macOS Build Smoke job](https://github.com/Abitesh/Sneak-Peek/actions/runs/46183392084/job/141097798876) failed at `npm test`. Three historic answer-relevance fixtures contained undocumented candidate work that the later answer validation rejected. Their substantive, synthetic answer is now nonpersonal. The original question shape retains the spoken relevance-repair path. The Ollama prewarm assertion now requires the existing 4096-token context in addition to its selected model, empty messages, keep-alive and request boundary. An intermediate run exposed a question fixture that bypassed the spoken gate and a stale settings assertion. Both were corrected. No CI checks or admission checks were disabled.

| Check | Final local result |
| --- | --- |
| `npm test` on macOS | 9,072 passed, 0 failed, 67 skipped |
| Intelligence suites against compiled Electron | 2,279 passed, 0 failed, 9 TODO |
| Focused macOS regression set | 42 passed, 0 failed |
| Projects, Practice and Person 1 | 46 passed, 0 failed |
| Focused renderer contracts | 25 passed, 0 failed |
| Library and scripts | Library 394 passed, 0 failed, 1 skipped. Scripts 103 passed. |
| Builds and types | Renderer and Electron builds, TS5 renderer/Electron, TS7 renderer/Electron and premium typechecks passed. Existing Vite bundle-size warning remains. |

Two older Review and two model-picker source assertions used the retired display numeral or picker files. The revised checks exercise the actual rating selection, compact layout, shared provider registry and credential check. Hosted CI for this revision, Windows, packaged installers, physical capture and actual feedback submission remain unverified. The active overlay and wider roadmap performance criteria retain their prior status.

## Changed file inventory and local evidence

- `ROADMAP.md`
- `chatgpt-work/CHANGE_LOG.md`
- `chatgpt-work/ERROR_LOG.md`
- `chatgpt-work/HANDOFF.md`
- `chatgpt-work/PROJECT_OVERVIEW.md`
- `chatgpt-work/TASK_TRACKER.md`
- `chatgpt-work/UI-2.0-CHECKLIST.md`
- `electron/db/DatabaseManager.ts`
- `electron/intelligence/engine/PromptAssembler.ts`
- `electron/ipcHandlers.ts`
- `electron/main.ts`
- `electron/personalKnowledge/person1Ipc.ts`
- `electron/preload.ts`
- `electron/services/CredentialsManager.ts`
- `electron/services/SettingsManager.ts`
- `electron/services/__tests__/IntelligenceEngineAnswerRelevance.test.mjs`
- `electron/services/__tests__/PrewarmPromptCache.test.mjs`
- `electron/services/__tests__/RefusedSettingWriteReported2026_08_21.test.mjs`
- `electron/services/__tests__/SavedTranscriptSearch.test.mjs`
- `electron/services/__tests__/SettingsDegradedStoreMutators2026_08_22.test.mjs`
- `electron/session/SessionPreferences.ts`
- `scripts/audit/work-0098-desktop-follow-up.md`
- `src/App.tsx`
- `src/components/AboutSection.tsx`
- `src/components/GlobalChatOverlay.tsx`
- `src/components/Launcher.tsx`
- `src/components/MeetingChatOverlay.tsx`
- `src/components/MeetingDetails.tsx`
- `src/components/ProfileIntelligenceSettings.tsx`
- `src/components/ReviewModal.css`
- `src/components/SessionControlsPage.tsx`
- `src/components/SettingsOverlay.tsx`
- `src/components/__tests__/ModelPickerProviderMarkCoverage.test.mjs`
- `src/components/__tests__/ReviewModalCinematicContract.test.mjs`
- `src/components/desktop/CommandPalette.tsx`
- `src/components/desktop/DesktopShell.tsx`
- `src/components/desktop/SessionHistory.tsx`
- `src/components/desktop/desktop.css`
- `src/components/desktop/useDesktopHistory.ts`
- `src/components/settings/MyFilesPanel.tsx`
- `src/lib/__tests__/displayMarkup.test.mjs`
- `src/lib/__tests__/sessionAnswerPreview.test.mjs`
- `src/lib/displayMarkup.ts`
- `src/lib/sessionAnswerPreview.ts`
- `src/types/electron.d.ts`

Screenshots, desktop check summaries, the local answer sample and test logs are in `/Users/abitesh/Downloads/sneak-peek-work-0098`. No staging, commit or push was performed. The next hosted check is a new Build Smoke run against this revision once published.
