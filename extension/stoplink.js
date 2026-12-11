/* Foxdrop: a route link from the Dispatch Board ending in #fxstop=N opens that stop.
   Nash's stop page needs an id the board does not have, so this finds stop N in the route's own stop list
   (scrolling it if needed) and presses it, the same as clicking the stop by hand. */
(function () {
  var m = /^#fxstop=(\d{1,3})$/.exec(location.hash || "");
  if (!m || !/^\/active\/job_[A-Za-z0-9]+\/?$/.test(location.pathname)) return;
  var n = +m[1], t0 = Date.now(), dir = 1;
  var tip = document.createElement("div");
  tip.style.cssText = "position:fixed;z-index:2147483647;left:50%;top:14px;transform:translateX(-50%);background:#1B1F27;color:#eceae6;font:600 14px/1.4 system-ui,sans-serif;padding:10px 16px;border-radius:10px;border:2px solid #E1641E;box-shadow:0 10px 30px -10px #000a;pointer-events:none";
  tip.textContent = "Foxdrop: opening stop " + n + "...";
  (document.body || document.documentElement).appendChild(tip);
  function leaves() { return Array.prototype.slice.call(document.querySelectorAll("bdi,span,div")).filter(function (e) { return e.children.length === 0 && /^org_/.test((e.textContent || "").trim()); }); }
  function numOf(e) { var b = e; for (var u = 0; u < 9 && b; u++) { var L = (b.innerText || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean); if (/^\d{1,3}$/.test(L[0])) return { n: +L[0], box: b }; b = b.parentElement; } return null; }
  function done(msg) { if (msg) { tip.textContent = "Foxdrop: " + msg; setTimeout(function () { tip.remove(); }, 6000); } else tip.remove(); }
  function step() {
    var L = leaves(), seen = [];
    for (var i = 0; i < L.length; i++) { var x = numOf(L[i]); if (!x) continue; seen.push(x.n); if (x.n === n) { var b = x.box.querySelector("button"); if (b) { b.click(); done(""); return; } } }
    if (Date.now() - t0 > 30000) { done("stop " + n + " is not on this route's list."); return; }
    if (L.length) {
      var sc = L[0]; while (sc && !(sc.scrollHeight > sc.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      var lo = Math.min.apply(null, seen.length ? seen : [n]), hi = Math.max.apply(null, seen.length ? seen : [n]);
      dir = n < lo ? -1 : 1;
      if (sc) { var before = sc.scrollTop; sc.scrollTop += dir * sc.clientHeight * 0.8; if (sc.scrollTop === before && n > hi) { done("stop " + n + " is not on this route's list."); return; } }
      else window.scrollBy(0, dir * window.innerHeight * 0.8);
    }
    setTimeout(step, 400);
  }
  setTimeout(step, 700);
})();
