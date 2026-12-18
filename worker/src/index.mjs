const SHARE_ID_LENGTH = 16;
const MAX_SHARE_REQUEST_BYTES = 5 * 1024 * 1024;
const MAX_ID_ATTEMPTS = 5;

const WANTED_IDS = new Set([
  "alvida", "arlong", "baby-5", "buggy", "bepo", "buchi-sham", "brook", "bellamy",
  "basil-hawkins", "chew", "cabaji", "chopper", "capone", "don-krieg", "kid",
  "franky", "gin", "hatchan", "jango", "burgess", "bonney", "killer", "koala",
  "kuroobi", "kuro", "leo-mansherry", "luffy", "moji", "mr-1", "mr-2", "mr-3",
  "mr-4", "miss-merry-christmas", "mr-5", "goldenweek", "doublefinger", "nami",
  "robin", "perona", "rebecca", "zoro", "ryuma", "apoo", "law", "usopp", "urouge",
  "sanji", "reiju", "yonji", "niji", "ichiji", "augur", "wapol", "drake"
]);

const CHARACTER_IDS = new Set([
  "kuma", "hancock", "kizaru", "brookts", "doffy", "mihawk", "ivankov", "enel",
  "frankyts", "jinbe", "aokiji", "marco", "teach", "garp", "luffyts", "namits",
  "robints", "ace", "zorots", "sabo", "akainu", "shanks", "ray", "chopperts",
  "usoppts", "uta", "sanjits", "yamato", "baby5", "bartolomeo", "hawkins",
  "bastille", "bellamy", "blueno", "brook", "capone", "carrot", "crocodile",
  "dalmatian", "kid", "franky", "moria", "hina", "jabra", "jesus", "bonney",
  "kaku", "kalifa", "killer", "koala", "leo", "marguerite", "luffy", "nami",
  "robin", "perona", "rebecca", "lucci", "zoro", "ryuma", "apoo", "smoker",
  "chopper", "law", "urouge", "usopp", "augur", "ichiji", "niji", "reiju", "sanji",
  "yonji", "drake", "arlong", "bepo", "buggy", "daddy", "krieg", "gedatsu", "kuro",
  "doublefinger", "mr1", "mr2", "mr3", "vivi", "ohm", "satori", "shura", "tashigi",
  "wapol", "alvida", "buchi", "cabaji", "chew", "eric", "gin", "hatchan", "jango",
  "kuroobi", "goldenweek", "mohji", "morgan", "mr4", "mr5", "pearl"
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateNotes(notes, selections) {
  if (!isRecord(notes) || !isRecord(notes.characters) || !isRecord(notes.wanteds)) {
    throw new Error("notes must contain character and Wanted note maps.");
  }

  const clean = { characters: {}, wanteds: {} };
  for (const [wantedId, characterNotes] of Object.entries(notes.characters)) {
    if (!WANTED_IDS.has(wantedId) || !isRecord(characterNotes)) {
      throw new Error("Invalid Wanted or character note map.");
    }
    const selected = new Set(selections[wantedId] || []);
    const cleanCharacterNotes = {};
    for (const [characterId, text] of Object.entries(characterNotes)) {
      if (!CHARACTER_IDS.has(characterId) || !selected.has(characterId) ||
          typeof text !== "string" || !text.trim() || text.length > 500) {
        throw new Error("Character notes must reference a selected character and contain 1-500 characters.");
      }
      cleanCharacterNotes[characterId] = text;
    }
    if (Object.keys(cleanCharacterNotes).length) clean.characters[wantedId] = cleanCharacterNotes;
  }

  for (const [wantedId, text] of Object.entries(notes.wanteds)) {
    if (!WANTED_IDS.has(wantedId) || typeof text !== "string" ||
        !text.trim() || text.length > 500) {
      throw new Error("Wanted notes must contain 1-500 characters.");
    }
    clean.wanteds[wantedId] = text;
  }
  return clean;
}

function validateFeatured(featured, selections) {
  if (!isRecord(featured)) throw new Error("featured must map Wanteds to selected character IDs.");
  const clean = {};
  for (const [wantedId, characterId] of Object.entries(featured)) {
    if (!WANTED_IDS.has(wantedId) || !CHARACTER_IDS.has(characterId) ||
        !(selections[wantedId] || []).includes(characterId)) {
      throw new Error("The best pick must be a selected character for its Wanted.");
    }
    clean[wantedId] = characterId;
  }
  return clean;
}

export function validateSharePayload(value) {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.selections)) {
    throw new Error("Expected a version 1 share payload with selections.");
  }
  if (Object.keys(value.selections).length > WANTED_IDS.size) {
    throw new Error("Too many Wanteds in the share.");
  }

  const selections = {};
  for (const [wantedId, characterIds] of Object.entries(value.selections)) {
    if (!WANTED_IDS.has(wantedId) || !Array.isArray(characterIds) ||
        characterIds.length > CHARACTER_IDS.size) {
      throw new Error("Invalid Wanted selection.");
    }
    const uniqueIds = new Set(characterIds);
    if (uniqueIds.size !== characterIds.length ||
        characterIds.some(characterId => !CHARACTER_IDS.has(characterId))) {
      throw new Error("Selections must contain unique known character IDs.");
    }
    if (characterIds.length) selections[wantedId] = [...characterIds];
  }

  const notes = validateNotes(value.notes, selections);
  const featured = value.featured === undefined ? {} : validateFeatured(value.featured, selections);
  const targetWantedId = value.targetWantedId === null ? null : value.targetWantedId;
  if (targetWantedId !== null && !WANTED_IDS.has(targetWantedId)) {
    throw new Error("Invalid target Wanted.");
  }
  if (targetWantedId !== null &&
      (Object.keys(selections).some(wantedId => wantedId !== targetWantedId) ||
       Object.keys(notes.characters).some(wantedId => wantedId !== targetWantedId) ||
       Object.keys(notes.wanteds).some(wantedId => wantedId !== targetWantedId) ||
       Object.keys(featured).some(wantedId => wantedId !== targetWantedId))) {
    throw new Error("A targeted share may only contain data for its target Wanted.");
  }

  return { version: 1, selections, notes, featured, targetWantedId };
}

