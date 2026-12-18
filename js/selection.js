window.GLASelection = (() => {
  const STORAGE_KEY = "gla-wanted-selections-v1";
  const USED_STORAGE_KEY = "gla-used-characters-v1";
  const UNIQUE_USAGE_STORAGE_KEY = "gla-unique-character-usage-v1";
  const NOTES_STORAGE_KEY = "gla-character-notes-v1";
  const FEATURED_CHARACTERS_STORAGE_KEY = "gla-featured-characters-v1";
  const BRASILIA_OFFSET_MS = 3 * 60 * 60 * 1000;
  const USED_RESET_WEEKDAY = 4;

  function getCurrentWeekKey() {
    const monday = new Date();
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
  }

  function getNextUsedResetAt(now = new Date()) {
    const brasiliaClock = new Date(now.getTime() - BRASILIA_OFFSET_MS);
    let daysUntilReset = (USED_RESET_WEEKDAY - brasiliaClock.getUTCDay() + 7) % 7;
    if (daysUntilReset === 0 && brasiliaClock.getUTCHours() === 23 && brasiliaClock.getUTCMinutes() >= 59) {
      daysUntilReset = 7;
    }
    return Date.UTC(
      brasiliaClock.getUTCFullYear(),
      brasiliaClock.getUTCMonth(),
      brasiliaClock.getUTCDate() + daysUntilReset,
      23,
      59
    ) + BRASILIA_OFFSET_MS;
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

  function sanitizeFeatured(raw, selections) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const clean = {};
    const wantedIds = new Set(window.GLA_WANTEDS.map(wanted => wanted.id));
    const characterIds = new Set(window.GLA_CHARACTERS.map(character => character.id));
    Object.entries(raw).forEach(([wantedId, characterId]) => {
      if (wantedIds.has(wantedId) && characterIds.has(characterId) &&
          (selections[wantedId] || []).includes(characterId)) {
        clean[wantedId] = characterId;
      }
    });
    return clean;
  }

  function loadFeatured(selections) {
    try {
      return sanitizeFeatured(JSON.parse(localStorage.getItem(FEATURED_CHARACTERS_STORAGE_KEY) || "{}"), selections);
    } catch {
      return {};
    }
  }

  function saveFeatured(featured, selections) {
    const clean = sanitizeFeatured(featured, selections);
    if (!Object.keys(clean).length) {
      localStorage.removeItem(FEATURED_CHARACTERS_STORAGE_KEY);
      return clean;
    }
    localStorage.setItem(FEATURED_CHARACTERS_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  }

  function toggleFeatured(featured, wantedId, characterId) {
    const next = { ...featured };
    if (next[wantedId] === characterId) delete next[wantedId];
    else next[wantedId] = characterId;
    return next;
  }

  function clear() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function loadUniqueUsage() {
    try {
      return localStorage.getItem(UNIQUE_USAGE_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  }

  function saveUniqueUsage(enabled) {
    localStorage.setItem(UNIQUE_USAGE_STORAGE_KEY, String(enabled));
  }

  function sanitizeNotes(raw, selections) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { characters: {}, wanteds: {} };
    const hasSections = Object.prototype.hasOwnProperty.call(raw, "characters") ||
      Object.prototype.hasOwnProperty.call(raw, "wanteds");
    const rawCharacterNotes = hasSections ? raw.characters : raw;
    const rawWantedNotes = hasSections ? raw.wanteds : {};
    const clean = { characters: {}, wanteds: {} };
    const wantedIds = new Set(window.GLA_WANTEDS.map(wanted => wanted.id));
    const characterIds = new Set(window.GLA_CHARACTERS.map(character => character.id));

    if (rawCharacterNotes && typeof rawCharacterNotes === "object" && !Array.isArray(rawCharacterNotes)) {
      Object.entries(rawCharacterNotes).forEach(([wantedId, wantedNotes]) => {
        if (!wantedIds.has(wantedId) || !wantedNotes || typeof wantedNotes !== "object" || Array.isArray(wantedNotes)) return;
        const selected = new Set(selections[wantedId] || []);
        const valid = {};
        Object.entries(wantedNotes).forEach(([characterId, note]) => {
          if (!characterIds.has(characterId) || !selected.has(characterId) || typeof note !== "string") return;
          const text = note.trim().slice(0, 500);
          if (text) valid[characterId] = text;
        });
        if (Object.keys(valid).length) clean.characters[wantedId] = valid;
      });
    }

    if (rawWantedNotes && typeof rawWantedNotes === "object" && !Array.isArray(rawWantedNotes)) {
      Object.entries(rawWantedNotes).forEach(([wantedId, note]) => {
        if (!wantedIds.has(wantedId) || typeof note !== "string") return;
        const text = note.trim().slice(0, 500);
        if (text) clean.wanteds[wantedId] = text;
      });
    }

    return clean;
  }

  function loadNotes(selections) {
    try {
      return sanitizeNotes(JSON.parse(localStorage.getItem(NOTES_STORAGE_KEY) || "{}"), selections);
    } catch {
      return { characters: {}, wanteds: {} };
    }
  }

  function saveNotes(notes, selections) {
    const clean = sanitizeNotes(notes, selections);
    if (!Object.keys(clean.characters).length && !Object.keys(clean.wanteds).length) {
      localStorage.removeItem(NOTES_STORAGE_KEY);
      return clean;
    }
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  }

  function setNote(notes, wantedId, characterId, text) {
    const next = {
      characters: { ...(notes.characters || {}) },
      wanteds: { ...(notes.wanteds || {}) }
    };
    const wantedNotes = { ...(next.characters[wantedId] || {}) };
    const note = typeof text === "string" ? text.trim().slice(0, 500) : "";
    if (note) wantedNotes[characterId] = note;
    else delete wantedNotes[characterId];
    if (Object.keys(wantedNotes).length) next.characters[wantedId] = wantedNotes;
    else delete next.characters[wantedId];
    return next;
  }

  function setWantedNote(notes, wantedId, text) {
    const next = {
      characters: { ...(notes.characters || {}) },
      wanteds: { ...(notes.wanteds || {}) }
    };
    const note = typeof text === "string" ? text.trim().slice(0, 500) : "";
    if (note) next.wanteds[wantedId] = note;
    else delete next.wanteds[wantedId];
    return next;
  }

  function getCharacterNote(notes, wantedId, characterId) {
    return notes.characters[wantedId] && notes.characters[wantedId][characterId] || "";
  }

  function getWantedNote(notes, wantedId) {
    return notes.wanteds[wantedId] || "";
  }

  function loadUsed() {
    try {
      const saved = JSON.parse(localStorage.getItem(USED_STORAGE_KEY) || "null");
      if (!saved || !Array.isArray(saved.characters)) return new Set();
      const hasResetAt = Number.isFinite(saved.resetAt);
      const resetAt = hasResetAt
        ? saved.resetAt
        : saved.week === getCurrentWeekKey()
          ? getNextUsedResetAt()
          : null;
      if (resetAt === null || resetAt <= Date.now()) {
        localStorage.removeItem(USED_STORAGE_KEY);
        return new Set();
      }
      const characterIds = new Set(window.GLA_CHARACTERS.map(character => character.id));
      const validCharacters = saved.characters.filter(characterId => characterIds.has(characterId));
      if (!validCharacters.length) {
        localStorage.removeItem(USED_STORAGE_KEY);
        return new Set();
      }
      if (!hasResetAt) {
        localStorage.setItem(USED_STORAGE_KEY, JSON.stringify({ resetAt, characters: validCharacters }));
      }
      return new Set(validCharacters);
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
      resetAt: getNextUsedResetAt(),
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

  return {
    STORAGE_KEY, USED_STORAGE_KEY, UNIQUE_USAGE_STORAGE_KEY, NOTES_STORAGE_KEY, FEATURED_CHARACTERS_STORAGE_KEY,
    load, save, clear, loadFeatured, saveFeatured, sanitizeFeatured, toggleFeatured,
    loadUsed, saveUsed, getNextUsedResetAt, loadUniqueUsage, saveUniqueUsage,
    loadNotes, saveNotes, setNote, setWantedNote, getCharacterNote, getWantedNote, sanitizeNotes,
    sanitize, toggle
  };
})();
