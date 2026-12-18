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

  function encodeBits(bits, prefix) {
    let encoded = prefix;
    for (let index = 0; index < bits.length; index += 6) {
      const chunk = bits.slice(index, index + 6).padEnd(6, "0");
      encoded += BASE64_URL_ALPHABET[parseInt(chunk, 2)];
    }
    return encoded;
  }

  function encodeCompactData(clean) {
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

    return encodeBits(bits, COMPACT_PREFIX);
  }

  function encodeGroupedData(clean) {
    const characterIndexes = new Map(window.GLA_CHARACTERS.map((character, index) => [character.id, index]));
    const characterBits = getBitWidth(window.GLA_CHARACTERS.length);
    let bits = "";
    const appendBits = (value, width) => {
      for (let bit = width - 1; bit >= 0; bit -= 1) {
        bits += (value >> bit) & 1;
      }
    };

    window.GLA_WANTEDS.forEach(wanted => {
      const characterIds = clean[wanted.id] || [];
      const count = characterIds.length;
      if (count <= 3) {
        bits += "1".repeat(count) + "0";
      } else {
        bits += "1111";
        appendBits(count, 7);
      }
      characterIds.forEach(characterId => {
        const characterIndex = characterIndexes.get(characterId);
        if (characterIndex !== undefined) appendBits(characterIndex, characterBits);
      });
    });

    return encodeBits(bits, "r");
  }

  function encodeSingleData(clean) {
    const characterIndexes = new Map(window.GLA_CHARACTERS.map((character, index) => [character.id, index]));
    const characterBits = getBitWidth(window.GLA_CHARACTERS.length);
    let bits = "";
    const selectedCharacters = [];

    for (const wanted of window.GLA_WANTEDS) {
      const characterIds = clean[wanted.id] || [];
      if (characterIds.length > 1) return null;
      bits += characterIds.length ? "1" : "0";
      if (characterIds.length) selectedCharacters.push(characterIds[0]);
    }

    selectedCharacters.forEach(characterId => {
      const characterIndex = characterIndexes.get(characterId);
      if (characterIndex !== undefined) {
        for (let bit = characterBits - 1; bit >= 0; bit -= 1) {
          bits += (characterIndex >> bit) & 1;
        }
      }
    });

    return encodeBits(bits, "s");
  }

  function encodeData(selections) {
    const clean = window.GLASelection.sanitize(selections);
    const candidates = [encodeCompactData(clean), encodeGroupedData(clean), encodeSingleData(clean)]
      .filter(Boolean);
    return candidates.reduce((shortest, candidate) =>
      candidate.length < shortest.length ? candidate : shortest
    );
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

  function decodeGroupedData(encoded) {
    if (!encoded.startsWith("r")) throw new Error("Unsupported grouped link format.");
    const payload = encoded.slice(1);
    if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error("Invalid grouped link data.");

    const characterBits = getBitWidth(window.GLA_CHARACTERS.length);
    const bits = [...payload].map(character => {
      const value = BASE64_URL_ALPHABET.indexOf(character);
      if (value < 0) throw new Error("Invalid grouped link data.");
      return value.toString(2).padStart(6, "0");
    }).join("");
    const selections = {};
    let offset = 0;

    const readBits = width => {
      if (offset + width > bits.length) throw new Error("Invalid grouped link data.");
      const value = parseInt(bits.slice(offset, offset + width), 2);
      offset += width;
      return value;
    };

    window.GLA_WANTEDS.forEach(wanted => {
      let count = 0;
      while (offset < bits.length && bits[offset] === "1" && count < 4) {
        count += 1;
        offset += 1;
      }
      if (offset >= bits.length) throw new Error("Invalid grouped link data.");
      if (count < 4) {
        if (bits[offset] !== "0") throw new Error("Invalid grouped link data.");
        offset += 1;
      } else {
        count = readBits(7);
        if (count < 4 || count > window.GLA_CHARACTERS.length) {
          throw new Error("Invalid grouped link count.");
        }
      }

      if (!count) return;
      const characterIds = [];
      for (let index = 0; index < count; index += 1) {
        const characterIndex = readBits(characterBits);
        if (characterIndex >= window.GLA_CHARACTERS.length) {
          throw new Error("Invalid grouped link character.");
        }
        characterIds.push(window.GLA_CHARACTERS[characterIndex].id);
      }
      selections[wanted.id] = characterIds;
    });

    const padding = bits.slice(offset);
    if (padding.length > 5 || /1/.test(padding)) throw new Error("Invalid grouped link padding.");
    return window.GLASelection.sanitize(selections);
  }

  function decodeSingleData(encoded) {
    if (!encoded.startsWith("s")) throw new Error("Unsupported single-pick link format.");
    const payload = encoded.slice(1);
    if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error("Invalid single-pick link data.");

    const bits = [...payload].map(character => {
      const value = BASE64_URL_ALPHABET.indexOf(character);
      if (value < 0) throw new Error("Invalid single-pick link data.");
      return value.toString(2).padStart(6, "0");
    }).join("");
    const wantedCount = window.GLA_WANTEDS.length;
    if (bits.length < wantedCount) throw new Error("Invalid single-pick link data.");

    const characterBits = getBitWidth(window.GLA_CHARACTERS.length);
    const selectedWantedIndexes = [];
    for (let index = 0; index < wantedCount; index += 1) {
      if (bits[index] === "1") selectedWantedIndexes.push(index);
    }
    const expectedLength = wantedCount + selectedWantedIndexes.length * characterBits;
    if (bits.length < expectedLength) throw new Error("Invalid single-pick link data.");
    const padding = bits.slice(expectedLength);
    if (padding.length > 5 || /1/.test(padding)) throw new Error("Invalid single-pick link padding.");

    const selections = {};
    let offset = wantedCount;
    selectedWantedIndexes.forEach(wantedIndex => {
      const characterIndex = parseInt(bits.slice(offset, offset + characterBits), 2);
      offset += characterBits;
      if (characterIndex >= window.GLA_CHARACTERS.length) {
        throw new Error("Invalid single-pick link character.");
      }
      selections[window.GLA_WANTEDS[wantedIndex].id] = [
        window.GLA_CHARACTERS[characterIndex].id
      ];
    });
    return window.GLASelection.sanitize(selections);
  }

  function decodeData(encoded) {
    if (encoded.startsWith(COMPACT_PREFIX)) return decodeCompactData(encoded);
    if (encoded.startsWith("r")) return decodeGroupedData(encoded);
    if (encoded.startsWith("s")) return decodeSingleData(encoded);
    const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return window.GLASelection.sanitize(JSON.parse(new TextDecoder().decode(bytes)));
  }

  function encodeBase64Url(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.slice(offset, offset + 0x8000));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  async function encodeDeflateNotesData(value) {
    if (!window.CompressionStream || !window.DecompressionStream || !window.Blob || !window.Response) return "";
    const formats = [
      { name: "deflate-raw", prefix: "6" },
      { name: "deflate", prefix: "5" }
    ];
    for (const format of formats) {
      try {
        const stream = new window.Blob([new TextEncoder().encode(value)])
          .stream()
          .pipeThrough(new window.CompressionStream(format.name));
        const bytes = new Uint8Array(await new window.Response(stream).arrayBuffer());
        return `${format.prefix}${encodeBase64Url(bytes)}`;
      } catch (error) {
        if (format.name === "deflate") {
          console.warn("Native compression failed; using the built-in note codec.", error);
        }
      }
    }
    return "";
  }

  async function encodeNotesData(notes, selections) {
    const clean = window.GLASelection.sanitizeNotes(notes, selections);
    const wantedIndexes = new Map(window.GLA_WANTEDS.map((wanted, index) => [wanted.id, index]));
    const characterIndexes = new Map(window.GLA_CHARACTERS.map((character, index) => [character.id, index]));
    const records = [];

    window.GLA_WANTEDS.forEach(wanted => {
      const wantedIndex = wantedIndexes.get(wanted.id);
      Object.entries(clean.characters[wanted.id] || {}).forEach(([characterId, text]) => {
        const characterIndex = characterIndexes.get(characterId);
        if (characterIndex !== undefined) {
          records.push(`c.${wantedIndex}.${characterIndex}.${text.length}.${text}.`);
        }
      });
      if (clean.wanteds[wanted.id]) {
        const text = clean.wanteds[wanted.id];
        records.push(`w.${wantedIndex}.${text.length}.${text}.`);
      }
    });

    if (!records.length) return "";
    const raw = `2.${records.length}.${records.join("")}`;
    const compressed = encodeCompressedNotesData(raw);
    const candidates = [raw, compressed];
    const shortestCurrent = candidates.reduce((shortest, candidate) =>
      new URLSearchParams([["n", candidate]]).toString().length <
        new URLSearchParams([["n", shortest]]).toString().length
        ? candidate
        : shortest
    );
    if (new URLSearchParams([["n", shortestCurrent]]).toString().length > 32) {
      const deflated = await encodeDeflateNotesData(raw);
      if (deflated) candidates.push(deflated);
    }
    return candidates.reduce((shortest, candidate) =>
      new URLSearchParams([["n", candidate]]).toString().length <
        new URLSearchParams([["n", shortest]]).toString().length
        ? candidate
        : shortest
    );
  }

  function encodeCompressedNotesData(value) {
    const input = new TextEncoder().encode(value);
    const output = [
      (input.length >>> 24) & 255,
      (input.length >>> 16) & 255,
      (input.length >>> 8) & 255,
      input.length & 255
    ];
    let currentByte = 0;
    let bitsInByte = 0;

    const writeBits = (value, width) => {
      for (let shift = width - 1; shift >= 0; shift -= 1) {
        currentByte = (currentByte << 1) | ((value >> shift) & 1);
        bitsInByte += 1;
        if (bitsInByte === 8) {
          output.push(currentByte);
          currentByte = 0;
          bitsInByte = 0;
        }
      }
    };
    const positionsByKey = new Map();
    const rememberPosition = position => {
      if (position + 2 >= input.length) return;
      const key = (input[position] << 16) | (input[position + 1] << 8) | input[position + 2];
      let positions = positionsByKey.get(key);
      if (!positions) {
        positions = [];
        positionsByKey.set(key, positions);
      }
      positions.push(position);
      if (positions.length > 128) positions.splice(0, positions.length - 64);
    };

    for (let position = 0; position < input.length;) {
      let bestLength = 0;
      let bestDistance = 0;
      if (position + 2 < input.length) {
        const key = (input[position] << 16) | (input[position + 1] << 8) | input[position + 2];
        const positions = positionsByKey.get(key) || [];
        const maxLength = Math.min(273, input.length - position);
        let candidates = 0;
        for (let index = positions.length - 1; index >= 0 && candidates < 64; index -= 1) {
          const previous = positions[index];
          const distance = position - previous;
          if (distance > 4096) break;
          candidates += 1;
          let length = 0;
          while (length < maxLength && input[previous + length] === input[position + length]) {
            length += 1;
          }
          if (length > bestLength) {
            bestLength = length;
            bestDistance = distance;
            if (length === maxLength) break;
          }
        }
      }

      let consumed = 1;
      if (bestLength >= 3) {
        writeBits(1, 1);
        writeBits(bestDistance - 1, 12);
        if (bestLength <= 17) {
          writeBits(bestLength - 3, 4);
        } else {
          writeBits(15, 4);
          writeBits(bestLength - 18, 8);
        }
        consumed = bestLength;
      } else {
        writeBits(0, 1);
        writeBits(input[position], 8);
      }
      for (let index = 0; index < consumed; index += 1) rememberPosition(position + index);
      position += consumed;
    }

    if (bitsInByte) output.push(currentByte << (8 - bitsInByte));
    const encoded = encodeBase64Url(output);
    return `4${encoded}`;
  }

  function decodeCompactNotesData(encoded, selections) {
    let offset = 0;
    const readField = () => {
      const end = encoded.indexOf(".", offset);
      if (end < 0) throw new Error("Invalid note link structure.");
      const value = encoded.slice(offset, end);
      offset = end + 1;
      return value;
    };
    const readNumber = () => {
      const value = readField();
      if (!/^\d+$/.test(value)) throw new Error("Invalid note link number.");
      const number = Number(value);
      if (!Number.isSafeInteger(number)) throw new Error("Invalid note link number.");
      return number;
    };

    if (readNumber() !== 2) throw new Error("Unsupported note link format.");
    const recordCount = readNumber();
    const maxRecordCount = window.GLA_WANTEDS.length * (window.GLA_CHARACTERS.length + 1);
    if (recordCount > maxRecordCount) throw new Error("Too many notes in link.");
    const notes = { characters: {}, wanteds: {} };

    for (let index = 0; index < recordCount; index += 1) {
      const type = readField();
      const wantedIndex = readNumber();
      const characterIndex = type === "c" ? readNumber() : null;
      const textLength = readNumber();
      if ((type !== "c" && type !== "w") || textLength > 500 ||
          offset + textLength >= encoded.length) {
        throw new Error("Invalid note link record.");
      }
      const text = encoded.slice(offset, offset + textLength);
      offset += textLength;
      if (encoded[offset] !== ".") throw new Error("Invalid note link terminator.");
      offset += 1;

      const wanted = window.GLA_WANTEDS[wantedIndex];
      const character = type === "c" ? window.GLA_CHARACTERS[characterIndex] : null;
      if (!wanted || (type === "c" && !character)) throw new Error("Unknown note target in link.");
      if (type === "c") {
        if (!notes.characters[wanted.id]) notes.characters[wanted.id] = {};
        notes.characters[wanted.id][character.id] = text;
      } else {
        notes.wanteds[wanted.id] = text;
      }
    }

    if (offset !== encoded.length) throw new Error("Unexpected data in note link.");
    return window.GLASelection.sanitizeNotes(notes, selections);
  }

  function decodeCompressedNotesData(encoded, extendedMatches) {
    if (!/^[34][A-Za-z0-9_-]+$/.test(encoded)) throw new Error("Invalid compressed note link.");
    const payload = encoded.slice(1).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="));
    if (binary.length < 5) throw new Error("Invalid compressed note link.");
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const outputLength = bytes[0] * 0x1000000 + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
    const maxRecordCount = window.GLA_WANTEDS.length * (window.GLA_CHARACTERS.length + 1);
    if (outputLength < 1 || outputLength > maxRecordCount * 1536 + 32) {
      throw new Error("Invalid compressed note length.");
    }

    const output = new Uint8Array(outputLength);
    let bitOffset = 32;
    const totalBits = bytes.length * 8;
    const readBits = width => {
      if (bitOffset + width > totalBits) throw new Error("Truncated compressed note link.");
      let value = 0;
      for (let index = 0; index < width; index += 1) {
        const byte = bytes[Math.floor(bitOffset / 8)];
        value = (value << 1) | ((byte >> (7 - (bitOffset % 8))) & 1);
        bitOffset += 1;
      }
      return value;
    };

    let outputOffset = 0;
    while (outputOffset < outputLength) {
      if (readBits(1) === 0) {
        output[outputOffset] = readBits(8);
        outputOffset += 1;
        continue;
      }

      const distance = readBits(12) + 1;
      const lengthCode = readBits(4);
      const length = extendedMatches && lengthCode === 15
        ? readBits(8) + 18
        : lengthCode + 3;
      if (distance > outputOffset || outputOffset + length > outputLength) {
        throw new Error("Invalid compressed note reference.");
      }
      for (let index = 0; index < length; index += 1) {
        output[outputOffset] = output[outputOffset - distance];
        outputOffset += 1;
      }
    }

    const remainingBits = totalBits - bitOffset;
    if (remainingBits > 7) throw new Error("Unexpected data in compressed note link.");
    while (bitOffset < totalBits) {
      if (readBits(1) !== 0) throw new Error("Invalid compressed note padding.");
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(output);
  }

  async function decodeDeflateNotesData(encoded, format) {
    if (!/^[56][A-Za-z0-9_-]+$/.test(encoded) ||
        !window.DecompressionStream || !window.Blob || !window.Response) {
      throw new Error("Unsupported compressed note link.");
    }
    const payload = encoded.slice(1).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="));
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const stream = new window.Blob([bytes])
      .stream()
      .pipeThrough(new window.DecompressionStream(format));
    const reader = stream.getReader();
    const maxRecordCount = window.GLA_WANTEDS.length * (window.GLA_CHARACTERS.length + 1);
    const maxOutputLength = maxRecordCount * 1536 + 32;
    const chunks = [];
    let outputLength = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      outputLength += value.length;
      if (outputLength > maxOutputLength) {
        await reader.cancel();
        throw new Error("Compressed note link is too large.");
      }
      chunks.push(value);
    }

    const output = new Uint8Array(outputLength);
    let offset = 0;
    chunks.forEach(chunk => {
      output.set(chunk, offset);
      offset += chunk.length;
    });
    return new TextDecoder("utf-8", { fatal: true }).decode(output);
  }

  function decodeLegacyNotesData(encoded, selections) {
    if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error("Invalid note link data.");
    const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(data) || data.length !== 2 || !Array.isArray(data[0]) || !Array.isArray(data[1])) {
      throw new Error("Invalid note link structure.");
    }

    const notes = { characters: {}, wanteds: {} };
    data[0].forEach(entry => {
      if (!Array.isArray(entry) || entry.length !== 3 ||
          !Number.isInteger(entry[0]) || !Number.isInteger(entry[1]) || typeof entry[2] !== "string") {
        throw new Error("Invalid character note in link.");
      }
      const wanted = window.GLA_WANTEDS[entry[0]];
      const character = window.GLA_CHARACTERS[entry[1]];
      if (!wanted || !character) throw new Error("Unknown character note in link.");
      if (!notes.characters[wanted.id]) notes.characters[wanted.id] = {};
      notes.characters[wanted.id][character.id] = entry[2];
    });
    data[1].forEach(entry => {
      if (!Array.isArray(entry) || entry.length !== 2 ||
          !Number.isInteger(entry[0]) || typeof entry[1] !== "string") {
        throw new Error("Invalid Wanted note in link.");
      }
      const wanted = window.GLA_WANTEDS[entry[0]];
      if (!wanted) throw new Error("Unknown Wanted note in link.");
      notes.wanteds[wanted.id] = entry[1];
    });
    return window.GLASelection.sanitizeNotes(notes, selections);
  }

  async function decodeNotesData(encoded, selections) {
    if (!encoded) throw new Error("Invalid note link data.");
    if (encoded.startsWith("6")) return decodeCompactNotesData(await decodeDeflateNotesData(encoded, "deflate-raw"), selections);
    if (encoded.startsWith("5")) return decodeCompactNotesData(await decodeDeflateNotesData(encoded, "deflate"), selections);
    if (encoded.startsWith("4")) return decodeCompactNotesData(decodeCompressedNotesData(encoded, true), selections);
    if (encoded.startsWith("3")) return decodeCompactNotesData(decodeCompressedNotesData(encoded, false), selections);
    return encoded.startsWith("2.")
      ? decodeCompactNotesData(encoded, selections)
      : decodeLegacyNotesData(encoded, selections);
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

  async function readNotesFromUrl(selections) {
    const params = new URL(location.href).searchParams;
    if (!params.has("n")) return null;
    try {
      return await decodeNotesData(params.get("n"), selections);
    } catch {
      return null;
    }
  }

  function readTarget() {
    const targetId = new URL(location.href).searchParams.get("wanted");
    return window.GLA_WANTEDS.some(wanted => wanted.id === targetId) ? targetId : null;
  }

  function isApiConfigured() {
    return typeof window.GLA_SHARE_API_URL === "string" &&
      window.GLA_SHARE_API_URL.trim().length > 0;
  }

  function getApiBaseUrl() {
    if (!isApiConfigured()) {
      const error = new Error("Configure a URL da API de compartilhamento em js/share-config.js.");
      error.code = "SHARE_API_NOT_CONFIGURED";
      throw error;
    }
    let url;
    try {
      url = new URL(window.GLA_SHARE_API_URL.trim());
    } catch {
      throw new Error("A URL da API de compartilhamento é inválida.");
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("A URL da API deve usar HTTP ou HTTPS.");
    }
    return url.toString().replace(/\/+$/, "");
  }

  async function requestApi(path, options = {}) {
    const apiBaseUrl = getApiBaseUrl();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let response;
    try {
      response = await fetch(`${apiBaseUrl}${path}`, {
        ...options,
        signal: controller.signal,
        headers: {
          ...(options.headers || {}),
          Accept: "application/json"
        }
      });
    } catch (error) {
      const connectionError = new Error(error.name === "AbortError"
        ? "A API de compartilhamento demorou demais para responder."
        : "Não foi possível conectar à API de compartilhamento.");
      connectionError.code = error.name === "AbortError" ? "SHARE_API_TIMEOUT" : "SHARE_API_NETWORK";
      throw connectionError;
    } finally {
      clearTimeout(timeout);
    }

    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error("A API de compartilhamento retornou uma resposta inválida.");
    }
    if (!response.ok) {
      const error = new Error(typeof body.error === "string"
        ? body.error
        : "A API recusou a solicitação de compartilhamento.");
      error.status = response.status;
      throw error;
    }
    return body;
  }

  function buildSharePayload(selections, targetWantedId, notes, featured = {}) {
    const cleanSelections = window.GLASelection.sanitize(selections);
    const cleanNotes = window.GLASelection.sanitizeNotes(notes, cleanSelections);
    const cleanFeatured = window.GLASelection.sanitizeFeatured(featured, cleanSelections);
    const hasValidTarget = targetWantedId &&
      window.GLA_WANTEDS.some(wanted => wanted.id === targetWantedId);
    if (!hasValidTarget) {
      return { version: 1, selections: cleanSelections, notes: cleanNotes, featured: cleanFeatured, targetWantedId: null };
    }

    return {
      version: 1,
      selections: cleanSelections[targetWantedId]
        ? { [targetWantedId]: cleanSelections[targetWantedId] }
        : {},
      notes: {
        characters: cleanNotes.characters[targetWantedId]
          ? { [targetWantedId]: cleanNotes.characters[targetWantedId] }
          : {},
        wanteds: cleanNotes.wanteds[targetWantedId]
          ? { [targetWantedId]: cleanNotes.wanteds[targetWantedId] }
          : {}
      },
      featured: cleanFeatured[targetWantedId]
        ? { [targetWantedId]: cleanFeatured[targetWantedId] }
        : {},
      targetWantedId
    };
  }

  async function readShareFromUrl() {
    const id = new URL(location.href).searchParams.get("s");
    if (id === null) return null;
    if (!/^[A-Za-z0-9_-]{16}$/.test(id)) {
      const error = new Error("O identificador do compartilhamento é inválido.");
      error.status = 400;
      throw error;
    }
    const result = await requestApi(`/api/shares/${id}`);
    if (!result || result.version !== 1 || !result.selections || !result.notes) {
      throw new Error("A configuração compartilhada está incompleta.");
    }
    const selections = window.GLASelection.sanitize(result.selections);
    const targetWantedId = window.GLA_WANTEDS.some(wanted => wanted.id === result.targetWantedId)
      ? result.targetWantedId
      : null;
    if (targetWantedId && Object.keys(selections).some(wantedId => wantedId !== targetWantedId)) {
      throw new Error("O compartilhamento contém Wanteds incompatíveis com o alvo.");
    }
    return {
      selections,
      notes: window.GLASelection.sanitizeNotes(result.notes, selections),
      featured: window.GLASelection.sanitizeFeatured(result.featured || {}, selections),
      targetWantedId
    };
  }

  async function createUrl(selections, targetWantedId = null, notes = {}, featured = {}) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    const payload = buildSharePayload(selections, targetWantedId, notes, featured);
    const result = await requestApi("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!result || !/^[A-Za-z0-9_-]{16}$/.test(result.id || "")) {
      throw new Error("A API não retornou um identificador de compartilhamento válido.");
    }
    url.searchParams.set("s", result.id);
    return url.toString();
  }

  let urlUpdateRevision = 0;
  async function updateUrl(selections, targetWantedId = null, notes = {}, featured = {}) {
    const revision = ++urlUpdateRevision;
    const url = await createUrl(selections, targetWantedId, notes, featured);
    if (revision === urlUpdateRevision && url !== location.href) {
      history.replaceState(history.state, "", url);
    }
    return url;
  }

  async function copy(selections, targetWantedId = null, notes = {}, featured = {}) {
    const url = await createUrl(selections, targetWantedId, notes, featured);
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

  async function nativeShare(selections, targetWantedId = null, notes = {}, featured = {}) {
    if (!navigator.share) return false;
    await navigator.share({
      title: "GLA | Picks para Wanteds",
      text: "Confira meus picks e notas para os Wanteds.",
      url: await createUrl(selections, targetWantedId, notes, featured)
    });
    return true;
  }

  return {
    encodeData, decodeData, readUrl, encodeNotesData, decodeNotesData, readNotesFromUrl,
    readTarget, isApiConfigured, readShareFromUrl, buildSharePayload,
    createUrl, updateUrl, copy, nativeShare
  };
})();
