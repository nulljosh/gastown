"""Gastown sprites, drawn pixel by pixel from one palette, so the whole city reads as one place.

Look: a bright blue night you can read on a phone. Chunky shapes with an ink outline, light from the top
left, brick and teal roofs, and warm lamp light that pools on the street. Every sprite is original and
generated here; nothing is traced or downloaded. Same bytes every run (seeded noise).

    uv run --with pillow python3 scripts/gen_sprites.py            # writes Resources/Assets.xcassets/*.imageset at 1x 2x 3x, and web/sprites/*.png at 2x
    uv run --with pillow python3 scripts/gen_sprites.py --sheet x.png   # also a contact sheet for review
"""
import json
import os
import random
import sys

from PIL import Image

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(HERE, "Resources", "Assets.xcassets")
WEB = os.path.join(HERE, "web", "sprites")  # the browser game draws the same sprites, 2x

P = {  # the palette; nothing outside it. Cool and bright: navy streets, brick and teal roofs, warm lamps.
    "ink": (10, 12, 28), "night": (18, 24, 52),
    "r0": (30, 38, 72), "r1": (40, 50, 92), "r2": (54, 66, 114),
    "w0": (84, 98, 146), "w1": (108, 124, 172), "w2": (136, 152, 198),
    "sea0": (24, 54, 128), "sea1": (38, 84, 170), "sea2": (92, 146, 224),
    "glow": (255, 214, 130), "amber": (255, 170, 50), "yellow": (255, 222, 90),
    "clay": (224, 112, 76), "clayD": (170, 70, 50), "clayL": (248, 166, 130),
    "blue": (61, 123, 255), "blueD": (36, 80, 200), "blueL": (134, 180, 255), "deep": (16, 44, 130),
    "green": (70, 200, 120), "greenD": (30, 132, 88), "greenL": (156, 238, 176),
    "red": (232, 64, 72), "redD": (164, 36, 56),
    "white": (240, 246, 255), "fog": (172, 186, 216), "steel": (100, 114, 152), "steelD": (64, 76, 114),
    "wood": (150, 98, 66), "woodD": (104, 64, 48), "woodL": (196, 142, 96),
    "skin": (246, 204, 166), "skinD": (206, 150, 110), "skin2": (150, 100, 72), "skin2D": (112, 70, 52),
    "hair": (40, 34, 52), "pants": (36, 46, 88),
    "brass": (214, 160, 72), "brassD": (150, 100, 48), "brassL": (250, 210, 120),
}
ROOFS = [  # dark, base, light: brick, teal, ochre, plum. One colour per city block.
    ((120, 50, 48), (156, 70, 60), (192, 98, 80)),
    ((24, 82, 92), (36, 112, 118), (66, 148, 148)),
    ((134, 92, 40), (176, 128, 56), (214, 168, 84)),
    ((82, 52, 104), (112, 74, 134), (148, 106, 170)),
]


