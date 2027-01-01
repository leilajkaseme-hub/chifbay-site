#!/usr/bin/env node
// test-auto.mjs: the autonomous robot, run for real against a fake Instagram.
//
// Each case copies ig-auto into a temp folder, gives it a scenario, and runs
// the real bin/post.mjs (or bin/heartbeat.mjs) in a child process. fetch is
// replaced before the script starts (test-fake-fetch.mjs), so the code under
// test is exactly what runs on GitHub. Covers the audit's list: duplicate
// workers, timeout after publish, token expiry, bad media URL, empty queue,
// restart, pause, veto, missed-job alert.
//
//   node test-auto.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
let passed = 0;
const failures = [];

const REEL = (id, extra = {}) => ({
  id, kind: "reel", format: "action", version: "v2", subject: "jump",
  caption: `Caption of ${id}`, hashtags: ["#madeira", "#funchal", "#boattrip"],
  video: `https://chifbay.com/ig/reels/${id}.mp4`, clean_cover: `https://chifbay.com/ig/reels/${id}-cover.jpg`,
  checks: { ok: true, problems: [], at: "2026-10-02T20:00:00" }, ...extra,
});

/** A temp copy of ig-auto with an empty history and the given reels. */
function sandbox({ reels = [REEL("r15-daytrip"), REEL("r01-jump")], queue = [], state = {}, pauseFile = false, shorts = false, hand = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "igauto-"));
  for (const f of ["bin", "lib", "config.json", "brand.json", "look.json", "package.json", "test-fake-fetch.mjs"]) {
    cpSync(join(HERE, f), join(dir, f), { recursive: true });
  }
  // These tests are about this robot's own week. reels_by_shorts (Reels posted by bin/shorts-post.mjs) is set per test.
  const cfg = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
  writeFileSync(join(dir, "config.json"), JSON.stringify({ ...cfg, reels_by_shorts: shorts, hand_picked_only: hand }, null, 2));
  if (existsSync(join(HERE, "node_modules"))) symlinkSync(join(HERE, "node_modules"), join(dir, "node_modules"));
  mkdirSync(join(dir, "queue")); mkdirSync(join(dir, "posted"));
  writeFileSync(join(dir, "ledger.jsonl"), "");
  writeFileSync(join(dir, "state.json"), JSON.stringify(state));
  writeFileSync(join(dir, "reels-plan.json"), JSON.stringify({ version: "v2", reels }));
  for (const q of queue) writeFileSync(join(dir, "queue", `${q.id}.json`), JSON.stringify(q));
  if (pauseFile) writeFileSync(join(dir, "PAUSE"), "stopped by hand");
  return dir;
}

function run(dir, script, scenario, env = {}) {
  if (!scenario.slow) rmSync(join(dir, "fake.log"), { force: true }); // calls of this run only
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "./test-fake-fetch.mjs", script], {
      cwd: dir,
      env: {
        ...process.env, IG_TEST_FAST: "1", IG_NO_JITTER: "1", IG_TRANSPORT: "graph",
        IG_ACCESS_TOKEN: "TEST", IG_USER_ID: "1784", IG_TODAY: "2026-10-05", // a Monday: Reel day
        FAKE_SCENARIO: JSON.stringify(scenario), FAKE_LOG: join(dir, "fake.log"), ...env,
      },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => {
      const log = existsSync(join(dir, "fake.log")) ? readFileSync(join(dir, "fake.log"), "utf-8").trim().split("\n").filter(Boolean) : [];
      const ledger = readFileSync(join(dir, "ledger.jsonl"), "utf-8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
      resolve({ code, out, calls: log, ledger });
    });
  });
}

const count = (calls, re) => calls.filter((c) => re.test(c)).length;

async function check(name, fn) {
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (err) { failures.push(name); console.log(`  FAIL ${name}\n       ${err.message.split("\n")[0]}`); }
}

console.log("autonomous robot, against a fake Instagram");

await check("a Reel day publishes the first qualified Reel, with its clean cover, once, and reads it back", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", {});
  assert.equal(r.code, 0, r.out);
  assert.equal(count(r.calls, /POST \/v21\.0\/1784\/media$/), 1);
  const body = r.calls.find((c) => c.startsWith("BODY "));
  assert.match(body, /"media_type":"REELS"/);
  assert.match(body, /r15-daytrip-cover\.jpg/);
  assert.equal(count(r.calls, /media_publish/), 1);
  const e = r.ledger.at(-1);
  assert.equal(e.ok, true); assert.equal(e.id, "r15-daytrip");
  assert.equal(e.permalink, "https://www.instagram.com/reel/FAKE/");
  rmSync(dir, { recursive: true });
});

