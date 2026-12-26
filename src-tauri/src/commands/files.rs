use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::watcher::WatcherState;

const MAX_SCAN_DEPTH: usize = 10;
const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    ".vscode",
    ".idea",
];

static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupPayload {
    pub files: Vec<String>,
    pub directories: Vec<String>,
}

pub struct StartupArgsState(pub Mutex<StartupPayload>);

impl StartupArgsState {
    pub fn new(payload: StartupPayload) -> Self {
        Self(Mutex::new(payload))
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDocument {
    pub path: String,
    pub name: String,
    pub content: String,
    pub mtime_ms: u64,
    pub size_bytes: u64,
    pub encoding: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<DirEntryNode>>,
}

/// Strip Windows extended-length path prefix (`\\?\` or `\\?\UNC\`).
pub fn strip_win_verbatim_prefix(path: &str) -> String {
    if let Some(rest) = path.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", rest)
    } else if let Some(rest) = path.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        path.to_string()
    }
}

/// Lexically resolve `.` and `..` components without requiring the path to exist on disk.
pub fn lexically_normalize_path(path: &Path) -> PathBuf {
    let mut result = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Prefix(prefix) => result.push(prefix.as_os_str()),
            Component::RootDir => result.push(component.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                match result.components().next_back() {
                    Some(Component::Normal(_)) => {
                        result.pop();
                    }
                    Some(Component::RootDir) | Some(Component::Prefix(_)) => {
                        // Stay at root on excessive `..`
                    }
                    _ => result.push(component.as_os_str()),
                }
            }
            Component::Normal(part) => result.push(part),
        }
    }
    result
}

/// Normalize a path to an absolute clean string (canonicalized when existing, without `\\?\`).
pub fn normalize_path(path: &Path) -> String {
    let resolved = fs::canonicalize(path).unwrap_or_else(|_| {
        if path.is_absolute() {
            lexically_normalize_path(path)
        } else if let Ok(cwd) = std::env::current_dir() {
            lexically_normalize_path(&cwd.join(path))
        } else {
            lexically_normalize_path(path)
        }
    });
    strip_win_verbatim_prefix(&resolved.to_string_lossy())
}

/// Produce a comparison key for path lookups (case-insensitive with backslashes on Windows).
pub fn normalize_path_key(path: &str) -> String {
    let normalized = normalize_path(Path::new(path));
    if cfg!(windows) {
        normalized.replace('/', "\\").to_lowercase()
    } else {
        normalized
    }
}

/// Returns true if the path has a recognized Markdown file extension.
pub fn is_markdown_path(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| matches!(ext.to_ascii_lowercase().as_str(), "md" | "markdown" | "mdown" | "mkd"))
        .unwrap_or(false)
}

fn is_ignored_dir_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    IGNORED_DIRS.iter().any(|ignored| *ignored == lower)
}

/// Parse CLI arguments into existing Markdown files and directories.
/// Skips `argv[0]`, empty entries, and flags beginning with `-`.
pub fn parse_cli_args<I, S>(args: I, cwd: Option<&Path>) -> StartupPayload
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut files = Vec::new();
    let mut directories = Vec::new();
    let mut seen_files = HashSet::new();
    let mut seen_dirs = HashSet::new();

    for raw_arg in args.into_iter().skip(1) {
        let trimmed = raw_arg.as_ref().trim().trim_matches('"');
        if trimmed.is_empty() || trimmed.starts_with('-') {
            continue;
        }

        let candidate_path = Path::new(trimmed);
        let full_path = if candidate_path.is_absolute() {
            candidate_path.to_path_buf()
        } else if let Some(base) = cwd {
            base.join(candidate_path)
        } else if let Ok(current) = std::env::current_dir() {
            current.join(candidate_path)
        } else {
            candidate_path.to_path_buf()
        };

        if !full_path.exists() {
            continue;
        }

        let normalized = normalize_path(&full_path);
        let dedup_key = if cfg!(windows) {
            normalized.to_lowercase()
        } else {
            normalized.clone()
        };

        if full_path.is_dir() {
            if seen_dirs.insert(dedup_key) {
                directories.push(normalized);
            }
        } else if full_path.is_file() && is_markdown_path(&full_path) {
            if seen_files.insert(dedup_key) {
                files.push(normalized);
            }
        }
    }

    StartupPayload { files, directories }
}

