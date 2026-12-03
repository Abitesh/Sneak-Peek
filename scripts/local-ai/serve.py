"""Bounded MLX inference transport, not an Intelligence Engine. Loopback + ephemeral bearer only."""
import argparse,json,os,secrets,sys,threading,time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import mlx.core as mx
from mlx_lm import load,stream_generate
from mlx_lm.sample_utils import make_sampler
p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=43128);p.add_argument('--adapter',action='store_true');p.add_argument('--model-dir',type=Path);p.add_argument('--adapter-dir',type=Path);a=p.parse_args()
secret=os.environ.pop('SNEAK_PEEK_INFERENCE_TOKEN','')
if len(secret)<32:raise SystemExit('Missing transport authorization')
if os.environ.pop('SNEAK_PEEK_WATCH_PARENT','')=='1':
 def watch_parent():
  sys.stdin.buffer.read(1)
  os._exit(0)
 threading.Thread(target=watch_parent, daemon=True).start()
root=Path(__file__).resolve().parents[2]
mx.set_cache_limit(256*1024*1024)
model,tokenizer=load(str(a.model_dir or root/'.local-ai/base'),adapter_path=str(a.adapter_dir or root/'.local-ai/adapter') if a.adapter else None)
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def reply(self,code,body):
  data=json.dumps(body).encode();self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def allowed(self):
  return not self.headers.get('Origin') and self.headers.get('Host') in [f'127.0.0.1:{self.server.server_port}'] and secrets.compare_digest(self.headers.get('Authorization',''),f'Bearer {secret}')
 def do_GET(self):
  if not self.allowed():return self.reply(401,{'error':'unauthorized'})
  if self.path!='/v1/models':return self.reply(404,{'error':'unsupported_endpoint'})
  return self.reply(200,{'data':[{'id':'sneak-peek-ai','upstream':'Qwen/Qwen3-1.7B-MLX-4bit','adapter':a.adapter,'context_limit':4096}]})
 def do_POST(self):
  self.connection.settimeout(10)
  if not self.allowed():return self.reply(401,{'error':'unauthorized'})
  if self.path!='/v1/chat/completions':return self.reply(404,{'error':'unsupported_endpoint'})
  try:
   size=int(self.headers.get('Content-Length','0'))
   if size<1 or size>65536:return self.reply(413,{'error':'request_too_large'})
   request=json.loads(self.rfile.read(size));messages=request.get('messages')
   if request.get('model')!='sneak-peek-ai' or not isinstance(messages,list) or not 1<=len(messages)<=40:raise ValueError()
   if any(not isinstance(m,dict) or m.get('role') not in ['user','assistant','system'] or not isinstance(m.get('content'),str) for m in messages):raise ValueError()
   prompt=tokenizer.apply_chat_template(messages,tokenize=False,add_generation_prompt=True,enable_thinking=False)+"<think>\n\n</think>\n\n"
   if len(tokenizer.encode(prompt))>4096:return self.reply(400,{'error':'context_limit_exceeded'})
   maximum=request.get('max_tokens',512)
   if not isinstance(maximum,int) or not 1<=maximum<=1024:return self.reply(400,{'error':'max_tokens_must_be_1_to_1024'})
  except (ValueError,TypeError):return self.reply(400,{'error':'invalid_request'})
  streaming=request.get('stream') is True;answer='';start=time.monotonic();last=None
  try:
   if streaming:self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
   for result in stream_generate(model,tokenizer,prompt=prompt,max_tokens=maximum,sampler=make_sampler(temp=0)):
    last=result;answer+=result.text
    if time.monotonic()-start>90:raise TimeoutError()
    if streaming:self.wfile.write(('data: '+json.dumps({'choices':[{'delta':{'content':result.text},'finish_reason':None}]})+'\n\n').encode());self.wfile.flush()
   if streaming:
    self.wfile.write(('data: '+json.dumps({'choices':[{'delta':{},'finish_reason':last.finish_reason}]})+'\n\ndata: [DONE]\n\n').encode());self.wfile.flush()
   else:self.reply(200,{'choices':[{'message':{'role':'assistant','content':answer},'finish_reason':last.finish_reason}],'usage':{'prompt_tokens':last.prompt_tokens,'completion_tokens':last.generation_tokens}})
  except (BrokenPipeError,ConnectionResetError,TimeoutError):pass
  finally:mx.clear_cache()
server=HTTPServer(('127.0.0.1',a.port),Handler);server.timeout=1
print(json.dumps({'ready':True,'port':server.server_port,'adapter':a.adapter}),flush=True)
try:server.serve_forever()
finally:server.server_close()
