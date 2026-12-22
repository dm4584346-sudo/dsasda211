// Only SoundCloud hostnames are sent, never stream URLs, cookies or API keys.
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use serde_json::Value;
use std::{
    collections::HashMap,
    net::{Ipv4Addr, SocketAddr},
    sync::{LazyLock, Mutex},
    time::{Duration, Instant},
};

pub(super) struct Resolver;
type Cache = HashMap<String, (Instant, Vec<SocketAddr>)>;
static CACHE: LazyLock<Mutex<Cache>> = LazyLock::new(Default::default);
static DNS: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_millis(2200))
        .build()
        .expect("DNS client")
});

fn scoped(host: &str) -> bool {
    ["soundcloud.com", "sndcdn.com", "soundcloud.cloud"]
        .iter()
        .any(|&suffix| {
            host == suffix || host.strip_suffix(suffix).is_some_and(|s| s.ends_with('.'))
        })
}
fn public(ip: &Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    !(a == 0
        || a >= 224
        || ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_documentation()
        || (a == 100 && (64..128).contains(&b))
        || (a == 192 && (b == 0 || (b == 88 && c == 99)))
        || (a == 198 && (b == 18 || b == 19)))
}

fn parse(host: &str, data: &Value) -> Option<(u64, Vec<SocketAddr>)> {
    let q = &data["Question"][0];
    if data["Status"].as_u64() != Some(0)
        || q["type"].as_u64() != Some(1)
        || !q["name"]
            .as_str()?
            .trim_end_matches('.')
            .eq_ignore_ascii_case(host)
    {
        return None;
    }
    let mut ttl = 120;
    let mut ips = Vec::new();
    for row in data["Answer"].as_array()? {
        if row["type"].as_u64() != Some(1) {
            continue;
        }
        if let Some(ip) = row["data"]
            .as_str()
            .and_then(|v| v.parse::<Ipv4Addr>().ok())
            .filter(public)
        {
            ttl = ttl.min(row["TTL"].as_u64().unwrap_or(0));
            let addr = SocketAddr::from((ip, 0));
            if !ips.contains(&addr) {
                ips.push(addr);
            }
        }
    }
    (!ips.is_empty()).then_some((ttl, ips))
}
async fn lookup(host: &str) -> Option<Vec<SocketAddr>> {
    if let Some((until, ips)) = CACHE.lock().ok()?.get(host) {
        if Instant::now() < *until {
            return (!ips.is_empty()).then(|| ips.clone());
        }
    }
    // Avoid waiting on a failed resolver for every segment of the same stream.
    let (ttl, ips) = query(host).await.unwrap_or_else(|| (30, Vec::new()));
    if ttl > 0 {
        let mut cache = CACHE.lock().ok()?;
        if cache.len() >= 128 {
            cache.clear()
        }
        cache.insert(
            host.into(),
            (Instant::now() + Duration::from_secs(ttl), ips.clone()),
        );
    }
    (!ips.is_empty()).then_some(ips)
}
async fn query(host: &str) -> Option<(u64, Vec<SocketAddr>)> {
    let response = DNS
        .get("https://cloudflare-dns.com/dns-query")
        .query(&[("type", "A"), ("name", host)])
        .header("Accept", "application/dns-json")
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let bytes = response.bytes().await.ok()?;
    parse(host, &serde_json::from_slice(&bytes).ok()?)
}
impl Resolve for Resolver {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let host = name.as_str();
            if scoped(host) {
                if let Some(ips) = lookup(host).await {
                    return Ok(Box::new(ips.into_iter()) as Addrs);
                }
            }
            let ips = tokio::net::lookup_host((host, 0))
                .await?
                .collect::<Vec<_>>();
            Ok(Box::new(ips.into_iter()) as Addrs)
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn automatic_without_settings_and_failed_cache_falls_back() {
        let host = "test.sndcdn.com";
        let ip = SocketAddr::from(([8, 8, 8, 8], 0));
        let expires = Instant::now() + Duration::from_secs(30);
        CACHE.lock().unwrap().insert(host.into(), (expires, vec![ip]));
        let result = Resolver.resolve(host.parse().unwrap()).await.unwrap();
        assert_eq!(result.collect::<Vec<_>>(), vec![ip]);
        CACHE.lock().unwrap().insert(host.into(), (expires, vec![]));
        assert!(lookup(host).await.is_none());
        CACHE.lock().unwrap().remove(host);
        let mut local = Resolver.resolve("localhost".parse().unwrap()).await.unwrap();
        assert!(local.any(|addr| addr.ip().is_loopback()));
    }

    #[test]
    fn only_public_sc_answers() {
        assert!(scoped("api-v2.soundcloud.com") && scoped("cf-media.sndcdn.com"));
        assert!(
            !scoped("soundcloud.com.example.org")
                && !scoped("notsoundcloud.com")
                && !scoped("cloudflare-dns.com")
        );
        let data = serde_json::json!({"Status":0,"Question":[{"type":1,"name":"soundcloud.com."}],
            "Answer":[{"type":1,"data":"127.0.0.1"},{"type":1,"data":"10.2.3.4"},{"type":1,"data":"8.8.8.8","TTL":600}]});
        assert!(parse("sndcdn.com", &data).is_none());
        let (ttl, ips) = parse("soundcloud.com", &data).unwrap();
        assert_eq!(ttl, 120);
        assert_eq!(ips.len(), 1);
        assert_eq!(ips[0].to_string(), "8.8.8.8:0");
    }
}
