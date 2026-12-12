//! AudD accepts a short recording in its base64 "audio" form field.
use crate::{app::app, http::NOREDIRECT, js::{E, R}, vault};
use serde_json::{json, Value};
use std::{fs, time::Duration, sync::Mutex};
static KEY_UPDATE: Mutex<()> = Mutex::new(());

fn token() -> Option<String> {
    let dir = &app().data;
    fs::read(dir.join("audd.enc")).ok().and_then(|b| vault::decrypt(dir, &b))
}
pub fn configured() -> Value { json!(token().is_some()) }
pub fn configure(key: &str) -> R<Value> {
    let _guard = KEY_UPDATE.lock().unwrap();
    let dir = &app().data;
    let file = dir.join("audd.enc");
    if key.is_empty() {
        if file.exists() { fs::remove_file(file).map_err(|_| E::new("Не удалось удалить ключ"))?; }
        return Ok(json!(false));
    }
    if key.len() > 256 || !key.bytes().all(|b| b.is_ascii_graphic()) {return Err(E::new("Проверьте ключ AudD"));}
    let sealed = vault::encrypt(dir, key).ok_or_else(|| E::new("Не удалось сохранить ключ"))?;
    let tmp = dir.join("audd.tmp");
    fs::write(&tmp, sealed).and_then(|_| fs::rename(tmp,file)).map_err(|_| E::new("Не удалось сохранить ключ"))?;
    Ok(json!(true))
}
pub async fn identify(audio: &str) -> R<Value> {
    let key = token().ok_or_else(|| E::new("Добавьте ключ AudD"))?;
    if audio.is_empty() || audio.len() > 2_000_000 {return Err(E::new("Нужен короткий фрагмент музыки"));}
    let form = url::form_urlencoded::Serializer::new(String::new()).append_pair("api_token",&key).append_pair("audio",audio).finish();
    let res = NOREDIRECT.post("https://api.audd.io/").timeout(Duration::from_secs(25))
        .header("Content-Type","application/x-www-form-urlencoded")
        .body(form).send().await
        .map_err(|_| E::new("Не удалось связаться с AudD"))?;
    let bytes = res.bytes().await.map_err(|_| E::new("Ответ AudD не получен"))?;
    let body: Value = serde_json::from_slice(&bytes).map_err(|_| E::new("Некорректный ответ AudD"))?;
    if body["status"] != "success" {return Err(E::new("AudD отклонил запрос. Проверьте ключ и лимит запросов."));}
    let r = &body["result"];
    Ok(match r["title"].as_str() {
        Some(title) => json!({"title":title,"artist":r["artist"].as_str().unwrap_or("")}),
        None => Value::Null
    })
}
