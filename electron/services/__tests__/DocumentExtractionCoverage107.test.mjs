import test from 'node:test';
import assert from 'node:assert/strict';
import { extractionNeedsOcr,incompletePageExtraction,formatExtractedPdfPages } from '../../../dist-electron/electron/services/DocumentExtractionCoverage.js';
test('partial and zero extraction are not complete even with some readable text',()=>{
  assert.equal(incompletePageExtraction(4,3),true);assert.equal(incompletePageExtraction(4,0),true);assert.equal(extractionNeedsOcr('[Page 1]\nReadable',2,1),true);
});
test('unknown and complete page counts stay distinct from incomplete observations',()=>{
  assert.equal(incompletePageExtraction(4,undefined),false);assert.equal(incompletePageExtraction(4,4),false);assert.equal(extractionNeedsOcr('ordinary text',undefined,undefined),false);assert.equal(extractionNeedsOcr('[Page 1]\n\n[Page 2]'),true);
});
test('duplicate and out-of-range PDF pages do not inflate coverage',()=>{
  const result=formatExtractedPdfPages([{num:3,text:'third'},{num:1,text:''},{num:1,text:'first'},{num:1,text:'duplicate'},{num:9,text:'invalid'},{num:0,text:'invalid'}],3);
  assert.deepEqual(result,{content:'[Page 1]\nfirst\n\n[Page 3]\nthird',extractedPageCount:2});assert.equal(extractionNeedsOcr(result.content,3,result.extractedPageCount),true);
});
