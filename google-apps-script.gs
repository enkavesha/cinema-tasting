/**
 * Кинодегустация — одна строка на голосовательную сессию.
 * A: выпуск, B: дата/время Минск, C:E: Top-3,
 * F:AS: 10 фильмов по 4 поля, AT: sessionId, AU: version.
 */
const SHEET_NAME = "Ответы";
const FILMS_SHEET_NAME = "Фильмы";
const FILMS_HEADERS = ["episode", "version", "movieNumber", "title", "imdb", "year", "type", "country", "updatedAt"];
const SESSION_ID_COL = 46; // AT
const VERSION_COL = 47;    // AU
const FIRST_MOVIE_COL = 6; // F
const TIME_ZONE = "Europe/Minsk";

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const raw = e && e.parameter && e.parameter.payload;
    if (!raw) throw new Error("Не передан параметр payload");
    const data = JSON.parse(raw);
    const action = data.action;
    if (!["save_movie", "submit_top3", "sync_catalog"].includes(action)) throw new Error("Неизвестное действие: " + action);
    if (!data.episode || data.version == null) {
      throw new Error("Не хватает episode или version");
    }

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    spreadsheet.setSpreadsheetTimeZone(TIME_ZONE);

    // Каталог обновляется отдельным действием из админ-панели при публикации версии сайта.
    // Пользовательские запросы save_movie / submit_top3 его не затрагивают.
    if (action === "sync_catalog") {
      const result = syncFilmCatalog_(spreadsheet, data);
      SpreadsheetApp.flush();
      return json_({ success: true, action: action, count: result.count, inserted: result.inserted, updated: result.updated, episodeKey: normalizeEpisodeKey_(data.episode), version: data.version });
    }

    if (!String(data.sessionId || "").trim()) throw new Error("Не хватает sessionId");
    const sheet = spreadsheet.getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error('Не найден лист "' + SHEET_NAME + '"');

    const firstDataRow = ensureMetadataColumns_(sheet);
    normalizeExistingTimestamps_(sheet, firstDataRow);
    const lookup = findOrCreateSessionRow_(sheet, data, firstDataRow);
    const rowNumber = lookup.row;

    if (action === "save_movie") saveMovie_(sheet, rowNumber, data);
    if (action === "submit_top3") saveTop3_(sheet, rowNumber, data);

    const timestamp = parseTimestamp_(data.timestamp);
    sheet.getRange(rowNumber, 2).setValue(timestamp);
    sheet.getRange(rowNumber, 2).setNumberFormat("dd.MM.yyyy HH:mm:ss");
    SpreadsheetApp.flush();

    return json_({
      success: true,
      row: rowNumber,
      action: action,
      sessionId: String(data.sessionId).trim(),
      matchedExisting: lookup.matchedExisting,
      episodeKey: normalizeEpisodeKey_(data.episode),
      timeZone: TIME_ZONE
    });
  } catch (error) {
    console.error(error);
    return json_({ success: false, error: String(error) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}


function syncFilmCatalog_(spreadsheet, data) {
  if (!Array.isArray(data.movies) || data.movies.length < 1 || data.movies.length > 10) {
    throw new Error("Каталог должен содержать от 1 до 10 фильмов");
  }
  const normalizedEpisode = normalizeEpisodeKey_(data.episode);
  const normalizedVersion = normalizeVersionKey_(data.version);
  const prepared = data.movies.map(movie => {
    const number = Number(movie.movieNumber);
    const title = String(movie.title || "").trim();
    if (!Number.isInteger(number) || number < 1 || number > 10 || !title) {
      throw new Error("Некорректный номер или название фильма в каталоге");
    }
    const imdb = parseImdb_(movie.imdb);
    return {
      number,
      values: [
        data.episode,
        data.version,
        number,
        title,
        imdb,
        emptyIfNull_(movie.year),
        emptyIfNull_(movie.type),
        emptyIfNull_(movie.country),
        parseTimestamp_(data.timestamp)
      ]
    };
  });
  const numbers = prepared.map(item => item.number);
  if (new Set(numbers).size !== numbers.length) throw new Error("В каталоге повторяются номера фильмов");

  let sheet = spreadsheet.getSheetByName(FILMS_SHEET_NAME);
  if (sheet && sheet.getLastRow() > 0) {
    const firstHeader = String(sheet.getRange(1, 1).getDisplayValue() || "").trim().toLowerCase();
    if (firstHeader !== "episode") {
      // Preserve a legacy hand-maintained film list, but move it out of the way.
      const archiveBase = "Фильмы (старый справочник)";
      let archiveName = archiveBase;
      let suffix = 2;
      while (spreadsheet.getSheetByName(archiveName)) {
        archiveName = archiveBase + " " + suffix++;
      }
      sheet.setName(archiveName);
      sheet = null;
    }
  }
  if (!sheet) sheet = spreadsheet.insertSheet(FILMS_SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, FILMS_HEADERS.length).setValues([FILMS_HEADERS]);
    sheet.setFrozenRows(1);
  } else {
    const existingHeaders = sheet.getRange(1, 1, 1, FILMS_HEADERS.length).getValues()[0];
    const matches = FILMS_HEADERS.every((header, index) => String(existingHeaders[index] || "").trim() === header);
    if (!matches) throw new Error('Структура вкладки «Фильмы» не совпадает с ожидаемой. Проверьте заголовки: ' + FILMS_HEADERS.join(", "));
  }

  const lastRow = sheet.getLastRow();
  const existingCount = Math.max(0, lastRow - 1);
  const existing = existingCount ? sheet.getRange(2, 1, existingCount, FILMS_HEADERS.length).getValues() : [];
  const indexByKey = new Map();
  existing.forEach((row, index) => {
    const key = normalizeEpisodeKey_(row[0]) + "|" + normalizeVersionKey_(row[1]) + "|" + String(Number(row[2]));
    if (!indexByKey.has(key)) indexByKey.set(key, index + 2);
  });

  let inserted = 0;
  let updated = 0;
  prepared.forEach(item => {
    const key = normalizedEpisode + "|" + normalizedVersion + "|" + item.number;
    const existingRow = indexByKey.get(key);
    const targetRow = existingRow || Math.max(sheet.getLastRow() + 1, 2);
    sheet.getRange(targetRow, 1, 1, FILMS_HEADERS.length).setValues([item.values]);
    sheet.getRange(targetRow, 5).setNumberFormat("0.0");
    sheet.getRange(targetRow, 9).setNumberFormat("dd.MM.yyyy HH:mm:ss");
    if (existingRow) updated++;
    else {
      inserted++;
      indexByKey.set(key, targetRow);
    }
  });
  sheet.setFrozenRows(1);
  return { count: prepared.length, inserted, updated };
}

function ensureMetadataColumns_(sheet) {
  if (sheet.getMaxColumns() < VERSION_COL) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), VERSION_COL - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    const headers = new Array(VERSION_COL).fill("");
    headers[0] = "episode";
    headers[1] = "timestamp";
    headers[2] = "top1"; headers[3] = "top2"; headers[4] = "top3";
    for (let i = 1; i <= 10; i++) {
      const offset = FIRST_MOVIE_COL - 1 + (i - 1) * 4;
      headers[offset] = `movie${i}_firstImpression`;
      headers[offset + 1] = `movie${i}_continueWatching`;
      headers[offset + 2] = `movie${i}_seen`;
      headers[offset + 3] = `movie${i}_predictedImdb`;
    }
    headers[SESSION_ID_COL - 1] = "sessionId";
    headers[VERSION_COL - 1] = "version";
    sheet.getRange(1, 1, 1, VERSION_COL).setValues([headers]);
    return 2;
  }

  const firstCell = String(sheet.getRange(1, 1).getDisplayValue()).trim().toLowerCase();
  const hasHeader = ["episode", "выпуск", "номер выпуска"].includes(firstCell);
  if (hasHeader) {
    if (!sheet.getRange(1, SESSION_ID_COL).getValue()) sheet.getRange(1, SESSION_ID_COL).setValue("sessionId");
    if (!sheet.getRange(1, VERSION_COL).getValue()) sheet.getRange(1, VERSION_COL).setValue("version");
    return 2;
  }
  return 1;
}

