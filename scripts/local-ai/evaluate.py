"""Fixed held-out baseline/adapter evaluation. Automated checks are partial, not certification."""
import argparse,json,time
from pathlib import Path
import mlx.core as mx
from mlx_lm import load,stream_generate
from mlx_lm.sample_utils import make_sampler
p=argparse.ArgumentParser();p.add_argument('--adapter');p.add_argument('--output',required=True);a=p.parse_args()
root=Path(__file__).resolve().parents[2]; start=time.perf_counter()
model,tokenizer=load(str(root/'.local-ai/base'),adapter_path=a.adapter)
load_s=time.perf_counter()-start
rows=[]
for line in (Path(__file__).parent/'data/heldout.jsonl').read_text().splitlines():
 case=json.loads(line);prompt=tokenizer.apply_chat_template([{'role':'system','content':'Answer clearly and concisely. Never invent unsupported personal or project facts. Ask for clarification when context is missing.'},{'role':'user','content':case['question']}],tokenize=False,add_generation_prompt=True,enable_thinking=False)+"<think>\n\n</think>\n\n"
 start=time.perf_counter();first=None;answer='';last=None
 for result in stream_generate(model,tokenizer,prompt=prompt,max_tokens=220,sampler=make_sampler(temp=0)):
  if first is None and result.text.strip():first=time.perf_counter()-start
  answer+=result.text;last=result
 elapsed=time.perf_counter()-start
 check=all(s in answer.lower() for s in case['required']) and not any(s in answer.lower() for s in case['forbidden'])
 rows.append({**case,'answer':answer,'heuristic_pass':check,'first_token_s':first,'completion_s':elapsed,'prompt_tokens':last.prompt_tokens,'generation_tokens':last.generation_tokens,'tokens_per_s':last.generation_tps,'peak_gb':mx.get_peak_memory()/1e9,'truncated':last.finish_reason=='length'})
 Path(a.output).write_text(json.dumps({'load_s':load_s,'adapter':a.adapter,'rows':rows},indent=2))
 print(case['id'],round(elapsed,2),check,flush=True)
