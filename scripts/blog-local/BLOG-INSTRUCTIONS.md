# Task: generate and publish ONE new Chifbay Journal blog post, then stop.

You are running autonomously inside the `chifbay-site` repository (current directory).
Do everything below by yourself, commit, push, then output a one-line summary and stop.
Do NOT ask questions. Create exactly ONE post.

## Context
Chifbay = premium PRIVATE BOAT CHARTERS from Marina do Funchal, Madeira (Portugal):
the whole boat is yours (up to 5 guests). TWO packs only — there is no full-day trip:
- **Day Trip** (`hidden-coves-half-day.html`), departures 10:00 and 14:00, back at 12:30 or 16:30
  on the 2h30 and 13:00 or 17:00 on the 3h (never write it as one 10:00 to 13:00 window):
  Câmara de Lobos → Cabo Girão + drone → Fajã dos Padres (swim, jump in, paddle) →
  Ribeira Brava (swim) → fast run back to Funchal. 2h30 €500, or 3h €600 continuing 30
  minutes further west to Ponta do Sol. Drinks and food aboard.
- **Sunset Trip** (`sunset-cruise.html`), leaves 1 h 30 to 2 h before that day's sunset, rounded down
  to the quarter hour, so the light is right all year (about 16:30 in December, 19:45 in June;
  never give it one fixed time): same coast, no swimming (the
  water is too cold that late). 2h €400 turning at Cabo Girão, or 2h30 €500 turning at
  Ribeira Brava. Drinks and food aboard.
- On EVERY trip, included: an Insta360 360° video, drone footage from above (weather
  allowing) and high quality photos taken with a real camera. Food on board on both trips.
Never invent trips, durations or prices outside this list. The blog ("Journal") posts
are in `/posts/` and are written in English.

## Steps
1. Run `date +%F` to get today's date (YYYY-MM-DD).
2. Read `posts/posts.json` — note the recent titles and categories so you do NOT repeat a topic.
3. Top picture: ONLY a real photo, never an AI picture (Theo, 28 Dec 2026: "all images that look ai have to be changed").
   Use our own photos in `assets/real/` (the file names say what they show), not one of the 2 most recent posts.
   A place, a dish or an animal we have no photo of: a real one from Wikimedia Commons, with the author and the
   licence after the read time, like the other stories (`class="pcred"`).
4. Choose a topic that brings customers, not only readers (Theo, 23 Dec 2026). Blog posts on food, plants and
   history brought 95% of the Google clicks and about 1% of those readers opened a booking page. Out of every
   5 posts: 2 honest comparisons (A or B, for someone about to choose), 1 "best X in Y" (a real shortlist with
   named places), 1 local question about a place on our route or near the marina, 1 free choice from the list
   below. In a comparison, say plainly when the boat is NOT the right choice. Never make "private boat tour
   Madeira", "sunset cruise Madeira", "boat trips Madeira" or "boat rental Funchal" the main keyword: the
   sales pages own those. Put the link to the matching trip page in the first third of the article.
   In meta.json (queue) set "priority": 1 for comparisons and booking questions, 2 for the coast, the sea and
   the boat, 3 for the rest: the publisher takes the lowest number first.
   For the free choice, use a category you have NOT used recently:
   - **Top 10** (ranked list: things to do / viewpoints / beaches / hidden gems / restaurants)
   - **Guide** (best time to visit, getting around, weather, what to pack, neighbourhoods)
   - **What's On** (Madeira news / events / seasonal — **use the WebSearch tool** for current facts)
   - **Experience** (sea caves, Cabo Girão, dolphins & whales, sunset at sea, snorkeling)
   - **Food & Drink** (poncha, espetada, Madeira wine, seafood, markets)
   - **Nature** (levadas, Pico do Arieiro, natural pools, north coast, Laurisilva)
   Never write a general sunset cruise guide ("best time", "what to expect"): `sunset-cruise.html` is that
   page, and a post on the same search competes with it in Google. A narrow sunset question is fine if it
   links to `/sunset-cruise` in its first paragraph.
5. If the topic is news/seasonal/"what's on", **use WebSearch** to ground claims in current facts.
6. Write a PREMIUM, genuinely useful article (~800–1100 words) optimised for **SEO + AI search**:
   a keyword-led title; H2 headings phrased as the real questions people ask; a direct factual
   answer in the first sentence under each heading; naturally weave in Chifbay once or twice with
   exactly ONE link to `/experiences`; no fluff. Also write 3–5 FAQ Q&A pairs.

## Output files
7. Create `posts/<slug>.html` by COPYING THE EXACT STRUCTURE of
   `posts/top-10-things-to-do-in-madeira.html` (same `<head>`, nav, hero, `<article>`, footer,
   and the two JSON-LD blocks: `BlogPosting` + `FAQPage`). Then replace, consistently:
   - `<title>`, meta description, canonical, og:title/description/image (all using the new slug/topic).
     The `<title>` is at most 62 characters in total, main keyword first: keep " | Chifbay" only
     if it fits (the `<h1>` and posts.json title can be longer). The meta description is 150 to
     158 characters, selling point first. No em or en dashes in either.
   - hero `background-image` + the hero image, the category badge text, the `<h1>`, the date, the
     reading-minutes, the `.lede`, and the full `<article>` body
   - both JSON-LD blocks (headline/description/image/datePublished/dateModified = today, and the FAQ)
   - Keep ALL paths exactly as in that file (`../assets/…`, `../peak.css`, `../experiences.html`, etc.)
     and keep the nav + footer identical to it (including the language switcher and the WhatsApp float).
   - `slug` = lowercase-hyphenated, no dates, ≤ 70 chars, unique vs existing posts.
8. Prepend a new object to the array in `posts/posts.json`:
   `{ "slug", "title", "category", "date" (today), "description", "heroImage", "heroAlt",
     "readingMinutes", "keywords": [6–10 phrases] }`  — keep the file valid JSON (2-space indent).
9. Add to `sitemap.xml`, immediately before `</urlset>`:
   `  <url><loc>https://chifbay.com/posts/<slug></loc><changefreq>monthly</changefreq></url>`
   (no `.html`: the canonical URL of every post is without it, and the sitemap must match).

## Publish
10. Do **NOT** commit or push. Leave the new files as they are: a later step
    commits and pushes everything together. No picture is generated.
11. Print one line: `WRITTEN: <title> (<slug>)`.

## Rules
- Exactly ONE new post. Do not modify unrelated files or other languages.
- Factual and useful — no invented prices, no fake events. If unsure about a current fact, search or omit it.
- If `git push` is rejected, run `git pull --rebase` then push again.
