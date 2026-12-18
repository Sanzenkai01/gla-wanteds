window.GLASelection = (() => {
  const STORAGE_KEY = "gla-wanted-selections-v1";
  const USED_STORAGE_KEY = "gla-used-characters-v1";

  function getCurrentWeekKey() {
    const monday = new Date();
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
  }

  function sanitize(raw) {
    if (!raw || typeof raw !== "object") return {};
    const clean = {};
    const wantedIds = new Set(window.GLA_WANTEDS.map(wanted => wanted.id));
    const characterIds = new Set(window.GLA_CHARACTERS.map(character => character.id));
    Object.entries(raw).forEach(([wantedId, characterIdsValue]) => {
      if (!wantedIds.has(wantedId) || !Array.isArray(characterIdsValue)) return;
      const valid = [...new Set(characterIdsValue)].filter(characterId => characterIds.has(characterId));
      if (valid.length) clean[wantedId] = valid;
    });
    return clean;
  }

  function load() {
    try {
      return sanitize(JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"));
    } catch {
      return {};
    }
  }

  function save(selections) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitize(selections)));
  }

  function clear() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function loadUsed() {
    try {
      const saved = JSON.parse(localStorage.getItem(USED_STORAGE_KEY) || "null");
      if (!saved || saved.week !== getCurrentWeekKey() || !Array.isArray(saved.characters)) return new Set();
      const characterIds = new Set(window.GLA_CHARACTERS.map(character => character.id));
      return new Set(saved.characters.filter(characterId => characterIds.has(characterId)));
    } catch {
      return new Set();
    }
  }

  function saveUsed(characterIds) {
    if (!characterIds.size) {
      localStorage.removeItem(USED_STORAGE_KEY);
      return;
    }
    localStorage.setItem(USED_STORAGE_KEY, JSON.stringify({
      week: getCurrentWeekKey(),
      characters: [...characterIds]
    }));
  }

  function toggle(selections, wantedId, characterId) {
    const next = { ...selections };
    const current = new Set(next[wantedId] || []);
    if (current.has(characterId)) current.delete(characterId);
    else current.add(characterId);
    if (current.size) next[wantedId] = [...current];
    else delete next[wantedId];
    return next;
  }

  return { STORAGE_KEY, USED_STORAGE_KEY, load, save, clear, loadUsed, saveUsed, sanitize, toggle };
})();