await check("reels_by_shorts: a Reel day posts no Reel here (the short-video robot does), and no alert", async () => {
  const dir = sandbox({ shorts: true });
  const r = await run(dir, "bin/post.mjs", {});
  assert.equal(r.code, 0, r.out);
  assert.equal(count(r.calls, /media_publish/), 0);
  assert.match(r.out, /rest day/);
  rmSync(dir, { recursive: true });
});

await check("restart: a second run the same day posts nothing, the next Reel day takes the next Reel", async () => {
  const dir = sandbox();
  await run(dir, "bin/post.mjs", {});
  const again = await run(dir, "bin/post.mjs", {});
  assert.equal(count(again.calls, /media_publish/), 0);
  const wed = await run(dir, "bin/post.mjs", {}, { IG_TODAY: "2026-10-07" });
  assert.equal(wed.ledger.filter((e) => e.ok).map((e) => e.id).join(), "r15-daytrip,r01-jump");
  rmSync(dir, { recursive: true });
});

const STORY = (id, extra = {}) => ({
  id, kind: "story", media: "photo", created: `2026-10-0${id.length % 9}T00:00:00Z`, source: "library", angle: "deck",
  origin: `stories/${id}.jpg`, image: `stories/${id}.jpg`, url: `https://chifbay.com/stories/${id}.jpg`, ...extra,
});

await check("hand_picked_only: a random story never goes out, a hand-picked one does", async () => {
  const dir = sandbox({ hand: true, queue: [STORY("random1"), STORY("picked1", { hand_picked: true })] });
  const r = await run(dir, "bin/post.mjs", {}, { IG_KIND: "story" });
  assert.equal(r.code, 0, r.out);
  assert.equal(count(r.calls, /media_publish/), 1);
  assert.equal(r.ledger.at(-1).id, "picked1");
  rmSync(dir, { recursive: true });
});

await check("hand_picked_only: no Reel from the auto plan, nothing hand-picked = quiet, no alert", async () => {
  const dir = sandbox({ hand: true, queue: [STORY("random1")] });
  const feed = await run(dir, "bin/post.mjs", {});
  assert.equal(count(feed.calls, /media_publish/), 0, feed.out);
  assert.equal(count(feed.calls, /ntfy/), 0, feed.out);
  const story = await run(dir, "bin/post.mjs", {}, { IG_KIND: "story" });
  assert.equal(count(story.calls, /media_publish/), 0, story.out);
  assert.equal(count(story.calls, /ntfy/), 0, story.out);
  assert.match(story.out, /no hand-picked story/);
  rmSync(dir, { recursive: true });
});

const HOUR = 3_600_000;
const at = (h) => new Date(Date.now() + h * HOUR).toISOString();
const DATED = (id, due_at, extra = {}) => ({
  id, kind: "feed", media: "photo", hand_picked: true, instagram_only: true, created: "2026-12-14T00:00:00Z", source: "calendar", angle: "deck",
  origin: `plan/${id}.jpg`, url: `https://chifbay.com/plan/${id}.jpg`, caption: id, rendered_caption: `Caption ${id}`, due_at, ...extra,
});

for (const [kind,media] of [["story","video"],["story","photo"],["feed","carousel"],["feed","video"],["feed","photo"]]) {
  await check("Feedroom "+kind+" "+media+" publishes once without saving private URLs", async()=>{
    const dir=sandbox({hand:true});
    const id="fr-"+crypto.randomUUID();
    writeFileSync(join(dir,"feedroom-slots.json"),JSON.stringify([{id,kind,due_at:at(-0.00001)}]));
    const env={FEEDROOM_SYNC:"fake",RUNNER_TEMP:dir,IG_KIND:kind};
    const url="https://feedroom-private.chifandcopt.workers.dev/delivery/"+crypto.randomUUID();
    const upload={url,media,caption:"Private example",rendered_caption:"Private example",slides:media==="carousel"?[{url,media:"photo"},{url,media:"video"}]:[]};
    const first=await run(dir,"bin/post.mjs",{upload},env);
    assert.equal(first.code,0,first.out);
    assert.equal(count(first.calls,/media_publish/),1,first.out);
    assert.equal(first.ledger.at(-1).instagram_only,true);
    assert.equal(first.ledger.at(-1).id,id);
    assert.ok(!JSON.stringify(first.ledger).includes("delivery/"));
    if(media==="carousel") assert.ok(first.calls.some(x=>x.includes("video_url") && x.includes("VIDEO")));
    const again=await run(dir,"bin/post.mjs",{upload},{...env,IG_TODAY:"2026-10-06"});
    assert.equal(count(again.calls,/media_publish/),0);
    rmSync(dir,{recursive:true});
  });
}

