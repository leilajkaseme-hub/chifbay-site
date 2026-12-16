#!/usr/bin/env node
// swap-photos.mjs: put a good Instagram photo (gbp/ig-photos.json) on posts already live, text and link unchanged.
//
//   node gbp/swap-photos.mjs --dry      say which photo goes on which post
//   node gbp/swap-photos.mjs --limit 1  only the oldest one left to do (to test)
//   node gbp/swap-photos.mjs            all of them, oldest first
//
// Posts that already carry one are skipped, so it can be started again. Google allows 10 edits a minute.
import { api, ledger, record, v4, where } from "./lib.mjs";
import { igPhoto } from "./post.mjs";

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;

const at = await where();
const posts = [];
let page = "";
do {
  const r = await api("GET", v4(`${at.path}/localPosts?pageSize=100${page ? `&pageToken=${page}` : ""}`));
  posts.push(...(r.localPosts ?? []));
  page = r.nextPageToken ?? "";
} while (page);

const log = ledger();
const good = (e) => e.ok && e.photo?.includes("/social-gbp/");
const done = new Set(log.filter(good).map((e) => e.post ?? e.name));
const todo = posts.filter((p) => p.topicType === "STANDARD" && p.summary && !done.has(p.name)).sort((a, b) => a.createTime.localeCompare(b.createTime)).slice(0, limit);
let failed = 0;
for (const p of todo) {
  const entry = { kind: "post-photo", ok: true, post: p.name, posted: p.createTime, photo: igPhoto(p.summary, log) };
  console.log(`${p.createTime.slice(0, 10)}  ${entry.photo.split("/").pop()}  ${p.summary.slice(0, 70).replace(/\n/g, " ")}`);
  if (!DRY) {
    try {
      await api("PATCH", v4(`${p.name}?updateMask=media`), { media: [{ mediaFormat: "PHOTO", sourceUrl: entry.photo }] });
      record(entry);
    } catch (e) {
      failed++;
      record({ ...entry, ok: false, error: e.message.slice(0, 300) });
      console.log(`  refused: ${e.message}`);
      continue;
    }
    await new Promise((r) => setTimeout(r, 8000));
  }
  log.push(entry);
}
console.log(`${todo.length - failed} of ${posts.length} posts ${DRY ? "would change" : "changed"}, ${failed} refused`);
if (failed) process.exitCode = 1;