class C:
    """A tiny pixel canvas."""

    def __init__(self, w, h, fill=None):
        self.im = Image.new("RGBA", (w, h), (0, 0, 0, 0) if fill is None else P[fill] + (255,))
        self.w, self.h = w, h
        self.rounded = True
        self.under = self.im.copy()   # what the corners fall back to

    def px(self, x, y, c, a=255):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.im.putpixel((x, y), (P[c] if isinstance(c, str) else c) + (a,))

    def rect(self, x, y, w, h, c, a=255):
        for i in range(x, x + w):
            for j in range(y, y + h):
                self.px(i, j, c, a)

    def shadow(self, cx, cy, rx, ry, a=70):
        """Soft ground shadow: an oval that fades to its edge."""
        for i in range(-rx, rx + 1):
            for j in range(-ry, ry + 1):
                d = (i / rx) ** 2 + (j / ry) ** 2
                if d <= 1:
                    self.px(cx + i, cy + j, "ink", int(a * (1 - d * 0.6)))

    def glow(self, cx, cy, r, c, a=60):
        """Light that pools: concentric alpha rings."""
        for i in range(-r, r + 1):
            for j in range(-r, r + 1):
                d = (i * i + j * j) ** 0.5
                if d <= r:
                    self.px(cx + i, cy + j, c, int(a * (1 - d / r) ** 1.5))

    def box(self, x, y, w, h, fill, light=None, shade=None, outline="ink"):
        """Fez bevel: outline, fill, light on the top-left inner edge, shade on the bottom-right.
        Boxes 6px and up get chamfered corners."""
        self.rect(x, y, w, h, outline)
        self.rect(x + 1, y + 1, w - 2, h - 2, fill)
        if light:
            self.rect(x + 1, y + 1, w - 2, 1, light)
            self.rect(x + 1, y + 1, 1, h - 2, light)
        if shade:
            self.rect(x + 1, y + h - 2, w - 2, 1, shade)
            self.rect(x + w - 2, y + 1, 1, h - 2, shade)
        if min(w, h) >= 6 and self.rounded:
            for cx, cy in ((x, y), (x + w - 1, y), (x, y + h - 1), (x + w - 1, y + h - 1)):
                self.im.putpixel((cx, cy), self.under.getpixel((cx, cy)) if self.under else (0, 0, 0, 0))

    def outline(self, c="ink"):
        """Ink every empty pixel that touches a drawn one, so a sprite reads against any ground."""
        im, edge = self.im, []
        for x in range(self.w):
            for y in range(self.h):
                if im.getpixel((x, y))[3] >= 200:
                    continue
                for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    if 0 <= x + a < self.w and 0 <= y + b < self.h and im.getpixel((x + a, y + b))[3] >= 200:
                        edge.append((x, y)); break
        for x, y in edge:
            self.px(x, y, c)
        return self

    def disc(self, cx, cy, r, c):
        for i in range(-r, r + 1):
            for j in range(-r, r + 1):
                if i * i + j * j <= r * r + r * 0.6:
                    self.px(cx + i, cy + j, c)

    def speckle(self, colors, density, seed, x=0, y=0, w=None, h=None):
        rnd = random.Random(seed)
        for i in range(x, x + (w or self.w)):
            for j in range(y, y + (h or self.h)):
                if rnd.random() < density:
                    self.px(i, j, rnd.choice(colors))


# ---- tiles (32x32) -------------------------------------------------------------------------

def tile_road():
    # Water Street pavers: brick courses, offset every other row.
    c = C(32, 32, "r1")
    for row in range(8):
        y = row * 4
        c.rect(0, y + 3, 32, 1, "r0")
        for x in range(4 if row % 2 else 0, 32, 8):
            c.rect(x, y, 1, 3, "r0")
    c.speckle(["r2"], 0.035, 1)
    return c


def tile_sidewalk():
    c = C(32, 32, "w1")
    c.speckle(["w2", "w0"], 0.05, 2)
    for k in (0, 16):
        c.rect(k, 0, 1, 32, "w0"); c.rect(0, k, 32, 1, "w0")
        c.rect(k + 1, 1, 1, 15, "w2"); c.rect(1, k + 1, 15, 1, "w2"); c.rect(17, k + 1, 15, 1, "w2")
    return c


def roof(k, detail=False):
    d, m, l = ROOFS[k]
    c = C(32, 32)
    c.rect(0, 0, 32, 32, m)
    c.speckle([l, d], 0.05, 10 + k)
    if detail:   # a rooftop unit with a lit vent, so a block is not one flat colour
        c.shadow(17, 24, 10, 3, 90)
        c.box(7, 9, 18, 13, "steel", light="fog", shade="steelD")
        for x in range(10, 22, 3):
            c.rect(x, 12, 2, 7, "steelD")
        c.px(22, 11, "amber"); c.px(22, 12, "amber")
    return c


def wall(k, lit=True):
    # The street front of a block: a strip of roof, then brick with two windows.
    d, m, l = ROOFS[k]
    c = C(32, 32)
    c.rect(0, 0, 32, 7, m); c.rect(0, 6, 32, 1, l)
    c.rect(0, 7, 32, 25, d)
    for y in range(11, 32, 4):
        c.rect(0, y, 32, 1, tuple(max(0, v - 18) for v in d))
    c.rect(0, 30, 32, 2, "ink")
    for x in (4, 19):
        c.rect(x, 12, 9, 13, "ink")
        if lit:
            c.rect(x + 1, 13, 7, 11, "glow"); c.rect(x + 1, 13, 7, 3, "yellow")
            c.rect(x + 4, 13, 1, 11, "brassD"); c.rect(x + 1, 18, 7, 1, "brassD")
        else:
            c.rect(x + 1, 13, 7, 11, "deep"); c.rect(x + 1, 13, 3, 2, "blueD")
    return c


