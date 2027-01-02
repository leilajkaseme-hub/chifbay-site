#!/usr/bin/env python3
"""trips.py: after each boat trip, one post on the Google profile with the film of that trip (Theo, 2 Jan 2027).

The films land in Drive, usually the day after: PUBLISH / "Jan 2, 27" / "Jan 2, 27 Afternoon" (the booking Worker makes
the folder, booking-api/trip-drive.js). For each trip folder that has a film and no post yet, this script picks the film,
cuts it for Google (30 s at most, no sound: the songs are only allowed on Instagram), has Gemini look at it, writes the
text, puts the files on the media store and leaves one JSON per post for `node gbp/post.mjs --file`.

  python3 gbp/trips.py --out DIR            at most one trip per run (--max N)
  python3 gbp/trips.py --out DIR --day 2026-12-31 --part Morning --local   try one trip, upload nothing, record nothing

Which film: the finished 20 second one first ("20 segundos"). Without it, we wait WAIT_DAYS, then take the best of the others.
Never posted: a child, even from far (checked a second time on the finished film), a skipper up close, a swimsuit as the
subject, a blurred or dark shot.
Nothing good left = no post, the reason is written in gbp/ledger.jsonl, and it is tried again only if a new film arrives.
To keep a trip off Google: put a file or a folder called "NO GOOGLE" in its folder.
"""
import argparse, base64, datetime as dt, json, os, pathlib, re, sys, tempfile, urllib.parse

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "shorts"))
import lib  # noqa: E402  (Drive, Gemini and media store helpers)

LEDGER = HERE / "ledger.jsonl"
FIRST_DAY = dt.date(2027, 1, 1)     # 31 December went out by hand
LOOK_BACK = 14                      # days
WAIT_DAYS = 3                       # how long the finished film is waited for
SETTLED = dt.timedelta(minutes=90)  # the last file is at least this old: the upload is over
MAX_LEN = 29.0                      # Google: 30 s at most
MIN_LEN = 5.0
MAX_RAW_SECONDS, MAX_RAW_BYTES = 180, 1_300_000_000
FILM = re.compile(r"\b(1[5-9]|2\d)\s*(segundos|seg|sec|s)\b|\bcurto\b|\bshort\b", re.I)
NOT_A_FILM = re.compile(r"sans musique|sem m[uú]sica|horizontal|v[ií]deo grande", re.I)   # a twin of another file, or the long film
LINKS = {
    "day": "https://chifbay.com/book-day",
    "sunset": "https://chifbay.com/sunset-cruise",
    "sunrise": "https://chifbay.com/sunrise-cruise",
    "night": "https://chifbay.com/experiences",
}
MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}


def day_of(name):
    """"Jan 2, 27" -> date, anything else -> None."""
    m = re.fullmatch(r"([A-Z][a-z]{2}) (\d{1,2}), (\d{2})", name.strip())
    try:
        return dt.date(2000 + int(m[3]), MONTHS[m[1]], int(m[2])) if m else None
    except (KeyError, ValueError):
        return None


