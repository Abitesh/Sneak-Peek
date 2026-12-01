import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RetainedMemoryStore } from '../../../dist-electron/electron/intelligence/memory/RetainedMemoryStore.js';
import { parseSavedMemoryQuery } from '../../../dist-electron/electron/intelligence/memory/RetainedMemoryTypes.js';
import { SneakPeekIntelligenceEngine } from '../../../dist-electron/electron/intelligence/engine/SneakPeekIntelligenceEngine.js';
import { buildGlobalRagRequest, streamRagEngineAnswer } from '../../../dist-electron/electron/intelligence/engine/RagIpcStream.js';
import { HindsightClientAdapter } from '../../../dist-electron/electron/intelligence/memory/HindsightClientAdapter.js';
import { meetingMemorySourcePolicy, meetingMemoryDocumentId, memorySourceRevision } from '../../../dist-electron/electron/intelligence/memory/MeetingMemoryAuthority.js';
import { SessionPreparationStore, preparedSources } from '../../../dist-electron/electron/session/SessionPreparation.js';
import { appendConversationTurn, clearConversationState, getRecentConversationTurns } from '../../../dist-electron/electron/context-intelligence/question/conversation-state-store.js';

import { FakeClock } from '../autoAnswer/__tests__/fakeClock.mjs';
import { SimpleAutoAnswerEngine, STABILITY_MS } from '../../../dist-electron/electron/intelligence/autoAnswer/SimpleAutoAnswer.js';
import { LiveSpeechFinals } from '../../../dist-electron/electron/audio/LiveSpeechFinals.js';
import { GenerationController } from '../../../dist-electron/electron/intelligence/engine/GenerationController.js';

const Database = createRequire(import.meta.url)('better-sqlite3');
const day = 86_400_000;
const note = { category: 'fact', topic: 'Primary database', text: 'PostgreSQL', expiresInDays: 90 };
function fixture(t, filename = ':memory:') {
  const db = new Database(filename);
  t.after(() => { if (db.open) db.close(); });
  const projects = new Map(), meetings = new Map();
  const config = { enabled: true, now: 1700000000000 };
  const authority = { enabled: () => config.enabled,
    projectRevision: id => projects.get(id), meetingRevision: id => meetings.get(id) };
  return { db, projects, meetings, config, authority, memory: new RetainedMemoryStore(db, authority, () => config.now) };
}

