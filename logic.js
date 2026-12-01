/* Чистая бизнес-логика — отдельно от DOM, чтобы проверять её в Node.js. */
(function (root) {
  const EMPTY_MOVIE = Object.freeze({
    firstImpression: "", continueWatching: "", seen: "", predictedImdb: "", confirmed: false, confirmedAt: "", syncStatus: "local"
  });

  function emptyMovie() { return { ...EMPTY_MOVIE }; }

  function normalizeMovie(movie) {
    if (!movie || typeof movie !== "object") return emptyMovie();
    return {
      firstImpression: movie.firstImpression ?? "",
      continueWatching: movie.continueWatching ?? "",
      seen: movie.seen ?? "",
      predictedImdb: movie.predictedImdb ?? "",
      confirmed: movie.confirmed === true,
      confirmedAt: movie.confirmedAt ?? "",
      syncStatus: movie.syncStatus ?? (movie.confirmed === true ? "pending" : "local")
    };
  }

  function syncStatusLabel(status) {
    const labels = {
      pending: "⏳ Отправляем оценку…",
      synced: "✔ Оценка сохранена",
      error: "⚠ Не удалось отправить",
      local: "Оценка сохранена"
    };
    return labels[status] || "";
  }

  function nextEditableMovie(movieStates, movieCount, afterNumber = 0) {
    const count = Number(movieCount) || 0;
    if (count < 1) return null;
    const start = Number(afterNumber) || 0;
    for (let step = 1; step <= count; step++) {
      const candidate = ((start + step - 1) % count) + 1;
      if (movieStates?.[candidate]?.confirmed !== true) return candidate;
    }
    return null;
  }

  function validateVoting(voting) {
    const values = [voting?.first ?? "", voting?.second ?? "", voting?.third ?? ""];
    return values.every(Boolean) && new Set(values).size === 3;
  }

  function buildMoviePayload(state, episode, movieNumber, timestamp = new Date().toISOString()) {
    const index = Number(movieNumber);
    if (!Number.isInteger(index) || index < 1 || index > episode.movies.length) {
      throw new RangeError("Unknown movie number");
    }
    return {
      action: "save_movie",
      episode: episode.id,
      version: episode.version,
      sessionId: state?.sessionId ?? "",
      movieNumber: index,
      movieId: `${episode.id}-v${episode.version}-m${index}`,
      movieTitle: episode.movies[index - 1].title,
      timestamp,
      movie: normalizeMovie(state?.movies?.[index])
    };
  }

  function buildTop3Payload(state, episode, timestamp = new Date().toISOString()) {
    return {
      action: "submit_top3",
      episode: episode.id,
      version: episode.version,
      sessionId: state?.sessionId ?? "",
      timestamp,
      top1: state?.voting?.first ?? "",
      top2: state?.voting?.second ?? "",
      top3: state?.voting?.third ?? ""
    };
  }

  function buildCatalogPayload(episode, timestamp = new Date().toISOString()) {
    if (!episode || !episode.id || episode.version == null || !Array.isArray(episode.movies)) {
      throw new TypeError("Invalid episode catalog");
    }
    return {
      action: "sync_catalog",
      episode: episode.id,
      version: episode.version,
      timestamp,
      movies: episode.movies.map((movie, index) => ({
        movieNumber: index + 1,
        title: String(movie?.title ?? "").trim(),
        imdb: movie?.imdb == null || movie.imdb === "" ? "" : Number(String(movie.imdb).replace(",", ".")),
        year: movie?.year ?? "",
        type: movie?.type ?? "",
        country: movie?.country ?? ""
      }))
    };
  }

  function buildSubmissionPayload(state, episode, timestamp = new Date().toISOString()) {
    // Совместимость со старым форматом экспорта и тестов; новая отправка идёт по карточкам.
    const movies = {};
    episode.movies.forEach((movie, index) => {
      movies[index + 1] = normalizeMovie(state?.movies?.[index + 1]);
    });
    return {
      episode: episode.id,
      version: episode.version,
      timestamp,
      sessionId: state?.sessionId ?? "",
      submissionId: state?.voting?.submissionId ?? "",
      top1: state?.voting?.first ?? "",
      top2: state?.voting?.second ?? "",
      top3: state?.voting?.third ?? "",
      movies
    };
  }

  const api = { emptyMovie, normalizeMovie, syncStatusLabel, nextEditableMovie, validateVoting, buildMoviePayload, buildTop3Payload, buildCatalogPayload, buildSubmissionPayload };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CinemaLogic = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