await check("dated post: nothing before its time, then exactly one, on a rest day too", async () => {
  const dir = sandbox({ hand: true, queue: [DATED("early", at(5))] });
  const before = await run(dir, "bin/post.mjs", {}, { IG_TODAY: "2026-10-04" });
  assert.equal(count(before.calls, /media_publish/), 0, before.out);
  writeFileSync(join(dir, "queue", "early.json"), JSON.stringify(DATED("early", at(-0.1))));
  writeFileSync(join(dir, "queue", "next.json"), JSON.stringify(DATED("next", at(-0.05))));
  const due = await run(dir, "bin/post.mjs", {}, { IG_TODAY: "2026-10-04" });
  assert.equal(count(due.calls, /media_publish/), 1, due.out);
  assert.equal(due.ledger.at(-1).id, "early");
  assert.equal(due.ledger.at(-1).instagram_only, true);
  const again = await run(dir, "bin/post.mjs", {}, { IG_TODAY: "2026-10-04" });
  assert.equal(count(again.calls, /media_publish/), 0, again.out);
  rmSync(dir, { recursive: true });
});

await check("dated story: an old one never goes out, a new-post one waits for its post", async () => {
  const story = (id, due, extra) => DATED(id, due, { kind: "story", ...extra });
  const dir = sandbox({ hand: true, queue: [story("old", at(-49)), story("new", at(0), { after: "thepost" })] });
  const r = await run(dir, "bin/post.mjs", {}, { IG_KIND: "story" });
  assert.equal(count(r.calls, /media_publish/), 0, r.out);
  writeFileSync(join(dir, "ledger.jsonl"), JSON.stringify({ at: at(0), ok: true, kind: "feed", id: "thepost" }) + "\n");
  const r2 = await run(dir, "bin/post.mjs", {}, { IG_KIND: "story" });
  assert.equal(count(r2.calls, /media_publish/), 1, r2.out);
  assert.equal(r2.ledger.at(-1).id, "new");
  rmSync(dir, { recursive: true });
});

await check("batch stories: one per run, late ones too, never more than the daily limit, never twice", async () => {
  const story = (id, due, extra) => DATED(id, due, { kind: "story", ...extra });
  const batch = Array.from({ length: 8 }, (_, i) => story(`b${i}`, at(i < 2 ? -49 : -0.5 + i / 100), { batch: "highlights" }));
  const dir = sandbox({ hand: true, queue: [...batch, story("cal", at(-0.6)), story("future", at(5), { batch: "highlights" })] });
  const sent = [];
  for (let i = 0; i < 8; i++) {
    const r = await run(dir, "bin/post.mjs", {}, { IG_KIND: "story", IG_TODAY: "" });
    const n = count(r.calls, /media_publish/);
    assert.equal(n, i < 6 ? 1 : 0, r.out);
    if (n) sent.push(r.ledger.at(-1).id);
  }
  assert.deepEqual(sent, ["b0", "b1", "cal", "b2", "b3", "b4"]);
  rmSync(dir, { recursive: true });
});

await check("no batch: a second story the same day stays impossible", async () => {
  const story = (id, due) => DATED(id, due, { kind: "story" });
  const dir = sandbox({ hand: true, queue: [story("one", at(-0.2)), story("two", at(-0.1))] });
  const a = await run(dir, "bin/post.mjs", {}, { IG_KIND: "story" });
  const b = await run(dir, "bin/post.mjs", {}, { IG_KIND: "story" });
  assert.equal(count(a.calls, /media_publish/) + count(b.calls, /media_publish/), 1, b.out);
  rmSync(dir, { recursive: true });
});

await check("heartbeat: a calendar item on time is quiet, a late one alerts", async () => {
  const dir = sandbox({ hand: true, queue: [DATED("soon", at(30))] });
  const quiet = await run(dir, "bin/heartbeat.mjs", {});
  assert.equal(count(quiet.calls, /ntfy/), 0, quiet.out);
  writeFileSync(join(dir, "queue", "late.json"), JSON.stringify(DATED("late", at(-5))));
  const late = await run(dir, "bin/heartbeat.mjs", {});
  assert.match(late.out + late.calls, /late is 5 hours late|late is 4 hours late/);
  rmSync(dir, { recursive: true });
});

await check("pause from the portal: nothing is published", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", { paused: true });
  assert.equal(count(r.calls, /\/media/), 0);
  assert.match(r.out, /PAUSED/);
  rmSync(dir, { recursive: true });
});

