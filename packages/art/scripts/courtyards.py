"""Paints the two season courtyards (BUILD-STATUS 403): Blossom and Lantern, each by day, evening and night.

The courtyard is the yard behind the pet's hut. It is composed from the places' own paintings, each piece copied from
the same time of day of its source so the light already matches: the home (65) for the forest, the ground, the rocks and
the hut seen from behind; the road to the labs (32) for the cherry tree; the waterfall (11) for the stone lantern. The
fence, the petals and the paper lanterns are painted here in the places' own palette. Run with Python 3 and Pillow:

    python packages/art/scripts/courtyards.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
ROOMS = ROOT / "apps" / "web" / "public" / "art" / "rooms"
TIMES = ("day", "evening", "night")
SUFFIX = {"day": "a", "evening": "b", "night": "c"}

# The places' palette, by the letters used in the drawings below.
P = {
    "a": "#5D995C", "b": "#4D6963", "c": "#573359", "d": "#F0B395", "e": "#825B70", "f": "#BD685B",
    "g": "#EB9465", "h": "#78B6CC", "i": "#8A3B66", "j": "#727FB5", "k": "#BD9D9D", "l": "#9DBD5C",
    "m": "#EDE8C5", "n": "#F0D375", "o": "#645094", "p": "#D44C79", "q": "#FA96AA", "r": "#9153A3",
    "s": "#B689CC", "t": "#30111C", "u": "#F0ECC7", "v": "#5E80B2", "w": "#6DB7C3",
}

# How the places relight a colour at evening and at night (measured on the home, the blooming tree, the clearing, the
# road to the labs and the scrapyard exit: each colour's most common counterpart).
EVENING = {"h": "g", "m": "n", "k": "g", "u": "n"}
NIGHT = {
    "a": "j", "b": "o", "d": "h", "f": "r", "g": "s", "h": "c", "k": "s", "l": "h", "m": "h", "p": "r",
    "q": "s", "u": "h",
}


def relit(letter: str, time: str) -> str:
    if time == "evening":
        return EVENING.get(letter, letter)
    if time == "night":
        return NIGHT.get(letter, letter)
    return letter


def hexrgb(h: str) -> tuple[int, int, int]:
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16))


RGB = {k: hexrgb(v) for k, v in P.items()}
LETTER = {v: k for k, v in RGB.items()}


class Canvas:
    """A 128x128 painting held as palette letters."""

    def __init__(self, rows: list[list[str]]):
        self.px = rows

    @staticmethod
    def load(path: Path) -> "Canvas":
        im = Image.open(path).convert("RGB")
        w, h = im.size
        rows = []
        for y in range(h):
            row = []
            for x in range(w):
                c = im.getpixel((x, y))
                if c not in LETTER:
                    raise ValueError(f"{path} has a colour outside the palette at {x},{y}: {c}")
                row.append(LETTER[c])
            rows.append(row)
        return Canvas(rows)

    def copy(self) -> "Canvas":
        return Canvas([r[:] for r in self.px])

    def get(self, x: int, y: int) -> str:
        return self.px[y][x]

    def set(self, x: int, y: int, c: str) -> None:
        if 0 <= x < 128 and 0 <= y < 128:
            self.px[y][x] = c

    def save(self, path: Path) -> None:
        im = Image.new("RGB", (128, 128))
        for y in range(128):
            for x in range(128):
                im.putpixel((x, y), RGB[self.px[y][x]])
        path.parent.mkdir(parents=True, exist_ok=True)
        im.save(path, optimize=True)


def source(room: str, time: str) -> Canvas:
    d = ROOMS / room / "backgrounds"
    if room == "65_forest-hut":
        return Canvas.load(d / f"room65{SUFFIX[time]}.png")
    return Canvas.load(d / f"playtest-{SUFFIX[time]}.png")


# ── what is cut out of the sources (found on the day painting; the three times share one drawing) ──

def _near(c: Canvas, x: int, y: int, letters: set[str]) -> bool:
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            xx, yy = x + dx, y + dy
            if 0 <= xx < 128 and 0 <= yy < 128 and c.get(xx, yy) in letters:
                return True
    return False


def hut_mask(home: Canvas) -> set[tuple[int, int]]:
    """The hut and its chimney smoke, as drawn on the home."""
    wall = {"d", "f", "g", "i", "n"}
    out: set[tuple[int, int]] = set()
    for y in range(33, 84):
        for x in range(22, 106):
            ch = home.get(x, y)
            if ch in wall or (ch == "c" and _near(home, x, y, wall)) or (50 <= x <= 78 and 66 <= y <= 83 and ch == "c"):
                out.add((x, y))
    smoke = {"e", "k", "d"}
    for y in range(0, 38):
        for x in range(56, 77):
            ch = home.get(x, y)
            if ch in smoke or (ch == "c" and _near(home, x, y, smoke)):
                out.add((x, y))
    return out


def tree_mask(road: Canvas) -> set[tuple[int, int]]:
    """The cherry tree on the road to the labs: canopy and trunk, flood-filled from the canopy."""
    ok = {"q", "p", "m", "i", "c", "f", "g", "n"}
    seen: set[tuple[int, int]] = set()
    stack = [(40, 15)]
    while stack:
        x, y = stack.pop()
        if (x, y) in seen or not (19 <= x <= 63 and 0 <= y <= 53):
            continue
        if road.get(x, y) not in ok:
            continue
        if y > 35 and x < 24:  # the earth bank left of the trunk is not the tree
            continue
        seen.add((x, y))
        stack.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)])
    return seen


def lantern_mask(fall: Canvas) -> set[tuple[int, int]]:
    """The stone lantern by the waterfall."""
    out: set[tuple[int, int]] = set()
    for y in range(87, 110):
        for x in range(2, 26):
            ch = fall.get(x, y)
            if ch in {"k", "e", "n"} or (ch == "c" and _near(fall, x, y, {"k", "e"})):
                out.add((x, y))
    return out


# ── the courtyard: one layout, two dresses ──

HUT_SHIFT = -40  # the hut, seen from behind, stands at the yard's left
TREE_SHIFT = 46  # the cherry tree leans over the fence from beyond it
FENCE_TOP, FENCE_BOTTOM = 46, 60
STONE = (90, -31)  # where the stone lantern stands, as a shift from where it stood by the waterfall


def _grass(home: Canvas, x: int, y: int) -> str:
    """Plain lawn, tiled from the open grass in front of the hut."""
    return home.get(52 + (x - 52) % 36, 96 + (y - 56) % 30)


def base(time: str) -> Canvas:
    """The yard without its dress: forest, sky, the hut's back, the fence, the lawn and the stone lantern."""
    home = source("65_forest-hut", time)
    day = source("65_forest-hut", "day")
    out = home.copy()
    hut = hut_mask(day)
    sky = relit("h", time)
    # 1. clear the hut and its smoke away, and the mat at its door
    for (x, y) in hut:
        if y < 34:  # sky, and the cloud the smoke rose through
            out.set(x, y, home.get(x - 14, y) if 18 <= y <= 30 else sky)
        elif y < 36:
            out.set(x, y, sky)
    for y in range(80, 95):
        for x in range(44, 90):
            if day.get(x, y) in {"f", "i", "c"} and not (x, y) in hut:
                out.set(x, y, _grass(home, x, y))
    # 2. the forest behind the yard, where the hut stood: the home's own woods from its right side
    for (x, y) in hut:
        if 36 <= y < FENCE_BOTTOM:
            out.set(x, y, home.get(106 + (x - 22) % 22, y))
        elif y >= FENCE_BOTTOM:
            out.set(x, y, _grass(home, x, y))
    # their tops against the sky: the distant bushes behind the home's roof, carried across the gap
    for y in range(35, 42):
        for x in range(26, 86):
            if day.get(x, y) == "h" or (x, y) in hut:
                out.set(x, y, home.get(18 + (x - 26) % 31, y))
    # the woods to the right become lawn below the fence, up to the big tree's trunk
    for y in range(FENCE_BOTTOM, 86):
        for x in range(56, 128):
            if day.get(x, y) in {"b", "j", "o", "a", "l"} or (day.get(x, y) == "c" and x < 110):
                out.set(x, y, _grass(home, x, y))
    # 3. the hut, moved to the left and turned to show its back: the door is wall
    for (x, y) in sorted(hut):
        if y < 33:  # its smoke
            out.set(x + HUT_SHIFT, y, home.get(x, y))
            continue
        door = 50 <= x <= 78 and 66 <= y <= 83
        sx = x
        if door:
            sx = 79 + (x - 50) if x - 50 < 20 else 30 + (x - 70)
        out.set(x + HUT_SHIFT, y, home.get(sx, y))
    return out


