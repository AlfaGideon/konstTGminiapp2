#!/usr/bin/env python3
"""Generate Android adaptive/legacy launcher icons and web manifest sizes."""
from pathlib import Path
import sys
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "branding" / "app-icon.png"
RES = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "android/app/src/main/res"
DENSITIES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
FOREGROUND_SIZES = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
BG = (19, 15, 29)


def square_cover(image: Image.Image, size: int) -> Image.Image:
    image = image.convert("RGB")
    width, height = image.size
    side = min(width, height)
    left, top = (width - side) // 2, (height - side) // 2
    image = image.crop((left, top, left + side, top + side))
    return image.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"Missing app icon source: {SOURCE}")
    source = Image.open(SOURCE)
    for density, size in DENSITIES.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        image = square_cover(source, size)
        for name in ("ic_launcher.png", "ic_launcher_round.png"):
            image.save(folder / name, format="PNG", optimize=True)

        canvas_size = FOREGROUND_SIZES[density]
        canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
        # Keep detailed artwork inside the adaptive-icon safe zone so Android
        # launcher masks do not crop the hummingbird or the miniature workshop.
        artwork_size = round(canvas_size * 0.68)
        artwork = square_cover(source, artwork_size).convert("RGBA")
        offset = (canvas_size - artwork_size) // 2
        canvas.alpha_composite(artwork, (offset, offset))
        canvas.save(folder / "ic_launcher_foreground.png", format="PNG", optimize=True)

    for size in (192, 512):
        folder = ROOT / "public/icons"
        folder.mkdir(parents=True, exist_ok=True)
        square_cover(source, size).save(folder / f"icon-{size}.png", format="PNG", optimize=True)

    background = RES / "values/ic_launcher_background.xml"
    if background.exists():
        background.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<resources>\n    <color name="ic_launcher_background">#130F1D</color>\n</resources>\n',
            encoding="utf-8",
        )
    print(f"Generated branded icons in {RES}")


if __name__ == "__main__":
    main()