def tile_billboard():
    c = C(32, 32, "ink")
    c.box(1, 3, 30, 26, "deep", light="blue", shade="ink")
    c.rect(5, 8, 13, 4, "yellow"); c.rect(5, 15, 20, 2, "white"); c.rect(5, 20, 9, 2, "blueL")
    c.disc(24, 10, 2, "clay")
    for x in range(3, 30, 3):
        c.px(x, 4, "yellow"); c.px(x, 27, "yellow")
    return c


def tile_subway():
    # A SkyTrain station: the elevated guideway on two concrete legs, a blue-and-white car on it.
    c = tile_sidewalk()
    c.shadow(16, 29, 13, 2, 90)
    for x in (7, 23):
        c.box(x, 17, 4, 12, "fog", light="white", shade="steel")
    c.box(1, 11, 30, 7, "fog", light="white", shade="steel")
    c.box(4, 3, 24, 9, "white", shade="fog")
    c.rect(5, 8, 22, 2, "blue")
    for x in range(7, 26, 5):
        c.box(x, 4, 4, 4, "deep", light="blueL")
    return c


def tile_sewer():
    c = tile_road()
    c.disc(16, 16, 10, "ink"); c.disc(16, 16, 9, "steel"); c.disc(16, 16, 7, "steelD")
    for k in (-4, 0, 4):
        c.rect(10, 16 + k, 13, 1, "steel"); c.rect(16 + k, 10, 1, 13, "steel")
    c.px(12, 11, "fog"); c.px(13, 10, "fog")
    return c


def tile_empty():
    # Water: Burrard Inlet and False Creek, with lit wave crests.
    c = C(32, 32, "sea0")
    c.speckle(["sea1"], 0.12, 7)
    rnd = random.Random(8)
    for _ in range(5):
        x, y = rnd.randrange(2, 24), rnd.randrange(3, 29)
        c.rect(x, y, 6, 1, "sea1"); c.rect(x + 1, y - 1, 3, 1, "sea2")
    return c


# ---- street lamps --------------------------------------------------------------------------

def lamp():  # 32x48: a Gastown three-globe post. Stands on a sidewalk tile, bottom edges together.
    c = C(32, 48)
    c.shadow(16, 45, 7, 2, 90)
    c.rect(15, 14, 2, 30, "steelD"); c.rect(15, 14, 1, 30, "steel")
    c.rect(13, 42, 6, 3, "steelD"); c.rect(9, 16, 14, 2, "steelD")
    for x, y in ((9, 12), (16, 7), (23, 12)):
        c.disc(x, y, 3, "glow"); c.px(x - 1, y - 1, "white"); c.px(x, y - 1, "white")
    return c.outline()


def light_pool():  # 128x128: warm light on the ground, in flat rings so it stays pixel art
    c = C(128, 128)
    for x in range(128):
        for y in range(128):
            d = (((x - 63.5) / 63) ** 2 + ((y - 63.5) / 63) ** 2) ** 0.5
            if d < 1:
                c.px(x, y, "amber", (22, 38, 56, 78)[min(3, int((1 - d) * 4.6))])   # four flat rings, not a blur
    return c


# ---- the crew (32x32) ----------------------------------------------------------------------

CREW = [("clay", "clayD", "clayL", "blue", "blueL", "skin", "skinD"), ("blue", "blueD", "blueL", "yellow", "white", "skin2", "skin2D"),
        ("green", "greenD", "greenL", "white", "fog", "skin", "skinD"), ("amber", "brassD", "yellow", "red", "clayL", "skin2", "skin2D")]


