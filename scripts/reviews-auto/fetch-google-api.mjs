#!/usr/bin/env node
// fetch-google-api.mjs: every Google review of our own profile, from Google's own API (28 Dec 2026).
// Google Maps in a browser only showed 5 of 38 reviews, so nothing new came in after October.
// The API gives them all, with the stars left without a comment too. Those have no card on the site:
// they only count in the total (data/google-total.json).
//   node fetch-google-api.mjs     needs .credentials/chifbay-gbp-oauth.json, or the GBP_* variables
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { api, v4, where } from "../../gbp/lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "data", "google-reviews.json"), TOTAL = join(HERE, "data", "google-total.json"), PUBLIC = join(HERE, "..", "..", "reviews.json");
const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
const read = (f, d) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : d);
const key = (s = "") => s.trim().toLowerCase();

// "(Translated by Google) english (Original) original", "original (Translated by Google) english", or just the text
export function split(comment = "") {
  const c = comment.replace(/\r/g, "").trim();
  if (/\(Original\)/i.test(c)) {
    const [en, orig] = c.split(/\(Original\)/i);
    return { text: orig.trim(), translation: en.replace(/\(Translated by Google\)/i, "").trim() };
  }
  const [orig, en] = c.split(/\(Translated by Google\)/i);
  return { text: orig.trim(), translation: (en || "").trim() || null };
}

export function toReview(r, before) {
  const old = before.get(key(r.reviewer?.displayName));
  return {
    id: old?.id || "google-" + createHash("sha256").update(r.reviewId).digest("hex").slice(0, 16), source: "google", rating: STARS[r.starRating],
    author: r.reviewer?.displayName || "Google guest", country: "", countryFlag: "", date: r.createTime.slice(0, 10), ...split(r.comment),
    photos: old?.photos || [], reply: r.reviewReply?.comment ? { text: split(r.reviewReply.comment).text } : null,
  };
}

async function main() {
  const at = await where(), all = [];
  let page = "", total = 0;
  do {
    const j = await api("GET", v4(`${at.path}/reviews?pageSize=50${page ? `&pageToken=${page}` : ""}`));
    all.push(...(j.reviews ?? [])); total = j.totalReviewCount ?? total; page = j.nextPageToken ?? "";
  } while (page && all.length < 1000);
  const last = read(TOTAL, { count: 0 }).count;
  if (!all.length || all.length < last * 0.7) throw new Error(`only ${all.length} reviews back, ${last} before: nothing written`);
  const before = new Map(read(PUBLIC, { reviews: [] }).reviews.filter((r) => r.source === "google").map((r) => [key(r.author), r]));
  const list = all.map((r) => toReview(r, before)), written = list.filter((r) => r.text);
  writeFileSync(OUT, JSON.stringify(written, null, 2) + "\n");
  // how many ratings Google shows on the profile, and the average of the ones left without a comment
  const quiet = list.filter((r) => !r.text);
  writeFileSync(TOTAL, JSON.stringify({ count: total || all.length, starsOnly: quiet.length ? quiet.reduce((s, r) => s + r.rating, 0) / quiet.length : 5 }, null, 2) + "\n");
  console.log(`[google] ${total || all.length} ratings, ${written.length} with a comment`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(`[google] ${e.message}`); process.exit(1); });