fn system_time_to_ms(time: SystemTime) -> u64 {
    time.duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn file_mtime_ms(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()
        .and_then(|meta| meta.modified().ok())
        .map(system_time_to_ms)
}

fn read_markdown_document_impl(path_str: &str) -> Result<FileDocument, String> {
    let raw_path = Path::new(path_str);
    if !raw_path.exists() {
        return Err(format!("File does not exist: {}", path_str));
    }
    if !raw_path.is_file() {
        return Err(format!("Path is not a file: {}", path_str));
    }

    let bytes = fs::read(raw_path).map_err(|e| format!("Failed to read file '{}': {}", path_str, e))?;
    let size_bytes = bytes.len() as u64;
    let metadata = fs::metadata(raw_path)
        .map_err(|e| format!("Failed to read metadata for '{}': {}", path_str, e))?;
    let mtime_ms = metadata.modified().map(system_time_to_ms).unwrap_or(0);

    let (text_bytes, had_bom) = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        (&bytes[3..], true)
    } else {
        (bytes.as_slice(), false)
    };

    let decoded = String::from_utf8(text_bytes.to_vec())
        .unwrap_or_else(|_| String::from_utf8_lossy(text_bytes).into_owned());
    let content = decoded.strip_prefix('\u{feff}').unwrap_or(&decoded).to_string();

    let normalized_path = normalize_path(raw_path);
    let name = Path::new(&normalized_path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| normalized_path.clone());

    let encoding = if had_bom {
        "utf-8-bom".to_string()
    } else {
        "utf-8".to_string()
    };

    Ok(FileDocument {
        path: normalized_path,
        name,
        content,
        mtime_ms,
        size_bytes,
        encoding,
    })
}

fn atomic_write_utf8(target_path: &Path, content: &str) -> Result<(), String> {
    let parent = target_path
        .parent()
        .ok_or_else(|| format!("Cannot determine parent directory for '{}'", target_path.display()))?;

    if !parent.exists() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent directory '{}': {}", parent.display(), e))?;
    }

    let file_name = target_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document");
    let seq = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let tmp_name = format!(".{}.vellum-tmp-{}-{}", file_name, pid, seq);
    let tmp_path = parent.join(tmp_name);

    let write_res = (|| -> Result<(), String> {
        let mut tmp_file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)
            .map_err(|e| format!("Failed to create temp file '{}': {}", tmp_path.display(), e))?;
        tmp_file
            .write_all(content.as_bytes())
            .map_err(|e| format!("Failed to write temp file '{}': {}", tmp_path.display(), e))?;
        tmp_file
            .sync_all()
            .map_err(|e| format!("Failed to sync temp file '{}': {}", tmp_path.display(), e))?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }

    if let Err(rename_err) = fs::rename(&tmp_path, target_path) {
        // Fallback overwrite for Windows targets where atomic rename can fail on locked/existing files.
        let fallback_res = fs::copy(&tmp_path, target_path);
        let _ = fs::remove_file(&tmp_path);
        if let Err(copy_err) = fallback_res {
            return Err(format!(
                "Failed to replace '{}': rename error ({}); fallback copy error ({})",
                target_path.display(),
                rename_err,
                copy_err
            ));
        }
    }

    Ok(())
}

fn save_markdown_document_impl(path_str: &str, content: &str) -> Result<FileDocument, String> {
    let target_path = Path::new(path_str);
    atomic_write_utf8(target_path, content)?;
    read_markdown_document_impl(path_str)
}

fn scan_markdown_dir_recursive(dir: &Path, depth: usize) -> Result<Vec<DirEntryNode>, String> {
    if depth >= MAX_SCAN_DEPTH {
        return Ok(Vec::new());
    }

    let entries = match fs::read_dir(dir) {
        Ok(rd) => rd,
        Err(e) => {
            if depth == 0 {
                return Err(format!("Failed to read directory '{}': {}", dir.display(), e));
            }
            return Ok(Vec::new());
        }
    };

    let mut nodes = Vec::new();

    for entry_res in entries {
        let Ok(entry) = entry_res else {
            continue;
        };
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue;
        }

        let name = entry.file_name().to_string_lossy().into_owned();
        let entry_path = entry.path();

        if file_type.is_dir() {
            if is_ignored_dir_name(&name) {
                continue;
            }
            let children = scan_markdown_dir_recursive(&entry_path, depth + 1)?;
            if !children.is_empty() {
                nodes.push(DirEntryNode {
                    name,
                    path: normalize_path(&entry_path),
                    is_dir: true,
                    children: Some(children),
                });
            }
        } else if file_type.is_file() && is_markdown_path(&entry_path) {
            nodes.push(DirEntryNode {
                name,
                path: normalize_path(&entry_path),
                is_dir: false,
                children: None,
            });
        }
    }

    nodes.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });

    Ok(nodes)
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

