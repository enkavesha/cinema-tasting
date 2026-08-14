// ======================================================
// Ключ localStorage
// ======================================================

function getStorageKey() {

    return `${CONFIG.storagePrefix}-${EPISODE.id}-v${EPISODE.version}`;

}


// ======================================================
// Создание пустого состояния
// ======================================================

function createEmptyState() {

    return {

        movies: {},

        voting: {

            first: "",

            second: "",

            third: "",

            submitted: false,

        }

    };

}


// ======================================================
// Загрузка
// ======================================================

function loadState() {

    const json = localStorage.getItem(getStorageKey());

    if (!json)
        return createEmptyState();

    try {

        return JSON.parse(json);

    }

    catch {

        return createEmptyState();

    }

}


// ======================================================
// Сохранение
// ======================================================

function saveState(state) {

    localStorage.setItem(

        getStorageKey(),

        JSON.stringify(state)

    );

}


// ======================================================
// Получение фильма
// ======================================================

function getMovieState(index) {

    const state = loadState();

    return state.movies[index] ?? null;

}


// ======================================================
// Сохранение фильма
// ======================================================

function saveMovieState(index, movieState) {

    const state = loadState();

    state.movies[index] = movieState;

    saveState(state);

}


// ======================================================
// Голосование
// ======================================================

function getVotingState() {

    return loadState().voting;

}


function saveVotingState(voting) {

    const state = loadState();

    state.voting = voting;

    saveState(state);

}


// ======================================================
// Очистить выпуск
// ======================================================

function clearEpisode() {

    localStorage.removeItem(getStorageKey());

}