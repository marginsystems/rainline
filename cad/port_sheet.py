from __future__ import annotations

import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

Ink = tuple[int, int, int]
SIZE = (2048, 1024)
ROW = 128
SPANS = {"side": (0.0, 0.55), "door": (0.55, 0.7), "back": (0.7, 0.85), "roof": (0.85, 1.0)}
LINES: tuple[tuple[str, Ink, Ink], ...] = (
    ("VELMARA", (138, 66, 52), (222, 214, 198)), ("OSTRELL", (62, 82, 106), (214, 214, 206)), ("KARVIK", (190, 186, 174), (44, 62, 84)), ("TALBERO", (74, 98, 80), (218, 210, 184)),
    ("NORVANE", (172, 108, 58), (54, 40, 32)), ("", (104, 60, 50), (206, 194, 178)), ("SELKAR", (108, 112, 114), (224, 220, 210)), ("MARLUNE", (62, 104, 106), (218, 216, 204)),
)
RIBS = {"side": 43, "back": 9, "roof": 43}
RUST: Ink = (92, 48, 28)
HULL = (1400, 100)


def shaded(ink: Ink, share: float) -> Ink:
    return (min(255, round(ink[0] * share)), min(255, round(ink[1] * share)), min(255, round(ink[2] * share)))


def letters(text: str, tall: int, ink: tuple[int, ...]) -> Image.Image:
    font = ImageFont.load_default(size=tall)
    left, top, right, bottom = font.getbbox(text, stroke_width=2)
    picture = Image.new("RGBA", (int(right - left) + 8, int(bottom - top) + 8), (0, 0, 0, 0))
    ImageDraw.Draw(picture).text((4 - left, 4 - top), text, font=font, fill=ink, stroke_width=2, stroke_fill=ink)
    return picture


def cell(kind: str, line: tuple[str, Ink, Ink], wide: int, chance: random.Random) -> Image.Image:
    name, ink, white = line
    picture = Image.new("RGB", (wide, ROW), ink)
    draw = ImageDraw.Draw(picture)
    if kind in RIBS:
        pitch = wide / RIBS[kind]
        for i in range(RIBS[kind]):
            draw.rectangle((i * pitch + pitch * 0.5, 6, i * pitch + pitch * 0.86, ROW - 7), fill=shaded(ink, 0.84))
            draw.rectangle((i * pitch + pitch * 0.2, 6, i * pitch + pitch * 0.32, ROW - 7), fill=shaded(ink, 1.1))
    if kind == "side" and name:
        mark = letters(name, 74, (*white, 235)).resize((int(wide * 0.46), 62))
        picture.paste(mark, (int(wide * (0.08 if chance.random() < 0.5 else 0.46)), 30), mark)
        draw.rectangle((int(wide * 0.955), 14, int(wide * 0.985), 26), fill=white)
    if kind == "door":
        for share in (0.14, 0.36, 0.64, 0.86):
            draw.rectangle((wide * share - 3, 8, wide * share + 3, ROW - 9), fill=shaded(white, 0.82))
        draw.line((wide / 2, 4, wide / 2, ROW - 5), fill=shaded(ink, 0.35), width=4)
        for share in (0.25, 0.75):
            draw.rectangle((wide * share - 22, 72, wide * share + 22, 79), fill=shaded(white, 0.7))
        draw.rectangle((wide * 0.56, 18, wide * 0.8, 40), fill=white)
    draw.rectangle((0, 0, wide - 1, ROW - 1), outline=shaded(ink, 0.62), width=7)
    stain = Image.new("L", (wide, ROW), 0)
    marks = ImageDraw.Draw(stain)
    for _ in range({"side": 26, "door": 8, "back": 8, "roof": 40}[kind]):
        x, y, long = chance.randrange(wide), chance.randrange(-20, ROW - 30), chance.randrange(14, 90)
        marks.rectangle((x, y, x + chance.randrange(2, 7), y + long), fill=chance.randrange(60, 200))
    if kind == "roof":
        for _ in range(16):
            x, y, size = chance.randrange(wide), chance.randrange(ROW), chance.randrange(6, 30)
            marks.ellipse((x - size, y - size, x + size, y + size), fill=chance.randrange(40, 150))
    picture.paste(Image.new("RGB", (wide, ROW), RUST), (0, 0), stain.filter(ImageFilter.GaussianBlur(2.4)))
    return picture


def main(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    chance = random.Random(88)
    sheet = Image.new("RGB", SIZE)
    for row, line in enumerate(LINES):
        for kind, (left, right) in SPANS.items():
            sheet.paste(cell(kind, line, round((right - left) * SIZE[0]), chance), (round(left * SIZE[0]), row * ROW))
    sheet.save(folder / "crates.png")
    hull = Image.new("RGBA", HULL, (0, 0, 0, 0))
    mark = letters("VELMARA", 110, (255, 255, 255, 255)).resize((HULL[0] - 20, HULL[1] - 12))
    hull.paste(mark, (10, 6), mark)
    plain = Image.new("RGB", HULL, (0, 0, 0))
    plain.paste(Image.new("RGB", HULL, (255, 255, 255)), (0, 0), hull.getchannel("A"))
    plain.save(folder / "hull.png")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
