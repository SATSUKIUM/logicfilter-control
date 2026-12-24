# LogicFilter Controller

Tauri 2 と Rust。ui/index.html はブラウザ単体でプレビュー可能。
公開版を変更せず、回路図の circuit.js を同梱。プリセットは各環境の localStorage に保存する。

## 起動

Rust と Tauri 2 の OS 別ビルド依存を用意する。Linux では WebKitGTK 4.1 が必要。

```sh
cargo build --manifest-path src-tauri/Cargo.toml
# 未指定時はオフライン。下記は専用のテスト用 Redis がある場合の例
LF_REDIS_URL=redis://127.0.0.1:16379/2 src-tauri/target/debug/logicfilter-controller
```

起動時は右側のみ取得。左側はビューアの初期例。「DB から取得」は左側を置換し、
「DB 表示を更新」は右側だけを再取得する。右側は取得時点の値で自動購読はしない。

Push は即時実行。parameters:LogicFilter の trigger-signals と trigger-expression
が存在し、取得値と一致する場合だけ EVAL で同時更新し HMGET で照合する。
競合時は右側を更新し、差分を確認する。デバイス側の追従を前提とし、状態遷移や反映確認は行わない。

## テスト

- sh test-db.sh は redis-server、redis-cli、Cargo を使い、一時 Unix ソケットで書き込みと競合を検証する。
- node test-ui.cjs は Playwright と Chrome を使う。Redis 通信は模擬する。