/// Decode URL percent-encoding (UTF-8 aware) without treating `+` as space.
pub fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }

    String::from_utf8(out).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned())
}

pub fn resolve_relative_path_impl(base_file: &str, href: &str) -> Result<String, String> {
    let trimmed = href.trim();
    let cut_index = trimmed
        .find(|c| c == '#' || c == '?')
        .unwrap_or(trimmed.len());
    let without_query_or_fragment = &trimmed[..cut_index];

    if without_query_or_fragment.is_empty() {
        return Ok(normalize_path(Path::new(base_file)));
    }

    let decoded = percent_decode(without_query_or_fragment);
    let cleaned = if let Some(rest) = decoded.strip_prefix("file:///") {
        if cfg!(windows) {
            rest.to_string()
        } else {
            format!("/{}", rest)
        }
    } else if let Some(rest) = decoded.strip_prefix("file://") {
        rest.to_string()
    } else {
        decoded
    };

    let href_path = Path::new(&cleaned);
    let combined = if href_path.is_absolute() {
        href_path.to_path_buf()
    } else {
        let base_path = Path::new(base_file);
        let parent = base_path.parent().unwrap_or_else(|| Path::new(""));
        parent.join(href_path)
    };

    Ok(normalize_path(&combined))
}

#[tauri::command]
pub fn get_startup_args(state: State<'_, StartupArgsState>) -> StartupPayload {
    state
        .0
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn read_markdown_file(path: String) -> Result<FileDocument, String> {
    read_markdown_document_impl(&path)
}

#[tauri::command]
pub fn save_markdown_file(
    path: String,
    content: String,
    watcher_state: State<'_, WatcherState>,
) -> Result<FileDocument, String> {
    watcher_state.record_self_write(&path);
    let result = save_markdown_document_impl(&path, &content);
    // Refresh timestamp after completion so delayed OS notifications are also suppressed.
    watcher_state.record_self_write(&path);
    if let Ok(ref doc) = result {
        watcher_state.record_self_write(&doc.path);
    }
    result
}

#[tauri::command]
pub fn list_markdown_directory(dir_path: String) -> Result<Vec<DirEntryNode>, String> {
    let dir = Path::new(&dir_path);
    if !dir.exists() {
        return Err(format!("Directory does not exist: {}", dir_path));
    }
    if !dir.is_dir() {
        return Err(format!("Path is not a directory: {}", dir_path));
    }
    scan_markdown_dir_recursive(dir, 0)
}

#[tauri::command]
pub fn resolve_relative_path(base_file: String, href: String) -> Result<String, String> {
    resolve_relative_path_impl(&base_file, &href)
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    let normalized = normalize_path(Path::new(&path));
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let win_path = normalized.replace('/', "\\");
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", win_path))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to launch Explorer for '{}': {}", win_path, e))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-R", &normalized])
            .spawn()
            .map_err(|e| format!("Failed to reveal '{}': {}", normalized, e))?;
        Ok(())
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let target = Path::new(&normalized)
            .parent()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or(normalized);
        std::process::Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("Failed to open '{}': {}", target, e))?;
        Ok(())
    }
}

