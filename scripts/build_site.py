#!/usr/bin/env python3
"""Build the top page, the multiplayer catalog and the sitemap from data/apps.json."""
import hashlib
import html
import json
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://ibuki3322-max.github.io/"
DEVELOPER = "https://apps.apple.com/jp/developer/ibuki-yoshida/id1856209051"
CONTACT = "https://docs.google.com/forms/d/e/1FAIpQLSd3NmPGv1L-OEMnfr9B0gs6ubL4zYANLWrEcu4JwKeKsnhr8Q/viewform?usp=dialog"
CATEGORIES = {
    "game": ("ゲーム", "game"), "lifestyle": ("ライフスタイル", "lifestyle"),
    "productivity": ("仕事・学習", "productivity"), "photo": ("写真・音楽", "photo"),
    "utility": ("ツール", "utility"),
}
MODES = {"coop": ("協力して遊ぶ", "people"), "local": ("1台で遊ぶ", "game"),
         "versus": ("対戦する", "dice")}
FEATURES = {
    "6762878617": ("mylog", "mylog", "1時間ごとに2秒。日常をつないで、ひとつのVlogに。"),
    "6845123989": ("planet", "Planet Land", "最大8人で、釣りや畑仕事を楽しもう。"),
    "6827417955": ("wachapo", "わちゃぽ", "通話しながら遊べる、40種類以上のパーティーゲーム。"),
}
escape = html.escape


def icon(key):
    return f'<svg class="i i-{key}" aria-hidden="true"><use href="#{key}"/></svg>'


def artwork(app):
    # A new App Store image URL automatically invalidates the local thumbnail.
    digest = hashlib.sha256(app["icon"].encode()).hexdigest()[:8]
    path = f'assets/icons/{app["id"]}-{digest}.jpg'
    return path if (ROOT / path).is_file() else app["icon"]


def external(url, label, css=""):
    return f'<a class="{css}" href="{escape(url)}" target="_blank" rel="noopener noreferrer">{label}{icon("upRight")}</a>'


def render_card(app, multiplayer, index):
    loading = "eager" if index < 9 else "lazy"
    aid = app["id"]
    game = app.get("multiplayer") if multiplayer else None
    title = escape(app.get("shortName", app["name"].partition(" - ")[0]))
    subtitle = escape(game["summary"] if game else app["subtitle"])
    category = escape(game["playerCount"] if game else app["tag"])
    kind = "people" if game else app["category"]
    filters = " ".join(game["modes"]) if game else app["category"]
    links = "".join(external(app[key], name) for key, name in (
        ("officialUrl", "公式サイト"), ("androidTestUrl", "Androidテスター案内"),
        ("googlePlayUrl", "Google Play")) if app.get(key))
    more = (f'<details class="more"><summary aria-label="{title}の関連リンク" title="関連リンク">'
            f'{icon("more")}</summary><div class="extra">{links}</div></details>') if links else ""
    return f"""      <article class="card" data-app-id="{aid}" data-filter="{filters}" data-kind="{kind}">
        <a class="detail" href="apps/{aid}.html" aria-label="{escape(app['name'])} の詳細">
          <img src="{escape(artwork(app))}" alt="" width="76" height="76" loading="{loading}">
          <div class="copy"><h2>{title}</h2><p>{subtitle}</p></div>
        </a>
        <button class="like" type="button" aria-label="{title}をお気に入りに追加" aria-pressed="false">{icon('heart')}</button>
        <div class="bottom"><span>{icon(kind)}{category}</span>{more}{external(app['url'], '入手', 'get')}</div>
      </article>"""


