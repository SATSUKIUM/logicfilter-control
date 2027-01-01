# LogicFilter Controller

LogicFilter のトリガー条件を回路図で確認・編集するためのツールです。
ぶっちゃけわかりづらいグループ・サブグループもこれで明解！

![LogicFilter Controller の macOS 版。左にパラメータ編集欄、右にトリガー回路図を表示](docs/images/logicfilter-controller-macos.png)

- パラメータを編集すると、回路図がその場で更新されます。
- 入力信号をクリックして、どの組み合わせでトリガーが成立するかを試せます。
- 回路図を SVG や PDF として保存できます。
- デスクトップ版では Redis 上のパラメータを読み書きできます。

## とりあえず使ってみる

リポジトリをダウンロードし、手元の `ui/index.html` をブラウザで開いてください。ビルドも Redis も不要です。

最初に表示される「例 1　サブグループとグループ」では、A・B・E が ON で **TRIG = 1** です。

1. 回路図の **A** をクリックして OFF にします。A と B の組が成立しなくなり、**TRIG = 0** になります。
2. A は OFF のまま、**C** と **D** を順にクリックします。両方が ON になると、**TRIG = 1** に戻ります。

「例に戻す」を押すと、パラメータと入力信号が初期状態に戻ります。

## グループとサブグループ

A を OFF にしたままでもトリガーが成立するのは、G0 に **A と B**、**C と D** という 2 通りの組み合わせがあるからです。

![例 1 の初期状態。A と B で G0、E で G1 が成立し、TRIG は 1](docs/images/trigger-example1.svg)

### trigger-signals

入力信号を 1 つずつ `(グループ番号[-サブグループ番号] FEM_ID チャンネル オフセット)` の形式で指定します。
例 1 では、上から順に図の A〜F に対応します。

```text
(0-0 0xc0a80101 0 0)
(0-0 0xc0a80102 0 -2)
(0-1 0xc0a80101 1 0)
(0-1 0xc0a80102 1 0)
(1 0xc0a80101 2 0)
(1 0xc0a80102 2 0)
```

- **サブグループ内は AND**。同じ `0-0` を指定した A と B が両方 ON になると、G0-0 が成立します。
- **グループ内は OR**。G0-0 と G0-1 のどちらかが成立すれば、G0 が成立します。
- **サブグループ番号を省くと直接入力**。E と F はどちらも `1` を指定しているので、どちらか一方が ON なら G1 が成立します。

### trigger-expression

グループ番号（0〜31）を `&`（AND）、`|`（OR）、`!`（NOT）で結びます。
例 1 の式は `0 & 1` です。入力信号まで展開すると、次のようになります。

```text
G0-0 = A AND B
G0-1 = C AND D
G0   = G0-0 OR G0-1
G1   = E OR F
TRIG = G0 AND G1
```

逆ポーランド記法でも、同じ条件を `RPN 0 1 &` と書けます。

## デスクトップ版

### ビルドと起動

デスクトップ版は Tauri 2 を使い、OS の WebView で画面を表示します。
[Tauri 公式の事前準備](https://v2.tauri.app/ja/start/prerequisites/)に沿って Rust と OS ごとの依存パッケージを用意してください。Linux では WebKitGTK 4.1 が必要です。

macOS と Linux では、リポジトリのルートで次のコマンドを実行します。

```sh
cargo build --manifest-path src-tauri/Cargo.toml
./src-tauri/target/debug/logicfilter-controller
```

### Redis との接続

環境変数 `LF_REDIS_URL` を指定しなければオフラインで起動します。
次はローカルのテスト用 Redis（ポート 16379、DB 2）に接続する例です。

```sh
LF_REDIS_URL=redis://127.0.0.1:16379/2 ./src-tauri/target/debug/logicfilter-controller
```

起動時の編集欄には設定例が入っています。Redis の値を編集するときは、まず **Pull** で読み込んでください。
**Push は確認なしで Redis に書き込みます。** 詳しくは [Redis の読み書きと競合時の対処](docs/redis.md)を参照してください。

## CLI で回路図を SVG に出力

Node.js 22 以降があれば、リポジトリのルートから `./logicfilter-diagram` を実行できます。

### 使用例

G0 が ON で、かつ「G1 が ON または G2 が OFF」のときにトリガーが成立する回路です。

```sh
./logicfilter-diagram '0 & (1 | !2)' -o circuit.svg
```

![0 & (1 | !2) の回路図](docs/images/trigger-circuit.svg)

式だけを渡すとグループが図の入力になります。`--trigger-signals` も渡すと、各チャンネルからの配線を描けます。
CLI ではすべての入力が OFF の状態で出力されます。

```sh
./logicfilter-diagram --trigger-expression '0 & !1' \
  --trigger-signals '(0-1 10 1 0) (0-1 10 2 -1) (1 10 3 0)' > channels.svg

./logicfilter-diagram 'RPN 0 1 &' -o rpn.svg
```

### オプション

| 引数 | 内容 |
| --- | --- |
| `-e`, `--trigger-expression` | 位置引数の代わりにトリガー式を指定します。 |
| `-s`, `--trigger-signals` | 入力信号を空白または改行で区切って指定します。 |
| `--per32` | Per32 の LUT 境界と入力ビット番号を表示します。 |
| `-o`, `--output` | SVG の保存先を指定します。省略時または `-` のときは標準出力に書き出します。 |
| `-h`, `--help` | 使い方を表示します。 |

式はシェルで解釈されないようシングルクォートで囲んでください。
入力に誤りがあると、標準エラーにメッセージを出して終了コード 1 を返します。

## Per32 の LUT 表示

「Per32 の LUT 境界」をオンにすると、どの AND 条件を同じルックアップテーブル（LUT）で判定するかが点線の枠でわかります。
図の下には、各グループの成立を表す 32 ビットの `TimeRegion` が表示されます。

[Per32 の回路図の読み方と LUT の配置規則](docs/per32.md)

## ライセンス

LogicFilter Controller は [MIT License](LICENSE) で公開しています。

本ソフトウェアをもとにした独自の開発・改変・再配布を歓迎します。
MIT License の条件に従って改変版を公開する際、開発者への個別の許可は不要です。

[同梱の Noto フォント](ui/circuit-fonts/) には SIL Open Font License 1.1 が適用されます。
