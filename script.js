// ======================================================
// Глобальное состояние
// ======================================================

let state;


// ======================================================
// Инициализация
// ======================================================

document.addEventListener("DOMContentLoaded", init);

function init() {

    state = loadState();

    renderHeader();

    renderMovies(state.movies);

    fillVotingSelects();

    restoreVoting();

	updateActiveCard();

    updateProgress();

    bindEvents();

}


// ======================================================
// События
// ======================================================

function bindEvents() {

    //--------------------------------------------------
    // Изменение карточки
    //--------------------------------------------------

    document.addEventListener("movieUpdated", (event) => {

		const { movie, state: movieState } = event.detail;

		state.movies[movie] = movieState;

		saveState(state);

    });

    //--------------------------------------------------
    // Подтверждение карточки
    //--------------------------------------------------

    document.addEventListener("movieConfirmed", (event) => {

		state.movies[event.detail.movie] = event.detail.state;

		saveState(state);

		updateProgress();

    });

    //--------------------------------------------------
    // Голосование
    //--------------------------------------------------

    document
        .getElementById("submit-results")
        .addEventListener(
            "click",
            submitVoting
        );

    [
        "first-place",
        "second-place",
        "third-place"
    ].forEach(id => {

        document
            .getElementById(id)
            .addEventListener(
                "change",
                votingChanged
            );

    });

}

// ======================================================
// заполнение выпадающих списков
// ======================================================

function fillVotingSelects() {

    const selects = [

        document.getElementById("first-place"),

        document.getElementById("second-place"),

        document.getElementById("third-place"),

    ];

    selects.forEach(select => {

        EPISODE.movies.forEach((movie, index) => {

            const option =
                document.createElement("option");

            option.value = index + 1;

            option.textContent =
                `${index + 1}. ${movie.title}`;

            select.append(option);

        });

    });

}

// ======================================================
// Восстановление голосования
// ======================================================

function restoreVoting() {

    const voting = state.voting;

    document.getElementById("first-place").value =
        voting.first;

    document.getElementById("second-place").value =
        voting.second;

    document.getElementById("third-place").value =
        voting.third;

    if (voting.submitted) {
		
		lockVoting();

    }

    votingChanged();

}

// ======================================================
// Проверка голосования
// ======================================================

function votingChanged() {

	if (state.voting.submitted) {
		return;
	}

    const first =
        document.getElementById("first-place").value;

    const second =
        document.getElementById("second-place").value;

    const third =
        document.getElementById("third-place").value;

    state.voting = {

        ...state.voting,

        first,

        second,

        third,

    };

    saveState(state);

    const unique =
        new Set([first, second, third]);

    const valid =
        first &&
        second &&
        third &&
        unique.size === 3;

    document
        .getElementById("submit-results")
        .disabled = !valid;

}

// ======================================================
// Прогресс
// ======================================================

function updateProgress() {

    const completed =
        Object.values(state.movies)
            .filter(movie => movie && movie.confirmed)
            .length;

    const total = EPISODE.movies.length;

    const lastIndex = total;

    const lastMovieConfirmed =
        state.movies[lastIndex]?.confirmed === true;

    const percent =
        completed / total * 100;

    const bar =
        document.getElementById("bottom-progress-bar");

    bar.style.width = `${percent}%`;

    const votingSection =
        document.getElementById("voting-section");

    const shouldShowVoting =
        lastMovieConfirmed || state.voting.submitted;

    votingSection.classList.toggle(
        "hidden",
        !shouldShowVoting
    );
}

// ======================================================
// Прогресс
// ======================================================

async function submitVoting() {

	setSubmitButtonState("sending");

    try {

        await submitResults(state);

        state.voting.submitted = true;
        state.voting.submittedAt = new Date().toISOString();

        saveState(state);

        lockVoting();

    } catch (error) {

        console.error(error);

        button.disabled = false;
        button.textContent = "Подтвердить";

        alert("Не удалось отправить результаты. Попробуйте еще раз.");

    }

}

function lockVoting() {
	setSubmitButtonState("success");
	document.getElementById("bottom-progress-bar")
		.classList.add("locked");

	document
		.getElementById("voting-section")
		.classList.remove("hidden");
	document
        .getElementById("voting-section")
		.classList.add("locked");
		
	document
		.querySelectorAll("#voting-section select")
		.forEach(select => {

			select.disabled = true;

	});
}

function setSubmitButtonState(state) {

    const button = document.getElementById("submit-results");

    switch (state) {

        case "ready":
            button.disabled = false;
            button.textContent = "🙂 Отправить результаты";
            button.classList.remove("success");
			button.classList.remove("waiting");
            break;

        case "sending":
            button.disabled = true;
            button.textContent = "⏳ Отправляем результаты...";
			button.classList.add("waiting");
            button.classList.remove("success");
            break;

        case "success":
            button.disabled = true;
            button.textContent = "❤️ Спасибо! Ваш голос учтен.";
			button.classList.remove("waiting");
            button.classList.add("success");
            break;

    }

}