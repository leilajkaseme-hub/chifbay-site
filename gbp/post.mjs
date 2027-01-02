#!/usr/bin/env node
// post.mjs: one "What's new" post on the main profile.
//
//   node gbp/post.mjs --journal      today's Journal article (scripts/gbp-draft.mjs), with a good Instagram photo;
//                                    no fresh article = the next unused trip post of gbp/trip-posts.json (each once)
//   node gbp/post.mjs --file x.json  a post written by hand or by gbp/trips.py: {summary, url, photo, action, video, outing}
//   node gbp/post.mjs --settle       the posts with a film that Google was still reading: on line, or refused = the same
//                                    post again with its photo, and the film in the gallery
//   add --dry to print it and send nothing
//
// A film in a post: Google's reference says photos only, but the API takes it (tried 2 Jan 2027). Google reads it for a
// few minutes first (state PROCESSING). 30 s at most, no song: the songs of Instagram are not allowed anywhere else.
//
// Photos: the approved Instagram posts and stories, cut for Google (gbp/ig-photos.py), never the Journal hero and never
// a raw trip photo. No long dashes (Theo's rule). One post a day at most.
// Captions: one short, simple line (Theo, 2 Jan 2027: « dont make captions like that be short and simple »). Journal = its title.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, api, ledger, record, v4, where } from "./lib.mjs";

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const SITE = join(ROOT, "..");
const today = new Date().toISOString().slice(0, 10);

// Words in the text that call for a kind of photo (the tags of gbp/ig-photos.json). First match wins.
const TOPICS = [
  [/sunset|evening|night|firework|lights|golden|sun goes down/i, "sunset"],
  [/swim|snorkel|paddle|jump|bathing|jellyfish|water is|sea cools|warmer|shark|seal/i, "swim"],
  [/\bfood|lunch|wine|poncha|drink|snack/i, "table"],
  [/cliff|cabo gir|faj[ãa]|coast|shore|C[âa]mara de Lobos/i, "cliffs"],
  [/skipper|licen[cs]e|safe|life jacket|on board/i, "crew"],
  [/couple|two people|honeymoon|romantic/i, "couple"],
  [/group|famil|kids|children|friends|hen /i, "group"],
];

// A good Instagram photo (gbp/ig-photos.json), never a raw trip photo (Theo, 16 Dec 2026). The one unused for the
// longest time goes first, and a photo that fits the text wins if it was not used in the last 20 posts.
export function igPhoto(text, log = ledger()) {
  const all = JSON.parse(readFileSync(join(ROOT, "ig-photos.json"), "utf8")).photos.map((p) => ({ url: `https://chifbay.com/${p.photo}`, tags: p.tags }));
  const uses = log.filter((e) => e.ok && (e.kind === "post" || e.kind === "post-photo")).map((e) => ({ photo: e.photo, at: e.posted ?? e.at }))
    .sort((a, b) => b.at.localeCompare(a.at)).map((e) => e.photo);
  const rest = (p) => { const i = uses.indexOf(p.url); return i < 0 ? Infinity : i; };
  const byRest = all.map((p, i) => ({ ...p, i, rest: rest(p) })).sort((a, b) => (a.rest === b.rest ? a.i - b.i : b.rest - a.rest));
  const topic = TOPICS.find(([re]) => re.test(text))?.[1];
  return (byRest.find((p) => p.rest >= 20 && p.tags.includes(topic)) ?? byRest[0]).url;
}

// Posts written for the days the Journal is silent (gbp/trip-posts.json), in order, each once.
function tripPost() {
  const used = new Set(ledger().filter((e) => e.kind === "post" && e.ok && e.trip).map((e) => e.trip));
  const f = join(ROOT, "trip-posts.json");
  if (!existsSync(f)) return null;
  return JSON.parse(readFileSync(f, "utf8")).posts.find((p) => !used.has(p.id)) ?? null;
}

const clean = (t) => t.replace(/\s*[—–]\s*/g, ", ").replace(/,\s*,/g, ",").trim();
const GALLERY = (url) => ({ mediaFormat: "VIDEO", sourceUrl: url, locationAssociation: { category: "ADDITIONAL" } });
const tagged = (u) => { const x = new URL(u); if (x.hostname.endsWith("chifbay.com") && !x.searchParams.has("utm_source")) { x.searchParams.set("utm_source", "google"); x.searchParams.set("utm_medium", "gbp_post"); } return x.href; };

