/* Foxdrop Fetch from Nash (background). Reads the route rows on the open Nash board screen, the same way the
   Foxdrop Board Sync bookmark does, and hands them to the Dispatch Board. No API.
   Fetch: when someone presses Fetch from Nash (the Nash tab is shown while it reads).
   Auto-fetch: when a board has it switched on, every 1 to 5 minutes from that one computer, read in the background. */
const VER = chrome.runtime.getManifest().version, BUILD = "ext-" + VER;
const BOARD_URL = "https://dispatch.lumisha.in/*", NASH_URL = "https://portal.usenash.com/*", BOARD = /^https:\/\/dispatch\.lumisha\.in\//;
let busy = false, busyAt = 0, LASTN = 300, URGENT = 0;
/* a Chrome call that never answers (a tab put to sleep, a frozen page) must not stop auto-fetch for the rest of the day */
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + " did not answer in " + Math.round(ms / 1000) + " s")), ms))]);
const isBusy = () => busy && Date.now() - busyAt < 200000;
let RUN = null;
/* bays: Nash can give a bay late or change it ("Parking bay received", from/to), so an empty bay is looked at again every few
   minutes and a given bay is checked again while the van is still at the store (2.0.2). BAYT = when each was last looked at. */
let BAYS = null, BAYT = null;
/* kept in local storage (not session) so an extension update or a Chrome restart does not throw away the day's bays
   and returns; only the latest day is kept */
const lastDay = o => { let m = ""; Object.keys(o).forEach(k => { const d = k.split("|")[0]; if (d > m) m = d; }); Object.keys(o).forEach(k => { if (k.split("|")[0] !== m) delete o[k]; }); return o; };
async function bays() { if (BAYS) return BAYS; try { const s = await chrome.storage.local.get(["bays", "bayt"]); BAYS = s.bays || {}; BAYT = s.bayt || {}; } catch (e) { BAYS = {}; BAYT = {}; } return BAYS; }
async function saveBays() { try { await chrome.storage.local.set({ bays: lastDay(BAYS), bayt: lastDay(BAYT || {}) }); } catch (e) {} }
/* does this route's bay need a look now? */
function bayDue(key, status, nowMs) { const v = BAYS ? BAYS[key] : undefined, t = BAYT && BAYT[key] ? BAYT[key][0] : 0, tries = BAYT && BAYT[key] ? BAYT[key][1] : 0, age = nowMs - t;
  if (v === undefined) return NEEDS_BAY.test(status) || (OUT.test(status) && !DONE.test(status));
  if (DONE.test(status)) return false;
  if (v === "") return NEEDS_BAY.test(status) ? age > 3 * 60000 : (OUT.test(status) && tries < 8 && age > 6 * 60000);
  return NEEDS_BAY.test(status) && age > 5 * 60000; }
function bayTake(key, pb) { BAYT = BAYT || {}; const ok = pb && pb !== "-", was = BAYS[key], t = BAYT[key] || [0, 0];
  if (ok) BAYS[key] = String(pb).trim(); else if (!was) BAYS[key] = "";
  BAYT[key] = [Date.now(), ok ? 0 : t[1] + 1]; return ok && was !== BAYS[key]; }
const nrm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const NEEDS_BAY = /pickup arrived|arrived|dispens/i, OUT = /in progress|complet|return|fail/i, DONE = /complet/i;
/* returns: each route's stop list is read from its details panel. Routes on the road are read again every 20 minutes,
   a completed route once more after it completes. Kept for the browser session. */
let DET = null;
async function dets() { if (DET) return DET; try { const s = await chrome.storage.local.get("det"); DET = s.det || {}; } catch (e) { DET = {}; } return DET; }
async function saveDets() { try { await chrome.storage.local.set({ det: lastDay(DET) }); } catch (e) {} }
/* route details are read again only when Nash's row for that route changed (a stop was done: "In Progress (12/80)" became 13/80).
   A route whose row has not moved is checked only slowly, for returns and fails that do not change the count. */
const TERM = /complet|cancel/i;
/* the rows each page held at the last fresh read: a page whose routes are all Completed or Cancelled and unchanged is not refreshed again */
let PSNAP = {}, PSKIP = 0;
function detDue(c, r, nowMs) { if (!OUT.test(r.status)) return false; if (!c) return true; if (DONE.test(r.status)) return !c.final;
  const age = nowMs - c.ms, fast = helpersOk() > 0;
  if (c.noStops) return age > 10 * 60000;
  if (c.sig != null && c.sig !== r.status) return age > (fast ? 60000 : 3 * 60000);
  return age > (fast ? 15 : 20) * 60000; }
const listDone = s => { const m = /\((\d+)\s*\/\s*\d+\)/.exec(s || ""); return m ? +m[1] : null; };
async function readBays(id, day, say, budget) {
  const cache = await bays(), det = await dets(); let opened = 0, nb = 0, nd = 0;
  const rows = (await call(id, "bayRows")) || [], nowMs = Date.now();
  const want = rows.filter(r => r.store && r.driver && r.min != null).map(r => {
    const key = day + "|" + r.store + "|" + nrm(r.driver) + "|" + r.min;
    const bay = bayDue(key, r.status, nowMs), due = detDue(det[key], r, nowMs);
    return { r, key, bay, due, age: det[key] ? det[key].ms : 0 };
  }).filter(x => x.bay || x.due).sort((a, b) => (b.bay - a.bay) || (a.age - b.age));
  let left = Math.min(budget.left, budget.perPage || budget.left);
  for (const x of want) {
    if (left <= 0 || URGENT > 0 || (budget.until && Date.now() > budget.until)) break;
    const r = x.r;
    if ((await call(id, "openRow", r.i)) !== "ok") continue;
    budget.left--; left--; opened++;
    let p = null, q = null, lastN = -1;
    for (let w = 0; w < 24; w++) { await sleep(250); p = await call(id, "panel"); if (p && (p.group || p.bay)) break; }
    if (p && p.group.indexOf(r.store) > -1 && (!r.driver || nrm(p.text).indexOf(nrm(r.driver)) > -1)) {
      if (bayTake(x.key, p.bay)) nb++;
      for (let w = 0; w < 12; w++) { q = await call(id, "stops"); const n = q && q.stops ? q.stops.length : 0; if (n && n === lastN) break; lastN = n; await sleep(300); }
      if (q && q.stops && q.stops.length) {
        const L = q.stops, ret = [], k = s => String(s.s || "").toLowerCase();
        let dl = 0, rt = 0, fa = 0, op = 0, last = null, lastStop = null;
        L.forEach(s => { const t = k(s);
          if (/^return/.test(t)) { rt++; ret.push([s.n, s.why || "Returned"]); }
          else if (/^fail/.test(t)) { fa++; ret.push([s.n, "Failed - " + (s.why || "no reason shown")]); }
          else if (/dropoff complete|^delivered/.test(t)) dl++;
          else if (!/cancel/.test(t)) op++;
          if (s.t != null && !/pending|not started|pickup complete/.test(t) && (last == null || s.t > last)) { last = s.t; lastStop = s.n; } });
        det[x.key] = { ms: Date.now(), min: budget.ptmin, jid: r.jid || "", sig: r.status, ld: listDone(r.status), final: DONE.test(r.status), store: r.store, driver: r.driver, bay: cache[x.key] || "", total: L.length, done: dl, rt, fa, open: op, last, lastStop, ret: ret.slice(0, 40) };
        nd++;
      }
    }
    if (!det[x.key] || det[x.key].ms < nowMs) { if (!det[x.key] || det[x.key].total == null) det[x.key] = { ms: Date.now(), sig: r.status, final: DONE.test(r.status), noStops: 1 }; } // nothing readable: do not reopen it on every read
    await call(id, "closePanel");
    for (let w = 0; w < 12; w++) { await sleep(200); if (!(await call(id, "panel"))) break; }
  }
  if (opened) { say("Read " + opened + " route detail" + (opened > 1 ? "s" : "") + " (bays and returns)."); await saveBays(); await saveDets(); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* ---------- the route list the Road Runner page receives (nashcap.js, 2.0) ---------- */
async function capNow(tabId) { try { const r = await withTimeout(chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: () => { const c = window.__fxCap; return c ? { seq: c.seq, at: c.at, tseq: c.tseq, total: c.total, more: c.more, ids: (c.jobs || []).map(j => j.id) } : null; } }), 8000, "The Nash tab"); return r && r[0] ? r[0].result : null; } catch (e) { return null; } }
async function capJobs(tabId) { try { const r = await withTimeout(chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: () => { const c = window.__fxCap; return c && c.jobs ? c.jobs : null; } }), 8000, "The Nash tab"); return r && r[0] ? r[0].result : null; } catch (e) { return null; } }
async function capEnsure(tabId) { let c = await capNow(tabId); if (!c) { try { await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", files: ["nashcap.js"] }); } catch (e) {} c = await capNow(tabId); } return c; }
async function capWait(tabId, seq0, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const c = await capNow(tabId); if (c && c.seq > seq0) return c; await sleep(120); } return null; }
async function domIs(tabId, firstId, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await call(tabId, "firstId")) === firstId) return true; await sleep(120); } return false; }