def paste(out: Canvas, src: Canvas, mask: set[tuple[int, int]], dx: int, dy: int) -> None:
    for (x, y) in mask:
        out.set(x + dx, y + dy, src.get(x, y))


# The fence, post by post: x, how much shorter than the tallest, its top, and whether it leans (1 px right above its
# middle). Spacing, heights and tops vary like an old fence mended over the years.
POSTS = [
    (59, 1, "round"),
    (69, 0, "point"),
    (80, 2, "flat"),
    (90, 0, "lean"),
    (101, 3, "chipped"),
    (112, 1, "round"),
    (122, 0, "point"),
]
TOPS = {"round": ".ccc.", "point": "..c..", "flat": "ccccc", "chipped": "cc.c.", "lean": ".ccc."}
# the upper rail is broken between these x (its ends splintered), and the lower rail is worn grey here
BROKEN = (104, 110)
WORN = (73, 78)


def fence(out: Canvas, time: str, x0: int = 56, x1: int = 128) -> None:
    """A low rustic fence along the back of the yard: uneven posts, one leaning, a broken rail, grass at its foot."""
    top, bottom = FENCE_TOP, FENCE_BOTTOM
    w = lambda ch: relit(ch, time)
    rnd = Rand(77)
    for x in range(x0, x1):  # its shadow on the lawn, broken by grass
        out.set(x, bottom, w("b"))
        if rnd(3):
            out.set(x, bottom + 1, w("b"))
    for k, r0 in enumerate((top + 4, top + 9)):
        for x in range(x0, x1):
            if k == 0 and BROKEN[0] <= x <= BROKEN[1]:
                continue
            worn = k == 1 and WORN[0] <= x <= WORN[1]
            out.set(x, r0, w("c"))
            out.set(x, r0 + 1, w("k" if worn else ("g" if (x * 7) % 11 else "f")))
            out.set(x, r0 + 2, w("k" if worn and x % 2 else ("f" if (x * 5) % 9 else "i")))
            out.set(x, r0 + 3, w("c"))
    # the broken ends: splinters, and the loose end hanging a pixel low
    r0 = top + 4
    for (x, dy) in ((BROKEN[0] - 1, 0), (BROKEN[0], 1), (BROKEN[1] + 1, 0)):
        out.set(x, r0 + 1 + dy, w("c"))
        out.set(x, r0 + 2 + dy, w("c"))
    out.set(BROKEN[0], r0 + 3 + 1, w("c"))
    for (px, short, kind) in POSTS:
        t = top + short
        for y in range(t, bottom):
            lean = 1 if kind == "lean" and y < t + (bottom - t) // 2 else 0
            row = TOPS[kind] if y == t else "cgfic"
            for i, ch in enumerate(row):
                if ch != ".":
                    out.set(px + i + lean, y, w(ch))
        if kind != "point":
            out.set(px + 1 + (1 if kind == "lean" else 0), t + 1, w("d"))
    # grass grown over the fence's foot: tufts of different heights, thickest where nobody walks
    for x in range(x0, x1):
        h = rnd(4) if rnd(3) else 0
        for dy in range(h):
            y = bottom - 1 - dy
            if out.get(x, y) != w("c") or dy == 0:
                out.set(x, y, w("l" if dy == h - 1 and rnd(2) else "a"))


