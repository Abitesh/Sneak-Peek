/** Opt-in document OCR using locally provisioned tools. No screen capture,
 * provider dispatch, shell, network fetch or automatic installation. */
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { formatExtractedPdfPages } from './DocumentExtractionCoverage';

const MAX_PDF_PAGES = 24;
const MAX_OCR_PAGES = 8;
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const MAX_PAGE_TEXT = 60_000;
const TOTAL_MS = 90_000;
const MIN_MEAN_CONFIDENCE = 60;
const TOOL_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
export class DocumentOcrError extends Error {
  constructor(message: string) { super(message); this.name='DocumentOcrError'; }
}

function findTool(name: 'pdftoppm'|'tesseract'): string | undefined {
  // Do not search cwd or a renderer-controlled PATH; local tools are an
  // explicit user-provisioned dependency, not downloaded code.
  if (process.platform !== 'darwin' && process.platform !== 'linux') return;
  for (const dir of TOOL_DIRS) {
    const candidate=path.join(dir,name);
    try { if (fs.statSync(candidate).isFile()) {fs.accessSync(candidate,fs.constants.X_OK);return candidate;} } catch { /* try next */ }
  }
}
export function localDocumentOcrAvailable(): boolean {return Boolean(findTool('pdftoppm')&&findTool('tesseract'));}

/** Missing/duplicate/out-of-range observations do not manufacture coverage. */
export function missingPdfPages(input: readonly unknown[], pageCount: number): number[] {
  if (!Number.isSafeInteger(pageCount)||pageCount<1||pageCount>MAX_PDF_PAGES) throw new DocumentOcrError('Local OCR supports PDFs of up to 24 pages. Split this file before retrying.');
  const readable=new Set<number>();
  for(const item of input){const p=item as {num?:number;text?:unknown}|null;if(p&&Number.isSafeInteger(p.num)&&p.num!>=1&&p.num!<=pageCount&&typeof p.text==='string'&&p.text.trim())readable.add(p.num!);}
  return Array.from({length:pageCount},(_,i)=>i+1).filter(n=>!readable.has(n));
}

/** Parse Tesseract TSV word observations, retaining line order. The confidence
 * threshold is a conservative heuristic, not a guarantee of transcription accuracy. */
export function parseLocalOcrTsv(tsv: string): string | undefined {
  const lines=new Map<string,string[]>();let sum=0, count=0, chars=0;
  for(const row of tsv.split(/\r?\n/)){
    const cols=row.split('\t');
    if(cols.length<12||cols[0]!=='5')continue;
    const word=cols.slice(11).join('\t').trim(), confidence=Number(cols[10]);
    if(!word||!Number.isFinite(confidence)||confidence<0||confidence>100)continue;
    chars+=word.length+1;if(chars>MAX_PAGE_TEXT)return;
    const key=cols.slice(1,5).join(':');const words=lines.get(key)??[];words.push(word);lines.set(key,words);sum+=confidence;count++;
  }
  if(!count||sum/count<MIN_MEAN_CONFIDENCE)return;
  return [...lines.values()].map(words=>words.join(' ')).join('\n').replace(/\[Page\s+\d+\]/gi,match=>`[Quoted ${match.slice(1)}`);
}

export function mergeLocalOcrPages(input: readonly unknown[], pageCount: number, recovered: ReadonlyMap<number,string>) {
  const missing=new Set(missingPdfPages(input,pageCount));
  const pages=[...input];
  for(const [num,text] of recovered){if(missing.has(num)&&text.trim())pages.push({num,text:`[Local OCR transcription — may contain recognition errors]\n${text}`});}
  return formatExtractedPdfPages(pages,pageCount);
}

let running=false;
function runTool(file:string,args:string[],dir:string,deadline:number,maxBuffer:number):Promise<string> {
  const timeout=Math.min(30_000,deadline-Date.now());
  if(timeout<=0)return Promise.reject(new DocumentOcrError('Local OCR exceeded its time budget. Split the document and retry.'));
  return new Promise((resolve,reject)=>{
    execFile(file,args,{cwd:dir,env:{PATH:TOOL_DIRS.join(path.delimiter),HOME:dir,TMPDIR:dir,LANG:'C',OMP_THREAD_LIMIT:'1'},timeout,killSignal:'SIGKILL',maxBuffer,windowsHide:true,encoding:'utf8'},(error,stdout)=>{
      if(error)reject(new DocumentOcrError('Local OCR could not process a page. Check the installed tools and English language data, or supply a searchable PDF.'));
      else resolve(stdout);
    });
  });
}

/** Uses exactly the parsed byte snapshot, never reopens a mutable original.
 * At most one OCR operation per process and at most eight missing pages. */
export async function recoverLocalPdfPages(binary: Buffer, input: readonly unknown[], pageCount: number) {
  const missing=missingPdfPages(input,pageCount);
  if(!missing.length)return formatExtractedPdfPages(input,pageCount);
  if(missing.length>MAX_OCR_PAGES||binary.length>MAX_PDF_BYTES)throw new DocumentOcrError('Local OCR supports at most 8 missing pages per PDF, up to 50 MB. Split the file and retry.');
  const render=findTool('pdftoppm'),recognize=findTool('tesseract');
  if(!render||!recognize)throw new DocumentOcrError('Local PDF OCR requires installed Poppler (pdftoppm) and Tesseract with English language data on macOS or Linux. No tools are installed automatically.');
  if(running)throw new DocumentOcrError('Another document OCR operation is active. Retry after it finishes.');
  running=true;let dir:string|undefined;
  try{
    dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'sneak-document-ocr-'));
    await fs.promises.chmod(dir,0o700);
    const pdf=path.join(dir,'input.pdf');await fs.promises.writeFile(pdf,binary,{mode:0o600});
    const prefix=path.join(dir,'page'), image=prefix+'.png', deadline=Date.now()+TOTAL_MS;
    const recovered=new Map<number,string>();
    for(const page of missing){
      await runTool(render,['-f',String(page),'-l',String(page),'-scale-to','2400','-png','-singlefile',pdf,prefix],dir,deadline,512*1024);
      const stat=await fs.promises.stat(image);if(!stat.isFile()||stat.size>16*1024*1024)throw new DocumentOcrError('Rendered OCR page exceeded its size limit.');
      const tsv=await runTool(recognize,[image,'stdout','-l','eng','--psm','3','tsv'],dir,deadline,2*1024*1024);
      const text=parseLocalOcrTsv(tsv);if(text)recovered.set(page,text);
      await fs.promises.unlink(image);
    }
    return mergeLocalOcrPages(input,pageCount,recovered);
  }finally{
    try{if(dir)await fs.promises.rm(dir,{recursive:true,force:true});}finally{running=false;}
  }
}