async function inject(tabId) { await withTimeout(chrome.scripting.executeScript({ target: { tabId }, files: ["nashlib.js"] }), 15000, "The Nash tab"); }
async function call(tabId, name, arg) {
  const r = await withTimeout(chrome.scripting.executeScript({ target: { tabId }, func: (n, a) => window.__fxNash ? window.__fxNash[n](a) : { missing: true }, args: [name, arg === undefined ? null : arg] }), 15000, "The Nash tab");
  return r && r[0] ? r[0].result : null;
}
async function info(tabId) { let i = await call(tabId, "info"); if (!i || i.missing) { await inject(tabId); i = await call(tabId, "info"); } return i || {}; }
async function waitChange(tabId, key, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { await sleep(300); const i = await info(tabId); if (i.key && i.key !== key) return true; }
  return false;
}
async function waitGrid(tabId, ms) {
  const t0 = Date.now(); let i = await info(tabId);
  while (!i.grid && Date.now() - t0 < ms) { await sleep(500); i = await info(tabId); }
  return i;
}
async function stopsNow(tabId) {
  try {
    const r = await withTimeout(chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: () => { try { return window.__fxStopsNow ? JSON.parse(JSON.stringify(window.__fxStopsNow)) : null; } catch (e) { return null; } } }), 15000, "The Nash tab");
    return r && r[0] ? r[0].result : null;
  } catch (e) { return null; }
}
let LASTNASH = null; const HUNGN = {}; let READER_OPENED = 0;
/* the board needs one plain Road Runner tab. When the last one is closed (or only filtered lane tabs are left), open one in the background
   instead of stopping: seen 8 Dec, reads stopped from 9:14 to 10:17 AM PT after the plain tab was closed. At most once every 3 minutes. */
