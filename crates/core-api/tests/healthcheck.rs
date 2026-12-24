use std::{
    io::{Read, Write},
    net::TcpListener,
    process::Command,
    thread,
    time::Duration,
};

fn serve_once(status_line: &'static str) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").expect("health fixture should bind");
    let port = listener.local_addr().expect("health fixture port").port();
    thread::spawn(move || {
        if let Ok((mut stream, _)) = listener.accept() {
            let mut buffer = [0_u8; 1024];
            let _ = stream.read(&mut buffer);
            let body = "{\"status\":\"ok\"}";
            let response = format!(
                "{status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = stream.write_all(response.as_bytes());
        }
    });
    thread::sleep(Duration::from_millis(50));
    port
}

fn run_healthcheck(port: u16) -> i32 {
    Command::new(env!("CARGO_BIN_EXE_core-api"))
        .arg("--healthcheck")
        .env("HOMESTEAD_PORT", port.to_string())
        .status()
        .expect("healthcheck process should start")
        .code()
        .unwrap_or(1)
}

#[test]
fn healthcheck_cli_exits_zero_on_http_200() {
    let port = serve_once("HTTP/1.1 200 OK");
    assert_eq!(run_healthcheck(port), 0);
}

#[test]
fn healthcheck_cli_exits_one_when_health_is_unavailable() {
    let port = serve_once("HTTP/1.1 503 Service Unavailable");
    assert_eq!(run_healthcheck(port), 1);
}

#[test]
fn healthcheck_cli_exits_one_when_nothing_is_listening() {
    let listener = TcpListener::bind("127.0.0.1:0").expect("unused port should bind");
    let port = listener.local_addr().expect("unused port").port();
    drop(listener);
    assert_eq!(run_healthcheck(port), 1);
}
