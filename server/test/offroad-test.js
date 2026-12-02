// Off-road: dirt solo runs (straight to a flag / out and back) with their
// own boards, and tracks marked offroad. Run: node test/offroad-test.js
const path = require("path");
const fs = require("fs");
const assert = require("assert");
const DATA = path.join(__dirname, "..", "data");
for (const f of ["db.json", "presence.json"]) if (fs.existsSync(path.join(DATA, f))) fs.unlinkSync(path.join(DATA, f));
const server = require("../server");
const PORT = 4125;
const BASE = `http://localhost:${PORT}`;
async function json(method, p, body) {
  const res = await fetch(BASE + p, { method, headers: { "Content-Type": "application/json" }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const hav = (a, b) => { const R = 6371000, r = (d) => d * Math.PI / 180; const x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
(async () => {
  await new Promise((r) => server.listen(PORT, r));
  try {
    const u = (await json("POST", "/api/auth/register", { displayName: "Dusty", password: "pass1" })).data;
    const start = { lat: 14.63, lng: -90.51 };
    let r = await json("POST", "/api/solo", { deviceId: u.deviceId, distanceKey: "quarter", lat: start.lat, lng: start.lng, shape: "dirt" });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.shape, "dirt");
    assert.equal(r.data.course.length, 2);
    const d = hav(r.data.course[0], r.data.course[1]);
    assert(Math.abs(d - r.data.distanceM) < 3, `flag at ${d} vs ${r.data.distanceM}`);
    assert.equal(r.data.timeEligible, true);
    console.log("PASS dirt course: flag", Math.round(d), "m away");
    const target = r.data.distanceM;
    r = await json("POST", `/api/solo/${r.data.id}/finish`, { deviceId: u.deviceId, durationMs: 30000, distanceM: target, avgSpeedKmh: (target / 1000) / (30 / 3600), maxSpeedKmh: 90 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.counted, true);
    console.log("PASS dirt run counted");
    r = await json("POST", "/api/solo", { deviceId: u.deviceId, distanceKey: "quarter", lat: start.lat, lng: start.lng, shape: "dirtloop" });
    assert.equal(r.data.course.length, 3);
    assert(hav(r.data.course[0], r.data.course[2]) < 1, "loop ends at start");
    assert(Math.abs(hav(r.data.course[0], r.data.course[1]) - r.data.distanceM / 2) < 3, "turn flag halfway");
    console.log("PASS dirt loop course");
    r = await json("GET", `/api/users/${u.deviceId}/solo`);
    assert(r.data.dirtBests.quarter && r.data.dirtBests.quarter.durationMs === 30000);
    assert.equal(r.data.bests.quarter, null, "road board untouched");
    r = await json("GET", `/api/stats/global?metric=dirt:quarter&deviceId=${u.deviceId}`);
    assert.equal(r.data.metric, "dirt:quarter");
    assert.equal(r.data.leaderboard[0].soloBestsMs["quarter:dirt"], 30000);
    console.log("PASS dirt boards");
    r = await json("POST", "/api/solo", { deviceId: u.deviceId, distanceKey: "quarter", shape: "dirt" });
    assert.equal(r.status, 400);
    // Offroad track flag
    const trace = Array.from({ length: 30 }, (_, i) => ({ lat: 14.63 + (0.005 * i) / 29, lng: -90.51, t: 1e12 + i * 2000 }));
    r = await json("POST", "/api/segments", { name: "Dune run", trace, deviceId: u.deviceId, maxSpeedKmh: 40, isPrivate: false, offroad: true });
    assert.equal(r.data.offroad, true);
    r = await json("GET", "/api/segments");
    assert.equal(r.data.find((s) => s.name === "Dune run").offroad, true);
    console.log("PASS offroad track flag");
    // Off-road live race: flag course laid when accepted
    const v = (await json("POST", "/api/auth/register", { displayName: "Sandy", password: "pass1" })).data;
    r = await json("POST", "/api/races", { fromDeviceId: u.deviceId, toDeviceId: v.deviceId, distanceKey: "quarter", shape: "dirtloop" });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.shape, "dirtloop");
    r = await json("POST", `/api/races/${r.data.id}/respond`, { deviceId: v.deviceId, accept: true, lat: start.lat, lng: start.lng });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.course.length, 3);
    assert(Math.abs(hav(r.data.course[0], r.data.course[1]) - r.data.distanceM / 2) < 3);
    console.log("PASS off-road race course");
    r = await json("POST", "/api/races", { fromDeviceId: v.deviceId, toDeviceId: u.deviceId, distanceKey: "quarter", shape: "bogus" });
    assert.notEqual(r.data.shape, "bogus");
    // Built on the map (no drive): saved with no run, sane limits
    const drawnPts = [{ lat: 14.63, lng: -90.51 }, { lat: 14.632, lng: -90.51 }, { lat: 14.632, lng: -90.508 }];
    r = await json("POST", "/api/segments/drawn", { name: "  Drawn  ", points: drawnPts, deviceId: u.deviceId, offroad: true });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.name, "Drawn"); assert.equal(r.data.run, null); assert.equal(r.data.runCount, 0); assert.equal(r.data.offroad, true);
    assert(r.data.lengthM > 400 && r.data.lengthM < 460, String(r.data.lengthM));
    const lb = await json("GET", `/api/segments/${r.data.id}/leaderboard`);
    assert.equal(lb.status, 200);
    for (const bad of [{ points: drawnPts.slice(0, 1) }, { points: [{ lat: 14.63, lng: -90.51 }, { lat: 14.6301, lng: -90.51 }] }, { points: [{ lat: 999, lng: 0 }, { lat: 0, lng: 0 }] }, { name: "", points: drawnPts }]) {
      r = await json("POST", "/api/segments/drawn", { name: "x", deviceId: u.deviceId, ...bad });
      assert.equal(r.status, 400, JSON.stringify(bad));
    }
    console.log("PASS drawn tracks");
    console.log("ALL OFFROAD TESTS PASSED");
  } catch (e) {
    console.error("FAILED:", e);
    process.exitCode = 1;
  } finally {
    server.close();
    process.exit();
  }
})();
