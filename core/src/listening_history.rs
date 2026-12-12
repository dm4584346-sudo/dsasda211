use crate::app::p;
use crate::js::{now_ms, E, J, R};
use crate::security::clean_track;
use crate::store::Store;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::sync::{Arc, LazyLock};

static HISTORY: LazyLock<Arc<Store>> = LazyLock::new(|| Store::open(p("listening-history.json"),
    json!({"tracks": {}, "plays": []})));
const DAY: f64 = 86_400_000.0;
const RETENTION: f64 = DAY * 550.0;

pub fn record(data: &Value) -> R<Value> {
    let track = clean_track(data.g("track"))?;
    let session = data.g("session").as_str().filter(|s| uuid::Uuid::parse_str(s).is_ok())
        .ok_or_else(|| E::new("Некорректная сессия воспроизведения"))?;
    if track.g("pod").truthy() { return Ok(Value::Null); }
    let id = track.g("id").s();
    let now = now_ms();
    {
        let mut history = HISTORY.lock();
        if history.g("plays").arr().iter().rev().take(100).any(|p| p[2].as_str() == Some(session)) {
            return Ok(Value::Null);
        }
        let plays = history["plays"].as_array_mut().ok_or_else(|| E::new("История недоступна"))?;
        plays.push(json!([now, id, session]));
        let remove = plays.partition_point(|p| p[0].n() < now - RETENTION).max(plays.len().saturating_sub(40_000));
        if remove > 0 { plays.drain(..remove); }
        let used: Option<HashSet<_>> = (remove > 0).then(|| plays.iter().filter_map(|p| p[1].as_str().map(String::from)).collect());
        if let Some(used) = used {
            if let Some(tracks) = history["tracks"].as_object_mut() { tracks.retain(|id, _| used.contains(id)); }
        }
        history["tracks"][id] = track;
    }
    HISTORY.save();
    Ok(Value::Null)
}

pub fn clear() -> R<()> {
    HISTORY.transaction(|history| {
        *history = json!({"tracks": {}, "plays": []});
        Ok(())
    }).map_err(|error| E::new(error.to_string()))
}

pub fn count() -> usize {
    HISTORY.lock().g("plays").arr().len()
}

pub fn recent() -> Value {
    let history = HISTORY.lock();
    let mut ids = HashSet::new();
    let mut recent = Vec::new();
    let cutoff = now_ms() - DAY;
    for play in history.g("plays").arr().iter().rev() {
        let id = play[1].s();
        let at = play[0].n();
        if ids.len() >= 100 && at < cutoff { break; }
        if ids.insert(id.clone()) {
            recent.push(json!({"at": at, "track": history.g("tracks").g(&id)}));
        }
    }
    Value::Array(recent)
}

pub fn memories(data: &Value) -> Value {
    let ranges: Vec<_> = data.g("ranges").arr().iter().take(3)
        .filter_map(|range| {
            let (start, end) = (range[0].as_f64()?, range[1].as_f64()?);
            (end > start && end - start <= 8.0 * DAY).then_some((start, end))
        }).collect();
    let history = HISTORY.lock();
    let mut tracks = BTreeMap::<String, usize>::new();
    let mut artists = BTreeMap::<String, usize>::new();
    let mut genres = BTreeMap::<String, usize>::new();
    let mut total = 0;
    for play in history.g("plays").arr() {
        let at = play[0].n();
        if !ranges.iter().any(|(start, end)| at >= *start && at < *end) { continue; }
        let id = play[1].s();
        let track = history.g("tracks").g(&id);
        if track.is_null() { continue; }
        total += 1;
        *tracks.entry(id).or_default() += 1;
        let mut credits: HashSet<_> = track.g("artists").arr().iter().map(|a| a.g("name").s()).filter(|s| !s.trim().is_empty()).collect();
        if credits.is_empty() && !track.g("artist").s().trim().is_empty() { credits.insert(track.g("artist").s()); }
        for name in credits { *artists.entry(name).or_default() += 1; }
        let genre = track.g("genre").s();
        if !genre.trim().is_empty() { *genres.entry(genre).or_default() += 1; }
    }
    let top = |counts: BTreeMap<String, usize>, limit: usize| {
        let mut rows: Vec<_> = counts.into_iter().collect();
        rows.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
        rows.truncate(limit);
        rows
    };
    json!({
        "total": total,
        "tracks": top(tracks, 100).into_iter().map(|(id, count)| json!({"track": history.g("tracks").g(&id), "count": count})).collect::<Vec<_>>(),
        "artists": top(artists, 10), "genres": top(genres, 8)
    })
}
