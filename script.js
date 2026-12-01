let state;
let submitting = false;
const syncingMovies = new Set();

document.addEventListener("DOMContentLoaded", init);

function init() {
  state = loadState();
  const isAdminMode = new URLSearchParams(location.search).get("admin") === "1";
  if (isAdminMode) {
    if (!state.sessionId || !state.sessionId.startsWith("TEST-")) state.sessionId = createAdminTestId();
  } else if (!state.sessionId || state.sessionId.startsWith("TEST-")) {
    state.sessionId = createSessionId();
  }
  // Старые подтверждённые карточки после миграции нужно дослать в таблицу.
  Object.keys(state.movies).forEach(key => {
    const movie = CinemaLogic.normalizeMovie(state.movies[key]);
    if (movie.confirmed && !["synced", "local"].includes(movie.syncStatus)) movie.syncStatus = "pending";
    state.movies[key] = movie;
  });
  saveState(state);
  renderHeader();
  renderMovies(state.movies);
  fillVotingSelects();
  restoreVoting();
  if (state.voting.submitted) lockAllMovieCards();
  updateActiveCard();
  updateProgress();
  bindEvents();
  renderShareCard();
  initAdminPanel();
  retryPendingMovies();
}

function createSessionId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `session-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function createAdminTestId() {
  const suffix = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 10)
    : Math.random().toString(36).slice(2, 12);
  return `TEST-${EPISODE.id}-v${EPISODE.version}-${Date.now()}-${suffix}`;
}

function bindEvents() {
  document.addEventListener("movieUpdated", event => {
    const { movie, state: movieState } = event.detail;
    if (state.movies[movie]?.confirmed) return;
    state.movies[movie] = { ...movieState, confirmed: false, syncStatus: "local" };
    saveState(state);
    updateActiveCard(movie);
    setSaveStatus("Черновик сохранён на этом устройстве. Нажмите «Сохранить оценку», чтобы отправить ответ.");
  });

  document.addEventListener("movieConfirmed", event => {
    const { movie, state: movieState } = event.detail;
    if (state.movies[movie]?.confirmed) return;
    state.movies[movie] = { ...movieState, confirmed: true, syncStatus: "pending" };
    saveState(state);
    updateProgress();
    updateActiveCard(movie, true);
    syncMovie(movie);
  });

  document.addEventListener("retryMovieSync", event => syncMovie(Number(event.detail.movie), true));

  document.getElementById("submit-results").addEventListener("click", submitVoting);
  ["first-place", "second-place", "third-place"].forEach(id => {
    document.getElementById(id).addEventListener("change", votingChanged);
  });
  document.getElementById("confirm-ratings-complete").addEventListener("change", votingChanged);
  document.getElementById("share-button").addEventListener("click", shareResults);
  document.getElementById("download-card").addEventListener("click", downloadShareCard);
  document.getElementById("copy-link").addEventListener("click", copyProjectLink);
}

function fillVotingSelects() {
  const selects = ["first-place", "second-place", "third-place"].map(id => document.getElementById(id));
  selects.forEach(select => {
    select.replaceChildren(new Option("Выберите фильм", ""));
    EPISODE.movies.forEach((movie, index) => {
      const option = document.createElement("option");
      option.value = String(index + 1);
      option.textContent = `${index + 1}. ${movie.title}`;
      select.append(option);
    });
  });
}

function restoreVoting() {
  const voting = state.voting;
  document.getElementById("first-place").value = voting.first;
  document.getElementById("second-place").value = voting.second;
  document.getElementById("third-place").value = voting.third;
  document.getElementById("confirm-ratings-complete").checked = Boolean(voting.ratingsConfirmed);
  if (voting.submitted) {
    lockVoting();
  } else {
    document.getElementById("share-section").classList.add("hidden");
    document.getElementById("voting-section").classList.remove("locked");
    document.getElementById("bottom-progress-bar").classList.remove("locked");
    document.querySelectorAll("#voting-section select, #confirm-ratings-complete").forEach(control => control.disabled = false);
    setSubmitButtonState("ready");
  }
  votingChanged();
}

function votingChanged() {
  if (state.voting.submitted) return;
  const first = document.getElementById("first-place").value;
  const second = document.getElementById("second-place").value;
  const third = document.getElementById("third-place").value;
  const ratingsConfirmed = document.getElementById("confirm-ratings-complete").checked;
  state.voting = { ...state.voting, first, second, third, ratingsConfirmed };
  saveState(state);
  document.getElementById("submit-results").disabled = !(CinemaLogic.validateVoting(state.voting) && ratingsConfirmed);
  renderShareCard();
}

function updateProgress() {
  const completed = Object.values(state.movies).filter(movie => movie?.confirmed).length;
  const synced = Object.values(state.movies).filter(movie => movie?.confirmed && movie.syncStatus === "synced").length;
  const percent = EPISODE.movies.length ? completed / EPISODE.movies.length * 100 : 0;
  document.getElementById("bottom-progress-bar").style.width = `${percent}%`;
  document.getElementById("voting-section").classList.remove("hidden");
  const label = document.getElementById("progress-label");
  if (label) label.textContent = `Сохранено оценок: ${completed} из ${EPISODE.movies.length} · отправлено: ${synced}`;
}

function setSaveStatus(message, kind = "info") {
  const element = document.getElementById("save-status");
  if (!element) return;
  element.textContent = message;
  element.dataset.state = kind;
}

async function syncMovie(movieNumber, force = false) {
  const movie = state.movies[movieNumber];
  if (!movie?.confirmed || syncingMovies.has(movieNumber)) return;
  if (movie.syncStatus === "synced" && !force) return;
  syncingMovies.add(movieNumber);
  movie.syncStatus = "pending";
  saveState(state);
  updateMovieSyncUi(movieNumber);
  setSaveStatus(`Отправляем оценку фильма №${movieNumber}…`);
  try {
    await submitMovie(state, movieNumber);
    movie.syncStatus = "synced";
    movie.syncedAt = new Date().toISOString();
    saveState(state);
    setSaveStatus(`Оценка №${movieNumber} сохранена. Можно продолжать или закрыть страницу.`, "success");
  } catch (error) {
    console.error(`Не удалось отправить карточку ${movieNumber}:`, error);
    movie.syncStatus = "error";
    saveState(state);
    setSaveStatus(`Не удалось сохранить оценку №${movieNumber}. Проверьте соединение и нажмите «Повторить отправку».`, "error");
  } finally {
    syncingMovies.delete(movieNumber);
    updateMovieSyncUi(movieNumber);
    updateProgress();
  }
}

function updateMovieSyncUi(movieNumber) {
  const card = document.querySelector(`.movie-card[data-movie="${movieNumber}"]`);
  if (!card) return;
  const movie = state.movies[movieNumber];
  const status = card.querySelector(".saved");
  const retry = card.querySelector(".retry-sync");
  if (status) {
    const labels = { pending: "⏳ Отправляем оценку…", synced: "✔ Оценка сохранена", error: "⚠ Не удалось отправить", local: "Оценка сохранена на устройстве" };
    status.textContent = labels[movie?.syncStatus] || "";
  }
  if (retry) retry.hidden = movie?.syncStatus !== "error";
}

function retryPendingMovies() {
  Object.entries(state.movies).forEach(([number, movie]) => {
    if (movie?.confirmed && ["pending", "error"].includes(movie.syncStatus)) syncMovie(Number(number));
  });
}

async function submitVoting() {
  if (submitting || state.voting.submitted || !CinemaLogic.validateVoting(state.voting) || !state.voting.ratingsConfirmed) return;
  const confirmed = window.confirm("Внимание! После отправки вы не сможете изменить свою тройку фильмов — голосование окончательное. Оценки фильмов сохраняются отдельно после подтверждения каждой карточки. Проверьте выбор и подтвердите отправку?");
  if (!confirmed) return;
  submitting = true;
  setSubmitButtonState("sending");
  state.voting.submissionId ||= createSessionId();
  saveState(state);
  try {
    await submitTop3(state);
    state.voting.submitted = true;
    state.voting.submittedAt = new Date().toISOString();
    saveState(state);
    lockVoting();
    renderShareCard();
    setSaveStatus("Финальный выбор отправлен. Спасибо за участие!", "success");
  } catch (error) {
    console.error(error);
    setSubmitButtonState("ready");
    setSaveStatus("Не удалось отправить ваш выбор. Ваш выбор сохранён на устройстве — попробуйте ещё раз.", "error");
    alert("Не удалось отправить ваш выбор. Проверьте соединение и попробуйте ещё раз.");
  } finally {
    submitting = false;
  }
}

function lockVoting() {
  setSubmitButtonState("success");
  document.getElementById("bottom-progress-bar").classList.add("locked");
  document.getElementById("voting-section").classList.add("locked");
  document.querySelectorAll("#voting-section select, #confirm-ratings-complete").forEach(control => control.disabled = true);
  document.getElementById("share-section").classList.remove("hidden");
  lockAllMovieCards();
}

function lockAllMovieCards() {
  document.querySelectorAll(".movie-card").forEach(card => {
    const movieNumber = Number(card.dataset.movie);
    const isSaved = state.movies[movieNumber]?.confirmed === true;
    card.classList.remove("active");
    card.classList.toggle("final-locked", !isSaved);
    card.querySelectorAll("input, select, .star, button").forEach(control => {
      if (!control.classList.contains("retry-sync")) control.disabled = true;
    });
  });
}

function setSubmitButtonState(status) {
  const button = document.getElementById("submit-results");
  if (status === "ready") {
    button.disabled = !(CinemaLogic.validateVoting(state.voting) && state.voting.ratingsConfirmed);
    button.textContent = "Отправить финальный выбор";
    button.classList.remove("success", "waiting");
  } else if (status === "sending") {
    button.disabled = true;
    button.textContent = "⏳ Отправляем ваш выбор…";
    button.classList.add("waiting");
    button.classList.remove("success");
  } else {
    button.disabled = true;
    button.textContent = "❤️ Спасибо! Ваш голос учтён.";
    button.classList.remove("waiting");
    button.classList.add("success");
  }
}

function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[char]));
}

function wrapSvgText(text, maxChars = 31) {
  const words = String(text || "—").split(/\s+/);
  const lines = [];
  let line = "";
  words.forEach(word => {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) { lines.push(line); line = word; }
    else line = next;
  });
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

function buildShareCardSvg() {
  const picks = [state.voting.first, state.voting.second, state.voting.third];
  const medals = ["#D9A52E", "#AEB7C2", "#B77A50"];
  const rows = picks.map((value, index) => {
    const movie = EPISODE.movies[Number(value) - 1];
    const lines = wrapSvgText(movie?.title || "—", 27);
    const y = 475 + index * 178;
    const lineHeight = 46;
    const textY = y - ((lines.length - 1) * lineHeight) / 2 + 13;
    const medalX = 292;
    const titleX = 382;
    const titleLines = lines.map((line, lineIndex) => `<tspan x="${titleX}" dy="${lineIndex === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`).join("");
    return `<rect x="88" y="${y - 76}" width="904" height="152" rx="28" fill="#fffefd" stroke="#e8e1d3" stroke-width="2"/>
      <circle cx="${medalX}" cy="${y}" r="50" fill="${medals[index]}" stroke="#ffffff" stroke-width="6"/>
      <circle cx="${medalX}" cy="${y}" r="39" fill="none" stroke="#ffffff" stroke-opacity=".76" stroke-width="3"/>
      <text x="${medalX}" y="${y + 17}" text-anchor="middle" font-family="Arial,sans-serif" font-size="47" font-weight="700" fill="#ffffff">${index + 1}</text>
      <text x="${titleX}" y="${textY}" text-anchor="start" font-family="Arial,sans-serif" font-size="39" font-weight="700" fill="#292722">${titleLines}</text>`;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#faf6ed"/>
        <stop offset="1" stop-color="#f2ecdf"/>
      </linearGradient>
    </defs>
    <rect width="1080" height="1350" fill="url(#paper)"/>
    <rect x="38" y="38" width="1004" height="1274" rx="38" fill="none" stroke="#ded3bf" stroke-width="3"/>
    <text x="540" y="160" text-anchor="middle" font-family="Arial,sans-serif" font-size="46" font-weight="800" letter-spacing="4" fill="#806b4b">КИНОДЕГУСТАЦИЯ</text>
    <text x="540" y="211" text-anchor="middle" font-family="Arial,sans-serif" font-size="27" font-weight="500" letter-spacing="2.2" fill="#9a8667">ВЫПУСК №${Number(EPISODE.id)}</text>
    <circle cx="540" cy="278" r="6" fill="#c49b4b"/><circle cx="510" cy="278" r="4" fill="#c49b4b"/><circle cx="570" cy="278" r="4" fill="#c49b4b"/>
    <text x="540" y="374" text-anchor="middle" font-family="Arial,sans-serif" font-size="34" font-weight="700" letter-spacing="1.5" fill="#777064">МОЙ ТОП-3</text>
    ${rows}
    <circle cx="540" cy="1035" r="6" fill="#c49b4b"/><circle cx="510" cy="1035" r="4" fill="#c49b4b"/><circle cx="570" cy="1035" r="4" fill="#c49b4b"/>
    <text x="540" y="1180" text-anchor="middle" font-family="Arial,sans-serif" font-size="25" font-weight="600" fill="#706656">Впечатления, которые хочется обсудить</text>
    <text x="540" y="1235" text-anchor="middle" font-family="Arial,sans-serif" font-size="23" fill="#92733f">instagram.com/six_stars_space</text>
  </svg>`;
}

function renderShareCard() {
  const image = document.getElementById("share-card-image");
  if (!image) return;
  const svg = buildShareCardSvg();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  image.alt = `Моя тройка вечера: ${[state.voting.first, state.voting.second, state.voting.third].map(value => EPISODE.movies[Number(value) - 1]?.title || "не выбрано").join(", ")}. Кинодегустация, выпуск ${EPISODE.id}.`;
}

function projectUrl() {
  // Никогда не подставляем URL страницы голосования: по умолчанию ведём на аккаунт проекта.
  return CONFIG.projectUrl || CONFIG.instagram;
}

async function createSharePngBlob() {
  const svg = buildShareCardSvg();
  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const objectUrl = URL.createObjectURL(svgBlob);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG encoding failed")), "image/png"));
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function shareResults() {
  try {
    const blob = await createSharePngBlob();
    const file = new File([blob], `kinodegustation-${EPISODE.id}-top3.png`, { type: "image/png" });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: `Кинодегустация · выпуск ${EPISODE.id}` });
      return;
    }
    downloadBlob(blob, file.name);
    alert("Ваш браузер не поддерживает отправку изображения напрямую. Карточка сохранена — теперь её можно прикрепить в Instagram, Telegram или другую соцсеть.");
  } catch (error) {
    if (error?.name === "AbortError") return;
    console.error(error);
    alert("Не удалось подготовить изображение. Попробуйте скачать карточку отдельно.");
  }
}

async function downloadShareCard() {
  try {
    const blob = await createSharePngBlob();
    downloadBlob(blob, `kinodegustation-${EPISODE.id}-top3.png`);
  } catch (error) {
    console.error(error);
    alert("Не удалось сохранить карточку. Попробуйте ещё раз.");
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyProjectLink() {
  await copyText(projectUrl());
  const button = document.getElementById("copy-link");
  button.textContent = "Ссылка проекта скопирована";
  setTimeout(() => button.textContent = "Скопировать ссылку на проект", 1800);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const field = document.createElement("textarea");
  field.value = text;
  document.body.append(field);
  field.select();
  document.execCommand("copy");
  field.remove();
}
