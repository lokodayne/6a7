// 6A7 desktop: one window that opens the class site in app mode.
// The site itself handles sign-in, chat, calls and updates, so the app never needs re-installing
// to get new features.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("không mở được ứng dụng 6A7");
}
