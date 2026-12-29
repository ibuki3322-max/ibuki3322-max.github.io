#!/usr/bin/env python3
"""Build index.html and multiplayer.html: the 3D portfolio and app store.

Reads data/apps.json, data/ratings.json and scripts/next.html, writes both pages,
assets/next/icons.webp and assets/next/shots.json, and refreshes the shared parts of
the detail pages. Needs Pillow.
"""
import html
import json
import math
import re
from pathlib import Path

from PIL import Image

from build_site import CATEGORIES, CONTACT, DEVELOPER, MODES, ROOT, SITE, artwork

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


def stage_light(color):
    """The same hue, deep and saturated: the light behind an app on the dark stage."""
    _, a, b = to_oklab(color)
    chroma = math.hypot(a, b)
    if chroma < .03:
        return [112, 112, 118]
    chroma, hue = .19, math.atan2(b, a)
    while (rgb := from_oklch(.56, chroma, hue)) is None:
        chroma -= .004
    return rgb


def flat_icon(path):
    image = Image.open(path).convert("RGBA").resize((CELL, CELL), Image.LANCZOS)
    flat = Image.new("RGBA", image.size, "white")
    flat.alpha_composite(image)
    return flat.convert("RGB")


def write_page(filename, data, cards, cats, **values):
    page = (ROOT / "scripts/next.html").read_text()
    for key, value in {
        **values, "PATH": "" if filename == "index.html" else filename,
        "CATS": "".join(f'<button type="button" data-c="{key}" aria-pressed="false">{label}</button>' for key, label in cats),
        "CARDS": "\n".join(cards), "STORE": html.escape(DEVELOPER), "CONTACT": html.escape(CONTACT), "SITE": SITE,
        "DATA": json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c"),
    }.items():
        page = page.replace("{{" + key + "}}", value)
    (ROOT / filename).write_text(page)


def peek(app, shots, broad):
    """Up to three screens of the game, as a picture above its row."""
    sizes = ["900x450bb", "450x225bb", "450x225bb"] if broad and len(shots) > 2 else ["900x450bb" if broad else "400x700bb"] * 3
    images = "".join(f'<img src="{THUMBS}{path}/{size}.jpg" alt="" loading="lazy" decoding="async">' for path, size in zip(shots, sizes))
    return (f'<a class="open peek{" broad" if broad else ""}" href="apps/{app["id"]}.html" tabindex="-1" aria-hidden="true">{images}</a>'
            if images else "")


def card(i, app, entry, source, players="", picture=""):
    name, players = html.escape(entry["name"]), players and f'<span class="who">{html.escape(players)}</span>'
    # Games have a longer text, which gets the full width below the row.
    about = f'<{"p" if players else "small"} class="about">{html.escape(entry["sub"])}</{"p" if players else "small"}>'
    return (f'<li data-i="{i}">{picture}<a class="open" href="apps/{app["id"]}.html"><span class="slot">'
            f'<img src="{html.escape(source)}" alt="" loading="lazy"></span>'
            f'<span class="text"><b>{name}</b>{players or about}</span></a>'
            f'<a class="get" href="{html.escape(app["url"])}" target="_blank" rel="noopener noreferrer" '
            f'aria-label="{name}をApp Storeで入手">入手</a>{about if players else ""}</li>')


def dress_details():
    """Give every detail page the shared header and footer, its icon's colour and the tile script.

    Titles, copy, screenshots and specs are maintained by hand and stay as they are.
    """
    template = (ROOT / "scripts/next.html").read_text()
    nav = re.search(r"<nav .*?</nav>", template, re.S).group()
    for key, value in {"SEARCH": "../index.html#store", "HERE": "", "CONTACT": html.escape(CONTACT)}.items():
        nav = nav.replace("{{" + key + "}}", value)
    nav = nav.replace('href="multiplayer.html"', 'href="../multiplayer.html"')
    header = f'<header class="top">\n    <a class="name" href="../index.html">Ibuki Yoshida</a>\n    {nav}\n  </header>'
    footer = ('<footer class="foot"><span>© Ibuki Yoshida</span>'
              f'<a href="{html.escape(DEVELOPER)}" target="_blank" rel="noopener noreferrer">App Store</a>'
              f'<a href="{html.escape(CONTACT)}" target="_blank" rel="noopener noreferrer">お問い合わせ</a></footer>')
    script = '<script defer src="../assets/next/detail.js"></script>'
    sheet = '<link rel="stylesheet" href="../assets/detail.css">'
    for path in sorted((ROOT / "apps").glob("*.html")):
        source = page = path.read_text(encoding="utf-8")
        icon = ROOT / "apps" / re.search(r'<img src="([^"]+)"[^>]*class="main-app-icon"', page).group(1)
        color = floor_color(flat_icon(icon)) if icon.is_file() else [222, 222, 219]
        title = html.unescape(re.search(r'<h1 class="app-name-title">(.*?)</h1>', page, re.S).group(1)).strip()
        # Half-width characters take about half the room of kana; long titles wrap onto two lines.
        length = sum(.6 if ord(c) < 256 else 1 for c in title)
        length = max(8, length / 2 + 1.5) if length > 13 else max(5, length + .3)
        body = f'<body style="--tint:#{bytes(color).hex()};--light:#{bytes(stage_light(color)).hex()};--len:{length:.1f}">'
        for pattern, new in ((r"<body[^>]*>", body), (r"<header\b.*?</header>", header), (r"<footer\b.*?</footer>", footer)):
            page, count = re.subn(pattern, lambda _: new, page, flags=re.S)
            if count != 1:
                raise ValueError(f"Check {pattern} in {path.name}")
        if script not in page:
            page = page.replace(sheet, sheet + "\n    " + script, 1)
        if page != source:
            path.write_text(page, encoding="utf-8")


