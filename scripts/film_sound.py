#!/usr/bin/env python3
"""The sound for a film: rain, a small tune, the narration on the frames the film cued it, and the Steam Clock's
Westminster chime when it goes up. All made here but the voice.

uv run --with numpy scripts/film_sound.py <trailer|letsplay> <cues.json> <frames> <out.wav>
uv run --with numpy scripts/film_sound.py whistle      writes scripts/voice/whistle.mp3 for the live playthrough"""
import json, subprocess, sys, wave
from pathlib import Path
import numpy as np

RATE, FPS = 44100, 24
voices = Path(__file__).parent / "voice"
audio = Path(__file__).resolve().parent.parent / "web" / "audio"
rng = np.random.default_rng(1886)


def put(track, at, clip):
    a = int(at * RATE)
    if a < len(track):
        clip = clip[: len(track) - a]
        track[a: a + len(clip)] += clip


def tone(freq, secs, harmonics, decay, attack=.004):
    t = np.arange(int(secs * RATE)) / RATE
    wave_ = sum(v * np.sin(2 * np.pi * freq * k * t) for k, v in enumerate(harmonics, 1))
    return wave_ * np.exp(-t * decay) * np.minimum(1, t / attack)


def rain(n):
    spectrum = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / RATE)
    spectrum *= (f / (f + 700)) ** 2 / (1 + (f / 4500) ** 2)
    out = np.fft.irfft(spectrum, n)
    return out / np.sqrt((out ** 2).mean()) * .011


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)


def music(n, cues):
    """The game's own soundtrack, looped, changing with day and night as it does in play."""
    loops = {k: np.resize(decode(audio / f"music_{k}.mp3"), n) for k in ("day", "night")}
    marks = [(int(c["frame"] / FPS * RATE), c["id"]) for c in cues if c["id"] in loops] or [(0, "day")]
    at_night = np.zeros(n)
    for at, name in marks:
        at_night[min(at, n):] = name == "night"
    at_night[:marks[0][0]] = marks[0][1] == "night"
    k = RATE                                             # a second to cross from one to the other
    pad = np.pad(at_night[::100], (k // 200, k // 200), "edge")
    mix = np.repeat(np.convolve(pad, np.ones(k // 100) / (k // 100), "valid"), 100)
    mix = np.pad(mix, (0, max(0, n - len(mix))), "edge")[:n]
    return loops["day"] * (1 - mix) + loops["night"] * mix


def effects(n, cues):
    out, last, clips = np.zeros(n), {}, {}
    for c in cues:
        if not c["id"].startswith("sfx:") or c["id"] == "sfx:win":   # the whistle is its own cue
            continue
        name, at = c["id"][4:], c["frame"] / FPS
        if at - last.get(name, -9) < (.6 if name in ("brick", "food") else .08):
            continue
        last[name] = at
        clips.setdefault(name, decode(audio / f"{name}.mp3"))
        put(out, at, clips[name] * (.14 if name in ("brick", "food") else .3))
    return out


def chime():
    """The first two bars of the Westminster Quarters, on a steam whistle."""
    b3, e4, fs4, gs4 = 246.94, 329.63, 369.99, 415.30
    out, at = np.zeros(int(6.4 * RATE)), 0.0
    for i, f in enumerate((gs4, fs4, e4, b3, e4, gs4, fs4, b3)):
        secs = 1.5 if i in (3, 7) else .52
        t = np.arange(int(secs * RATE)) / RATE
        phase = 2 * np.pi * f * (t + .0006 * np.sin(2 * np.pi * 5.2 * t))
        pipe = np.sin(phase) + .45 * np.sin(2 * phase) + .2 * np.sin(3 * phase)
        breath = np.convolve(rng.standard_normal(len(t)), np.ones(9) / 9, "same") * .5
        put(out, at, (pipe + breath) * np.minimum(1, t / .07) * np.minimum(1, (secs - t) / .16) * .16)
        at += secs - .06 + (.25 if i == 3 else 0)
    echo = out.copy()
    put(echo, .19, out * .28)
    return echo


def clip(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"], capture_output=True, check=True).stdout
    out = np.frombuffer(raw, np.float32).astype(float)
    loud = out[np.abs(out) > .01]
    return out * (.11 / np.sqrt((loud ** 2).mean()))


def save(path, track):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(RATE)
        w.writeframes((np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())


if sys.argv[1] == "whistle":
    save("/tmp/gastown-whistle.wav", chime())
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "/tmp/gastown-whistle.wav", "-b:a", "128k", voices / "whistle.mp3"], check=True)
    sys.exit()

name, cues, frames, out = sys.argv[1], json.loads(Path(sys.argv[2]).read_text()), int(sys.argv[3]), sys.argv[4]
n = int(frames / FPS * RATE)
voice, extra = np.zeros(n), np.zeros(n)
for cue in cues:
    if cue["id"] in ("night", "day") or cue["id"].startswith("sfx:"):
        continue
    if cue["id"] == "whistle":
        put(extra, cue["frame"] / FPS, chime())
    else:
        put(voice, cue["frame"] / FPS, clip(voices / f"{cue['id']}.mp3"))
# the bed steps back while someone is talking or the clock is whistling
busy = (np.abs(voice) > .01) | (np.abs(extra) > .02)
window = int(.5 * RATE)
near = np.convolve(busy[::100].astype(float), np.ones(window // 100) / (window // 100), "same")
duck = 1 - .6 * np.minimum(1, np.repeat(near * 4, 100)[:n])
bed = rain(n) + music(n, cues) * (.34 if name == "trailer" else .13)
track = bed * duck + effects(n, cues) * (.5 + .5 * duck) + voice + extra
track *= np.minimum(1, (n - np.arange(n)) / (1.6 * RATE))
save(out, track * min(1, .92 / np.abs(track).max()))
print(f"sound: {n / RATE:.1f}s, {len(cues)} cues")