async function openReader() {
  if (Date.now() - READER_OPENED < 180000) return;
  READER_OPENED = Date.now();
  try { const t = await chrome.tabs.create({ url: "https://portal.usenash.com/roadrunner/workspace", active: false }); try { await chrome.tabs.update(t.id, { autoDiscardable: false }); } catch (e) {} } catch (e) {}
}
async function findNash() {
  const hid = await helperIds(), tabs = (await chrome.tabs.query({ url: NASH_URL })).filter(t => !hid.has(t.id)); // the extra reader tabs are never the main one
  if (!tabs.length) { await openReader(); return { err: "Nash was not open in this Chrome, so Foxdrop Fetch opened a Road Runner tab for the board. Reading starts as soon as it loads (Nash must be signed in)." }; }
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  // more than one Nash tab can show a table (Road Runner, Deliveries, an old tab): read the Road Runner board, the one with route rows first
  const ok = [];
  for (const t of tabs) { try { await withTimeout(inject(t.id), 8000, "The Nash tab"); const i = await withTimeout(call(t.id, "info"), 8000, "The Nash tab"); if (i && i.grid) ok.push({ t, i }); } catch (e) { ok.push({ t, i: null }); } } // a tab that does not answer stays in the list: if it is the Road Runner tab it must be revived, not skipped
  if (ok.length) {
    const score = x => (x.i && x.i.jobs > 0 ? 4 : 0) + (x.i && x.i.rr ? 2 : 0) + (/\/roadrunner\//.test(x.t.url || "") ? 1 : 0) - (x.i && x.i.flt ? 16 : 0); // a tab with a Nash filter on (a lane opened from the board) shows only part of the day
    // two Road Runner tabs: keep to one (the one with the newest route count, then the one read last time) so reads do not flip between them
    ok.sort((a, b) => score(b) - score(a) || (b.i ? 1 : 0) - (a.i ? 1 : 0) || ((b.i && b.i.tot) || 0) - ((a.i && a.i.tot) || 0) || (b.t.id === LASTNASH ? 1 : 0) - (a.t.id === LASTNASH ? 1 : 0) || (b.t.lastAccessed || 0) - (a.t.lastAccessed || 0));
    if (!ok[0].i && score(ok[0]) > 0) return { tab: ok[0].t, hung: true };
    const live = ok.filter(x => x.i);
    // a second Road Runner tab that stopped answering is not read, but it still eats the computer: reopen it after two misses in a row
    ok.forEach(x => { const id = x.t.id; if (x.i) { HUNGN[id] = 0; return; } if (!/\/roadrunner\//.test(x.t.url || "") || x.t.status === "loading" || recentlyRevived(x.t)) return; HUNGN[id] = (HUNGN[id] || 0) + 1; if (HUNGN[id] >= 2) { HUNGN[id] = 0; revive(x.t).catch(() => {}); } });
    if (live.length && live[0].i.flt) { await openReader(); return { err: "Nash was open only with a filter on (a lane opened from the board), so Foxdrop Fetch opened a plain Road Runner tab for the board to read." }; }
    if (live.length) { LASTNASH = live[0].t.id; return { tab: live[0].t, others: ok.length - 1 }; }
  }
  return { tab: tabs[0], noGrid: true };
}
async function focusTab(tab) {
  try { await chrome.windows.update(tab.windowId, { focused: true }); } catch (e) {}
  try { await chrome.tabs.update(tab.id, { active: true }); } catch (e) {}
}
/* read every page, starting from page 1. Page turns are pressed here and waited on here, so it works in a background tab too. */
async function readAll(tab, say, opts) {
  const id = tab.id;
  let i = await waitGrid(id, opts.auto ? 15000 : 10000);
  if (!i.grid) return { ok: false, code: "no-grid", msg: "Nash is open, but not on the routes board (or it signed out). In Nash open the Road Runner board, All tab, today." };
  // Nash does not refresh this list by itself: press its Refresh button so new routes, pages and the total are current
  const TM = { t0: Date.now(), mode: "dom", pages: [] }; let cap = await capEnsure(id), capOk = !!cap; let capTotal = null;
  const rf = await call(id, "click", "refresh");
  if (rf === "ok") {
    say("Refreshing the Nash list...");
    let c = capOk ? await capWait(id, cap.seq, 7000) : null;
    if (c && c.ids.length && await domIs(id, c.ids[0], 2500)) { cap = c; TM.mode = "cap"; if (c.total != null) capTotal = c.total; }
    else { capOk = false; let last = "", same = 0; for (let w = 0; w < 40 && same < 3; w++) { await sleep(300); const x = await info(id); if (x.grid && x.key && x.key === last) same++; else same = 0; last = x.key || ""; } }
    i = await waitGrid(id, 10000);
  } else capOk = false;
  TM.refresh = Date.now() - TM.t0;
  if (rf !== "ok" && opts.auto && (!i.page || i.page.of <= 1)) { // no Refresh button and one page only: reload the tab so the numbers are fresh
    try { await chrome.tabs.reload(id); await sleep(1500); } catch (e) {}
    i = await waitGrid(id, 20000);
    if (!i.grid) return { ok: false, code: "no-grid", msg: "The Nash board did not come back after a refresh. Check the Nash tab is signed in." };
  }
  { // read 100 rows a page when Nash offers it
    const ps = await call(id, "pageSize", 100);
    if (ps === "opened") { await sleep(400); const pk = await call(id, "pickSize", 100); if (pk === "ok") { say("Showing 100 rows a page..."); await waitChange(id, i.key, 15000); i = await waitGrid(id, 10000); } }
  }
  // Nash keeps each page in a cache: a page you turn to first shows what it held last time, then updates. Its Refresh button reloads only the page on screen.
  // So after every page turn press Refresh and wait for the rows to settle, or routes added since the last visit are missed (seen 7 Dec: 263 read of 267).
  const steady = async (n) => { const q = await call(id, "quiet", { ms: 150 * n + 150, max: 8000 }); if (typeof q !== "number") { let last = "", same = 0; for (let w = 0; w < 50 && same < n; w++) { await sleep(300); const x = await info(id); if (x.grid && x.key && x.key === last) same++; else same = 0; last = x.key || ""; } } i = await info(id); };
  const settle = async () => {
    const at = i && i.page ? i.page.at : null;
    if (await call(id, "click", "refresh") !== "ok") return true;
    await steady(3);
    if (at == null || !i.page || i.page.at === at) return true;
    // some Nash views jump back to page 1 on Refresh: walk forward again and let the page settle without refreshing
    for (let g = 0; g < 60 && i.page && i.page.at < at; g++) {
      const k = i.key; if (await call(id, "click", "next") !== "ok") break;
      await waitChange(id, k, 30000); i = await info(id);
    }
    await steady(5);
    if (i.page && i.page.at === at) return true;
    say("Nash moved to page " + (i.page ? i.page.at : "?") + " after a refresh."); return false;
  };
  say("Going to page 1...");
  let turned = false;
  for (let g = 0; g < 60 && i.page && i.page.at > 1; g++) {
    const s0 = capOk ? ((await capNow(id)) || { seq: 0 }).seq : 0;
    let c = await call(id, "click", "first"); if (c !== "ok") c = await call(id, "click", "prev");
    if (c !== "ok") break;
    if (capOk) { const cc = await capWait(id, s0, 7000); if (!cc || !cc.ids.length || !await domIs(id, cc.ids[0], 2500)) capOk = false; }
    if (!capOk) await waitChange(id, i.key, 30000);
    i = await info(id); turned = true;
  }
  if (turned && !capOk) await settle();
  const view = (await call(id, "view")) || [], flt = !!((await info(id)) || {}).flt, filtered = flt || (view.length > 0 && view.indexOf("All") < 0);
  if (flt) view.push("filters on");
  const got = [], seen = {}; let total = null, tries = 0, skip = 0, reachedLast = false, t1 = null, skippedPages = 0;
  const pt0 = (await call(id, "ptDay")) || {}, today = pt0.day || "", budget = { ptmin: pt0.min, left: 24, perPage: 0 };
  { const det = await dets(), have = Object.keys(det).filter(k => k.indexOf(today + "|") === 0).length;
    budget.left = opts.auto ? (helpersOk() && detailFresh(today) >= 60 ? 0 : (have < LASTN * 0.8 ? 40 : 16)) : 24;
    budget.until = Date.now() + (opts.fast ? 8000 : opts.auto ? 20000 : 30000); } // route details never hold up the route list: the board must stay fresh every minute // catch up fast the first time, then a steady trickle
  const keyOf = r => [r.store, r.dsp, r.driver, r.min, r.status, r.done, r.stops].join("|");
  for (let g = 0; g < 300; g++) {
    const tp = Date.now();
    let r = null;
    if (capOk) { const jobs = await capJobs(id); const fid = await call(id, "firstId"); if (jobs && jobs.length && jobs[0].id === fid) r = await call(id, "capRead", jobs); if (!r || !r.cap) { r = null; capOk = false; TM.mode = "mixed"; } }
    if (!r) r = await call(id, "read");
    while (r && !r.missing && !(r.routes || []).length && !got.length && tries++ < 25) { say("Waiting for the rows to show..."); await sleep(800); r = await call(id, "read"); }
    if (!r || r.missing) break;
    if (capTotal != null) total = capTotal; else if (r.total) total = r.total;
    skip += Math.max(0, (r.rows || 0) - r.routes.length); // rows Nash shows without a DSP, store or pickup time yet
    const occ = {}, pg = r.page ? "p" + r.page.at + ":" : "";
    r.routes.forEach(x => { const base = keyOf(x); occ[base] = (occ[base] || 0) + 1; const k = x.rid ? "id:" + x.rid : pg + base + "#" + occ[base]; if (!seen[k]) { seen[k] = 1; got.push(x); } });
    say("Read " + got.length + (total ? " of " + total : "") + " routes" + (r.page ? ", page " + r.page.at + " of " + r.page.of : "") + ".");
    if (r.page && r.page.at === 1 && total != null) t1 = total;
    if (r.page) PSNAP[r.page.at] = { day: today, tab: id, total: t1, ids: r.routes.map(x => x.rid || ""), st: r.routes.map(x => x.status || ""), rows: r.rows || 0 };
    if (r.page && !budget.perPage) budget.perPage = Math.max(2, Math.ceil(budget.left / Math.max(1, r.page.of)));
    const tb = Date.now(); try { await readBays(id, today, say, budget); } catch (e) {} TM.bays = (TM.bays || 0) + (Date.now() - tb);
    TM.pages.push(Date.now() - tp);
    if (!r.page || r.page.at >= r.page.of) { reachedLast = true; break; }
    let c = "disabled", w = 0;
    const s0 = capOk ? ((await capNow(id)) || { seq: 0 }).seq : 0;
    while ((c = await call(id, "click", "next")) === "disabled" && w < 12000) { await sleep(400); w += 400; }
    if (c !== "ok") break;
    if (capOk) { // turning a page makes the page ask Nash for that page: its answer is the fresh list, no Refresh needed
      const cc = await capWait(id, s0, 8000);
      if (cc && cc.ids.length && await domIs(id, cc.ids[0], 3000)) { i = await info(id); continue; }
      capOk = false; TM.mode = "mixed";
    }
    if (!await waitChange(id, r.key, 30000)) break;
    i = await info(id);
    // Nash shows a page from its cache first. If that page held only finished routes last time, and still holds exactly
    // the same routes and the day's total is the same, nothing on it can change: skip its Refresh and settle
    let same = false; const pa = i.page ? i.page.at : null, sn = pa != null ? PSNAP[pa] : null;
    if (opts.auto && sn && sn.day === today && sn.tab === id && t1 != null && sn.total === t1 && sn.ids.length && sn.ids.every(Boolean) && sn.st.every(s => TERM.test(s))) {
      const q = await call(id, "read");
      same = !!(q && q.routes && q.routes.length === sn.ids.length && (q.rows || 0) === sn.rows && q.routes.every((x, j) => x.rid === sn.ids[j] && x.status === sn.st[j]));
    }
    if (same) { PSKIP++; skippedPages++; continue; }
    if (!await settle()) break; // a refresh that jumps pages would loop: stop, the read is marked partial
  }
  if (got.length) LASTN = got.length;
  const now = (await call(id, "ptDay")) || {};
  const st = await stopsNow(id); let d = st && st.day === now.day && st.routes ? st : null;
  if (!d) { const det = await dets(), pre = now.day + "|", mine = Object.keys(det).filter(k => k.indexOf(pre) === 0).map(k => det[k]).filter(x => x.total != null);
    let stamped = 0; mine.forEach(x => { if (x.min == null && x.ms) { x.min = now.min - Math.round((Date.now() - x.ms) / 60000); stamped++; } }); if (stamped) await saveDets(); // older entries get their read minute fixed once
    if (mine.length) { const dspOf = {}; got.forEach(r => { dspOf[r.store + "|" + nrm(r.driver)] = r.dsp; });
      d = { at: now.min, partial: true, clock: false, panel: 1, routes: mine.map(x => ({ ld: x.ld, store: x.store, dsp: dspOf[x.store + "|" + nrm(x.driver)] || "", driver: x.driver, bay: x.bay, total: x.total, done: x.done, returned: x.rt, failed: x.fa, open: x.open, last: x.last, ret: retWithReason(now.day, x.jid, x.ret), lastStop: x.lastStop, at: x.min != null ? x.min : null, jid: x.jid || "" })) }; } }
  await rsns();
  const text = "FXBOARD1 " + JSON.stringify({
    v: 1, build: BUILD + (opts.auto ? "-auto" : ""), hp: [Object.keys(HELP).length, helpersOk(), detailFresh(now.day), skippedPages], tm: { mode: TM.mode, all: Date.now() - TM.t0, refresh: TM.refresh || 0, pages: TM.pages, bays: TM.bays || 0 }, day: now.day, at: now.min, total, skip, complete: !filtered && !!total && reachedLast && got.length + skip >= total, view: filtered ? view.join(" / ") : "",
    r: got.map(r => { const b = BAYS && BAYS[now.day + "|" + r.store + "|" + nrm(r.driver) + "|" + r.min]; return [r.store, r.dsp, r.min, r.status, r.done, r.stops, r.driver, r.box ? 1 : 0, b || "", /^job_[A-Za-z0-9]+$/.test(r.rid || "") ? r.rid : "", r.n == null ? "" : r.n, String(r.dspRaw || "").trim().slice(0, 80)]; }),
    d: d ? { at: d.at, partial: !!d.partial, clock: !!d.clock, panel: d.panel ? 1 : 0, r: d.routes.map(x => [x.store, x.dsp, x.driver, x.bay, x.total, x.done, x.returned, x.failed, x.open, x.last, x.ret, x.lastStop, x.at == null ? null : x.at, x.ld == null ? null : x.ld, /^job_[A-Za-z0-9]+$/.test(x.jid || "") ? x.jid : ""]) } : null
  });
  return { ok: got.length > 0, text, read: got.length, total, msg: got.length ? "" : "No route rows were found on the Nash board. Check the All tab with today picked." };
}
async function fetchNow(boardTab, say, opts) {
  const f = await findNash();
  if (f.err) return { ok: false, code: "no-tab", msg: f.err };
  if (f.hung) return { ok: false, code: "hung", tabId: f.tab.id, msg: "Reading Nash failed (The Nash tab did not answer in 8 s). Reload the Nash tab and try again." };
  if (f.noGrid && !opts.auto) await focusTab(f.tab);
  if (!opts.auto) { say("Reading Nash. Chrome shows the Nash tab while it reads, then comes back here."); await focusTab(f.tab); }
  try { await chrome.tabs.update(f.tab.id, { autoDiscardable: false }); } catch (e) {}
  const show = t => { say(t); if (!opts.auto) call(f.tab.id, "overlay", t + " Please don't click here.").catch(() => {}); };
  let res;
  try { res = await readAll(f.tab, show, opts); }
  catch (e) { res = { ok: false, msg: "Reading Nash failed (" + (e && e.message || e) + "). Reload the Nash tab and try again." }; }
  finally { try { await call(f.tab.id, "overlay", ""); } catch (e) {} }
  if (!opts.auto && boardTab) await focusTab(boardTab);
  if (res && !res.ok) res.tabId = f.tab.id;
  return res;
}
/* Fetch button on the board */
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "fx-fetch") return;
  const tab = port.sender && port.sender.tab;
  const send = m => { try { port.postMessage(m); } catch (e) {} };
  port.onMessage.addListener(async m => {
    if (!m || !m.go) return;
    if (!tab || !BOARD.test(port.sender.url || tab.url || "")) { send({ type: "done", ok: false, msg: "Fetch from Nash only works from the Foxdrop Dispatch Board." }); return; }
    if (isBusy()) { send({ type: "done", ok: false, msg: "A read is already running (auto-fetch). Wait a few seconds and press again." }); return; }
    busy = true; busyAt = Date.now();
    try { const r = await fetchNow(tab, t => send({ type: "progress", text: t }), { auto: false }); send(Object.assign({ type: "done" }, r)); }
    catch (e) { send({ type: "done", ok: false, msg: "Fetch failed: " + (e && e.message || e) }); }
    finally { busy = false; }
  });
});
/* Auto-fetch: the board switches it on or off; the alarm asks the open boards which one should read */
const NASH_RX = /^https:\/\/portal\.usenash\.com\//;
/* a lane opened from the board's Open in Nash button asks to join a Chrome tab group named after its dispense time or DSP */
async function laneGroup(tab, g) {
  if (!tab || !g || !g.name || !chrome.tabGroups) return { ok: false };
  const found = await chrome.tabGroups.query({ windowId: tab.windowId, title: g.name });
  if (found.length) { if (tab.groupId !== found[0].id) await chrome.tabs.group({ tabIds: [tab.id], groupId: found[0].id }); return { ok: true, joined: true }; }
  const id = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
  await chrome.tabGroups.update(id, { title: g.name, color: g.color || "orange", collapsed: false });
  return { ok: true, created: true };
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m && m.fxLaneGroup && sender.tab && NASH_RX.test(sender.url || sender.tab.url || "")) { laneGroup(sender.tab, m.fxLaneGroup).then(reply, e => reply({ ok: false, msg: String(e && e.message || e) })); return true; }
  if (m && m.fxStop && sender.tab && BOARD.test(sender.url || sender.tab.url || "")) { lookupStop(m.fxStop).then(reply); return true; }
  if (m && m.fxReload && sender.tab && BOARD.test(sender.url || sender.tab.url || "")) { reply({ ok: true }); setTimeout(() => chrome.runtime.reload(), 300); return; } // picks up new files put in the extension folder
  if (!m || !m.fxAuto || !sender.tab || !BOARD.test(sender.url || sender.tab.url || "")) return;
  const min = Math.max(0.5, Math.min(5, +m.minutes || 0));
  if (m.readers != null) { const want = Math.max(1, Math.min(4, +m.readers || 1)); helpLoad().then(() => { READERS = want; chrome.storage.local.set({ readers: READERS }).catch(() => {}); if (READERS === 1) closeHelpers(); }); }
  if (!m.on) closeHelpers();
  if (m.on) { try { chrome.tabs.update(sender.tab.id, { autoDiscardable: false }).catch(() => {}); } catch (e) {} }
  if (m.on) chrome.alarms.create("fx-auto", { periodInMinutes: min, delayInMinutes: 0.1 }).then(() => reply({ ok: true, minutes: min }));
  else chrome.alarms.clear("fx-auto").then(() => reply({ ok: true, off: true }));
  return true;
});
/* "What do I say?" asks for one stop: find the route on the Nash board, open its details, read that stop and its
   Order Information. Nothing is kept: the answer goes straight back to the board page that asked. */
