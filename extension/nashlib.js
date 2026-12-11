/* Foxdrop Fetch: screen reader for the Nash board, same code as the Foxdrop Board Sync bookmark.
   Reads the route rows on screen and presses the page buttons. No requests to Nash, nothing saved. */
(function () {
if (window.__fxNash) return;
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

function hasGrid() {
  var heads = Array.prototype.slice.call(document.querySelectorAll("thead th")).map(function (h) { return (h.innerText || h.textContent || "").trim().toLowerCase(); });
  return heads.indexOf("pickup time") > -1 && heads.indexOf("provider") > -1;
}
function pagerButton(re, iconRe, notIconRe) {
  var found = null;
  Array.prototype.slice.call(document.querySelectorAll('button,[role="button"]')).forEach(function (bt) {
    if (found || bt.closest("table") || bt.closest("#fx-fetch-o")) return;
    var svg = bt.querySelector("svg"), icon = svg ? String(svg.getAttribute("class") || "") : "";
    var w = ((bt.getAttribute("aria-label") || "") + " " + (bt.getAttribute("title") || "") + " " + (bt.textContent || "")).toLowerCase();
    if (re.test(w) || (iconRe && iconRe.test(icon) && !(notIconRe && notIconRe.test(icon)))) found = bt;
  });
  return found;
}
window.__fxNash = {
  info: function () { return { grid: hasGrid(), page: pageInfo(), key: firstRowKey(), title: document.title, rr: /Total Routes/i.test(document.body.innerText || ""), flt: !!document.documentElement.dataset.fxLane || Array.prototype.slice.call(document.querySelectorAll("button")).some(function (b) { return /^\s*Filters\s*\(\d+\)/.test(b.innerText || ""); }), tot: (function () { var t = document.body.innerText || "", m = /\bTotal\s*([\d,]+)\s*Rows per page/i.exec(t) || /Total\s*([\d,]+)\s*Rows per page/i.exec(document.body.textContent || "") || /Total Routes\s*([\d,]+)/i.exec(t); return m ? parseInt(m[1].replace(/,/g, ""), 10) : 0; })(), jobs: document.querySelectorAll('tbody tr[id^="table-row-job_"]').length }; },
  firstId: function () { var tr = document.querySelector("tbody tr"); return tr ? String(tr.id || "").replace(/^table-row-/, "") : ""; },
  /* the route list the page itself received (see nashcap.js), in the same shape as a screen read */
  capRead: function (jobs) {
    var STORE = /\b(\d{3,5})\b/, routes = [], skipped = 0, today = ptDay().day;
    function title(s) { return String(s || "").toLowerCase().split("_").map(function (w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; }).join(" "); }
    function ptAt(s) { var t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z"); if (isNaN(t)) return null; var p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(t)), o = {}; p.forEach(function (x) { o[x.type] = x.value; }); return { day: o.year + "-" + o.month + "-" + o.day, min: (+o.hour % 24) * 60 + (+o.minute) }; }
    (jobs || []).forEach(function (j) {
      var store = (STORE.exec(j.biz || "") || [])[1] || "", at = j.pst ? ptAt(j.pst) : null, min = at ? at.min : null, st = j.st || "";
      if (!store || !j.prov || min == null) { skipped++; return; }
      if (at.day !== today) { skipped++; return; } // a route for another Pacific day (tomorrow's early trips) never lands in today's slots
      var disp = /DISPENS/.test(st), road = /PROGRESS|COMPLET|RETURN|DROPOFF|FAIL/.test(st);
      routes.push({ store: store, dsp: dspCode(j.prov), dspRaw: j.prov, driver: String(j.drv || "").replace(/\s+/g, " ").trim(), min: min, status: /^UNASSIGNED$/.test(st) ? "" : title(st),
        done: disp ? (j.ps == null ? null : +j.ps) : road ? (j.d == null ? null : +j.d) : null, stops: disp ? (j.pt == null ? null : +j.pt) : road ? (j.t == null ? null : +j.t) : null,
        box: /box[\s_-]*truck/i.test((j.tags || "") + " " + j.prov), rid: j.id, n: j.t == null ? null : +j.t });
    });
    var tr = document.querySelector("tbody tr");
    return { routes: routes, total: null, page: pageInfo(), key: firstRowKey(), rows: routes.length + skipped, firstId: tr ? String(tr.id || "").replace(/^table-row-/, "") : "", cap: 1 };
  },
  /* resolves once the table has had no changes for ms (or after max ms) */
  quiet: function (a) { var ms = (a && a.ms) || 350, max = (a && a.max) || 6000; return new Promise(function (res) { var t0 = Date.now(), last = Date.now(), body = document.querySelector("tbody") || document.body;
    var mo = new MutationObserver(function () { last = Date.now(); }); mo.observe(body, { childList: true, subtree: true, characterData: true });
    (function tick() { if (Date.now() - last >= ms || Date.now() - t0 >= max) { mo.disconnect(); res(Date.now() - t0); } else setTimeout(tick, 100); })(); }); },
  read: function () { var g = readGrid(); return { routes: g.routes, total: g.total, page: pageInfo(), key: firstRowKey(), rows: document.querySelectorAll("tbody tr").length }; },
  click: function (which) {
    if (which === "refresh") {
      var rb = Array.prototype.slice.call(document.querySelectorAll('button,[role="button"]')).find(function (x) { return !x.closest("table") && /^\s*refresh\s*$/i.test(x.getAttribute("aria-label") || x.getAttribute("title") || ""); });
      if (!rb) return "none"; rb.click(); return "ok";
    }
    var b = which === "next" ? nextButton() : which === "first" ? pagerButton(/go to first|first page/, /chevrons-left/) : pagerButton(/go to previous|previous page/, /chevron-left/, /chevrons-left/);
    if (!b) return "none";
    if (isDisabled(b)) return "disabled";
    b.click(); return "ok";
  },
  overlay: function (t) {
    var o = document.getElementById("fx-fetch-o");
    if (!t) { if (o) o.remove(); return; }
    if (!o) { o = document.createElement("div"); o.id = "fx-fetch-o";
      o.style.cssText = "position:fixed;z-index:2147483647;left:50%;top:16px;transform:translateX(-50%);background:#1B1F27;color:#eceae6;font:600 15px/1.4 system-ui,sans-serif;padding:12px 18px;border-radius:10px;box-shadow:0 12px 40px -10px #000a;border:2px solid #E1641E;pointer-events:none";
      document.body.appendChild(o); }
    o.textContent = "Foxdrop is reading the routes on this screen. " + t;
  },
  ptDay: ptDay,
  /* rows on this page that may need a bay: index, store, driver, pickup minutes, status */
  bayRows: function () {
    var heads = Array.prototype.slice.call(document.querySelectorAll("thead th")).map(function (h) { return (h.innerText || h.textContent || "").trim().toLowerCase(); });
    function at(n) { return heads.indexOf(n); }
    var STORE = /\b(\d{3,5})\b/, CLOCK = /\d{1,2}\s*:\s*\d{2}\s*(?:[AaPp]\.?[Mm]\.?)?/;
    return Array.prototype.slice.call(document.querySelectorAll("tbody tr")).map(function (tr, i) {
      var tds = tr.querySelectorAll("td"), txt = function (k) { return k > -1 && tds[k] ? (tds[k].innerText || "").trim() : ""; };
      var prov = at("provider") > -1 ? cellLines(tds[at("provider")]) : [], when = at("pickup time") > -1 ? cellLines(tds[at("pickup time")]) : [];
      var t = null; for (var j = 0; j < when.length; j++) if (CLOCK.test(when[j])) { t = when[j]; break; }
      var c = CLOCK.exec(t || txt(at("pickup time")));
      var jid = /^table-row-(job_[A-Za-z0-9]+)$/.exec(tr.id || "");
      return { i: i, jid: jid ? jid[1] : "", store: (STORE.exec(txt(at("store #"))) || STORE.exec(txt(at("pickup"))) || [])[1] || "", driver: prov.length > 1 ? prov[1] : "", min: c ? toMinutes(c[0]) : null, status: txt(at("status")) };
    });
  },
  openRow: function (i) {
    var tr = document.querySelectorAll("tbody tr")[i]; if (!tr) return "none";
    var b = Array.prototype.slice.call(tr.querySelectorAll('button,[role="button"]')).find(function (x) { return /view details/i.test((x.getAttribute("aria-label") || "") + " " + (x.getAttribute("title") || "") + " " + (x.textContent || "")); });
    if (!b) return "none"; b.click(); return "ok";
  },
  panel: function () {
    var lab = Array.prototype.slice.call(document.querySelectorAll("div")).find(function (e) { return e.children.length === 0 && (e.textContent || "").trim() === "Bay #"; });
    if (!lab) return null;
    var f = {}; var root = lab; for (var k = 0; k < 6 && root.parentElement; k++) root = root.parentElement;
    Array.prototype.slice.call(root.querySelectorAll("div")).forEach(function (d) { if (d.children.length === 2 && d.children[0].children.length === 0) { var key = (d.children[0].textContent || "").trim(), val = (d.children[1].innerText || "").trim(); if (key && key.length < 30 && !(key in f)) f[key] = val; } });
    return { bay: f["Bay #"] || "", group: f["Driver Group"] || "", pick: f["Pick Up Time"] || "", text: (root.innerText || "").slice(0, 2000) };
  },
  /* the stop list in the open route details: number and status of each stop, plus the return reason when Nash shows one.
     Customer names and addresses are not taken. */
  stops: function () {
    var lab = Array.prototype.slice.call(document.querySelectorAll("div")).find(function (e) { return e.children.length === 0 && (e.textContent || "").trim() === "Bay #"; });
    if (!lab) return null;
    var root = lab; for (var k = 0; k < 6 && root.parentElement; k++) root = root.parentElement;
    var REASON = /(cannot access customer|business closed|customer refused|package damaged|package not found|severe weather|unsafe location|app issues?|out of (?:delivery|drive) time|oodt)/i;
    var STATUS = /^(dropoff complete|delivered|returned|return in progress|return pending|failed|pickup complete|pending|not started|en ?route|arrived|dropoff in progress|dropoff arrived|dropoff enroute|in progress|canceled[a-z ]*|cancelled[a-z ]*)$/i;
    var CLOCK = /\b(?:arrived|completed|delivered|returned|failed)[ \t]+(\d{1,2}):(\d{2})(?:[ \t]*([AaPp])\.?[Mm]\b)?/i;
    var out = [], seen = {};
    Array.prototype.slice.call(root.querySelectorAll("*")).forEach(function (e) {
      if (e.children.length || !/^org_/.test((e.textContent || "").trim())) return;
      var card = e; for (var j = 0; j < 6 && card && !/\d+\s*\/\s*\d+\s+(?:delivered|picked)/i.test(card.innerText || ""); j++) card = card.parentElement;
      if (!card) return; var box = card, lines = [];
      for (var u = 0; u < 4 && box; u++) {
        lines = (box.innerText || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        if (/^\d{1,3}$/.test(lines[0])) break;
        var up = box.parentElement; if (!up || (up.innerText || "").split("org_").length > 2) break; box = up;
      }
      var n = /^\d{1,3}$/.test(lines[0]) ? +lines[0] : null; if (n == null || seen[n]) return; seen[n] = 1;
      var st = lines.find(function (x) { return STATUS.test(x); }) || "";
      var why = (lines.find(function (x) { return REASON.test(x) && x.length < 80; }) || "").match(REASON);
      var tm = CLOCK.exec(box.innerText || "");
      out.push({ n: n, s: st, why: why ? why[1] : "", t: tm ? (tm[3] ? (+tm[1] % 12) + (/p/i.test(tm[3]) ? 12 : 0) : +tm[1]) * 60 + (+tm[2]) : null });
    });
    var all = (root.innerText || "");
    return { group: ((all.match(/Driver Group\s*\n\s*([^\n]+)/) || [])[1] || ""), bay: ((all.match(/Bay #\s*\n\s*([^\n]+)/) || [])[1] || ""), stops: out, text: all.slice(0, 3000) };
  },
  /* one stop in the open route details: what its card shows, then press its Order Information button */
  stopInfo: function (n) {
    var lab = Array.prototype.slice.call(document.querySelectorAll("div")).find(function (e) { return e.children.length === 0 && (e.textContent || "").trim() === "Bay #"; });
    if (!lab) return null;
    var root = lab; for (var k = 0; k < 6 && root.parentElement; k++) root = root.parentElement;
    var hit = null;
    Array.prototype.slice.call(root.querySelectorAll("*")).some(function (e) {
      if (e.children.length || !/^org_/.test((e.textContent || "").trim())) return false;
      var box = e;
      for (var u = 0; u < 9 && box; u++) { var L = (box.innerText || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        if (/^\d{1,3}$/.test(L[0])) { if (+L[0] === +n) hit = { box: box, lines: L }; return !!hit; }
        if ((box.parentElement && (box.parentElement.innerText || "").split("org_").length > 2)) return false; box = box.parentElement; }
      return false;
    });
    if (!hit) return { found: false, count: root.querySelectorAll("bdi").length };
    var L = hit.lines, out = { found: true, n: +n };
    out.name = L[1] || "";
    out.address = L.find(function (x) { return /,\s*[A-Z]{2},?\s*\d{5}/.test(x); }) || "";
    out.status = L.find(function (x) { return /^(dropoff|return|failed|delivered|pickup complete|pending|not started|en ?route|arrived|canceled|cancelled)/i.test(x) && !/delivered$/i.test(x) || /^(returned|failed|delivered)$/i.test(x); }) || "";
    out.progress = L.find(function (x) { return /^\d+\s*\/\s*\d+\s+delivered/i.test(x); }) || "";
    out.window = L.find(function (x) { return /^\d{1,2}:\d{2}\s*[–-]\s*\d{1,2}:\d{2}$/.test(x); }) || "";
    out.time = L.find(function (x) { return /^(arrived|live eta|eta|completed|delivered|returned|failed)\b/i.test(x); }) || "";
    var ob = Array.prototype.slice.call(hit.box.querySelectorAll('button,[role="button"]')).find(function (b) { return /order information/i.test((b.getAttribute("aria-label") || "") + " " + (b.innerText || "")); });
    if (ob) { ob.click(); out.clicked = true; }
    return out;
  },
  orderInfo: function () {
    var box = Array.prototype.slice.call(document.querySelectorAll('[role="dialog"],[data-state="open"],[data-radix-popper-content-wrapper]')).reverse().find(function (d) { return /customer phone|customer name/i.test(d.innerText || ""); });
    if (!box) return null;
    var L = (box.innerText || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean), f = {};
    ["Address", "Customer Name", "Customer Phone Number", "Barcode", "Order Reference ID"].forEach(function (k) { var i = L.indexOf(k); if (i > -1 && L[i + 1] && L.indexOf(L[i + 1]) !== -1) f[k] = L[i + 1]; });
    return { address: f["Address"] || "", name: f["Customer Name"] || "", phone: f["Customer Phone Number"] || "", barcode: f["Barcode"] || "", ref: f["Order Reference ID"] || "" };
  },
  escape: function () { // once only: a second Escape would close the route details too
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true })); return "ok";
  },
  /* Nash's "Rows per page" picker: 100 rows halves the page turns of a read (8 pages of 50 become 4 of 100) */
  pageSize: function (n) {
    var cb = Array.prototype.slice.call(document.querySelectorAll('[role="combobox"]')).find(function (x) { return /rows per page/i.test(x.getAttribute("aria-label") || ""); });
    if (!cb) return "none";
    if ((cb.innerText || "").trim() === String(n)) return "same";
    cb.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse", button: 0, buttons: 1, isPrimary: true, pointerId: 1 }));
    // Nash moved this menu to a component that opens on mousedown, not pointerdown (seen 7 Dec 2026)
    if (cb.getAttribute("aria-expanded") !== "true" && !document.querySelector('[role="listbox"]')) cb.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
    return "opened";
  },
  pickSize: function (n) {
    var lbs = document.querySelectorAll('[role="listbox"]'), lb = lbs[lbs.length - 1]; if (!lb) return "none";
    var op = Array.prototype.slice.call(lb.querySelectorAll('[role="option"]')).find(function (o) { return (o.innerText || "").trim() === String(n); });
    if (!op) { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return "no-option"; }
    op.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerType: "mouse", button: 0, isPrimary: true, pointerId: 1 })); op.click(); return "ok";
  },
  /* the workspace tab that is showing (All, Return, a DSP...) */
  view: function () {
    var t = Array.prototype.slice.call(document.querySelectorAll('[role="tab"][aria-selected="true"]')).map(function (x) { return (x.innerText || "").trim(); });
    return t;
  },
  closePanel: function () {
    var ev = function () { return new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }); };
    document.dispatchEvent(ev()); if (document.activeElement) document.activeElement.dispatchEvent(ev()); return "ok";
  }
};
})();
