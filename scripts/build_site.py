#!/usr/bin/env python3
"""Build every generated page and the sitemap from data/apps.json."""
import hashlib
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://ibuki3322-max.github.io/"
DEVELOPER = "https://apps.apple.com/jp/developer/ibuki-yoshida/id1856209051"
CONTACT = "https://docs.google.com/forms/d/e/1FAIpQLSd3NmPGv1L-OEMnfr9B0gs6ubL4zYANLWrEcu4JwKeKsnhr8Q/viewform?usp=dialog"
CATEGORIES = {
    "game": "ゲーム", "lifestyle": "ライフスタイル",
    "productivity": "仕事・学習", "photo": "写真・音楽",
    "utility": "ツール",
}
MODES = {"coop": "協力する", "versus": "対戦する", "local": "1台で遊ぶ"}
escape = html.escape


def artwork(app):
    # A new App Store image URL automatically invalidates the local thumbnail.
    digest = hashlib.sha256(app["icon"].encode()).hexdigest()[:8]
    path = f'assets/icons/{app["id"]}-{digest}.jpg'
    return path if (ROOT / path).is_file() else app["icon"]


def related_card(app):
    title = escape(app.get("shortName", app["name"].partition(" - ")[0]))
    src = artwork(app)
    if src.startswith("assets/"):
        src = "../" + src
    return f"""                <a class="related-card" href="{app['id']}.html">
                    <img class="related-icon" src="{escape(src)}" alt="" loading="lazy" width="56" height="56">
                    <span class="related-info">
                        <strong class="related-title">{title}</strong>
                        <span class="related-subtitle">{escape(app['subtitle'])}</span>
                    </span>
                    <svg class="related-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
                </a>"""


def build_related(apps):
    # Only change the marked section. Detail copy and previews are maintained by hand.
    choices = json.loads((ROOT / "data/related.json").read_text(encoding="utf-8"))
    catalog = {a["id"]: a for a in apps}
    start, end = "<!-- related:start -->", "<!-- related:end -->"
    for path in (ROOT / "apps").glob("*.html"):
        source = path.read_text(encoding="utf-8")
        if start not in source and end not in source:
            continue
        if source.count(start) != 1 or source.count(end) != 1 or source.index(end) < source.index(start):
            raise ValueError(f"Check related section in {path.name}")
        current = catalog.get(path.stem, {})
        selected = []
        for aid in choices.get(path.stem, []):
            if aid in catalog and aid != path.stem and aid not in selected:
                selected.append(aid)
        # Fill gaps after a catalog change, preferring matching play styles.
        if len(selected) < 3:
            modes = set(current.get("multiplayer", {}).get("modes", []))

            def affinity(app):
                shared = modes.intersection(app.get("multiplayer", {}).get("modes", []))
                return (app["category"] == current.get("category"), len(shared), app["releaseDate"])

            for app in sorted(apps, key=affinity, reverse=True):
                if app["id"] != path.stem and app["id"] not in selected:
                    selected.append(app["id"])
                if len(selected) == 3:
                    break
        cards = "\n".join(related_card(catalog[aid]) for aid in selected[:3])
        block = f"""{start}
        <section class="detail-section" aria-labelledby="related-title">
            <h2 class="section-heading" id="related-title">関連アプリ</h2>
            <div class="related-grid">
{cards}
            </div>
        </section>
        {end}"""
        updated = source.partition(start)[0] + block + source.partition(end)[2]
        if updated != source:
            path.write_text(updated, encoding="utf-8")


def main():
    apps = json.loads((ROOT / "data/apps.json").read_text(encoding="utf-8"))
    ids = [app["id"] for app in apps]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate app IDs in data/apps.json")
    for app in apps:
        if not app["id"].isdigit() or not (ROOT / "apps" / f'{app["id"]}.html').is_file():
            raise ValueError(f'Missing detail page: {app["id"]}')
        game = app.get("multiplayer")
        if game and (not game["modes"] or not game["tags"]):
            raise ValueError(f'Incomplete multiplayer details: {app["id"]}')

    ratings = json.loads((ROOT / "data/ratings.json").read_text(encoding="utf-8"))
    for app in apps:
        app["ratings"] = ratings["counts"].get(app["id"])
    games = sorted((app for app in apps if app.get("multiplayer")), key=lambda app: app["multiplayer"]["order"])
    build_related(apps)
    import build_next  # imported here because it uses this module
    build_next.main()
    paths = ["", "multiplayer.html"] + [f"apps/{aid}.html" for aid in ids]
    sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n'
    sitemap += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    sitemap += "".join(f'  <url><loc>{SITE}{path}</loc></url>\n' for path in paths)
    (ROOT / "sitemap.xml").write_text(sitemap + "</urlset>\n", encoding="utf-8")
    (ROOT / "robots.txt").write_text(f'Sitemap: {SITE}sitemap.xml\n', encoding="utf-8")
    print(f"Built {len(apps)} apps, {len(games)} multiplayer games")


if __name__ == "__main__":
    main()