async function lookupStop(q) {
  URGENT++;
  try {
    for (let w = 0; w < 240 && isBusy(); w++) await sleep(500);
    if (isBusy()) return { ok: false, msg: "Nash is busy with another read. Try again in a moment." };
    busy = true; busyAt = Date.now();
    try {
      const f = await findNash(); if (f.err) return { ok: false, msg: f.err };
      const id = f.tab.id; let i = await waitGrid(id, 8000);
      if (!i.grid) return { ok: false, msg: "Nash is open but not on the Road Runner board." };
      const want = nrm(q.driver), store = String(q.store);
      const match = rows => rows.filter(r => r.store === store && r.driver && (nrm(r.driver).indexOf(want) > -1 || want.indexOf(nrm(r.driver)) > -1) && !/cancel/i.test(r.status));
      let hit = match((await call(id, "bayRows")) || [])[0];
      if (!hit) {
        for (let g = 0; g < 60 && i.page && i.page.at > 1; g++) { let c = await call(id, "click", "first"); if (c !== "ok") c = await call(id, "click", "prev"); if (c !== "ok") break; await waitChange(id, i.key, 20000); i = await info(id); }
        for (let g = 0; g < 30 && !hit; g++) {
          hit = match((await call(id, "bayRows")) || [])[0]; if (hit) break;
          if (!i.page || i.page.at >= i.page.of) break;
          if ((await call(id, "click", "next")) !== "ok") break;
          if (!await waitChange(id, i.key, 20000)) break; i = await info(id);
        }
      }
      if (!hit) return { ok: false, msg: "No route for " + q.driver + " at store " + store + " on the Nash board." };
      if ((await call(id, "openRow", hit.i)) !== "ok") return { ok: false, msg: "Could not open the route details in Nash." };
      let p = null; for (let w = 0; w < 24; w++) { await sleep(250); p = await call(id, "panel"); if (p && p.group) break; }
      let L = null, lastN = -1; for (let w = 0; w < 12; w++) { L = await call(id, "stops"); const n = L && L.stops ? L.stops.length : 0; if (n && n === lastN) break; lastN = n; await sleep(300); }
      L = L || { stops: [] };
      let s = null; for (let w = 0; w < 16; w++) { s = await call(id, "stopInfo", +q.stop); if (s && s.found) break; await sleep(300); }
      let o = null; if (s && s.clicked) { for (let w = 0; w < 16; w++) { await sleep(250); o = await call(id, "orderInfo"); if (o && (o.phone || o.name)) break; } await call(id, "escape"); await sleep(250); }
      const sum = { total: L.stops.length, delivered: 0, returned: [], failed: [] };
      L.stops.forEach(x => { const t = String(x.s || "").toLowerCase(); if (/^return/.test(t)) sum.returned.push(x.n); else if (/^fail/.test(t)) sum.failed.push(x.n); else if (/dropoff complete|^delivered/.test(t)) sum.delivered++; });
      await call(id, "closePanel");
      if (!s || !s.found) return { ok: false, jobId: hit.jid || "", msg: "Found " + hit.driver + "'s route, but it has no stop " + q.stop + ".", route: Object.assign(sum, { driver: hit.driver, bay: p && p.bay || "" }) };
      return { ok: true, jobId: hit.jid || "", driver: hit.driver, routeStatus: hit.status, bay: p && p.bay && p.bay !== "-" ? p.bay : "", stop: Object.assign({}, s, o ? { name: o.name || s.name, address: o.address || s.address, phone: o.phone, barcode: o.barcode, ref: o.ref } : {}), route: sum };
    } finally { busy = false; }
  } catch (e) { return { ok: false, msg: "Reading the stop failed (" + (e && e.message || e) + ")." } }
  finally { URGENT--; }
}
async function ask(tabId, msg, ms) { try { return await withTimeout(chrome.tabs.sendMessage(tabId, msg), ms || 8000, "The board tab"); } catch (e) { return /did not answer/.test(String(e && e.message)) ? { hung: true } : null; } }
/* a page that stopped answering (frozen or hung) ignores a plain reload, so close its page process first (discard), then load it again */
const REVIVED = {};
function recentlyRevived(t) { const k = (t.windowId || 0) + "|" + (t.url || ""); return REVIVED[k] && Date.now() - REVIVED[k] < 300000; }
async function revive(t) {
  if (recentlyRevived(t)) return;
  REVIVED[(t.windowId || 0) + "|" + (t.url || "")] = Date.now();
  let id = t.id, gone = false;
  if (!t.active) { try { const d = await withTimeout(chrome.tabs.discard(t.id), 10000, "Discard"); if (d && d.id) { id = d.id; gone = true; } } catch (e) {} }
  if (gone) { await withTimeout(chrome.tabs.reload(id), 10000, "Reload").catch(() => {}); return; }
  // the tab in front cannot be discarded and a hung page ignores reload: open the same page in a fresh tab at the same place, then close the frozen one
  try {
    const n = await withTimeout(chrome.tabs.create({ url: t.url, index: t.index, windowId: t.windowId, active: !!t.active }), 10000, "New tab");
    if (t.pinned && n) chrome.tabs.update(n.id, { pinned: true }).catch(() => {});
    await withTimeout(chrome.tabs.remove(t.id), 10000, "Close").catch(() => {});
  } catch (e) {}
}
const HUNGB = {};
/* auto-fetch. Fast mode (every 30 seconds): when a read takes longer than the gap, the next one starts right away
   instead of waiting for the timer, so the board is never more than one read behind. */