/**
 * Ключ выпуска нормализуется: "05", 5 и "5" считаются одним выпуском.
 * Это устраняет дубли, возникавшие из-за числового формата ячейки A.
 */

function normalizeExistingTimestamps_(sheet, firstDataRow) {
  const lastRow = sheet.getLastRow();
  if (lastRow < firstDataRow) return;
  const count = lastRow - firstDataRow + 1;
  const range = sheet.getRange(firstDataRow, 2, count, 1);
  const values = range.getValues();
  let changed = false;
  for (let i = 0; i < values.length; i++) {
    const value = values[i][0];
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(value.trim())) {
      const parsed = new Date(value);
      if (!isNaN(parsed.getTime())) {
        values[i][0] = parsed;
        changed = true;
      }
    }
  }
  if (changed) range.setValues(values);
  range.setNumberFormat("dd.MM.yyyy HH:mm:ss");
}

function normalizeEpisodeKey_(value) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return "";
  if (/^\d+$/.test(text)) return String(Number(text));
  return text.toLowerCase();
}

function normalizeVersionKey_(value) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return "";
  if (/^\d+(?:\.0+)?$/.test(text)) return String(Number(text));
  return text;
}

function findOrCreateSessionRow_(sheet, data, firstDataRow) {
  const lastRow = sheet.getLastRow();
  const wantedId = String(data.sessionId).trim();
  const wantedVersion = normalizeVersionKey_(data.version);
  const wantedEpisode = normalizeEpisodeKey_(data.episode);

  if (lastRow >= firstDataRow) {
    const count = lastRow - firstDataRow + 1;
    const ids = sheet.getRange(firstDataRow, SESSION_ID_COL, count, 1).getValues();
    const versions = sheet.getRange(firstDataRow, VERSION_COL, count, 1).getValues();
    const episodes = sheet.getRange(firstDataRow, 1, count, 1).getValues();

    // Ищем первую строку с тем же выпуском, версией и sessionId.
    // При уже существующих дублях новые ответы будут попадать в первую найденную строку.
    for (let i = 0; i < count; i++) {
      if (String(ids[i][0] == null ? "" : ids[i][0]).trim() === wantedId &&
          normalizeVersionKey_(versions[i][0]) === wantedVersion &&
          normalizeEpisodeKey_(episodes[i][0]) === wantedEpisode) {
        return { row: firstDataRow + i, matchedExisting: true };
      }
    }
  }

  const row = new Array(VERSION_COL).fill("");
  row[0] = data.episode;
  row[1] = parseTimestamp_(data.timestamp);
  row[SESSION_ID_COL - 1] = wantedId;
  row[VERSION_COL - 1] = data.version;
  const newRow = Math.max(sheet.getLastRow() + 1, firstDataRow);
  sheet.getRange(newRow, 1, 1, VERSION_COL).setValues([row]);
  sheet.getRange(newRow, 2).setNumberFormat("dd.MM.yyyy HH:mm:ss");
  return { row: newRow, matchedExisting: false };
}