def person(k=0, stride=0):
    """Big head, small body, a toque with a pom. stride -1/0/1 swings the legs for the walk cycle."""
    coat, coatD, coatL, hat, hatL, skin, skinD = CREW[k]
    c = C(32, 32)
    bob = 1 if stride else 0
    for x, lift in ((11, stride < 0), (17, stride > 0)):                    # legs and boots
        c.rect(x, 24, 4, 5 - lift, "pants"); c.rect(x, 28 - lift, 5 if x > 14 else 4, 2, "hair")
    c.rect(9, 17 - bob, 14, 8, coat); c.rect(9, 17 - bob, 14, 1, coatL); c.rect(9, 18 - bob, 1, 7, coatL)   # coat
    c.rect(21, 18 - bob, 2, 7, coatD); c.rect(10, 24 - bob, 12, 1, coatD); c.rect(15, 18 - bob, 2, 6, coatD)
    c.rect(7, 18 - bob + max(stride, 0), 2, 5, coat); c.rect(23, 18 - bob - min(stride, 0), 2, 5, coatD)     # arms
    c.rect(7, 23 - bob + max(stride, 0), 2, 1, skin); c.rect(23, 23 - bob - min(stride, 0), 2, 1, skin)      # hands
    h = 3 - bob
    c.rect(8, h + 5, 16, 10, skin); c.rect(9, h + 15, 14, 1, skinD); c.rect(22, h + 7, 2, 8, skinD)           # head
    c.rect(8, h + 1, 16, 5, hat); c.rect(9, h, 14, 1, hat); c.rect(9, h + 1, 12, 1, hatL)                     # toque
    c.rect(8, h + 5, 16, 2, hatL); c.rect(14, h - 2, 4, 2, hatL)                                              # brim and pom
    c.rect(12, h + 9, 2, 3, "ink"); c.rect(18, h + 9, 2, 3, "ink"); c.px(12, h + 9, "white"); c.px(18, h + 9, "white")  # eyes
    c.px(10, h + 12, "clayL"); c.px(21, h + 12, "clayL")                                                      # cheeks
    c.outline()
    under = C(32, 32); under.shadow(16, 30, 9, 2, 110)
    under.im.alpha_composite(c.im)
    return under


# ---- buildings -----------------------------------------------------------------------------

def thief(stride=0):
    """Hunched in a ragged grey hoodie, sunken eyes, stubble. Reads as not one of yours at a glance."""
    c = C(32, 32)
    bob = 1 if stride else 0
    for x, lift in ((11, stride < 0), (18, stride > 0)):
        c.rect(x, 24, 3, 5 - lift, "hair"); c.rect(x, 28 - lift, 4, 2, "woodD")
    c.rect(9, 17 - bob, 14, 8, "steelD"); c.rect(9, 17 - bob, 14, 1, "steel")
    for x in (10, 14, 19):
        c.rect(x, 24 - bob, 2, 2, "steelD")                                                    # torn hem
    c.rect(12, 20 - bob, 3, 3, "woodD")                                                        # patch
    c.rect(6, 17 - bob + max(stride, 0), 3, 6, "steelD"); c.rect(23, 17 - bob - min(stride, 0), 3, 6, "steelD")
    c.rect(6, 23 - bob + max(stride, 0), 2, 2, "skinD"); c.rect(24, 23 - bob - min(stride, 0), 2, 2, "skinD")
    h = 5 - bob
    c.rect(8, h, 16, 14, "steelD"); c.rect(9, h - 1, 14, 1, "steelD"); c.rect(9, h, 12, 1, "steel")   # hood
    c.rect(10, h + 3, 12, 10, "skinD")                                                         # face
    c.rect(11, h + 5, 4, 3, "hair"); c.rect(17, h + 5, 4, 3, "hair"); c.px(13, h + 6, "white"); c.px(18, h + 6, "white")
    c.rect(11, h + 11, 10, 2, "woodD"); c.rect(14, h + 10, 4, 1, "ink")                        # stubble, mouth
    c.outline()
    under = C(32, 32); under.shadow(16, 30, 9, 2, 110)
    under.im.alpha_composite(c.im)
    return under


