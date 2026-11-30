# WORK-0113 — A3.2/A3.3 explicit ownership and source authority

## Baseline

Original archive plus accepted WORK-0100 through WORK-0112, independently replayed with whitespace checks. Owner WORK-0112: focused 20 pass, Projects & Practice 111 pass, builds/typecheck pass, intelligence 2351 pass/9 TODO, Electron 9071 pass/88 skipped, final projects 111 pass. Focused log contained SQLITE_BUSY at global DB initialization from PersonalKnowledgeManager.mapFile; assertions still passed. No owner checkout mutation.

## Changes and rationale

- Per-file snapshot stores SHA-256 proofs of exact sanitized indexed chunk text, path, commit, blob, line/column and structural metadata. Current persisted source hash must agree; no unverified managed chunk admitted to legacy/graph/common RAG output. Older snapshots need explicit GitHub refresh (no automatic network). Previous anchor reuse must agree with the normalized envelope and indexed-content digest. Plain manual notes retain unverified labels.
- FTS search joins current source and chunk rows and returns current body, not stale FTS duplicate text. General/planned RAG checks current personal row, current canonical revision/readiness or legacy hash/timestamp, and rejects stale asynchronous reads on source-change epoch. Completed cache key includes manifest digest. Catalog version includes index state.
- Changed/missing managed copy discovered during reindex revokes parent, deactivates active canonical revision, clears legacy chunks, retains history and requires verified refresh. No continuous filesystem watcher.
- Explicit project removal deletes current exclusively owned canonical documents/revisions/chunks via existing hard-delete API after deactivation, tracks newly retired repository source IDs for future removal, retains normal refresh history, transfers shared ownership until last link, and preserves independent copies/originals. Application-owned cleanup journal commits with logical deletion; retry on manager creation or explicit repeat deletion. Path checks do not follow substituted directory symlinks, and live referenced paths are skipped. Additive manager metadata tables, no schema-version bump.
- Personal-file status and status cleanup read/write the injected SQLite connection, eliminating the traced global initialization from mapFile. No broad claim about every DB lock.

## Evidence

119 complete Projects & Practice tests; 404 existing engine + 1 compact-evidence; 101 RAG/extraction/Ollama passes, total 625 distinct selected passes. Two unchanged compiler-string assertions fail on both baseline and candidate under TS CommonJS emit, not modified. Focused 16/16 (8 new project + 6 prior and 2 new RAG). 10/10 new tests fail on exact baseline, pass on candidate. First corruption test revealed stale FTS text; corrected current-body join. Three prior routing assertions failed when their fake DB rejected newly required sqlite_master probes; fixture contracts expanded only to describe absent tables, assertions preserved. Existing locator fixture now supplies persisted current source hash and exact proof. No native Electron, real provider, full TS7 check or actual owner-data deletion in container.

## Remaining acceptance

Run native tests sequentially for focused fixtures; full build, typecheck and suites. Older imports need explicit refresh; old pre-0113 retired IDs not safely attributable to current projects, so their retained historical rows are not guessed/purged. SQL deletion is not forensic erasure of SQLite pages/WAL, backups, historical session answers or external originals. Live GitHub private authorization, actual model output quality, large-repository performance and full crash/race acceptance remain open.
