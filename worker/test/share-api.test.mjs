import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import worker, { ShareRecord } from "../src/index.mjs";

const characterSource = await readFile(new URL("../../js/characters.js", import.meta.url), "utf8");
const wantedSource = await readFile(new URL("../../js/wanteds.js", import.meta.url), "utf8");
const dataWindow = {};
vm.runInNewContext(characterSource, { window: dataWindow });
vm.runInNewContext(wantedSource, { window: dataWindow });
const characterIds = Array.from(dataWindow.GLA_CHARACTERS, character => character.id);
const wantedIds = Array.from(dataWindow.GLA_WANTEDS, wanted => wanted.id);
const allowedOrigin = "https://sanzenkai01.github.io";

class MemoryStorage {
  constructor() {
    this.values = new Map();
    this.pending = Promise.resolve();
  }

  get(key) {
    return this.values.get(key);
  }

  put(key, value) {
    this.values.set(key, value);
  }

  delete(key) {
    return this.values.delete(key);
  }

  transaction(callback) {
    const result = this.pending.then(() => callback({
      get: key => this.values.get(key),
      put: (key, value) => this.values.set(key, value)
    }));
    this.pending = result.then(() => undefined, () => undefined);
    return result;
  }
}

class MemoryKv {
  constructor() {
    this.values = new Map();
    this.options = new Map();
    this.failWrites = false;
  }

  async get(key) {
    return this.values.get(key) || null;
  }

  async put(key, value, options) {
    if (this.failWrites) throw new Error("KV write failed");
    this.values.set(key, value);
    this.options.set(key, options);
  }
}

function createEnvironment() {
  const env = {
    ALLOWED_ORIGINS: `${allowedOrigin},http://127.0.0.1:8000`,
    SHARES: new MemoryKv()
  };
  const objects = new Map();
  env.SHARE_RECORDS = {
    idFromName: name => name,
    get(id) {
      if (!objects.has(id)) {
        const instance = new ShareRecord({ storage: new MemoryStorage() }, env);
        objects.set(id, instance);
      }
      const instance = objects.get(id);
      return { fetch: request => instance.fetch(request) };
    }
  };
  return { env, objects };
}

function makePayload(noteCount, textForNote = index => `Character note ${index}`) {
  const characterCount = Math.ceil(noteCount / 2);
  const selections = characterCount
    ? { alvida: characterIds.slice(0, characterCount) }
    : {};
  const characterNotes = {};
  for (let index = 0; index < characterCount; index += 1) {
    characterNotes[characterIds[index]] = textForNote(index);
  }
  const wantedNotes = {};
  for (let index = characterCount; index < noteCount; index += 1) {
    wantedNotes[wantedIds[index - characterCount]] = textForNote(index);
  }
  return {
    version: 1,
    selections,
    notes: {
      characters: characterCount ? { alvida: characterNotes } : {},
      wanteds: wantedNotes
    },
    featured: {},
    targetWantedId: null
  };
}

async function postShare(env, payload, origin = allowedOrigin) {
  return worker.fetch(new Request("https://api.example.test/api/shares", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }), env);
}

async function getShare(env, id, origin = allowedOrigin) {
  return worker.fetch(new Request(`https://api.example.test/api/shares/${id}`, {
    headers: { Origin: origin }
  }), env);
}

test("stores complete shares with 0, 3, 50, and 100 notes and restores them on a fresh request", async t => {
  const { env } = createEnvironment();
  for (const noteCount of [0, 3, 50, 100]) {
    await t.test(`${noteCount} notes`, async () => {
      const payload = makePayload(noteCount);
      const created = await postShare(env, payload);
      assert.equal(created.status, 201);
      assert.match(created.headers.get("Access-Control-Allow-Origin"), /^https:\/\/sanzenkai01\.github\.io$/);
      const { id } = await created.json();
      assert.match(id, /^[A-Za-z0-9_-]{16}$/);

      const restored = await getShare(env, id);
      assert.equal(restored.status, 200);
      assert.deepEqual(await restored.json(), payload);
      assert.equal(env.SHARES.options.get(id), undefined, "shares must not expire");
    });
  }
});

test("preserves long Unicode notes, punctuation, and line breaks", async () => {
  const { env } = createEnvironment();
  const text = `${"Á🌊;\n".repeat(80)}${"x".repeat(100)}`;
  assert.equal(text.length, 500);
  const payload = makePayload(1, () => text);
  const created = await postShare(env, payload);
  const { id } = await created.json();
  const restored = await getShare(env, id);
  assert.equal((await restored.json()).notes.characters.alvida[characterIds[0]], text);
});

test("stores selections for every Wanted without requiring notes", async () => {
  const { env } = createEnvironment();
  const payload = {
    version: 1,
    selections: Object.fromEntries(wantedIds.map(wantedId => [wantedId, ["kuma"]])),
    notes: { characters: {}, wanteds: {} },
    featured: {},
    targetWantedId: null
  };
  const response = await postShare(env, payload);
  assert.equal(response.status, 201);
  const { id } = await response.json();
  assert.deepEqual(await (await getShare(env, id)).json(), payload);
});

