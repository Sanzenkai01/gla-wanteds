window.GLASharing = (() => {
  const BASE64_URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const COMPACT_PREFIX = "c";

  function getBitWidth(count) {
    let width = 0;
    let capacity = 1;
    while (capacity <= count) {
      capacity *= 2;
      width += 1;
    }
    return Math.max(width, 1);
  }

  function encodeData(selections) {
    const clean = window.GLASelection.sanitize(selections);
    const wantedIndexes = new Map(window.GLA_WANTEDS.map((wanted, index) => [wanted.id, index]));
    const characterIndexes = new Map(window.GLA_CHARACTERS.map((character, index) => [character.id, index]));
    const wantedBits = getBitWidth(window.GLA_WANTEDS.length);
    const characterBits = getBitWidth(window.GLA_CHARACTERS.length);
    const endMarker = 2 ** wantedBits - 1;
    let bits = "";
    const appendBits = (value, width) => {
      for (let bit = width - 1; bit >= 0; bit -= 1) {
        bits += (value >> bit) & 1;
      }
    };

    Object.entries(clean).forEach(([wantedId, characterIds]) => {
      const wantedIndex = wantedIndexes.get(wantedId);
      characterIds.forEach(characterId => {
        const characterIndex = characterIndexes.get(characterId);
        if (wantedIndex === undefined || characterIndex === undefined) return;
        appendBits(wantedIndex, wantedBits);
        appendBits(characterIndex, characterBits);
      });
    });
    appendBits(endMarker, wantedBits);

    let encoded = COMPACT_PREFIX;
    for (let index = 0; index < bits.length; index += 6) {
      const chunk = bits.slice(index, index + 6).padEnd(6, "0");
      encoded += BASE64_URL_ALPHABET[parseInt(chunk, 2)];
    }
    return encoded;
  }

  function decodeCompactData(encoded) {
    if (!encoded.startsWith(COMPACT_PREFIX)) throw new Error("Unsupported compact link format.");
    const payload = encoded.slice(COMPACT_PREFIX.length);
    if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error("Invalid compact link data.");

    const wantedBits = getBitWidth(window.GLA_WANTEDS.length);
    const characterBits = getBitWidth(window.GLA_CHARACTERS.length);
    const endMarker = 2 ** wantedBits - 1;
    const bits = [...payload].map(character => {
      const value = BASE64_URL_ALPHABET.indexOf(character);
      if (value < 0) throw new Error("Invalid compact link data.");
      return value.toString(2).padStart(6, "0");
    }).join("");
    const selections = {};
    let offset = 0;
    let terminated = false;

    while (offset + wantedBits <= bits.length) {
      const wantedIndex = parseInt(bits.slice(offset, offset + wantedBits), 2);
      offset += wantedBits;
      if (wantedIndex === endMarker) {
        terminated = true;
        break;
      }
      if (wantedIndex >= window.GLA_WANTEDS.length || offset + characterBits > bits.length) {
        throw new Error("Invalid compact link data.");
      }

      const characterIndex = parseInt(bits.slice(offset, offset + characterBits), 2);
      offset += characterBits;
      if (characterIndex >= window.GLA_CHARACTERS.length) throw new Error("Invalid compact link data.");

      const wantedId = window.GLA_WANTEDS[wantedIndex].id;
      const characterId = window.GLA_CHARACTERS[characterIndex].id;
      if (!selections[wantedId]) selections[wantedId] = [];
      selections[wantedId].push(characterId);
    }
    if (!terminated) throw new Error("Invalid compact link data.");
    const padding = bits.slice(offset);
    if (padding.length > 5 || /1/.test(padding)) throw new Error("Invalid compact link padding.");
    return window.GLASelection.sanitize(selections);
  }

  function decodeData(encoded) {
    if (encoded.startsWith(COMPACT_PREFIX)) return decodeCompactData(encoded);
    const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return window.GLASelection.sanitize(JSON.parse(new TextDecoder().decode(bytes)));
  }

  function readUrl() {
    const params = new URL(location.href).searchParams;
    const encoded = params.has("d") ? params.get("d") : params.get("data");
    if (!encoded) return null;
    try {
      return decodeData(encoded);
    } catch {
      return null;
    }
  }

  function readTarget() {
    const targetId = new URL(location.href).searchParams.get("wanted");
    return window.GLA_WANTEDS.some(wanted => wanted.id === targetId) ? targetId : null;
  }

  function createUrl(selections, targetWantedId = null) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("d", encodeData(selections));
    if (targetWantedId && window.GLA_WANTEDS.some(wanted => wanted.id === targetWantedId)) {
      url.searchParams.set("wanted", targetWantedId);
    }
    return url.toString();
  }

  function updateUrl(selections, targetWantedId = null) {
    const url = createUrl(selections, targetWantedId);
    if (url !== location.href) history.replaceState(history.state, "", url);
    return url;
  }

  async function copy(selections, targetWantedId = null) {
    const url = createUrl(selections, targetWantedId);
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
    } else {
      const input = document.createElement("textarea");
      input.value = url;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    return url;
  }

  async function nativeShare(selections, targetWantedId = null) {
    if (!navigator.share) return false;
    await navigator.share({
      title: "GLA Wanted Team Builder",
      text: "Confira minhas equipes para os Wanteds.",
      url: createUrl(selections, targetWantedId)
    });
    return true;
  }

  return { encodeData, decodeData, readUrl, readTarget, createUrl, updateUrl, copy, nativeShare };
})();
