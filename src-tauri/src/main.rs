#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{
    fs::{self, File},
    io::{self, BufRead, BufReader},
    os::windows::process::CommandExt,
    process::{Command, Stdio},
};
use tauri::{webview::PageLoadEvent, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const APP: &str = "http://localhost:3030";

fn start(window: &WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
    let log_dir = window.path().app_log_dir()?;
    fs::create_dir_all(&log_dir)?;
    let log = log_dir.join("startup.log");
    let mut child = Command::new("wsl.exe")
        .args(["-d", "Ubuntu-24.04", "--", "bash", "start.sh"])
        .current_dir(window.path().resource_dir()?.join("runtime"))
        .creation_flags(0x08000000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(File::create(&log)?)
        .spawn()?;
    for line in BufReader::new(child.stdout.take().unwrap()).lines() {
        let message = match line?.as_str() {
            "images" => "Đang chuẩn bị PostgreSQL và bộ chấm 9 ngôn ngữ…",
            "build" => "Đang chuẩn bị ứng dụng và trình chấm…",
            "starting" => "Đang khởi động máy chủ và cơ sở dữ liệu…",
            "ready" => {
                window.navigate(APP.parse()?)?;
                window.manage(child);
                return Ok(());
            }
            _ => continue,
        };
        window.eval(format!(
            "document.querySelector('strong').textContent={}",
            serde_json::to_string(message)?
        ))?;
    }
    child.wait()?;
    Err(io::Error::other(format!("Xem nhật ký tại {}", log.display())).into())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Mini Judge")
                .inner_size(1366., 800.)
                .min_inner_size(760., 540.)
                .maximized(true)
                .disable_drag_drop_handler()
                .on_navigation(|url| matches!(url.origin().ascii_serialization().as_str(), APP | "http://tauri.localhost"))
                .on_page_load(|window, payload| {
                    if payload.event() == PageLoadEvent::Finished && payload.url().host_str() == Some("tauri.localhost") {
                        std::thread::spawn(move || {
                            if let Err(error) = start(&window) {
                                let detail = serde_json::to_string(&error.to_string()).unwrap();
                                let _ = window.eval(format!("document.querySelector('strong').textContent='Không thể mở Mini Judge'; document.querySelector('progress').hidden=true; document.querySelector('p').textContent='Kiểm tra WSL Ubuntu-24.04, Docker Engine, Docker Compose và cổng 3030 rồi thử lại.';document.querySelector('pre').textContent={detail};document.querySelector('a').hidden=false"));
                            }
                        });
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Mini Judge");
}
