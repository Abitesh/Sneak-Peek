# WORK-0121 — Change 13 wiring regression correction

Baseline: exact eb1c54a7 source archive plus WORK-0120. Owner native focused 29/29; build, Electron build and typecheck pass; intelligence 2,366 pass/9 TODO; Electron 9,096 pass/1 fail/88 skip. Projects & Practice and library not reached.

ERR-200: `electron/llm/__tests__/ManualRealSessionFixes2026_06_12.test.mjs:316` expected `await searchCompanyInfo(company, api.searchProvider)`. Active typed route now uses `searchResearch(query, { refresh, signal })`; shared ranking replaced the old inline `results.filter`. The existing test now checks IPC consent before dispatch, captured provider, query construction, abort and provider identity, real deadline race, URL filtering and nonempty sourced results; compatibility route retains the 2.5s default and cancellation. Existing behavioral assertions in the research suites are unchanged. No production file changes.

Controlled Node 22.16.0 run after compiling the actual relevant sources (TypeScript 5.8.3; unavailable native components fail on use): original focused assertion 0/1, corrected full affected test group 67/67. No live Tavily or native Electron rerun performed in this environment. Full native rerun and actual UI acceptance remain required.