def dog():  # 32x32: a kennel with a shepherd sitting in the door
    c = C(32, 32)
    c.rect(5, 13, 22, 16, "wood"); c.rect(5, 13, 22, 1, "woodL")
    for i in range(12):
        c.rect(16 - i - 2, 2 + i, i + 2, 1, "clay"); c.rect(16, 2 + i, i + 2, 1, "clayD")
    c.rect(10, 17, 12, 12, "ink")
    c.rect(12, 19, 8, 7, "brass"); c.rect(11, 16, 3, 4, "brassD"); c.rect(18, 16, 3, 4, "brassD")   # head, ears
    c.rect(14, 23, 4, 4, "brassL"); c.rect(15, 23, 2, 2, "ink")                                    # muzzle, nose
    c.px(13, 21, "ink"); c.px(18, 21, "ink"); c.rect(13, 27, 6, 2, "red")                          # eyes, collar
    c.outline()
    under = C(32, 32); under.shadow(16, 30, 13, 2, 110)
    under.im.alpha_composite(c.im)
    return under


def shelter():  # 64x64, 2x2 tiles: a cabin with the lights on
    c = C(64, 64)
    c.rect(12, 34, 40, 24, "wood"); c.rect(12, 34, 40, 1, "woodL"); c.rect(12, 35, 1, 23, "woodL")
    for y in range(39, 58, 5):
        c.rect(13, y, 38, 1, "woodD")
    c.rect(50, 35, 2, 23, "woodD")
    for i in range(26):                                             # roof, lit on the left slope
        c.rect(32 - i, 10 + i, i, 1, "clayL" if i % 5 == 0 else "clay")
        c.rect(32, 10 + i, i, 1, "clayD")
    c.rect(6, 35, 52, 3, "clayD"); c.rect(6, 35, 26, 1, "clayL")
    c.rect(41, 12, 6, 14, "steel"); c.rect(41, 12, 6, 2, "fog")     # chimney
    c.rect(27, 42, 11, 16, "ink"); c.rect(28, 43, 9, 15, "glow"); c.rect(28, 43, 9, 4, "yellow")   # the door, open
    for x in (16, 42):
        c.rect(x, 43, 8, 8, "ink"); c.rect(x + 1, 44, 6, 6, "glow"); c.rect(x + 4, 44, 1, 6, "woodD"); c.rect(x + 1, 47, 6, 1, "woodD")
    for i, x in enumerate(range(10, 56, 5)):                        # string lights
        c.px(x, 39 + i % 2, ("yellow", "red", "green", "blueL")[i % 4])
    c.outline()
    for (x, y, r) in ((44, 8, 3), (48, 4, 2), (51, 1, 1)):
        c.disc(x, y, r, "fog")                                      # smoke
    under = C(64, 64); under.glow(32, 58, 22, "glow", 90); under.shadow(32, 60, 26, 3, 110)
    under.im.alpha_composite(c.im)
    return under


def generator():  # 64x64
    c = C(64, 64)
    c.rect(6, 24, 52, 34, "greenD"); c.rect(6, 24, 52, 2, "green"); c.rect(6, 26, 2, 32, "green"); c.rect(55, 26, 3, 32, (20, 96, 70))
    for x in range(11, 36, 4):
        c.rect(x, 30, 2, 16, (20, 96, 70))                          # vents
    for x in range(6, 58, 6):                                       # hazard band
        c.rect(x, 50, 3, 5, "yellow"); c.rect(x + 3, 50, 3, 5, "ink")
    c.rect(39, 29, 15, 15, "ink"); c.rect(40, 30, 13, 13, "night")  # the panel
    c.rect(42, 32, 9, 4, "amber"); c.rect(42, 32, 6, 2, "yellow"); c.disc(43, 39, 1, "red"); c.disc(49, 39, 1, "greenL")
    c.rect(14, 8, 7, 17, "steel"); c.rect(14, 8, 2, 17, "fog"); c.rect(13, 7, 9, 3, "steelD")    # exhaust
    c.outline()
    for (x, y, r) in ((18, 3, 3), (24, 1, 2)):
        c.disc(x, y, r, "fog")
    under = C(64, 64); under.shadow(32, 60, 28, 3, 110)
    under.im.alpha_composite(c.im)
    return under


