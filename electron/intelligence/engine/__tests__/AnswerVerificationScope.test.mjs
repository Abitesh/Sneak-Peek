import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentedChoice, inspectAnswerQuality, isBlockingQualityFinding } from '../../../../dist-electron/electron/intelligence/engine/AnswerQuality.js';
import { SneakPeekIntelligenceEngine } from '../../../../dist-electron/electron/intelligence/engine/SneakPeekIntelligenceEngine.js';
import { RetrievalCoordinator, createRetrievalCapability } from '../../../../dist-electron/electron/intelligence/engine/RetrievalCoordinator.js';

const question = 'Why did you choose Spring Boot in your Juniper project?';
const recorded = 'We chose Spring Boot because it supports dependency injection.';
const choice = (answer, evidence = [recorded], extra = {}) => inspectAnswerQuality({ question, answer, evidence, grounded: true, candidate: true, ...extra });
const metric = (answer, evidence, extra = {}) => inspectAnswerQuality({ question: 'What did you achieve?', answer, evidence, grounded: true, candidate: true, ...extra });

test('a real decision does not authorize a different reason or an added motive', () => {
  assert.equal(documentedChoice(question, [recorded]), true);
  for (const answer of ['We chose Spring Boot because it was cheaper.',
    'We chose Spring Boot because it supports dependency injection and won a throughput benchmark.',
    'However, we chose Spring Boot because it could handle ten million requests.']) {
    assert.ok(choice(answer).includes('unsupported-decision'), answer);
  }
  assert.deepEqual(choice(recorded), []);
  assert.deepEqual(choice('We chose Spring Boot because it supports dependency injection [cite_approved].', [recorded], {citationIds:['cite_approved']}), []);
  assert.ok(choice('We chose Spring Boot because it supports dependency injection [cite_forged].', [recorded], {citationIds:['cite_approved']}).includes('source-citation-not-in-evidence'));
});

test('decision checks preserve attribution rather than assigning team work to a single candidate', () => {
  assert.ok(choice('I chose Spring Boot because it supports dependency injection.').includes('unsupported-decision'));
  assert.deepEqual(choice('Spring Boot was chosen because it supports dependency injection.'), []);
});

test('usage, hypothetical evidence and another technology do not establish a past motive', () => {
  const evidence = ['The service uses Spring Boot.', 'We could choose Spring Boot because it is familiar.',
    'We chose Express because it is familiar.'];
  assert.equal(documentedChoice(question, evidence), false);
  assert.ok(choice('We chose Spring Boot because it is familiar.', evidence).includes('unsupported-decision'));
  assert.deepEqual(choice('Spring Boot is used by the service. Its dependency injection may suit the application; the historical reason is not documented.', evidence), []);
});

test('technology punctuation is significant in historical decisions', () => {
  assert.equal(documentedChoice('Why did you choose C++?', ['We chose C because it is portable.']), false);
  assert.equal(documentedChoice('Why did you choose Node.js?', ['We chose Node.js because it runs JavaScript.']), true);
});

test('the project decision evidence ceiling excludes unrelated rendered context', () => {
  assert.ok(choice(recorded, [recorded], { decisionEvidence: ['Juniper uses Spring Boot.'] }).includes('unsupported-decision'));
});

test('a matching percentage cannot prove another metric, direction, or actor', () => {
  const evidence = ['We reduced latency by 25%.'];
  assert.deepEqual(metric('We reduced latency by 25 percent.', evidence), []);
  for (const answer of ['We improved retention by 25%.', 'We increased latency by 25%.', 'I reduced latency by 25%.',
    'We reduced latency by 25% and we improved retention by 25%.']) {
    assert.ok(metric(answer, evidence).includes('unsupported-personal-metric'), answer);
  }
});

