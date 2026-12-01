import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const { SessionPreparationStore, preparedSources } = require('../../../dist-electron/electron/session/SessionPreparation.js');

const project = (id, sourceIds) => ({ id, name: id, sourceIds, revision: 1, commit: 'abc123', ready: true });
const doc = id => ({ id, name: id, version: 'v1', ready: true });
function fixture(t) {
    const db = new Database(':memory:');
    t.after(() => db.close());
    const inventory = {
        configuration: { modeId: 'interview', modeName: 'Interview', modelId: 'local', speechProvider: 'whisper',
            speechLanguage: 'es', answerLanguage: 'en', preferencesVersion: 'v1', modelConfigured: true },
        projects: [project('a', ['a-note']), project('b', ['b-note']), project('other', ['decoy'])],
        documents: ['a-note', 'b-note', 'decoy', 'independent'].map(doc),
        profile: { resume: 'revision-1' },
    };
    return { db, inventory, store: new SessionPreparationStore(db, () => inventory) };
}

test('retains exact selected sources and role, calendar and settings after reopening storage', t => {
    const { db, inventory, store } = fixture(t);
    assert.equal(store.getView().drafts.length, 0);
    const { snapshot, state } = store.save({
        title: '  Interview  ', company: 'Example', role: 'Platform engineer', jobDescription: 'Database ownership',
        projectIds: ['a', 'b', 'a'], documentIds: ['independent'], includeProfile: true,
        calendarEvent: { id: 'event-1', title: 'Screening', startTime: '2026-11-30T09:00:00Z', link: 'secret-link' },
    });
    assert.equal(state, 'Ready');
    const loaded = new SessionPreparationStore(db, () => inventory).start(snapshot.id);
    assert.deepEqual([...preparedSources(loaded, inventory)].sort(), ['a-note', 'b-note', 'independent']);
    assert.equal(loaded.draft.title, 'Interview');
    assert.equal(loaded.draft.jobDescription, 'Database ownership');
    assert.equal(loaded.configuration.speechLanguage, 'es');
    assert.equal(loaded.configuration.answerLanguage, 'en');
    assert.deepEqual(loaded.draft.calendarEvent, { id: 'event-1', title: 'Screening', startTime: '2026-11-30T09:00:00.000Z' });
    assert.deepEqual(loaded.profileVersions, { resume: 'revision-1' });
    assert.equal(store.save({ title: 'Renamed' }, snapshot.id).snapshot.id, snapshot.id);
});

test('invalidates source refresh, deletion, disabling and reattribution even on an active snapshot', t => {
    const { inventory, store } = fixture(t);
    const { snapshot } = store.save({ projectIds: ['a', 'b'], documentIds: ['independent'] });
    inventory.projects[0].commit = 'new-commit';
    inventory.projects[1].ready = false;
    inventory.documents = inventory.documents.filter(item => item.id !== 'b-note');
    assert.deepEqual([...preparedSources(snapshot, inventory)], ['independent']);
    assert.throws(() => store.start(snapshot.id), /stale/i);
    inventory.projects[2].sourceIds.push('independent');
    assert.deepEqual([...preparedSources(snapshot, inventory)], []);
});

test('reports unavailable sources without widening authorization and invalidates config changes', t => {
    const { inventory, store } = fixture(t);
    inventory.configuration.modelConfigured = false;
    const { snapshot, state } = store.save({ projectIds: ['missing'], documentIds: ['decoy', 'missing'],
        includeProfile: true, includeMemory: false });
    assert.equal(state, 'Partially ready');
    assert.equal(snapshot.missing.length, 3);
    assert.deepEqual([...preparedSources(snapshot, inventory)], []);
    inventory.configuration.modelId = 'replacement';
    assert.throws(() => store.start(snapshot.id), /stale/i);
    inventory.configuration.modelId = 'local';
    inventory.configuration.preferencesVersion = 'languages-change';
    assert.throws(() => store.start(snapshot.id), /stale/i);
    inventory.configuration.preferencesVersion = 'v1';
    inventory.profile.resume = 'updated';
    assert.throws(() => store.start(snapshot.id), /stale/i);
});

test('bounds retained drafts and ignores malformed rows', t => {
    const { db, store } = fixture(t);
    const first = store.save({ title: 'First' }).snapshot.id;
    for (let i = 0; i < 8; i++) store.save({ title: 'A'.repeat(1000) });
    const { drafts } = store.getView();
    assert.equal(drafts.length, 8);
    assert.equal(drafts[0].snapshot.draft.title.length, 120);
    assert.throws(() => store.start(first), /stale/i);
    db.prepare('INSERT INTO session_preparations VALUES (?, ?, ?)').run('broken', '9999', '[');
    assert.equal(store.getView().drafts.length, 7);
});

test('snapshots only selected mode references and invalidates changed or removed versions', t => {
    const { inventory, store } = fixture(t);
    inventory.modeFiles = { unchanged: 'first', edited: 'old', deleted: 'old' };
    const { snapshot } = store.save({ includeModeFiles: true });
    assert.deepEqual(snapshot.modeFileVersions, inventory.modeFiles);
    const { snapshot: excluded } = store.save({});
    assert.deepEqual(excluded.modeFileVersions, {});
    inventory.modeFiles = { unchanged: 'first', edited: 'new', newFile: 'first' };
    assert.throws(() => store.start(snapshot.id), /stale/i);
    assert.equal(store.start(excluded.id).id, excluded.id);
});

test('legacy preparations with mode files require saving again before start', t => {
    const { db, inventory, store } = fixture(t);
    inventory.modeFiles = { reference: 'version' };
    const { snapshot } = store.save({ includeModeFiles: true });
    delete snapshot.modeFileVersions;
    db.prepare('UPDATE session_preparations SET snapshot_json=? WHERE id=?').run(JSON.stringify(snapshot), snapshot.id);
    assert.equal(store.getView().drafts[0].state, 'Stale');
    assert.throws(() => store.start(snapshot.id), /stale/i);
});
