use crate::{http::NOREDIRECT, js::{E,R}};
use serde_json::{json,Value};
use std::time::Duration;

pub async fn catalog(query: &str, page: u64) -> R<Value> {
    let query: String = query.chars().take(80).collect();
    let response = NOREDIRECT.get("https://wallhaven.cc/api/v1/search")
        .query(&[("q",query.as_str()), ("purity","100"), ("categories","111"),
                 ("sorting",if query.is_empty() {"toplist"} else {"relevance"}),
                 ("page",&page.clamp(1,100).to_string())])
        .timeout(Duration::from_secs(15)).send().await
        .and_then(|r|r.error_for_status()).map_err(|_|E::new("Каталог обоев временно недоступен"))?;
    let bytes=response.bytes().await.map_err(|_|E::new("Не удалось прочитать каталог"))?;
    let body:Value=serde_json::from_slice(&bytes).map_err(|_|E::new("Некорректный каталог"))?;
    let rows:Vec<_>=body["data"].as_array().into_iter().flatten()
        .filter(|r|r["purity"]=="sfw").filter_map(|r|{
            let url=r["path"].as_str()?;let thumb=r["thumbs"]["small"].as_str()?;
            if !url.starts_with("https://w.wallhaven.cc/full/") || !thumb.starts_with("https://th.wallhaven.cc/") {return None;}
            Some(json!({"url":url,"thumb":thumb,"name":r["id"],"resolution":r["resolution"]}))
        }).take(24).collect();
    Ok(json!({"items":rows,"more":page<body["meta"]["last_page"].as_u64().unwrap_or(page)}))
}
