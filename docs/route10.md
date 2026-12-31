# 国道10号　加治木駅前〜照国神社前

「DRIVE」で車両と操作方法を選び、「国道10号」から出発地点を指定します。リセットで出発地点に戻れます。道路の両端では自動的に減速します。市街地の交差点から側道や駐車場には進入できません。信号は演出で、車両を停止させる機能はありません。

| 出発地点 | 方向 | 見どころ |
| --- | --- | --- |
| [加治木駅前](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=kajiki) | 鹿児島 | 網掛橋、東岩原の右折 |
| [森南](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=aira) | 鹿児島 | 宮島北、姶良小入口、白銀橋、池島 |
| [池島](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=ikeshima) | 加治木 | 白銀橋から帖佐への戻り |
| [脇元](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=wakimoto) | 鹿児島 | 重富から海岸への移り変わり |
| [竜ヶ水](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=ryugamizu) | 鹿児島 | 錦江湾沿いのカーブ |
| [仙巌園前](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=iso) | 鹿児島 | 磯から鳥越トンネルへ |
| [照国神社前](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=terukuni) | 加治木 | 西郷隆盛銅像前、鶴丸城跡前を通る市街地 |

## 道路の精度

地図上の加治木駅前交差点から照国神社前交差点までを実寸スケールで構成しました。上下線の経路から共通の中心線を作り、約2 mごとに11,902点を配置しました。ゲーム内中心線は約23.78 kmです。北東の加治木から南西の鹿児島へ向かう方向を基準にしています。距離表示はゲーム内の中心線に沿って測っています。

- **地図から取得**　道路の平面線形、上下線の間隔、車線数・進行方向のタグ、橋とトンネルの区間、交差点名、信号と横断歩道の位置、接続道路の向き、建物の輪郭、日豊本線の一部、海岸線。
- **補間と推定**　標高は地形から求め、川とトンネルでは前後を補間しています。カーブと縦断勾配を平滑化し、車線切替部をすり付けています。車線幅、中央分離帯、路肩、横断勾配、停止線、案内標識、照明、信号機の位置・向き・周期は現地実測値と一致する保証がありません。地図にない情報は省略または規則的に配置しています。
- **簡易表現**　建物の高さ・外装、広告や店舗看板、植栽、海岸と遠景は簡略化しています。交差点名が表示されても、名称の由来となった施設や銅像まで造形しているとは限りません。道路沿いの一般車や歩行者は未実装です。実際の道路案内には使用できません。

## 出典・再生成

- 道路、交差点、建物、沿道、鉄道、海岸線は [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) のデータを Overpass API 経由で取得して加工しました。派生データベース [kagoshima.json](../js/tracks/r10/kagoshima.json) と [outline.js の座標列](../js/tracks/r10/outline.js) を [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) で提供します。
- 地形は国土地理院の[標高タイル](https://maps.gsi.go.jp/development/ichiran.html)を加工して作成しました。走行用の標高、16 m間隔の近景と125 m間隔の遠景で解像度が異なります。
- 配信版は地図を同梱し、コース選択時に読み込みます。走行中の外部地図サービスへの接続は不要です。描画範囲は走行位置に合わせて約256 m単位で入れ替えます。

生成スクリプトは Python 3、NumPy、SciPy を使います。リポジトリ直下から実行できます。外部データの内容やタグは取得時期によって変わります。再生成時は差分と経路を確認してください。

```sh
root="$(pwd)"
cache="$(mktemp -d)"
cd "$cache"
python3 "$root/tools/r10/download.py"
python3 "$root/tools/r10/build.py"
cd "$root"
npm test
```

検証は中心線・車線幅・勾配、全線にわたる地表の突き出し、道路設備の位置、両端の停止を対象にしています。ブラウザー試験では7地点での加速とカメラの切り替え、両方向の接地、トンネル天井のカメラ制限を確認します。地図データの正しさや現在の現地との一致を判定するには、撮影時期を特定できる現地資料との照合が別途必要です。