def children(folder):
    out, page = [], ""
    while True:
        q = {"q": f"'{folder}' in parents and trashed = false", "pageSize": "200",
             "fields": "nextPageToken, files(id,name,mimeType,size,createdTime,videoMediaMetadata)",
             "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}
        if page:
            q["pageToken"] = page
        st, _, body = lib.http("https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode(q),
                               headers={"authorization": f"Bearer {lib.drive_token()}"})
        if st != 200:
            raise RuntimeError(f"Drive list {st}: {body[:200]}")
        j = json.loads(body)
        out += j.get("files", [])
        page = j.get("nextPageToken")
        if not page:
            return out


def ledger():
    rows = []
    for line in LEDGER.read_text().splitlines() if LEDGER.exists() else []:
        try:
            rows.append(json.loads(line))
        except json.JSONDecodeError:
            pass
    return rows


def record(row):
    now = dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    with LEDGER.open("a") as f:
        f.write(json.dumps({"at": now, **row}, ensure_ascii=False) + "\n")


def candidates(files, age_days):
    """The films worth looking at, best first. None = wait, the finished film may still come."""
    vids = [f for f in files if f["name"].lower().endswith(lib.VIDEO_EXT)]
    best = [f for f in vids if FILM.search(f["name"])]
    if best:
        return best + [f for f in rest_of(vids) if f not in best]
    return rest_of(vids) if age_days >= WAIT_DAYS else None


def rest_of(vids):
    def seconds(f):
        return int((f.get("videoMediaMetadata") or {}).get("durationMillis") or 0) / 1000
    ok = [f for f in vids if MIN_LEN <= seconds(f) <= MAX_RAW_SECONDS and int(f.get("size") or 0) <= MAX_RAW_BYTES
          and not NOT_A_FILM.search(f["name"])]
    # an edited film (up to a minute) before a long raw clip
    return sorted(ok, key=lambda f: (seconds(f) > 60, -seconds(f)))


PROMPT = """You are checking a video from a small private boat trip in Madeira (Chifbay, leaving Marina do Funchal) before it
goes on the company's public Google Maps profile, and writing the short post that goes with it.
Trip: {when}. Video length: {dur:.1f} s. The video has no sound.

1. "windows": the parts to publish, as [start, end] in seconds, in order, 1.5 s each at least, {max:.0f} s in total at most.
   KEEP the life on board: adults laughing, eating, raising a glass, posing, taking photos, diving, jumping, swimming, the food,
   the boat, the cliffs, the sea. Adults who can be recognised are fine, a guest holding a phone is fine. Keep as much as you
   can: if nothing below applies, give one window for the whole video.
   LEAVE OUT only the seconds with: any child or teenager, even from far, from behind or in
   the water (if you are not sure of the age, leave it out); a skipper or crew member as the subject, up close
   (small or behind the guests is fine); a body in a swimsuit as the subject, close or from behind (a dive, a jump or a swim is
   fine); someone unwell or in an embarrassing position; readable private data (a message, a document); a blurred, very dark or
   black shot.
2. "still": one second inside those windows that makes the best single photo (sharp, bright, tells what the trip is),
   with no title, logo or web address written over the picture.
   "focus_y": where its subject is, from 0 (top) to 1 (bottom).
3. "kind": "day", "sunset", "sunrise" or "night", from the light you see.
4. "seen": 2 to 5 things really visible in those windows, a few words each.
5. "text": the post, in English, 200 to 480 characters, 2 short paragraphs.
   - First paragraph: what happened on this trip, only things you can SEE in the windows. Say the day simply ("{spoken}").
   - Second paragraph: one useful fact for someone choosing a trip, taken ONLY from the facts below, a different one from the
     recent posts.
   - Voice: "we", warm, plain, short sentences, like a small local crew. No hype, no "unforgettable", no "imagine", no question
     as a first line, no hashtag, no emoji, no price, no phone number, no web address, no long dash, no exclamation mark.
   - Never describe or name the guests (no age, origin, look). "Our guests" is enough. Never these words: child, kids, family,
     couple, honeymoon, birthday, teenager, baby.
   - Never promise wildlife or weather. Do not give the make or model of the boat: "our boat".
6. "why": if no window can be kept, the reason in a few words, else "".

Facts:
{facts}

Recent posts, do not repeat their openings or their fact:
{recent}

Answer with one JSON object with exactly these keys: windows, still, focus_y, kind, seen, text, why."""

BAD_TEXT = [
    (re.compile(r"[—–]"), "a long dash"), (re.compile(r"#\w"), "a hashtag"), (re.compile(r"https?:|www\.|\.com\b", re.I), "a web address"),
    (re.compile(r"[€$£]|\beuros?\b|\bEUR\b|\d+\s*%", re.I), "a price"), (re.compile(r"\+?\d[\d\s().-]{7,}\d"), "a phone number"), (re.compile(r"!"), "an exclamation mark"),
    (re.compile(r"\b(unforgettable|imagine|hidden gem|breathtaking|magical|paradise|guarantee\w*|cheapest|unlimited|nestled|boasts?)\b", re.I), "a forbidden word"),
    (re.compile(r"\b(child|children|kids?|family|families|couple|honeymoon\w*|birthday|teenagers?|toddler|baby)\b", re.I), "words about who the guests are"),
    (re.compile(r"\b([6-9]|[1-9]\d)\s+(guests|people)\b", re.I), "more than 5 guests"),
    (re.compile(r"\bkarnic\b|\bR8S\b", re.I), "the model of the boat"),
]


def text_fault(text, recent):
    t = (text or "").strip()
    if not 120 <= len(t) <= 700:
        return f"{len(t)} characters"
    for rx, what in BAD_TEXT:
        m = rx.search(t)
        if m:
            return f"{what} (« {m[0].strip()} »)"
    start = t[:40].lower()
    return "the same opening as an older post" if any(r[:40].lower() == start for r in recent) else ""


def good_windows(raw, dur):
    """Clean [start, end] list inside the video, MAX_LEN in total. [] when less than MIN_LEN is left."""
    out, last, total = [], 0.0, 0.0
    for w in raw if isinstance(raw, list) else []:
        try:
            a, b = max(last, float(w[0])), min(dur, float(w[1]))
        except (TypeError, ValueError, IndexError):
            continue
        b = min(b, a + MAX_LEN - total)
        if b - a >= 1.5:
            out.append((round(a, 2), round(b, 2)))
            last, total = b, total + b - a
    return out if total >= MIN_LEN else []


def look(film, when, spoken, recent, tmp):
    """Gemini's verdict on a small silent copy of the film, or None when the film cannot be used (with the reason)."""
    info = lib.probe_drive(film["id"])
    small = tmp / "small.mp4"
    lib.run(["ffmpeg", "-v", "error", "-y", *lib.drive_input(film["id"]), "-t", str(MAX_RAW_SECONDS), "-an", "-map_metadata", "-1",
             "-vf", "fps=6,scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", str(small)])
    facts = lib.read_json(HERE.parent / "ig-auto" / "brand.json", {})["facts"]
    facts = {k: v for k, v in facts.items() if k != "never_say"}
    prompt = PROMPT.format(when=when, spoken=spoken, dur=info["dur"], max=MAX_LEN, facts=json.dumps(facts, ensure_ascii=False, indent=1),
                           recent="\n".join("- " + r for r in recent[:12]) or "- none")
    video = {"inline_data": {"mime_type": "video/mp4", "data": base64.b64encode(small.read_bytes()).decode()}}
    v, model = lib.gemini([video, {"text": prompt}])
    v = v[0] if isinstance(v, list) and v else v
    if not isinstance(v, dict):
        raise lib.Busy("Gemini gave no usable answer")
    wins = good_windows(v.get("windows"), info["dur"])
    if not wins:
        return None, str(v.get("why") or "no part of it can be published")[:200], info
    for _ in range(3):
        fault = text_fault(v.get("text"), recent)
        if not fault:
            return {**v, "windows": wins, "model": model}, "", info
        lib.log(f"  text refused: {fault}")        # only the words are written again, the film is not sent a second time
        w, _m = lib.gemini([{"text": f"{prompt}\n\nYou already watched the video. Seen: {v.get('seen')}. Your text was refused: {fault}.\n"
                                     f"Your text:\n{v.get('text')}\n\nWrite it again without that. Answer with one JSON object with the key text only."}])
        v["text"] = (w[0] if isinstance(w, list) and w else w).get("text") if isinstance(w, (dict, list)) else ""
    return None, "no good text after 3 tries", info


def child_in(mp4, tmp):
    """A second, separate look at the finished film: is there a child anywhere? Yes or not sure = the film is not posted."""
    small = tmp / "check.mp4"
    lib.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-an", "-vf", "fps=4,scale='if(gt(iw,ih),960,-2)':'if(gt(iw,ih),-2,960)'",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", str(small)])
    a, _ = lib.gemini([{"inline_data": {"mime_type": "video/mp4", "data": base64.b64encode(small.read_bytes()).decode()}},
                       {"text": "Look at every person in this video, also the small ones far away, on a paddle board or in the water. Is any of them a child or "
                                "a teenager, or could be one? Answer with one JSON object: {\"child\": true or false, \"where\": \"second and place, or empty\"}. "
                                "When you are not sure, answer true."}], temperature=0.1)
    a = a[0] if isinstance(a, list) and a else a
    return "" if isinstance(a, dict) and a.get("child") is False else f"a child in the film ({(a or {}).get('where') if isinstance(a, dict) else a})"


