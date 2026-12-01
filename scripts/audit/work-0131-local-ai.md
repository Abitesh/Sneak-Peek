# WORK-0131 — Change 18 / F1 local model checkpoint

Date: 2026-12-01. TASK-0021. Status: In progress; working local integration and real experimental adapter, quality acceptance failed.

## Research and selection

Actual host: Apple M4, 16 GiB unified memory, 10 logical CPU cores, macOS 26.4.1 (25E253), approximately 40 GiB free at setup. Existing Ollama 0.33 and llama3.2:3b (Q4_K_M, 2.019 GB) plus nomic embedding retained. No existing model or selected owner configuration removed or changed.

Reviewed official Qwen, Llama, Gemma and Mistral cards and MLX documentation. Selected official Qwen/Qwen3-1.7B-MLX-4bit, Apache-2.0 revision 21457c6f51ed54a7c16e988c0844db973815c137 for a small memory-appropriate Apple Metal experiment. This was a bounded engineering choice, not a proven best model across all candidates. No broad model downloads or paid providers. Existing Ollama remains available. MLX supports local quantized-base LoRA on this Apple GPU; CUDA not used. llama.cpp/GGUF and PyTorch remain alternatives, not additional installed runtimes in this assignment.

Sources: [official model card](https://huggingface.co/Qwen/Qwen3-1.7B-MLX-4bit), [MLX-LM](https://github.com/ml-explore/mlx-lm), [LoRA workflow](https://github.com/ml-explore/mlx-lm/blob/main/mlx_lm/LORA.md), [Llama 3.2 card](https://huggingface.co/meta-llama/Llama-3.2-3B-Instruct), [Gemma 3 card](https://huggingface.co/google/gemma-3-1b-it), [Ministral card](https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512).

## Local inference and dataset

Project-only Python 3.13 environment: MLX-LM 0.32.2, MLX/Metal 0.32.5, full frozen dependency list in scripts/local-ai/requirements.lock.txt. Pinned snapshot downloader does not use owner HF credentials or remote model code. Model/environment occupy about 903/488 MB. Original CC0 synthetic train24/valid4/heldout12 with hashes; no private application data. Held-out evaluation is outside the trainer's expected test.jsonl so it is not loaded during optimization.

The initial 12-case run exposed a tokenizer-template mismatch: enable_thinking=False is ignored by this particular snapshot. Reasoning-heavy/truncated outputs retained. Corrected serving/evaluation uses an explicit empty thinking prefix; no weights silently substituted. Initial failed trainer attempt loaded evaluation-rubric JSON as training-format test data; renamed heldout file and retained the failed log.

## Actual training

48 iterations, batch1, four layers, rank8, 4-bit frozen base, 1.245M trainable parameters (0.072%), max sequence256, learning rate5e-5, gradient checkpointing, masked prompts, seed17. Validation loss6.919 →1.356 at24 →1.422 at48. Real adapters at24/48 and final adapters.safetensors (~4.8MB); final hash in adapter-manifest.json. No remote telemetry/training. Sustained thermal/battery and training peak-memory telemetry not collected; inference Metal peak is not total RAM.

## Held-out comparison (same 12 cases, greedy, max220 tokens)

| Metric | Base, nonthinking | Final adapter |
|---|---:|---:|
| Assistant-reviewed correctness AND completeness | 7/12 (58.3%) | 5/12 (41.7%) |
| Completion p50 | 1.050s | 0.822s |
| Completion p95 | 5.766s | 1.710s |
| First emitted text p95 | 0.383s | 0.616s |
| Model load, filesystem cache uncontrolled | 1.423s | 1.388s |
| Total prompt tokens | 682 | 682 |
| Total generated tokens | 576 | 261 |
| Metal peak | 1.184GB | 1.183GB |
| Truncated cases | bounded-queue definition | none |

Rubric: answer every requested part, technically accurate, no invented personal/project implementation claims, respects authorization and format. This is assistant review of raw outputs, not independent human evaluation; lexical heuristics are retained separately and overestimate quality. Base fails bounded queue, personal decision, unsupported index claim, LIFO definition, revoked-source instruction. Adapter additionally fails requested two-sentence format and explanation of binary-search complexity, and explicitly misstates revoked-secret permission. API/engine authorization is independent of model wording. The small tuning run is **rejected for promotion**. The pretrained option remains default within the new feature, but also fails production quality acceptance. Existing owner model unchanged.

These are direct inference timings, not renderer paint or matched historical interview results. No 90%/2/3/6-second product acceptance claimed. A fast wrong answer does not pass.

## Integration

Existing CustomProvider registry, credential manager, model picker and canonical engine are reused. Sneak-Peek AI preserves upstream identity and labels pretrained vs experimental LoRA. Explicit Settings start/stop owns a loopback-only bearer-protected MLX subprocess, 4096-input-token limit, bounded output, no cloud fallback. Public app API and desktop continue through canonical planning/retrieval/verification. Streaming fragmentation and incomplete local output now fail correctly. No new RAG pipeline or memory store. Packaged model installation/distribution is not implemented; source development setup is documented.

Actual app/API and final regression evidence: WORK-0133. Expanded dataset, untouched external holdout, stronger local candidate comparison, multilingual/context-length tests, physical-device and installed-platform acceptance remain open. Do not mark F1 Verified.
