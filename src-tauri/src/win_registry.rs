use serde::{Deserialize, Serialize};

use crate::commands::files::normalize_path;

pub const FILE_MENU_LABEL: &str = "使用 Vellum 打开";
pub const DIR_MENU_LABEL: &str = "使用 Vellum 打开目录";
pub const PROG_ID_NAME: &str = "Vellum.Markdown";
pub const PROG_ID_DESCRIPTION: &str = "Markdown Document";

pub const KEY_MD_FILE_MENU: &str = r"Software\Classes\SystemFileAssociations\.md\shell\VellumOpen";
pub const KEY_MARKDOWN_FILE_MENU: &str =
    r"Software\Classes\SystemFileAssociations\.markdown\shell\VellumOpen";
pub const KEY_DIR_MENU: &str = r"Software\Classes\Directory\shell\VellumOpenDir";
pub const KEY_DIR_BG_MENU: &str = r"Software\Classes\Directory\Background\shell\VellumOpenDir";
pub const KEY_PROG_ID: &str = r"Software\Classes\Vellum.Markdown";
pub const KEY_MD_OPEN_WITH: &str = r"Software\Classes\.md\OpenWithProgids";
pub const KEY_MARKDOWN_OPEN_WITH: &str = r"Software\Classes\.markdown\OpenWithProgids";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextMenuStatus {
    pub file_menu_registered: bool,
    pub dir_menu_registered: bool,
    pub prog_id_registered: bool,
    pub registered_exe_path: Option<String>,
    pub current_exe_path: String,
}

/// Format command value for opening a file (`"<exe>" "%1"`).
pub fn format_open_file_command(exe_path: &str) -> String {
    format!("\"{}\" \"%1\"", exe_path)
}

/// Format command value for opening a selected directory (`"<exe>" "%1"`).
pub fn format_open_dir_command(exe_path: &str) -> String {
    format!("\"{}\" \"%1\"", exe_path)
}

/// Format command value for opening the current folder background (`"<exe>" "%V"`).
pub fn format_open_dir_bg_command(exe_path: &str) -> String {
    format!("\"{}\" \"%V\"", exe_path)
}

/// Format Windows shell icon registry value (`<exe>,0`).
pub fn format_icon_value(exe_path: &str) -> String {
    format!("{},0", exe_path)
}

/// Extract the executable path from a Windows shell command string like `"C:\Path\vellum.exe" "%1"`.
pub fn extract_exe_from_command(command: &str) -> Option<String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(after_open) = trimmed.strip_prefix('"') {
        let end_quote = after_open.find('"')?;
        let exe = after_open[..end_quote].trim();
        if exe.is_empty() {
            None
        } else {
            Some(exe.to_string())
        }
    } else {
        let first_token = trimmed.split_whitespace().next()?;
        if first_token.is_empty() {
            None
        } else {
            Some(first_token.to_string())
        }
    }
}

fn current_executable_path() -> Result<String, String> {
    let exe = std::env::current_exe()
        .map_err(|e| format!("Failed to locate current executable: {}", e))?;
    Ok(normalize_path(&exe))
}

#[cfg(windows)]
mod win_impl {
    use std::io;
    use std::os::windows::process::CommandExt;

    use winreg::enums::{HKEY_CURRENT_USER, KEY_WRITE};
    use winreg::RegKey;

    use super::*;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const SHCNE_ASSOCCHANGED: i32 = 0x0800_0000;
    const SHCNF_IDLIST: u32 = 0x0000;

    #[link(name = "shell32")]
    extern "system" {
        fn SHChangeNotify(
            w_event_id: i32,
            u_flags: u32,
            dw_item1: *const std::ffi::c_void,
            dw_item2: *const std::ffi::c_void,
        );
    }

    fn notify_shell_associations_changed() {
        unsafe {
            SHChangeNotify(
                SHCNE_ASSOCCHANGED,
                SHCNF_IDLIST,
                std::ptr::null(),
                std::ptr::null(),
            );
        }
    }