def drill():  # 32x32: a yellow rig on a steel plate
    c = C(32, 32)
    c.rect(4, 24, 24, 5, "steel"); c.rect(4, 24, 24, 1, "fog"); c.rect(4, 28, 24, 1, "steelD")
    for x in (6, 20):
        c.rect(x, 26, 3, 2, "yellow"); c.rect(x + 3, 26, 3, 2, "ink")
    c.rect(14, 6, 4, 18, "amber"); c.rect(14, 6, 1, 18, "yellow"); c.rect(17, 6, 1, 18, "brassD")   # mast
    for y in range(9, 22, 4):
        c.rect(11, y, 10, 1, "brassD")
    c.rect(9, 3, 14, 5, "amber"); c.rect(9, 3, 14, 1, "yellow"); c.rect(9, 7, 14, 1, "brassD")     # motor head
    c.disc(16, 5, 1, "red")
    c.rect(15, 22, 2, 3, "steelD")
    c.outline()
    under = C(32, 32); under.shadow(16, 30, 13, 2, 110)
    under.im.alpha_composite(c.im)
    return under


def beacon():  # 64x96: the Gastown Steam Clock, bronze and glass, steam off the top. Two tiles wide, three tall.
    c = C(64, 96)
    o = 32
    c.rect(18, o + 50, 28, 9, "steel"); c.rect(18, o + 50, 28, 1, "fog"); c.rect(44, o + 51, 2, 8, "steelD")   # granite plinth
    c.rect(22, o + 18, 20, 32, "brassD"); c.rect(22, o + 18, 2, 32, "brass"); c.rect(40, o + 18, 2, 32, (104, 66, 36))   # the shaft
    c.rect(25, o + 22, 14, 25, "ink"); c.rect(26, o + 23, 12, 23, "glow"); c.rect(26, o + 23, 12, 6, "yellow")  # glass, the works lit
    for y in (o + 30, o + 37):
        c.disc(32, y, 3, "brass"); c.px(32, y, "ink")                                                       # gears
    c.rect(31, o + 23, 2, 23, "brassD")
    c.rect(17, o - 2, 30, 21, "brass"); c.rect(17, o - 2, 30, 2, "brassL"); c.rect(17, o, 2, 19, "brassL"); c.rect(45, o, 2, 19, "brassD")  # clock storey
    c.disc(32, o + 8, 8, "ink"); c.disc(32, o + 8, 7, "white")
    for a, b in ((0, -6), (6, 0), (0, 6), (-6, 0)):
        c.px(32 + a, o + 8 + b, "ink")
    c.rect(32, o + 3, 1, 6, "ink"); c.rect(32, o + 8, 4, 1, "ink"); c.px(32, o + 8, "red")                  # hands
    c.rect(20, o - 8, 24, 6, "brassD"); c.rect(20, o - 8, 24, 1, "brass")                                  # cap
    for x in (22, 31, 40):
        c.rect(x, o - 15 if x == 31 else o - 12, 2, 8 if x == 31 else 5, "brassL")                          # whistles
    c.outline()
    for (x, y, r) in ((32, o - 20, 5), (40, o - 25, 4), (25, o - 23, 3), (46, o - 30, 2)):
        c.disc(x, y, r, "white")                                                                           # steam
    under = C(64, 96); under.glow(32, o + 54, 30, "glow", 110); under.shadow(32, o + 60, 22, 3, 110)
    under.im.alpha_composite(c.im)
    return under


# ---- supplies (32x32, one tile) ------------------------------------------------------------

def crate(c):
    c.rect(6, 15, 20, 13, "wood"); c.rect(6, 15, 20, 1, "woodL"); c.rect(6, 16, 1, 12, "woodL")
    c.rect(6, 21, 20, 1, "woodD"); c.rect(24, 16, 2, 12, "woodD"); c.rect(15, 16, 2, 12, "woodD")


def res_food():   # a crate of apples and greens
    c = C(32, 32)
    crate(c)
    for x, col, hi in ((10, "red", "clayL"), (16, "green", "greenL"), (22, "red", "clayL")):
        c.disc(x, 12, 3, col); c.px(x - 1, 10, hi); c.px(x, 8, "greenD")
    c.outline()
    return grounded(c)


