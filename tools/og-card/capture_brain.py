# /// script
# dependencies = ["playwright", "pillow"]
# ///
"""Capture the brain for the default social card (tools/make_og_card.mjs) as a lossless PNG: tools/og-card/brain.png.

Opens the home page in headless Chrome at a wide viewport, hides everything but the canvas, shoots it on black (the card
blends it with `screen`) and crops the lit box with a small margin. The shot comes before the scene's frame-rate check
(about 2.5 s) can lower the tier on a software renderer, and `?tier=2` asks for the top tier on any machine, so
the whole mesh is drawn. Needs the site served at URL
(npm run serve). The mesh is CC BY-SA 4.0 (public/assets/data/LICENSE), and so is this capture.

  uv run tools/og-card/capture_brain.py http://127.0.0.1:4173/
"""
import asyncio, sys
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/"
OUT = Path(__file__).resolve().parent / "brain.png"
W, H, DPR = 1590, 692, 2
WAIT_MS = 2200          # under the scene's 2500 ms warm-up, before any tier drop
LIT, MARGIN = 10, 40    # a pixel brighter than LIT counts as lit; MARGIN px around the lit box


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--enable-unsafe-swiftshader"])
        pg = await b.new_page(viewport={"width": W, "height": H}, device_scale_factor=DPR)
        await pg.goto(URL + "?tier=2"); await pg.wait_for_timeout(WAIT_MS)
        await pg.add_style_tag(content="html,body,.stage{background:#000!important} .stage>*:not(.scene){display:none!important}")
        shot = OUT.with_suffix(".shot.png")
        await pg.locator("#scene").screenshot(path=str(shot))
        await b.close()
    img = Image.open(shot).convert("RGB")
    shot.unlink()
    x0, y0, x1, y1 = img.convert("L").point(lambda v: 255 if v > LIT else 0).getbbox()
    crop = img.crop((max(0, x0 - MARGIN), max(0, y0 - MARGIN), min(img.width, x1 + MARGIN), min(img.height, y1 + MARGIN)))
    crop.save(OUT)
    print("wrote", OUT, crop.size)

asyncio.run(main())
