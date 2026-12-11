/* Foxdrop Fetch from Nash: the bridge between the Dispatch Board page and this extension. */
(function () {
  var VER = chrome.runtime.getManifest().version;
  function mark() { document.documentElement.setAttribute("data-fx-fetch", VER); }
  function alive() { try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; } }
  // a relay left behind by an extension reload is dead: the new one takes over instead of staying silent
  if (window.__fxFetchRelay === VER && window.__fxFetchAlive && window.__fxFetchAlive()) { mark(); return; }
  window.__fxFetchRelay = VER; window.__fxFetchAlive = alive;
  mark();
  document.addEventListener("DOMContentLoaded", mark);
  var port = null, waiting = {}, seq = 0;
  function reply(m) { window.postMessage({ fxFetchReply: m }, location.origin); }
  window.addEventListener("message", function onMsg(e) {
    if (!alive()) { window.removeEventListener("message", onMsg); return; } // this copy belongs to an extension that was reloaded: stay quiet and let the new copy answer
    if (e.source !== window || !e.data) return;
    if (e.data.fxTickReply) { var w = waiting[e.data.fxTickReply.id]; if (w) { delete waiting[e.data.fxTickReply.id]; w(e.data.fxTickReply); } return; }
    if (e.data.fxFetch === "ping") { mark(); try { chrome.storage.local.get(["hstat", "rstat"], function (s) { reply({ type: "pong", version: VER, readers: s && s.hstat || null, reasons: s && s.rstat || null }); }); } catch (err) { reply({ type: "pong", version: VER }); } return; }
    if (e.data.fxFetch === "stop") { var sq = e.data.q || {}, sid = e.data.id; try { chrome.runtime.sendMessage({ fxStop: { store: sq.store, driver: sq.driver, stop: sq.stop } }, function (r) { reply({ type: "stop", id: sid, r: r || { ok: false, msg: "No answer from Foxdrop Fetch." } }); }); } catch (err) { reply({ type: "stop", id: sid, r: { ok: false, msg: "Reload this page: the extension was updated." } }); } return; }
    if (e.data.fxFetch === "reload") { try { chrome.runtime.sendMessage({ fxReload: 1 }, function () { reply({ type: "reloading" }); }); } catch (err) { reply({ type: "reloading" }); } return; }
    if (e.data.fxFetch === "auto") {
      try { chrome.runtime.sendMessage({ fxAuto: 1, on: !!e.data.on, minutes: e.data.minutes, readers: e.data.readers }, function (r) { reply({ type: "auto-set", ok: !!(r && r.ok), on: !!e.data.on, minutes: r && r.minutes }); }); }
      catch (err) { reply({ type: "auto-set", ok: false, msg: "Reload this page: the extension was updated." }); }
      return;
    }
    if (e.data.fxFetch !== "go" || port) return;
    try { port = chrome.runtime.connect({ name: "fx-fetch" }); }
    catch (err) { reply({ type: "done", ok: false, msg: "The Foxdrop Fetch extension was updated or turned off. Reload this page and press Fetch again." }); return; }
    port.onMessage.addListener(function (m) { reply(m); if (m && m.type === "done") { try { port.disconnect(); } catch (x) {} port = null; } });
    port.onDisconnect.addListener(function () { if (port) { port = null; reply({ type: "done", ok: false, msg: "The read stopped before it finished. Press Fetch from Nash again." }); } });
    port.postMessage({ go: 1 });
  });
  chrome.runtime.onMessage.addListener(function (m, sender, sendResponse) {
    if (!m || !m.fx) return;
    if (m.fx === "tick") { // the board decides whether this computer should read now
      var id = ++seq, done = false;
      waiting[id] = function (r) { if (!done) { done = true; sendResponse({ go: !!r.go, ans: 1, build: String(r.build || "") }); } };
      window.postMessage({ fxTick: { id: id } }, location.origin);
      setTimeout(function () { if (!done) { done = true; delete waiting[id]; sendResponse({ go: false }); } }, 4000);
      return true;
    }
    if (m.fx === "auto-result") { reply({ type: "auto", r: m.r }); sendResponse({ ok: true }); }
  });
})();
