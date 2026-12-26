use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::commands::files::{file_mtime_ms, normalize_path, normalize_path_key};

const DEBOUNCE_DURATION: Duration = Duration::from_millis(150);
const SELF_WRITE_SUPPRESS_DURATION: Duration = Duration::from_millis(650);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChangedPayload {
    pub path: String,
    pub mtime_ms: Option<u64>,
}

struct WatchedFileEntry {
    display_path: String,
    parent_dir: PathBuf,
    ref_count: usize,
}

struct PendingChange {
    display_path: String,
    fire_at: Instant,
}

struct WatcherShared {
    watched_files: HashMap<String, WatchedFileEntry>,
    watched_dirs: HashMap<PathBuf, usize>,
    self_writes: HashMap<String, Instant>,
    pending: HashMap<String, PendingChange>,
}

impl WatcherShared {
    fn new() -> Self {
        Self {
            watched_files: HashMap::new(),
            watched_dirs: HashMap::new(),
            self_writes: HashMap::new(),
            pending: HashMap::new(),
        }
    }

    fn is_suppressed(&self, key: &str, now: Instant) -> bool {
        self.self_writes
            .get(key)
            .map(|ts| now.saturating_duration_since(*ts) < SELF_WRITE_SUPPRESS_DURATION)
            .unwrap_or(false)
    }

    fn prune_expired_self_writes(&mut self, now: Instant) {
        self.self_writes
            .retain(|_, ts| now.saturating_duration_since(*ts) < SELF_WRITE_SUPPRESS_DURATION * 2);
    }
}

pub struct WatcherState {
    shared: Arc<(Mutex<WatcherShared>, Condvar)>,
    watcher: Mutex<Option<RecommendedWatcher>>,
}

impl WatcherState {
    pub fn new() -> Self {
        Self {
            shared: Arc::new((Mutex::new(WatcherShared::new()), Condvar::new())),
            watcher: Mutex::new(None),
        }
    }

    /// Record a self-initiated write so watcher events within 650ms for this path are suppressed.
    pub fn record_self_write(&self, path: &str) {
        let key = normalize_path_key(path);
        let (lock, _) = &*self.shared;
        if let Ok(mut shared) = lock.lock() {
            let now = Instant::now();
            shared.self_writes.insert(key.clone(), now);
            shared.pending.remove(&key);
            shared.prune_expired_self_writes(now);
        }
    }