def stone_shadow(out: Canvas, time: str) -> None:
    """Grounds the stone lantern: a soft shadow under its base."""
    ox, oy = STONE
    for x in range(5 + ox, 23 + ox):
        out.set(x, 109 + oy, relit("b", time))
        if 7 + ox <= x <= 20 + ox and x % 2:
            out.set(x, 110 + oy, relit("b", time))


class Rand:
    """A tiny seeded generator, so a painting comes out the same every run."""

    def __init__(self, seed: int):
        self.s = seed

    def __call__(self, n: int) -> int:
        self.s = (self.s * 1103515245 + 12345) & 0x7FFFFFFF
        return (self.s >> 8) % n


def sprite(out: Canvas, rows: list[str], x: int, y: int, time: str, lit: dict[str, str] | None = None) -> None:
    """Draws a small drawing (palette letters, "." clear) with its top-left at x, y, relit for the time of day."""
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != ".":
                out.set(x + i, y + j, lit[ch] if lit and ch in lit else relit(ch, time))


def petals(out: Canvas, time: str, day: Canvas) -> None:
    """Cherry petals: lying on the lawn, thickest under the tree, a few on the roof and the fence, some still falling."""
    rnd = Rand(403)
    lawn = {relit(c, time) for c in ("a", "l", "b")}

    def lay(x: int, y: int) -> None:
        if out.get(x, y) in lawn:
            out.set(x, y, relit("q" if rnd(4) else "p", time))
            if rnd(3) == 0 and out.get(x + 1, y) in lawn:
                out.set(x + 1, y, relit("q", time))

    # where they gather: in the lee of the fence under the tree, and in drifts around the stone lantern and the roots
    drifts = [(84, 64, 26, 5, 70), (66, 63, 10, 3, 18), (100, 80, 12, 4, 22), (118, 98, 8, 10, 16), (52, 86, 9, 3, 10)]
    for (cx, cy, rx, ry, n) in drifts:
        k = 0
        while k < n:
            dx, dy = rnd(2 * rx + 1) - rx, rnd(2 * ry + 1) - ry
            if (dx / rx) ** 2 + (dy / ry) ** 2 <= 1:
                lay(cx + dx, cy + dy)
                k += 1
    # and a few blown across the rest of the lawn
    for _ in range(34):
        lay(rnd(128), 62 + rnd(64))
    # on the thatch and the rails
    for _ in range(26):
        x, y = rnd(62), 36 + rnd(26)
        if day.get(x - HUT_SHIFT, y) in {"d", "g"}:
            out.set(x, y, relit("q", time))
    # still falling: single petals and turning ones
    falling = [(44, 22), (58, 12), (36, 46), (63, 40), (52, 56), (90, 50), (104, 44), (76, 66), (118, 40), (30, 8)]
    for k, (x, y) in enumerate(falling):
        if k % 3 == 0:
            sprite(out, [".p", "qm", "p."], x, y, time)
        else:
            out.set(x, y, relit("q", time))
            if k % 2:
                out.set(x + 1, y, relit("p", time))


