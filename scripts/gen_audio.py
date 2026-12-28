#!/usr/bin/env python3
"""Gastown's soundtrack and sound effects, all made here: web/audio/*.mp3, used by the web game and both apps.

uv run --with numpy scripts/gen_audio.py"""
import subprocess, wave
from pathlib import Path
import numpy as np

RATE = 44100
out_dir = Path(__file__).resolve().parent.parent / "web" / "audio"
rng = np.random.default_rng(1886)


def hz(semis):  # semitones from the A above middle C
    return 440 * 2 ** (semis / 12)


def t_(secs):
    return np.arange(int(secs * RATE)) / RATE


def tone(f, secs, harmonics=(1,), decay=4.0, attack=.005, vibrato=0.0):
    t = t_(secs)
    phase = 2 * np.pi * f * (t + vibrato * np.sin(2 * np.pi * 5 * t))
    w = sum(v * np.sin(k * phase) for k, v in enumerate(harmonics, 1))
    env = np.exp(-t * decay) * np.minimum(1, t / attack) * np.minimum(1, (secs - t) / .02)
    return w * env


def noise(secs, decay, low=1.0):
    t = t_(secs)
    w = rng.standard_normal(len(t))
    k = max(1, int(low))
    return np.convolve(w, np.ones(k) / k, "same") * np.exp(-t * decay)


def put(track, at, clip, gain=1.0):
    """Adds a clip, wrapping its tail to the start, so a loop has no seam."""
    a = int(at * RATE) % len(track)
    idx = (a + np.arange(len(clip))) % len(track)
    np.add.at(track, idx, clip * gain)


def mix(*parts):
    """(start seconds, clip, gain) laid on a track just long enough."""
    n = max(int(a * RATE) + len(c) for a, c, _ in parts)
    out = np.zeros(n)
    for a, c, g in parts:
        i = int(a * RATE)
        out[i:i + len(c)] += c * g
    return out


def song(bpm, chords, melody, swing, drums, bright):
    beat = 60 / bpm
    out = np.zeros(int(len(chords) * 4 * beat * RATE))
    for bar, chord in enumerate(chords):
        start = bar * 4 * beat
        for half, note in ((0, chord[0] - 12), (2, chord[0] - 5)):   # walking bass, root then fifth
            put(out, start + half * beat, tone(hz(note - 12), beat * 1.9, (1, .35, .1), 1.8, .02), .34)
        for note in chord[1:]:                                        # soft pad under it all
            put(out, start, tone(hz(note), beat * 4, (1, .15), .25, .5, .0004), .045)
        for i, step in enumerate((0, 1, 2, 1, 3, 2, 1, 2)):           # music-box arpeggio
            at = start + (i // 2 + (swing if i % 2 else 0)) * beat
            put(out, at, tone(hz(chord[step] + 12), 1.0, (1, .3 * bright, .12 * bright), 6), .12 if i % 4 == 0 else .08)
        if drums:
            for b in range(4):
                if b in (0, 2):
                    put(out, start + b * beat, tone(62, .18, (1,), 24), .28)
                else:
                    put(out, start + b * beat, noise(.09, 45, 3), .10)
                put(out, start + (b + swing) * beat, noise(.04, 110), .035)
    for bar, beat_in, semis, beats in melody:                         # the tune, on a reedy little organ
        put(out, (bar * 4 + beat_in) * beat, tone(hz(semis), beats * beat * 1.05, (1, .5 * bright, .25 * bright, .1), 1.3, .03, .0007), .14)
    return out


def save(name, track, peak=.8, rate="112k"):
    track = track * (peak / np.abs(track).max())
    tmp = out_dir / f"{name}.wav"
    with wave.open(str(tmp), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(RATE)
        w.writeframes((np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-b:a", rate, out_dir / f"{name}.mp3"], check=True)
    tmp.unlink()
    print(f"{name}: {len(track) / RATE:.1f}s")


G, Em, C, D, Am, Bm = (-14, -14, -10, -7), (-17, -17, -14, -10), (-9, -9, -5, -2), (-7, -7, -3, 0), (-12, -12, -9, -5), (-10, -10, -7, -3)

# Day: a swinging walk in G, eight bars out and eight bars back
day_tune = [(0, 0, 2, 1.5), (0, 1.5, 5, .5), (0, 2, 10, 2), (1, 0, 9, 1), (1, 1, 5, 1), (1, 2, 2, 2),
            (2, 0, 3, 1.5), (2, 1.5, 7, .5), (2, 2, 10, 1), (2, 3, 7, 1), (3, 0, 9, 3),
            (4, 0, 10, 1), (4, 1, 9, 1), (4, 2, 5, 2), (5, 0, 7, 1.5), (5, 1.5, 5, .5), (5, 2, 2, 2),
            (6, 0, 3, 1), (6, 1, 7, 1), (6, 2, 5, 1), (6, 3, 0, 1), (7, 0, 2, 3)]
day_tune += [(b + 8, x, s + (0 if b % 4 != 3 else 3), l) for b, x, s, l in day_tune]
save("music_day", song(96, [G, Em, C, D, G, Em, Am, D] * 2, day_tune, .62, True, 1.0), .7)

# Night: slower, no drums, the lamps on
night_tune = [(1, 0, 2, 3), (3, 0, -2, 3), (5, 0, 5, 2), (5, 2, 2, 2), (7, 0, -3, 4)]
save("music_night", song(68, [Em, C, G, Bm, Am, C, G, D], night_tune, .5, False, .4), .55)

save("tap", tone(hz(12), .07, (1, .4), 60), .4)
save("order", mix((0, tone(hz(3), .11, (1, .3), 25), 1), (.07, tone(hz(10), .16, (1, .3), 18), 1)), .55)
save("brick", mix((0, noise(.07, 70, 6), 2.2), (0, tone(150, .09, (1, .5), 40), 1), (.05, noise(.05, 80, 3), .8)), .5)
save("food", mix((0, tone(hz(7), .09, (1,), 30), 1), (.05, tone(hz(14), .12, (1,), 26), .7)), .45)
save("place", mix((0, tone(90, .25, (1, .6), 16), 1), (0, noise(.14, 30, 8), 2.5), (.11, tone(hz(-2), .2, (1, .5, .2), 14), .7), (.2, tone(hz(5), .3, (1, .5, .2), 10), .7)), .7)
save("deny", mix((0, tone(hz(-14), .12, (1, .6, .4), 14), 1), (.11, tone(hz(-19), .2, (1, .6, .4), 10), 1)), .45)
save("remove", mix((0, noise(.35, 11, 12), 3), (0, tone(120, .3, (1, .4), 12), .8)), .55)
save("join", mix(*[(i * .09, tone(hz(n), .45, (1, .3, .1), 7), 1) for i, n in enumerate((-2, 2, 5, 10))]), .6)

# The win: the Westminster Quarters on a steam whistle, as the Gastown clock plays them
parts, at = [], 0.0
for i, n in enumerate((-1, -3, -5, -10, -5, -1, -3, -10)):
    secs = 1.5 if i in (3, 7) else .52
    pipe = tone(hz(n), secs, (1, .45, .2), .15, .07, .0006) + noise(secs, .15, 9) * .25
    parts.append((at, pipe * np.minimum(1, (secs - t_(secs)) / .16), 1))
    at += secs - .06 + (.25 if i == 3 else 0)
chime = mix(*parts)
save("win", mix((0, chime, 1), (.19, chime, .28)), .8)
