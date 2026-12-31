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

「Per32 の LUT 境界」をオンにすると、前段の AND とグループの OR を分けた論理図（Logical view）を表示します。入力の ON/OFF は切り替え後も保持されます。「図を拡大」で編集欄を畳めます。SVG 保存・印刷にも点線が反映されます。図中の表記は英語です。

**例 1　サブグループとグループ**

![G0-0 と G0-1 の AND を同じ点線で囲み、G0 と G1 の OR を枠外に示した例 1](docs/images/trigger-per32-example1.svg)

- 青緑の点線は 1 枚の前段 LUT で評価できる AND 判定をまとめて囲みます。例 1 は A～D の 4 信号で 2 個の AND が収まるので、前段は 1 枠（`4/8 inputs`）です。`G0-0 = A AND B` と `G0-1 = C AND D` の出力は、枠外の OR ゲートで合流して `TR[0]` に入ります。
- E と F は直接入力です。前段枠を通らず、`TR[1] = E OR F` になります。直接入力だけの例 2 では前段枠はありません。
- 紫の点線は親式の評価を囲みます。例 1 では `G0 AND G1` です。親式で同じビットを複数回参照する場合、丸印が分岐点です。丸印のない交差は接続を表しません。参照しない出力には `Unused` と表示します。

**例 6　1 FEM で 2 つの SubTR を使う場合**

```sh
./logicfilter-diagram --per32 '0 & !1' \
  -s '(0-0 1 0 0) (0-0 1 1 0) (0-1 1 8 0) (0-1 1 9 0) (1 1 10 0)' \
  -o trigger-per32.svg
```

![例 6 の CLI 出力。全入力が OFF の状態で前段LUTを青緑、親LUTを紫の点線で表示](docs/images/trigger-per32.svg)

この例では ch 0・1 と ch 8・9 が別の固定区画に属するため、合計 4 入力でも前段が 2 枠に分かれます。親式は `G0 AND NOT G1` です。`TR[0]` には 2 つの SubTR の AND 判定が入り、`TR[1]` には E だけが入ります。GUI では例 6 を選ぶと A と B が ON になります。CLI では全入力が OFF です。

**論理図と実装の対応**

- 1 FEM、チャンネル 0～39、同じチャンネルに異なるオフセットがない場合、`ch / 8`（整数除算）ごとに AND を同じ枠にまとめます。8 入力を超える AND や、固定区画をまたぐ AND はエラーになります。
- 例 1 のように複数 FEM などで固定区画が決まらない場合は、図示用の配置を計算します。入力数の多い AND から順に、8 入力以内に収まる最初の枠に追加します。FEM・チャンネル・オフセットが同じ信号は枠内で 1 入力と数えます。直接入力は枠外です。枠数は配置例であり、最小枚数や実機への割り当てを保証しません。
- C++ 版 Per32 のベンチマークは 1 FEM の 40 ch を 8 ch ごとに分け、5 枚の表（各 256 項目 × 32 bit）を確保します。初期化時に SubTR 番号、入力マスク、親番号を指定します。GUI の信号定義を自動で詰め直す機能はありません。同じ SubTR の複数の項が同じ親ビットを立てる場合、表の生成時に OR が反映されます。単独入力も 1 ビットの条件として登録できます。異なる SubTR の出力は Mark で TR に OR されます。図ではこれらを論理式に展開するため、枠外の OR が必ず個別の命令になるわけではありません。
- 親式が参照する最小・最大のグループ番号を含む幅が 8 以下なら親表は 1 枚です。「4 × 1 bit」は 4 通りの入力ごとに真偽値を 1 つ返す意味で、C++ 版の格納型は 1 項目あたり `uint8_t` です。幅が 8 を超える場合は複数表と結合処理をまとめて囲みます。信号を省略した CLI 出力では親側だけを表示します。

### オプション

| 引数 | 内容 |
| --- | --- |
| `-e`, `--trigger-expression` | 式を位置引数の代わりに指定。AND は `&`、OR は `\|`、NOT は `!`。逆ポーランド記法では先頭に `RPN` を付けます。 |
| `-s`, `--trigger-signals` | `(グループ番号[-サブグループ番号] FEM_ID チャンネル オフセット)` を入力ごとに並べて指定します。 |
| `--per32` | サブグループの AND と親式を点線で囲み、グループの OR は枠外に描きます。 |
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
