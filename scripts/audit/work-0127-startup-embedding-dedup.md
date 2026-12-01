# WORK-0127 — Change 17.2 / V2-05 first performance checkpoint

**Status:** Implemented, unverified at native/production scope. Overall Change 17 remains in progress.

## Baseline and scope

Owner source archive `Sneak-Peek - 6.zip`, containing WORK-0126 and local ignored `AGENTS.md`. All 20 existing tracked paths used for the initial rename/startup patch matched the GitHub tree at `d6723f874075f54417107a35f39101ef64ceb081`. No owner Git index or local status available. Archive omits `.git`, hidden workflow files, installed dependencies and native build outputs. GitHub hidden tracked text files (16) checked for the old log-directory string: none contained it. No private files, model assets, credentials or logs copied to the workpack. Scratch Git history is only for patch verification, not an owner commit.

## Requested directory rename

Move all nine files from the former work directory to `work-logs/`. Change local AGENTS instructions, both roadmaps, internal historical path references and audit runner's path allowlist to the new path. Historical record facts and IDs are retained; path spelling normalized at owner request. AGENTS remains local/ignored; the patch changes its existing contents rather than adding it to Git. No change to `.gitignore` or CI workflow. Old relative paths are not retained as aliases.

## ERR-209 — Duplicate embedding resolution on startup

`AppState.initializeRAGManager` supplied an ordered Gemini rotation pool and development environment fallback; `ProcessingHelper.loadStoredCredentials` called initialization again with an omitted pool and different environment fallback. `EmbeddingPipeline._isConfigChanged` correctly treats a changed pool as a meaningful change, so the overlapping equivalent boot requests launched two resolver executions. Do not weaken that check: real credential removals/pool shrink/policy changes must re-resolve.

Both startup call sites now use `startupEmbeddingConfig`, preserving the original main-startup credential preference, ordered deduplicated Gemini key pool, endpoint, and provider-data-scope policy. Settings-triggered explicit key-management paths, local-private RAG overlay, provider retry/fallback, answer model selection, canonical prompts and retrieval logic are unchanged. This makes the normal credential helper consistent with the already-authorized main startup config, including env-only credentials. Ollama bootstrap/re-evaluation and distinct concurrently changing configurations are outside this patch; separate metadata completion callbacks remain. No new provider calls or dependencies.

Controlled test uses actual extracted boot call-site blocks, transpiled actual EmbeddingPipeline, stub resolver/DB and synthetic keys. In the matched stored-key+env-pool and env-only cases: two resolver executions before, one after. This is 50% fewer resolution executions in those fixtures, NOT measured network calls, latency, CPU, or total app startup speed. Before: 1/5 pass, 4 fail (two resolver-count failures, config mismatch and keyless shape mismatch). After: 5/5 pass. Existing adjacent config-awareness, local-private RAG and provider gateway policy tests also pass. No model/provider requests made. No ordinary prompt change; no matched real inference measurement performed.

## ERR-210 — Hosted Windows required test failure

[Build Smoke run 46650627364](https://github.com/Abitesh/Sneak-Peek/actions/runs/46650627364) against WORK-0126: macOS success. Windows Intelligence 2,365 pass/1 fail/9 TODO. Failure in `RetainedMemory.test.mjs` first restart test: `rmSync` EPERM from registered after hook before reopened SQLite handle was closed. Correction changes only test teardown: close reopened and original handles before removal; retain assertions and cleanup on early assertion failures. Controlled locked-file simulation executes actual extracted test callback and hooks: baseline fails, candidate normal and early cleanup pass. Does not establish a native Windows result. Windows advisory Electron 9,087 pass/18 fail/94 skip, including drive-letter ESM imports, credential fixtures, optional reranker tokenizer and personal projection; Windows Projects & Practice 133 passed. No weakening of workflow or tests; advisory failures still require investigation. The required intelligence failure is not caused by the directory rename or startup patch.

## Verification

- Node v22.16.0 / TypeScript 5.8.3; 31 selected tests pass, zero failures/skips/TODO. This includes 5 new Electron RAG tests and 26 existing tests. Two unchanged dependency-free modules emitted locally for existing tests (not shipped); no native Electron. Initial fixture TS syntax and missing emitted modules caused harness failures, corrected and retained in evidence.
- Adjacent WORK-0126: 19 pass/1 fail due to omitted `.github/workflows/build-smoke.yml` in archive. Initial run lacked `--experimental-strip-types`; rerun with that flag. Actual GitHub workflow inspected separately, not silently restored to archive. Native build attempt `npm run build:electron` blocked by missing `esbuild`. Transpile of three modified production TS files passed; full project typecheck/build, real provider and GUI not run.
- Windows test-only cleanup controlled check passed; `node --check` passed. No claim of full native memory tests.
- Rename/path search, patch checks and exact reverse check documented in workpack evidence. No code executed against owner database or credentials. No paid provider calls, schema edits, application UI changes, remote Git writes or workflow changes.

## Next verification

Apply workpack on exact WORK-0126 source, run focused tests and native chain on Mac; inspect startup for one shared resolver execution with identical boot configuration (other authorized re-evaluations can still occur); repeat matched cold/warm first-useful-token and full completion measurements with exact same model and inputs. Check actual Windows intelligence job on next authorized push. Remaining 17.2: real answer quality/latency, prompt/verification overhead and unnecessary inference. Do not mark V2-05 or Change 17 complete. WORK-0126 native GUI and physical audio acceptance remain open.
