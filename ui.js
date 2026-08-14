// ======================================================
// Заполнение шапки
// ======================================================

function renderHeader() {

    document.title = CONFIG.projectName;

    document.getElementById("instagram-link").href =
        CONFIG.instagram;

    document.getElementById("episode-title").textContent =
        `${CONFIG.projectName} · Выпуск ${CURRENT_EPISODE}`;

    document.getElementById("episode-date").textContent =
        CONFIG.date;

}

// ======================================================
// Создание звезд
// ======================================================

function createStars(name, selected = 0, disabled = false) {

    const wrapper = document.createElement("div");
    wrapper.className = "stars";

    for (let i = 1; i <= 5; i++) {

        const star = document.createElement("span");

        star.className = "star";

        star.textContent = "★";

        star.dataset.value = i;

        if (i <= selected)
            star.classList.add("active");

        if (!disabled) {

            star.addEventListener("click", () => {

                [...wrapper.children].forEach((s, index) => {

                    s.classList.toggle(
                        "active",
                        index < i
                    );

                });

                wrapper.dataset.value = i;

                wrapper.dispatchEvent(
                    new Event("change")
                );

            });

        }

        wrapper.appendChild(star);

    }

    wrapper.dataset.name = name;
    wrapper.dataset.value = selected;

    return wrapper;

}

// ======================================================
// Радиокнопки
// ======================================================

function createSeenSelector(selected = "") {

    const wrapper = document.createElement("div");

    wrapper.className = "radio-group";

    ["Да", "Нет"].forEach(value => {

        const label = document.createElement("label");

        const input = document.createElement("input");

        input.type = "radio";

        input.name = crypto.randomUUID();

        input.value = value;

        if (selected === value)
            input.checked = true;

        label.append(input);

        label.append(" " + value);

        wrapper.append(label);

    });

    return wrapper;

}
// ======================================================
// Карточка фильма
// ======================================================