test('targets, hypothetical metrics, unrelated scope and decimal amounts are distinct', () => {
  assert.ok(metric('We reduced latency by 12.5%.', ['Our target is 12.5%.']).includes('unsupported-personal-metric'));
  assert.ok(metric('We reduced latency by 12.5%.', ['We could reduce latency by 12.5%.']).includes('unsupported-personal-metric'));
  assert.deepEqual(metric('For example, we could reduce latency by 12.5%.', []), []);
  assert.deepEqual(metric('We reduced latency by 12.5%.', ['We reduced latency by 12.5%.']), []);
  assert.ok(metric('We reduced latency by 12.5%.', ['We reduced latency by 12.5%.'], {metricEvidence: ['Juniper has a cache.']}).includes('unsupported-personal-metric'));
});

test('explicit stable citation IDs are checked against admitted metadata, not source text', () => {
  const base = { question: 'Explain the project.', grounded: true, candidate: false,
    evidence: ['An unrelated text mentions cite_forged.'], citationIds: ['cite_personal_doc_chunk'] };
  assert.deepEqual(inspectAnswerQuality({...base, answer: 'The service uses a cache [cite_personal_doc_chunk].'}), []);
  const findings = inspectAnswerQuality({...base, answer: 'The service uses a cache [cite_forged].'});
  assert.deepEqual(findings, ['source-citation-not-in-evidence']);
  assert.equal(findings.some(isBlockingQualityFinding), true);
  assert.deepEqual(inspectAnswerQuality({...base, grounded: false, answer: 'A literal [cite_forged] marker.'}), []);
});

test('a missing explicitly requested alternatives list is advisory, not a reason for a model call', () => {
  const findings = choice('The service uses Spring Boot.', [recorded], { question: 'Explain the service and list alternatives.' });
  assert.ok(findings.includes('alternatives-not-detected'));
  assert.equal(findings.some(isBlockingQualityFinding), false);
  assert.deepEqual(choice('Spring Boot serves the API. Another option is Express.', [recorded], {question: 'Explain the service and list alternatives.'}), []);
});

function request(q = question, ids = ['one']) {
  return { requestId: 'verify-101', sessionId: 'verify-101', surface: 'manual-chat', userMessage: q, manualQuestion: q,
    currentTurn: {id: 'turn-101', role: 'user', content: q}, recentConversation: [],
    activeContext: {projectName: 'Juniper', projectSourceIds: ids}, contextPermissions: {project: true, generalKnowledge: true} };
}
function engineWith(excerpt, produce, calls = { n: 0 }) {
  return new SneakPeekIntelligenceEngine({retrievalCoordinator: new RetrievalCoordinator({capabilities: [
    createRetrievalCapability('project_knowledge', async () => ({items: [{id: 'one', source: 'project_knowledge', content: excerpt, metadata: {sourceId: 'one'}}]}))
  ]}), generationPort: {stream: async function* ({lifecycle}) {
    calls.n++; lifecycle.transition('GENERATING'); lifecycle.transition('COMMITTED');
    yield* produce(); lifecycle.transition('COMPLETED');
  }}});
}

test('canonical stream withholds invented reason even when same technology has a documented decision', async () => {
  const calls = {n: 0};
  const run = engineWith(recorded, async function* () {yield 'We chose Spring Boot '; yield 'because it was cheaper.';}, calls).prepareAndStream(request());
  const result = assert.rejects(run.result, /selected sources could not support/);
  await assert.rejects(run.stream.next(), /selected sources could not support/);
  await result; assert.equal(calls.n, 1);
});

test('canonical stream releases supported decision once, with no second model call', async () => {
  const calls = {n: 0};
  const run = engineWith(recorded, async function* () {yield 'We chose Spring Boot '; yield 'because it supports dependency injection.';}, calls).prepareAndStream(request());
  const chunks = []; for await (const chunk of run.stream) chunks.push(chunk);
  const result = await run.result;
  assert.deepEqual(chunks, [recorded]); assert.equal(result.finalAnswer.text, recorded);
  assert.equal(calls.n, 1); assert.equal(result.streamLifecycle.status, 'completed');
  assert.match(result.prompt.finalPrompt, /exact stated reason/);
});

