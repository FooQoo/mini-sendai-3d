# Mini Sendai 3D

仙台の地下鉄、JR、仙台空港鉄道、市バスが動く3Dの地図です。
[Mini Tokyo 3D](https://github.com/nagix/mini-tokyo-3d) をフォークし、地図を **OpenStreetMap** に、データを **仙台** に替えた、非公式の個人制作版です。

**公開ページ：<https://fooqoo.github.io/mini-sendai-3d/>**（ブラウザで動きます。登録は不要です）

*An unofficial fork of [Mini Tokyo 3D](https://github.com/nagix/mini-tokyo-3d) for Sendai, Japan, rendered with MapLibre GL JS and OpenStreetMap data instead of Mapbox. JR and Sendai Airport Transit times are estimates.*

> [!IMPORTANT]
> **JR と仙台空港鉄道の時刻は推定です。乗車の案内には使えません。**

## できること

- 地下鉄、JR、仙台空港鉄道、市バスを、今の時刻に合わせて動かす。市バスは配信されている車両の位置を使います
- 日付と時刻を選んで再生する（1倍から600倍）
- 電車やバスを追いかける（カメラの動きは8種類）
- 地上と地下の表示を切り替える。昼と夜で明るさが変わる
- 駅、列車、バスを選んで時刻を見る。駅を検索する

## 本家との違い

変更の全体は [PR #1](https://github.com/FooQoo/mini-sendai-3d/pull/1) で見られます。コミット履歴は本家のものを引き継いでいます。

| | 本家 | このフォーク |
|---|---|---|
| 地図を動かす部品 | Mapbox GL JS v3 | [MapLibre GL JS v5](https://maplibre.org/)。違いは [`src/maplibre.js`](src/maplibre.js) で吸収 |
| 地図のデータ | Mapbox（アクセストークンが必要） | [OpenFreeMap](https://openfreemap.org/) が配る OpenStreetMap（登録もトークンも不要） |
| 地図の見た目 | Mapbox 用のスタイル | [`scripts/sendai/gen-style.mjs`](scripts/sendai/gen-style.mjs) で書き直し |
| 空、霧、昼夜の明るさ | Mapbox の機能 | [`src/layers/sky-layer.js`](src/layers/sky-layer.js) で自作 |
| 交通データ | 首都圏 | 仙台（下の表） |

### できないこと

本家にあって、このフォークにないものです。

- 建物の影、街路樹、ランドマークの立体模型、細かい車線（Mapbox 用の素材のため）
- 経路検索（本家のサーバーが首都圏用のため）
- 列車の遅れと運行情報、飛行機、駅と路線の写真
- 雨雲や花火などの追加レイヤー。載せるものがないので、レイヤーのボタンも出しません

新幹線、特急、貨物列車も入っていません。iPhone などの実機での確認はまだです。

## <a name="data"></a>データの出典と利用条件

| 対象 | 内容 | 本物か推定か | 出典と条件 |
|---|---|---|---|
| 地下鉄 南北線・東西線 | 全列車の始発駅と終着駅の時刻 | 本物（2023年7月1日時点）。途中駅は計算で、1分ほどずれることがある | 仙台市オープンデータ、CC BY 4.0 |
| JR 各線 | 平日の1時間ごとの本数 | **時刻は推定**。本数を等間隔に並べたもので、土休日も平日の本数で動く | JR 東日本の駅の時刻表から本数を数えたもの |
| 仙台空港鉄道 空港アクセス線 | 同上 | **時刻は推定** | 同上。公式の時刻表は再利用の条件が示されていないため、使っていない |
| 仙台市バス | 時刻表と車両の位置 | 本物。**道筋は停留所を直線で結んだもの**（元のデータに道筋がないため） | 仙台市交通局、[公共交通オープンデータセンター](https://www.odpt.org/)、CC BY 4.0 |
| 線路の形 | 駅と駅を結んだ曲線 | **おおよその形** | 下の駅の位置から計算 |
| 駅の位置 | 緯度経度 | 本物（仙台駅はおおよそ） | English Wikipedia、CC BY-SA 4.0 |
| 地図 | 道路、建物、地名など | 本物 | © OpenStreetMap contributors（ODbL）、© OpenMapTiles、OpenFreeMap |

市バスの時刻表は、版の日付を [`src/configs.js`](src/configs.js) の `gtfsVersions` に並べています。今あるのは2027年1月8日の版までで、その後にダイヤが変わったら追加が必要です。

交通事業者はこのアプリに関わっていません。表示内容の問い合わせはしないでください。

## 動かし方

Node.js 22 で確かめています。APIキーやトークンは要りません。

```sh
npm install
npm run build-all-pages   # build/ に公開用のファイルができる
npm run dev               # http://localhost:9966
```

`npm run dev` は `build/data` を読むので、先に `build-all-pages` を実行してください。

地図の見た目と交通データは、次の2つで作り直せます。

```sh
node scripts/sendai/gen-style.mjs
node scripts/sendai/gen-data.mjs
```

公開ページは、`build/` の中身を `gh-pages` ブランチに置いたものです。`master` を変えただけでは、公開ページは変わりません。

## 本家の文書

次の文書は本家のもので、首都圏と Mapbox を前提にしています。仙台版には当てはまらない所があります。

- [README-upstream.md](README-upstream.md)：本家の README（英語）
- `docs/`、`USER_GUIDE-*.md`、`DEVELOPER_GUIDE-*.md`：本家のガイド（英語、日本語、中国語、フランス語）

## ライセンス

コードは本家と同じ [MIT License](LICENSE) で、著作権表示も本家のものをそのまま残しています。

`data/` と `scripts/sendai/` のデータは、上の表の出典ごとの条件に従います。駅の位置をもとにしたデータは CC BY-SA 4.0 です。
