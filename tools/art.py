#!/usr/bin/env python3
"""Draws the images of the examples: the wood, the runestone, the viking and
the turtle. They are drawn here and not taken from anywhere. Needs Pillow.

    tools/art.py        writes them into examples/
"""
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

here = Path(__file__).resolve().parent.parent / "examples"


def wood():
    r = random.Random(7)
    im = Image.new("RGB", (256, 256))
    d = ImageDraw.Draw(im)

    def plank(box, base, along):
        x0, y0, x1, y1 = box
        d.rectangle(box, fill=base)
        for _ in range(90):  # the grain
            t = r.uniform(-22, 16)
            c = tuple(max(0, min(255, int(v + t))) for v in base)
            if along == "x":
                y = r.randint(y0, y1); a = r.randint(x0, x1); d.line([(a, y), (min(x1, a + r.randint(20, 110)), y)], fill=c)
            else:
                x = r.randint(x0, x1); a = r.randint(y0, y1); d.line([(x, a), (x, min(y1, a + r.randint(20, 110)))], fill=c)
        d.line([(x0, y0), (x1, y0)], fill=tuple(min(255, v + 26) for v in base))
        d.line([(x0, y0), (x0, y1)], fill=tuple(min(255, v + 16) for v in base))
        d.line([(x0, y1), (x1, y1)], fill=(52, 31, 15), width=2)
        d.line([(x1, y0), (x1, y1)], fill=(52, 31, 15), width=2)

    for i in range(6):
        t = r.randint(-12, 12)
        plank((24, 24 + i * 35, 232, 24 + i * 35 + 34), (158 + t, 106 + t, 58 + t), "x")
    # a board across, and the frame
    across = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    a = ImageDraw.Draw(across)
    a.polygon([(24, 196), (60, 232), (232, 60), (196, 24)], fill=(140, 92, 48, 255))
    for _ in range(70):
        s = r.randint(-30, 30); b = r.randint(20, 190)
        a.line([(34 + b + s // 2, 222 - b + s // 2), (34 + b + 30 + s // 2, 222 - b - 30 + s // 2)], fill=(120 + r.randint(0, 40), 78 + r.randint(0, 26), 40 + r.randint(0, 14), 255))
    inside = Image.new("L", (256, 256), 0)
    ImageDraw.Draw(inside).polygon([(24, 196), (60, 232), (232, 60), (196, 24)], fill=255)
    im.paste(across, (0, 0), inside)
    d.line([(24, 196), (196, 24)], fill=(58, 35, 17), width=3)
    d.line([(60, 232), (232, 60)], fill=(58, 35, 17), width=3)
    plank((0, 0, 255, 25), (172, 118, 66), "x")
    plank((0, 230, 255, 255), (166, 112, 62), "x")
    plank((0, 25, 25, 230), (168, 114, 64), "y")
    plank((230, 25, 255, 230), (162, 110, 60), "y")
    for x in (12, 243):
        for y in (12, 243):
            d.ellipse((x - 5, y - 5, x + 5, y + 5), fill=(70, 66, 62)); d.ellipse((x - 3, y - 4, x + 1, y), fill=(150, 146, 140))
    for e in ("crate", "first-person"):
        im.save(here / e / "wood.png", optimize=True)


def stone():
    """64 by 64, seen with its pixels as squares."""
    r = random.Random(3)
    rune = {  # Elder Futhark, in 5 by 7
        "h": ["1...1", "1...1", "11..1", "1.1.1", "1..11", "1...1", "1...1"],
        "a": ["1....", "11...", "1.1..", "11.1.", "1.1..", "1..1.", "1...."],
        "g": ["1...1", ".1.1.", ".1.1.", "..1..", ".1.1.", ".1.1.", "1...1"],
        "o": ["..1..", ".1.1.", "1...1", ".1.1.", "..1..", ".1.1.", "1...1"],
    }

    def slab():
        im = Image.new("RGB", (64, 64))
        for y in range(64):
            for x in range(64):
                edge = min(x, y, 63 - x, 63 - y)
                v = r.choice((-8, -4, 0, 0, 4, 8)) + (14 if edge < 2 and (x < 2 or y < 2) else -26 if edge < 2 else 0)
                im.putpixel((x, y), (92 + v, 122 + v, 112 + v))
        for _ in range(9):  # moss
            x, y = r.randint(4, 58), r.choice((r.randint(3, 12), r.randint(50, 60)))
            for _ in range(22):
                px, py = x + r.randint(-4, 4), y + r.randint(-2, 2)
                if 2 <= px < 62 and 2 <= py < 62:
                    im.putpixel((px, py), r.choice(((62, 130, 88), (74, 146, 98), (54, 112, 78))))
        return im

    def carve(im, x0, y0, rows, colour=(206, 122, 58)):
        for y, row in enumerate(rows):
            for x, on in enumerate(row):
                if on == "1":
                    im.putpixel((x0 + x, y0 + y), colour)
                    if im.getpixel((x0 + x + 1, y0 + y + 1)) != colour:
                        im.putpixel((x0 + x + 1, y0 + y + 1), (48, 66, 62))

    side = slab()
    for i, c in enumerate("hago"):
        carve(side, 8 + 13 * i, 28, rune[c])
    d = ImageDraw.Draw(side)
    for y in (21, 41):
        d.line([(6, y), (57, y)], fill=(206, 122, 58)); d.line([(6, y + 1), (57, y + 1)], fill=(48, 66, 62))
    side.save(here / "runestone" / "side.png", optimize=True)

    face = slab()
    d = ImageDraw.Draw(face)
    dark, light, copper = (34, 46, 44), (246, 232, 207), (206, 122, 58)
    for mirror in (False, True):
        m = (lambda x: 63 - x) if mirror else (lambda x: x)
        box = lambda a, b, c, e: (min(m(a), m(c)), b, max(m(a), m(c)), e)
        d.rectangle(box(12, 24, 26, 34), fill=dark)           # the eye
        d.rectangle(box(14, 26, 24, 33), fill=light)
        d.rectangle(box(19, 27, 23, 32), fill=dark)
        d.polygon([(m(9), 16), (m(29), 24), (m(29), 28), (m(9), 21)], fill=copper)  # the brow
        d.line([(m(9), 22), (m(29), 29)], fill=dark)
    d.rectangle((29, 30, 34, 41), fill=(112, 142, 132)); d.line([(35, 30), (35, 42)], fill=dark); d.line([(29, 42), (35, 42)], fill=dark)
    d.rectangle((15, 47, 48, 55), fill=dark)                  # the mouth, and its teeth
    for x in range(16, 48, 5):
        d.rectangle((x, 48, x + 3, 50), fill=light); d.rectangle((x + 1, 52, x + 4 if x < 44 else 47, 54), fill=light)
    for x in range(18, 46, 5):
        d.line([(x, 8), (x + 2, 11)], fill=copper); d.line([(x + 2, 11), (x + 4, 8)], fill=copper)
    face.save(here / "runestone" / "face.png", optimize=True)


def viking():
    def drawing(pose):
        swing = lambda a, b: f'<animateTransform attributeName="transform" type="rotate" values="{a} 35 52;{b} 35 52;{a} 35 52" dur=".42s" repeatCount="indefinite"/>' if pose == "walk" else ""
        leg = lambda x, a, b, turn: f'<g transform="rotate({turn} 35 52)">{swing(a, b)}<path d="M{x} 50 v12" stroke="#4a3524" stroke-width="6"/><path d="M{x-3} 64 h9" stroke="#2e2118" stroke-width="5" stroke-linecap="round"/></g>'
        legs = {"stand": leg(30, 0, 0, 0) + leg(40, 0, 0, 0), "walk": leg(34, 24, -24, 0) + leg(36, -24, 24, 0), "jump": leg(31, 0, 0, 30) + leg(39, 0, 0, -22)}[pose]
        arm = {"stand": "M45 40 q6 5 4 11", "walk": "M45 40 q8 2 9 8", "jump": "M45 40 q8 -4 10 -12"}[pose]
        return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 70 70" fill="none">
TURN
<circle cx="21" cy="45" r="11" fill="#8a4612"/><circle cx="21" cy="45" r="8.5" fill="#2f7d63"/><circle cx="21" cy="45" r="3" fill="#e8c98a"/>
{legs}
<path d="M25 36 h20 l2 18 h-24 z" fill="#b5482f"/><path d="M23.5 49 h23 v3.500 h-23 z" fill="#3a2716"/><path d="M33 48.500 h5 v4.500 h-5 z" fill="#e8c98a"/>
<path d="{arm}" stroke="#b5482f" stroke-width="6" stroke-linecap="round"/>
<path d="M25 22 h21 v10 q0 4 -4 4 h-13 q-4 0 -4 -4 z" fill="#f0c9a0"/>
<path d="M27 28 q10 4 20 0 q2 14 -7 17 q-13 -2 -13 -17 z" fill="#d9772b"/><path d="M36 30 q6 -3 11 0" stroke="#a8561a" stroke-width="2.500" stroke-linecap="round"/>
<circle cx="41" cy="25" r="1.900" fill="#2a1b12"/><path d="M45.500 25 q4 1 1.500 4" fill="#e6b88c"/>
<path d="M24 22 q0 -13 12 -13 q11 0 11 13 z" fill="#8d979b"/><path d="M23 20 h25 v4 h-25 z" fill="#5f696e"/><path d="M34.500 9 h3 v13 h-3 z" fill="#c47a3a"/>
<path d="M26 16 q-12 0 -11 -13 q3 7 12 8 z" fill="#f6e8cf"/><path d="M45 16 q11 0 10 -13 q-3 7 -11 8 z" fill="#f6e8cf"/>
END</svg>
'''
    for pose in ("stand", "walk", "jump"):
        s = drawing(pose)
        (here / "viking" / f"{pose}-right.svg").write_text(s.replace("TURN\n", "").replace("END", ""))
        (here / "viking" / f"{pose}-left.svg").write_text(s.replace("TURN", '<g transform="matrix(-1 0 0 1 70 0)">').replace("END", "</g>"))


def turtle():
    """From above, looking to the right: rotate 0 is that way."""
    (here / "turtle" / "turtle.svg").write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
<g fill="#8fbf5a" stroke="#4c7a2a" stroke-width="2"><ellipse cx="68" cy="22" rx="14" ry="7" transform="rotate(-32 68 22)"/><ellipse cx="68" cy="74" rx="14" ry="7" transform="rotate(32 68 74)"/><ellipse cx="24" cy="25" rx="11" ry="6" transform="rotate(35 24 25)"/><ellipse cx="24" cy="71" rx="11" ry="6" transform="rotate(-35 24 71)"/><path d="M14 48 l-10 -4 v8 z"/><ellipse cx="82" cy="48" rx="12" ry="9"/></g>
<circle cx="87" cy="44" r="1.800" fill="#1f2f14"/><circle cx="87" cy="52" r="1.800" fill="#1f2f14"/>
<ellipse cx="45" cy="48" rx="33" ry="27" fill="#a8652c" stroke="#5b3313" stroke-width="3"/>
<g fill="#c98a45" stroke="#5b3313" stroke-width="2"><path d="M45 34 l12 7 v14 l-12 7 l-12 -7 v-14 z"/><path d="M60 41 l13 -5 q4 12 0 24 l-13 -5 z"/><path d="M30 41 l-13 -4 q-4 11 0 22 l13 -4 z"/><path d="M46.500 31 v-8 q14 0 24 10 l-12 5 z"/><path d="M43.500 31 v-8 q-14 0 -23 11 l11 4 z"/><path d="M46.500 65 v8 q14 0 24 -10 l-12 -5 z"/><path d="M43.500 65 v8 q-14 0 -23 -11 l11 -4 z"/></g>
</svg>
''')


wood(); stone(); viking(); turtle()
