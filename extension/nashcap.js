/* Foxdrop Fetch: keeps a copy of the route list the Road Runner page itself receives from Nash, so the board can read
   exact statuses, counts, drivers and pickup times without reading text off the screen. Nothing is requested here:
   it only looks at the answers to the page's own requests. Runs in the page (MAIN world). */
(function () {
  if (window.__fxCapOn) return; window.__fxCapOn = 1;
  var cap = window.__fxCap = { seq: 0, at: 0, jobs: null, total: null, tseq: 0 };
  function title(s) { return String(s || "").toLowerCase().split("_").map(function (w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; }).join(" "); }
  function slim(j) {
    var a = j.aggregateBatchStats || {}, m = j.jobMetadata || {}, p = a.provider || {}, loc = a.pickupLocation || {};
    return { id: j.id, st: a.derivedStatus || "", fst: a.firstDeliveryStatus || "", d: a.dropoffsCompleted, t: a.totalJobConfigurations, ps: a.pickupScanned, pt: a.pickupTotal,
      drv: a.courierName || "", pst: a.pickupStartTime || "", prov: p.name || "", biz: loc.businessName || loc.name || "", tz: loc.timezoneId || "", tags: (m.tags || []).join(" ") };
  }
  function take(txt) {
    if (!txt || txt.indexOf("roadrunnerJobsPagination") < 0) return;
    var j; try { j = JSON.parse(txt); } catch (e) { return; }
    var r = j && j.data && j.data.roadrunnerJobsPagination; if (!r) return;
    if (Array.isArray(r.jobs)) { cap.jobs = r.jobs.map(slim); cap.more = !!r.hasNextPage; cap.seq++; cap.at = Date.now(); }
    if (typeof r.totalJobs === "number") { cap.total = r.totalJobs; cap.tseq++; cap.tat = Date.now(); }
  }
  var of = window.fetch;
  if (of) window.fetch = function (input, init) {
    var p = of.apply(this, arguments);
    try { var u = typeof input === "string" ? input : (input && input.url) || ""; if (/graphql/i.test(u)) p.then(function (res) { try { res.clone().text().then(take, function () {}); } catch (e) {} }, function () {}); } catch (e) {}
    return p;
  };
  var oo = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__fxu = u; return oo.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () { var x = this; if (/graphql/i.test(String(x.__fxu || ""))) x.addEventListener("load", function () { try { take(x.responseText); } catch (e) {} }); return os.apply(this, arguments); };
})();