chrome.alarms.onAlarm.addListener(a => { if (a.name === "fx-auto") autoRun(a.periodInMinutes || 1); });
/* the Nash tab stopped answering twice in a row (frozen or asleep): reload it so auto-fetch carries on unattended */
let STUCK = 0;
async function stuckCheck(r) {
  if (r && r.ok) { STUCK = 0; return; }
  if (!/did not answer/.test(r && r.msg || "")) return;
  if (++STUCK < 2) return;
  STUCK = 0;
  try {
    const tabs = await chrome.tabs.query({ url: NASH_URL }); tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    const hid = await helperIds(), pool = tabs.filter(x => !hid.has(x.id));
    const t = (r && r.tabId && tabs.find(x => x.id === r.tabId)) || (LASTNASH != null && pool.find(x => x.id === LASTNASH)) || pool[0]; if (!t) return;
    await revive(t);
  } catch (e) {}
}
/* ---------- Parallel readers (1.8.0) ----------
   The main Road Runner tab reads the route list (fast, every read). Extra "reader" tabs read the route details
   (bays, stop counts, last delivery, returns) at the same time, each on its own share of the pages, so details stay
   minutes fresh instead of trickling in a few per read. The tabs sit in a collapsed tab group, "Foxdrop readers". */
let READERS = 3, HELP = {}, HBUSY = {}, HSTAT = {}, HFAIL = {}, HLOADED = false, LASTTICK = 0;
async function helpLoad() { if (HLOADED) return; HLOADED = true;
  try { const s = await chrome.storage.local.get("readers"); if (s.readers) READERS = s.readers; } catch (e) {}
  try { const s = await chrome.storage.local.get("help"); HELP = s.help || {}; } catch (e) {}
  // tabs from 1.8.0 and 1.8.1 sat in a "Foxdrop readers" tab group: close any of them that are not ours
  try { const gs = await chrome.tabGroups.query({ title: "Foxdrop readers" }); const mine = new Set(Object.values(HELP)); for (const g of gs) { const ts = await chrome.tabs.query({ groupId: g.id }); for (const t of ts) if (!mine.has(t.id)) { try { await chrome.tabs.remove(t.id); } catch (e) {} } } } catch (e) {} }
