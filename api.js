async function submitResults(state) {

    const form = new FormData();

    form.append("payload", JSON.stringify({
        episode: EPISODE.id,
        timestamp: new Date().toISOString(),
        top1: state.voting.first,
        top2: state.voting.second,
        top3: state.voting.third,
        movies: state.movies
    }));

    const response = await fetch(CONFIG.api, {
        method: "POST",
        body: form
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
}