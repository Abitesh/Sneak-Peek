> **Historical record.** The standalone Desktop Local Intelligence API and managed MLX generation were retired by owner decision in WORK-0139. This document describes the former implementation.

# Local Intelligence API v1

An opt-in, loopback-only adapter around Sneak-Peek's existing canonical answer execution. It is not a hosted service, independent Intelligence Engine, or replacement database.

## Enable

Run Sneak-Peek. In a packaged Apple silicon installation, provision verified MLX assets first if you want the managed model. See [local AI setup](../../scripts/local-ai/README.md). In Settings → AI Providers, start a supported local model and explicitly select it using the existing model controls. Then start the Local Intelligence API (default port `43127`; configurable `1024–65535`) and create a key. Model discovery is always scoped; optionally grant chat. Keys last 30 days through the UI, are displayed only after an intentional create/rotate action, and are stored as SHA-256 verification hashes in the existing settings store. Copy and securely store the displayed secret. Rotation atomically replaces the old key and cancels its active requests. Revocation also cancels active requests.

Only the exact selected loopback Ollama model or the owned Sneak-Peek AI process is supported. Ollama discovery checks installed names through local `/api/tags`. Cloud providers, remote Ollama URLs and arbitrary custom providers are excluded. No cloud fallback. Starting the API does not start a model or change selection. Both services are stopped after relaunch and on application shutdown.

## Implemented endpoints

| Method/path | Scope | Behavior |
|---|---|---|
| GET `/health` | None | Listener status, whether an eligible installed local model is available, active requests. `model_ready` does not promise a resident/warmed Ollama model. |
| GET `/v1/models` | `models:read` | The eligible exact selected local model and its supported API operations; empty when unavailable. |
| POST `/v1/chat/completions` | `chat:write` | Canonical answer execution, SSE or one JSON response. Echoes an optional client request ID. |
| POST `/v1/requests/{id}/cancel` | `chat:write` | Cancels an active request owned by the same key. Returns `cancellation_requested` or 404. No request body required. |

Body: `model` (the returned model ID), `messages` (1–32 objects with `role: user|assistant` and nonempty string `content`, ending in a user turn), optional boolean `stream` (default false). Unknown fields, system/tool roles and unsupported compatibility options are rejected. Generation tuning, images, tool calls, JSON schema responses and token-usage accounting are not yet supported. There is no fabricated token count.

No API request inherits private files, saved meetings, project context, memory, screenshots, microphone access, or research permission. Supplied conversation is scoped to this one request; assistant history is not authoritative evidence. Every private context permission is explicitly false. Proposed embeddings, transcription, reranking, projects, summaries, actions and research endpoints are **not implemented** and return 404. They require separate resource-scoped authorization before extension.

## Limits and lifecycle

- Bind only `127.0.0.1`; no LAN/public listener or TLS configuration.
- Reject browser Origin headers and Host headers outside `127.0.0.1:<port>` / `localhost:<port>`; no CORS. Use server-side/native clients.
- Two active requests, 16 TCP connections, 32 KiB body, 128 KiB generated text, 120-second deadline, 15-second idle body timeout. The MLX worker additionally serializes inference. These are hardware/safety limits, not artificial upstream quotas.
- Up to 60 admitted chat requests per key per rolling minute. Health and discovery are separate from chat admission.
- Use `X-Request-Id` with a lowercase UUID v4 to cancel by ID before the stream sends its first frame. Concurrent reuse of an active ID returns 409. IDs are not an idempotency or replay guarantee after completion.
- Cancel by ID or close the HTTP connection. Expiring, revoking or rotating a key cancels its active requests. Stopping the API/model and app shutdown cancel owned requests too.
- SSE uses `data:` JSON events and `[DONE]` only after successful completion. Chunks have `verification: pending`; the final marker reports checks completed, **not factual certification**. A late validation failure produces an error event and no `[DONE]`. Already emitted text is not silently replaced by a different answer.
- Slow clients are subject to backpressure and deadline cancellation. Empty, interrupted, malformed or output-limited local generations are errors, not successful completions.
- Response headers contain a request ID. Error messages omit raw model exceptions, prompts, source paths and credentials. Runtime counters are active/completed/failed requests, not billing or token estimates.

## curl

```sh
export SNEAK_PEEK_API_KEY='YOUR_GENERATED_KEY'
curl http://127.0.0.1:43127/health
curl -H "Authorization: Bearer $SNEAK_PEEK_API_KEY" http://127.0.0.1:43127/v1/models
curl -N http://127.0.0.1:43127/v1/chat/completions \
  -H "Authorization: Bearer $SNEAK_PEEK_API_KEY" -H 'Content-Type: application/json' \
  -d '{"model":"custom-sneak-peek-ai","stream":true,"messages":[{"role":"user","content":"Explain a database index briefly."}]}'
```

Ctrl+C closes the stream and cancels the request. Keep your real key out of shell history, source control and shared logs.

## Python (standard library)

```python
import json, os, urllib.request
request = urllib.request.Request(
    'http://127.0.0.1:43127/v1/chat/completions',
    headers={'Authorization': 'Bearer ' + os.environ['SNEAK_PEEK_API_KEY'],
             'Content-Type': 'application/json'},
    data=json.dumps({'model': 'custom-sneak-peek-ai', 'stream': True,
                     'messages': [{'role': 'user', 'content': 'What is a mutex?'}]}).encode())
with urllib.request.urlopen(request, timeout=125) as response:
    for line in response:
        print(line.decode(), end='')
```

## JavaScript (Node 22+)

```js
const controller = new AbortController();
const response = await fetch('http://127.0.0.1:43127/v1/chat/completions', {
  method: 'POST', signal: controller.signal,
  headers: { Authorization: `Bearer ${process.env.SNEAK_PEEK_API_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ model: 'custom-sneak-peek-ai', stream: true,
    messages: [{ role: 'user', content: 'Explain a database index briefly.' }] })
});
if (!response.ok) throw new Error(`HTTP ${response.status}`);
for await (const text of response.body.pipeThrough(new TextDecoderStream())) process.stdout.write(text);
// Call controller.abort() to cancel before completion.
```

These examples print raw SSE. Use an SSE parser for application integration; network chunks are not complete events.

## Errors

400 invalid_request / invalid_json / model_not_available; 401 unauthorized (missing, invalid, expired, revoked key); 403 insufficient_scope / origin_not_allowed; 404 unsupported_endpoint; 413 request_too_large / response_too_large; 415 json_required; 429 capacity_exceeded; 408 cancelled where the connection remains usable; 409 request_conflict; 429 rate_limit or capacity_exceeded; 502 generation_unavailable or empty_response; 504 request_timeout. Unknown and other-key cancellation IDs both return 404 request_not_found. A hard deadline may close the connection immediately. SSE errors arrive within the established HTTP 200 stream; clients must inspect events and require `[DONE]`.

The API is a local preview. The macOS ARM64 packaged lifecycle has been exercised. Independent security review, physical Windows and production quality/performance acceptance remain open. The Qwen candidate and adapter have known factual failures; API authentication and deterministic verification do not certify generated facts.