test('explicit opt-in, SQLite restart, correction, historical comparison and deletion', t => {
  const directory = mkdtempSync(join(tmpdir(), 'sneak-memory-test-'));
  let initial, reopened;
  // Windows will not remove a directory with an open SQLite handle. Close
  // both handles before removal, including when an assertion fails early.
  t.after(() => {
    try {
      if (reopened?.open) reopened.close();
    } finally {
      try {
        if (initial?.db.open) initial.db.close();
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  });
  const filename = join(directory, 'memory.db');
  initial = fixture(t, filename);
  const { db, memory, config, authority } = initial;
  config.enabled = false;
  assert.throws(() => memory.save(note), /enable/i);
  config.enabled = true;
  const { id } = memory.save({ ...note, text: 'MongoDB' });
  db.close();
  reopened = new Database(filename);
  const state = new RetainedMemoryStore(reopened, authority, () => config.now);
  assert.equal(state.recall('database')[0].text, 'MongoDB');
  assert.equal(state.recall('impossible-topic').length, 0);
  const corrected = state.save({ ...note, id });
  assert.equal(corrected.revision, 2);
  assert.equal(state.recall('MongoDB').length, 0);
  state.save({ ...note, topic: 'Historical database migration', text: 'Moved from MongoDB to PostgreSQL' });
  assert.deepEqual(state.recall('migration').map(entry => entry.text), ['Moved from MongoDB to PostgreSQL']);
  assert.equal(state.recall('primary database')[0].id, id);
  assert.equal(state.recall('primary database')[0].lastAccessAt, config.now);
  state.remove(id);
  assert.ok(!state.list().some(entry => entry.id === id));
  state.clear();
  assert.deepEqual(state.list(), []);
});

test('scope, revision, expiry and cancellation fail closed across similar projects and deleted meetings', t => {
  const { projects, meetings, memory, config } = fixture(t);
  projects.set('map', '1');
  projects.set('map-plus', '2');
  meetings.set('planned', '3');
  const projectNote = { ...note, category: 'project-reference', projectId: 'map' };
  memory.save(projectNote);
  memory.save({ ...projectNote, projectId: 'map-plus', text: 'Unrelated vendor database' });
  memory.save({ ...note, category: 'meeting-decision', meetingId: 'planned' });
  assert.throws(() => memory.save({ ...note, text: 'sk-proj-thiskeymustneverbeaccepted999' }), /credentials/);
  assert.equal(memory.recall('database').length, 0);
  assert.deepEqual(memory.recall('database', { projectId: 'map' }).map(entry => entry.text), ['PostgreSQL']);
  assert.equal(memory.recall('database', { meetingId: 'planned' }).length, 1);
  meetings.delete('planned');
  projects.set('map', 'new-rev');
  projects.delete('map-plus');
  assert.equal(memory.recall('database', { projectId: 'map' }).length, 0);
  assert.equal(memory.recall('database', { meetingId: 'planned' }).length, 0);
  assert.equal(memory.list().filter(entry => entry.text).length, 0);
  memory.save(note);
  config.enabled = false;
  assert.deepEqual(memory.recall('database'), []);
  config.enabled = true;
  assert.deepEqual(memory.recall('database', { signal: AbortSignal.abort() }), []);
  config.now += 91 * day;
  assert.deepEqual(memory.list(), []);
});

test('prepared project refresh and revocation remove sources and related saved memory', t => {
  const { db, projects, memory } = fixture(t);
  const selected = { id: 'map', name: 'Map', revision: 1, commit: 'old', sourceIds: ['map-notes'], ready: true };
  const inventory = { configuration: { modelId: 'fixture-model' }, projects: [selected],
    documents: [{ id: 'map-notes', version: 'doc1', ready: true }], profile: {} };
  projects.set('map', 'revision-1');
  const draftStore = new SessionPreparationStore(db, () => inventory);
  const { snapshot } = draftStore.save({ projectIds: ['map'], includeMemory: true });
  memory.save({ ...note, category: 'project-reference', projectId: 'map' });
  assert.equal(draftStore.start(snapshot.id).id, snapshot.id);
  assert.equal(memory.recall('database', { projectId: 'map' }).length, 1);
  selected.commit = 'refreshed';
  projects.set('map', 'revision-2');
  assert.throws(() => draftStore.start(snapshot.id), /stale/);
  assert.equal(preparedSources(snapshot, inventory).size, 0);
  assert.equal(memory.recall('database', { projectId: 'map' }).length, 0);
});

test('canonical recall skips RAG/provider and still obeys sender cancellation', async () => {
  let retrieval = 0, generation = 0, reads = 0;
  const engine = new SneakPeekIntelligenceEngine({
    retrievalCoordinator: { async retrieve() { retrieval++; throw new Error('Unexpected retrieval'); } },
    generationPort: { async *stream() { generation++; yield 'wrong'; } },
    localMemoryResponse(request) {
      reads++;
      return ['coding-dsa', 'cs-fundamentals'].includes(request.activeContext?.modeTemplateType)
        ? 'Unavailable' : 'Saved note: blue deployment flag';
    },
  });
  const question = 'Recall saved memory about deployment for project "Map Plus"?';
  assert.deepEqual(parseSavedMemoryQuery(question), { topic: 'deployment', projectName: 'Map Plus' });
  assert.equal(parseSavedMemoryQuery('Write SQL about deployment'), undefined);
  const controller = new AbortController();
  const request = buildGlobalRagRequest({ requestId: 'mem-test', sessionId: 'mem-test', query: question, signal: controller.signal, recentConversation: [] });
  const published = [];
  const args = { engine, request, meta: { global: true }, isCurrent: () => !controller.signal.aborted,
    send: (channel, payload) => published.push([channel, payload]), settle() {} };
  assert.match((await streamRagEngineAnswer(args)).answer, /blue deployment flag/);
  assert.equal(published.length, 2);
  const coding = { ...request, activeContext: { modeTemplateType: 'coding-dsa' } };
  assert.equal((await streamRagEngineAnswer({ ...args, request: coding })).answer, 'Unavailable');
  controller.abort();
  await streamRagEngineAnswer(args);
  assert.equal(reads, 2);
  assert.equal(retrieval, 0);
  assert.equal(generation, 0);
});

test('remote disable cancels both the pending retain queue and late recall', async () => {
  const controller = new AbortController();
  let allowed = true;
  let retainStarted, recallStarted, finishRecall, outbound = 0;
  const signalObserved = new Promise(resolve => { retainStarted = resolve; });
  const recallBegan = new Promise(resolve => { recallStarted = resolve; });
  const adapter = new HindsightClientAdapter({ baseUrl: 'http://fixture.invalid', timeoutMs: 1500 }, {
    retain(_bank, _content, { signal }) {
      outbound++;
      return new Promise(resolve => {
        signal.addEventListener('abort', () => resolve(), { once: true });
        retainStarted(signal);
      });
    },
    recall() {
      recallStarted();
      return new Promise(resolve => { finishRecall = resolve; });
    },
  }, undefined, { allowed: () => allowed, signal: () => controller.signal });
  const scope = { userId: 'synthetic' };
  adapter.retain({ content: 'approved note one', scope, source: 'meeting_summary' });
  const stop = await signalObserved;
  adapter.retain({ content: 'queued note', scope, source: 'meeting_summary' });
  const recall = adapter.recall('topic', scope, { timeoutMs: 1500 });
  await recallBegan;
  allowed = false; controller.abort();
  finishRecall({ results: [{ text: 'private late response' }] });
  assert.deepEqual(await recall, []);
  await adapter.flush();
  assert.equal(stop.aborted, true);
  assert.equal(outbound, 1);
});

test('external reset cutoff, deleted source and provider deadline block memory injection', async () => {
  const meeting = { summary_json: '{"overview":"synthetic"}', summary_status: 'completed', start_time: 10 };
  let cutoff = 0;
  const policy = meetingMemorySourcePolicy(id => id === 'one' ? meeting : undefined, () => 'forever', () => 20, () => cutoff);
  const source = { content: 'synthetic', scope: { userId: 'u', meetingId: 'one' }, source: 'meeting_summary' };
  assert.ok(policy.prepareRetain(source));
  const recall = { text: 'synthetic', documentId: meetingMemoryDocumentId('one'), sourceRevision: memorySourceRevision(meeting.summary_json) };
  assert.ok(policy.allowRecall(recall));
  assert.equal(policy.allowRecall({ ...recall, documentId: meetingMemoryDocumentId('deleted') }), false);
  cutoff = 11;
  assert.equal(policy.prepareRetain(source), undefined);
  assert.equal(policy.allowRecall(recall), false);
  const client = new HindsightClientAdapter({ baseUrl: 'http://fixture.invalid' }, {
    async retain() {}, recall: () => new Promise(() => {}),
  });
  assert.deepEqual(await client.recall('synthetic', { userId: 'u' }, { timeoutMs: 30 }), []);
});

test('100 and 500 turn control keeps conversation and recall bounded', t => {
  const { memory, config } = fixture(t);
  for (let i = 0; i < 250; i++) {
    config.now++;
    memory.save({ ...note, topic: `deployment target ${i}`, text: `Synthetic endpoint ${i}` });
  }
  assert.equal(memory.list().length, 200);
  for (const count of [100, 500]) {
    const id = `memory-benchmark-${count}`, start = performance.now();
    for (let i = 0; i < count; i++) appendConversationTurn({ sessionId: id, text: `Synthetic turn ${i}`, role: 'user', speaker: 'user', source: 'manual', finalized: true, generationStatus: 'completed' });
    const writeMs = performance.now() - start;
    assert.equal(getRecentConversationTurns(id, 12).length, 12);
    const recallStart = performance.now();
    assert.equal(memory.recall('deployment target').length, 4);
    const recallMs = performance.now() - recallStart;
    t.diagnostic(`${count} turns | append ${writeMs.toFixed(2)} ms | bounded local lookup ${recallMs.toFixed(2)} ms | 12 recent, 4 recalled, 200 retained`);
    clearConversationState(id);
  }
});


test('prepared speech dispatch uses one model, STOP cancels retry, and a new session cannot reuse revoked sources', async t => {
  const { db, projects, memory } = fixture(t);
  const project = { id: 'map', name: 'Map', revision: 1, commit: 'r1', sourceIds: ['map-file'], ready: true };
  const inventory = { configuration: { modelId: 'selected-local-fixture' }, projects: [project],
    documents: [{ id: 'map-file', version: 'file-v1', ready: true }], profile: {} };
  projects.set('map', 'first');
  const store = new SessionPreparationStore(db, () => inventory);
  const { snapshot: saved } = store.save({ projectIds: ['map'], includeMemory: true });
  const snapshot = store.start(saved.id);
  memory.save({ ...note, category: 'project-reference', projectId: 'map' });

  const clock = new FakeClock(), finals = new LiveSpeechFinals();
  let generation = 1, judges = 0, calls = 0, answer, answerAbort;
  let enteredTransport;
  const attempted = new Promise(resolve => { enteredTransport = resolve; });
  const route = {
    capability: 'stream_chat', preferredProvider: 'ollama', allowedProviders: ['ollama'],
    availability: { hasOllama: true }, models: { ollama: snapshot.configuration.modelId }, maxAttempts: 1,
  };
  const controller = new GenerationController({
    async *streamFinalPrompt(provider, model, prompt) {
      calls++;
      assert.equal(provider, 'ollama');
      assert.equal(model, snapshot.configuration.modelId);
      assert.match(prompt, /map-file/);
      enteredTransport();
      throw Object.assign(new Error('request rate exceeded'), { status: 429, headers: { 'retry-after': '1' } });
    },
  });
  const speech = new SimpleAutoAnswerEngine({
    isEnabled: () => true, isMeetingActive: () => true, meetingGeneration: () => generation,
    engineAccepting: () => true, answerStreamActive: () => Boolean(answer), recentTurns: () => [],
    judgeCandidate: async () => {
      judges++;
      return JSON.stringify({ is_ask: true, directed_at_user: true, complete: true, act: 'question', answerability: 0.95, question_text: null });
    },
    dispatch(question) {
      answerAbort = new AbortController();
      const authorizedIds = [...preparedSources(snapshot, inventory)];
      if (!authorizedIds.length) return;
      const run = controller.stream({ requestId: question.id, finalPrompt: authorizedIds.join(' '), route, abortSignal: answerAbort.signal });
      answer = (async () => {
        let text = '';
        for await (const part of run.stream) text += part;
        return { text, status: run.outcome.status };
      })();
    },
    offer() {}, cancelAutomaticAnswer() { answerAbort?.abort(); return true; },
  }, clock);
  speech.onMeetingStart();
  const question = 'Could you explain the primary storage system in the Map project?';
  for (let i = 0; i < 2; i++) {
    if (finals.admit('interviewer', question, clock.now(), 'remote')) {
      speech.ingest({ speaker: 'interviewer', text: question, timestamp: clock.now(), final: true, origin: 'stt' });
    }
  }
  for (let elapsed = 0; elapsed <= STABILITY_MS + 700; elapsed += 100) {
    clock.advance(100);
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(judges, 1);
  assert.ok(answer, 'A single stable final must dispatch');
  await attempted;
  speech.cancelPending('manual_stop');
  answerAbort.abort();
  assert.deepEqual(await answer, { text: '', status: 'cancelled' });
  assert.equal(calls, 1);

  speech.onMeetingStop();
  generation++;
  finals.clear();
  project.ready = false;
  inventory.documents[0].version = 'file-v2';
  projects.delete('map');
  speech.onMeetingStart();
  assert.equal(preparedSources(snapshot, inventory).size, 0);
  assert.throws(() => store.start(saved.id), /stale/);
  assert.equal(memory.recall('database', { projectId: 'map' }).length, 0);
  assert.equal(calls, 1);
});
