# WORK-0117 — Session preparation

V2-02 / 6.6, ERR-194. Phase 3 Change 11. The launcher has a Prepare session action alongside the existing Start session flow. Prepare saves a versioned draft inside the existing application SQLite database, with a bounded job description, explicit personal source selection, speech vocabulary, an optional calendar reference, and the current model, mode, language and presentation configuration. Opening or saving a draft does not start capture, call a provider, fetch calendar events or index documents. Calendar lookup is explicit and keeps only the selected event identity, name and start time.

A start identifies the stored draft by ID. Main rechecks source and configuration versions, uses a partially ready preparation only after an explicit start, rejects stale IDs, and disregards renderer-supplied snapshots. Prepared live and manual overlay answers intersect the frozen selection with current local source authorities. Role and job text are user-provided context. Coding/DSA and CS Fundamentals keep their private-data exclusion. Local Whisper can use explicitly provided vocabulary when a new session worker is initialized.

## Verification

- Disposable macOS Electron passed offline draft save and process relaunch. Both launches confirmed capture stayed inactive. No installed model, paid service, real document or owner profile was used.
- Initial focused regression reproduced mutation of a saved in-memory project's commit through an aliased inventory object. The fix copies the selected project, profile revisions and configuration before persisting or returning the snapshot.
- The production snapshot uses current settings at save time. Changes to settings must be saved in their existing workspaces and the affected preparation refreshed. Readiness checks source state and configured transport without a live provider probe.
- Detailed runtime acceptance remains open for physical prepared capture, connected calendar selection, prepared-versus-unprepared startup and first-answer timing, large-project precomputation, and an end-to-end model answer after a concurrent revocation. No performance improvement is claimed.

The native checkpoint ran both application builds, Electron typecheck, intelligence tests (2,353 pass, 9 TODO), Electron tests (9,083 pass, 88 skips), and Projects & Practice (119 pass). All passed with zero failures and cancellations. The selected 23 focused checks also passed.
