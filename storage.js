function getStorageKey() {
  const search = typeof globalThis.location !== "undefined" ? globalThis.location.search : "";
  const adminMode = new URLSearchParams(search).get("admin") === "1";
  const suffix = adminMode ? "-admin" : "";
  return `${CONFIG.storagePrefix}-${EPISODE.id}-v${EPISODE.version}${suffix}`;
}

function createEmptyState() {
  return { schemaVersion: 3, sessionId: "", movies: {}, voting: { first: "", second: "", third: "", submitted: false, submittedAt: "", submissionId: "" } };
}

function loadState() {
  try {
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return createEmptyState();
    const defaults = createEmptyState();
    return {
      ...defaults,
      ...parsed,
      schemaVersion: 3,
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : "",
      movies: parsed.movies && typeof parsed.movies === "object" ? parsed.movies : {},
      voting: { ...defaults.voting, ...(parsed.voting || {}) }
    };
  } catch (error) {
    console.warn("Не удалось прочитать сохранённое голосование:", error);
    return createEmptyState();
  }
}

function saveState(nextState) {
  try {
    localStorage.setItem(getStorageKey(), JSON.stringify(nextState));
    return true;
  } catch (error) {
    console.error("Не удалось сохранить голосование:", error);
    if (typeof globalThis.alert === "function") globalThis.alert("Браузер не смог сохранить данные. Проверьте свободное место и настройки приватности.");
    return false;
  }
}

function clearEpisode() { localStorage.removeItem(getStorageKey()); }

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStorageKey, createEmptyState, loadState, saveState, clearEpisode };
}
