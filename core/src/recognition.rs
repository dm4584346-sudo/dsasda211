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

// Match the desktop protocol. Only a short acoustic signature leaves the device.
pub async fn shazam(d: &Value) -> R<Value> {
    let uri = d["uri"].as_str().unwrap_or("");
    let ms = d["samplems"].as_u64().unwrap_or(0);
    if !uri.starts_with("data:audio/vnd.shazam.sig;base64,") || uri.len() > 200_000 || !(1000..=14000).contains(&ms) {
        return Err(E::new("Не удалось создать отпечаток. Попробуйте ещё раз"));
    }
    let id = || uuid::Uuid::new_v4().to_string().to_uppercase();
    let url = format!("https://amp.shazam.com/discovery/v5/en/GB/iphone/-/tag/{}/{}?sync=true&webv3=true&sampling=true",id(),id());
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
    let payload = json!({"timezone":"UTC","timestamp":now,"signature":{"uri":uri,"samplems":ms},"context":{},"geolocation":{}});
    let mut res = NOREDIRECT.post(url).timeout(Duration::from_secs(15))
        .header("Content-Type","application/json").body(payload.to_string()).send().await
        .map_err(|_| E::new("Не удалось связаться с Shazam"))?;
    if res.status().as_u16()==429 { return Err(E::new("Лимит запросов Shazam. Повторите позже")); }
    if !res.status().is_success() { return Err(E::new("Shazam сейчас недоступен")); }
    let mut bytes=Vec::new();
    while let Some(chunk)=res.chunk().await.map_err(|_| E::new("Ошибка сети Shazam"))? {
        if bytes.len()+chunk.len()>1048576 { return Err(E::new("Слишком большой ответ Shazam")); }
        bytes.extend_from_slice(&chunk);
    }
    let v:Value=serde_json::from_slice(&bytes).map_err(|_| E::new("Некорректный ответ Shazam"))?;
    Ok(match v["track"]["title"].as_str().filter(|t| !t.is_empty()) {
        Some(title)=>json!({"title":title,"artist":v["track"]["subtitle"].as_str().unwrap_or("")}),
        None=>Value::Null,
    })
}
