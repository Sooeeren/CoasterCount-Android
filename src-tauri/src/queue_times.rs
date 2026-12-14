//! Wait times from the Queue-Times.com API (https://queue-times.com/pages/api).
//!
//! The API sends no CORS headers, so the page can't fetch it; these commands
//! do it for `inject/features/85-queue-times.js`. Their terms: the data is free
//! as long as "Powered by Queue-Times.com" (linking to queue-times.com) is
//! shown wherever it appears. The JS shows that line on every wait-time card.
//!
//! The site can call these, so they only ever fetch two fixed URLs: the parks
//! list and one park's queue times by numeric id. Responses are cached (the
//! data updates every 5 minutes), so a page can't hammer the API.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const BASE: &str = "https://queue-times.com";
const PARKS_TTL: Duration = Duration::from_secs(24 * 60 * 60);
const WAITS_TTL: Duration = Duration::from_secs(5 * 60);
const MAX_BODY: u64 = 2 * 1024 * 1024;

static CACHE: Mutex<Option<HashMap<String, (Instant, String)>>> = Mutex::new(None);

fn cached(key: &str, ttl: Duration) -> Option<String> {
    let guard = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let (at, body) = guard.as_ref()?.get(key)?;
    (at.elapsed() < ttl).then(|| body.clone())
}

fn store(key: &str, body: &str) {
    let mut guard = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let map = guard.get_or_insert_with(HashMap::new);
    if map.len() > 64 {
        map.retain(|_, (at, _)| at.elapsed() < WAITS_TTL);
    }
    map.insert(key.to_string(), (Instant::now(), body.to_string()));
}

/// GETs `BASE` + `path` (a path built here, never from the caller) and returns
/// the JSON body as text; the JS side parses it.
fn get(path: &str, ttl: Duration) -> Result<String, String> {
    if let Some(body) = cached(path, ttl) {
        return Ok(body);
    }
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(15))
        .user_agent(concat!("CoasterCount-Android/", env!("CARGO_PKG_VERSION")))
        .build();
    let resp = agent
        .get(&format!("{BASE}{path}"))
        .call()
        .map_err(|e| e.to_string())?;
    let mut body = String::new();
    use std::io::Read;
    resp.into_reader()
        .take(MAX_BODY)
        .read_to_string(&mut body)
        .map_err(|e| e.to_string())?;
    if !body.trim_start().starts_with(['[', '{']) {
        return Err("unexpected response".into());
    }
    store(path, &body);
    Ok(body)
}

/// All parks Queue-Times covers (groups → parks with name and coordinates).
#[tauri::command]
pub async fn queue_times_parks() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| get("/parks.json", PARKS_TTL))
        .await
        .map_err(|e| e.to_string())?
}

/// Current wait times of one Queue-Times park.
#[tauri::command]
pub async fn queue_times(park_id: u32) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        get(&format!("/parks/{park_id}/queue_times.json"), WAITS_TTL)
    })
    .await
    .map_err(|e| e.to_string())?
}