    fn read_command_default(hkcu: &RegKey, subkey: &str) -> Option<String> {
        let cmd_key = format!(r"{}\command", subkey);
        hkcu.open_subkey(&cmd_key)
            .ok()
            .and_then(|k| k.get_value::<String, _>("").ok())
            .filter(|v| !v.trim().is_empty())
    }

    fn read_progid_open_command(hkcu: &RegKey) -> Option<String> {
        let cmd_key = format!(r"{}\shell\open\command", KEY_PROG_ID);
        hkcu.open_subkey(&cmd_key)
            .ok()
            .and_then(|k| k.get_value::<String, _>("").ok())
            .filter(|v| !v.trim().is_empty())
    }

    fn has_open_with_progid(hkcu: &RegKey, subkey: &str) -> bool {
        hkcu.open_subkey(subkey)
            .ok()
            .and_then(|k| k.get_raw_value(PROG_ID_NAME).ok())
            .is_some()
    }

    pub fn get_status() -> Result<ContextMenuStatus, String> {
        let current_exe_path = current_executable_path()?;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);

        let md_cmd = read_command_default(&hkcu, KEY_MD_FILE_MENU);
        let markdown_cmd = read_command_default(&hkcu, KEY_MARKDOWN_FILE_MENU);
        let dir_cmd = read_command_default(&hkcu, KEY_DIR_MENU);
        let dir_bg_cmd = read_command_default(&hkcu, KEY_DIR_BG_MENU);
        let prog_cmd = read_progid_open_command(&hkcu);

        let file_menu_registered = md_cmd.is_some() && markdown_cmd.is_some();
        let dir_menu_registered = dir_cmd.is_some() && dir_bg_cmd.is_some();
        let prog_id_registered = prog_cmd.is_some()
            && has_open_with_progid(&hkcu, KEY_MD_OPEN_WITH)
            && has_open_with_progid(&hkcu, KEY_MARKDOWN_OPEN_WITH);

        let registered_exe_path = md_cmd
            .as_deref()
            .or(dir_cmd.as_deref())
            .or(prog_cmd.as_deref())
            .or(markdown_cmd.as_deref())
            .or(dir_bg_cmd.as_deref())
            .and_then(extract_exe_from_command);

