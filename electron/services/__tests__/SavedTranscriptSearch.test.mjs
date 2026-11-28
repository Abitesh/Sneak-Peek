import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { DatabaseManager } from '../../../dist-electron/electron/db/DatabaseManager.js';

test('saved transcript search is literal, returns one excerpt per meeting and skips orphan rows', () => {
  const db = new Database(':memory:');
  try {
    db.exec(`
      CREATE TABLE meetings (id TEXT PRIMARY KEY);
      CREATE TABLE transcripts (id INTEGER PRIMARY KEY, meeting_id TEXT, content TEXT);
      INSERT INTO meetings VALUES ('match'), ('other');
      INSERT INTO transcripts VALUES
        (1, 'match', 'First mention of Release plan 50% in the saved transcript.'),
        (2, 'match', 'Second mention of release plan 50%.'),
        (3, 'other', 'Release plan 500 is different.'),
        (4, 'missing', 'Release plan 50% in a removed meeting.');
    `);
    const search = query => DatabaseManager.prototype.searchSavedTranscripts.call({ db }, query);
    assert.deepEqual(search('release PLAN 50%'), [{
      meetingId: 'match',
      excerpt: 'First mention of Release plan 50% in the saved transcript.',
    }]);
    assert.deepEqual(search("' OR 1=1 --"), []);
    db.exec("DELETE FROM meetings WHERE id = 'match'");
    assert.deepEqual(search('release plan 50%'), []);
  } finally {
    db.close();
  }
});
