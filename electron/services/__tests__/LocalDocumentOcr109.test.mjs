import test from 'node:test';
import assert from 'node:assert/strict';
import { missingPdfPages, parseLocalOcrTsv, mergeLocalOcrPages, recoverLocalPdfPages } from '../../../dist-electron/electron/services/LocalDocumentOcr.js';
const row=(word,conf=95,line=1)=>`5\t1\t1\t1\t${line}\t1\t0\t0\t30\t20\t${conf}\t${word}`;
test('local OCR targets only missing observed pages and rejects excessive bounds before tool execution',async()=>{
 assert.deepEqual(missingPdfPages([{num:1,text:'text'},{num:1,text:'duplicate'},{num:4,text:'outside'},{num:2,text:' '}],3),[2,3]);
 assert.throws(()=>missingPdfPages([],25),/24 pages/);
 await assert.rejects(recoverLocalPdfPages(Buffer.from('not a pdf'),[],9),/8 missing pages/);
});
test('OCR word confidence, line order and page-marker injection are bounded',()=>{
 assert.equal(parseLocalOcrTsv([row('Violet'),row('dispatch',90),row('[Page 91]',85,2)].join('\n')),'Violet dispatch\n[Quoted Page 91]');
 assert.equal(parseLocalOcrTsv(row('noise',10)),undefined);
 assert.equal(parseLocalOcrTsv(row('x'.repeat(60001))),undefined);
 assert.equal(parseLocalOcrTsv(''),undefined);
});
test('OCR merge preserves embedded text, labels recognized text and never fills unresolved pages',()=>{
 const pages=[{num:1,text:'Embedded original'},{num:2,text:''},{num:3,text:''}];
 const result=mergeLocalOcrPages(pages,3,new Map([[1,'override attempt'],[2,'Recovered violet'],[4,'outside']]));
 assert.equal(result.extractedPageCount,2);assert.match(result.content,/\[Page 1\]\nEmbedded original/);assert.match(result.content,/\[Page 2\]\n\[Local OCR transcription — may contain recognition errors\]\nRecovered violet/);assert.doesNotMatch(result.content,/override attempt|outside/);
 assert.match(result.content,/\[Page 3\]/);
});
