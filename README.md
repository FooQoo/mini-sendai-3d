# Mini Sendai 3D

[Mini Tokyo 3D](https://github.com/nagix/mini-tokyo-3d)（作：草薙 昭彦さん / Akihiko Kusanagi、MIT License）をフォークし、地図を **OpenStreetMap** に、データを **仙台** に替えた、非公式の個人制作版です。

公開ページ：<https://fooqoo.github.io/mini-sendai-3d/>

*An unofficial fork of Mini Tokyo 3D for Sendai, Japan, rendered with MapLibre GL JS and OpenStreetMap data instead of Mapbox.*

本家の説明は [README-upstream.md](README-upstream.md) にあります。コミット履歴も本家のものをそのまま引き継いでいます。

> **JR と仙台空港鉄道の時刻は推定です。乗車の案内には使えません。**

## 本家から変えたところ

本家との差は [`master...sendai-osm`](https://github.com/FooQoo/mini-sendai-3d/compare/master...sendai-osm) で見られます。`master` は本家と同じ状態のままです。

| | 本家 | このフォーク |
|---|---|---|
| 地図を動かす部品 | Mapbox GL JS v3 | [MapLibre GL JS v5](https://maplibre.org/)（BSD-3-Clause）。差は [`src/maplibre.js`](src/maplibre.js) で吸収 |
| 地図のデータ | Mapbox（アクセストークンが必要） | [OpenFreeMap](https://openfreemap.org/) が配る OpenStreetMap（登録もトークンも不要） |
| 地図の見た目 | Mapbox 専用のスタイル | [`scripts/sendai/gen-style.mjs`](scripts/sendai/gen-style.mjs) で書き直し |
| 空、霧、昼夜の明るさ | Mapbox の機能 | [`src/layers/sky-layer.js`](src/layers/sky-layer.js) で自作 |
| 雨雲のレイヤー | 別配布のプラグイン（Mapbox の内部を書き換えて動く） | [`src/plugins/precipitation-plugin.js`](src/plugins/precipitation-plugin.js) で書き直し。色の対応表は [mapbox-gl-rain-layer](https://github.com/nagix/mapbox-gl-rain-layer)（MIT）から |
| 交通データ | 首都圏 | 仙台（下の表） |

### なくなったもの

- 建物の影、街路樹、ランドマークの立体模型、細かい車線（Mapbox 専用の素材のため）
- 経路検索（本家のサーバーが首都圏用のため）
- 遅れや運行情報、飛行機、駅と路線の写真

## <a name="data"></a>データ

| 対象 | 内容 | 本物か推定か | 出典 |
|---|---|---|---|
| 地下鉄 南北線・東西線 | 全列車の始発駅と終着駅の時刻 | 本物（2023年7月1日時点）。途中駅は1分ほどずれることがある | 仙台市オープンデータ、CC BY 4.0 |
| JR 各線 | 平日の1時間ごとの本数 | **時刻は推定**。本数を等間隔に並べ、土休日も平日の本数で動かしている | JR 東日本の駅の時刻表から本数を数えたもの |
| 仙台空港鉄道 空港アクセス線 | 同上 | **時刻は推定** | 同上。公式サイトの時刻表は再利用の条件が示されていないため、使っていない |
| 仙台市バス | 時刻表と車両の位置 | 本物。**道筋は停留所を直線で結んだもの**（元のデータに道筋がないため） | 仙台市交通局、[公共交通オープンデータセンター](https://www.odpt.org/)、CC BY 4.0 |
| 線路の形 | 駅と駅を結んだ曲線 | **おおよその形** | 下の駅の位置から計算 |
| 駅の位置 | 緯度経度 | 本物（仙台駅はおおよそ） | English Wikipedia、CC BY-SA 4.0 |
| 雨雲 | 気象レーダーの観測（10分ごと） | 本物。約1km四方の粗さ | [Weather data by RainViewer](https://www.rainviewer.com/)。個人と教育目的に限り無料で、キーは不要 |
| 地図 | | | © OpenStreetMap contributors（ODbL）、OpenMapTiles、OpenFreeMap |

新幹線、特急、貨物列車は入っていません。

交通事業者はこのアプリに関わっていません。表示内容の問い合わせはしないでください。

## 動かし方

```sh
npm install
npm run build-all-pages   # build/ に公開用のファイルができる
npm run dev               # http://localhost:9966
```

地図の見た目と交通データは、次の2つで作り直せます。

```sh
node scripts/sendai/gen-style.mjs
node scripts/sendai/gen-data.mjs
```

公開ページは `build/` の中身を `gh-pages` ブランチに置いたものです。

## ライセンス

コードは本家と同じ [MIT License](LICENSE) です。元の著作権表示（© Akihiko Kusanagi）を残しています。`data/` と `scripts/sendai/` のデータは、上の表の出典ごとの条件に従います。駅の位置をもとにしたデータは CC BY-SA 4.0 です。