    fn ensure_watcher_started(&self, app: &AppHandle) -> Result<(), String> {
        let mut guard = self
            .watcher
            .lock()
            .map_err(|_| "Watcher mutex poisoned".to_string())?;
        if guard.is_some() {
            return Ok(());
        }

        // Spawn debounce emitter thread once alongside the RecommendedWatcher.
        let worker_shared = Arc::clone(&self.shared);
        let worker_app = app.clone();
        thread::Builder::new()
            .name("vellum-watcher-debounce".to_string())
            .spawn(move || {
                debounce_loop(worker_shared, worker_app);
            })
            .map_err(|e| format!("Failed to spawn watcher debounce thread: {}", e))?;

        let callback_shared = Arc::clone(&self.shared);
        let watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
            if let Ok(event) = res {
                handle_fs_event(&callback_shared, event);
            }
        })
        .map_err(|e| format!("Failed to create filesystem watcher: {}", e))?;

        *guard = Some(watcher);
        Ok(())
    }

    fn watch_path(&self, path_str: &str, app: &AppHandle) -> Result<(), String> {
        self.ensure_watcher_started(app)?;

        let normalized = normalize_path(Path::new(path_str));
        let key = normalize_path_key(&normalized);
        let file_path = PathBuf::from(&normalized);
        let parent_dir = file_path
            .parent()
            .ok_or_else(|| format!("Cannot watch file without parent directory: {}", normalized))?
            .to_path_buf();

        let should_watch_dir = {
            let (lock, _) = &*self.shared;
            let mut shared = lock
                .lock()
                .map_err(|_| "Watcher shared state poisoned".to_string())?;

            if let Some(existing) = shared.watched_files.get_mut(&key) {
                existing.ref_count += 1;
                false
            } else {
                shared.watched_files.insert(
                    key,
                    WatchedFileEntry {
                        display_path: normalized,
                        parent_dir: parent_dir.clone(),
                        ref_count: 1,
                    },
                );
                let dir_count = shared.watched_dirs.entry(parent_dir.clone()).or_insert(0);
                *dir_count += 1;
                *dir_count == 1
            }
        };

        if should_watch_dir {
            let mut watcher_guard = self
                .watcher
                .lock()
                .map_err(|_| "Watcher mutex poisoned".to_string())?;
            if let Some(watcher) = watcher_guard.as_mut() {
                watcher
                    .watch(&parent_dir, RecursiveMode::NonRecursive)
                    .map_err(|e| format!("Failed to watch directory '{}': {}", parent_dir.display(), e))?;
            }
        }

        Ok(())
    }

    fn unwatch_path(&self, path_str: &str) -> Result<(), String> {
        let key = normalize_path_key(path_str);
        let dir_to_unwatch = {
            let (lock, _) = &*self.shared;
            let mut shared = lock
                .lock()
                .map_err(|_| "Watcher shared state poisoned".to_string())?;

            let remove_file = if let Some(entry) = shared.watched_files.get_mut(&key) {
                if entry.ref_count > 1 {
                    entry.ref_count -= 1;
                    false
                } else {
                    true
                }
            } else {
                false
            };

            if remove_file {
                shared.pending.remove(&key);
                if let Some(removed) = shared.watched_files.remove(&key) {
                    if let Some(dir_count) = shared.watched_dirs.get_mut(&removed.parent_dir) {
                        if *dir_count > 1 {
                            *dir_count -= 1;
                            None
                        } else {
                            shared.watched_dirs.remove(&removed.parent_dir);
                            Some(removed.parent_dir)
                        }
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
        };

        if let Some(parent_dir) = dir_to_unwatch {
            let mut watcher_guard = self
                .watcher
                .lock()
                .map_err(|_| "Watcher mutex poisoned".to_string())?;
            if let Some(watcher) = watcher_guard.as_mut() {
                let _ = watcher.unwatch(&parent_dir);
            }
        }

        Ok(())
    }
}

impl Default for WatcherState {
    fn default() -> Self {
        Self::new()
    }
}

fn is_relevant_event_kind(kind: &EventKind) -> bool {
    matches!(
        kind,
        EventKind::Modify(_) | EventKind::Create(_) | EventKind::Any
    )
}

fn handle_fs_event(shared_pair: &Arc<(Mutex<WatcherShared>, Condvar)>, event: Event) {
    if !is_relevant_event_kind(&event.kind) {
        return;
    }

    let (lock, cvar) = &**shared_pair;
    let Ok(mut shared) = lock.lock() else {
        return;
    };

    let now = Instant::now();
    let mut updated = false;

    for event_path in event.paths {
        let key = normalize_path_key(&event_path.to_string_lossy());
        let Some(entry) = shared.watched_files.get(&key) else {
            continue;
        };

        if shared.is_suppressed(&key, now) {
            continue;
        }

        let display_path = entry.display_path.clone();
        shared.pending.insert(
            key,
            PendingChange {
                display_path,
                fire_at: now + DEBOUNCE_DURATION,
            },
        );
        updated = true;
    }

    if updated {
        cvar.notify_one();
    }
}

fn debounce_loop(shared_pair: Arc<(Mutex<WatcherShared>, Condvar)>, app: AppHandle) {
    let (lock, cvar) = &*shared_pair;

    loop {
        let ready_paths: Vec<String> = {
            let Ok(mut shared) = lock.lock() else {
                return;
            };

            while shared.pending.is_empty() {
                let Ok(guard) = cvar.wait(shared) else {
                    return;
                };
                shared = guard;
            }

            let now = Instant::now();
            let next_deadline = shared.pending.values().map(|p| p.fire_at).min();

            if let Some(deadline) = next_deadline {
                if deadline > now {
                    let wait_for = deadline.saturating_duration_since(now);
                    let Ok((guard, _)) = cvar.wait_timeout(shared, wait_for) else {
                        return;
                    };
                    shared = guard;
                }
            }

            let now = Instant::now();
            shared.prune_expired_self_writes(now);

            let due_keys: Vec<String> = shared
                .pending
                .iter()
                .filter(|(_, p)| p.fire_at <= now)
                .map(|(k, _)| k.clone())
                .collect();

            let mut to_emit = Vec::new();
            for key in due_keys {
                if let Some(pending) = shared.pending.remove(&key) {
                    if !shared.is_suppressed(&key, now) && shared.watched_files.contains_key(&key) {
                        to_emit.push(pending.display_path);
                    }
                }
            }
            to_emit
        };

        for display_path in ready_paths {
            let mtime_ms = file_mtime_ms(Path::new(&display_path));
            let _ = app.emit(
                "vellum://file-changed",
                FileChangedPayload {
                    path: display_path,
                    mtime_ms,
                },
            );
        }
    }
}

#[tauri::command]
pub fn watch_file(
    path: String,
    app: AppHandle,
    state: State<'_, WatcherState>,
) -> Result<(), String> {
    state.watch_path(&path, &app)
}

#[tauri::command]
pub fn unwatch_file(path: String, state: State<'_, WatcherState>) -> Result<(), String> {
    state.unwatch_path(&path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_self_write_suppression_window() {
        let state = WatcherState::new();
        let sample = r"D:\Project\vellum\README.md";
        state.record_self_write(sample);

        let key = normalize_path_key(sample);
        let (lock, _) = &*state.shared;
        let shared = lock.lock().unwrap();

        assert!(shared.is_suppressed(&key, Instant::now()));
        assert!(!shared.is_suppressed(
            &key,
            Instant::now() + SELF_WRITE_SUPPRESS_DURATION + Duration::from_millis(10)
        ));
    }

    #[test]
    fn test_self_write_clears_pending_notification() {
        let state = WatcherState::new();
        let sample = r"D:\Project\vellum\doc.md";
        let key = normalize_path_key(sample);

        {
            let (lock, _) = &*state.shared;
            let mut shared = lock.lock().unwrap();
            shared.pending.insert(
                key.clone(),
                PendingChange {
                    display_path: sample.to_string(),
                    fire_at: Instant::now() + DEBOUNCE_DURATION,
                },
            );
        }

        state.record_self_write(sample);

        let (lock, _) = &*state.shared;
        let shared = lock.lock().unwrap();
        assert!(!shared.pending.contains_key(&key));
    }
}