def main():
    apps = json.loads((ROOT / "data/apps.json").read_text())
    apps.sort(key=lambda a: (a["releaseDate"], a["id"]))
    ratings = json.loads((ROOT / "data/ratings.json").read_text())["counts"]
    rows = math.ceil(len(apps) / COLS)
    atlas = Image.new("RGB", (COLS * CELL, rows * CELL), "white")
    data, shots, broad = [], [], []
    for i, app in enumerate(apps):
        flat = flat_icon(ROOT / artwork(app))
        atlas.paste(flat, (i % COLS * CELL, i // COLS * CELL))
        name = app.get("shortName", app["name"].partition(" - ")[0])
        words = " ".join((app["name"], app.get("keywords", ""), app["subtitle"], app["desc"], app["categoryName"]))
        links = [[label, app[key]] for key, label in (
            ("googlePlayUrl", "Google Play"), ("androidTestUrl", "Androidテスター案内"),
            ("officialUrl", "公式サイト")) if app.get(key)]
        # "at" is the app's place in the icon atlas and in shots.json, on every page.
        data.append({"id": app["id"], "at": i, "name": name, "sub": app["subtitle"], "desc": app["desc"],
                     "url": app["url"], "date": app["releaseDate"][:10], "cat": app["category"],
                     "catName": app["categoryName"], "words": words, "rate": ratings.get(app["id"], 0),
                     "links": links, "color": floor_color(flat), "light": stage_light(floor_color(flat))})
        # The detail page is the source for screenshots; the size suffix is chosen in the browser.
        detail = (ROOT / "apps" / f"{app['id']}.html").read_text()
        shots.append([u.rsplit("/", 1)[0].removeprefix(THUMBS) for u in re.findall(r'<img[^>]+src="([^"]+)"', detail)
                      if u.startswith(THUMBS) and "/320x480bb" in u][:8])
        broad.append("screenshots-slider landscape" in detail)
    out = ROOT / "assets/next"
    out.mkdir(exist_ok=True)
    atlas.save(out / "icons.webp", quality=84, method=6)
    (out / "shots.json").write_text(json.dumps(shots, separators=(",", ":")))

    write_page("index.html", data, [card(i, a, data[i], artwork(a)) for i, a in reversed(list(enumerate(apps)))],
               CATEGORIES.items(),
               TITLE="Ibuki Yoshida | アプリ・ゲーム公式サイト", IMAGE="assets/features/mylog.webp",
               ABOUT="Ibuki Yoshidaのアプリ・ゲーム公式サイト。つくったアプリとゲームを、触れる3Dで。",
               BODY="", HERE="", SEARCH="#store", HEADING="Ibuki Yoshida", LINES="Ibuki|Yoshida",
               THINGS="アプリ", GROUP="カテゴリ", SORT="")

    # The multiplayer page is the same stage with the games only, in their recommended order.
    place = {a["id"]: i for i, a in enumerate(apps)}
    games = sorted((a for a in apps if a.get("multiplayer")), key=lambda a: a["multiplayer"]["order"])
    entries = []
    for app in games:
        entry, game = data[place[app["id"]]], app["multiplayer"]
        entries.append({**entry, "sub": game["summary"], "cat": " ".join(game["modes"]), "catName": game["playerCount"],
                        "words": " ".join((entry["words"], game["summary"], game["playerCount"], *(t["label"] for t in game["tags"])))})
    write_page("multiplayer.html", entries, [card(i, a, entries[i], artwork(a), entries[i]["catName"], peek(a, shots[entries[i]["at"]], broad[entries[i]["at"]]))
                for i, a in enumerate(games)],
               MODES.items(), TITLE="みんなで遊ぶ | Ibuki Yoshida", IMAGE="assets/features/planet.jpg",
               ABOUT="友達や家族と楽しめるゲーム。協力、対戦、1台で集まって。",
               BODY=' class="play"', HERE=' aria-current="page"', SEARCH="index.html#store",
               HEADING="みんなで遊ぶ", LINES="みんなで|遊ぶ", THINGS="ゲーム", GROUP="遊び方",
               SORT='<option value="best">おすすめ順</option>')
    dress_details()
    print(f"index.html: {len(apps)} apps, multiplayer.html: {len(games)} games, atlas {(out / 'icons.webp').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
