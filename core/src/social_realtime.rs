use super::{ev, pull, session, BASE, KEY, ROOM_CHANGE, ROOM_EPOCH, ST};
use crate::js::J;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use std::time::Duration;
use tokio::time::{sleep, timeout, Instant};
use tokio_tungstenite::{
    connect_async_with_config,
    tungstenite::{protocol::WebSocketConfig, Message},
};

const HEARTBEAT: Duration = Duration::from_secs(25);
const FALLBACK: Duration = Duration::from_secs(2);

#[derive(Debug, PartialEq, Eq)]
enum Event {
    Joined,
    Changed,
    Heartbeat,
    Retry,
    Ignore,
}

fn event(message: &Value, topic: &str, heartbeat_ref: Option<&str>) -> Event {
    let name = message["event"].as_str().unwrap_or_default();
    let status = message["payload"]["status"].as_str();
    let reference = message["ref"].as_str();
    match (message["topic"].as_str(), name) {
        (Some("phoenix"), "phx_reply") if reference.is_some() && reference == heartbeat_ref => {
            if status == Some("ok") {
                Event::Heartbeat
            } else {
                Event::Retry
            }
        }
        (Some(channel), "phx_reply") if channel == topic && reference == Some("join") => {
            if status == Some("ok") {
                Event::Joined
            } else {
                Event::Retry
            }
        }
        (Some(channel), "postgres_changes") if channel == topic => Event::Changed,
        (Some(channel), "phx_close" | "phx_error") if channel == topic => Event::Retry,
        (Some(channel), "system") if channel == topic && status == Some("error") => Event::Retry,
        _ => Event::Ignore,
    }
}

fn frame(topic: &str, event: &str, payload: Value, reference: &str) -> Message {
    Message::Text(
        json!({"topic": topic, "event": event, "payload": payload, "ref": reference})
            .to_string()
            .into(),
    )
}

async fn listen(id: &str, revision: u64, failures: &mut u32) -> Option<()> {
    let session_token = || session().map(|value| value.g("access_token").s());
    let token = session_token()?;
    let topic = format!("realtime:wave-room:{id}");
    let url = format!(
        "{}/realtime/v1/websocket?apikey={KEY}&vsn=1.0.0",
        BASE.replacen("https://", "wss://", 1)
    );
    let config = WebSocketConfig::default()
        .max_message_size(Some(256 * 1024))
        .max_frame_size(Some(256 * 1024));
    let (mut socket, _) = timeout(
        Duration::from_secs(4),
        connect_async_with_config(url, Some(config), true),
    )
    .await
    .ok()?
    .ok()?;
    let join = frame(
        &topic,
        "phx_join",
        json!({
            "config": {"broadcast": {"self":false}, "presence": {"key":""}, "postgres_changes": [
                {"event":"UPDATE", "schema":"public", "table":"wave_rooms", "filter":format!("id=eq.{id}")}
            ]},
            "access_token": token,
        }),
        "join",
    );
    timeout(Duration::from_secs(4), socket.send(join))
        .await
        .ok()?
        .ok()?;
    let mut next_fetch = Instant::now() + FALLBACK;
    let mut next_heartbeat = Instant::now() + HEARTBEAT;
    let mut sequence = 0u64;
    let mut pending = None;
    let mut joined = false;
    loop {
        tokio::select! {
            incoming = socket.next() => {
                match incoming?.ok()? {
                    Message::Text(body) => {
                        let Ok(message) = serde_json::from_str(&body) else { continue };
                        match event(&message, &topic, pending.as_deref()) {
                            Event::Joined => { joined = true; next_fetch = Instant::now(); }
                            Event::Changed if joined => next_fetch = next_fetch.min(Instant::now() + Duration::from_millis(100)),
                            Event::Heartbeat => pending = None,
                            Event::Retry => return None,
                            _ => {}
                        }
                    }
                    Message::Ping(_) => { timeout(Duration::from_secs(4), socket.flush()).await.ok()?.ok()?; }
                    Message::Close(_) => return None,
                    _ => {}
                }
            }
            _ = tokio::time::sleep_until(next_fetch) => {
                reconcile(revision, failures).await;
                if !joined || session_token().as_deref() != Some(&token) { return None; }
                next_fetch = Instant::now() + Duration::from_secs(10);
            }
            _ = tokio::time::sleep_until(next_heartbeat) => {
                if pending.is_some() { return None; }
                sequence += 1;
                let reference = sequence.to_string();
                timeout(Duration::from_secs(4), socket.send(frame("phoenix", "heartbeat", json!({}), &reference))).await.ok()?.ok()?;
                pending = Some(reference);
                next_heartbeat = Instant::now() + HEARTBEAT;
            }
        }
    }
}

async fn reconcile(revision: u64, failures: &mut u32) {
    if pull().await.is_ok() {
        *failures = 0;
        return;
    }
    *failures = failures.saturating_add(1);
    if *failures == 3 && ROOM_EPOCH.load(Ordering::SeqCst) == revision {
        let mut state = ST.lock().unwrap();
        if state.connected {
            state.connected = false;
            ev("connection", json!(false));
        }
    }
}

pub(super) async fn watch_room(id: String, revision: u64) {
    let changed = ROOM_CHANGE.notified();
    tokio::pin!(changed);
    changed.as_mut().enable();
    if ROOM_EPOCH.load(Ordering::SeqCst) != revision {
        return;
    }
    tokio::select! {
        _ = changed => {},
        _ = async {
            let mut failures = 0;
            loop {
                let _ = listen(&id, revision, &mut failures).await;
                let reconnect_at = Instant::now() + Duration::from_secs(if failures > 2 { 45 } else { 20 });
                while Instant::now() < reconnect_at {
                    sleep(if failures > 2 { Duration::from_secs(6) } else { FALLBACK }).await;
                    reconcile(revision, &mut failures).await;
                }
            }
        } => {},
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_the_current_room_and_matching_control_replies() {
        let topic = "realtime:wave-room:abc";
        let message = |topic, name, reference, status| json!({"topic": topic, "event": name, "ref": reference, "payload": {"status": status}});
        assert_eq!(
            event(&message(topic, "phx_reply", "join", "ok"), topic, None),
            Event::Joined
        );
        assert_eq!(
            event(&message(topic, "phx_reply", "join", "error"), topic, None),
            Event::Retry
        );
        assert_eq!(
            event(&message(topic, "postgres_changes", "", ""), topic, None),
            Event::Changed
        );
        assert_eq!(
            event(
                &message("another room", "postgres_changes", "", ""),
                topic,
                None
            ),
            Event::Ignore
        );
        assert_eq!(
            event(
                &message("phoenix", "phx_reply", "3", "ok"),
                topic,
                Some("2")
            ),
            Event::Ignore
        );
        assert_eq!(
            event(
                &message("phoenix", "phx_reply", "3", "ok"),
                topic,
                Some("3")
            ),
            Event::Heartbeat
        );
    }
}
