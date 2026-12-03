# WORK-0139 retirement checkpoint

Baseline bfe15de5bbc63f8221fb70d9f41c4d7bf5c49d8c on clean local and remote main. API and MLX are retired by owner decision. WORK-0136 conversation handling, Cloud request builder, stream framing, audio and retrieval are preserved. Stale build entries are removed by the Electron builder. Local API hashes remain in existing settings but have no listener. Saved managed provider metadata remains in credential storage and is excluded at read time. No settings or customer data are reset.

Retired tests: eleven LocalIntelligenceApi132 tests and one local API discovery test. The shared canonical request test and two conversation tests remain, as does generic custom-provider framing. Baseline held-out quality remains Qwen 12/24 and Ollama 13/24.

Baseline Mac ARM64 synthetic profile measurement: at 2.5 seconds main RSS 292048 KiB, process-tree RSS 1292944 KiB. At 15 seconds main RSS 280208 KiB, tree RSS 1331504 KiB. Previous package 2.3 GB and installer 905 MB (du). .local-ai is 902 MB and .local-ai-venv 488 MB, retained.

Owner optional removal after stopping the app and confirming paths are no longer needed:

```sh
rm -rf -- "$HOME/Documents/Sneak-Peek/.local-ai"
rm -rf -- "$HOME/Documents/Sneak-Peek/.local-ai-venv"
```

Installed profiles may contain local-ai/v1 and can reference an arbitrary external Python environment. Inspect their runtime.json manually and confirm ownership and use before removing anything. No cleanup was run. Rollback by reviewing an inverse change against the starting commit and restoring the old package, preserving current settings and data. Existing records and prior contracts are historical.

```sh
npm run build
npm run build:electron
npm run typecheck:electron
npm run typecheck:ts7
npm run test:intelligence
CI=true npm test
npm run test:projects-practice
```

The first full Electron run overlapped electron-builder native rebuilding and returned 9,147 passes, five failures and 89 skips (ERR-221). Four failures occurred during the missing native binary window and one was a source-pattern expectation adjusted without weakening the model-selection check. Packaged asset verification initially required the retired worker and was corrected. A shortened 15-second startup check did not observe preflight completion. Serial recheck passed 9,153 Electron cases, with 88 skips and no failures. Projects & Practice passed 133/133. Final macOS ARM64 directory package, packaged asset verification and 30-second isolated startup/preflight smoke passed. Final package 2.2 GB by du. A new installer was not built. No Windows test was run. No staging performed. Owner may review `git status --short` and `git diff`, then explicitly stage the reviewed paths using `git add -A -- README.md ROADMAP.md SECURITY.md docs/local-ai/API.md electron/LLMHelper.ts electron/api electron/ipcHandlers.ts electron/preload.ts electron/services/CredentialsManager.ts electron/services/SettingsManager.ts electron/services/__tests__/CanonicalApi132.test.mjs electron/services/__tests__/LocalIntelligenceApi132.test.mjs electron/services/__tests__/RetiredManagedModel139.test.mjs package.json scripts/build-electron.js scripts/verify-packaged-local-assets.mjs scripts/local-ai/README.md scripts/audit/work-0139-retirement.md src/components/SettingsOverlay.tsx src/components/settings/AIProvidersSettings.tsx src/components/settings/LocalAiSettings.tsx src/components/ui/ModelSelector.tsx src/types/electron.d.ts work-logs/CHANGE_LOG.md work-logs/ERROR_LOG.md work-logs/HANDOFF.md work-logs/PROJECT_OVERVIEW.md work-logs/PROJECT_TREE.txt work-logs/TASK_TRACKER.md`. Proposed commit: `refactor(desktop): retire local API and managed MLX generation`.

## Changed-file inventory

-  M README.md
-  M ROADMAP.md
-  M SECURITY.md
-  M docs/local-ai/API.md
-  M electron/LLMHelper.ts
-  M electron/api/CanonicalApi.ts
-  D electron/api/InstalledMlxRuntime.ts
-  D electron/api/LocalIntelligenceApi.ts
-  D electron/api/LocalModelService.ts
-  D electron/api/registerLocalAi.ts
-  M electron/ipcHandlers.ts
-  M electron/preload.ts
-  M electron/services/CredentialsManager.ts
-  M electron/services/SettingsManager.ts
-  M electron/services/__tests__/CanonicalApi132.test.mjs
-  D electron/services/__tests__/LocalIntelligenceApi132.test.mjs
-  M package.json
-  M scripts/build-electron.js
-  M scripts/local-ai/README.md
-  M scripts/verify-packaged-local-assets.mjs
-  M src/components/SettingsOverlay.tsx
-  M src/components/settings/AIProvidersSettings.tsx
-  D src/components/settings/LocalAiSettings.tsx
-  M src/components/ui/ModelSelector.tsx
-  M src/types/electron.d.ts
-  M work-logs/CHANGE_LOG.md
-  M work-logs/ERROR_LOG.md
-  M work-logs/HANDOFF.md
-  M work-logs/PROJECT_OVERVIEW.md
-  M work-logs/PROJECT_TREE.txt
-  M work-logs/TASK_TRACKER.md
- ?? electron/services/__tests__/RetiredManagedModel139.test.mjs
- ?? scripts/audit/work-0139-retirement.md

## Final memory measurements

One isolated launch per version. At approximately 2.5 seconds, final main RSS was 399024 KiB and process-tree RSS was 1625776 KiB. At approximately 15 seconds, final main RSS was 403840 KiB and process-tree RSS was 1466336 KiB. Both runs observed zero Python children and passed preflight. This single comparison showed higher final RSS and does not establish a memory saving. Installed asset and environment sizes above are external and were preserved. Package size figures are rounded; no installer comparison was made.

Build, Electron build, renderer TypeScript and Electron TypeScript passed. The final full Electron suite passed 9153 with 88 skips, Projects and Practice passed 133, and intelligence passed 2366 with 9 TODO. Packaged assets and startup passed; final macOS package was ad-hoc signed for local testing. Real paid provider calls, actual hardware audio, Windows and installed Cloud end-to-end were not exercised in this checkpoint.
