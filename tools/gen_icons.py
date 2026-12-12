"""Draw the home-screen icons from the show's own typeface.

    python3 tools/gen_icons.py

Three sizes, because a launcher is the one place the app is seen at 48 px and at
512 px: the large `8` carries small sizes, and the maskable variant keeps it
inside Android's safe zone so a round launcher does not crop it.

The icons are generated, not drawn by hand, so the colour and the letterform
always match the LDL in `web/css/*.css` (navy #142c44, amber #f2b02c).
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "icons"
FONT = ROOT / "web" / "fonts" / "akkopro-light.ttf"
NAVY = (20, 44, 68, 255)
DEEP = (10, 24, 40, 255)
AMBER = (242, 176, 44, 255)
WHITE = (255, 255, 255, 255)


def gradient(size: int) -> Image.Image:
    """Navy, lighter at the top — the same fall-off as the generation 1 panel."""
    image = Image.new("RGBA", (size, size), NAVY)
    draw = ImageDraw.Draw(image)
    for y in range(size):
        t = y / max(1, size - 1)
        colour = tuple(
            int(NAVY[i] + (DEEP[i] - NAVY[i]) * t) for i in range(3)
        ) + (255,)
        draw.line([(0, y), (size, y)], fill=colour)
    return image


def icon(size: int, *, maskable: bool = False) -> Image.Image:
    image = gradient(size)
    draw = ImageDraw.Draw(image)
    # A maskable icon is cropped to a circle: keep the mark in the middle 80%.
    scale = 0.42 if maskable else 0.58
    target = int(size * scale)
    font = ImageFont.truetype(str(FONT), target)
    text = "8"
    box = draw.textbbox((0, 0), text, font=font)
    width, height = box[2] - box[0], box[3] - box[1]
    x = (size - width) / 2 - box[0]
    y = (size - height) / 2 - box[1] - int(size * 0.04 if not maskable else 0)
    draw.text((x, y), text, font=font, fill=WHITE)

    # The amber rule under the numeral, as the LDL does it.
    rule_w = int(width * 0.62)
    rule_h = max(3, int(size * 0.022))
    rule_y = y + box[1] + height + int(size * 0.03)
    draw.rectangle(
        [(size - rule_w) // 2, rule_y, (size + rule_w) // 2, rule_y + rule_h],
        fill=AMBER,
    )
    return image


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    written = []
    for size, name in ((192, "icon-192.png"), (512, "icon-512.png")):
        path = OUT / name
        icon(size).convert("RGB").save(path, "PNG", optimize=True)
        written.append(path)
    path = OUT / "icon-maskable-512.png"
    icon(512, maskable=True).convert("RGB").save(path, "PNG", optimize=True)
    written.append(path)
    # iOS ignores the manifest and wants its own size.
    path = OUT / "apple-touch-icon.png"
    icon(180).convert("RGB").save(path, "PNG", optimize=True)
    written.append(path)
    for path in written:
        print(f"{path.relative_to(ROOT)}  {path.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