LANTERN = [
    "...c...",
    "..cnc..",
    ".cpppc.",
    "cqpppic",
    "cqpppic",
    "cqpppic",
    ".cpppc.",
    "..cnc..",
    "...n...",
]
LANTERN_LIT = [
    "...c...",
    "..cnc..",
    ".cpgpc.",
    "cpgnnpc",
    "cpnnnpc",
    "cpgnnpc",
    ".cpgpc.",
    "..cnc..",
    "...n...",
]
SMALL = [
    "..c..",
    ".cnc.",
    "cqppc",
    "cqpic",
    ".cpc.",
    "..n..",
]
SMALL_LIT = [
    "..c..",
    ".cnc.",
    "cpnpc",
    "cpgpc",
    ".cpc.",
    "..n..",
]
# lanterns keep their own red and gold at every hour: they are the light
LANTERN_COLOURS = {ch: ch for ch in "cnpqig"}


def _sag(x: int, x0: int, y0: int, x1: int, y1: int, sag: float) -> int:
    t = (x - x0) / (x1 - x0)
    return round(y0 + (y1 - y0) * t + sag * 4 * t * (1 - t))


STRINGS = [
    # (x0, y0, x1, y1, sag, lantern xs, small?)
    (30, 36, 84, 24, 10, (42, 53, 64, 75), True),
    (60, 49, 127, 36, 7, (71, 83, 95, 107, 119), False),
]


def lanterns(out: Canvas, time: str) -> list[tuple[int, int, bool]]:
    """Paper lanterns strung across the yard, two strings, lit at evening and night. Returns their centres."""
    centres = []
    for (x0, y0, x1, y1, sag, xs, small) in STRINGS:
        for x in range(x0, x1 + 1):
            out.set(x, _sag(x, x0, y0, x1, y1, sag), "c" if time != "night" else "i")
        for x in xs:
            y = _sag(x, x0, y0, x1, y1, sag)
            if small:
                rows = SMALL_LIT if time != "day" else SMALL
                sprite(out, rows, x - 2, y, time, LANTERN_COLOURS)
                centres.append((x, y + 3, True))
            else:
                rows = LANTERN_LIT if time != "day" else LANTERN
                sprite(out, rows, x - 3, y, time, LANTERN_COLOURS)
                centres.append((x, y + 4, False))
    # and one at the hut's eave, where the strings are tied
    rows = LANTERN_LIT if time != "day" else LANTERN
    for y in range(50, 56):
        out.set(56, y, "c" if time != "night" else "i")
    sprite(out, rows, 53, 56, time, LANTERN_COLOURS)
    centres.append((56, 60, False))
    return centres


# Lantern light, as the places draw light at night (the home's door, the cauldron room's fire): flat warm bands that
# step one colour at a time toward the source, each step joined to the next by a one-pixel checker, the outlines left
# alone. One step warmer, per colour, at night and at evening:
WARM = {
    "night": {"j": "r", "o": "r", "r": "p", "p": "g", "g": "n", "s": "q", "q": "g", "h": "g", "m": "n", "k": "q",
              "e": "k", "b": "j", "a": "r", "l": "g", "d": "n", "f": "p"},
    "evening": {"a": "l", "l": "n", "b": "a", "f": "g", "g": "n", "d": "n", "e": "k", "k": "n", "p": "g", "j": "s",
                "o": "j", "h": "n"},
}
STONE_WINDOW = [(x, y) for y in range(99, 102) for x in range(9, 17)]


def light_sources(dress: str) -> list[tuple[float, float, float, float, float, float]]:
    """(x, y, radius, then a pool on the ground: x, y and power) for each light, at full night strength."""
    out = []
    if dress == "lantern":
        for (x0, y0, x1, y1, sag, xs, small) in STRINGS:
            for x in xs:
                y = _sag(x, x0, y0, x1, y1, sag)
                if small:
                    out.append((x, y + 3, 4, 0, 0, 0))
                else:
                    out.append((x, y + 4, 9, x, 66, 1))
        out.append((56, 60, 9, 60, 70, 0.8))  # at the hut's eave
    return out