def cut(film, v, info, tmp):
    """The film for Google (1080 p, no sound, no metadata) and its still picture (4:3 or square)."""
    w, h = (1920, 1080) if info["w"] > info["h"] else (1080, 1920)
    fit = f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1,fps=30,format=yuv420p"
    args, chain = ["ffmpeg", "-v", "error", "-y"], ""
    for i, (a, b) in enumerate(v["windows"]):
        args += ["-ss", str(a), "-t", str(round(b - a, 2)), *lib.drive_input(film["id"])]
        chain += f"[{i}:v]{fit},setpts=PTS-STARTPTS[v{i}];"
    chain += "".join(f"[v{i}]" for i in range(len(v["windows"]))) + f"concat=n={len(v['windows'])}:v=1[v]"
    total = sum(b - a for a, b in v["windows"])
    rate = min(9000, int(20 * 8 * 1024 / total))       # kbit/s: the media store takes 25 MB
    out, still = tmp / "film.mp4", tmp / "still.jpg"
    lib.run([*args, "-filter_complex", chain, "-map", "[v]", "-an", "-map_metadata", "-1", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
             "-maxrate", f"{rate}k", "-bufsize", f"{rate * 2}k", "-profile:v", "high", "-movflags", "+faststart", str(out)])
    try:
        at = float(v.get("still"))
    except (TypeError, ValueError):
        at = -1.0
    if not any(a <= at <= b - 0.1 for a, b in v["windows"]):
        at = sum(v["windows"][0]) / 2
    try:
        fy = min(1.0, max(0.0, float(v.get("focus_y"))))
    except (TypeError, ValueError):
        fy = 0.5
    side = "crop=ih*4/3:ih" if w > h else f"crop=iw:iw:0:'min(max(ih*{fy:.3f}-iw/2,0),ih-iw)'"
    lib.run(["ffmpeg", "-v", "error", "-y", "-ss", str(round(at, 2)), *lib.drive_input(film["id"]), "-frames:v", "1", "-map_metadata", "-1",
             "-vf", f"{side},scale='min(1600,iw)':-2:flags=lanczos", "-q:v", "2", str(still)])
    return out, still, round(total, 1)


