#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{
    env,
    fs::{self, File},
    io::{self, Read, Write},
    net::TcpStream,
    os::windows::process::CommandExt,
    path::PathBuf,
    process::Command,
    time::Duration,
};
use tauri::{webview::PageLoadEvent, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings4;
use windows_core::{Interface, BOOL};

const APP: &str = "http://localhost:3049";

const CPP: &str = "gcc@sha256:5e927c284bf55a7dc796262e311a0703344f62f41f5621eb56843111b1d37e15";
const PY: &str = "python@sha256:e7eb637a371cde6969075753238611dfda78dc9eeea4b5790708ebf4f1addee7";

fn start(window: &WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
    let log_dir = window.path().app_log_dir()?;
    fs::create_dir_all(&log_dir)?;
    let log = log_dir.join("startup.log");
    let mut file = File::create(&log)?;
    let mut settings_log = file.try_clone()?;
    window.with_webview(move |view| {
        let _ = writeln!(settings_log, "WebView2 (autofill, password autosave): {:?}", disable_autofill(view));
    })?;
    if let Err(error) = launch(window, &file) {
        writeln!(file, "{error}")?;
        return Err(io::Error::other(format!("{error}\nXem nhật ký tại {}", log.display())).into());
    }
    Ok(())
}

fn disable_autofill(view: tauri::webview::PlatformWebview) -> windows_core::Result<(bool, bool)> {
    // The controller and its settings stay on WebView2's UI thread.
    unsafe {
        let settings: ICoreWebView2Settings4 = view.controller().CoreWebView2()?.Settings()?.cast()?;
        settings.SetIsGeneralAutofillEnabled(false)?;
        settings.SetIsPasswordAutosaveEnabled(false)?;
        let (mut fill, mut save) = (BOOL::default(), BOOL::default());
        settings.IsGeneralAutofillEnabled(&mut fill)?;
        settings.IsPasswordAutosaveEnabled(&mut save)?;
        Ok((fill.as_bool(), save.as_bool()))
    }
}

fn launch(window: &WebviewWindow, log: &File) -> Result<(), Box<dyn std::error::Error>> {
    let runtime = window.path().resource_dir()?.join("runtime");
    let image = fs::read_to_string(runtime.join("image.txt"))?;
    let tools = format!("{image}-tools");
    let lsp = format!("{image}-lsp");
    let bin = [
        window
            .path()
            .local_data_dir()?
            .join("Programs/DockerDesktop/resources/bin"),
        PathBuf::from(env::var_os("ProgramFiles").unwrap_or_default())
            .join("Docker/Docker/resources/bin"),
    ]
    .into_iter()
    .find(|p| p.join("docker.exe").is_file());
    let mut paths = env::split_paths(&env::var_os("PATH").unwrap_or_default()).collect::<Vec<_>>();
    if let Some(dir) = &bin {
        paths.insert(0, dir.clone());
    }
    let path = env::join_paths(paths)?;
    let exe = bin.unwrap_or_default().join("docker.exe");
    let status = |message: &str| {
        window.eval(format!(
            "document.querySelector('strong').textContent={}",
            serde_json::to_string(message).unwrap()
        ))
    };
    let docker = |args: &[&str], tools_id: &str| -> io::Result<String> {
        let mut command = Command::new(&exe);
        command
            .current_dir(&runtime)
            .creation_flags(0x08000000)
            .env("PATH", &path)
            .env("COMPOSE_PROJECT_NAME", "mjfilmwin")
            .env("APP_PORT", "3049")
            .env("CPP_IMAGE", CPP)
            .env("PY_IMAGE", PY)
            .env("TOOLS_IMAGE", tools_id)
            .stderr(log.try_clone()?);
        if args[0] != "desktop" {
            command.args(["--context", "desktop-linux"]);
        }
        let output = command.args(args).output()?;
        if !output.status.success() {
            return Err(io::Error::other(format!(
                "docker {} ({})",
                args.join(" "),
                output.status
            )));
        }
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
    };
    let run = |args: &[&str]| docker(args, "sha256:pending");
    let info = ["info", "--format", "{{.OSType}}"];
    if run(&info).is_err() {
        run(&["desktop", "start", "--timeout", "120"])?;
        run(&info)?;
    }
    status("Đang chuẩn bị PostgreSQL và bộ chấm 9 ngôn ngữ…")?;
    let inspect = |name: &str| run(&["image", "inspect", "--format", "{{.Id}}", name]);
    for name in [CPP, PY, "postgres:17"] {
        if inspect(name).is_err() {
            run(&["pull", name])?;
        }
    }
    status("Đang chuẩn bị ứng dụng và trình chấm…")?;
    let id = inspect(&tools).or_else(|_| {
        run(&["build", "--target", "tools", "-t", &tools, "."])?;
        inspect(&tools)
    })?;
    for (name, service) in [(&image, "app"), (&lsp, "lsp")] {
        if inspect(name).is_err() {
            docker(&["compose", "build", service], &id)?;
        }
    }
    status("Đang khởi động máy chủ và cơ sở dữ liệu…")?;
    let up = || {
        docker(
            &[
                "compose",
                "up",
                "-d",
                "--wait",
                "--wait-timeout",
                "120",
                "--no-build",
                "--pull",
                "never",
            ],
            &id,
        )
    };
    up().or_else(|_| {
        std::thread::sleep(Duration::from_secs(2));
        up()
    })?;
    for _ in 0..30 {
        if ready() {
            window.navigate(APP.parse()?)?;
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    Err(io::Error::other("Máy chủ chưa phản hồi trên cổng 3049").into())
}

fn ready() -> bool {
    let probe = || -> io::Result<bool> {
        let timeout = Duration::from_secs(1);
        let mut stream = TcpStream::connect_timeout(&([127, 0, 0, 1], 3049).into(), timeout)?;
        stream.set_read_timeout(Some(timeout))?;
        stream.write_all(b"GET / HTTP/1.1\r\nHost: localhost:3049\r\nConnection: close\r\n\r\n")?;
        let mut response = [0; 12];
        stream.read_exact(&mut response)?;
        Ok(&response == b"HTTP/1.1 200")
    };
    probe().unwrap_or(false)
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
                .title("Mini Online Judge")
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
                                let _ = window.eval(format!("document.querySelector('strong').textContent='Không thể mở Mini Online Judge'; document.querySelector('progress').hidden=true; document.querySelector('p').textContent='Kiểm tra Docker Desktop (Linux containers) và cổng 3049 rồi thử lại.';document.querySelector('pre').textContent={detail};document.querySelector('a').hidden=false"));
                            }
                        });
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Mini Online Judge");
}