def render_showcase(apps):
    slides, tabs = [], []
    for aid, (key, name, caption) in FEATURES.items():
        if aid not in apps:
            continue
        number = len(slides) + 1
        current = "true" if number == 1 else "false"
        inactive = "" if number == 1 else " inert"
        title, devices = name, ""
        scene = "planet.jpg" if key == "planet" else f"{key}.webp"
        if key == "planet":
            title = '友達と始める、<br>島ぐらし。'
        if key == "mylog":
            title = '<img src="assets/features/mylog-logo.png" alt="mylog" width="1024" height="464">'
            devices = """
          <div class="devices" aria-hidden="true">
              <div class="phone room"><img src="assets/features/mylog-room.jpg" alt=""></div>
              <div class="phone short"><img src="assets/features/mylog-short.jpg" alt=""></div>
            </div>"""
        url = escape(apps[aid]["url"])
        slides.append(f"""<article class="slide {key}" id="slide-{key}" data-current="{current}"{inactive}>
          <img class="scene" src="assets/features/{scene}" alt="{name if key == 'planet' else ''}" fetchpriority="{'high' if number == 1 else 'low'}">{devices}
          <div class="wrap pitch">
            <p class="eyebrow">FEATURED</p>
            <h2>{title}</h2>
            <p class="caption">{caption}</p>
            <div class="actions">
              <a class="primary" href="apps/{aid}.html" aria-label="{name}の詳細を見る">詳しく見る {icon('arrow')}</a>
              <a class="hero-store" href="{url}" target="_blank" rel="noopener noreferrer" aria-label="{name}をApp Storeで見る">{icon('apple')} App Store {icon('upRight')}</a>
            </div>
          </div>
        </article>""")
        tabs.append(f'<button type="button" aria-controls="slide-{key}" aria-pressed="{current}"><span>{number:02}</span>{name}</button>')
    return f"""<section id="featured" aria-label="注目の作品" aria-roledescription="カルーセル">
      <div class="stage" aria-live="polite">{"".join(slides)}</div>
      <div class="wrap pager">
        <div class="picks" style="--pick-count:{len(tabs)}">{"".join(tabs)}</div>
        <div class="arrows"><button type="button" aria-label="前の作品">{icon('arrow')}</button>
          <button type="button" aria-label="次の作品">{icon('arrow')}</button></div>
      </div>
    </section>""" if slides else ""


def build_page(apps, multiplayer=False):
    count = len(apps)
    page = "games" if multiplayer else "library"
    filename = "multiplayer.html" if multiplayer else "index.html"
    heading = "みんなで遊ぶ" if multiplayer else "アプリ一覧"
    title = "みんなで遊ぶ | Ibuki Yoshida" if multiplayer else "Ibuki Yoshida | アプリ・ゲーム公式サイト"
    lead = (f"友達や家族と楽しめる、全{count}本のゲーム。" if multiplayer else
            f"毎日をちょっと楽しくする、全{count}本のアプリ。")
    filters = {"all": ("すべて", "all"), **(MODES if multiplayer else CATEGORIES)}
    buttons = "".join(
        f'<button type="button" data-category="{key}" aria-pressed="{str(key=="all").lower()}">{icon(symbol)}{label}</button>'
        for key, (label, symbol) in filters.items())
    active = ' aria-current="page"'
    template = Template((ROOT / "scripts/library.html").read_text(encoding="utf-8"))
    html_text = template.substitute(
        page=page, heading=heading, count=count, title=title, description=f"Ibuki Yoshidaのアプリ・ゲーム公式サイト。{lead}",
        canonical=SITE + (filename if multiplayer else ""),
        image=SITE + ("assets/features/planet.jpg" if multiplayer else "assets/features/mylog.webp"),
        symbols=(ROOT / "scripts/symbols.svg").read_text(encoding="utf-8"),
        homeActive="" if multiplayer else active, gamesActive=active if multiplayer else "",
        homeIcon=icon("all"), gamesIcon=icon("game"), developer=DEVELOPER, contact=CONTACT,
        placeholder="ゲーム名や遊び方で検索" if multiplayer else "アプリ名やキーワードで検索",
        filterLabel="遊び方" if multiplayer else "カテゴリ", filters=buttons,
        cards="\n".join(render_card(app, multiplayer, i) for i, app in enumerate(apps)),
        showcase=render_showcase({a["id"]: a for a in apps}),
        grid=icon("all"), out=icon("upRight"), up=icon("arrow"),
        **{key: icon(key) for key in ("heart", "apple", "search", "dice", "sort", "down", "list", "close", "arrow")})
    (ROOT / filename).write_text(html_text, encoding="utf-8")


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
    build_page(games, multiplayer=True)
    ranking = ROOT / "data/download-order.json"
    downloads = json.loads(ranking.read_text(encoding="utf-8")) if ranking.exists() else None
    js = "// Generated by scripts/build_site.py from data/apps.json.\nconst APPS_DATA = "
    js += json.dumps(apps, ensure_ascii=False, separators=(",", ":")) + ";\n"
    js += f'const RATING_DATE = {json.dumps(ratings["date"])};\n'
    js += f'const DOWNLOADS = {json.dumps(downloads)};\n'
    (ROOT / "assets/apps-data.js").write_text(js, encoding="utf-8")
    paths = ["", "multiplayer.html"] + [f"apps/{aid}.html" for aid in ids]
    sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n'
    sitemap += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    sitemap += "".join(f'  <url><loc>{SITE}{path}</loc></url>\n' for path in paths)
    (ROOT / "sitemap.xml").write_text(sitemap + "</urlset>\n", encoding="utf-8")
    (ROOT / "robots.txt").write_text(f'Sitemap: {SITE}sitemap.xml\n', encoding="utf-8")
    print(f"Built {len(apps)} apps, {len(games)} multiplayer games")


if __name__ == "__main__":
    main()
