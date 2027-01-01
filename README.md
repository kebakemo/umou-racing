# UMOU Racing · Open Beta v0.1.5

[ブラウザでプレイ](https://kebakemo.github.io/umou-racing/) · [ドリフトコースですぐ走る](https://kebakemo.github.io/umou-racing/?play=1&course=circuit)

WebGL 対応ブラウザで開きます。矢印キーや画面の操作パネルで走行できます。カメラは画面上の視点ボタンで切り替えます。オンライン対戦は PeerJS の接続サービスと参加者のネットワークに依存します。

## 国道10号　鹿児島

[姶良小入口から走る](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=school) · [学校南側から国道へ](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=school-return) · [姶良・森南から走る](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=aira) · [宮島北から森南へ戻る](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=miyajima) · [加治木から全線を走る](https://kebakemo.github.io/umou-racing/?play=1&course=r10&spawn=kajiki) · [10の出発地点、再現範囲と出典](docs/route10.md)

加治木駅前〜照国神社前の本線約23.8 kmを両方向に走行できます。「DRIVE」から選べます。森南・宮島北・姶良小入口では国土地理院のオルソ画像を参照し、交差点の形状と路面標示を個別に調整しました。車線幅・路面標示や信号周期は推定を含みます。地図データは [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（ODbL 1.0）、地形は国土地理院の標高タイルを加工しています。

姶良小入口から学校南側の公道にも入れます。森南・宮島北・姶良小入口の周辺では、地図上の建物に店舗の外装と駐車場を加えました。外観や植栽の位置は推定です。国道10号の空と舗装には [Poly Haven の CC0 素材](docs/route10.md)を使用しています。

## 開発

リポジトリ直下で `python3 -m http.server 8000` を実行し、[ローカル版](http://localhost:8000/) を開きます。ES Modules の読み込みには HTTP が必要です。公開は main のルートを GitHub Pages で配信します。通常の変更にビルドは不要です。

| 場所 | 内容 |
| --- | --- |
| index.html と css/ | メニュー、走行画面、タッチ操作、静的スタイル |
| js/main.js と js/core/ | 初期化、240 Hz 固定ステップ、入力、テレメトリー |
| js/physics/ | タイヤ、駆動系、車体運動、路面勾配、プレイヤー |
| js/tracks/ | コース別生成、共通の沿道設備、コース切替 |
| js/graphics/ と js/vehicles/ | 描画、カメラ、遮蔽物、車両モデル |
| js/ui/ と js/i18n/ | 設定、HUD、日本語・英語 |
| js/ai/、js/modes/、js/network/、js/audio/ | AI、レース、通信、音声 |
| vendor/ | Three.js r128、PeerJS 1.5.5、ライセンス |

β21.07-R33 の初期化順を保つため、各モジュール先頭の副作用インポートが前段を読み込みます。循環参照を含むため、順序を変える場合は必ず起動テストを行ってください。新しい純粋関数は road.js などの独立したモジュールに追加できます。Tailwind の新しいクラスを使う場合だけ Node.js 環境で `npm install` と `npm run css` を実行します。

## 確認手順

- `npm test` で計時、路面、障害物、カメラの回帰テストを実行します。Node.js 22 以降を推奨します。
- Python の Playwright と Chromium を用意し、サーバー起動後に `python3 tests/browser.py http://localhost:8000/` を実行します。描画ループを停止して内蔵29項目と8ワールドの加速、視点切替、描画データを確認します。高速の分岐壁とトンネル、ドラッグの折り返しも検証します。WIP は対象外です。
- 描画と操作は実ブラウザでも確認してください。内蔵テスト5の定常円旋回はベース版から警告が残っています。RWDで一定アクセルと舵角を与えたときの旋回半径とヨーレート変動が目標範囲を外れます。

ニュルニュルの中心線データ © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（ODbL）。ライブラリの許諾文は vendor/ を参照してください。