await check("PAUSE file: nothing is published, the portal is not even needed", async () => {
  const dir = sandbox({ pauseFile: true });
  const r = await run(dir, "bin/post.mjs", { approvalsDown: true });
  assert.equal(count(r.calls, /\/media/), 0);
  assert.match(r.out, /PAUSED/);
  rmSync(dir, { recursive: true });
});

await check("pause and vetoes unreadable: fails closed and alerts", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", { approvalsDown: true });
  assert.equal(count(r.calls, /\/media/), 0);
  assert.equal(count(r.calls, /ntfy/), 1);
  rmSync(dir, { recursive: true });
});

await check("a vetoed Reel is skipped, the next one goes", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", { skipped: ["r15-daytrip"] });
  assert.equal(r.ledger.at(-1).id, "r01-jump");
  rmSync(dir, { recursive: true });
});

await check("a Reel that failed its checks, or a test format, never goes", async () => {
  const dir = sandbox({ reels: [REEL("r16-split", { test: true }), REEL("r99-bad", { checks: { ok: false, problems: ["black frames"] } })] });
  const r = await run(dir, "bin/post.mjs", {});
  assert.equal(count(r.calls, /media_publish/), 0);
  assert.match(r.out, /nothing qualified/);
  rmSync(dir, { recursive: true });
});

await check("empty: nothing qualified on a Reel day posts no filler and alerts", async () => {
  const dir = sandbox({ reels: [] });
  const r = await run(dir, "bin/post.mjs", {});
  assert.equal(count(r.calls, /\/media/), 0);
  assert.equal(count(r.calls, /ntfy/), 1);
  rmSync(dir, { recursive: true });
});

await check("Sunday is a rest day: nothing, and no alert", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", {}, { IG_TODAY: "2026-10-04" });
  assert.equal(count(r.calls, /\/media|ntfy/), 0);
  rmSync(dir, { recursive: true });
});

await check("timeout after publish: Instagram posted it anyway, no second post", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", { publishTimesOutButPosts: true });
  assert.equal(r.code, 0, r.out);
  assert.equal(count(r.calls, /media_publish/), 1);
  assert.equal(r.ledger.at(-1).ok, true);
  assert.equal(r.ledger.at(-1).recovered, true);
  rmSync(dir, { recursive: true });
});

await check("token expired: one attempt, failure recorded, Reel stays for tomorrow", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", { tokenExpired: true });
  assert.notEqual(r.code, 0);
  assert.equal(count(r.calls, /POST \/v21\.0\/1784\/media$/), 1);
  assert.equal(r.ledger.at(-1).ok, false);
  const next = await run(dir, "bin/post.mjs", {}, { IG_TODAY: "2026-10-07" });
  assert.equal(next.ledger.at(-1).id, "r15-daytrip");
  rmSync(dir, { recursive: true });
});

await check("bad media URL: refused before Instagram is called", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", { deadMedia: true });
  assert.notEqual(r.code, 0);
  assert.equal(count(r.calls, /\/v21\.0\//), 0);
  assert.match(r.ledger.at(-1).error, /not reachable/);
  rmSync(dir, { recursive: true });
});

await check("Instagram refuses the file (incomplete upload): failure, no publish call", async () => {
  const dir = sandbox();
  const r = await run(dir, "bin/post.mjs", { containerError: true });
  assert.notEqual(r.code, 0);
  assert.equal(count(r.calls, /media_publish/), 0);
  rmSync(dir, { recursive: true });
});

await check("duplicate workers started together: exactly one post", async () => {
  const dir = sandbox();
  const [a, b] = await Promise.all([run(dir, "bin/post.mjs", { slow: true }), run(dir, "bin/post.mjs", { slow: true })]);
  const ledger = readFileSync(join(dir, "ledger.jsonl"), "utf-8").trim().split("\n").filter(Boolean);
  assert.equal(ledger.length, 1);
  assert.ok(/lock/.test(a.out + b.out), "the second worker should stop on the lock");
  rmSync(dir, { recursive: true });
});

await check("missed job: the heartbeat alerts when no feed post for 3 days", async () => {
  const old = new Date(Date.now() - 72 * 3_600_000).toISOString();
  const dir = sandbox({ state: { last_post_date: "2026-10-02", last_story_date: "2026-10-05" } });
  writeFileSync(join(dir, "ledger.jsonl"),
    JSON.stringify({ ok: true, kind: "feed", id: "x", at: old, confirmed: true }) + "\n" +
    JSON.stringify({ ok: true, kind: "story", id: "y", at: new Date().toISOString(), confirmed: true }) + "\n");
  const r = await run(dir, "bin/heartbeat.mjs", {});
  assert.notEqual(r.code, 0);
  assert.match(r.out, /no feed post for 7\d hours/);
  rmSync(dir, { recursive: true });
});

console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
