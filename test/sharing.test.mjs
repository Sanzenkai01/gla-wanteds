import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const sharingSource = await readFile(new URL("../js/sharing.js", import.meta.url), "utf8");
const selectionSource = await readFile(new URL("../js/selection.js", import.meta.url), "utf8");
const wantedSource = await readFile(new URL("../js/wanteds.js", import.meta.url), "utf8");
const characterSource = await readFile(new URL("../js/characters.js", import.meta.url), "utf8");
const dataWindow = {};
vm.runInNewContext(wantedSource, { window: dataWindow });
vm.runInNewContext(characterSource, { window: dataWindow });
const characterIds = Array.from(dataWindow.GLA_CHARACTERS, character => character.id);
const wantedIds = Array.from(dataWindow.GLA_WANTEDS, wanted => wanted.id);

function createHarness({ apiUrl = "https://api.example.test", fetchImpl } = {}) {
  const window = {
    GLA_SHARE_API_URL: apiUrl,
    GLA_WANTEDS: wantedIds.map(id => ({ id })),
    GLA_CHARACTERS: characterIds.map(id => ({ id }))
  };
  const storage = new Map();
  const localStorage = {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  };
  vm.runInNewContext(selectionSource, { window, Date, localStorage });
  const location = { href: "https://site.example/?wanted=alvida#builder" };
  const historyCalls = [];
  const context = {
    window,
    location,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    DataView,
    ArrayBuffer,
    Blob,
    CompressionStream,
    DecompressionStream,
    atob,
    btoa,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: fetchImpl || (async () => new Response("{}", { status: 500 })),
    Response,
    navigator: {},
    document: {},
    history: {
      state: null,
      replaceState(state, title, url) {
        historyCalls.push(url);
        location.href = new URL(url, location.href).toString();
      }
    },
    console
  };
  vm.runInNewContext(sharingSource, context);
  return { sharing: window.GLASharing, location, historyCalls, window, storage };
}

function makePayload(noteCount) {
  const selectedIds = characterIds.slice(0, noteCount);
  const characterNotes = Object.fromEntries(selectedIds.map((id, index) => [
    id,
    `Note ${index}: accented text á, emoji 🌊 and line\nbreak`
  ]));
  return {
    selections: selectedIds.length ? { alvida: selectedIds } : {},
    notes: {
      characters: selectedIds.length ? { alvida: characterNotes } : {},
      wanteds: {}
    }
  };
}

test("new share URLs contain only a constant-length identifier for all payload sizes", async () => {
  let nextId = 0;
  const requests = [];
  const harness = createHarness({
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), options });
      nextId += 1;
      return Response.json({ id: `ShareId${String(nextId).padStart(9, "0")}` }, { status: 201 });
    }
  });
  const urls = [];
  for (const noteCount of [0, 3, 50, 100]) {
    const payload = makePayload(noteCount);
    urls.push(await harness.sharing.createUrl(payload.selections, null, payload.notes));
  }

  assert.equal(new Set(urls.map(url => url.length)).size, 1);
  assert.equal(urls[0].length, 40);
  assert.ok(urls.every(url => new URL(url).searchParams.size === 1));
  assert.ok(urls.every(url => new URL(url).searchParams.get("s").length === 16));
  assert.ok(urls.every(url => !new URL(url).searchParams.has("n")));
  const hundredNotes = JSON.parse(requests[3].options.body);
  assert.equal(Object.keys(hundredNotes.notes.characters.alvida).length, 100);
  assert.equal(new URL(urls[0]).searchParams.get("s"), "ShareId000000001");
});

test("reads remote shares and retains the single-Wanted target and its notes", async () => {
  const payload = {
    version: 1,
    selections: { alvida: ["kuma"] },
    notes: {
      characters: { alvida: { kuma: "Nota 🌊\nsegunda linha" } },
      wanteds: { alvida: "Nota do Wanted" }
    },
    featured: { alvida: "kuma" },
    targetWantedId: "alvida"
  };
  const harness = createHarness({
    fetchImpl: async () => Response.json(payload, { status: 200 })
  });
  harness.location.href = "https://site.example/?s=ShareId000000001";

  const { version, ...restored } = await harness.sharing.readShareFromUrl();
  assert.equal(version, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), {
    selections: payload.selections,
    notes: payload.notes,
    featured: payload.featured,
    targetWantedId: payload.targetWantedId
  });
});

