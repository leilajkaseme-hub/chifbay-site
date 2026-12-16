#!/usr/bin/env python3
"""Cut the good Instagram photos (feed-pack/ig-media, the approved calendar) to 4:3 for Google posts.

Google shows the photo of a post in a wide card and cuts tall pictures in the middle, so we choose the cut here.
Writes social-gbp/*.jpg (served by chifbay.com) and gbp/ig-photos.json (read by post.mjs). Run from the site folder:
    python3 gbp/ig-photos.py
One line = file in ig-media, centre of the cut (0 top, 1 bottom), what is on it. Left out: « New post » stories (text on
them), near-doubles, close-ups of guests in swimwear, children.
"""
import json, os
from PIL import Image

SRC, OUT = "../feed-pack/ig-media", "social-gbp"
PHOTOS = [
    ("cal-2026-12-16-post-01", .62, "boat drone group"),
    ("cal-2027-01-21-post-15", .66, "sunset boat cliffs"),
    ("cal-2026-12-31-post-09-1", .50, "table food"),
    ("cal-2027-01-24-post-03-1", .55, "swim boat coast clear"),
    ("cal-2027-01-11-story", .60, "sunset boat drone"),
    ("cal-2027-01-05-story", .45, "boat drone speed"),
    ("cal-2026-12-26-story", .56, "table food cliffs couple"),
    ("cal-2027-01-03-post-04-3", .68, "sunset boat cliffs"),
    ("cal-2027-01-07-story", .40, "boat drone swim clear"),
    ("cal-2026-12-31-post-09-4", .66, "table food coast couple"),
    ("cal-2026-12-17-story", .42, "boat drone table couple"),
    ("cal-2026-12-19-post-02-1", .72, "sunset table food group"),
    ("cal-2027-01-20-story", .60, "crew cliffs speed"),
    ("cal-2026-12-28-post-06", .68, "swim clear"),
    ("cal-2027-01-25-story", .52, "sunset crew coast"),
    ("cal-2026-12-31-post-09-2", .50, "cliffs table food"),
    ("cal-2027-01-13-story", .66, "boat drone calm"),
    ("cal-2026-12-30-story", .50, "crew"),
    ("cal-2026-12-19-post-02-3", .62, "sunset cliffs calm"),
    ("cal-2027-01-03-post-04-2", .62, "cliffs coast village"),
    ("cal-2027-01-26-story", .58, "crew table food"),
    ("cal-2027-01-01-story", .68, "sunset couple"),
    ("cal-2026-12-22-post-07-1", .62, "boat table drone"),
    ("cal-2027-01-09-post-13-2", .60, "sunset table group speed"),
    ("cal-2027-01-18-post-05-1", .36, "boat drone group"),
    ("cal-2027-01-16-story", .45, "coast table speed"),
    ("cal-2027-01-15-post-14-1", .62, "sunset boat calm"),
    ("cal-2027-01-27-post-11-4", .66, "swim cliffs boat"),
    ("cal-2027-01-22-story", .72, "couple speed calm"),
    ("cal-2026-12-25-post-10", .62, "sunset boat cliffs couple"),
    ("cal-2027-01-10-story", .62, "couple cliffs speed"),
    ("cal-2026-12-19-post-02-4", .42, "sunset cliffs calm"),
    ("cal-2027-01-27-post-11-1", .50, "group speed"),
    ("cal-2027-01-04-story", .58, "group couple"),
    ("cal-2027-01-09-post-13-1", .38, "sunset calm"),
    ("cal-2027-01-27-post-11-2", .48, "couple group speed"),
    ("cal-2027-01-03-post-04-4", .62, "sunset calm"),
]

os.makedirs(OUT, exist_ok=True)
out = []
for name, cy, tags in PHOTOS:
    im = Image.open(f"{SRC}/{name}.jpg").convert("RGB")
    w, h = im.size
    ch = round(w * 3 / 4)
    top = max(0, min(h - ch, round(h * cy - ch / 2)))
    file = f"{OUT}/{name.replace('cal-', 'ig-')}.jpg"
    im.crop((0, top, w, top + ch)).resize((1200, 900), Image.LANCZOS).save(file, quality=88, optimize=True, progressive=True)
    out.append({"photo": file, "tags": tags.split()})
json.dump({"_about": "Photos of the Google posts and gallery: the good Instagram posts and stories, cut to 4:3 (Theo, 16 Dec 2026: never the raw trip photos). Made by gbp/ig-photos.py, do not edit by hand.",
           "photos": out}, open("gbp/ig-photos.json", "w"), ensure_ascii=False, indent=1)
print(len(out), "photos,", sum(os.path.getsize(p["photo"]) for p in out) // 1024, "KB")
