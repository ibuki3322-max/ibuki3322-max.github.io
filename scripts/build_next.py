#!/usr/bin/env python3
"""Build index.html: the 3D portfolio and app store.

Reads data/apps.json, data/ratings.json and scripts/next.html, writes index.html
assets/next/icons.webp and assets/next/shots.json. Existing pages are not touched. Needs Pillow.
"""
import html
import json
import math
import re
from pathlib import Path

from PIL import Image

from build_site import CONTACT, DEVELOPER, ROOT, SITE, artwork

CELL, COLS = 256, 11
THUMBS = "https://is1-ssl.mzstatic.com/image/thumb/"


def to_oklab(rgb):
    r, g, b = ((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (v / 255 for v in rgb))
    l = (.4122214708 * r + .5363325363 * g + .0514459929 * b) ** (1 / 3)
    m = (.2119034982 * r + .6806995451 * g + .1073969566 * b) ** (1 / 3)
    s = (.0883024619 * r + .2817188376 * g + .6299787005 * b) ** (1 / 3)
    return (.2104542553 * l + .793617785 * m - .0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
            .0259040371 * l + .7827717662 * m - .808675766 * s)


def from_oklch(L, C, h):
    a, b = C * math.cos(h), C * math.sin(h)
    l = (L + .3963377774 * a + .2158037573 * b) ** 3
    m = (L - .1055613458 * a - .0638541728 * b) ** 3
    s = (L - .0894841775 * a - 1.291485548 * b) ** 3
    rgb = (4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
           -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
           -.0041960863 * l - .7034186147 * m + 1.707614701 * s)
    if any(c < -.0005 or c > 1.0005 for c in rgb):
        return None
    return [round(255 * (12.92 * c if c <= .0031308 else 1.055 * c ** (1 / 2.4) - .055))
            for c in (min(1, max(0, c)) for c in rgb)]


def floor_color(image):
    """The icon's own hue, lifted until black text reads clearly on it."""
    small = image.resize((64, 64)).quantize(12)
    palette = small.getpalette()
    best, score = (0, 0), 0
    for count, index in small.getcolors():
        _, a, b = to_oklab(palette[index * 3:index * 3 + 3])
        chroma = math.hypot(a, b)
        weight = count * max(0, chroma - .035)
        if weight > score:
            score, best = weight, (chroma, math.atan2(b, a))
    # Icons that are essentially black and white get a neutral floor.
    if score < 12:
        return [222, 222, 219]
    chroma = min(.15, best[0])
    while (rgb := from_oklch(.83, chroma, best[1])) is None:
        chroma -= .004
    return rgb


def main():
    apps = json.loads((ROOT / "data/apps.json").read_text())
    apps.sort(key=lambda a: (a["releaseDate"], a["id"]))
    ratings = json.loads((ROOT / "data/ratings.json").read_text())["counts"]
    rows = math.ceil(len(apps) / COLS)
    atlas = Image.new("RGB", (COLS * CELL, rows * CELL), "white")
    data, cards, shots = [], [], []
    for i, app in enumerate(apps):
        source = artwork(app)
        image = Image.open(ROOT / source).convert("RGBA").resize((CELL, CELL), Image.LANCZOS)
        flat = Image.new("RGBA", image.size, "white")
        flat.alpha_composite(image)
        flat = flat.convert("RGB")
        atlas.paste(flat, (i % COLS * CELL, i // COLS * CELL))
        name = app.get("shortName", app["name"].partition(" - ")[0])
        words = " ".join((app["name"], app.get("keywords", ""), app["subtitle"], app["desc"], app["categoryName"]))
        links = [[label, app[key]] for key, label in (
            ("googlePlayUrl", "Google Play"), ("androidTestUrl", "Androidテスター案内"),
            ("officialUrl", "公式サイト")) if app.get(key)]
        data.append({"id": app["id"], "name": name, "sub": app["subtitle"], "desc": app["desc"],
                     "url": app["url"], "date": app["releaseDate"][:10], "cat": app["category"],
                     "catName": app["categoryName"], "words": words, "rate": ratings.get(app["id"], 0),
                     "links": links, "color": floor_color(flat)})
        # The detail page is the source for screenshots; the size suffix is chosen in the browser.
        detail = (ROOT / "apps" / f"{app['id']}.html").read_text()
        shots.append([u.rsplit("/", 1)[0].removeprefix(THUMBS) for u in re.findall(r'<img[^>]+src="([^"]+)"', detail)
                      if u.startswith(THUMBS) and "/320x480bb" in u][:8])
        cards.append(f'<li data-i="{i}"><a class="open" href="apps/{app["id"]}.html"><span class="slot">'
                     f'<img src="{html.escape(source)}" alt="" loading="lazy"></span>'
                     f'<span class="text"><b>{html.escape(name)}</b><small>{html.escape(app["subtitle"])}</small></span></a>'
                     f'<a class="get" href="{html.escape(app["url"])}" target="_blank" rel="noopener noreferrer" '
                     f'aria-label="{html.escape(name)}をApp Storeで入手">入手</a></li>')
    out = ROOT / "assets/next"
    out.mkdir(exist_ok=True)
    atlas.save(out / "icons.webp", quality=84, method=6)
    (out / "shots.json").write_text(json.dumps(shots, separators=(",", ":")))
    page = (ROOT / "scripts/next.html").read_text()
    for key, value in {
        "CARDS": "\n".join(reversed(cards)), "STORE": html.escape(DEVELOPER), "CONTACT": html.escape(CONTACT), "SITE": SITE,
        "DATA": json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c"),
    }.items():
        page = page.replace("{{" + key + "}}", value)
    (ROOT / "index.html").write_text(page)
    print(f"index.html: {len(apps)} apps, atlas {(out / 'icons.webp').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
