/* API adapter для опубликованного Apps Script Web App. */
async function postApiPayload(payload) {
  const response = await fetch(CONFIG.api, {
    method: "POST",
    // text/plain не вызывает CORS preflight; сервер читает JSON из postData.contents.
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  let result;
  try { result = await response.json(); }
  catch (_) { throw new Error("Сервер вернул некорректный ответ. Проверьте доступность Web App и CORS."); }
  if (!result || result.ok !== true) throw new Error(result?.error || "Сервер не подтвердил сохранение");
  return result;
}

// Отправляется сразу после подтверждения каждой карточки.
// Сервер записывает только поля этой карточки в строку sessionId участника.
async function submitMovie(currentState, movieNumber) {
  const payload = CinemaLogic.buildMoviePayload(currentState, EPISODE, movieNumber);
  const movie = payload.movie || {};
  return postApiPayload({
    action: "saveRatings",
    episode: EPISODE.id,
    version: EPISODE.version,
    sessionId: currentState.sessionId,
    ratings: [{
      movie: Number(movieNumber),
      impression: movie.firstImpression,
      continue: movie.continueWatching,
      seen: movie.seen,
      imdb: movie.predictedImdb
    }]
  });
}

// Финальный Top-3 дописывается в ту же строку, найденную по episode+version+sessionId.
async function submitTop3(currentState) {
  const payload = CinemaLogic.buildTop3Payload(currentState, EPISODE);
  return postApiPayload({
    action: "saveTop3",
    episode: EPISODE.id,
    version: EPISODE.version,
    sessionId: currentState.sessionId,
    top3: [Number(payload.top1), Number(payload.top2), Number(payload.top3)]
  });
}

// Каталог выпуска 6 добавляется через меню Apps Script, чтобы не раскрывать ключ API в браузере.
async function submitCatalog() {
  throw new Error("Каталог публикуется администратором через меню Apps Script → Синхронизировать каталог выпуска 6.");
}
