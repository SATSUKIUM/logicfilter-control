# LogicFilter Controller

LogicFilterのインタラクティブなパラメータのチェックのためのツール。ぶっちゃけわかりづらいグループ・サブグループもこれで明解!

![LogicFilter Controller の macOS 版。左にパラメータ編集欄、右にトリガー回路図を表示](docs/images/logicfilter-controller-macos.png)

OSのWEBレンダラーを使うためにTauri 2(GUI)に依存しています。ui/index.html はブラウザ単体でプレビュー可能。

## CLI で回路図を SVG に出力

Node.js 22 以降で実行できます。npm install、Tauri、Redis は不要です。
リポジトリのルートで `node --version` を確認し、`./logicfilter-diagram --help` で使い方を表示できます。
`node` が PATH にない場合は、`/path/to/node ./logicfilter-diagram --help` のように Node.js の実行ファイルを直接指定してください。

### 使用例

```sh
./logicfilter-diagram '0 & (1 | !2)' -o circuit.svg

./logicfilter-diagram --trigger-expression '0 & !1' \
  --trigger-signals '(0-1 10 1 0) (0-1 10 2 -1) (1 10 3 0)' > channels.svg

./logicfilter-diagram 'RPN 0 1 &' -o rpn.svg
```

最初の例は G0 が ON で、かつ「G1 が ON または G2 が OFF」のときに TRIG が ON になる回路です。

![0 & (1 | !2) の回路図](docs/images/trigger-circuit.svg)

### Per32 の LUT 境界

GUI の「例 6　Per32（2つの前段LUT）」で A、B だけを ON にした回路を開けます。
「Per32 の LUT 境界」を切り替えると、同じ入力状態で通常の回路図と比較できます。「図を拡大」で編集欄を畳んで図を広げられます。SVG 保存・印刷にも点線が反映されます。画面の言語にかかわらず、図中の表記は英語です。

```sh
./logicfilter-diagram --per32 '0 & !1' \
  -s '(0-0 1 0 0) (0-0 1 1 0) (0-1 1 8 0) (0-1 1 9 0) (1 1 10 0)' \
  -o trigger-per32.svg
```

![例 6 の CLI 出力。全入力が OFF の状態で前段LUTを青緑、親LUTを紫の点線で表示](docs/images/trigger-per32.svg)

- 青緑の点線は SubTR ごとの前段LUT（8 bit 入力、256 項目、各 32 bit）です。各表の中でサブグループの AND と同じ親への OR を評価します。単独入力も 1 入力の項です。
- 中央の配線は TimeRegion の各ビットへの書き込みを表します。例 6 の `TR[0]` は SubTR 0 の `A AND B` と SubTR 1 の `C AND D` を OR ゲートで合流させます。`TR[1]` は SubTR 1 の E だけで決まるので直結します。
- 親式が同じビットを複数回参照する場合は、灰色または緑の丸で分岐を示します。丸のない交差は接続を表しません。親式が参照しない出力には `Unused` と表示します。
- 紫の点線は集約後の親ビットに対する式の評価です。例 6 は G0 AND NOT G1 です。「4 × 1 bit」は 4 通りの入力に対して真偽値を 1 つ返す意味で、C++ 版の格納型は 1 項目あたり `uint8_t` です。参照する最小・最大のグループ番号を含む幅が 8 以下なら 1 表、超える場合は複数表と結合処理をまとめて囲みます。信号を省略した CLI 出力では親側だけを表示します。

1 FEM でチャンネルが 0～39、同じチャンネルに異なるオフセットがない場合は、Per32 の `ch / 8`（整数除算）で 5 区画に分け、使用する区画を描きます。区画をまたぐ AND はそのままでは 1 表に収まりません。
他の設定では FEM・チャンネル・オフセットの組を 1 入力とし、入力を共有する AND 群をまとめて、大きい順に空きのある区画に置く仮配置（`Example layout`）を示します。これは図示用で、実機への割り付けやデコーダの設定変更は行いません。
1 区画に収まらない AND 群や、この仮配置で 5 区画を超えた場合は理由を表示します。通常表示に戻すと元の回路を確認できます。

### オプション

| 引数 | 内容 |
| --- | --- |
| `-e`, `--trigger-expression` | 式を位置引数の代わりに指定。AND は `&`、OR は `\|`、NOT は `!`。逆ポーランド記法では先頭に `RPN` を付けます。 |
| `-s`, `--trigger-signals` | `(グループ番号[-サブグループ番号] FEM_ID チャンネル オフセット)` を入力ごとに並べて指定します。 |
| `--per32` | Per32 の前段LUTと親LUTを点線で囲みます。 |
| `-o`, `--output` | SVG の保存先を指定します。`-` で標準出力に書き出します。 |
| `-h`, `--help` | 使い方を表示します。 |

式はシェルで解釈されないようシングルクォートで囲みます。
式だけなら G0〜G31 を直接入力として扱い、信号を指定すると GUI と同じように各入力とグループを展開します。
全入力は OFF です。`-o` を省略すると標準出力に SVG を書きます。
入力エラーは標準エラーに出し、終了コード 1 を返します。テストは `node test-cli.cjs` で実行できます。

## 起動

Rust と Tauri 2 の OS 別ビルド依存を用意する。Linux では WebKitGTK 4.1 が必要。

### macOS
リポジトリ直下の `LogicFilter Controller.app` を開く。
ローカル用の .app を再生成する場合は Tauri CLI 2 を使用する。

```sh
cargo tauri build --debug --bundles app
app="LogicFilter Controller.app"
ditto "src-tauri/target/debug/bundle/macos/$app" "$app"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
open "$app"
```

### Linux またはターミナルからの起動

```sh
cargo build --manifest-path src-tauri/Cargo.toml
# 未指定時はオフライン。下記は専用のテスト用 Redis がある場合の例
LF_REDIS_URL=redis://127.0.0.1:16379/2 src-tauri/target/debug/logicfilter-controller
```

## 仕様
起動時にデータベースからパラメータを取得する。編集欄にはビューアのローカルの初期例が表示される。
Pull（上向き）は Redis の最新値で編集欄を置き換える。
Push は即時実行。parameters:LogicFilter の trigger-signals と trigger-expression
が存在し、取得値と一致する場合だけ EVAL で同時更新し HMGET で照合する。
競合時は必要に応じて編集値をプリセットに保存してから Pull する。デバイス側の追従を前提とし、状態遷移や反映確認は行わない。
プリセットは端末内の `localStorage` に保存される。アプリ版とブラウザ版で保存先は異なる。

## ライセンス

LogicFilter Controller は [MIT License](LICENSE) で公開しています。

本ソフトウェアをもとにした独自の開発・改変・再配布を歓迎します。
MIT License の条件に従って改変版を公開する際、開発者への個別の許可は不要です。

[同梱の Noto フォント](ui/circuit-fonts/) には SIL Open Font License 1.1 が適用されます。
