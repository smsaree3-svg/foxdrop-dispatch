/* Foxdrop Fetch (extension/) tests: run nashlib.js in a sandbox page. Run: node --test tests/fetch.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function nashlib() {
  const code = fs.readFileSync(path.join(__dirname, "..", "extension", "nashlib.js"), "utf8");
  const document = { querySelector: () => null, querySelectorAll: () => [], body: {}, documentElement: { setAttribute() {} } };
  const ctx = { document, Intl, Date, Math, JSON, String, Number, Array, Object, RegExp, isNaN, console, location: { href: "https://portal.usenash.com/roadrunner/workspace" } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.window.__fxNash;
}
const ptDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(ms));

test("routes for another Pacific day are left out of today's read", () => {
  const N = nashlib();
  const now = Date.now();
  const job = (id, ms) => ({ id, biz: "Walmart 1234", prov: "Prime Drivers", st: "DRIVER_ASSIGNED", drv: "Ann", pst: new Date(ms).toISOString() });
  const today = job("job_T", now), tomorrow = job("job_N", now + 26 * 3600000);
  assert.notEqual(ptDay(now), ptDay(now + 26 * 3600000));
  const r = N.capRead([today, tomorrow]);
  assert.equal(r.routes.map((x) => x.rid).join(","), "job_T");
  assert.equal(r.rows, 2);
});
