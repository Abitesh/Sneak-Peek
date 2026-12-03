> **Historical record.** The standalone Desktop Local Intelligence API and managed MLX generation were retired by owner decision in WORK-0139. This document describes the former implementation.

# Sneak-Peek AI local development

This is an optional local inference runtime for Apple silicon macOS. It uses the canonical Intelligence Engine and requires explicit setup and model selection. On Windows, use an existing supported local provider such as Ollama.

## Status and quality

The upstream model is **Qwen/Qwen3-1.7B-MLX-4bit**, Apache-2.0, immutable revision `21457c6f51ed54a7c16e988c0844db973815c137`. It is a 4-bit pretrained checkpoint, not a foundation model authored by Sneak-Peek. Original model card: https://huggingface.co/Qwen/Qwen3-1.7B-MLX-4bit . Runtime: https://github.com/ml-explore/mlx-lm . Retain upstream attribution and license when distributing assets.

A real 48-step QLoRA adapter was trained on 24 original synthetic examples, with four validation examples and 12 separate held-out evaluation cases. It is **experimental and not recommended**: assistant-reviewed factual/completeness results were 7/12 for the base and 5/12 for the adapter. Both fail the production quality target. Keyword checks overestimate quality and are not the acceptance metric. Never use a model's text as a source-authorization decision; the canonical engine still enforces permissions. No personal documents, conversations, transcripts or credentials were used for training.

## Set up the installed app on Apple silicon

The app contains the MLX transport script. Model weights and the Python environment are installed separately with owner consent. Keep approximately 3 GB of free disk for the pinned model, virtual environment and import headroom. Use a trusted ARM64 Python 3.13 environment with the locked packages below. Keep that environment at the same absolute path after import.

1. Quit Sneak-Peek and locate this installation's user-data directory.
2. From this repository, run the command below, substituting the actual profile and local file paths.
3. Launch Sneak-Peek. Open **Settings → AI Providers → Sneak-Peek AI & local API**, click **Start local model** and explicitly select **Sneak-Peek AI · Qwen3 1.7B**.

```sh
node scripts/local-ai/provision.mjs "/absolute/path/to/app-profile" \
  "/absolute/path/to/verified/model" "/absolute/path/to/trusted/venv"
```

The import verifies size and SHA-256 of every pinned file, including the upstream license and model card, before activating a version. A partial import leaves the active version untouched. Start repeats integrity checks before inference. For removal or recovery, quit the app, move only `<profile>/local-ai/v1` to an owner-controlled backup, and import again if needed. Restoring that backup at the same path restores the previous version. Keep user-data, external model sources and the Python environment intact. The experimental adapter is excluded from installed mode.

## Reproduce the development environment

From the repository root, with at least 3 GB free disk and adequate available unified memory:

```sh
python3 -m venv .local-ai-venv
.local-ai-venv/bin/python -m pip install -r scripts/local-ai/requirements.lock.txt
.local-ai-venv/bin/python scripts/local-ai/download.py
python3 scripts/local-ai/prepare_dataset.py
.local-ai-venv/bin/python scripts/local-ai/evaluate.py --output /tmp/sneak-base.json
bash scripts/local-ai/train.sh
.local-ai-venv/bin/python scripts/local-ai/evaluate.py --adapter .local-ai/adapter --output /tmp/sneak-adapter.json
npm start
```

Downloads are an explicit setup operation, never an app-start action. The downloader pins and records the immutable revision above before downloading. It does not use a Hugging Face credential or remote model code. Dependencies were installed into the project-only environment. The pinned MLX 0.32.5, MLX Metal 0.32.5 and MLX-LM 0.32.2 distributions include MIT license files. Retain those notices with any future redistribution and review the locked transitive dependencies separately. The environment in this checkpoint is owner-provisioned and no persistent service is installed.

In **Settings → AI Providers → Sneak-Peek AI & local API**, click **Start local model**. Then explicitly choose **Sneak-Peek AI · Qwen3 1.7B (pretrained)** using the existing model/default-model controls. Starting does not change the selected model. The optional adapter checkbox is for evaluation, not a quality-approved default. Stop releases the owned process and stops the API. Relaunch preserves provider configuration and API-key hashes but intentionally leaves both services stopped.

The managed subprocess binds only to a system-assigned port on `127.0.0.1` and requires a fresh transport credential held in Electron main-process and worker memory. The picker stores provider metadata alone. Do not share that transport credential. For programmatic use, use the separately scoped Intelligence API, not the inference transport.

Runtime limits: 4,096 input tokens, 512 generated tokens in the application provider template, one inference job at a time, 90-second inference deadline, 10-second stalled-client limit. Oversized context is rejected; output-limit termination is an incomplete-answer error, never a completed answer. Extensive code beyond these limits requires a more capable selected model; it is not silently truncated into a successful answer. This checkpoint does not automatically change model settings or substitute another model.

The upstream tokenizer template in this snapshot ignores `enable_thinking=False`. The adapter uses an explicit empty `<think>` prefix consistently for evaluation, serving and training completions; initial failed reasoning-heavy outputs are retained in the evidence folder.

## Files and reproducibility

- `.local-ai/base/`: pretrained quantized weights, tokenizer and upstream card.
- `.local-ai/model.json`: upstream revision manifest.
- `.local-ai/adapter/`: 24/48-step adapters, final adapter, training configuration.
- `adapter-manifest.json`: final adapter hash and rejection status.
- `data/train.jsonl`, `data/valid.jsonl`, `data/heldout.jsonl`: original CC0 synthetic examples. Held-out questions and rubric are never loaded by the trainer.
- `data/manifest.json`: version, split sizes and hashes.
- `requirements.lock.txt`: exact project Python dependencies from this run.
- `train.sh`: fixed seed, 48 iterations, batch 1, four LoRA layers, rank 8, learning rate 5e-5, sequence length 256, gradient checkpointing, prompt masking.
- `data/desktop-holdout.jsonl`: additional frozen synthetic Desktop cases, supplied evidence and per-case scoring criteria.
- `evaluate.py`: raw answers and token/latency/Metal-memory measurements. Lexical checks are explicitly partial. Perform semantic review before choosing any candidate.

Training validation loss fell from 6.919 to 1.356 at step 24, then rose to 1.422 at step 48. This is not evidence of improved held-out quality. Only the final adapter was compared on the held-out set; selecting a checkpoint by repeatedly tuning to that set would contaminate the comparison.

On this M4/16-GB Mac, assets use approximately 903 MB and the Python environment 488 MB. Inference Metal peak was approximately 1.18 GB; that is not total process or system RAM. Sustained thermal/battery testing and training peak-memory profiling are still pending.
