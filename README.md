# LogicFilter Controller

LogicFilterのインタラクティブなパラメータのチェックのためのツール。ぶっちゃけわかりづらいグループ・サブグループもこれで明解!

![LogicFilter Controller の macOS 版。左にパラメータ編集欄、右にトリガー回路図を表示](docs/images/logicfilter-controller-macos.png)

GUIの処理を、Tauri 2に依存しています。OSのWEBレンダラーを流用するためです。

ui/index.html はブラウザ単体でプレビューできます。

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

## CLI で回路図を SVG に出力

Node.js 22 以降で実行できます。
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

<!-- ### Per32 の LUT 境界

「Per32 の LUT 境界」をオンにすると、CPU 版の `per32::Plan(pack=true)` と同じ手順で前段 LUT を配置します。図は時刻補正と窓処理を終えた **1 ビン** の判定です。入力をクリックすると、配線の色と親式の結果（TRIG）が変わります。図の下の `uint32_t* TimeRegion` 欄には、左端の G31 から右端の G0 までの 32 ビットを一列に並べ、8 ビットごとに太線で区切ります。成立したグループは緑の 1、それ以外は 0 です。印刷には TimeRegion 欄も含み、SVG には回路図だけを保存します。

**例 1　2 FEM の 4 信号を 1 枚に配置し、2 信号は直接入力**

![例 1。2 個の AND が同じ前段 LUT に入り、G0 と G1 の OR は枠外](docs/images/trigger-per32-example1.svg)

「Front LUT 0」の点線枠が前段 LUT（256 項目 × 32 bit）です。A～D を入力とし、`G0-0 = A AND B` と `G0-1 = C AND D` を別々に返します。枠の外で `G0 = G0-0 OR G0-1`、`G1 = E OR F` を作ります。直接入力だけの例 2 は前段 LUT が 0 枚です。

GUI の例 1 は A・B・E が ON で始まります。G0-0 の成立と直接入力 E により、TimeRegion 欄の G0 と G1 が 1 になり、親式 `G0 AND G1` は真です。CLI では全入力が OFF です。

**例 5　40入力コインシデンス（8入力×5組）**

2 台の FEM の ch 0～19 を合わせた 40 信号を、8 信号ずつ G0-0～G4-0 に割り当てます。親式は `0 & 1 & 2 & 3 & 4` です。全入力が ON で始まり、どの 1 信号を OFF にしても TRIG が 0 になります。「Per32 の LUT 境界」をオンにすると、前段 LUT が 5 枚表示されます。

**例 6　離れたチャンネルを同じ表に配置**

```sh
./logicfilter-diagram --per32 '0 & !1' \
  -s '(0-0 1 0 0) (0-0 1 1 0) (0-1 1 8 0) (0-1 1 9 0) (1 1 10 0)' \
  -o trigger-per32.svg
```

![例 6。ch 0・1・8・9 をFront LUT 0 の bit 0～3 へ配置し、ch 10 は G1 に直結](docs/images/trigger-per32.svg)

1 FEM でもチャンネル番号を 8 で割って区切ることはありません。2 個の AND に使う 4 信号が 1 枚に収まります。直接入力 E（ch 10）は LUT を通りません。GUI では A・B が ON で始まり、E を ON にすると `G0 AND NOT G1` が偽になります。

**例 7　2 枚の表から同じ TR ビットへ出力**

![例 7。ch 4 を共有する 5 入力 AND を 2 枚に分け、G0 の手前で OR](docs/images/trigger-per32-example7.svg)

ch 0～4 と ch 4～8 の AND は合わせて 9 信号なので別の表に入ります。ch 4（E と F）は Front LUT 0 の bit 4 と Front LUT 1 の bit 0 に入り、どちらをクリックしても連動します。両方の表の出力を枠外で OR して G0 を作ります。ch 9（K）は表を通らず G1 へ直結します。

**配置と評価の規則**

- 直接入力と、重複を除くと 1 信号だけの項は TR に直接送ります。2 信号以上の AND 項を、信号数が多い順、同数なら `trigger-signals` に初めて現れた順に、8 入力・32 出力以内で収まる最初の表に入れます。異なる信号が 9 個以上の AND は分割せずエラーにします。チャンネルは 0～255、親番号は 0～31 です。
- 項内は FEM ID、チャンネル、符号付きオフセットの数値順です。表に初めて入る信号に bit 0 から順に割り当てます。同じ表では同一信号を再利用し、別の表でも必要なら両方に登録します。C++ 版が区別する左右の窓幅は 4 項目の入力形式にないため、全信号で共通と仮定します。
- CPU 版では Indexed Mark が FEM ID とチャンネルから全宛先を引き、各ビンで表を引きます。成立した AND の宛先と直接入力をグループごとに OR して TimeRegion を作ります。全 FEM の処理後に「Parent LUT」の枠内で親式を評価します。親番号の最小から最大までの幅が 8 以下なら親表は 1 枚、広い場合は部分表と結合処理をまとめて表示します。
- 複数の信号が合流するときは OR ゲートの上に、1 本なら配線の上にグループ名（G0、G1 など）を表示します。分岐には丸印、未使用の親には `Unused` が付きます。
- 図では入力を直接切り替えてそのビンの真偽を確認できます。実際のヒット時刻からの窓処理や、HBF 内の立ち上がり時刻の抽出は行いません。CLI で信号を省略した場合は親式だけを表示します。 -->

### オプション

| 引数 | 内容 |
| --- | --- |
| `-e`, `--trigger-expression` | 式を位置引数の代わりに指定。AND は `&`、OR は `\|`、NOT は `!`。逆ポーランド記法では先頭に `RPN` を付けます。 |
| `-s`, `--trigger-signals` | `(グループ番号[-サブグループ番号] FEM_ID チャンネル オフセット)` を入力ごとに並べて指定します。 |
| `--per32` | 前段の AND 判定と入力ビット、枠外の直接入力と OR、TR と親式を描きます。 |
| `-o`, `--output` | SVG の保存先を指定します。`-` で標準出力に書き出します。 |
| `-h`, `--help` | 使い方を表示します。 |

式はシェルで解釈されないようシングルクォートで囲みます。
式だけなら G0〜G31 を直接入力として扱い、信号を指定すると GUI と同じように各入力とグループを展開します。
全入力は OFF です。`-o` を省略すると標準出力に SVG を書きます。
入力エラーは標準エラーに出し、終了コード 1 を返します。テストは `node test-cli.cjs` で実行できます。

<!-- 

## 仕様
起動時にデータベースからパラメータを取得する。編集欄にはビューアのローカルの初期例が表示される。
Pull（上向き）は Redis の最新値で編集欄を置き換える。
Push は即時実行。parameters:LogicFilter の trigger-signals と trigger-expression
が存在し、取得値と一致する場合だけ EVAL で同時更新し HMGET で照合する。
競合時は必要に応じて編集値をプリセットに保存してから Pull する。デバイス側の追従を前提とし、状態遷移や反映確認は行わない。
プリセットは端末内の `localStorage` に保存される。アプリ版とブラウザ版で保存先は異なる。 -->

## ライセンス

LogicFilter Controller は [MIT License](LICENSE) で公開しています。

本ソフトウェアをもとにした独自の開発・改変・再配布を歓迎します。
MIT License の条件に従って改変版を公開する際、開発者への個別の許可は不要です。

[同梱の Noto フォント](ui/circuit-fonts/) には SIL Open Font License 1.1 が適用されます。
