function renderHeader() {
  document.title = CONFIG.projectName;
  const instagram = document.getElementById("instagram-link");
  instagram.href = CONFIG.instagram;
  instagram.rel = "noopener noreferrer";
  document.getElementById("episode-title").textContent = EPISODE.title || `${CONFIG.projectName} · Выпуск ${EPISODE.id}`;
  document.getElementById("episode-date").textContent = EPISODE.date || "";
}

function createStars(name, selected = 0, disabled = false) {
  const wrapper = document.createElement("div");
  wrapper.className = "stars";
  wrapper.setAttribute("role", "group");
  wrapper.setAttribute("aria-label", name === "first" ? "Первое впечатление" : "Смотрел(а) бы дальше");
  for (let value = 1; value <= 5; value++) {
    const star = document.createElement("button");
    star.type = "button";
    star.className = `star${value <= Number(selected) ? " active" : ""}`;
    star.textContent = "★";
    star.setAttribute("aria-label", `${value} из 5`);
    star.setAttribute("aria-pressed", String(value === Number(selected)));
    star.disabled = disabled;
    star.addEventListener("click", () => {
      wrapper.dataset.value = String(value);
      [...wrapper.children].forEach((item, index) => {
        item.classList.toggle("active", index < value);
        item.setAttribute("aria-pressed", String(index + 1 === value));
      });
      wrapper.dispatchEvent(new Event("change"));
    });
    wrapper.append(star);
  }
  wrapper.dataset.name = name;
  wrapper.dataset.value = String(selected || 0);
  return wrapper;
}

function createSeenSelector(selected = "", disabled = false, index = 0) {
  const wrapper = document.createElement("div");
  wrapper.className = "radio-group";
  ["Да", "Нет"].forEach(value => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = `seen-${index}`;
    input.value = value;
    input.checked = selected === value;
    input.disabled = disabled;
    label.append(input, document.createTextNode(` ${value}`));
    wrapper.append(label);
  });
  return wrapper;
}

function createMovieCard(movie, index, savedState = null) {
  const movieState = CinemaLogic.normalizeMovie(savedState);
  const locked = movieState.confirmed;
  const card = document.createElement("section");
  card.className = `movie-card${locked ? " locked" : ""}`;
  card.dataset.movie = String(index + 1);
  const savedLabel = locked
    ? CinemaLogic.syncStatusLabel(movieState.syncStatus)
    : "";
  card.innerHTML = `<div class="movie-header"><div class="movie-number">${index + 1} / ${EPISODE.movies.length}</div><div class="saved">${savedLabel}</div></div>`;

  function addQuestion(labelText, element) {
    const block = document.createElement("div"); block.className = "question";
    const label = document.createElement("label"); label.textContent = labelText;
    block.append(label, element); card.append(block);
  }

  const firstStars = createStars("first", movieState.firstImpression, locked);
  const continueStars = createStars("continue", movieState.continueWatching, locked);
  const seen = createSeenSelector(movieState.seen, locked, index + 1);
  const imdb = document.createElement("input");
  imdb.type = "number"; imdb.inputMode = "decimal"; imdb.min = "0"; imdb.max = "10"; imdb.step = "0.1";
  imdb.placeholder = "От 0 до 10. Например, 8.2"; imdb.value = movieState.predictedImdb; imdb.disabled = locked;
  addQuestion("Первое впечатление", firstStars);
  addQuestion("Смотрел(а) бы дальше", continueStars);
  addQuestion("Смотрел(а) раньше?", seen);
  addQuestion("Как думаешь, какую оценку получил фильм на IMDb?", imdb);

  const title = document.createElement("div"); title.className = `movie-title${locked ? " visible" : ""}`;
  title.textContent = `${movie.type}: ${movie.title}`; card.append(title);
  const button = document.createElement("button"); button.className = "primary-button"; button.type = "button";
  button.textContent = locked ? "Оценка сохранена" : "Сохранить оценку"; button.disabled = locked; card.append(button);
  const retry = document.createElement("button"); retry.type = "button"; retry.className = "secondary-button retry-sync"; retry.textContent = "Повторить отправку"; retry.hidden = movieState.syncStatus !== "error"; card.append(retry);
  retry.addEventListener("click", () => card.dispatchEvent(new CustomEvent("retryMovieSync", { bubbles: true, detail: { movie: index + 1 } })));

  function collectState() {
    return {
      firstImpression: firstStars.dataset.value === "0" ? "" : Number(firstStars.dataset.value),
      continueWatching: continueStars.dataset.value === "0" ? "" : Number(continueStars.dataset.value),
      seen: seen.querySelector("input:checked")?.value ?? "",
      predictedImdb: imdb.value.trim()
    };
  }
  function emitUpdate() {
    if (locked) return;
    card.dispatchEvent(new CustomEvent("movieUpdated", { bubbles: true, detail: { movie: index + 1, state: collectState() } }));
    validate();
  }
  function validate() {
    button.disabled = locked || !(Number(firstStars.dataset.value) > 0 && Number(continueStars.dataset.value) > 0 && seen.querySelector("input:checked") && imdb.value.trim() !== "" && imdb.validity.valid && Number(imdb.value) >= 0 && Number(imdb.value) <= 10);
  }
  [firstStars, continueStars].forEach(el => el.addEventListener("change", emitUpdate));
  seen.querySelectorAll("input").forEach(input => input.addEventListener("change", emitUpdate));
  imdb.addEventListener("input", emitUpdate);
  imdb.addEventListener("blur", () => {
    if (imdb.value.trim() === "") return;
    const value = Number(imdb.value);
    if (Number.isFinite(value)) imdb.value = Math.max(0, Math.min(10, value)).toFixed(1);
    emitUpdate();
  });
  button.addEventListener("click", () => {
    if (locked || button.disabled) return;
    const confirmedState = { ...collectState(), confirmed: true, confirmedAt: new Date().toISOString(), syncStatus: "pending" };
    card.dispatchEvent(new CustomEvent("movieConfirmed", { bubbles: true, detail: { movie: index + 1, state: confirmedState } }));
    lockCard();
  });
  function lockCard() {
    card.classList.add("locked"); card.classList.remove("active");
    card.querySelectorAll("input, button").forEach(control => { if (!control.classList.contains("retry-sync")) control.disabled = true; });
    title.classList.add("visible");
    card.querySelector(".saved").textContent = CinemaLogic.syncStatusLabel(movieState.syncStatus);
    button.textContent = "Оценка сохранена";
  }
  if (locked) lockCard(); else validate();
  return card;
}

function renderMovies(movieStates) {
  const container = document.getElementById("movies-container");
  container.innerHTML = "";
  EPISODE.movies.forEach((movie, index) => container.append(createMovieCard(movie, index, movieStates[index + 1])));
}

function updateActiveCard(preferredNumber = 0, advance = false) {
  const cards = [...document.querySelectorAll(".movie-card")];
  cards.forEach(card => card.classList.remove("active"));
  let targetNumber = 0;
  const preferred = Number(preferredNumber);
  if (preferred && !advance && state.movies[preferred]?.confirmed !== true) {
    targetNumber = preferred;
  } else {
    targetNumber = CinemaLogic.nextEditableMovie(state.movies, EPISODE.movies.length, preferred);
  }
  const target = targetNumber
    ? cards.find(card => Number(card.dataset.movie) === targetNumber)
    : null;
  if (target && !state.voting.submitted) target.classList.add("active");
}
