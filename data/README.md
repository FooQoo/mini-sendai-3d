# 仙台のデータ

このフォルダーの JSON は `node scripts/sendai/gen-data.mjs` が作ります。直接は編集しません。

- `train-timetables/sendaisubway-*.json`：仙台市オープンデータ「地下鉄時刻表」（2023年7月1日時点）を加工。CC BY 4.0。始発駅と終着駅の時刻は本物で、途中駅の時刻は計算です。
- `train-timetables/jr-east-*.json`、`sat-airport.json`：平日の1時間ごとの本数から作った**推定の時刻**です。実際の列車の時刻ではありません。列車の種別に「時刻は推定」と入れてあります。
- `stations.json`、`coordinates.json`：駅の位置は English Wikipedia（CC BY-SA 4.0）。線路は駅の間を曲線で結んだおおよその形です。
