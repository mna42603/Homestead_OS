use crate::{auth, AppState};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::get,
    Json, Router,
};
use serde::Serialize;
use serde_json::Value;
use std::{path::Path, process::Stdio, time::Duration};
use tokio::io::AsyncReadExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Discovery {
    provider: &'static str,
    state: &'static str,
    coverage: &'static str,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new().route("/api/setup/network", get(discover))
}

async fn discover(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> auth::ApiResult<Json<Discovery>> {
    let actor = auth::authenticated_user(&state, &headers).await?;
    if !allowed(&actor.role) {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only an owner or parent can inspect host connections.",
        ));
    }
    Ok(Json(Discovery {
        provider: "tailscale",
        state: inspect().await,
        coverage: "Tailscale on Windows only; other and router VPNs may exist.",
    }))
}

fn allowed(role: &str) -> bool {
    matches!(role, "owner" | "parent")
}

fn normalize(bytes: &[u8]) -> &'static str {
    let Ok(value) = serde_json::from_slice::<Value>(bytes) else {
        return "unknown";
    };
    match value.get("BackendState").and_then(Value::as_str) {
        Some("Running") => "connected",
        Some("Stopped") => "stopped",
        Some("NeedsLogin") => "signed-out",
        Some("NeedsMachineAuth") => "approval-needed",
        Some("Starting") => "starting",
        _ => "unknown",
    }
}

async fn inspect() -> &'static str {
    if !cfg!(windows) {
        return "unsupported";
    }
    let Some(root) = std::env::var_os("ProgramFiles") else {
        return "unknown";
    };
    let path = Path::new(&root).join("Tailscale").join("tailscale.exe");
    match path.try_exists() {
        Ok(false) => return "not-found",
        Err(_) => return "unavailable",
        Ok(true) => (),
    }
    run_status(&path).await
}

async fn run_status(path: &Path) -> &'static str {
    let mut command = tokio::process::Command::new(path);
    command
        .args(["status", "--json", "--peers=false"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => {
            return "permission-denied"
        }
        Err(_) => return "unavailable",
    };
    let Some(stdout) = child.stdout.take() else {
        return "unavailable";
    };
    let result = tokio::time::timeout(Duration::from_secs(4), async {
        let mut bytes = Vec::new();
        stdout.take(65537).read_to_end(&mut bytes).await?;
        if bytes.len() > 65536 {
            return Ok::<_, std::io::Error>("unknown");
        }
        // Tailscale can return status JSON together with a nonzero exit when signed out.
        let _ = child.wait().await?;
        Ok(normalize(&bytes))
    })
    .await;
    match result {
        Ok(Ok(state)) => state,
        Ok(Err(_)) => "unavailable",
        Err(_) => "timed-out",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn status_is_normalized_without_private_fields() {
        for (raw, expected) in [
            ("Running", "connected"),
            ("Stopped", "stopped"),
            ("NeedsLogin", "signed-out"),
            ("NeedsMachineAuth", "approval-needed"),
            ("Starting", "starting"),
            ("Future", "unknown"),
        ] {
            assert_eq!(
                normalize(format!(r#"{{"BackendState":"{raw}","Secret":"private"}}"#).as_bytes()),
                expected
            );
        }
        assert_eq!(normalize(b"not json"), "unknown");
        let response = serde_json::to_string(&Discovery {
            provider: "tailscale",
            state: normalize(br#"{"BackendState":"Running","Peer":{"private":1}}"#),
            coverage: "limited",
        })
        .unwrap();
        assert!(!response.contains("private"));
        assert!(!response.contains("Peer"));
    }
    #[test]
    fn only_household_administrators_can_inspect_networks() {
        assert!(allowed("owner"));
        assert!(allowed("parent"));
        for role in ["child", "worker", "guest", "", "OWNER"] {
            assert!(!allowed(role));
        }
    }
    #[tokio::test]
    async fn unauthenticated_request_is_denied_before_discovery() {
        use axum::{body::Body, http::Request};
        use tower::ServiceExt;
        let state = AppState {
            database: sqlx::sqlite::SqlitePoolOptions::new()
                .connect_lazy("sqlite::memory:")
                .unwrap(),
            client: reqwest::Client::new(),
            data_directory: String::new(),
            bootstrap_token: None,
        };
        let response = routes()
            .with_state(state)
            .oneshot(
                Request::builder()
                    .uri("/api/setup/network")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }
}
