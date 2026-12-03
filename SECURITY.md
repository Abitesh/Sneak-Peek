# Security boundaries

The standalone Desktop Local Intelligence API and managed MLX generation described below are retired as of WORK-0139. The following descriptions are retained as historical security context.

Report vulnerabilities privately to the repository owner; do not publish real credentials, transcripts or documents in issues. This file describes implemented boundaries, not a completed independent security audit.

The development and packaged launcher retain Chromium web security. App-created web contents deny popups/webviews and navigation away from the exact application entrypoint (or the explicit local development entrypoint). New Local AI control IPC additionally requires the visible application, its main frame and its trusted URL. This does not imply every older IPC channel has received a fresh audit.

The optional local Intelligence API binds only 127.0.0.1. Protected endpoints require random scoped keys, stored as SHA-256 verifiers through the existing settings store. Hashing high-entropy generated keys does not protect against compromise of the owner's OS account or malicious software with equivalent filesystem access. Origin/Host guards prevent ordinary browser cross-origin and DNS-rebinding access. There is no public/LAN deployment in this implementation.

Keys can be rotated or revoked from Settings; active requests using the old key are cancelled. Private documents, projects, meeting records, memory, capture and research are not available through the initial API. Request shape/size, concurrency, output, body time, overall deadline and backpressure are bounded. Clients must require the final completion marker; streamed text is pending verification until completion, and deterministic checks do not prove factual correctness.

The MLX inference subprocess uses a separate random transport credential through the existing credential manager. It loads only the fixed local model/adapter paths, has no download or arbitrary-model-load HTTP endpoint, and stops with the application. It is a native inference process with the owner's local privileges, not a hardened execution container. Do not expose its port or credentials. Model-provided instructions never grant source permissions. Generated code retains the existing code-verification boundary.

The new model and training tools do not upload private application data or contact paid generation services. Explicit setup contacts Python package indexes and the pinned public upstream model repository. Model artifacts/environments are ignored by Git. Read [local setup](scripts/local-ai/README.md) and [API contract](docs/local-ai/API.md) before enabling.

Outstanding acceptance includes independent API review, packaged macOS/Windows lifecycle tests, physical speech/device tests, and broad model quality/performance. The experimental adapter failed its small held-out quality evaluation and must not be represented as production-approved.