def light(out: Canvas, day: Canvas, time: str, dress: str, skip: set[tuple[int, int]]) -> None:
    """Warms everything near the lanterns (and the stone lantern) in bands with checker edges."""
    strength = {"night": 1.0, "evening": 0.6}.get(time)
    if strength is None or dress not in ("lantern", "frost"):
        return
    level: dict[tuple[int, int], float] = {}

    def add(x: int, y: int, v: float) -> None:
        if v > level.get((x, y), 0) and 0 <= x < 128 and 0 <= y < 128:
            level[(x, y)] = v

    ox, oy = STONE
    sources = light_sources(dress) + [(12 + ox, 100 + oy, 10, 12 + ox, 109 + oy, 0.9)]
    for (cx, cy, r, gx, gy, gp) in sources:
        for y in range(int(cy - r), int(cy + r) + 1):
            for x in range(int(cx - r), int(cx + r) + 1):
                d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 / r
                add(x, y, 3.2 * (1 - d))
        if gp and time == "night":  # its pool on the ground below: wide and flat, as the lawn is seen
            rx, ry = 16 * gp, 7 * gp
            for y in range(int(gy - ry), int(gy + ry) + 1):
                for x in range(int(gx - rx), int(gx + rx) + 1):
                    d = (((x - gx) / rx) ** 2 + ((y - gy) / ry) ** 2) ** 0.5
                    add(x, y, 2.1 * gp * (1 - d))
    warm = WARM[time]
    for (x, y), v in level.items():
        v *= strength
        if (x, y) in skip or day.get(x, y) == "h" and y < 46:
            continue
        steps = int(v) + (1 if v - int(v) >= 0.5 and (x + y) % 2 == 0 else 0)
        ch = out.get(x, y)
        for _ in range(min(steps, 3)):
            ch = warm.get(ch, ch)
        out.set(x, y, ch)


def stone_lit(out: Canvas, time: str, fall_day: Canvas) -> None:
    """The stone lantern's fire: its window openings glow, gold at the heart."""
    ox, oy = STONE
    for (x, y) in STONE_WINDOW:
        if fall_day.get(x, y) == "c":
            core = 11 <= x <= 14
            out.set(x + ox, y + oy, "n" if core else "g")


def tree_dress(out: Canvas, mask: set[tuple[int, int]], road_day: Canvas, time: str) -> None:
    """The Lantern dress: the cherry out of flower, in deep winter leaf."""
    leaf = {"q": "a", "p": "b", "m": "l", "u": "l", "n": "l"}
    for (x, y) in mask:
        ch = road_day.get(x, y)
        if ch == "i" and y < 33:  # the crown's outline, as the home's trees are drawn
            out.set(x + TREE_SHIFT, y, "c")
        elif ch in leaf:
            out.set(x + TREE_SHIFT, y, relit(leaf[ch], time))


# ── Harvest and Frost (added 2026-12-05): the same yard in autumn and under snow ──

def tree_autumn(out: Canvas, mask: set[tuple[int, int]], road_day: Canvas, time: str) -> None:
    """Harvest, direction A: the cherry in autumn, its crown turned orange and gold with rust in the shade."""
    leaf = {"q": "g", "p": "f", "m": "n", "u": "n", "n": "n"}
    for (x, y) in mask:
        ch = road_day.get(x, y)
        if ch == "i" and y < 33:
            out.set(x + TREE_SHIFT, y, "c")
        elif ch in leaf:
            out.set(x + TREE_SHIFT, y, relit(leaf[ch], time))


def tree_apples(out: Canvas, mask: set[tuple[int, int]], road_day: Canvas, time: str) -> None:
    """Harvest, direction B: the tree in green leaf, hung with ripe apples."""
    tree_dress(out, mask, road_day, time)
    rnd = Rand(611)
    crown = sorted((x, y) for (x, y) in mask if y < 30 and road_day.get(x, y) in {"q", "p", "m"})
    for _ in range(16):
        x, y = crown[rnd(len(crown))]
        x += TREE_SHIFT
        sprite(out, ["pq", "pp"], x, y, time)


def _drift(out: Canvas, rnd: "Rand", lay, drifts) -> None:
    for (cx, cy, rx, ry, n) in drifts:
        k = 0
        while k < n:
            dx, dy = rnd(2 * rx + 1) - rx, rnd(2 * ry + 1) - ry
            if (dx / rx) ** 2 + (dy / ry) ** 2 <= 1:
                lay(cx + dx, cy + dy)
                k += 1


def leaves(out: Canvas, time: str) -> None:
    """Fallen leaves: orange, gold and rust, gathered under the tree and along the fence, a few still falling."""
    rnd = Rand(1105)
    lawn = {relit(c, time) for c in ("a", "l", "b")}
    colours = ("g", "g", "n", "f")

    def lay(x: int, y: int) -> None:
        if out.get(x, y) in lawn:
            out.set(x, y, relit(colours[rnd(4)], time))
            if rnd(3) == 0 and out.get(x + 1, y) in lawn:
                out.set(x + 1, y, relit("f", time))

    _drift(out, rnd, lay, [(90, 64, 28, 5, 80), (66, 63, 10, 3, 20), (104, 82, 12, 4, 26), (118, 98, 8, 10, 18),
                           (50, 88, 9, 3, 12)])
    for _ in range(30):
        lay(rnd(128), 62 + rnd(64))
    falling = [(44, 22), (60, 12), (38, 46), (66, 40), (92, 52), (106, 44), (78, 70), (120, 40), (28, 10)]
    for k, (x, y) in enumerate(falling):
        sprite(out, [".g", "fn"] if k % 2 else ["n.", "gf"], x, y, time)