function parseTimestamp_(value) {
  if (value == null || value === "") return new Date();
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) throw new Error("Некорректный timestamp: " + value);
  return parsed;
}

function saveMovie_(sheet, rowNumber, data) {
  const movieNumber = Number(data.movieNumber);
  if (!Number.isInteger(movieNumber) || movieNumber < 1 || movieNumber > 10) {
    throw new Error("Некорректный номер фильма");
  }
  const movie = data.movie || {};
  const startColumn = FIRST_MOVIE_COL + (movieNumber - 1) * 4;
  const values = [[
    emptyIfNull_(movie.firstImpression),
    emptyIfNull_(movie.continueWatching),
    emptyIfNull_(movie.seen),
    parseImdb_(movie.predictedImdb)
  ]];
  sheet.getRange(rowNumber, startColumn, 1, 4).setValues(values);
  sheet.getRange(rowNumber, startColumn + 3).setNumberFormat("0.0");
}

function saveTop3_(sheet, rowNumber, data) {
  const values = [data.top1 ?? "", data.top2 ?? "", data.top3 ?? ""];
  if (new Set(values.map(String)).size !== 3 || values.some(value => value === "" || value == null)) {
    throw new Error("Top-3 должен содержать три разных фильма");
  }
  sheet.getRange(rowNumber, 3, 1, 3).setValues([values]);
}

function parseImdb_(value) {
  if (value === "" || value == null) return "";
  const number = Number(String(value).replace(",", "."));
  if (!Number.isFinite(number) || number < 0 || number > 10) throw new Error("Некорректная оценка IMDb");
  return number;
}

function emptyIfNull_(value) { return value == null ? "" : value; }
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