test('no authorized named-project evidence: prompt does not assert even the technology role', async () => {
  const engine = new SneakPeekIntelligenceEngine({retrievalCoordinator: new RetrievalCoordinator({capabilities: [
    createRetrievalCapability('project_knowledge', async () => { assert.fail('empty project selection must not read'); })
  ]})});
  const result = await engine.handle(request(question, []));
  assert.equal(result.contextPlan.missingNamedProject, true);
  assert.match(result.prompt.finalPrompt, /actual technology choice, role and reason are unknown/);
  assert.doesNotMatch(result.prompt.finalPrompt, /supports dependency injection/);
});

test('ordinary technical generation still streams incrementally and makes exactly one call', async () => {
  const calls = {n: 0};
  let release; const gate = new Promise(resolve => {release = resolve;});
  const q = 'What is a stack?';
  const req = {...request(q), activeContext: undefined, contextPermissions: {generalKnowledge: true}};
  const run = engineWith(recorded, async function* () {yield 'A stack '; await gate; yield 'is last in, first out.';}, calls).prepareAndStream(req);
  try {assert.equal((await run.stream.next()).value, 'A stack ');} finally {release();}
  const chunks = []; for await (const chunk of run.stream) chunks.push(chunk);
  assert.equal(chunks.join(''), 'is last in, first out.'); assert.equal((await run.result).streamLifecycle.status, 'completed'); assert.equal(calls.n, 1);
});

test('an explicit project scope without answerContext filters even a faulty capability result', async () => {
  const engine = engineWith(recorded, async function* () { assert.fail('handle must not generate'); });
  const result = await engine.handle(request(question, ['different']));
  assert.deepEqual(result.contextPlan.sourceIds.project_knowledge, ['different']);
  assert.deepEqual(result.evidence.items, []);
  assert.match(result.prompt.finalPrompt, /actual technology choice, role and reason are unknown/);
  assert.doesNotMatch(result.prompt.finalPrompt, /supports dependency injection/);
 });

test('a documented negative or modal engineering reason remains a historical fact, not a hypothetical choice', () => {
  for (const reason of ['it does not require manual wiring', 'it could reuse existing infrastructure']) {
    const statement = `We chose Spring Boot because ${reason}.`;
    assert.equal(documentedChoice(question, [statement]), true);
    assert.deepEqual(choice(statement, [statement]), []);
  }
  assert.equal(documentedChoice(question, ['We did not choose Spring Boot because it was too large.']), false);
  assert.deepEqual(choice('I cannot confirm whether Spring Boot was chosen because it was cheaper. Its use is documented.', ['Spring Boot serves the API.']), []);
});

test('final profile validation cannot use a referent or omitted evidence as factual support', async () => {
  const { validateCanonicalAnswer } = await import('../../../../dist-electron/electron/intelligence/engine/AnswerValidation.js');
  const req = {userMessage:'What did you achieve?', answerContext: {answerPlan: {
    answerType:'experience_answer', outputPerspective:'first_person', voicePerspective:'first_person_candidate',
    profileContextPolicy:'allowed', forbiddenContextLayers:[], question:'What did you achieve?'
  }}};
  const result = {resolvedQuestion:'What did you achieve?', prompt:{includedEvidenceIds:['admitted']},
    contextPlan:{requiredSources:['profile']}, responsePlan:{detailLevel:'normal'},
    evidencePack:{items:[{evidenceId:'admitted',authority:'referent',text:'I reduced latency by 25%.'},
      {evidenceId:'omitted',authority:'evidence',text:'I reduced latency by 25%.'}]}};
  const answer = 'I reduced latency by 25%.';
  const issue = validateCanonicalAnswer(req,result,answer);
  assert.equal(issue?.reason,'document-grounding'); assert.equal(issue?.unsafeToPersist,true);
  result.evidencePack.items[0].authority='evidence';
  assert.equal(validateCanonicalAnswer(req,result,answer),null);
});
