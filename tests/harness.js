/* Loads the board's real script out of index.html into a sandbox with a stand-in page, so the tests run the shipped code.
   Usage: const T = require("./harness")(); T.fn.planNash(...); T.set("plan", {...}). */
const fs = require("fs"), path = require("path"), vm = require("vm");
module.exports = function load(file, opts) {
  opts = opts || {};
  const html = fs.readFileSync(file || path.join(__dirname, "..", "index.html"), "utf8");
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const main = blocks.find((b) => b.includes("function planNash("));
  if (!main) throw new Error("board script not found");
  const names = ["planNash", "rowsOf", "slotId", "slotVans", "vansOf", "waveMin", "codeOf", "stageOf", "idleOf", "badStops",
    "vjson", "toMap", "vdiff", "save", "writeSlot", "planFromRows", "toMin", "pipHtml", "dupMap", "esc"];
  const vars = ["plan", "slots", "serverSlots", "extras", "db", "writable", "slotsReady", "pending"];
  const exp = "\n;globalThis.__T={fn:{" + names.map((n) => n + ":typeof " + n + "!=='undefined'?" + n + ":null").join(",") +
    "},get:(k)=>({" + vars.map((v) => v + ":()=>typeof " + v + "!=='undefined'?" + v + ":undefined").join(",") + "})[k](),set:(k,v)=>{switch(k){" +
    vars.map((v) => "case '" + v + "':try{" + v + "=v}catch(e){}break;").join("") + "}}};\n";
  const i = main.lastIndexOf("}");
  const code = main.slice(0, i) + exp + main.slice(i);
  const els = {};
  const P = () => {
    const f = function () { return P(); };
    return new Proxy(f, {
      get: (t, k) => k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : k === "value" ? (t.value || "") :
        k === "length" ? 0 : k in t ? t[k] : P(),
      set: (t, k, v) => { t[k] = v; return true; },
      apply: () => P(),
      construct: () => P(),
    });
  };
  const day = opts.day || "2026-12-10";
  const document = P();
  document.getElementById = (id) => {
    if (!els[id]) { els[id] = P(); if (id === "day") els[id].value = day; }
    return els[id];
  };
  document.querySelectorAll = () => [];
  document.querySelector = () => null;
  const store = {};
  const ctx = {
    console, document, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: () => 0, Intl, Date, Math, JSON, Promise, Object, Array, String, Number, Set, Map, RegExp, Error,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    location: { search: "", hash: "", origin: "https://dispatch.lumisha.in", href: "https://dispatch.lumisha.in/" },
    navigator: { clipboard: P(), userAgent: "node" }, addEventListener: () => {}, removeEventListener: () => {},
    matchMedia: () => ({ matches: false, addEventListener() {} }), postMessage: () => {}, alert: () => {}, confirm: () => false,
    fetch: () => new Promise(() => {}), Notification: undefined, Event: function () {}, CustomEvent: function () {},
    claude: { use: () => new Promise(() => {}) }, URL, URLSearchParams, TextDecoder, TextEncoder, atob, btoa,
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: "index.html#board" });
  ctx.__T.els = els;
  return ctx.__T;
};