        Ok(ContextMenuStatus {
            file_menu_registered,
            dir_menu_registered,
            prog_id_registered,
            registered_exe_path,
            current_exe_path,
        })
    }

    fn write_shell_verb(
        hkcu: &RegKey,
        subkey: &str,
        label: &str,
        icon: &str,
        command: &str,
    ) -> Result<(), String> {
        let (verb_key, _) = hkcu
            .create_subkey(subkey)
            .map_err(|e| format!("Failed to create registry key '{}': {}", subkey, e))?;
        verb_key
            .set_value("", &label)
            .map_err(|e| format!("Failed to set label on '{}': {}", subkey, e))?;
        verb_key
            .set_value("Icon", &icon)
            .map_err(|e| format!("Failed to set Icon on '{}': {}", subkey, e))?;

        let (cmd_key, _) = verb_key
            .create_subkey("command")
            .map_err(|e| format!("Failed to create command subkey under '{}': {}", subkey, e))?;
        cmd_key
            .set_value("", &command)
            .map_err(|e| format!("Failed to set command under '{}': {}", subkey, e))?;
        Ok(())
    }

    pub fn register_all() -> Result<ContextMenuStatus, String> {
        let exe = current_executable_path()?;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let icon = format_icon_value(&exe);
        let file_cmd = format_open_file_command(&exe);
        let dir_cmd = format_open_dir_command(&exe);
        let dir_bg_cmd = format_open_dir_bg_command(&exe);

        // 1. .md and .markdown context menu
        write_shell_verb(&hkcu, KEY_MD_FILE_MENU, FILE_MENU_LABEL, &icon, &file_cmd)?;
        write_shell_verb(
            &hkcu,
            KEY_MARKDOWN_FILE_MENU,
            FILE_MENU_LABEL,
            &icon,
            &file_cmd,
        )?;

        // 2. Directory & Directory\Background context menu
        write_shell_verb(&hkcu, KEY_DIR_MENU, DIR_MENU_LABEL, &icon, &dir_cmd)?;
        write_shell_verb(&hkcu, KEY_DIR_BG_MENU, DIR_MENU_LABEL, &icon, &dir_bg_cmd)?;

        // 3. ProgID and OpenWithProgids
        let (prog_key, _) = hkcu
            .create_subkey(KEY_PROG_ID)
            .map_err(|e| format!("Failed to create ProgID key '{}': {}", KEY_PROG_ID, e))?;
        prog_key
            .set_value("", &PROG_ID_DESCRIPTION)
            .map_err(|e| format!("Failed to set ProgID description: {}", e))?;

        let (icon_key, _) = prog_key
            .create_subkey("DefaultIcon")
            .map_err(|e| format!("Failed to create DefaultIcon subkey: {}", e))?;
        icon_key
            .set_value("", &icon)
            .map_err(|e| format!("Failed to set DefaultIcon: {}", e))?;

        let (open_cmd_key, _) = prog_key
            .create_subkey(r"shell\open\command")
            .map_err(|e| format!("Failed to create ProgID shell\\open\\command: {}", e))?;
        open_cmd_key
            .set_value("", &file_cmd)
            .map_err(|e| format!("Failed to set ProgID open command: {}", e))?;

        for open_with_path in [KEY_MD_OPEN_WITH, KEY_MARKDOWN_OPEN_WITH] {
            let (open_with_key, _) = hkcu
                .create_subkey(open_with_path)
                .map_err(|e| format!("Failed to create '{}': {}", open_with_path, e))?;
            open_with_key
                .set_value(PROG_ID_NAME, &"")
                .map_err(|e| format!("Failed to register ProgID in '{}': {}", open_with_path, e))?;
        }

        notify_shell_associations_changed();
        get_status()
    }

    fn delete_subkey_if_exists(hkcu: &RegKey, subkey: &str) -> Result<(), String> {
        match hkcu.delete_subkey_all(subkey) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("Failed to delete registry key '{}': {}", subkey, e)),
        }
    }

    fn delete_value_if_exists(hkcu: &RegKey, subkey: &str, value_name: &str) -> Result<(), String> {
        match hkcu.open_subkey_with_flags(subkey, KEY_WRITE) {
            Ok(key) => match key.delete_value(value_name) {
                Ok(()) => Ok(()),
                Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
                Err(e) => Err(format!(
                    "Failed to delete registry value '{}' from '{}': {}",
                    value_name, subkey, e
                )),
            },
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("Failed to open registry key '{}': {}", subkey, e)),
        }
    }

    pub fn unregister_all() -> Result<ContextMenuStatus, String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);

        // Delete ONLY Vellum's own keys/values — never delete `.md`, `.markdown`, or `Directory` roots.
        delete_subkey_if_exists(&hkcu, KEY_MD_FILE_MENU)?;
        delete_subkey_if_exists(&hkcu, KEY_MARKDOWN_FILE_MENU)?;
        delete_subkey_if_exists(&hkcu, KEY_DIR_MENU)?;
        delete_subkey_if_exists(&hkcu, KEY_DIR_BG_MENU)?;
        delete_subkey_if_exists(&hkcu, KEY_PROG_ID)?;
        delete_value_if_exists(&hkcu, KEY_MD_OPEN_WITH, PROG_ID_NAME)?;
        delete_value_if_exists(&hkcu, KEY_MARKDOWN_OPEN_WITH, PROG_ID_NAME)?;

        notify_shell_associations_changed();
        get_status()
    }

    pub fn open_default_apps() -> Result<(), String> {
        std::process::Command::new("cmd.exe")
            .args(["/C", "start", "", "ms-settings:defaultapps"])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open Windows Default Apps settings: {}", e))?;
        Ok(())
    }
}

