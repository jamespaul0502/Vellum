pub mod commands;
pub mod watcher;
pub mod win_registry;

use std::path::Path;

use tauri::{Emitter, Manager};

use crate::commands::files::{parse_cli_args, StartupArgsState};
use crate::watcher::WatcherState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_args = parse_cli_args(std::env::args(), std::env::current_dir().ok().as_deref());

    tauri::Builder::default()
        .manage(StartupArgsState::new(initial_args))
        .manage(WatcherState::new())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            let cwd_path = if cwd.is_empty() {
                None
            } else {
                Some(Path::new(&cwd))
            };
            let payload = parse_cli_args(args, cwd_path);

            if !payload.files.is_empty() || !payload.directories.is_empty() {
                let _ = app.emit("vellum://open-paths", payload);
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![
            commands::files::get_startup_args,
            commands::files::read_markdown_file,
            commands::files::save_markdown_file,
            commands::files::list_markdown_directory,
            commands::files::resolve_relative_path,
            commands::files::reveal_in_explorer,
            commands::files::export_html_file,
            watcher::watch_file,
            watcher::unwatch_file,
            win_registry::get_windows_integration_status,
            win_registry::register_windows_context_menu,
            win_registry::unregister_windows_context_menu,
            win_registry::open_default_apps_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vellum Tauri application");
}
