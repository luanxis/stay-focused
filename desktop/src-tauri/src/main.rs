#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Url, WebviewUrl, WebviewWindowBuilder};

const APP_URL: &str = "https://stay-focused.luanxis.workers.dev";

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let url = Url::parse(APP_URL).expect("valid app URL");
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("Stay Focused")
                .inner_size(420.0, 800.0)
                .min_inner_size(360.0, 560.0)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Stay Focused");
}
