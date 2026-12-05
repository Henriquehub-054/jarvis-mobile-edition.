// Testa a lógica de chave (Keystore nativo + migração do localStorage) extraída do script.js real.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "..", "frontend", "script.js"), "utf8");
const start = src.indexOf("function nativeKeyStore()");
const end = src.indexOf("function setApiKeyStatus");
assert.ok(start > 0 && end > start, "não achei as funções de chave no script.js");
const code = src.slice(start, end);

function load({ native, local = {} }) {
  const store = { ...local };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const ctx = { window: { JarvisNative: native }, localStorage, API_KEY_STORAGE: "jarvis_api_key" };
  vm.createContext(ctx);
  vm.runInContext(code + "\nthis.getApiKey = getApiKey; this.nativeKeyStore = nativeKeyStore;", ctx);
  return { ctx, store };
}
const fakeNative = (initial = "", saveOk = true) => {
  const n = { key: initial, hasSecureStore: () => true, getApiKey: () => n.key,
    saveApiKey: (k) => { if (!saveOk) return false; n.key = k; return true; }, clearApiKey: () => { n.key = ""; } };
  return n;
};
const KEY = "AIza" + "a".repeat(30);

test("usa a chave do Keystore quando existe", () => {
  const { ctx } = load({ native: fakeNative(KEY) });
  assert.strictEqual(ctx.getApiKey(), KEY);
});
test("migra chave antiga do localStorage e apaga o texto puro", () => {
  const native = fakeNative("");
  const { ctx, store } = load({ native, local: { jarvis_api_key: KEY } });
  assert.strictEqual(ctx.getApiKey(), KEY);
  assert.strictEqual(native.key, KEY);
  assert.ok(!("jarvis_api_key" in store));
});
test("se o Keystore falhar ao salvar, não apaga a chave antiga", () => {
  const { ctx, store } = load({ native: fakeNative("", false), local: { jarvis_api_key: KEY } });
  assert.strictEqual(ctx.getApiKey(), KEY);
  assert.strictEqual(store.jarvis_api_key, KEY);
});
test("sem bridge nativa cai no localStorage (modo navegador)", () => {
  const { ctx } = load({ native: undefined, local: { jarvis_api_key: KEY } });
  assert.strictEqual(ctx.getApiKey(), KEY);
});
test("bridge que lança erro devolve string vazia, sem quebrar", () => {
  const bad = { hasSecureStore: () => true, getApiKey: () => { throw new Error("x"); } };
  const { ctx } = load({ native: bad });
  assert.strictEqual(ctx.getApiKey(), "");
});
test("sem chave em lugar nenhum devolve vazio", () => {
  const { ctx } = load({ native: fakeNative("") });
  assert.strictEqual(ctx.getApiKey(), "");
});
