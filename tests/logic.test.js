const test = require('node:test');
const assert = require('node:assert/strict');
const { emptyMovie, normalizeMovie, nextEditableMovie, validateVoting, buildMoviePayload, buildTop3Payload, buildCatalogPayload, buildSubmissionPayload } = require('../logic.js');

const episode = { id: '05', version: 2, movies: [{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }] };

test('empty movie fields are empty strings, not undefined or zero', () => {
  assert.deepEqual(emptyMovie(), { firstImpression: '', continueWatching: '', seen: '', predictedImdb: '', confirmed: false, confirmedAt: '', syncStatus: 'local' });
});

test('normalizes a missing movie to an explicit empty object', () => {
  assert.deepEqual(normalizeMovie(undefined), emptyMovie());
});

test('normalizes partial data without inventing answers', () => {
  assert.deepEqual(normalizeMovie({ firstImpression: 4 }), { firstImpression: 4, continueWatching: '', seen: '', predictedImdb: '', confirmed: false, confirmedAt: '', syncStatus: 'local' });
});

test('validates three distinct Top-3 choices', () => {
  assert.equal(validateVoting({ first: '1', second: '2', third: '3' }), true);
  assert.equal(validateVoting({ first: '1', second: '1', third: '3' }), false);
  assert.equal(validateVoting({ first: '1', second: '2', third: '' }), false);
  assert.equal(validateVoting({}), false);
});

test('late participant payload includes all episode cards and empty values for untouched cards', () => {
  const payload = buildSubmissionPayload({ movies: { 2: { firstImpression: 5, confirmed: true } }, voting: { first: '2', second: '3', third: '1' } }, episode, '2026-11-30T10:00:00.000Z');
  assert.deepEqual(Object.keys(payload.movies), ['1', '2', '3', '4']);
  assert.equal(payload.movies['1'].firstImpression, '');
  assert.equal(payload.movies['2'].firstImpression, 5);
  assert.equal(payload.movies['3'].predictedImdb, '');
  assert.equal(payload.top1, '2');
  assert.equal(payload.version, 2);
  assert.equal(payload.submissionId, "");
});

test('payload includes a stable submission id for retry deduplication', () => {
  const payload = buildSubmissionPayload({ voting: { submissionId: 'attempt-123' } }, episode);
  assert.equal(payload.submissionId, 'attempt-123');
});

test('payload preserves confirmed state and timestamp', () => {
  const payload = buildSubmissionPayload({ movies: { 1: { firstImpression: 4, continueWatching: 5, seen: 'Нет', predictedImdb: '8.2', confirmed: true, confirmedAt: '2026-01-01' } }, voting: {} }, episode);
  assert.equal(payload.movies['1'].confirmed, true);
  assert.equal(payload.movies['1'].confirmedAt, '2026-01-01');
});

test('episode id and version are carried to API payload', () => {
  const payload = buildSubmissionPayload({ voting: {} }, episode);
  assert.equal(payload.episode, '05');
  assert.equal(payload.version, 2);
  assert.equal(payload.submissionId, "");
});


test('individual confirmed movie payload uses stable session and movie identifiers', () => {
  const state = { sessionId: 'session-xyz', movies: { 2: { firstImpression: 5, continueWatching: 4, seen: 'Нет', predictedImdb: '7.5', confirmed: true } }, voting: {} };
  const payload = buildMoviePayload(state, episode, 2, '2026-11-30T10:00:00.000Z');
  assert.equal(payload.action, 'save_movie');
  assert.equal(payload.sessionId, 'session-xyz');
  assert.equal(payload.movieId, '05-v2-m2');
  assert.equal(payload.movieTitle, 'B');
  assert.equal(payload.movie.firstImpression, 5);
  assert.equal(payload.movie.confirmed, true);
});

test('movie payload rejects an invalid movie number', () => {
  assert.throws(() => buildMoviePayload({}, episode, 0), RangeError);
  assert.throws(() => buildMoviePayload({}, episode, 5), RangeError);
});

test('final Top-3 payload is sent separately from movie evaluations', () => {
  const payload = buildTop3Payload({ sessionId: 'session-xyz', voting: { first: '3', second: '2', third: '1' }, movies: { 1: { firstImpression: 4 } } }, episode, '2026-11-30T10:00:00.000Z');
  assert.equal(payload.action, 'submit_top3');
  assert.equal(payload.sessionId, 'session-xyz');
  assert.equal(payload.top1, '3');
  assert.equal(payload.top2, '2');
  assert.equal(payload.top3, '1');
  assert.equal(Object.hasOwn(payload, 'movies'), false);
});

test('active focus follows the card being edited', () => {
  assert.equal(nextEditableMovie({}, 10, 4), 5);
});

test('after saving a card focus moves to the next unsaved card', () => {
  const movies = { 4: { confirmed: true }, 5: { confirmed: false }, 6: { confirmed: true } };
  assert.equal(nextEditableMovie(movies, 10, 4), 5);
});

test('active focus skips saved cards and wraps to the first unsaved card', () => {
  const movies = { 1: { confirmed: true }, 2: { confirmed: true }, 3: { confirmed: true }, 4: { confirmed: true }, 5: { confirmed: true } };
  assert.equal(nextEditableMovie(movies, 5, 4), null);
  assert.equal(nextEditableMovie({ 1: { confirmed: true }, 2: { confirmed: true } }, 5, 2), 3);
});

test('saved card status remains saved on initial render instead of showing pending', () => {
  assert.equal(CinemaLogic.syncStatusLabel('synced'), '✔ Оценка сохранена');
  assert.equal(CinemaLogic.syncStatusLabel('pending'), '⏳ Отправляем оценку…');
  assert.equal(CinemaLogic.syncStatusLabel('error'), '⚠ Не удалось отправить');
});

test('catalog payload sends JSON film metadata only when explicitly requested', () => {
  const payload = buildCatalogPayload({
    id: '05', version: 3,
    movies: [{ title: 'Film A', imdb: 7.8, year: 2020, type: 'Фильм', country: 'США' }, { title: 'Film B', imdb: 6.4 }]
  }, '2026-11-30T10:00:00.000Z');
  assert.equal(payload.action, 'sync_catalog');
  assert.equal(payload.episode, '05');
  assert.equal(payload.version, 3);
  assert.deepEqual(payload.movies[0], { movieNumber: 1, title: 'Film A', imdb: 7.8, year: 2020, type: 'Фильм', country: 'США' });
  assert.equal(payload.movies[1].movieNumber, 2);
});
