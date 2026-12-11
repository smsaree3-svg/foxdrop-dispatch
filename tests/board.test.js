/* Board logic tests. They run the real script from index.html (see harness.js).
   Run: node --test tests/board.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./harness");

const PT_TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());

function board(planRows, opts) {
  const T = load(undefined, opts);
  T.set("plan", { rows: planRows });
  T.set("slots", {});
  T.set("serverSlots", {});
  T.set("extras", {});
  return T;
}
function setVans(T, row, vans, meta) {
  const id = T.fn.slotId(row);
  const doc = Object.assign({ vm: T.fn.toMap(vans), src: "nash", at: "2026-12-10T08:00:00Z" }, meta || {});
  const s = T.get("slots"); s[id] = doc;
  const ss = T.get("serverSlots"); ss[id] = doc;
}
const vansAfter = (T, p, row) => {
  const u = p.updates.find(([r]) => T.fn.slotId(r) === T.fn.slotId(row));
  return u ? u[1] : T.fn.vansOf(row);
};
const route = (store, code, min, status, driver, jid, done, stops) =>
  [store, code, min, status, done || 0, stops == null ? 30 : stops, driver || "", 0, "", jid, stops == null ? 30 : stops];

test("each van keeps its own Nash route between reads (matched by job id)", () => {
  const T = board([["1234", "Town", "Prime", "CA", 600, "", "10", 2, "DFS"]]);
  const row = T.fn.rowsOf()[0];
  setVans(T, row, [{ s: 4, j: "job_A", b: "7", bn: 1 }, { s: 3, j: "job_B", b: "9", bn: 1 }]);
  // job_B moves ahead of job_A; neither has a driver name in Nash yet
  const p = T.fn.planNash({ at: 610, complete: true, r: [route("1234", "Prime", 600, "In Progress", "", "job_B", 2), route("1234", "Prime", 600, "Dispensing", "", "job_A")] });
  const nv = vansAfter(T, p, row);
  assert.equal(nv[0].j, "job_A");
  assert.equal(nv[0].b, "7");
  assert.equal(nv[1].j, "job_B");
  assert.equal(nv[1].s, 5);
});

test("an active route under another DSP fills the van before a cancelled route", () => {
  const T = board([["1234", "Town", "Last Mile Solutions", "CA", 600, "", "10", 2, "DFS"]]);
  const row = T.fn.rowsOf()[0];
  const p = T.fn.planNash({ at: 600, complete: true, r: [
    route("1234", "LMS", 587, "Dispensing", "Ann", "job_A"),
    route("1234", "LMS", 587, "Canceled", "", "job_B"),
    route("1234", "Speedway", 587, "Driver Assigned", "Bo", "job_C"),
  ] });
  const nv = vansAfter(T, p, row);
  assert.equal(nv.map((v) => v.j).sort().join(","), "job_A,job_C");
  assert.equal(Object.keys(p.ex).length, 0);
});

test("a van marked Released by hand follows Nash once the route is live at the store", () => {
  const T = board([["1234", "Town", "Last Mile Solutions", "CA", 600, "", "10", 1, "DFS"]]);
  const row = T.fn.rowsOf()[0];
  setVans(T, row, [{ s: 8, hs: 8 }], { src: "", at: "2026-12-10T22:05:00Z" });
  const p = T.fn.planNash({ at: 900, complete: true, r: [route("1234", "LMS", 587, "In Progress", "Ann", "job_A", 5, 40)] });
  assert.equal(vansAfter(T, p, row)[0].s, 5);
});

test("a van whose route disappears from a complete read loses that route's details", () => {
  const T = board([["1234", "Town", "Prime", "CA", 600, "", "10", 2, "DFS"]]);
  const row = T.fn.rowsOf()[0];
  setVans(T, row, [
    { s: 4, j: "job_A", d: "Ann", b: "7", bn: 1, ns: 4, pk: 600, ts: 30, ar: 590, ds: 595, p: "3/30" },
    { s: 3, j: "job_B", d: "Bo", ns: 3, n: "agent note", f: 1 },
  ]);
  const p = T.fn.planNash({ at: 620, complete: true, r: [route("1234", "Prime", 600, "Dispensing", "Ann", "job_A")] });
  const v = vansAfter(T, p, row)[1];
  assert.equal(v.s, 0);
  assert.equal(v.j, undefined);
  assert.equal(v.d, "");
  assert.equal(v.ns, undefined);
  assert.equal(v.n, "agent note");
  assert.equal(v.f, 1);
});

test("a 2:30 slot picked up at 2:32 is not marked as moved", () => {
  const T = board([["1234", "Town", "Prime", "CA", 870, "", "10", 1, "DFS"]]);
  const row = T.fn.rowsOf()[0];
  const p = T.fn.planNash({ at: 860, complete: true, r: [route("1234", "Prime", 872, "Driver Assigned", "Ann", "job_A")] });
  assert.equal(vansAfter(T, p, row)[0].mv, undefined);
});

test("Pickup Complete reads as Dispensed, not Completed", () => {
  const T = board([]);
  assert.equal(T.fn.stageOf("Pickup Complete"), 4);
  assert.equal(T.fn.stageOf("Completed"), 6);
});

test("a driver still delivering is not shown idle", () => {
  const T = board([], { day: PT_TODAY });
  const now = new Date(), parts = {};
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(now).forEach((x) => (parts[x.type] = x.value));
  const min = (+parts.hour % 24) * 60 + +parts.minute;
  // last stop was 50 min ago, but the stop count has gone up since the detail read
  assert.equal(T.fn.idleOf({ s: 5, la: Math.max(0, min - 50), da: Math.max(0, min - 40), dd: 10, p: "12/30" }), null);
});

test("a plan section headed '11 AM PT' (no minutes) is read", () => {
  const T = board([]);
  const out = T.fn.planFromRows([
    ["11 AM PT"],
    ["Store", "City", "DSP", "State", "Vans"],
    ["1234", "Town", "Prime", "CA", "3"],
  ], "2026-12-10");
  const rows = Array.isArray(out) ? out : out.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0][4], 660);
});

test("odd saved values do not break the board", () => {
  const T = board([]);
  const v = T.fn.slotVans({ vm: { 0: { s: "4", rl: { 0: ["12", "Damaged"] } }, 1: { s: 99, rl: "x" } } }, 2);
  assert.equal(v[0].s, 4);
  assert.ok(Array.isArray(v[0].rl));
  assert.equal(v[1].s, 0);
  assert.equal(v[1].rl, undefined);
  assert.doesNotThrow(() => T.fn.badStops({ rl: [["1", "x"], null, "y"] }));
});

test("plan rows cap van counts", () => {
  const T = board([["1234", "Town", "Prime", "CA", 600, "", "10", 5000, "DFS"]]);
  assert.equal(T.fn.rowsOf()[0].vans, 40);
});

test("a save made before the day's marks have loaded adds to the saved slot instead of replacing it", async () => {
  const T = board([["1234", "Town", "Prime", "CA", 600, "", "10", 2, "DFS"]]);
  const row = T.fn.rowsOf()[0];
  const calls = [];
  const saved = { vm: { 0: { s: 4, d: "Ann" }, 1: { s: 2, d: "Bo" } }, store: "1234", dsp: "Prime", pt: 600 };
  T.set("db", { doc: (path) => ({
    get: async () => { calls.push("get " + path); return { exists: true, data: () => saved }; },
    update: async (d) => { calls.push("update"); },
    set: async (d) => { calls.push("set"); },
  }) });
  T.set("slotsReady", false);
  await T.fn.writeSlot(row, { 1: { n: "late" } }, "", 2);
  assert.ok(calls.includes("update"));
  assert.ok(!calls.includes("set"));
});
