/** Network chunks are not event boundaries; retain partial lines and UTF-8 state. */
export async function* readCustomStreamLines(body: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder=new TextDecoder();let pending='';
  for await(const chunk of body){
    pending+=decoder.decode(chunk,{stream:true});
    let index:number;
    while((index=pending.indexOf('\n'))>=0){yield pending.slice(0,index).replace(/\r$/,'');pending=pending.slice(index+1);}
    if(pending.length>2*1024*1024)throw new Error('Custom provider event exceeds safe size');
  }
  pending+=decoder.decode();if(pending)yield pending;
}
/** Our bounded inference transport must explicitly finish; never accept a truncated stream. */
export function checkLocalStreamEvent(line:string):boolean {
  if(!line.startsWith('data:'))return false;
  const data=line.slice(5).trim();if(data==='[DONE]')return true;
  let event:any;try{event=JSON.parse(data);}catch{throw new Error('Local model returned a malformed stream');}
  if(event.error)throw new Error('Local model generation failed');
  const reason=event.choices?.[0]?.finish_reason;
  if(reason&&reason!=='stop')throw new Error('Local model reached its output limit; answer is incomplete');
  return false;
}