def apples_fallen(out: Canvas, time: str) -> None:
    rnd = Rand(712)
    lawn = {relit(c, time) for c in ("a", "l", "b")}
    for _ in range(9):
        x, y = 80 + rnd(30), 62 + rnd(8)
        if out.get(x, y) in lawn and out.get(x + 1, y) in lawn:
            sprite(out, ["pq", "pp"], x, y, time)


# A sheaf of wheat stood against the fence (a shock): the places' gold and straw, outlined as their props are.
SHEAF = [
    "..c.c.c..",
    ".cnmnmnc.",
    "cnmnnnmnc",
    ".cnnmnnc.",
    "..cfffc..",
    "..cnfnc..",
    ".cnfnfnc.",
    ".cnnfnnc.",
    "cnfnnnfnc",
    "cnnfnfnnc",
    "ccccccccc",
]
SHEAVES = ((63, 1), (113, 0), (123, 2))


def sheaves(out: Canvas, time: str) -> None:
    for x, dy in SHEAVES:
        sprite(out, SHEAF, x - 4, FENCE_BOTTOM + 2 + dy - len(SHEAF), time)


# Snow, in the places' colours: by day their lightest cream with the sky's pale blue in its ruts and shade; at evening
# the peach the sunset lays on pale things, its shade orange; at night the moonlit blue with violet shade. "cap" is
# the bright edge on what the snow lies on, "main" the body of a snowfield, "tex" the texture left by the grass
# tufts under it, "sh" its shade.
SNOW = {
    "day": {"cap": "u", "main": "u", "tex": "h", "sh": "h"},
    "evening": {"cap": "u", "main": "m", "tex": "d", "sh": "g"},
    "night": {"cap": "h", "main": "h", "tex": "v", "sh": "j"},
}


def _snow(time: str, part: str) -> str:
    return SNOW[time][part]


def tree_snow(out: Canvas, mask: set[tuple[int, int]], road_day: Canvas, time: str) -> None:
    """Frost: the tree's crown under snow, the light side white, its shade blue, the outline kept."""
    part = {"q": "main", "m": "cap", "u": "cap", "n": "cap", "p": "tex"}
    for (x, y) in mask:
        ch = road_day.get(x, y)
        if ch == "i" and y < 33:
            out.set(x + TREE_SHIFT, y, "c")
        elif ch in part:
            out.set(x + TREE_SHIFT, y, _snow(time, part[ch]))


def _cap(out: Canvas, tops: dict[int, int], time: str, rnd: "Rand", depth: int = 2) -> None:
    """A cap of snow on the top edge of a thing: `tops` maps each column to its topmost pixel."""
    for x, y in tops.items():
        out.set(x, y - 1, _snow(time, "cap"))
        for d in range(depth - (1 if rnd(3) == 0 else 0)):
            out.set(x, y + d, _snow(time, "cap" if d == 0 else "main"))


def _tops(points: set[tuple[int, int]]) -> dict[int, int]:
    tops: dict[int, int] = {}
    for (x, y) in points:
        if x not in tops or y < tops[x]:
            tops[x] = y
    return tops


