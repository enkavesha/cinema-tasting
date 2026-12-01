const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function makeHarness() {
  const rows = [];
  const formats = new Map();
  const sheet = {
    getMaxColumns: () => 47,
    getLastRow: () => rows.reduce((last, row, i) => row.some(v => v !== '' && v != null) ? i + 1 : last, 0),
    getRange(row, col, numRows = 1, numCols = 1) {
      return {
        getDisplayValue() { return String(rows[row - 1]?.[col - 1] ?? ''); },
        getValue() { return rows[row - 1]?.[col - 1] ?? ''; },
        getValues() {
          return Array.from({ length: numRows }, (_, r) =>
            Array.from({ length: numCols }, (_, c) => rows[row - 1 + r]?.[col - 1 + c] ?? ''));
        },
        setValue(value) {
          rows[row - 1] ||= [];
          rows[row - 1][col - 1] = value;
          return this;
        },
        setValues(values) {
          values.forEach((vals, r) => {
            rows[row - 1 + r] ||= [];
            vals.forEach((value, c) => rows[row - 1 + r][col - 1 + c] = value);
          });
          return this;
        },
        setNumberFormat(format) {
          formats.set(`${row}:${col}`, format);
          return this;
        }
      };
    },
    insertColumnsAfter() {},
    _rows: rows,
    _formats: formats
  };
  const namedSheets = new Map([["Ответы", sheet]]);
  const spreadsheet = {
    getSheetByName(name) { return namedSheets.get(name) || null; },
    insertSheet(name) {
      const created = {
        ...sheet,
        _rows: [],
        _formats: new Map(),
        getLastRow() { return this._rows.reduce((last, row, i) => row.some(v => v !== '' && v != null) ? i + 1 : last, 0); },
        getRange(row, col, numRows = 1, numCols = 1) {
          const self = this;
          return {
            getDisplayValue() { return String(self._rows[row - 1]?.[col - 1] ?? ''); },
            getValue() { return self._rows[row - 1]?.[col - 1] ?? ''; },
            getValues() { return Array.from({ length: numRows }, (_, r) => Array.from({ length: numCols }, (_, c) => self._rows[row - 1 + r]?.[col - 1 + c] ?? '')); },
            setValue(value) { self._rows[row - 1] ||= []; self._rows[row - 1][col - 1] = value; return this; },
            setValues(values) { values.forEach((vals, r) => { self._rows[row - 1 + r] ||= []; vals.forEach((value, c) => self._rows[row - 1 + r][col - 1 + c] = value); }); return this; },
            setNumberFormat(format) { self._formats.set(`${row}:${col}`, format); return this; }
          };
        },
        setFrozenRows() {},
        setName(nextName) {
          namedSheets.delete(name);
          namedSheets.set(nextName, this);
          return this;
        }
      };
      namedSheets.set(name, created);
      return created;
    },
    setSpreadsheetTimeZone(zone) { this.timeZone = zone; }
  };
  sheet.setFrozenRows = () => {};
  const context = {
    console,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      flush() {},
      getActive: () => spreadsheet
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput(text) { return { text, setMimeType() { return this; } }; }
    },
    JSON, Date, String, Number, Math, isNaN, Set
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../google-apps-script.gs'), 'utf8'), context);
  return { context, sheet, spreadsheet };
}

function post(context, payload) {
  const result = context.doPost({ parameter: { payload: JSON.stringify(payload) } });
  return JSON.parse(result.text);
}

test('episode 05 string matches numeric 5 in the sheet and reuses the same row', () => {
  const { context, sheet } = makeHarness();
  const base = {
    action: 'save_movie', episode: '05', version: 1,
    sessionId: 'ab87329a-aec5-4199-adcd-1c02f1f1a6a7',
    movieNumber: 1, timestamp: '2026-11-30T17:13:12.074Z',
    movie: { firstImpression: 4, continueWatching: 5, seen: 'Нет', predictedImdb: '7.8' }
  };
  const first = post(context, base);
  assert.equal(first.success, true);
  assert.equal(first.row, 2);
  assert.equal(first.matchedExisting, false);

  // Simulate Sheets coercing "05" into numeric 5.
  sheet._rows[1][0] = 5;
  const second = post(context, { ...base, movieNumber: 2 });
  assert.equal(second.success, true);
  assert.equal(second.row, 2);
  assert.equal(second.matchedExisting, true);
  assert.equal(sheet.getLastRow(), 2);
  assert.equal(sheet._rows[1][9], 4); // movie 2 first impression (J)
});

