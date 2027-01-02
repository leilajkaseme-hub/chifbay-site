"""python3 gbp/test_trips.py : the rules of trips.py that need no network."""
import datetime as dt, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import trips as t

film = lambda name, s=20, mb=100: {"name": name, "size": str(mb * 10**6), "videoMediaMetadata": {"durationMillis": str(s * 1000)}}
names = lambda r: None if r is None else [f["name"] for f in r]
n = 0
def eq(got, want, what):
    global n
    n += 1
    assert got == want, f"{what}: {got!r}, wanted {want!r}"

eq(t.day_of("Jan 2, 27"), dt.date(2027, 1, 2), "day folder")
eq(t.day_of("Jan 2, 27 Afternoon"), None, "trip folder is not a day")
eq(t.day_of("Feb 30, 27"), None, "no such day")
eq(t.day_of("Album pictures"), None, "other folder")
morning = [film("Manhã - vídeo grande 4K.mp4", 110, 935), film("Manhã - 20 segundos 4K.mp4"), film("sortie-matin-v2.mp4", 30, 24)]
eq(names(t.candidates(morning, 0))[0], "Manhã - 20 segundos 4K.mp4", "the finished film first")
eq("Manhã - vídeo grande 4K.mp4" in names(t.candidates(morning, 0)), False, "never the long film")
raw = [film("IMG_1471.MOV", 12), film("IMG_1466.MOV", 1), film("DJI_0001_D.MP4", 170, 1100), film("DJI_0002_D.MP4", 170, 2000)]
eq(t.candidates(raw, 1), None, "raw clips: wait for the finished film")
eq(names(t.candidates(raw, 3)), ["IMG_1471.MOV", "DJI_0001_D.MP4"], "then the clips that are long enough and not too big")
eq(t.candidates([{"name": "VID_00_261.insv", "size": "9"}], 5), [], "360 files are not films")
eq(t.good_windows([[0, 20]], 20.0), [(0.0, 20.0)], "whole film")
eq(t.good_windows([[0, 50]], 60.0), [(0.0, 29.0)], "29 s at most")
eq(t.good_windows([[0, 3], [2, 4], [10, 10.5]], 20.0), [], "under 5 s in all")
eq(t.good_windows([[0, 4], [3, 9]], 20.0), [(0.0, 4.0), (4.0, 9.0)], "no second twice")
eq(t.good_windows([["a", 3], None, [5]], 20.0), [], "broken answer")
ok = "Saturday swim below the cliffs."
eq(t.text_fault(ok, []), "", "good text")
for bad, why in [("Only €400. ", "a price"), ("Call +351 912 345 678. ", "a phone number"), ("So good! ", "an exclamation mark"), ("Sea — sky. ", "a long dash"),
                 ("A family of four. ", "words about who the guests are"), ("See chifbay.com. ", "a web address"), ("Up to 8 guests. ", "more than 5 guests"), ("#madeira ", "a hashtag"), ("On our Karnic R8S. ", "the model of the boat")]:
    eq(t.text_fault(bad + ok, []).split(" («")[0], why, bad)
eq(t.text_fault(ok, [ok]), "the same caption as an older post", "repeated caption")
eq(t.text_fault(ok * 4, []), "124 characters", "one short line only")
eq(t.text_fault("Madeira, 00:00.", []), "", "his own style")
eq(t.spoken_day(dt.date(2027, 1, 2), "Afternoon"), "Saturday afternoon", "spoken day")
print(f"{n} checks ok")
