"""Download only the selected official, immutable, Apache-2.0 MLX snapshot."""
import json
from pathlib import Path
from huggingface_hub import HfApi, snapshot_download
root = Path(__file__).resolve().parents[2] / '.local-ai'
root.mkdir(exist_ok=True)
repo = 'Qwen/Qwen3-1.7B-MLX-4bit'
revision = '21457c6f51ed54a7c16e988c0844db973815c137'
info = HfApi().model_info(repo, revision=revision, token=False)
manifest = {'upstream': repo, 'revision': info.sha, 'license': 'Apache-2.0', 'kind': 'pretrained-quantized', 'path': str(root / 'base')}
(root / 'model.json').write_text(json.dumps(manifest, indent=2))
snapshot_download(repo, revision=info.sha, token=False, local_dir=root / 'base', max_workers=2,
                  allow_patterns=['*.json', '*.safetensors', '*.txt', '*.jinja', 'README.md', 'LICENSE*'])
print(json.dumps(manifest))
