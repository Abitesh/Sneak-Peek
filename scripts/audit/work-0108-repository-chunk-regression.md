# WORK-0108 / ERR-181 — Repository chunk fragmentation correction

Status: implemented corrective checkpoint, A3.1 in progress. Baseline: original Sneak-Peek(4).zip plus patches WORK-0100 through WORK-0107, forward-applied independently. All relevant baseline bytes matched the disposable WORK-0107 test workspace. No user checkout was altered.

## Owner evidence and reproduction
WORK-0107 Mac: 24 focused passes, both builds/typecheck, intelligence 2,350 passes / 9 TODO, Electron 9,065 passes / 88 skips; Projects & Practice 81 passes / 1 fail. Existing ProjectKnowledge.test.mjs at line 126, assertion line 132: scoped indexed deployment and authentication excerpts prefer implementation over unrelated project evidence; `auth.some(r => r.metadata?.repositoryPath === 'backend/auth.ts' && r.text.includes('AUTH_CANARY'))` false. Controlled replay of unchanged test reproduces 0/1.

WORK-0107 split every ordinary const/let assignment from the surrounding implementation. The registration and adjacent AUTH_CANARY scalar went into different chunks. The existing bounded representative retrieval could omit the second chunk at limit two. This is over-fragmentation, not an authorization or vector admission error. No modification to the failing assertion, retrieval cap, ranking, scoring, or source scope.

## Correction
`electron/projects/RepositoryEvidence.ts`: preserve named class/function/interface and other existing declaration boundaries, narrow const/let declaration split to simple function expressions or arrow functions. Ordinary values and local scalar variables remain with preceding implementation within the existing 1,500 UTF-16 body limit. Preserve file boundaries, Unicode, offsets, line/column metadata and existing source identity checks. Pattern-based analysis, not a complete AST; typed or complex callable forms may not get a separate boundary. Existing unchanged indexed excerpts are not automatically rebuilt. Real repositories indexed under the prior chunker may need a separately verified reindex; no migration or forced invalidation introduced.

`electron/projects/__tests__/RepositoryChunkBounds107.test.mjs`: add two regression tests for scalar/middleware context and named callable boundaries with a local scalar. Existing assertions retained. Baseline 3/5 chunk tests (two new fail); corrected all five pass, and the owner-reported integration test passes unchanged.

## Executed verification
Linux Node 22.16.0, TypeScript 5.8.3; compiled changed module and required test modules, prior WORK-0107 compiled dependencies reused. Test-only better-sqlite3 compatibility bridge uses actual node:sqlite, dependency loader prevents unavailable runtime use. Complete project/practice/personalKnowledge test inventory 84 pass, zero failures/skips/TODO. This is controlled SQLite, not native Electron ABI. 404 prior engine tests and 89 selected RAG/extraction tests (66 + 23) passed; total 577 selected passes, no duplicate suite counts. Narrow strict check on RepositoryEvidence.ts and transitive source using installed @types/node passed. No actual provider calls, embedding model, PDF parser, full Mac or Windows build executed for this patch.

Retained failed attempts: first project run missing emitted SourceStreamGuard; corrected by compiling that unchanged module. First full project run lacked two renderer source files in synthetic checkout; copied exact source from prior WORK-0107 workspace. First engine run similarly lacked renderer electron.d.ts; copied exact file. Initial strict check lacked Node type declarations; used existing installed types. All corresponding reruns green. No tests weakened or removed. See delivery evidence for commands and TAP.

## Next
Apply atop WORK-0107; `npm run test:projects-practice` (expected 84/84), then full Mac chain. Expected 2,350 intelligence, 9,065 Electron, 84 project/practice passes, unchanged skips/TODO. Full native verification and existing A3 acceptance remain open. Do not proceed to A3 Part 2 before reviewing owner results. No commit or push in owner repository.