def res_materials():   # a pallet of bricks with planks on top
    c = C(32, 32)
    c.rect(5, 26, 22, 2, "woodD")
    for row, y in enumerate((20, 14)):
        for x in range(6 + row * 3, 24 - row * 2, 7):
            c.rect(x, y, 6, 5, "clay"); c.rect(x, y, 6, 1, "clayL"); c.rect(x + 5, y, 1, 5, "clayD"); c.rect(x, y + 4, 6, 1, "clayD")
    c.rect(8, 9, 17, 3, "woodL"); c.rect(8, 11, 17, 1, "wood"); c.rect(12, 6, 15, 3, "woodL"); c.rect(12, 8, 15, 1, "wood")
    c.outline()
    return grounded(c)


def res_power():   # a fuel drum with a bolt on it
    c = C(32, 32)
    c.rect(9, 8, 14, 20, "yellow"); c.rect(9, 8, 2, 20, "white"); c.rect(20, 8, 3, 20, "amber")
    for y in (8, 14, 21, 27):
        c.rect(9, y, 14, 1, "brassD")
    c.rect(13, 5, 6, 3, "steelD")
    for (x, y) in ((17, 11), (16, 12), (15, 13), (14, 14), (15, 15), (16, 15), (17, 16), (16, 17), (15, 18), (14, 19)):
        c.px(x, y, "ink"); c.px(x + 1, y, "ink")
    c.outline()
    return grounded(c)


def grounded(c):
    under = C(c.w, c.h); under.shadow(16, 29, 11, 2, 110)
    under.im.alpha_composite(c.im)
    return under


def streamer(mouth=0):
    """The let's play's webcam: an original streamer, shaggy hair, stubble, headset and mic. Film only, not in the apps."""
    coat, coatD, coatL = CREW[1][:3]
    c = C(48, 48)
    c.rect(7, 37, 34, 11, coat); c.rect(7, 37, 34, 2, coatL); c.rect(33, 39, 8, 9, coatD); c.rect(21, 37, 6, 4, "ink")   # hoodie
    c.rect(18, 40, 2, 8, "white"); c.rect(28, 40, 2, 8, "white")                                                      # strings
    c.rect(12, 12, 24, 25, "skin"); c.rect(31, 15, 5, 22, "skinD"); c.rect(13, 36, 22, 1, "skinD")                     # head
    for x in range(14, 34):                                                                                           # stubble
        for y in range(29, 36):
            if (x + y) % 2 == 0 and (y > 31 or x < 19 or x > 28):
                c.px(x, y, "skinD")
    c.rect(9, 7, 30, 7, "woodD"); c.rect(11, 5, 26, 2, "woodD"); c.rect(14, 3, 20, 2, "woodD")                         # hair
    for x, y, w in ((8, 5, 4), (12, 2, 4), (19, 0, 3), (21, 1, 5), (31, 1, 4), (36, 4, 4), (6, 11, 4), (38, 9, 4)):   # tufts
        c.rect(x, y, w, 3, "woodD")
    for x, deep in zip(range(11, 37, 2), (4, 4, 3, 4, 3, 2, 3, 1, 1, 2, 1, 3, 4)):                                    # fringe, swept
        c.rect(x, 14, 2, deep - 1, "woodD")
    c.rect(8, 10, 5, 23, "woodD"); c.rect(35, 10, 5, 23, "woodD"); c.rect(5, 29, 5, 4, "woodD"); c.rect(38, 29, 5, 4, "woodD")
    c.rect(14, 6, 9, 2, "wood"); c.rect(12, 8, 5, 2, "wood"); c.rect(28, 9, 7, 2, "wood"); c.rect(24, 4, 6, 1, "wood")                           # shine
    for x in (17, 27):                                                                                                # eyes
        c.rect(x, 20, 4, 6 if mouth else 5, "ink"); c.rect(x, 20, 2, 2, "white")
        c.rect(x - 1, 18 - mouth, 6, 1, "woodD")                                                                      # brows jump
    c.rect(14, 27, 3, 2, "clayL"); c.rect(31, 27, 3, 2, "clayL")
    if mouth:
        c.rect(20, 29, 8, 6, "ink"); c.rect(21, 33, 6, 2, "red"); c.rect(21, 29, 6, 1, "white")
    else:
        c.rect(20, 31, 8, 2, "ink")
    c.rect(9, 8, 3, 14, "steelD"); c.rect(36, 8, 3, 14, "steelD"); c.rect(12, 2, 24, 3, "steel")                       # headset
    for x in (6, 36):
        c.rect(x, 18, 6, 12, "ink"); c.rect(x + 1, 19, 4, 10, "steel"); c.rect(x + 2, 21, 2, 6, "yellow")
    c.rect(9, 30, 2, 7, "steelD"); c.rect(11, 36, 7, 2, "steelD"); c.rect(17, 34, 6 if not mouth else 3, 5, "ink")      # mic boom
    c.outline()
    return c


