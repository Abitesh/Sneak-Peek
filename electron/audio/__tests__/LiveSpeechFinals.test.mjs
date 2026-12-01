import assert from 'node:assert/strict';
import test from 'node:test';
import { LiveSpeechFinals } from '../../../dist-electron/electron/audio/LiveSpeechFinals.js';

test('keeps overlapping channels and distinct diarization labels while rejecting repeated finals', () => {
    const finals = new LiveSpeechFinals();
    const question = 'How do you validate a multi-column index?';
    assert.equal(finals.admit('interviewer', question, 1000, 'speaker_1'), true);
    assert.equal(finals.admit('user', 'My first step is to inspect the plan.', 1050), true);
    assert.equal(finals.admit('interviewer', question, 1100, 'speaker_1'), false);
    assert.equal(finals.admit('interviewer', question, 1110, 'speaker_2'), true);
    assert.equal(finals.admit('user', question, 1200), false);
    assert.equal(finals.admit('user', question, 3000), true);
    finals.clear();
    assert.equal(finals.admit('interviewer', question, 1000, 'speaker_1'), true);
});