test("accepts notes for every character and a note-only targeted Wanted", async () => {
  const { env } = createEnvironment();
  const allCharacterNotes = {
    version: 1,
    selections: { alvida: [...characterIds] },
    notes: {
      characters: {
        alvida: Object.fromEntries(characterIds.map(id => [id, `Note for ${id}`]))
      },
      wanteds: {}
    },
    featured: {},
    targetWantedId: null
  };
  const allCharactersCreated = await postShare(env, allCharacterNotes);
  assert.equal(allCharactersCreated.status, 201);

  const targetedWantedNote = {
    version: 1,
    selections: {},
    notes: { characters: {}, wanteds: { alvida: "Wanted-only note" } },
    featured: {},
    targetWantedId: "alvida"
  };
  const targetedCreated = await postShare(env, targetedWantedNote);
  assert.equal(targetedCreated.status, 201);
  const { id } = await targetedCreated.json();
  assert.deepEqual(await (await getShare(env, id)).json(), targetedWantedNote);
});

test("enforces single-Wanted payloads and keeps each share independent", async () => {
  const { env } = createEnvironment();
  const payload = makePayload(3);
  payload.targetWantedId = "alvida";
  payload.notes.wanteds = {};
  payload.featured = { alvida: characterIds[0] };
  const response = await postShare(env, payload);
  assert.equal(response.status, 201);
  const { id } = await response.json();

  const invalidTarget = makePayload(3);
  invalidTarget.targetWantedId = "alvida";
  invalidTarget.selections.arlong = ["kuma"];
  const rejected = await postShare(env, invalidTarget);
  assert.equal(rejected.status, 400);

  const next = await postShare(env, payload);
  assert.equal(next.status, 201);
  const secondId = (await next.json()).id;
  assert.notEqual(secondId, id);
  assert.equal(env.SHARES.values.size, 2);
});

test("rejects malformed or unknown selections, notes, identifiers, and origins", async () => {
  const { env } = createEnvironment();
  const unknownWanted = makePayload(0);
  unknownWanted.selections["not-a-wanted"] = ["kuma"];
  assert.equal((await postShare(env, unknownWanted)).status, 400);

  const unselectedNote = makePayload(1);
  unselectedNote.notes.characters.alvida.notselected = "invalid";
  assert.equal((await postShare(env, unselectedNote)).status, 400);

  const unselectedFeatured = makePayload(1);
  unselectedFeatured.featured = { alvida: characterIds[1] };
  assert.equal((await postShare(env, unselectedFeatured)).status, 400);

  const oversizedNote = makePayload(1, () => "x".repeat(501));
  assert.equal((await postShare(env, oversizedNote)).status, 400);
  assert.equal((await postShare(env, makePayload(0), "https://attacker.example")).status, 403);
  assert.equal((await getShare(env, "not-a-valid-id")).status, 405);
  assert.equal((await getShare(env, "A".repeat(16))).status, 404);
});

test("accepts shares created before featured picks were added", async () => {
  const { env } = createEnvironment();
  const previousPayload = makePayload(0);
  delete previousPayload.featured;
  const response = await postShare(env, previousPayload);
  assert.equal(response.status, 201);
  const { id } = await response.json();
  assert.deepEqual((await (await getShare(env, id)).json()).featured, {});
});

test("serializes ID collisions without overwriting existing KV content", async () => {
  const { env, objects } = createEnvironment();
  const payload = makePayload(1);
  const created = await postShare(env, payload);
  const { id } = await created.json();
  const original = env.SHARES.values.get(id);
  const instance = objects.get(id);
  const conflict = await instance.fetch(new Request(`https://share-record.internal/create/${id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, payload: makePayload(2) })
  }));
  assert.equal(conflict.status, 409);
  assert.equal(env.SHARES.values.get(id), original);
});

test("retries collisions and reports KV failures without returning a share ID", async () => {
  const { env } = createEnvironment();
  const namespace = env.SHARE_RECORDS;
  let attempts = 0;
  env.SHARE_RECORDS = {
    idFromName: namespace.idFromName,
    get(id) {
      attempts += 1;
      if (attempts === 1) {
        return { fetch: async () => new Response("{}", { status: 409 }) };
      }
      return namespace.get(id);
    }
  };
  const retried = await postShare(env, makePayload(0));
  assert.equal(retried.status, 201);
  assert.equal(attempts, 2);

  env.SHARES.failWrites = true;
  const originalConsoleError = console.error;
  console.error = () => {};
  let failed;
  try {
    failed = await postShare(env, makePayload(0));
  } finally {
    console.error = originalConsoleError;
  }
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).id, undefined);
});
