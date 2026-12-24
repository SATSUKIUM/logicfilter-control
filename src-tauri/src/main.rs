use std::time::Duration;
type Pair = [String; 2];
const KEY: &str = "parameters:LogicFilter";
const SCRIPT: &str = r#"
local v=redis.call('HMGET',KEYS[1],'trigger-signals','trigger-expression')
if v[1]~=ARGV[1] or v[2]~=ARGV[2] then return 0 end
redis.call('HSET',KEYS[1],'trigger-signals',ARGV[3],'trigger-expression',ARGV[4])
return 1
"#;
fn transfer(uri: &str, change: Option<[Pair; 2]>) -> Result<Pair, String> {
    let timeout = Duration::from_secs(3);
    let mut conn = redis::Client::open(uri)
        .and_then(|c| c.get_connection_with_timeout(timeout))
        .map_err(|_| "Redis 接続失敗")?;
    conn.set_read_timeout(Some(timeout))
        .and_then(|_| conn.set_write_timeout(Some(timeout)))
        .map_err(|_| "通信設定失敗")?;
    if let Some([old, new]) = change {
        if new.iter().any(|s| s.trim().is_empty()) {
            return Err("空の値です".into());
        }
        let ok: i32 = redis::cmd("EVAL")
            .arg(SCRIPT)
            .arg(1)
            .arg(KEY)
            .arg(&old[..])
            .arg(&new[..])
            .query(&mut conn)
            .map_err(|_| "Push 結果不明。DB を再確認してください")?;
        if ok != 1 {
            return Err("DB が変更されました。再取得してください".into());
        }
    }
    let (s, e): (String, String) = redis::cmd("HMGET")
        .arg(KEY)
        .arg("trigger-signals")
        .arg("trigger-expression")
        .query(&mut conn)
        .map_err(|_| "DB 読取失敗。キーと両フィールドを確認してください")?;
    Ok([s, e])
}
#[tauri::command]
fn destination() -> String {
    let Ok(uri) = std::env::var("LF_REDIS_URL") else {
        return "オフライン".into();
    };
    let Ok(client) = redis::Client::open(uri) else {
        return "接続先不明".into();
    };
    let info = client.get_connection_info();
    format!("{} / DB {}", info.addr, info.redis.db)
}
#[tauri::command]
async fn parameters(change: Option<[Pair; 2]>) -> Result<Pair, String> {
    let uri = std::env::var("LF_REDIS_URL").map_err(|_| "LF_REDIS_URL 未設定（オフライン）")?;
    tauri::async_runtime::spawn_blocking(move || transfer(&uri, change))
        .await
        .map_err(|_| "通信処理失敗")?
}
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![parameters, destination])
        .run(tauri::generate_context!())
        .expect("Tauri");
}
#[test]
fn roundtrip() {
    let uri = std::env::var("LF_TEST_SOCKET").unwrap();
    assert!(uri.starts_with("/tmp/lf-test-"));
    let uri = format!("redis+unix://{uri}?db=2");
    let old = transfer(&uri, None).unwrap();
    let new = ["0 0xc0a80101 1 0".into(), "0".into()];
    assert_eq!(
        transfer(&uri, Some([old.clone(), new.clone()])).unwrap(),
        new
    );
    assert!(transfer(&uri, Some([old.clone(), old])).is_err());
    assert_eq!(transfer(&uri, None).unwrap(), new);
}
