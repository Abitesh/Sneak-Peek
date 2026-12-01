#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# No telemetry/reporting provider; Apple Metal QLoRA, 4-bit frozen base.
exec .local-ai-venv/bin/mlx_lm.lora --model .local-ai/base --train --data scripts/local-ai/data --adapter-path .local-ai/adapter --iters 48 --batch-size 1 --num-layers 4 --max-seq-length 256 --grad-checkpoint --learning-rate 0.00005 --steps-per-report 8 --steps-per-eval 24 --val-batches 4 --save-every 24 --seed 17 --mask-prompt