def snow_yard(out: Canvas, time: str, day: Canvas, deep: bool) -> None:
    """Frost: the lawn under snow (deep) or patched with it (first snow), the woods dusted, caps on the roof, the fence
    and the stones, and flakes falling. `day` is the yard by day, read for where each thing is."""
    rnd = Rand(208 if deep else 209)
    grass = {"a": "main", "l": "tex", "b": "sh"}
    patches = [(70, 92, 30, 12), (40, 112, 22, 8), (100, 110, 20, 10), (88, 70, 24, 6), (20, 92, 10, 5)]

    def snowed(x: int, y: int) -> bool:
        if deep:
            return True
        return any(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 + (rnd(5) - 2) * 0.08 for cx, cy, rx, ry in patches)

    for y in range(FENCE_BOTTOM, 128):
        for x in range(128):
            ch = day.get(x, y)
            if ch in grass and snowed(x, y):
                # the grass's own tufts show through as the snow's texture
                out.set(x, y, _snow(time, grass[ch]))
            elif ch == "l" and not deep and rnd(3) == 0:
                out.set(x, y, _snow(time, "cap"))
    # the woods and the big tree: their lit leaves carry snow
    for y in range(0, FENCE_BOTTOM):
        for x in range(128):
            if day.get(x, y) == "l" and rnd(4 if deep else 2) == 0:
                out.set(x, y, _snow(time, "cap"))
    # caps: the hut's thatch, the fence's rails and posts, the stone lantern and the rocks
    home_day = source("65_forest-hut", "day")
    hut = {(x + HUT_SHIFT, y) for (x, y) in hut_mask(home_day) if y >= 36}
    _cap(out, _tops(hut), time, rnd, 3)
    rails = {(x, FENCE_TOP + 4) for x in range(56, 128) if not BROKEN[0] <= x <= BROKEN[1]}
    posts = set()
    for (px, short, kind) in POSTS:
        for i in range(5):
            posts.add((px + i + (1 if kind == "lean" else 0), FENCE_TOP + short + (0 if TOPS[kind][i] == "c" else 1)))
    _cap(out, _tops(rails | posts), time, rnd, 1)
    fall_day = Canvas.load(ROOMS / "11_waterfall" / "backgrounds" / "playtest-a.png")
    ox, oy = STONE
    _cap(out, _tops({(x + ox, y + oy) for (x, y) in lantern_mask(fall_day)}), time, rnd, 2)
    rocks = {(x, y) for y in range(70, 128) for x in range(0, 128) if day.get(x, y) in {"k", "e"} and
             (x < 40 or 86 <= x <= 104)}
    _cap(out, _tops(rocks), time, rnd, 2)
    # falling: single flakes, and a few larger ones in a cross
    for k in range(70 if deep else 40):
        x, y = rnd(128), rnd(124)
        if k % 9 == 0:
            for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
                out.set(x + dx, y + dy, _snow(time, "cap"))
        else:
            out.set(x, y, _snow(time, "cap"))


def _plain(time: str, dress: str, way: str = "A") -> tuple[Canvas, list[tuple[int, int, bool]]]:
    out = base(time)
    road, road_day = source("32_road-to-labs", time), source("32_road-to-labs", "day")
    fall = Canvas.load(ROOMS / "11_waterfall" / "backgrounds" / f"playtest-{SUFFIX[time]}.png")
    fall_day = Canvas.load(ROOMS / "11_waterfall" / "backgrounds" / "playtest-a.png")
    tree = tree_mask(road_day)
    paste(out, road, tree, TREE_SHIFT, 0)
    if dress == "lantern":
        tree_dress(out, tree, road_day, time)
    elif dress == "harvest":
        (tree_autumn if way == "A" else tree_apples)(out, tree, road_day, time)
    elif dress == "frost":
        tree_snow(out, tree, road_day, time)
    fence(out, time)
    stone_shadow(out, time)
    paste(out, fall, lantern_mask(fall_day), *STONE)
    centres: list[tuple[int, int, bool]] = []
    if dress == "blossom":
        petals(out, time, source("65_forest-hut", "day"))
    elif dress == "lantern":
        centres = lanterns(out, time)
    elif dress == "harvest":
        sheaves(out, time)
        if way == "A":
            leaves(out, time)
        else:
            apples_fallen(out, time)
    return out, centres


def dressed(time: str, dress: str, way: str = "A") -> Canvas:
    """A courtyard at a time of day. `way` picks between the two directions compared for Harvest and Frost (A is the
    one chosen; B is kept so the comparison sheet can be drawn again)."""
    out, _ = _plain(time, dress, way)
    if dress == "frost":
        day, _ = _plain("day", dress, way)
        snow_yard(out, time, day, deep=way == "A")
    if dress in ("lantern", "frost") and time != "day":
        day, _ = _plain("day", dress, way)
        fall_day = Canvas.load(ROOMS / "11_waterfall" / "backgrounds" / "playtest-a.png")
        ox, oy = STONE
        window = {(x + ox, y + oy) for (x, y) in STONE_WINDOW}
        light(out, day, time, dress, window)
        if dress == "lantern":
            lanterns(out, time)  # the lanterns themselves over their light
        stone_lit(out, time, fall_day)
    return out


def preview(c: Canvas) -> Image.Image:
    im = Image.new("RGB", (128, 128))
    for y in range(128):
        for x in range(128):
            im.putpixel((x, y), RGB[c.get(x, y)])
    return im


# ── writing them, and the comparison sheets ──

DRESSES = ("blossom", "lantern", "harvest", "frost")
RESEARCH = ROOT.parent / "research" / "run" / "season_art"


def write() -> None:
    for dress in DRESSES:
        for time in TIMES:
            dressed(time, dress).save(ROOMS / f"courtyard-{dress}" / "backgrounds" / f"{time}.png")


def _room(room: str, time: str) -> Image.Image:
    if room.startswith("courtyard"):
        return Image.open(ROOMS / room / "backgrounds" / f"{time}.png").convert("RGBA")
    d = ROOMS / room / "backgrounds"
    files = sorted(p for p in d.iterdir() if p.stem != "original")
    return Image.open(files[TIMES.index(time)]).convert("RGBA")