/** Google said no to the film inside the post: the post goes out with its photo, the film goes to the gallery. */
async function withPhoto(at, body, film, photo, outing) {
  const out = await api("POST", v4(`${at.path}/localPosts`), { ...body, media: [{ mediaFormat: "PHOTO", sourceUrl: photo }] });
  record({ kind: "post", ok: true, name: out.name, url: out.searchUrl, photo, outing, summary: body.summary.slice(0, 120) });
  console.log(`posted with the photo: ${out.searchUrl ?? out.name}`);
  try {
    const m = await api("POST", v4(`${at.path}/media`), GALLERY(film));
    record({ kind: "media", ok: true, source: film, format: "VIDEO", outing, name: m.name, google: m.googleUrl });
    console.log("film added to the gallery");
  } catch (e) {
    record({ kind: "media", ok: false, source: film, format: "VIDEO", outing, error: e.message.slice(0, 300) });
    console.log(`film refused by the gallery: ${e.message}`);
  }
}

/** Posts with a film still being read by Google the last time we looked. */
async function settle() {
  const log = ledger();
  const known = new Set(log.filter((e) => e.kind === "post-state").map((e) => e.name));
  const open = log.filter((e) => e.kind === "post" && e.ok && e.film && !known.has(e.name));
  if (!open.length) { console.log("no film waiting"); return; }
  const at = await where();
  for (const e of open) {
    let p;
    try { p = await api("GET", v4(e.name)); } catch (err) { console.log(`${e.outing ?? e.name}: ${err.message}`); continue; }
    console.log(`${e.outing ?? e.name}: ${p.state}`);
    if (DRY || !["LIVE", "REJECTED"].includes(p.state)) continue;
    if (p.state === "REJECTED") {
      await api("DELETE", v4(e.name));
      await withPhoto(at, { languageCode: p.languageCode, topicType: p.topicType, summary: p.summary, callToAction: p.callToAction }, e.film, e.photo, e.outing);
    }
    record({ kind: "post-state", name: e.name, outing: e.outing, state: p.state });
  }
}

async function main() {
  if (args.includes("--settle")) { await settle(); return; }
  if (ledger().some((e) => e.kind === "post" && e.ok && e.at.slice(0, 10) === today) && !args.includes("--force")) {
    console.log("already posted today"); return;
  }
  let body, trip = null, hand = {};
  if (args.includes("--journal")) {
    const d = JSON.parse(execFileSync("node", [join(SITE, "scripts", "gbp-draft.mjs"), "--json"], { encoding: "utf8" }));
    if (d.summary) {
      body = { languageCode: "en", topicType: "STANDARD", summary: clean(d.article?.title ?? d.summary), callToAction: { ...d.callToAction, url: tagged(d.callToAction.url) },
               media: [{ mediaFormat: "PHOTO", sourceUrl: igPhoto(d.summary) }] };
    } else {
      const t = tripPost();
      if (!t) { console.log(`no Journal article today (${d.reason ?? "none"}) and no trip post left in gbp/trip-posts.json`); return; }
      console.log(`no Journal article today (${d.reason ?? "none"}): trip post ${t.id}`);
      trip = t.id;
      body = { languageCode: "en", topicType: "STANDARD", summary: clean(t.summary), callToAction: { actionType: "BOOK", url: tagged(t.url) },
               media: [{ mediaFormat: "PHOTO", sourceUrl: igPhoto(t.summary) }] };
    }
  } else if (args.includes("--file")) {
    const p = JSON.parse(readFileSync(args[args.indexOf("--file") + 1], "utf8"));
    body = { languageCode: "en", topicType: "STANDARD", summary: clean(p.summary),
             callToAction: { actionType: p.action ?? "BOOK", url: tagged(p.url ?? "https://chifbay.com/") },
             media: [p.video ? { mediaFormat: "VIDEO", sourceUrl: p.video } : { mediaFormat: "PHOTO", sourceUrl: p.photo ?? igPhoto(p.summary) }] };
    hand = { outing: p.outing, film: p.video, photo: p.photo ?? (p.video ? igPhoto(p.summary) : undefined) };
  } else { console.log("say --journal or --file"); return; }
  if (body.summary.length > 1500) body.summary = body.summary.slice(0, 1490).replace(/\s+\S*$/, "") + "…";
  console.log(JSON.stringify(body, null, 1));
  if (DRY) return;
  const at = await where();
  let out;
  try { out = await api("POST", v4(`${at.path}/localPosts`), body); } catch (e) {
    if (!hand.film) throw e;
    console.log(`no film in the post: ${e.message}`);
    await withPhoto(at, body, hand.film, hand.photo, hand.outing);
    return;
  }
  record({ kind: "post", ok: true, name: out.name, url: out.searchUrl, photo: hand.photo ?? body.media[0].sourceUrl, film: hand.film, outing: hand.outing, trip, summary: body.summary.slice(0, 120) });
  console.log(`posted: ${out.searchUrl ?? out.name}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { record({ kind: "post", ok: false, error: e.message.slice(0, 300) }); console.error(e.message); process.exit(1); });
