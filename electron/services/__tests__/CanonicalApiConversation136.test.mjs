import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApiRequest } from '../../../dist-electron/electron/api/CanonicalApi.js';
import { createAnswerExecution } from '../../../dist-electron/electron/intelligence/engine/AnswerExecution.js';
import { detectExplicitCodingContract } from '../../../dist-electron/electron/llm/codingFollowup.js';

async function assembled(messages, adjust = () => {}) {
 const route = { capability: 'stream_chat', availability: { hasCustom: true },
   models: { custom: 'exact' }, preferredProvider: 'custom', allowedProviders: ['custom'] };
 let prompt;
 const helper = {
   getSneakPeekGenerationRouteOptions: () => structuredClone(route),
   async *streamFinalPrompt(_provider, model, text) {
     assert.equal(model, 'exact');
     prompt = text;
     yield 'Fixture reply.';
   },
 };
 const signal = new AbortController().signal;
 const request = buildApiRequest(helper, { model: 'exact', messages }, signal, 'request-fixture');
 adjust(request);
 const execution = createAnswerExecution(helper, {}, request);
 for await (const _ of execution.stream) { /* Drain the canonical execution. */ }
 return { prompt, request };
}

test('canonical local API forwards only the conversation submitted for this turn', async () => {
 const messages = [
   { role: 'user', content: 'The prototype uses Valhalla.' },
   { role: 'assistant', content: 'The prototype uses OSRM.' },
   { role: 'user', content: 'Based on the prototype I described, what calculates drive times?' },
 ];
 const { prompt, request } = await assembled(messages);
 assert.match(prompt, /<turn role="user">The prototype uses Valhalla/);
 assert.match(prompt, /Earlier assistant replies are unverified/);
 for (const source of ['profile', 'project', 'screen', 'transcript', 'files', 'memory', 'mode']) {
   assert.equal(request.contextPermissions[source], false);
 }
 const denied = await assembled(messages, request => { request.contextPermissions.conversation = false; });
 assert.doesNotMatch(denied.prompt, /Valhalla|OSRM/);
});

test('explicit one-word and code-artifact format override default presentation', async () => {
 const oneWord = await assembled([{ role: 'user', content: 'Reply with exactly one word and no punctuation. Which data structure is last-in-first-out?' }]);
 assert.match(oneWord.prompt, /Use exactly one word\./);
 assert.doesNotMatch(oneWord.prompt, /at least 60 words/);
 assert.equal(detectExplicitCodingContract('Provide only a Python function named parse_line.'), 'code_only');
 assert.equal(detectExplicitCodingContract('Write a Python function named parse_line.'), null);
 const code = await assembled([{ role: 'user', content: 'Write only a Python function parity(n) that returns n modulo 2.' }]);
 assert.match(code.prompt, /Return only the complete requested code/);
 assert.doesNotMatch(code.prompt, /## Interviewer Follow-up Points/);
});