function responseJson(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}

function makeShareId() {
  const bytes = new Uint8Array(SHARE_ID_LENGTH * 3 / 4);
  crypto.getRandomValues(bytes);
  let binary = "";
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function dispatchToShareObject(env, id, action, body) {
  const objectId = env.SHARE_RECORDS.idFromName(id);
  const object = env.SHARE_RECORDS.get(objectId);
  const request = new Request(`https://share-record.internal/${action}/${id}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  return object.fetch(request);
}

async function createShare(payload, env) {
  for (let attempt = 0; attempt < MAX_ID_ATTEMPTS; attempt += 1) {
    const id = makeShareId();
    const response = await dispatchToShareObject(env, id, "create", { id, payload });
    if (response.status === 409) continue;
    if (!response.ok) throw new Error("Share storage is unavailable.");
    return id;
  }
  throw new Error("Could not allocate a unique share identifier.");
}

function allowedOrigins(env) {
  return new Set(String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean));
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
}

function withCors(response, origin) {
  const headers = new Headers(response.headers);
  if (origin) Object.entries(corsHeaders(origin)).forEach(([name, value]) => headers.set(name, value));
  return new Response(response.body, { status: response.status, headers });
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > MAX_SHARE_REQUEST_BYTES) {
    const error = new Error("Share payload is too large.");
    error.status = 413;
    throw error;
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_SHARE_REQUEST_BYTES) {
    const error = new Error("Share payload is too large.");
    error.status = 413;
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
}

async function routeRequest(request, env) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }
  if (url.pathname === "/api/shares" && request.method === "POST") {
    const body = await readJsonBody(request);
    let payload;
    try {
      payload = validateSharePayload(body);
    } catch (error) {
      return responseJson({ error: error.message }, 400);
    }
    try {
      const id = await createShare(payload, env);
      return responseJson({ id }, 201);
    } catch (error) {
      console.error("Could not create share.", error);
      return responseJson({ error: error.message }, 503);
    }
  }

  const shareMatch = url.pathname.match(/^\/api\/shares\/([A-Za-z0-9_-]{16})$/);
  if (shareMatch && request.method === "GET") {
    const response = await dispatchToShareObject(env, shareMatch[1], "read");
    return withCors(response, request.headers.get("Origin"));
  }
  if (url.pathname === "/api/shares" || url.pathname.startsWith("/api/shares/")) {
    return responseJson({ error: "Method or share identifier not supported." }, 405);
  }
  return responseJson({ error: "Not found." }, 404);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const origins = allowedOrigins(env);
    if (origin && !origins.has(origin)) {
      return responseJson({ error: "Origin is not allowed." }, 403, { "Cache-Control": "no-store" });
    }
    try {
      return withCors(await routeRequest(request, env), origin);
    } catch (error) {
      console.error("Share API request failed.", error);
      return responseJson(
        { error: error.status === 413 ? error.message : "Share API request failed." },
        error.status || 500,
        origin ? corsHeaders(origin) : { "Cache-Control": "no-store" }
      );
    }
  }
};

export class ShareRecord {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const [, action, id] = url.pathname.split("/");
    if (!/^[A-Za-z0-9_-]{16}$/.test(id || "")) {
      return responseJson({ error: "Invalid share identifier." }, 400);
    }

    if (request.method === "GET" && action === "read") {
      let serialized = await this.state.storage.get("payload");
      if (!serialized) serialized = await this.env.SHARES.get(id);
      if (!serialized) return responseJson({ error: "Share not found." }, 404);
      return new Response(serialized, {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
    }

    if (request.method !== "POST" || action !== "create") {
      return responseJson({ error: "Not found." }, 404);
    }
    const { id: requestedId, payload } = await request.json();
    if (requestedId !== id) return responseJson({ error: "Share identifier mismatch." }, 400);

    if (await this.env.SHARES.get(id)) return responseJson({ error: "Identifier collision." }, 409);

    const serialized = JSON.stringify(payload);
    const reserved = await this.state.storage.transaction(async transaction => {
      if (await transaction.get("payload")) return false;
      await transaction.put("payload", serialized);
      return true;
    });
    if (!reserved) return responseJson({ error: "Identifier collision." }, 409);

    try {
      await this.env.SHARES.put(id, serialized);
    } catch (error) {
      await this.state.storage.delete("payload");
      console.error("Could not persist share in KV.", error);
      return responseJson({ error: "Share storage is unavailable." }, 503);
    }
    return responseJson({ stored: true }, 201);
  }
}
