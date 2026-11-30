# WORK-0099 / TASK-0019 — Sneak-Peek desktop UI 3.0

November 30, 2026. Baseline `e00f1e7e`. Related error record ERR-162. V2-03 remains **In progress**.

## Implemented

| Reference | Production result |
| --- | --- |
| Navy palette and settings density | Shared surface, hover, action, border and text tokens. Larger interaction rows, themed controls and active navigation. Portaled menus share the workspace colors and desktop reduced-motion preference. |
| Home and Sessions | Dedicated wide Start Session artwork derived from the supplied logo. Pending, failure and resume states use the existing launcher and capture paths. Recent and saved sessions have full-row hover, stored date and duration, a portaled action menu, filters and sorting. History retains the 50-record fetch batches and renders more rows on request. |
| Global search | Grouped quick actions, sessions, documents and settings. Title and local content hits show the matched text. Keyboard navigation and focus restoration use the current launcher binding. Typing uses local metadata and keyword lookup. An explicit Ask AI action starts generation. |
| Saved sessions | Summary explains the three-entry prerequisite with the real transcript count. Transcript supports text search, highlighting, recorded speaker selection, and entry or transcript copy. AI History renders the stored usage records with the existing Markdown, code and evidence actions. |
| Desktop chat | Shared multiline composer and model toolbar. Compact and expandable layouts, visible scope, copy confirmation, repeat and retry without a duplicate question, scroll-to-latest and scoped STOP. Regenerate submits the same question for a new answer through the selected route. |
| Role Insight | The blank page came from a null optional renderer and a placeholder backend. The page now reports availability and points to Identity. Its status flow supports prerequisites, analysis progress, completion and errors when a service supplies the required methods. This build supplies the unavailable state. |
| Appearance and shortcuts | System, Light and Dark previews set the existing theme. Meeting overlay opacity and Reduce motion are labeled. Searchable shortcut rows read and edit actual bindings and show registration conflicts. |
| AI Providers and Modes | Provider favorites live with their provider. The provider list retains actual favorite counts and connection state. Answer defaults are behind a disclosure. General removes its Auto Answer switch. Modes and the active session retain their existing controls and preferences. |
| Audio, Privacy and Storage | Speech credentials and device controls remain available. Explicit Test audio owns live input and system meters. Test Sound resumes the output context during the click and reports output routing failures. Capture permissions and retention use existing state. The desktop privacy page exposes retention, local storage and provider sharing without the legacy disguise presentation. |
| Intelligence, Skills and Setup | Recommended intelligence settings are separated from advanced retrieval. Skill cards expose source, availability, supported deletion and full validated instructions before installation. Setup rows use actual permission and credential state. |

## macOS runtime evidence

The real Electron launcher ran with its compiled renderer, preload and main process and a disposable profile. The smoke seeded 168 stored sessions. It tested paging from 30 to 60 rows, duration sorting, range controls and a transcript match from the 164th session. It opened Summary, Transcript and AI History, and found a document by a phrase within the file. It exercised theme switching, reduced motion, live shortcut rebinding and reset, retention persistence through IPC, provider favorites placement, Role Insight unavailable, skill inspection and Setup. The desktop reached 1,350 × 900 on the current display and the launcher minimum of 1,200 × 800.

Chat used an offline transport fixture through the production request path. The run covered global and meeting chat, an initial provider error, successful retry, expansion, a cancelled delayed response and the absence of a duplicate user message. It checked the meeting-scoped dialog. Chat uses the existing canonical engine and scoped source authorization. The smoke exercised launcher and saved-session surfaces. The run verified the tone playback lifecycle and a visible microphone-permission failure. Audible output and physical microphone or system loopback require a hardware test.

An existing Moonshine Base cache, copied to a disposable profile, transcribed “The quick brown fox jumps over the lazy dog” with both partial and final output. In the successful run the first partial was logged at 2,105 ms. A separate installed Tiny English copy failed to parse its ONNX encoder. The existing purge invalidated the failed copy. The model catalog now presents Retry using a repair marker alongside the model cache, which survives separate bundles and relaunch. The marker clears when a usable installation is recognized. Both cases ran against copies of the installed models.

