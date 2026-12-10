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

// Вызывается только из локальной админ-панели. Ключ вводится вручную и не хранится в файлах сайта.
async function submitCatalog(apiKey) {
  if (!apiKey) throw new Error("Не указан ключ синхронизации каталога.");
  const films = EPISODE.movies.map((movie, index) => ({
    episode: Number(EPISODE.id),
    version: Number(EPISODE.version || 1),
    movie: index + 1,
    title: movie.title,
    originalTitle: movie.originalTitle || "",
    type: movie.type || "",
    year: movie.year ?? "",
    country: movie.country || "",
    genres: Array.isArray(movie.genres) ? movie.genres : [],
    duration: movie.duration ?? "",
    durationUnit: movie.durationUnit || "",
    imdb: movie.imdb ?? "",
    imdbId: movie.imdbId || "",
    imdbLink: movie.imdbLink || "",
    kinopoisk: movie.kinopoisk ?? "",
    kinopoiskId: movie.kinopoiskId || "",
    kinopoiskLink: movie.kinopoiskLink || "",
    posterUrl: movie.poster || "",
    plot: movie.plot || "",
    fact1: movie.facts?.[0] || "",
    fact2: movie.facts?.[1] || "",
    fact3: movie.facts?.[2] || ""
  }));
  return postApiPayload({
    action: "syncFilms",
    apiKey,
    films
  });
}