test("persists one best pick per Wanted and removes stars from characters outside the pool", () => {
  const harness = createHarness();
  const { GLASelection } = harness.window;
  const selections = { alvida: ["kuma", "hancock"], arlong: ["law"] };
  const initial = GLASelection.saveFeatured({ alvida: "kuma", arlong: "law" }, selections);
  const changed = GLASelection.toggleFeatured(initial, "alvida", "hancock");
  assert.deepEqual(JSON.parse(JSON.stringify(changed)), { alvida: "hancock", arlong: "law" });
  assert.deepEqual(
    JSON.parse(JSON.stringify(GLASelection.toggleFeatured(changed, "alvida", "hancock"))),
    { arlong: "law" }
  );

  const saved = GLASelection.saveFeatured(changed, { alvida: ["hancock"], arlong: [] });
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), { alvida: "hancock" });
  assert.deepEqual(
    JSON.parse(JSON.stringify(GLASelection.loadFeatured({ alvida: ["hancock"] }))),
    { alvida: "hancock" }
  );
  assert.equal(harness.storage.has(GLASelection.FEATURED_CHARACTERS_STORAGE_KEY), true);
});

test("includes best picks in full shares and limits targeted shares to their Wanted", () => {
  const harness = createHarness();
  const selections = { alvida: ["kuma"], arlong: ["law"] };
  const featured = { alvida: "kuma", arlong: "law", buggy: "kuma" };
  const complete = harness.sharing.buildSharePayload(selections, null, {}, featured);
  assert.deepEqual(JSON.parse(JSON.stringify(complete.featured)), {
    alvida: "kuma",
    arlong: "law"
  });

  const targeted = harness.sharing.buildSharePayload(selections, "alvida", {}, featured);
  assert.deepEqual(JSON.parse(JSON.stringify(targeted.featured)), { alvida: "kuma" });
});

test("legacy d/n links remain readable", async () => {
  const oldLink = "https://site.example/?d=cAsAJgboJ38&n=4AAAA7xkLhoLjGLhgLhwOIAQmEyHMyHMwmQwnMwnMyQBQgEGYYAHmAuO8GIByLioZTmdDKIBiMhnByAYi4cjMXDEaC4pkSABMBghkORcOBmLiCQiGQyGUymRCORiQw0OSyYSCORiISiWTCmRyQRyQRimCjQZzMCjOaDmZgUczOZjRAJOAIJTgWhAfAjQAwgBFAOCAK0AIBcA";
  const harness = createHarness({ apiUrl: "" });
  harness.location.href = oldLink;
  const selections = harness.sharing.readUrl();
  const notes = await harness.sharing.readNotesFromUrl(selections);

  assert.ok(selections && Object.keys(selections).length > 0);
  assert.ok(notes && Object.keys(notes.characters).length > 0);
  assert.ok(Object.keys(notes.wanteds).length > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(selections)), {
    alvida: ["tashigi", "dalmatian"],
    arlong: ["chew", "bartolomeo"]
  });
});

test("a stale asynchronous URL update cannot replace the newest link", async () => {
  const pending = [];
  const harness = createHarness({
    fetchImpl: (url, options) => new Promise(resolve => {
      pending.push(() => resolve(Response.json({
        id: JSON.parse(options.body).selections.alvida[0] === "kuma"
          ? "ShareId000000001"
          : "ShareId000000002"
      }, { status: 201 })));
    })
  });
  const first = harness.sharing.updateUrl({ alvida: ["kuma"] });
  const second = harness.sharing.updateUrl({ alvida: ["hancock"] });
  pending[1]();
  await second;
  pending[0]();
  await first;

  assert.equal(harness.historyCalls.length, 1);
  assert.equal(new URL(harness.location.href).searchParams.get("s"), "ShareId000000002");
});

test("reports invalid share IDs and API failures without writing a URL", async () => {
  const invalid = createHarness();
  invalid.location.href = "https://site.example/?s=bad";
  await assert.rejects(invalid.sharing.readShareFromUrl(), { status: 400 });

  const unavailable = createHarness({
    fetchImpl: async () => new Response(JSON.stringify({ error: "Unavailable" }), { status: 503 })
  });
  await assert.rejects(unavailable.sharing.createUrl({}));
  assert.equal(unavailable.historyCalls.length, 0);
});
