# WORK-0114 / TASK-0013 / ERR-191 — Canonical deletion boundary

Baseline `6c2b0b0f` with WORK-0112 and WORK-0113 staged by the owner on macOS 26.4.1 arm64.

## Reproduction and correction

Running `node --test electron/rag/__tests__/Change25Phase5DualWriteBoundary.test.mjs` produced 3 passes and 1 failure. Its case-insensitive pattern interpreted the `deleted_at` column in a read-only source-availability query as a destructive operation.

The test now inspects TypeScript references to the canonical hard-delete APIs and the explicit project purge helper. It permits the storage declarations, the project manager's private helper and its use from explicit project removal. It also checks where direct SQL deletion of document and revision rows appears. Routine Mode, Meeting and Personal projection assertions still run. The corrected file passed 4/4.

The project ownership suite verifies that repository refresh and corrupted-copy reindex retain canonical history, explicit project removal purges exclusively owned current and retired records, and shared and independently owned records survive. It also tests external-file preservation and cleanup recovery. Availability and storage tests cover revoked evidence and fail-closed destructive operations. The production RAG query and deletion paths required no changes.

## Native automated checkpoint

The focused Electron run serialized `Change25Phase5DualWriteBoundary`, `CanonicalRagStorage`, `ProjectAvailabilityBoundary` and `RepositoryOwnership113` against disposable storage. It passed 42/42.

Full checkpoint commands and logs are recorded under `/tmp/sneak-p3-UF5JNx`.

`npm run build`, `npm run build:electron` and `npm run typecheck:electron` passed. `npm run test:intelligence` passed 2,351 with 9 TODO. `CI=true npm test` passed 9,073 with 88 skips. `npm run test:projects-practice` passed 119. Total 11,543 passes across the three suites and zero failures. No SQLite initialization failure was reported. The automated prerequisite for Phase 3 passed. A3 retains its separate real-provider, live import, crash and historical erasure acceptance.
