# WORK-0097 desktop UI checkpoint

2026-11-28 · V2-03 · TASK-0019 · ERR-159. Starting HEAD 63d973d7, plus existing logo work. The [34-state reference checklist](../../chatgpt-work/UI-2.0-CHECKLIST.md) remains open for full visual and functional acceptance.

## Implementation

- The launcher hosts the navy Inter shell, fixed-width workspace, five-icon dock and Radix command palette. The palette filters loaded titles locally and opens real routes and actions. The session route reads all saved history in batches of 50 and limits visible rows. Its action menu uses existing rename, copy, PDF and delete flows.
- Saved details reuse the existing summary, transcript, usage and follow-up bodies. The composer has reserved layout space. Meeting chat remains meeting-scoped and the centered dialog uses the existing favorites registry. Both desktop chat surfaces retain request ownership and cancellation.
- Profile embeds its nine original or relocated sections. My Files uses the existing personal-file library and adds categories, filename filtering, bounded indexed-text preview and retry via existing reindexing. No data migration.
- Modes presents one workspace with a local example and draft Reset/Apply. Existing service writes are sequential. On failure, the draft remains visible and Reset reflects values that actually committed.
- Settings embeds twelve destinations. The retired Plans placeholder redirects to AI Providers. The cloud list reuses ProviderCard for provider details. The desktop Settings route prevents automatic audio testing and prevents the old AI Providers startup path from probing or replacing the active model on open.
- The rating step retains existing submit and dismissal ownership. New desktop tokens apply within the launcher and its portaled controls. The live overlay has no redesigned route or composer.

## Verification

The disposable macOS smoke used `npm start` with the existing startup-adapter pattern to launch a sandboxed test entry. It built the renderer and Electron and ran real preload, IPC, and SQLite with synthetic data. A later direct run of the compiled Electron app passed after correcting the smoke selectors and script quoting. No owner documents, keys or recordings used. Main UI snapshots were 1350 × 900 CSS pixels and 2700 × 1800 Retina pixels. The minimum captured window was 1200 × 800 CSS pixels. Native title-bar controls do not appear in renderer capturePage output.

Desktop checks opened all dock destinations, restored palette focus after Escape, opened a saved meeting and all three tabs, opened its chat and model picker, uploaded a synthetic file and displayed its stored text preview, checked navigation order, and read back Modes Apply and Reset through preload. Meeting chat returned a genuine missing-provider error and indexing took the local memory-guard path. The test did not simulate generation or successful embedding. The initial smoke timed out on an obsolete Profile test selector. A later smoke stopped on a quoting bug in its injected click code. Both were corrected before the passing repeat.

A fresh Electron process opened the same disposable profile and verified the saved meeting, uploaded file and applied answer length. The final model menu opened six CSS pixels above its trigger and stayed inside the viewport. With the center icon hovered, the five dock buttons rendered scales of 1.05, 1.15, 1.35, 1.15 and 1.05 while the capsule center stayed fixed. The dock measurement waited for the launcher startup animation to finish.

One isolated run measured renderer click to two subsequent animation frames. Home 11.4 ms, Sessions 31.0 ms, Profile 39.0 ms, Modes 33.9 ms, Settings 14.6 ms. The launcher working set was 449,360 KiB at the end. These measurements describe a single synthetic run. There is no matched startup or memory baseline, sustained FPS result or claim of improved efficiency.

Renderer and Electron built. Electron TS7 and TS5 typechecks and renderer TS5 typecheck passed. The focused Electron suites passed 47 tests and the offline preview suite passed 3. The additional renderer suite passed 55 checks with two failures against removed billing files and a stale file list. Both failures reproduced from an unmodified HEAD archive. Test assertions were preserved.

Evidence directory: `/Users/abitesh/Downloads/sneak-peek-ui-2.0`. It contains captures, terminal results and measurements.

## Changed paths

- Shell and launcher: `src/App.tsx`, `src/components/Launcher.tsx`, `src/components/desktop/{DesktopShell.tsx,CommandPalette.tsx,SessionHistory.tsx,desktop.css}`
- Desktop features: `src/components/{GlobalChatOverlay.tsx,MeetingChatOverlay.tsx,MeetingDetails.tsx,ProfileIntelligenceSettings.tsx,ReviewModal.tsx,ReviewModal.css,SessionControlsPage.tsx,SettingsOverlay.tsx}`, `src/components/settings/{AIProvidersSettings.tsx,MyFilesPanel.tsx}`, `src/components/ui/ModelChoiceDropdown.tsx`
- Existing data integrations: `electron/{preload.ts,ipcHandlers.ts}`, `electron/db/DatabaseManager.ts`, `electron/personalKnowledge/{PersonalKnowledgeManager.ts,person1Ipc.ts}`, `src/types/electron.d.ts`
- Records: `ROADMAP.md`, `chatgpt-work/{UI-2.0-CHECKLIST,TASK_TRACKER,CHANGE_LOG,ERROR_LOG,PROJECT_OVERVIEW,HANDOFF}.md`, this report.

Full acceptance remains open. Existing staged logo changes and the staged copy of the checklist were preserved. See the checklist for remaining visual work and runtime gaps.