async function helpSave() { try { await chrome.storage.local.set({ help: HELP }); } catch (e) {} }
async function helperIds() { await helpLoad(); const ids = new Set(Object.values(HELP)); if (RTAB != null) ids.add(RTAB); try { const gs = await chrome.tabGroups.query({ title: "Foxdrop readers" }); for (const g of gs) (await chrome.tabs.query({ groupId: g.id })).forEach(t => ids.add(t.id)); } catch (e) {} return ids; }
function helpersOk() { const now = Date.now(); return Object.keys(HELP).filter(k => HSTAT[k] && HSTAT[k].ok && HSTAT[k].reached > 0 && now - HSTAT[k].at < 180000).length; } // a reader counts only when it reached its pages
function hstatSave() { try { chrome.storage.local.set({ hstat: { at: Date.now(), readers: READERS, help: HELP, stat: HSTAT } }); } catch (e) {} }
async function closeHelpers() { await helpLoad(); for (const k of Object.keys(HELP)) { await closeHelper(k); } await helpSave(); await closeReasonTab(); }
async function closeHelper(k) { try { const t = await chrome.tabs.get(HELP[k]); if (!NASH_RX.test(t.url || t.pendingUrl || "")) throw 0; const w = await chrome.tabs.query({ windowId: t.windowId }); if (w.length === 1) await chrome.windows.remove(t.windowId); else await chrome.tabs.remove(t.id); } catch (e) {} delete HELP[k]; delete HSTAT[k]; }
async function ensureHelpers() {
  await helpLoad(); const want = Math.max(0, Math.min(3, (READERS || 1) - 1));
  for (const k of Object.keys(HELP)) if (+k > want) await closeHelper(k);
  if (!want) { await helpSave(); return; }
  let main = null; if (LASTNASH != null) { try { main = await chrome.tabs.get(LASTNASH); } catch (e) {} }
  if (!main) { await helpSave(); return; } // helpers start once the main Road Runner tab is reading
  const url = String(main.url || "https://portal.usenash.com/roadrunner/workspace").replace(/#.*$/, "");
  for (let k = 1; k <= want; k++) {
    let t = null; if (HELP[k] != null) { try { t = await chrome.tabs.get(HELP[k]); } catch (e) { t = null; } if (t && !NASH_RX.test(t.url || t.pendingUrl || "")) t = null; }
    if (!t) { try { const w = await chrome.windows.create({ url, focused: false, state: "minimized" }); t = w.tabs && w.tabs[0]; if (t) { HELP[k] = t.id; HSTAT[k] = {}; try { await chrome.tabs.update(t.id, { autoDiscardable: false }); } catch (e) {} } } catch (e) {} }
  }
  await helpSave();
}
async function gotoPage(id, p) { let i = await info(id);
  for (let g = 0; g < 40 && i.page && i.page.at !== p; g++) { const k = i.key; if ((await call(id, "click", i.page.at < p ? "next" : "prev")) !== "ok") break; await waitChange(id, k, 20000); i = await info(id); }
  return !!(i.page ? i.page.at === p : p === 1); }
async function steadyKey(id, n) { let last = "", same = 0; for (let w = 0; w < 40 && same < n; w++) { await sleep(300); const x = await info(id); if (x.grid && x.key && x.key === last) same++; else same = 0; last = x.key || ""; } }
async function helperRun(k) {
  if (HBUSY[k]) return; HBUSY[k] = true; const t0 = Date.now(); let again = false;
  try {
    const id = HELP[k]; if (id == null) return;
    let tab = null; try { tab = await chrome.tabs.get(id); } catch (e) { delete HELP[k]; await helpSave(); return; }
    if (tab.status === "loading") { again = true; return; }
    if (tab.discarded || tab.status === "unloaded") { try { await chrome.tabs.reload(id); } catch (e) {} again = true; return; } // Chrome unloaded the reader window to save memory: load it again
    await withTimeout(inject(id), 8000, "A reader tab");
    let i = await waitGrid(id, 15000);
    if (!i.grid) { HSTAT[k] = { at: Date.now(), ok: false, msg: "not on the routes board" }; HFAIL[k] = (HFAIL[k] || 0) + 1; if (HFAIL[k] >= 3) { HFAIL[k] = 0; try { await chrome.tabs.reload(id); } catch (e) {} } again = true; return; }
    HFAIL[k] = 0;
    const ps = await call(id, "pageSize", 100);
    if (ps === "opened") { await sleep(400); if ((await call(id, "pickSize", 100)) === "ok") { await waitChange(id, i.key, 15000); i = await waitGrid(id, 10000); } }
    const H = Math.max(1, Object.keys(HELP).length), P = i.page ? i.page.of : 1, pages = [];
    for (let p = 1; p <= P; p++) if ((p - 1) % H === k - 1) pages.push(p);
    const pt0 = (await call(id, "ptDay")) || {}, day = pt0.day || ""; let n = 0, reached = 0, where = "", idle = 0;
    for (const p of pages) {
      if (Date.now() - t0 > 60000) break;
      if (!await gotoPage(id, p)) { where = "could not reach page " + p; break; }
      { // a page with nothing due (all finished routes already read) needs no Refresh and no details
        const rows = (await call(id, "bayRows")) || [], cache = await bays(), det = await dets(), nowMs = Date.now();
        const due = rows.some(r => { if (!r.store || !r.driver || r.min == null) return false; const key = day + "|" + r.store + "|" + nrm(r.driver) + "|" + r.min; return bayDue(key, r.status, nowMs) || detDue(det[key], r, nowMs); });
        if (rows.length && !due && rows.every(r => TERM.test(r.status))) { reached++; idle++; continue; }
      }
      if ((await call(id, "click", "refresh")) === "ok") { await steadyKey(id, 3); if (!await gotoPage(id, p)) { where = "Refresh left page " + p; break; } await steadyKey(id, 2); } // rows as of now; Refresh can jump back to page 1
      reached++;
      const budget = { ptmin: pt0.min, left: 80, perPage: 80, until: Math.min(t0 + 70000, Date.now() + 40000) };
      await readBays(id, day, () => {}, budget); n += 80 - budget.left;
    }
    HSTAT[k] = { at: Date.now(), ok: reached > 0, n, reached, idle, pages: pages.join(","), of: P, msg: where, ms: Date.now() - t0 }; again = true;
  } catch (e) { let where = ""; try { const t = await chrome.tabs.get(HELP[k]); where = " [" + String(t.url || t.pendingUrl || "").replace(/^https?:\/\//, "").slice(0, 40) + ", " + t.status + (t.discarded ? ", discarded" : "") + (t.frozen ? ", frozen" : "") + "]"; } catch (x) {} HSTAT[k] = { at: Date.now(), ok: false, msg: String(e && e.message || e).slice(0, 80) + where }; again = true; }
  finally { HBUSY[k] = false; hstatSave(); if (again && Date.now() - LASTTICK < 120000) setTimeout(() => helperRun(k), HSTAT[k] && HSTAT[k].n ? 1500 : 15000); }
}
async function kickHelpers() { try { await ensureHelpers(); for (const k of Object.keys(HELP)) helperRun(+k); await rsns(); reasonRun(); } catch (e) {} }
function detailFresh(day) { const det = DET || {}, now = Date.now(); let n = 0, f = 0; Object.keys(det).forEach(k => { if (k.indexOf(day + "|") !== 0) return; const x = det[k]; if (!x || x.final || x.noStops) return; n++; if (now - x.ms < 16 * 60000) f++; }); return n ? Math.round(f * 100 / n) : 100; } // up to date: read within the 15 minute check that unchanged routes get
/* ---------- Return and fail reasons (1.9.0) ----------
   Nash shows why a stop was returned or failed only on the stop's own page, in the note on its final status
   ("Reason: Cannot Access Customer"). One more minimized window opens each returned or failed stop once and keeps the reason. */
let RSN = null, RBUSY = false, RTAB = null;
async function rsns() { if (RSN) return RSN; try { const s = await chrome.storage.local.get("rsn"); RSN = s.rsn || {}; } catch (e) { RSN = {}; } return RSN; }
async function saveRsn() { try { await chrome.storage.local.set({ rsn: lastDay(RSN) }); } catch (e) {} }
async function reasonTab() {
  if (RTAB == null) { try { const s = await chrome.storage.local.get("rtab"); RTAB = s.rtab != null ? s.rtab : null; } catch (e) {} }
  if (RTAB != null) { try { const t = await chrome.tabs.get(RTAB); if (t && NASH_RX.test(t.url || t.pendingUrl || "")) return t; } catch (e) {} }
  try { const w = await chrome.windows.create({ url: "https://portal.usenash.com/active", focused: false, state: "minimized" }); const t = w.tabs && w.tabs[0]; if (!t) return null; RTAB = t.id; await chrome.storage.local.set({ rtab: RTAB }); try { await chrome.tabs.update(t.id, { autoDiscardable: false }); } catch (e) {} return t; } catch (e) { return null; }
}
async function closeReasonTab() { try { const s = await chrome.storage.local.get("rtab"); const id = RTAB != null ? RTAB : s.rtab; if (id != null) { const t = await chrome.tabs.get(id); if (!NASH_RX.test(t.url || t.pendingUrl || "")) throw 0; const w = await chrome.tabs.query({ windowId: t.windowId }); if (w.length === 1) await chrome.windows.remove(t.windowId); else await chrome.tabs.remove(id); } } catch (e) {} RTAB = null; try { await chrome.storage.local.remove("rtab"); } catch (e) {} }
/* runs in the stop's page: hover the info mark on its Returned / Failed status and read the note */
async function readReasonInPage() {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (let w = 0; w < 25; w++) { if (/delivery activity/i.test(document.body.innerText || "")) break; await sleep(400); }
  const badges = Array.prototype.slice.call(document.querySelectorAll("*")).filter(e => e.children.length <= 2 && /^(Returned|Failed)$/i.test((e.innerText || "").trim()) && e.querySelector("svg"));
  for (const b of badges.reverse()) {
    const s = b.querySelector("svg"), tgt = s.closest("[data-state]") || s.parentElement;
    ["pointerover", "pointerenter", "pointermove", "mouseover", "mouseenter"].forEach(t => { try { tgt.dispatchEvent(new (t.indexOf("pointer") === 0 ? PointerEvent : MouseEvent)(t, { bubbles: true, pointerType: "mouse" })); } catch (e) {} });
    let tip = ""; for (let w = 0; w < 6 && !/Reason:/i.test(tip); w++) { await sleep(250); tip = Array.prototype.slice.call(document.querySelectorAll('[role="tooltip"]')).map(e => e.innerText || "").join("\n"); }
    ["pointerleave", "mouseleave"].forEach(t => { try { tgt.dispatchEvent(new (t.indexOf("pointer") === 0 ? PointerEvent : MouseEvent)(t, { bubbles: true })); } catch (e) {} });
    const m = /Reason:\s*([^\n]+)/i.exec(tip);
    if (m) { const u = /User:\s*([^\n]+)/i.exec(tip), so = /Source:\s*([^\n]+)/i.exec(tip); return { reason: m[1].trim(), user: u ? u[1].trim() : "", src: so ? so[1].trim() : "", status: (b.innerText || "").trim() }; }
  }
  return { reason: "", badges: badges.length };
}
async function reasonRun() {
  if (RBUSY || (READERS || 1) < 2) return; RBUSY = true; let again = false;
  try {
    const det = await dets(), rs = await rsns(); let day = ""; Object.keys(det).forEach(k => { const d = k.split("|")[0]; if (d > day) day = d; });
    const todo = [], now = Date.now();
    Object.keys(det).forEach(k => { if (k.indexOf(day + "|") !== 0) return; const x = det[k]; if (!x || !x.jid || !Array.isArray(x.ret)) return;
      x.ret.forEach(([n, why]) => { const rk = day + "|" + x.jid + "|" + n, c = rs[rk]; if (c && (c.r || (c.tries || 0) >= 3 || now - c.at < 15 * 60000)) return; todo.push({ rk, jid: x.jid, n, ret: !/^Failed/.test(why || "") }); }); });
    if (!todo.length) return;
    todo.sort((a, b) => (b.ret ? 1 : 0) - (a.ret ? 1 : 0)); // returns first, then fails
    const tab = await reasonTab(); if (!tab) return;
    const t0 = Date.now();
    for (const q of todo) {
      if (Date.now() - t0 > 75000) { again = true; break; }
      try { await chrome.tabs.update(tab.id, { url: "https://portal.usenash.com/active/" + q.jid + "#fxstop=" + q.n }); } catch (e) { RTAB = null; break; }
      let ok = false; for (let w = 0; w < 50; w++) { await sleep(400); let t = null; try { t = await chrome.tabs.get(tab.id); } catch (e) {} if (t && /\/cfg_/.test(t.url || "") && t.status === "complete") { ok = true; break; } }
      const prev = rs[q.rk] || {};
      if (!ok) { rs[q.rk] = { at: Date.now(), tries: (prev.tries || 0) + 1, miss: "stop page did not open" }; continue; }
      let v = null; try { const r = await withTimeout(chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readReasonInPage }), 20000, "The reason window"); v = r && r[0] && r[0].result; } catch (e) {}
      rs[q.rk] = v && v.reason ? { r: v.reason, by: v.user || "", src: v.src || "", st: v.status || "", at: Date.now() } : { at: Date.now(), tries: (prev.tries || 0) + 1, miss: "no reason shown" };
    }
    again = again || todo.length > 0;
    await saveRsn();
    try { let got = 0, miss = 0; Object.keys(rs).forEach(k => { if (k.indexOf(day + "|") !== 0) return; if (rs[k].r) got++; else miss++; }); await chrome.storage.local.set({ rstat: { at: Date.now(), todo: todo.length, got, miss } }); } catch (e) {}
  } catch (e) {} finally { RBUSY = false; if (again && Date.now() - LASTTICK < 120000) setTimeout(reasonRun, 3000); }
}
/* the reason Nash shows for stop n of a route, in the words the board uses ("Cannot Access Customer", "Failed - Package Not Found") */
function retWithReason(day, jid, ret) { if (!jid || !Array.isArray(ret) || !RSN) return ret; return ret.map(([n, why]) => { const c = RSN[day + "|" + jid + "|" + n]; if (!c || !c.r) return [n, why]; return [n, /^Failed/.test(why || "") || /^fail/i.test(c.st || "") ? "Failed - " + c.r : c.r]; }); }
const OLDB = {};
async function autoRun(period) {
  if (isBusy()) return;
  // claim the reader before the first await: the timer and the fast chain can both start a run, and two runs paging one Nash tab
  // at the same time give half reads (seen 7 Dec: 100, 165, 265 of 366 next to full reads a second apart)
  busy = true; busyAt = Date.now(); const tok = RUN = {}; let job = null;
  const release = () => { if (RUN === tok) { busy = false; RUN = null; } };
  const fast = period < 1, t0 = Date.now();
  let boards = [];
  try { boards = await chrome.tabs.query({ url: BOARD_URL }); } catch (e) {}
  let target = null;
  for (const t of boards) {
    const r = await ask(t.id, { fx: "tick" }, 15000); // the board's relay always answers within 4 s, so no answer in 15 s means the page is frozen
    if (r && r.hung) { HUNGB[t.id] = (HUNGB[t.id] || 0) + 1; if (HUNGB[t.id] >= 4) { HUNGB[t.id] = 0; revive(t).catch(() => {}); } continue; } // a board tab frozen for 4 ticks in a row is reloaded
    HUNGB[t.id] = 0;
    if (r && r.ans && !r.build && Date.now() - (OLDB[t.id] || 0) > 600000) { OLDB[t.id] = Date.now(); try { await chrome.tabs.reload(t.id, { bypassCache: true }); } catch (e) {} continue; } // a board page from before builds were reported (it would drop new fields such as the route id) is reloaded to the current board
    if (r && r.go) { target = t; break; }
  }
  if (!target) { busy = false; if (!boards.length) chrome.alarms.clear("fx-auto"); return; }
  LASTTICK = Date.now(); kickHelpers();
  busyAt = Date.now();
  try {
    job = fetchNow(null, () => {}, { auto: true, fast });
    const res = await withTimeout(job, 120000, "Reading Nash");
    await ask(target.id, { fx: "auto-result", r: res });
    await stuckCheck(res);
  } catch (e) { const r = { ok: false, msg: String(e && e.message || e) }; await ask(target.id, { fx: "auto-result", r }); await stuckCheck(r); }
  finally { if (job) job.then(release, release); else release(); }
  if (fast && Date.now() - t0 > period * 60000 - 3000) setTimeout(async () => { const al = await chrome.alarms.get("fx-auto"); if (al && al.periodInMinutes < 1) autoRun(al.periodInMinutes); }, 1500);
}
/* right after install or update, wake up the board tabs that are already open, so nobody has to reload */
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: BOARD_URL });
  for (const t of tabs) { try { await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["relay.js"] }); } catch (e) {} }
});
chrome.action.onClicked.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: BOARD_URL });
  if (tabs.length) focusTab(tabs[0]); else chrome.tabs.create({ url: "https://dispatch.lumisha.in/" });
});
/* after Chrome restarts, the reader and reason tab ids saved before are stale (Chrome reuses tab ids), so they are forgotten */
chrome.runtime.onStartup.addListener(() => { HELP = {}; HSTAT = {}; RTAB = null; chrome.storage.local.remove(["help", "rtab"]).catch(() => {}); });