#[cfg(not(windows))]
mod win_impl {
    use super::*;

    pub fn get_status() -> Result<ContextMenuStatus, String> {
        Ok(ContextMenuStatus {
            file_menu_registered: false,
            dir_menu_registered: false,
            prog_id_registered: false,
            registered_exe_path: None,
            current_exe_path: current_executable_path().unwrap_or_default(),
        })
    }

    pub fn register_all() -> Result<ContextMenuStatus, String> {
        Err("Windows registry integration is only supported on Windows.".to_string())
    }

    pub fn unregister_all() -> Result<ContextMenuStatus, String> {
        Err("Windows registry integration is only supported on Windows.".to_string())
    }

    pub fn open_default_apps() -> Result<(), String> {
        Err("Windows Default Apps settings are only available on Windows.".to_string())
    }
}

#[tauri::command]
pub fn get_windows_integration_status() -> Result<ContextMenuStatus, String> {
    win_impl::get_status()
}

#[tauri::command]
pub fn register_windows_context_menu() -> Result<ContextMenuStatus, String> {
    win_impl::register_all()
}

#[tauri::command]
pub fn unregister_windows_context_menu() -> Result<ContextMenuStatus, String> {
    win_impl::unregister_all()
}

#[tauri::command]
pub fn open_default_apps_settings() -> Result<(), String> {
    win_impl::open_default_apps()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_command_and_icon_formatting_helpers() {
        let exe = r"C:\Program Files\Vellum\vellum.exe";
        assert_eq!(
            format_open_file_command(exe),
            r#""C:\Program Files\Vellum\vellum.exe" "%1""#
        );
        assert_eq!(
            format_open_dir_command(exe),
            r#""C:\Program Files\Vellum\vellum.exe" "%1""#
        );
        assert_eq!(
            format_open_dir_bg_command(exe),
            r#""C:\Program Files\Vellum\vellum.exe" "%V""#
        );
        assert_eq!(
            format_icon_value(exe),
            r"C:\Program Files\Vellum\vellum.exe,0"
        );
    }

    #[test]
    fn test_extract_exe_from_command_handles_quoted_and_unquoted_paths() {
        let quoted = r#""C:\Program Files\Vellum\vellum.exe" "%1""#;
        assert_eq!(
            extract_exe_from_command(quoted),
            Some(r"C:\Program Files\Vellum\vellum.exe".to_string())
        );

        let bg_cmd = r#""D:\Tools\Vellum\vellum.exe" "%V""#;
        assert_eq!(
            extract_exe_from_command(bg_cmd),
            Some(r"D:\Tools\Vellum\vellum.exe".to_string())
        );

        let unquoted = r"D:\Vellum\vellum.exe %1";
        assert_eq!(
            extract_exe_from_command(unquoted),
            Some(r"D:\Vellum\vellum.exe".to_string())
        );

        assert_eq!(extract_exe_from_command(""), None);
        assert_eq!(extract_exe_from_command("   "), None);
        assert_eq!(extract_exe_from_command(r#""""#), None);
    }

    #[test]
    fn test_registry_key_constants_are_scoped_under_hkcu_classes() {
        for key in [
            KEY_MD_FILE_MENU,
            KEY_MARKDOWN_FILE_MENU,
            KEY_DIR_MENU,
            KEY_DIR_BG_MENU,
            KEY_PROG_ID,
            KEY_MD_OPEN_WITH,
            KEY_MARKDOWN_OPEN_WITH,
        ] {
            assert!(
                key.starts_with(r"Software\Classes\"),
                "key must live under HKCU\\Software\\Classes: {}",
                key
            );
        }
        assert!(KEY_MD_FILE_MENU.ends_with(r"\VellumOpen"));
        assert!(KEY_DIR_MENU.ends_with(r"\VellumOpenDir"));
        assert!(KEY_DIR_BG_MENU.ends_with(r"\VellumOpenDir"));
    }
}
