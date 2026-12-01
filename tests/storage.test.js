const test = require('node:test');
const assert = require('node:assert/strict');
const data = new Map();
global.localStorage = {
  getItem: key => data.has(key) ? data.get(key) : null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: key => data.delete(key)
};
global.CONFIG = { storagePrefix: 'cinema-tasting' };
global.EPISODE = { id: '05', version: 1 };
const storage = require('../storage.js');

test('storage key is scoped by episode and version', () => {
  assert.equal(storage.getStorageKey(), 'cinema-tasting-05-v1');
  global.EPISODE.version = 2;
  assert.equal(storage.getStorageKey(), 'cinema-tasting-05-v2');
  global.EPISODE.version = 1;
});

test('state survives save/load roundtrip', () => {
  const state = storage.createEmptyState();
  state.movies['4'] = { firstImpression: 5, confirmed: true };
  state.voting.first = '4';
  assert.equal(storage.saveState(state), true);
  assert.deepEqual(storage.loadState(), state);
});

test('invalid JSON falls back to an empty state', () => {
  data.set(storage.getStorageKey(), '{broken');
  const state = storage.loadState();
  assert.deepEqual(state.movies, {});
  assert.equal(state.voting.submitted, false);
});

test('clear only removes the current episode/version key', () => {
  data.set('cinema-tasting-05-v1', 'one');
  data.set('cinema-tasting-05-v2', 'two');
  storage.clearEpisode();
  assert.equal(data.has('cinema-tasting-05-v1'), false);
  assert.equal(data.get('cinema-tasting-05-v2'), 'two');
});


test('new state contains a stable-session slot and current schema version', () => {
  const state = storage.createEmptyState();
  assert.equal(state.schemaVersion, 3);
  assert.equal(state.sessionId, '');
});

test('load migrates older saved data while preserving its voting and movie answers', () => {
  data.set(storage.getStorageKey(), JSON.stringify({ schemaVersion: 2, movies: { 1: { firstImpression: 5, confirmed: true } }, voting: { first: '1' } }));
  const state = storage.loadState();
  assert.equal(state.schemaVersion, 3);
  assert.equal(state.movies['1'].firstImpression, 5);
  assert.equal(state.voting.first, '1');
  assert.equal(state.sessionId, '');
});

test('admin test mode uses a separate storage namespace from participant answers', () => {
  global.location = { search: '?admin=1' };
  assert.equal(storage.getStorageKey(), 'cinema-tasting-05-v1-admin');
  global.location = { search: '' };
  assert.equal(storage.getStorageKey(), 'cinema-tasting-05-v1');
  delete global.location;
});