test('same session with another episode or version creates a separate row', () => {
  const { context, sheet } = makeHarness();
  const base = {
    action: 'save_movie', episode: '05', version: 1, sessionId: 'TEST-abc',
    movieNumber: 1, movie: { firstImpression: 3 }
  };
  post(context, base);
  const sameIdOtherVersion = post(context, { ...base, version: 2 });
  assert.equal(sameIdOtherVersion.row, 3);
  assert.equal(sheet.getLastRow(), 3);
});

test('timestamp is stored as a Date and sheet timezone is Minsk', () => {
  const { context, sheet, spreadsheet } = makeHarness();
  const result = post(context, {
    action: 'save_movie', episode: '05', version: 1, sessionId: 'TEST-time',
    movieNumber: 1, timestamp: '2026-11-30T17:13:12.074Z',
    movie: { firstImpression: 5 }
  });
  assert.equal(result.success, true);
  assert.equal(spreadsheet.timeZone, 'Europe/Minsk');
  assert.equal(Object.prototype.toString.call(sheet._rows[1][1]), '[object Date]');
  assert.equal(sheet._formats.get('2:2'), 'dd.MM.yyyy HH:mm:ss');
  assert.equal(sheet._rows[1][1].toISOString(), '2026-11-30T17:13:12.074Z');
});

test('legacy ISO timestamp strings are converted to date values before writing', () => {
  const { context, sheet } = makeHarness();
  // Prepare an existing sheet with a header row and one legacy row.
  sheet._rows.push(['episode', 'timestamp']);
  sheet._rows.push([5, '2026-11-30T17:13:12.074Z']);
  const result = post(context, {
    action: 'save_movie', episode: '05', version: 1, sessionId: 'TEST-legacy',
    movieNumber: 1, timestamp: '2026-11-30T17:14:00.000Z',
    movie: { firstImpression: 4 }
  });
  assert.equal(result.success, true);
  assert.equal(Object.prototype.toString.call(sheet._rows[1][1]), '[object Date]');
});

test('catalog sync creates film sheet and upserts by episode/version/movie number', () => {
  const { context, spreadsheet } = makeHarness();
  const payload = {
    action: 'sync_catalog', episode: '05', version: 1,
    timestamp: '2026-11-30T17:13:12.074Z',
    movies: [
      { movieNumber: 1, title: 'Film A', imdb: 7.8, year: 2020, type: 'Фильм', country: 'США' },
      { movieNumber: 2, title: 'Film B', imdb: 6.4, year: 2021, type: 'Сериал', country: 'Канада' }
    ]
  };
  const first = post(context, payload);
  assert.equal(first.success, true);
  assert.equal(first.count, 2);
  assert.equal(first.inserted, 2);
  const films = spreadsheet.getSheetByName('Фильмы');
  assert.equal(films.getLastRow(), 3);
  assert.equal(films._rows[1][3], 'Film A');

  const second = post(context, { ...payload, movies: [{ ...payload.movies[0], title: 'Film A updated' }] });
  assert.equal(second.success, true);
  assert.equal(second.updated, 1);
  assert.equal(films.getLastRow(), 3);
  assert.equal(films._rows[1][3], 'Film A updated');
});

test('user movie save does not create or update film catalog', () => {
  const { context, spreadsheet } = makeHarness();
  const result = post(context, {
    action: 'save_movie', episode: '05', version: 1, sessionId: 'session-user',
    movieNumber: 1, movie: { firstImpression: 4 }
  });
  assert.equal(result.success, true);
  assert.equal(spreadsheet.getSheetByName('Фильмы'), null);
});

test('catalog sync archives an old manual film list instead of overwriting it', () => {
  const { context, spreadsheet } = makeHarness();
  const legacy = spreadsheet.insertSheet('Фильмы');
  legacy.getRange(1, 1, 2, 2).setValues([['№', 'Название'], [1, 'Старый фильм']]);
  const result = post(context, {
    action: 'sync_catalog', episode: 5, version: 1,
    movies: [{ movieNumber: 1, title: 'Новый фильм', imdb: 7.1 }]
  });
  assert.equal(result.success, true);
  assert.equal(spreadsheet.getSheetByName('Фильмы (старый справочник)')._rows[1][1], 'Старый фильм');
  assert.equal(spreadsheet.getSheetByName('Фильмы')._rows[1][3], 'Новый фильм');
});
