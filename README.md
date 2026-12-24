# LogicFilter Controller

Tauri 2 と Rust。ui/index.html はブラウザ単体でプレビュー可能。
公開版を変更せず、回路図の circuit.js を同梱。プリセットは各環境の localStorage に保存する。

## 起動

Rust と Tauri 2 の OS 別ビルド依存を用意する。Linux では WebKitGTK 4.1 が必要。

### macOS

Finder ではリポジトリ直下の `LogicFilter Controller.app` を開く。
黒い exec アイコンのファイルは単体の実行ファイル。ローカル用の .app を再生成する場合は Tauri CLI 2 を使用する。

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

起動時は下部の Redis 表示のみ取得し、編集欄にはビューアの初期例を表示する。
Pull（上向き）は Redis の最新値で編集欄を置き換える。Redis 表示は取得時点の値で自動購読はしない。

Push は即時実行。parameters:LogicFilter の trigger-signals と trigger-expression
が存在し、取得値と一致する場合だけ EVAL で同時更新し HMGET で照合する。
競合時は必要に応じて編集値をプリセットに保存してから Pull する。デバイス側の追従を前提とし、状態遷移や反映確認は行わない。

## テスト

- sh test-db.sh は redis-server、redis-cli、Cargo を使い、一時 Unix ソケットで書き込みと競合を検証する。
- node test-ui.cjs は Playwright と Chrome を使う。Redis 通信は模擬する。

## アプリアイコン

原画は `ui/icon.svg`。macOS で librsvg の rsvg-convert と iconutil を使い、
`sh build-icons.sh` で Tauri 用の PNG と ICNS を再生成できる。
