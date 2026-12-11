/* Foxdrop: a Road Runner link from the Dispatch Board ending in #fxlane=... shows one DSP and one dispense time.
   It ticks that DSP in Nash's own Provider filter and hides the rows of other pickup times on this tab only.
   Nothing is saved in Nash; other Nash tabs are not touched. */
(function () {
if (window.__fxLaneLink) return; window.__fxLaneLink = 1;
var HASH = location.hash || "";
var DSPS = [
["ACE", "Advanced Courier Express", "Advanced Courier Express Drivers"],
["Arcadia", "Arcadia Express", "Arcadia Express Drivers"],
["Brother", "Brother Express", "Brother Express Drivers"],
["FFD", "Feng Fan", "Feng Fan Delivery"],
["Global", "Global Expansion", "Global Expansion Drivers"],
["LML", "Long mile", "LML Drivers"],
["LMS", "Last Mile Solutions", "LMS Drivers"],
["LMNW", "LM NW", "LM North West"],
["March Y", "March Y", "March Ychun Drivers"],
["Speedway", "Speedway", "SpeedwayX Drivers"],
["Trax", "Trax Transport LLC", "Trax Transport"],
["Skyline", "Skyline USA Inc", "Skyline USA Drivers"],
["SwiftPath", "SwiftPath Logistics", "SwiftPath Logistics Drivers"],
["Prime", "Prime", "Prime Drivers"],
["1MileAway", "1MileAway", "1 Mile Away Drivers"],
["GoldShore", "GoldShore Logistics", "Gold Shore Logistics Drivers"]
];
function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
var LOOKUP = {};
DSPS.forEach(function (row) {
[row[0], row[1], row[2]].forEach(function (a) { LOOKUP[norm(a)] = row[0]; });
LOOKUP[norm(row[2].replace(/\b(drivers?|delivery|llc)\b/gi, " "))] = row[0];
});
var ORG_PREFIX = /^(fox\s*drop|foxdrop|internal\s*provider)\b[\s\-]*/;
var NOISE = /\b(drivers?|delivery|deliveries|llc|inc|the)\b/g;
function words(t) {
return norm(String(t || "").replace(ORG_PREFIX, "")).replace(NOISE, " ").split(/\s+/).filter(function (w) { return w.length > 1; });
}
var DSP_WORDS = DSPS.map(function (row) {
var set = {};
[row[0], row[1], row[2]].forEach(function (a) { words(a).forEach(function (w) { set[w] = 1; }); });
return { code: row[0], words: Object.keys(set) };
});
function dspCode(name) {
var k = norm(name);
if (LOOKUP[k]) return LOOKUP[k];
var st = norm(String(name || "").replace(NOISE, " "));
if (LOOKUP[st]) return LOOKUP[st];
var mine = words(name);
if (!mine.length) return String(name || "").trim();
var best = null, bestScore = 0, tied = false;
DSP_WORDS.forEach(function (d) {
var score = 0;
mine.forEach(function (w) {
for (var i = 0; i < d.words.length; i++) {
var u = d.words[i];
if (u === w) { score += 2; return; }
if (u.indexOf(w) === 0 || w.indexOf(u) === 0) { score += 1; return; }
}
});
if (score > bestScore) { best = d.code; bestScore = score; tied = false; }
else if (score === bestScore && score > 0) tied = true;
});
return best && bestScore > 0 && !tied ? best : String(name || "").trim();
}
function toMinutes(text) {
var m = /(\d{1,2})\s*:\s*(\d{2})\s*([AaPp])?\.?[Mm]?\.?/.exec(String(text || ""));
if (!m) return null;
var h = parseInt(m[1], 10), mer = (m[3] || "").toLowerCase();
if (mer === "p" && h < 12) h += 12;
if (mer === "a" && h === 12) h = 0;
return h * 60 + parseInt(m[2], 10);
}
function cellLines(td) {
if (!td) return [];
var parts = Array.prototype.slice.call(td.querySelectorAll("*"))
.filter(function (e) { return e.children.length === 0 && !/^(IMG|SVG|PATH|BR)$/.test(e.tagName); })
.map(function (e) { return (e.textContent || "").trim(); }).filter(Boolean);
if (parts.length < 2) {
var raw = (td.innerText || td.textContent || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
if (raw.length > parts.length) parts = raw;
}
return parts.filter(function (v, i) { return i === 0 || v !== parts[i - 1]; });
}
function readGrid() {
var STORE = /\b(\d{3,5})\b/, CLOCK = /\d{1,2}\s*:\s*\d{2}\s*(?:[AaPp]\.?[Mm]\.?)?/,
PROGRESS = /\((\d+)\s*\/\s*(\d+)\)/, BLANK = /^(-+|–|—|n\/a|none|add summary\.\.\.|unassigned)$/i;
var heads = Array.prototype.slice.call(document.querySelectorAll("thead th")).map(function (h) { return (h.innerText || h.textContent || "").trim(); });
function at(name) { for (var i = 0; i < heads.length; i++) if (heads[i].toLowerCase() === name.toLowerCase()) return i; return -1; }
var out = [];
Array.prototype.slice.call(document.querySelectorAll("tbody tr")).forEach(function (tr) {
var tds = Array.prototype.slice.call(tr.querySelectorAll("td")), rec = {};
tds.forEach(function (td, i) {
var key = (heads[i] || "").trim(); if (!key) return;
var v = (td.innerText || td.textContent || "").trim();
rec[key] = BLANK.test(v) ? "" : v.replace(/\s*\n\s*/g, " | ");
});
var pickup = rec["Pickup"] || "";
var hit = STORE.exec(rec["Store #"] || "") || STORE.exec(pickup) || [];
var pi = at("Provider"), prov = pi > -1 ? cellLines(tds[pi]) : [];
var ti = at("Pickup Time"), when = ti > -1 ? cellLines(tds[ti]) : [];
var timeText = null;
for (var j = 0; j < when.length; j++) if (CLOCK.test(when[j])) { timeText = when[j]; break; }
if (timeText === null) timeText = rec["Pickup Time"] || "";
var clock = CLOCK.exec(timeText);
var statusRaw = rec["Status"] || "", prog = PROGRESS.exec(statusRaw);
var dropText = rec["Dropoff"] || rec["Dropoff Location"] || rec["Dropoffs"] || "";
var dropCount = /\(\s*(\d+)\s*\/\s*(\d+)\s*\)/.exec(dropText);
var store = hit[1] || "", dsp = prov[0] || "";
var link = tr.querySelector('a[href*="/active/"]'), rid = link ? ((/\/active\/([^\/?#]+)/.exec(link.getAttribute("href") || "") || [])[1] || "") : "";
if (!rid) { var jm = /^table-row-(job_[A-Za-z0-9]+)$/.exec(tr.id || ""); if (jm) rid = jm[1]; } // Road Runner rows carry the route id on the row itself
if (!store || !dsp || !clock) return;
var driver = prov.length > 1 ? prov[1] : "";
var done = prog ? +prog[1] : dropCount ? +dropCount[1] : null, stops = prog ? +prog[2] : dropCount ? +dropCount[2] : null;
var provText = prov.join(" ") + " " + (rec["Provider"] || "");
out.push({
store: store, dsp: dspCode(dsp), dspRaw: dsp,
driver: /^\s*(unassigned|-|)\s*$/i.test(driver) ? "" : driver.trim(),
min: toMinutes(clock[0]), status: statusRaw.replace(PROGRESS, "").trim(),
done: done, stops: stops, box: /box[\s_-]*truck/i.test(provText), rid: rid
});
});
var bodyText = document.body.innerText || "";
var foot = /\bTotal\s*([\d,]+)\s*Rows per page/i.exec(bodyText) || /Total\s*([\d,]+)\s*Rows per page/i.exec(document.body.textContent || ""); // the count under the list comes with the list itself; the Total Routes card at the top can lag by minutes
var hdr = foot || /Total Routes\s*([\d,]+)/.exec(bodyText);
return { routes: out, total: hdr ? parseInt(hdr[1].replace(/,/g, ""), 10) : null };
}
function pageInfo() {
// a minimized Chrome window gives the page no size, and then innerText leaves out the pager: fall back to the raw text
var m = /Page\s+(\d+)\s+of\s+(\d+)/i.exec(document.body.innerText || "") || /Page\s*(\d+)\s*of\s*(\d+)/i.exec(document.body.textContent || "");
return m ? { at: +m[1], of: +m[2] } : null;
}
function nextButton() {
var found = null;
Array.prototype.slice.call(document.querySelectorAll('button,[role="button"]')).forEach(function (b) {
if (found || b.closest("table") || b.closest("#fx-sync")) return;
var svg = b.querySelector("svg"), icon = svg ? String(svg.getAttribute("class") || "") : "";
var w = ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("title") || "") + " " + (b.textContent || "")).toLowerCase();
if (/go to next|next page/.test(w) || (!/chevrons-right/.test(icon) && /chevron-right/.test(icon))) found = b;
});
return found;
}
function isDisabled(el) { return !el || el.disabled === true || el.getAttribute("aria-disabled") === "true"; }
/* The whole page of rows, not just the first one: two pages can start with identical rows (two unassigned routes at one store). */
function firstRowKey() { var tb = document.querySelector("tbody"); return tb && tb.querySelector("tr") ? (tb.innerText || tb.textContent || "").slice(0, 4000) : ""; }
function turnPage() {
return new Promise(function (resolve) {
var waitedEnable = 0;
(function ready() {
var next = nextButton();
if (!next) return resolve("gone");
if (isDisabled(next)) { if ((waitedEnable += 400) > 12000) return resolve("end"); return setTimeout(ready, 400); }
var before = firstRowKey(); next.click(); var waited = 0;
(function poll() {
var now = firstRowKey();
if (now && now !== before) return resolve("next");
if ((waited += 300) > 30000) return resolve("end");
setTimeout(poll, 300);
})();
})();
});
}
var got = [], seen = {}, total = null, busy = false, atEnd = false;
function keyOf(r) { return [r.store, r.dsp, r.driver, r.min, r.status, r.done, r.stops].join("|"); }
/* Two unassigned routes at one store and time look identical on screen, so a row is told apart by its route link
   when the row has one, and otherwise by the page number and how many times that same row shape appears on that page. */
function addPage() {
var g = readGrid(), n = 0, occ = {}, pi = pageInfo(), pg = pi ? "p" + pi.at + ":" : "";
if (g.total) total = g.total;
g.routes.forEach(function (r) { var base = keyOf(r); occ[base] = (occ[base] || 0) + 1; var k = r.rid ? "id:" + r.rid : pg + base + "#" + occ[base]; if (seen[k]) return; seen[k] = 1; got.push(r); n++; });
return n;
}
function ptDay() {
try {
var p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()), o = {};
p.forEach(function (x) { o[x.type] = x.value; });
return { day: o.year + "-" + o.month + "-" + o.day, min: (+o.hour % 24) * 60 + +o.minute };
} catch (e) { var d = new Date(); return { day: d.toISOString().slice(0, 10), min: d.getHours() * 60 + d.getMinutes() }; }
}

var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
var waveMin = function (m) { return ((Math.ceil(m / 60 - 0.5) * 60) + 1440) % 1440; };
function parse(h) { var m = /[#&]fxlane=([^&]+)/.exec(h || ""); if (!m) return null; try { return JSON.parse(decodeURIComponent(m[1])); } catch (e) { return null; } }
async function until(fn, ms) { var t0 = Date.now(); while (Date.now() - t0 < ms) { var v = fn(); if (v) return v; await sleep(250); } return null; }
function btn(re) { return Array.prototype.slice.call(document.querySelectorAll("button")).find(function (b) { return re.test((b.innerText || "").trim()); }); }
function hm(m) { var h = Math.floor(m / 60) % 24, mm = m % 60; return (h % 12 || 12) + (mm ? ":" + String(mm).padStart(2, "0") : "") + " " + (h < 12 ? "AM" : "PM"); }
var L = null, hideOn = true, obsT = null, mineBoxes = [];
function wantLabel(label) {
  if (!L || !L.d) return false;
  var lab = String(label || "").replace(/\s+\d+$/, "").trim(), code = dspCode(lab);
  if (L.c && code === L.c) return true;
  return (L.n || []).some(function (n) { var a = norm(n); return a.length > 1 && (" " + norm(lab) + " ").indexOf(" " + a + " ") > -1; });
}
async function providerSection() {
  if (!btn(/^Close Panel$/)) { var f = btn(/^Filters/); if (!f) return null; f.click(); await until(function () { return btn(/^Close Panel$/); }, 6000); }
  var ph = Array.prototype.slice.call(document.querySelectorAll("button")).find(function (b) { return (b.innerText || "").trim() === "Provider Name"; });
  if (!ph) return null;
  if (ph.getAttribute("aria-expanded") !== "true") { ph.click(); await sleep(500); }
  var sec = document.getElementById(ph.getAttribute("aria-controls") || "") || ph.parentElement;
  await until(function () { return sec.querySelectorAll('span[role="checkbox"]').length > 1; }, 6000);
  return sec;
}
function boxes(sec) { return Array.prototype.slice.call(sec.querySelectorAll('span[role="checkbox"]')).map(function (c) { return { c: c, label: ((c.parentElement && c.parentElement.innerText) || "").replace(/\s+/g, " ").trim() }; }).filter(function (x) { return x.label && !/select all/i.test(x.label); }); }
async function setProviders(on) {
  var sec = await providerSection(); if (!sec) return -1;
  var n = 0; mineBoxes = [];
  boxes(sec).forEach(function (x) { var is = x.c.getAttribute("aria-checked") === "true", want = on && wantLabel(x.label); if (is !== want) x.c.click(); if (want) { n++; mineBoxes.push(x.label); } });
  await sleep(400); var cp = btn(/^Close Panel$/); if (cp) cp.click();
  return n;
}
async function rows100() {
  var cb = document.querySelector('[role="combobox"][aria-label="Rows per page"]'); if (!cb || (cb.innerText || "").trim() === "100") return;
  cb.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse", button: 0, buttons: 1, isPrimary: true, pointerId: 1 }));
  if (cb.getAttribute("aria-expanded") !== "true" && !document.querySelector('[role="listbox"]')) cb.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
  await sleep(400);
  var lbs = document.querySelectorAll('[role="listbox"]'), lb = lbs[lbs.length - 1]; if (!lb) return;
  var op = Array.prototype.slice.call(lb.querySelectorAll('[role="option"]')).find(function (o) { return (o.innerText || "").trim() === "100"; });
  if (op) op.click(); else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}
function timeCol() { var hs = Array.prototype.slice.call(document.querySelectorAll("thead th")).map(function (h) { return (h.innerText || "").trim().toLowerCase(); }); return hs.indexOf("pickup time"); }
function applyHide() {
  var ti = timeCol(), shown = 0, hidden = 0;
  Array.prototype.slice.call(document.querySelectorAll("tbody tr")).forEach(function (tr) {
    var td = tr.querySelectorAll("td")[ti], m = td ? /(\d{1,2})\s*:\s*(\d{2})/.exec(td.innerText || "") : null, keep = true;
    if (hideOn && L && L.t != null && m && ti > -1) keep = waveMin((+m[1]) * 60 + (+m[2])) === L.t;
    var want = keep ? "" : "none"; if (tr.style.display !== want) tr.style.display = want;
    if (keep) shown++; else hidden++;
  });
  var c = document.getElementById("fx-lane-n");
  if (c) {
    var raw = document.body.textContent || "", ft = /Total\s*([\d,]+)\s*Rows per page/i.exec(raw), pg = /Page\s*(\d+)\s*of\s*(\d+)/i.exec(raw);
    var tot = ft ? +ft[1].replace(/,/g, "") : shown + hidden, more = pg && +pg[2] > 1, who = (L && L.d) ? L.s : "", tm = L && L.t != null ? hm(L.t) : "";
    if (hideOn && L && L.t != null) c.textContent = shown + " " + (who ? who + " " : "") + "route" + (shown === 1 ? "" : "s") + " at " + tm + (more ? " on this page" : "") +
      (tot > shown ? ". Nash's numbers above (" + tot + ") count all " + (who ? who + " " : "") + "routes today, every time." : ".");
    else c.textContent = tot + " " + (who ? who + " " : "") + "route" + (tot === 1 ? "" : "s") + " today, all times" + (more ? " (more pages below)" : "") + ".";
  }
}
function banner() {
  var b = document.getElementById("fx-lane"); if (!b) { b = document.createElement("div"); b.id = "fx-lane"; document.body.appendChild(b); }
  b.style.cssText = "position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#E1641E;color:#fff;font:600 14px/1.3 system-ui,sans-serif;padding:8px 12px;border-radius:10px;box-shadow:0 4px 16px #0004;display:flex;gap:10px;align-items:center;flex-wrap:wrap;max-width:92vw";
  var what = (L.s || "All DSPs") + (L.t != null ? " · " + (L.w || hm(L.t) + " PT") : "");
  b.innerHTML = "<span>Foxdrop: " + what.replace(/[<>&]/g, "") + "</span><span id=\"fx-lane-n\" style=\"font-weight:400\"></span>" +
    (L.t != null ? "<button id=\"fx-lane-all\" style=\"font:inherit;background:#fff;color:#E1641E;border:0;border-radius:6px;padding:4px 8px;cursor:pointer\">" + (hideOn ? "Show all times" : "Only " + hm(L.t)) + "</button>" : "") +
    "<button id=\"fx-lane-x\" style=\"font:inherit;background:transparent;color:#fff;border:1px solid #fff;border-radius:6px;padding:4px 8px;cursor:pointer\">Clear</button>";
  var a = document.getElementById("fx-lane-all"); if (a) a.onclick = function () { hideOn = !hideOn; banner(); applyHide(); };
  document.getElementById("fx-lane-x").onclick = clear;
  applyHide();
}
async function clear() {
  hideOn = false; applyHide(); if (L && L.d) await setProviders(false);
  L = null; delete document.documentElement.dataset.fxLane;
  TITLE = ""; if (titleObs) { titleObs.disconnect(); titleObs = null; } document.title = "Road Runner \u00b7 Nash";
  var b = document.getElementById("fx-lane"); if (b) b.remove();
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
}
var obs = new MutationObserver(function () { if (!L) return; clearTimeout(obsT); obsT = setTimeout(applyHide, 150); });
var TITLE = "", titleObs = null;
function keepTitle() { if (TITLE && document.title !== TITLE) document.title = TITLE; }
function nameTab() {
  var dsp = L.s || "All DSPs", tm = L.t != null ? hm(L.t) : "";
  TITLE = (L.g === "dsp" ? (tm ? tm + " \u00b7 " : "") + dsp : dsp + (tm ? " \u00b7 " + tm : "")) + " \u00b7 Nash";
  keepTitle();
  if (!titleObs) { titleObs = new MutationObserver(keepTitle); var hd = document.head || document.documentElement; titleObs.observe(hd, { childList: true, subtree: true, characterData: true }); }
  if (L.g === "time" || L.g === "dsp") {
    var name = L.g === "time" ? (tm ? tm + " PT" : "Nash") : dsp;
    var COL = ["blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange", "grey"], k = 0;
    if (L.g === "time") k = Math.floor((L.t || 0) / 60); else for (var i = 0; i < dsp.length; i++) k = (k * 31 + dsp.charCodeAt(i)) % 997;
    try { chrome.runtime.sendMessage({ fxLaneGroup: { name: name, color: COL[k % COL.length] } }, function () { void chrome.runtime.lastError; }); } catch (e) {}
  }
}
async function run(spec) {
  if (!spec) return;
  L = spec; hideOn = true; document.documentElement.dataset.fxLane = "1";
  nameTab();
  await until(function () { return document.querySelector("thead th") && document.querySelector('[role="tab"]'); }, 30000);
  var all = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]')).find(function (t) { return (t.innerText || "").trim() === "All"; });
  if (all && all.getAttribute("aria-selected") !== "true") { all.click(); await sleep(800); }
  banner();
  var n = L.d ? await setProviders(true) : 0;
  await sleep(600); await rows100(); await sleep(800);
  if (L.d && n === 0) { var c = document.getElementById("fx-lane-n"); if (c) c.textContent = "Nash shows no " + L.s + " routes today, so nothing is filtered."; }
  obs.observe(document.body, { childList: true, subtree: true }); applyHide();
}
window.addEventListener("hashchange", function () { var s = parse(location.hash); if (s) run(s); });
var first = parse(HASH);
if (first) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { run(first); }); else run(first); }
})();