FILM = {"streamer_0": lambda: streamer(0), "streamer_1": lambda: streamer(1)}   # web only

SPRITES = {
    "tile_road": tile_road, "tile_sidewalk": tile_sidewalk, "tile_building": lambda: roof(2),
    "tile_billboard": tile_billboard, "tile_subway": tile_subway, "tile_sewer": tile_sewer, "tile_empty": tile_empty,
    "lamp": lamp, "light_pool": light_pool,
    "shelter": shelter, "generator": generator, "drill": drill, "beacon": beacon, "dog": dog,
    "thief_idle": thief, "thief_walk1": lambda: thief(-1), "thief_walk2": lambda: thief(1),
    "res_food": res_food, "res_materials": res_materials, "res_power": res_power,
}
for _k in range(4):
    SPRITES[f"tile_roof_{_k}"] = lambda k=_k: roof(k)
    SPRITES[f"tile_roof_{_k}_d"] = lambda k=_k: roof(k, True)
    SPRITES[f"tile_wall_{_k}"] = lambda k=_k: wall(k)
    SPRITES[f"tile_wall_{_k}_b"] = lambda k=_k: wall(k, False)
    SPRITES[f"colonist_{_k}_idle"] = lambda k=_k: person(k, 0)
    SPRITES[f"colonist_{_k}_walk1"] = lambda k=_k: person(k, -1)
    SPRITES[f"colonist_{_k}_walk2"] = lambda k=_k: person(k, 1)


def write(name, im):
    d = os.path.join(ASSETS, f"{name}.imageset")
    os.makedirs(d, exist_ok=True)
    images = []
    for scale in (1, 2, 3):
        fn = f"{name}.png" if scale == 1 else f"{name}@{scale}x.png"
        im.resize((im.width * scale, im.height * scale), Image.NEAREST).save(os.path.join(d, fn), optimize=True)
        images.append({"filename": fn, "idiom": "universal", "scale": f"{scale}x"})
    with open(os.path.join(d, "Contents.json"), "w") as f:
        json.dump({"images": images, "info": {"author": "xcode", "version": 1}}, f, indent=2)


def main():
    drawn = {name: fn().im for name, fn in SPRITES.items()}
    os.makedirs(WEB, exist_ok=True)
    for f in os.listdir(WEB):
        if f.endswith(".png") and f[:-4] not in drawn and f[:-4] not in FILM:
            os.remove(os.path.join(WEB, f))
    for d in os.listdir(ASSETS):   # sprites that are gone leave the app too
        if d.endswith(".imageset") and d[:-9] not in drawn:
            for f in os.listdir(os.path.join(ASSETS, d)):
                os.remove(os.path.join(ASSETS, d, f))
            os.rmdir(os.path.join(ASSETS, d))
    for name, im in drawn.items():
        write(name, im)
        im.resize((im.width * 2, im.height * 2), Image.NEAREST).save(os.path.join(WEB, f"{name}.png"), optimize=True)
    for name, fn in FILM.items():
        im = fn().im
        im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(os.path.join(WEB, f"{name}.png"), optimize=True)
    if "--sheet" in sys.argv:
        out = sys.argv[sys.argv.index("--sheet") + 1]
        cell = 136
        names = list(drawn)
        sheet = Image.new("RGBA", (cell * 7, cell * ((len(names) + 6) // 7)), P["r1"] + (255,))
        for i, n in enumerate(names):
            im = drawn[n]
            k = max(1, min(cell // im.width, cell // im.height) - 0)
            big = im.resize((im.width * k, im.height * k), Image.NEAREST)
            sheet.alpha_composite(big, ((i % 7) * cell + (cell - big.width) // 2, (i // 7) * cell + (cell - big.height) // 2))
        sheet.save(out)
    print(f"{len(drawn)} sprites written")


if __name__ == "__main__":
    main()
