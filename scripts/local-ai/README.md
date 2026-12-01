# Sneak-Peek AI local development

This is an optional Apple Silicon development integration. It does not replace the canonical Intelligence Engine or the selected provider. Installed-app distribution and Windows MLX are not supported by this checkpoint.

## Status and quality

The upstream model is **Qwen/Qwen3-1.7B-MLX-4bit**, Apache-2.0, immutable revision `21457c6f51ed54a7c16e988c0844db973815c137`. It is a 4-bit pretrained checkpoint, not a foundation model authored by Sneak-Peek. Original model card: https://huggingface.co/Qwen/Qwen3-1.7B-MLX-4bit . Runtime: https://github.com/ml-explore/mlx-lm . Retain upstream attribution and license when distributing assets.

A real 48-step QLoRA adapter was trained on 24 original synthetic examples, with four validation examples and 12 separate held-out evaluation cases. It is **experimental and not recommended**: assistant-reviewed factual/completeness results were 7/12 for the base and 5/12 for the adapter. Both fail the production quality target. Keyword checks overestimate quality and are not the acceptance metric. Never use a model's text as a source-authorization decision; the canonical engine still enforces permissions. No personal documents, conversations, transcripts or credentials were used for training.

## Reproduce on an Apple Silicon Mac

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

Downloads are an explicit setup operation, never an app-start action. The downloader pins and records the immutable revision above before downloading. It does not use a Hugging Face credential or remote model code. Dependencies were installed into the project-only environment. No persistent service is installed.

In **Settings → AI Providers → Sneak-Peek AI & local API**, click **Start local model**. Then explicitly choose **Sneak-Peek AI · Qwen3 1.7B (pretrained)** using the existing model/default-model controls. Starting does not change the selected model. The optional adapter checkbox is for evaluation, not a quality-approved default. Stop releases the owned process and stops the API. Relaunch preserves provider configuration and API-key hashes but intentionally leaves both services stopped.

The model subprocess binds only `127.0.0.1:43128` and requires a random transport credential stored through the existing credential manager. Do not share that transport credential. For programmatic use, use the separately scoped Intelligence API, not the inference transport.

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
- `evaluate.py`: raw answers and token/latency/Metal-memory measurements. Lexical checks are explicitly partial. Perform semantic review before choosing any candidate.

Training validation loss fell from 6.919 to 1.356 at step 24, then rose to 1.422 at step 48. This is not evidence of improved held-out quality. Only the final adapter was compared on the held-out set; selecting a checkpoint by repeatedly tuning to that set would contaminate the comparison.

On this M4/16-GB Mac, assets use approximately 903 MB and the Python environment 488 MB. Inference Metal peak was approximately 1.18 GB; that is not total process or system RAM. Sustained thermal/battery testing and training peak-memory profiling are still pending.