## Verification and open acceptance

- Renderer and Electron builds and TS5/TS7 renderer and Electron checks passed, including the premium typecheck. Vite reported the existing bundle-size advisory.
- Renderer library suite passed 394 with zero failures and one skip. Focused Electron suite passed 181 with zero failures and seven skips. Skips include unavailable Nemotron weights and gates for unrequested packaged evidence.
- The final broad Electron suite passed 9,036 with zero failures and 102 skips. The first run found a stale packaged-startup test that read a general debug log in the owner's Documents folder. The test now accepts an explicit captured packaged-launch log through `SNEAK_PEEK_PACKAGED_SMOKE_LOG`. Its startup, preflight and Ollama assertions are retained. Without a supplied artifact it reports a skip.
- Role Insight requires the optional analysis implementation. Signed or installed package startup, hosted GitHub Actions, Windows, physical audio and live credentialed providers require separate acceptance. The audio playback test did not confirm an audible signal through a physical device. Desktop animation timing and frame-rate performance were not benchmarked.

Screenshots, runtime logs and the test run summary are in `/Users/abitesh/Downloads/sneak-peek-work-0099`.

## Changed files

- `ROADMAP.md`
- `chatgpt-work/CHANGE_LOG.md`
- `chatgpt-work/ERROR_LOG.md`
- `chatgpt-work/HANDOFF.md`
- `chatgpt-work/PROJECT_OVERVIEW.md`
- `chatgpt-work/TASK_TRACKER.md`
- `electron/audio/whisper/__tests__/NemotronCatalog.test.mjs`
- `electron/audio/whisper/modelManager.ts`
- `electron/ipcHandlers.ts`
- `electron/main.ts`
- `electron/preload.ts`
- `electron/services/KeybindManager.ts`
- `electron/services/__tests__/AdversarialNewInstall2026_07_07.test.mjs`
- `electron/services/__tests__/AudioTestSystemAudioLevelMeter.test.mjs`
- `electron/services/skills/SkillUploader.ts`
- `scripts/audit/work-0099-ui-3.0.md`
- `src/App.tsx`
- `src/components/GlobalChatOverlay.tsx`
- `src/components/Launcher.tsx`
- `src/components/LocalWhisperModelPanel.tsx`
- `src/components/MeetingChatOverlay.tsx`
- `src/components/MeetingDetails.tsx`
- `src/components/SessionControlsPage.tsx`
- `src/components/SettingsOverlay.tsx`
- `src/components/desktop/CommandPalette.tsx`
- `src/components/desktop/DesktopChatComposer.tsx`
- `src/components/desktop/DesktopShell.tsx`
- `src/components/desktop/RoleInsightState.tsx`
- `src/components/desktop/SearchMatch.tsx`
- `src/components/desktop/SessionHistory.tsx`
- `src/components/desktop/desktop.css`
- `src/components/desktop/settingsDestinations.ts`
- `src/components/desktop/start-session.webp`
- `src/components/settings/AIProvidersSettings.tsx`
- `src/components/settings/DesktopPrivacy.tsx`
- `src/components/settings/DesktopSettingsCards.tsx`
- `src/components/settings/IntelligenceSettings.tsx`
- `src/components/settings/ModelPreferencesPanel.tsx`
- `src/components/settings/MyFilesPanel.tsx`
- `src/components/settings/SetupChecklist.tsx`
- `src/components/settings/SkillsSettings.tsx`
- `src/components/ui/KeyRecorder.tsx`
- `src/hooks/useShortcuts.ts`
- `src/lib/__tests__/chatOverlayInitialQueryCleanup.test.mjs`
- `src/lib/__tests__/meetingSearchRecovery.test.mjs`
- `src/premium/index.tsx`
- `src/types/electron.d.ts`
