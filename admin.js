function initAdminPanel() {
  const panel = document.getElementById("admin-panel");
  const enabled = new URLSearchParams(location.search).get("admin") === "1";
  if (!enabled) return;
  document.body.classList.add("admin-mode");
  panel.classList.remove("hidden");

  const idInput = document.getElementById("admin-test-id");
  idInput.value = state.sessionId;

  const catalogButton = document.getElementById("admin-sync-catalog");
  const catalogStatus = document.getElementById("admin-catalog-status");
  if (catalogButton) catalogButton.hidden = false;
  if (catalogStatus) catalogStatus.textContent = "Загружает каталог текущего выпуска из JSON в Google Sheets. Потребуется ключ синхронизации из Script Properties."; 
  if (catalogButton) {
    catalogButton.addEventListener("click", async () => {
      const apiKey = prompt("Введите CATALOG_SYNC_KEY из настроек свойств скрипта Google Apps Script:");
      if (!apiKey) {
        if (catalogStatus) catalogStatus.textContent = "Загрузка отменена.";
        return;
      }
      catalogButton.disabled = true;
      catalogStatus.textContent = `Загружаем ${EPISODE.movies.length} фильмов выпуска ${EPISODE.id}…`;
      try {
        const result = await submitCatalog(apiKey);
        catalogStatus.textContent = `Готово: загружено ${result.count} фильмов выпуска ${EPISODE.id}.`;
        alert(`Каталог выпуска ${EPISODE.id} успешно обновлён. Фильмов: ${result.count}.`);
      } catch (error) {
        catalogStatus.textContent = `Не удалось загрузить каталог: ${error.message}`;
        alert(`Ошибка загрузки каталога: ${error.message}`);
      } finally {
        catalogButton.disabled = false;
      }
    });
  }

  document.getElementById("admin-generate-test-id").addEventListener("click", () => {
    const hasConfirmed = Object.values(state.movies).some(movie => movie?.confirmed);
    if (hasConfirmed && !confirm("Создать новую тестовую запись? Текущие карточки останутся в предыдущей записи, а локальное состояние будет очищено.")) return;
    state = createEmptyState();
    state.sessionId = createAdminTestId();
    saveState(state);
    idInput.value = state.sessionId;
    refreshApp();
  });

  document.getElementById("admin-fill-all").addEventListener("click", () => {
    EPISODE.movies.forEach((_, i) => {
      if (!state.movies[i + 1]?.confirmed) state.movies[i + 1] = makeTestMovie(i + 1, false);
    });
    saveState(state); refreshApp();
  });
  document.getElementById("admin-clear-all").addEventListener("click", () => {
    if (!confirm("Сбросить все карточки и голосование этой тестовой сессии в браузере? Уже отправленные ответы не удаляются.")) return;
    state = createEmptyState();
    state.sessionId = idInput.value || createAdminTestId();
    saveState(state); refreshApp();
  });
  document.getElementById("admin-fill-voting").addEventListener("click", () => {
    state.voting = { ...state.voting, first: "1", second: "2", third: "3", ratingsConfirmed: true, submitted: false, submittedAt: "" };
    saveState(state); refreshApp();
  });
  document.getElementById("admin-reset-voting").addEventListener("click", () => {
    state.voting = createEmptyState().voting; saveState(state); refreshApp();
  });

  const list = document.getElementById("admin-card-controls"); list.innerHTML = "";
  EPISODE.movies.forEach((movie, i) => {
    const row = document.createElement("div"); row.className = "admin-card-row";
    const label = document.createElement("span"); label.textContent = `${i + 1}. ${movie.title}`;
    const fill = document.createElement("button"); fill.textContent = "Заполнить"; fill.type = "button";
    fill.addEventListener("click", () => {
      if (state.movies[i + 1]?.confirmed) return;
      state.movies[i + 1] = makeTestMovie(i + 1, false);
      saveState(state); refreshApp(i + 1);
      document.querySelector(`.movie-card[data-movie="${i + 1}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const partial = document.createElement("button"); partial.textContent = "Частично"; partial.type = "button";
    partial.addEventListener("click", () => {
      if (state.movies[i + 1]?.confirmed) return;
      state.movies[i + 1] = makePartialTestMovie(i + 1);
      saveState(state); refreshApp(i + 1);
      document.querySelector(`.movie-card[data-movie="${i + 1}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const clear = document.createElement("button"); clear.textContent = "Сбросить"; clear.type = "button";
    clear.addEventListener("click", () => {
      if (state.movies[i + 1]?.confirmed) {
        alert("Эта карточка уже сохранена. Создайте новый тестовый ID для следующей тестовой записи.");
        return;
      }
      delete state.movies[i + 1]; saveState(state); refreshApp();
    });
    row.append(label, fill, partial, clear); list.append(row);
  });
  document.getElementById("admin-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ episode: EPISODE.id, version: EPISODE.version, sessionId: state.sessionId, state }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = `kinodegustation-${EPISODE.id}-test-state.json`; a.click(); URL.revokeObjectURL(url);
  });
}

function makeTestMovie(number) {
  return {
    firstImpression: number % 5 + 1,
    continueWatching: (number + 2) % 5 + 1,
    seen: number % 2 ? "Да" : "Нет",
    predictedImdb: (6 + number / 10).toFixed(1),
    confirmed: false,
    confirmedAt: "",
    syncStatus: "local"
  };
}

function makePartialTestMovie(number) {
  return {
    firstImpression: number % 5 + 1,
    continueWatching: "",
    seen: number % 2 ? "Да" : "",
    predictedImdb: "",
    confirmed: false,
    confirmedAt: "",
    syncStatus: "local"
  };
}

function refreshApp(preferredMovie = 0) {
  renderMovies(state.movies);
  fillVotingSelects();
  restoreVoting();
  updateActiveCard(preferredMovie);
  updateProgress();
  renderShareCard();
}
