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

### オプション

| 引数 | 内容 |
| --- | --- |
| `-e`, `--trigger-expression` | 式を位置引数の代わりに指定。AND は `&`、OR は `\|`、NOT は `!`。逆ポーランド記法では先頭に `RPN` を付けます。 |
| `-s`, `--trigger-signals` | `(グループ番号[-サブグループ番号] FEM_ID チャンネル オフセット)` を入力ごとに並べて指定します。 |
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