def _decor_image(d: dict, scale: int = 2) -> Image.Image:
    rows = d["rows"]
    w = max(len(r) for r in rows)
    im = Image.new("RGBA", (w, len(rows)), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != "." and ch in d["colors"]:
                h = d["colors"][ch]
                a = int(h[7:9], 16) if len(h) > 7 else 255
                im.putpixel((x, y), (*hexrgb(h), a))
    return im.resize((w * scale, len(rows) * scale), Image.NEAREST)


def sheets() -> None:
    import json

    from PIL import ImageDraw

    S = 3
    cell = 128 * S + 6
    # 1. each courtyard's three times beside existing places at the same times
    rooms = [f"courtyard-{d}" for d in DRESSES] + ["65_forest-hut", "53_blooming-tree", "49_clearing", "32_road-to-labs"]
    sheet = Image.new("RGB", (3 * cell + 150, len(rooms) * cell), (34, 30, 44))
    dr = ImageDraw.Draw(sheet)
    for r, room in enumerate(rooms):
        dr.text((6, r * cell + 8), room, fill=(255, 240, 220))
        for c, time in enumerate(TIMES):
            sheet.paste(_room(room, time).resize((128 * S, 128 * S), Image.NEAREST), (150 + c * cell, r * cell))
    sheet.save(RESEARCH / "courtyards-vs-places.png")

    # 2. each courtyard with a pet standing in it and eight pieces placed, as the room draws them (pieces at 2x)
    pets = RESEARCH / "pets"
    season = json.loads((pets / "season-decor.json").read_text(encoding="utf8"))
    decor = {d["id"]: d for d in json.loads((RESEARCH / "work" / "decor.json").read_text(encoding="utf8"))}
    by = {d["id"]: d for d in season} | decor
    layouts = {
        "blossom": ["rug", "blossom-vase", "wind-chime", "bench", "petalbowl", "fern", "birdbath", "flowers"],
        "lantern": ["rug", "lantern-string", "riddle-stand", "moonlamp", "lantern", "books", "pumpkin", "clock"],
        "harvest": ["rug", "haystack", "scarecrow", "bench", "pumpkin", "fern", "birdbath", "flowers"],
        "frost": ["rug", "snow-lantern", "little-sled", "snowpal", "globe", "lantern", "bench", "moonlamp"],
    }
    pair = {
        "blossom": ("gentle-adult-blossom", "bold-teen-blossom"),
        "lantern": ("curious-adult-lantern", "gentle-child-lantern"),
        "harvest": ("bold-adult-harvest", "curious-teen-harvest"),
        "frost": ("gentle-adult-frost", "bold-child-frost"),
    }
    spots = [(56, 110), (44, 86), (80, 72), (121, 80), (30, 106), (86, 124), (118, 125), (42, 125)]
    out = Image.new("RGB", (4 * cell, len(DRESSES) * cell), (34, 30, 44))
    for r, dress in enumerate(DRESSES):
        pet = Image.open(pets / f"{pair[dress][0]}.png").convert("RGBA")
        friend = Image.open(pets / f"{pair[dress][1]}.png").convert("RGBA")
        for c, time in enumerate(("day", "evening", "night", "night-empty")):
            t = time.split("-")[0]
            room = _room(f"courtyard-{dress}", t)
            if time != "night-empty":
                items = sorted(zip(layouts[dress], spots), key=lambda it: (it[0] != "rug", it[1][1]))
                for did, (x, y) in items:
                    im = _decor_image(by[did])
                    room.alpha_composite(im, (x - im.width // 2, y - im.height))
                room.alpha_composite(pet, (56 - 24, 104 - 47))
                room.alpha_composite(friend, (98 - 24, 108 - 47))
            out.paste(room.convert("RGB").resize((128 * S, 128 * S), Image.NEAREST), (c * cell, r * cell))
    out.save(RESEARCH / "courtyards-staged.png")

    # 3. the four new home pieces beside existing ones, at the room's 2x and zoomed
    row = ["blossom-vase", "wind-chime", "lantern-string", "riddle-stand", "haystack", "scarecrow", "snow-lantern",
           "little-sled", "|", "fern", "lantern", "moonlamp",
           "petalbowl", "bench", "arch", "clock", "star-lamp"]
    Z = 6
    sheet = Image.new("RGB", (len(row) * 17 * Z, 24 * Z), (255, 247, 232))
    for k, did in enumerate(row):
        if did == "|":
            ImageDraw.Draw(sheet).line([(k * 17 * Z + 8 * Z, 0), (k * 17 * Z + 8 * Z, 24 * Z)], fill=(180, 160, 150), width=3)
            continue
        im = _decor_image(by[did], Z)
        sheet.paste(im, (k * 17 * Z + (16 * Z - im.width) // 2, 23 * Z - im.height), im)
    sheet.save(RESEARCH / "decor-pieces.png")


if __name__ == "__main__":
    write()
    if "--sheets" in sys.argv:
        sheets()
    print("courtyards written")
