#!/usr/bin/env python3
"""Records scripts/voice/script.json for the let's play through Turing's voice (ElevenLabs). Lines that share a take are said in one go, which
sounds far more like a person than a line at a time, then cut apart at the pauses and checked word for word by listening back.
Takes whose words have not changed are kept. uv run --with numpy scripts/voice/voice.py [take ...]"""
import difflib, hashlib, json, re, subprocess, sys, tempfile, time, urllib.error, urllib.request
from itertools import combinations
from pathlib import Path
import numpy as np

here, RATE = Path(__file__).parent, 44100
TEMPO = 1.14   # a streamer talks fast
SITE = "https://turing.jaybulb.com/api/"
script = json.loads((here / "script.json").read_text())
only = [int(x) for x in sys.argv[1:]]


def ask(what, data, kind):
    call = urllib.request.Request(SITE + what, method="POST", data=data, headers={"content-type": kind, "user-agent": "gastown-film"})
    for _ in range(14):
        try:
            return urllib.request.urlopen(call, timeout=90).read()
        except urllib.error.HTTPError as e:
            why = e.read().decode()[:80]
            if e.code != 429 or "today" in why:
                sys.exit(f"{what}: {e.code} {why}")
            time.sleep(15)
    sys.exit(f"{what}: still told to wait")


def run(*args, feed=None):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=feed, capture_output=True, check=True).stdout


NUMBERS = {"1": "one", "2": "two", "3": "three", "5": "five", "8": "eight", "9": "nine", "10": "ten", "300": "threehundred"}


def plain(s):
    s = re.sub(r"\[[^\]]*\]", "", s).lower().replace("three hundred", "300").replace("going to", "gonna").replace("eight thousand", "8000").replace("one thousand", "1000").replace("five thousand six hundred", "5600")
    return [NUMBERS.get(w, w) for w in re.sub(r"[^a-z0-9 ]", "", s.replace("-", " ")).split() if w not in ("um", "uh", "oh")]


def alike(clip, words):
    pcm = run("-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-f", "s16le", "-ar", "16000", "-ac", "1", "-", feed=clip.tobytes())
    heard = ask("stt", pcm[:479998], "application/octet-stream").decode()
    return difflib.SequenceMatcher(None, plain(words), plain(heard)).ratio(), heard


def cut(sound, lines):
    """Where to part the take: the set of pauses that best fits how long each line should be, long pauses first."""
    hop = RATE // 100
    loud = np.sqrt((sound[: len(sound) // hop * hop].reshape(-1, hop) ** 2).mean(1))
    quiet, gaps, start = loud < max(.006, loud.max() * .03), [], None
    for i, q in enumerate(np.append(quiet, False)):
        if q and start is None:
            start = i
        if not q and start is not None:
            if i - start >= 22 and start > 30:
                gaps.append((start, i))
            start = None
    size = np.array([len(re.sub(r"\[[^\]]*\]", "", x["say"])) + 8 for x in lines], float)
    share = size / size.sum() * len(loud)

    def cost(pauses):
        ends = [0] + [x for p in pauses for x in p] + [len(loud)]
        spoken = np.array([ends[i + 1] - ends[i] for i in range(0, len(ends), 2)], float)
        # A sigh on its own is not a line: every piece must be about as long as its words
        return np.abs(np.log(np.maximum(spoken, 1) / share)).sum() * 3 - sum(min(b - a, 150) for a, b in pauses) / 100

    best = min(combinations(gaps, len(lines) - 1), key=cost)
    edges = [0] + [x for a, b in best for x in (min(a + 18, b), max(b - 8, a))] + [len(loud)]
    return [sound[edges[i] * hop: edges[i + 1] * hop] for i in range(0, len(edges), 2)]


bad = 0
for take in sorted({x["take"] for x in script}):
    lines = [x for x in script if x["take"] == take]
    words = " [long pause]\n\n".join(x["say"] for x in lines)
    assert len(words) <= 600, (take, len(words))
    mark, note = hashlib.sha256(words.encode()).hexdigest()[:12], here / f"take{take}.txt"
    if only and take not in only or not only and note.exists() and note.read_text() == mark:
        continue
    raw = Path(tempfile.gettempdir()) / f"gastown-take-{mark}.mp3"  # kept, so a bad cut never needs a second recording
    if not raw.exists():
        raw.parent.mkdir(exist_ok=True)
        raw.write_bytes(ask("speak", json.dumps({"text": words, "format": "mp3"}).encode(), "application/json"))
    mp3 = raw.read_bytes()
    sound = np.frombuffer(run("-i", "-", "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-", feed=mp3), np.float32)
    ok = True
    for line, clip in zip(lines, cut(sound, lines)):
        run("-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-filter:a", f"atempo={TEMPO}", "-b:a", "192k", here / f"{line['id']}.mp3", feed=clip.tobytes())
        score, heard = alike(clip, line["say"])
        ok &= score > .85
        print(f"{'ok ' if score > .85 else 'BAD'} {score:.2f} {line['id']} {len(clip) / RATE:.1f}s: {heard}", flush=True)
    if ok:
        note.write_text(mark)
    bad += not ok
def seconds(f):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, check=True).stdout)


# web/js/film.js holds each shot until its line is said and writes it under the picture, so it needs both.
(here.parent.parent / "web" / "js" / "film-voice.json").write_text(json.dumps(
    {x["id"]: {"s": round(seconds(here / f"{x['id']}.mp3"), 2), "text": re.sub(r"\[[^\]]*\]\s*", "", x["say"])} for x in script}, indent=1) + "\n")
print("VOICE DONE" if not bad else f"{bad} takes need another go", flush=True)