def spoken_day(day, part):
    return f"{day.strftime('%A')} {'night' if part == 'Night' else part.lower()}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--max", type=int, default=1)
    ap.add_argument("--day")
    ap.add_argument("--part")
    ap.add_argument("--local", action="store_true")
    a = ap.parse_args()
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    now, today = dt.datetime.now(dt.timezone.utc), dt.datetime.now(dt.timezone.utc).date()
    log = ledger()
    done = {e["outing"] for e in log if e.get("outing") and e.get("ok")}
    said_no = {e["outing"]: e["at"] for e in log if e.get("outing") and e.get("kind") == "outing" and not e.get("ok")}
    recent = [e["summary"] for e in reversed(log) if e.get("kind") == "post" and e.get("ok") and e.get("summary")][:20]

    only = dt.date.fromisoformat(a.day) if a.day else None
    days = []
    for f in children(os.environ["DRIVE_PUBLISH_FOLDER_ID"]):
        d = day_of(f["name"]) if f["mimeType"].endswith(".folder") else None
        if d and (d == only if only else FIRST_DAY <= d <= today and (today - d).days <= LOOK_BACK):
            days.append((d, f))
    made = 0
    for d, folder in sorted(days, key=lambda x: x[0]):
        for trip in sorted(children(folder["id"]), key=lambda f: f["name"]):
            m = re.fullmatch(re.escape(folder["name"]) + r" (Morning|Afternoon|Night)( \d\dh\d\d)?", trip["name"])
            if not m or not trip["mimeType"].endswith(".folder") or (a.part and m[1] != a.part) or made >= a.max:
                continue
            outing, part = trip["name"], m[1]
            if outing in done and not a.local:
                continue
            files = children(trip["id"])
            if any(re.match(r"no google", f["name"], re.I) for f in files):
                lib.log(f"{outing}: NO GOOGLE, left alone")
                continue
            films = candidates(files, (today - d).days)
            if not films:
                lib.log(f"{outing}: {'no film yet' if films == [] else 'waiting for the finished film'} ({len(files)} files)")
                continue
            newest = max(dt.datetime.fromisoformat(f["createdTime"].replace("Z", "+00:00")) for f in files)
            if not a.local and now - newest < SETTLED:
                lib.log(f"{outing}: files still arriving")
                continue
            if not a.local and outing in said_no and dt.datetime.fromisoformat(said_no[outing].replace("Z", "+00:00")) > newest:
                lib.log(f"{outing}: already refused, nothing new since")
                continue
            reasons = []
            with tempfile.TemporaryDirectory() as t:
                tmp = pathlib.Path(t)
                for film in films[:3]:
                    lib.log(f"{outing}: looking at {film['name']}")
                    v, why, info = look(film, f"{outing}", spoken_day(d, part), recent, tmp)
                    if not v:
                        reasons.append(f"{film['name']}: {why}")
                        lib.log(f"  not used: {why}")
                        continue
                    mp4, jpg, secs = cut(film, v, info, tmp)
                    child = child_in(mp4, tmp)
                    if child:
                        reasons.append(f"{film['name']}: {child}")
                        lib.log(f"  not used: {child}")
                        continue
                    slug = f"gbp-{d:%y%m%d}-{part.lower()}{(m[2] or '').strip()}"
                    post = {"outing": outing, "summary": v["text"].strip(), "url": LINKS.get(v.get("kind"), LINKS["night"]), "action": "BOOK"}
                    if a.local:
                        (out / f"{slug}.mp4").write_bytes(mp4.read_bytes())
                        (out / f"{slug}.jpg").write_bytes(jpg.read_bytes())
                        post.update(video=f"{slug}.mp4", photo=f"{slug}.jpg")
                    else:
                        post.update(video=lib.media_put(f"{slug}.mp4?days=10", mp4, "video/mp4").split("?")[0],
                                    photo=lib.media_put(f"{slug}.jpg?days=10", jpg, "image/jpeg").split("?")[0])
                    lib.write_json(out / f"{slug}.json", post)
                    lib.log(f"  ready: {secs} s of {film['name']}, windows {v['windows']}, {v.get('kind')}, seen {v.get('seen')}, {v['model']}\n  {post['summary']}")
                    made += 1
                    break
                else:
                    lib.log(f"::warning::{outing}: no Google post, {'; '.join(reasons)}")
                    if not a.local:
                        record({"kind": "outing", "ok": False, "outing": outing, "why": "; ".join(reasons)[:500]})
    lib.log(f"{made} post(s) ready")


if __name__ == "__main__":
    try:
        main()
    except (lib.QuotaGone, lib.Busy) as e:
        lib.log(f"::warning::{e}: the next run tries again")