#[tauri::command]
pub fn export_html_file(target_path: String, html_content: String) -> Result<(), String> {
    let path = Path::new(&target_path);
    atomic_write_utf8(path, &html_content)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempTestDir {
        path: PathBuf,
    }

    impl TempTestDir {
        fn new(label: &str) -> Self {
            let unique = format!(
                "vellum-test-{}-{}-{}",
                label,
                std::process::id(),
                TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed)
            );
            let path = std::env::temp_dir().join(unique);
            fs::create_dir_all(&path).expect("create temp test dir");
            Self { path }
        }
    }

    impl Drop for TempTestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn test_cli_arg_parsing_classifies_files_dirs_and_ignores_flags() {
        let dir = TempTestDir::new("cli-args");
        let md_file = dir.path.join("notes.md");
        let markdown_file = dir.path.join("README.MARKDOWN");
        let txt_file = dir.path.join("ignore.txt");
        let sub_dir = dir.path.join("docs");

        fs::write(&md_file, "# Notes").unwrap();
        fs::write(&markdown_file, "# Readme").unwrap();
        fs::write(&txt_file, "plain text").unwrap();
        fs::create_dir_all(&sub_dir).unwrap();

        let args = vec![
            "vellum.exe".to_string(),
            "--devtools".to_string(),
            "-v".to_string(),
            md_file.to_string_lossy().into_owned(),
            markdown_file.to_string_lossy().into_owned(),
            md_file.to_string_lossy().into_owned(), // duplicate should be deduped
            txt_file.to_string_lossy().into_owned(),
            sub_dir.to_string_lossy().into_owned(),
            dir.path.join("missing.md").to_string_lossy().into_owned(),
        ];

        let payload = parse_cli_args(args, Some(&dir.path));
        assert_eq!(payload.files.len(), 2);
        assert_eq!(payload.directories.len(), 1);
        assert_eq!(payload.files[0], normalize_path(&md_file));
        assert_eq!(payload.files[1], normalize_path(&markdown_file));
        assert_eq!(payload.directories[0], normalize_path(&sub_dir));
    }

    #[test]
    fn test_bom_stripping_utf8_read_and_atomic_save_roundtrip() {
        let dir = TempTestDir::new("bom-atomic");
        let file_path = dir.path.join("guide.md");

        // Write UTF-8 with BOM bytes directly
        let mut raw = vec![0xEF, 0xBB, 0xBF];
        raw.extend_from_slice("# Hello 世界\n\nBody text.".as_bytes());
        fs::write(&file_path, &raw).unwrap();

        let read_doc = read_markdown_document_impl(&file_path.to_string_lossy()).unwrap();
        assert_eq!(read_doc.name, "guide.md");
        assert_eq!(read_doc.content, "# Hello 世界\n\nBody text.");
        assert_eq!(read_doc.encoding, "utf-8-bom");
        assert_eq!(read_doc.size_bytes, raw.len() as u64);
        assert!(!read_doc.path.starts_with(r"\\?\"));

        // Atomic save replaces file cleanly without BOM and leaves no stray temp files
        let updated = "# Updated\n\n- [x] Saved atomically\n";
        let saved_doc =
            save_markdown_document_impl(&file_path.to_string_lossy(), updated).unwrap();
        assert_eq!(saved_doc.content, updated);
        assert_eq!(saved_doc.encoding, "utf-8");
        assert_eq!(saved_doc.size_bytes, updated.len() as u64);

        let entries: Vec<_> = fs::read_dir(&dir.path)
            .unwrap()
            .filter_map(|e| e.ok())
            .collect();
        assert_eq!(entries.len(), 1, "no temporary files should remain");
    }

    #[test]
    fn test_directory_scanning_filters_noise_and_sorts_properly() {
        let dir = TempTestDir::new("dir-scan");
        fs::create_dir_all(dir.path.join(".git")).unwrap();
        fs::write(dir.path.join(".git").join("config.md"), "ignored").unwrap();

        fs::create_dir_all(dir.path.join("node_modules/pkg")).unwrap();
        fs::write(dir.path.join("node_modules/pkg/README.md"), "ignored").unwrap();

        fs::create_dir_all(dir.path.join("empty_folder")).unwrap();
        fs::write(dir.path.join("empty_folder/image.png"), "binary").unwrap();

        fs::create_dir_all(dir.path.join("Beta/nested")).unwrap();
        fs::write(dir.path.join("Beta/nested/deep.markdown"), "# Deep").unwrap();

        fs::create_dir_all(dir.path.join("alpha")).unwrap();
        fs::write(dir.path.join("alpha/intro.md"), "# Intro").unwrap();

        fs::write(dir.path.join("z-last.md"), "# Z").unwrap();
        fs::write(dir.path.join("A-first.md"), "# A").unwrap();
        fs::write(dir.path.join("notes.txt"), "ignore").unwrap();

        let tree = scan_markdown_dir_recursive(&dir.path, 0).unwrap();
        let names: Vec<&str> = tree.iter().map(|n| n.name.as_str()).collect();
        // Directories first (alpha, Beta), then files (A-first.md, z-last.md)
        assert_eq!(names, vec!["alpha", "Beta", "A-first.md", "z-last.md"]);
        assert!(tree[0].is_dir);
        assert!(tree[1].is_dir);
        assert!(!tree[2].is_dir);
        assert!(!tree[3].is_dir);

        let beta_children = tree[1].children.as_ref().unwrap();
        assert_eq!(beta_children.len(), 1);
        assert_eq!(beta_children[0].name, "nested");
        assert_eq!(
            beta_children[0].children.as_ref().unwrap()[0].name,
            "deep.markdown"
        );
    }

    #[test]
    fn test_resolve_relative_path_handles_percent_encoding_anchors_and_parent_dirs() {
        let dir = TempTestDir::new("rel-path");
        let docs_dir = dir.path.join("docs/guides");
        let assets_dir = dir.path.join("assets");
        fs::create_dir_all(&docs_dir).unwrap();
        fs::create_dir_all(&assets_dir).unwrap();

        let base_file = docs_dir.join("intro.md");
        let target_img = assets_dir.join("hero image.png");
        let sibling_doc = dir.path.join("docs/api ref.md");
        fs::write(&base_file, "# Intro").unwrap();
        fs::write(&target_img, "png").unwrap();
        fs::write(&sibling_doc, "# API").unwrap();

        let resolved_img = resolve_relative_path_impl(
            &base_file.to_string_lossy(),
            "../../assets/hero%20image.png?v=1#top",
        )
        .unwrap();
        assert_eq!(resolved_img, normalize_path(&target_img));

        let resolved_doc = resolve_relative_path_impl(
            &base_file.to_string_lossy(),
            "../api%20ref.md#section-2",
        )
        .unwrap();
        assert_eq!(resolved_doc, normalize_path(&sibling_doc));

        // Fragment-only href resolves back to base file
        let resolved_self =
            resolve_relative_path_impl(&base_file.to_string_lossy(), "#overview").unwrap();
        assert_eq!(resolved_self, normalize_path(&base_file));

        // Non-existent relative path with UTF-8 percent encoding normalizes cleanly
        let resolved_utf8 = resolve_relative_path_impl(
            &base_file.to_string_lossy(),
            "../%E4%B8%AD%E6%96%87%20%E6%96%87%E6%A1%A3.md#sec",
        )
        .unwrap();
        assert_eq!(
            resolved_utf8,
            normalize_path(&dir.path.join("docs/中文 文档.md"))
        );
    }

    #[test]
    fn test_export_html_file_writes_utf8_cleanly() {
        let dir = TempTestDir::new("export-html");
        let target = dir.path.join("out/report.html");
        let html = "<!doctype html><html><body><h1>Vellum 导出</h1></body></html>";

        export_html_file(target.to_string_lossy().into_owned(), html.to_string()).unwrap();
        let written = fs::read_to_string(&target).unwrap();
        assert_eq!(written, html);
    }

    #[test]
    fn test_directory_scan_respects_max_depth() {
        let dir = TempTestDir::new("max-depth");
        let mut current = dir.path.clone();
        for i in 0..=MAX_SCAN_DEPTH + 1 {
            current = current.join(format!("d{}", i));
            fs::create_dir_all(&current).unwrap();
        }
        fs::write(current.join("too_deep.md"), "# Too deep").unwrap();

        let tree = scan_markdown_dir_recursive(&dir.path, 0).unwrap();
        assert!(
            tree.is_empty(),
            "files beyond MAX_SCAN_DEPTH should not be included"
        );
    }

    #[test]
    fn test_strip_win_verbatim_prefix() {
        assert_eq!(
            strip_win_verbatim_prefix(r"\\?\C:\Users\Test\doc.md"),
            r"C:\Users\Test\doc.md"
        );
        assert_eq!(
            strip_win_verbatim_prefix(r"\\?\UNC\server\share\doc.md"),
            r"\\server\share\doc.md"
        );
        assert_eq!(
            strip_win_verbatim_prefix(r"D:\Project\vellum\README.md"),
            r"D:\Project\vellum\README.md"
        );
    }
}
