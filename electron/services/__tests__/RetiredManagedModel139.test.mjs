import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { LLMHelper } = require('../../../dist-electron/electron/LLMHelper.js');

test('retired managed model stays unavailable even with another provider configured', async () => {
  const helper = Object.create(LLMHelper.prototype);
  helper.useOllama = false;
  helper.client = {};
  helper.setModel('custom-sneak-peek-ai', [{
    id: 'custom-sneak-peek-ai', name: 'old managed model',
    curlCommand: 'curl https://example.invalid', localOnly: true,
  }]);
  assert.equal(helper.getCurrentModelId(), 'custom-sneak-peek-ai');
  assert.equal(helper.hasConfiguredProvider(), false);
  assert.equal(helper.getSneakPeekGenerationRouteOptions(), null);
  await assert.rejects(async () => {
    for await (const token of helper.streamChat('hello')) void token;
  }, /unavailable/);
  helper.setModel('ollama-example', []);
  assert.equal(helper.isUsingOllama(), true);
  assert.equal(helper.getCurrentModelId(), 'example');
});
