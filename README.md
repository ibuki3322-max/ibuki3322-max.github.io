# アプリ掲載情報の更新

`data/apps.json` がトップページと「みんなで遊ぶ」の掲載情報です。アプリの追加時は `apps/<id>.html` に詳細ページを用意してください。

- `name` は正式名称、`shortName` はカード用の短い名前です。省略すると正式名称の「 - 」より前を使います。
- `subtitle` は一覧の短い紹介文、`desc` はおまかせ表示の紹介文です。`keywords` に読み仮名や別名を空白区切りで追加できます。
- `featured` が有効な作品はおすすめ順で先頭に並びます。新着順には `releaseDate` を使います。
- 「みんなで遊ぶ」に掲載する作品には `multiplayer` を設定します。`order` が表示順、`modes` が絞り込み項目、`playerCount` が人数、`summary` が紹介文です。
- 公式サイト、Androidテスター案内、Google Play へのリンクはそれぞれ `officialUrl`、`androidTestUrl`、`googlePlayUrl` に設定します。

編集後、プロジェクトのルートで次を実行します。

```sh
python3 scripts/build_site.py
```

トップページ `index.html` は `scripts/next.html` から `scripts/build_next.py` が生成します（Pillow が必要です）。3D の動きは `assets/next/next.js`、見た目は `assets/next/next.css` にあります。`assets/next/` のアイコン画像とスクリーンショット一覧も同時に作り直します。スクリーンショットは詳細ページの画像から読み取ります。

`multiplayer.html` は `scripts/library.html` と `scripts/symbols.svg` から生成します。スタイルは `assets/library.css`、検索・絞り込み・お気に入りは `assets/library.js` にあります。お気に入りと表示形式は同じブラウザのローカルストレージに保存されます。

ビルド時に `assets/apps-data.js`、`sitemap.xml`、`robots.txt` も再生成します。詳細ページの本文と画像は別途編集し、共通の見た目は `assets/detail.css` で調整します。

## 特集の動きと関連アプリ

特集の切り替えは `assets/library.js` と `assets/library.css`、押したときの反応とページ間のフェードは `assets/motion.css` で調整します。ページ遷移を有効にする `@view-transition` は、外部スタイルの読み込みを待たずに適用できるよう、各 HTML の `head` に置いています。動きを減らす設定ではアニメーションを無効にします。

`data/related.json` で、詳細ページのアプリ ID ごとに紹介する作品の ID を表示順に3件指定します。自分自身・重複・掲載終了の ID は除外し、足りない場合は同じカテゴリや遊び方を優先して補います。新しい詳細ページには、関連アプリを載せる場所に次のコメントを入れてください。

```html
<!-- related:start -->
<!-- related:end -->
```

ビルドでコメントの間だけを更新します。タイトル、紹介文、アイコンは掲載データから反映されます。

## 画像

一覧では `assets/icons/<id>-<icon URLのSHA256先頭8桁>.jpg` に縮小画像があれば使用します。画像がない場合やストアのアイコンURLが変わった場合は `icon` の指定をそのまま使います。

特集の順番とコピーは `scripts/build_site.py` の `FEATURES` にあり、画像は `assets/features/` にあります。mylog は公式ロゴとストアのショート・ルーム画面、Planet Land はストアの1枚目の画像を使います。「みんなで遊ぶ」にはそのページに掲載されている特集作品だけを表示します。サイト共通のロゴは `assets/mark.svg` です。

## 人気ランキング

通常は日本の App Store の評価件数順です。取得日時点のデータを `data/ratings.json` に保存します。次のコマンドで全掲載アプリの最新データを取得し、サイトを再生成できます。取得が不完全な場合は保存しません。

```sh
python3 scripts/update_rankings.py --ratings
```

実績で並べる場合は [App Store Connect の「売上とトレンド」](https://developer.apple.com/jp/help/app-store-connect/measure-app-performance/download-and-view-reports) から、対象期間の売上概要レポートを取得します。金額などを含む元ファイルは公開ディレクトリの外に置きます。

```sh
python3 scripts/update_rankings.py --sales ~/Downloads/sales.txt.gz
```

Apple のタブ区切りテキストか、その gzip 形式に対応します。日次・週次・月次などのレポートを複数選ぶ場合は、期間に重複や空きがない連続したファイルをスペース区切りで指定します。実行ごとに対象期間を置き換えます。

掲載アプリの全地域の初回ダウンロードを集計します。[Apple の製品タイプ](https://developer.apple.com/help/app-store-connect/reference/reporting/product-type-identifiers) の 1、1F、1T の正の Units が対象です。再ダウンロード、更新、アプリ内課金、返金行は含めません。公開用の `data/download-order.json` に保存するのは期間とアプリIDごとの並び順だけです。

実績の取り込み後は「人気ランキング」がダウンロード順になり、「評価件数順」も並び替えメニューから選べます。どちらも表示中の作品内で同数は同順位とし、0件や集計対象外の作品には順位を付けません。