function createMovieCard(
    movie,
    index,
    state = null
) {

    const card = document.createElement("section");

    card.className = "movie-card";
	
	card.dataset.movie = index + 1;
	
    card.innerHTML = `

        <div class="movie-header">

            <div class="movie-number">

                ${index + 1} / ${EPISODE.movies.length}

            </div>

            <div class="saved">

                ${state?.confirmed ? "✔ Ответ сохранен" : ""}

            </div>

        </div>

    `;

    //----------------------------------------------------

    function addQuestion(title, element) {

        const block =
            document.createElement("div");

        block.className = "question";

        const label =
            document.createElement("label");

        label.textContent = title;

        block.append(label);

        block.append(element);

        card.append(block);

    }

    //----------------------------------------------------
    // Звезды
    //----------------------------------------------------

    const firstStars =
        createStars(
            "first",
            state?.firstImpression ?? 0,
            state?.confirmed
        );

    const continueStars =
        createStars(
            "continue",
            state?.continueWatching ?? 0,
            state?.confirmed
        );

    addQuestion(
        "Первое впечатление",
        firstStars
    );

    addQuestion(
        "Смотрел(а) бы дальше",
        continueStars
    );

    //----------------------------------------------------
    // Видел ранее?
    //----------------------------------------------------

    const seen =
        createSeenSelector(
            state?.seen ?? ""
        );

    if (state?.confirmed) {

        seen
            .querySelectorAll("input")
            .forEach(i => i.disabled = true);

    }

    addQuestion(
        "Смотрел(а) раньше?",
        seen
    );

    //----------------------------------------------------
    // IMDb
    //----------------------------------------------------

    const imdb =
        document.createElement("input");

    imdb.type = "number";
	
    imdb.inputmode = "decimal";

    imdb.min = 0;

    imdb.max = 10;
	
    imdb.maxLength = 3;

    imdb.step = 0.1;

    imdb.placeholder = "От 0 до 10. Например, 8.2";

    imdb.value =
        state?.predictedImdb ?? "";

    imdb.disabled =
        state?.confirmed ?? false;

    addQuestion(
        "Как думаешь, какую оценку получил фильм на IMDb?",
        imdb
    );
	
	imdb.addEventListener("blur", () => {

		let value = Number(imdb.value);

		if (Number.isNaN(value))
			value = 0;

		value = Math.max(0, Math.min(10, value));

		imdb.value = value.toFixed(1);

	});

    //----------------------------------------------------
	    //----------------------------------------------------
    // Название фильма
    //----------------------------------------------------

    const movieStatus = document.createElement("div");

    movieStatus.className = "movie-status";
	
	const title = document.createElement("div");

    title.className = "movie-title";

    title.textContent = movie.type + ": " + movie.title;

    if (state?.confirmed)
        title.classList.add("visible");

    card.append(movieStatus);
    card.append(title);

    //----------------------------------------------------
    // Кнопка
    //----------------------------------------------------

    const button = document.createElement("button");

    button.className = "primary-button";

    button.textContent = "Подтвердить";

    card.append(button);

    //----------------------------------------------------
    // Проверка заполненности
    //----------------------------------------------------

    function validate() {

        if (state?.confirmed)
            return;

        const first =
            Number(firstStars.dataset.value);

        const second =
            Number(continueStars.dataset.value);

        const seenValue =
            seen.querySelector("input:checked");

        const imdbValue =
            imdb.value.trim();

        button.disabled = !(
            first &&
            second &&
            seenValue &&
            imdbValue
        );

    }
	
	function collectState() {

		return {

			firstImpression:
				Number(firstStars.dataset.value),

			continueWatching:
				Number(continueStars.dataset.value),

			seen:
				seen.querySelector("input:checked")?.value ?? "",

			predictedImdb:
				imdb.value

		};

	}

    //----------------------------------------------------
    // Изменения
    //----------------------------------------------------

    firstStars.addEventListener("change", () => {

		card.dispatchEvent(

			new CustomEvent(

				"movieUpdated",

				{

					bubbles: true,

					detail: {

						movie: index + 1,

						state: collectState()

					}

				}

			)

		);

		validate();

    });

    continueStars.addEventListener("change", () => {

		card.dispatchEvent(

			new CustomEvent(

				"movieUpdated",

				{

					bubbles: true,

					detail: {

						movie: index + 1,

						state: collectState()

					}

				}

			)

		);

		validate();

    });

    imdb.addEventListener("input", () => {
		card.dispatchEvent(

			new CustomEvent(

				"movieUpdated",

				{

					bubbles: true,

					detail: {

						movie: index + 1,

						state: collectState()

					}

				}

			)

		);

		validate();

    });

    seen
        .querySelectorAll("input")
        .forEach(input => {

            input.addEventListener("change", () => {

				card.dispatchEvent(

					new CustomEvent(

						"movieUpdated",

						{

							bubbles: true,

							detail: {

								movie: index + 1,

								state: collectState()

							}

						}

					)

				);

				validate();

            });

        });

    //----------------------------------------------------
    // Подтверждение
    //----------------------------------------------------

    button.addEventListener("click", () => {

		const movieState = collectState();

		movieState.confirmed = true;

		movieState.confirmedAt =
			new Date().toISOString();

		card.dispatchEvent(

			new CustomEvent(

				"movieConfirmed",

				{

					bubbles: true,

					detail: {

						movie: index + 1,
						state: movieState

					}

				}

			)

		);
		
		lockCard(card);
		updateActiveCard();
    });
	
	function lockCard(card) {

		card.classList.add("locked");
		card.classList.remove("active");

		card.querySelectorAll("input").forEach(input => {
			input.disabled = true;
		});

		card.querySelectorAll("button").forEach(button => {
			button.remove();
		});
		
		//TODO - фильм-сериал-мультик
		//card.querySelector(".movie-title").textContent = state.type + ': '+ movieTitle;
		//card.querySelector(".movie-title").textContent = movieTitle;
		card.querySelector(".movie-title").classList.add('visible');

		card.querySelector(".saved").textContent = "✔ Ответ сохранен";

	}
		
	if (state?.confirmed) {
		lockCard(card);
	}

    validate();

    return card;

}

// ======================================================
// Отрисовка всех фильмов
// ======================================================

function renderMovies(states) {

    const container =
        document.getElementById(
            "movies-container"
        );

    container.innerHTML = "";

    EPISODE.movies.forEach((movie, index) => {

        container.append(

            createMovieCard(

                movie,

                index,

                states[index + 1]

            )

        );

    });

}


function updateActiveCard() {

	const cards = [...document.querySelectorAll(".movie-card")];

	cards.forEach(card =>
		card.classList.remove("active")
	);

	const firstUnlocked = cards.find(
		card => !card.classList.contains("locked")
	);

	if (firstUnlocked) {
		firstUnlocked.classList.add("active");
	}

}
