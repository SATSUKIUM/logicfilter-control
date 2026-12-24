# LogicFilter Controller

LogicFilterのインタラクティブなパラメータのチェックのためのツール。ぶっちゃけわかりづらいグループ・サブグループもこれで明解!

![LogicFilter Controller の macOS 版。左にパラメータ編集欄、右にトリガー回路図を表示](docs/images/logicfilter-controller-macos.png)

OSのWEBレンダラーを使うためにTauri 2(GUI)に依存しています。ui/index.html はブラウザ単体でプレビュー可能。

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
