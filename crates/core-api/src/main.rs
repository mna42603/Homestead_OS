use axum::{
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderValue, Method, StatusCode},
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use serde::Serialize;
use sqlx::{sqlite::SqlitePoolOptions, SqlitePool};
use std::{
    env,
    net::{IpAddr, SocketAddr},
};
use tower_http::{cors::CorsLayer, set_header::SetResponseHeaderLayer, trace::TraceLayer};
mod auth;
mod backup;
mod backup_operations;
mod context;
mod credentials;
mod data_platform;
mod documents;
#[allow(dead_code)]
mod entitlement;
mod entitlement_activation;
mod inventory;
mod location;
mod migration_compatibility;
mod network_setup;
mod remote_backup;
mod restore;
mod restricted_bootstrap;
mod security_events;
mod storage;
mod ui_assets;
mod weather;

const DEFAULT_PORT: u16 = 4173;
const DEFAULT_BIND: &str = "127.0.0.1";
const UI_CONTENT_SECURITY_POLICY: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: http://127.0.0.1:* http://localhost:*; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; frame-src 'none'; worker-src 'self' blob:; media-src 'self' blob:";

#[derive(Clone)]
pub(crate) struct AppState {
    database: SqlitePool,
    client: reqwest::Client,
    data_directory: String,
    pub(crate) bootstrap_token: Option<String>,
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    database: &'static str,
    version: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeResponse {
    operating_system: &'static str,
    architecture: &'static str,
    listener: &'static str,
    data_directory_source: &'static str,
    available_data_bytes: Option<u64>,
    schema_version: i64,
    update_handoff: &'static str,
}

#[derive(Serialize)]
struct StorageResponse {
    configured_by: &'static str,
    restart_required_to_change: bool,
}

async fn health(State(state): State<AppState>) -> impl IntoResponse {
    match sqlx::query_scalar::<_, i64>("SELECT 1")
        .fetch_one(&state.database)
        .await
    {
        Ok(_) => (
            StatusCode::OK,
            Json(HealthResponse {
                status: "ok",
                database: "connected",
                version: env!("CARGO_PKG_VERSION"),
            }),
        ),
        Err(_) => {
            tracing::error!("database health check failed");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(HealthResponse {
                    status: "degraded",
                    database: "unavailable",
                    version: env!("CARGO_PKG_VERSION"),
                }),
            )
        }
    }
}

fn app(state: AppState) -> Router {
    let cors = CorsLayer::new()
        .allow_origin([
            HeaderValue::from_static("http://localhost:5173"),
            HeaderValue::from_static("http://127.0.0.1:5173"),
        ])
        .allow_methods([Method::GET, Method::POST, Method::PUT, Method::DELETE])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);
    Router::new()
        .route("/api/health", get(health))
        .route("/api/storage", get(storage_location))
        .route("/api/runtime", get(runtime_status))
        .route(
            "/api/weather/forecast",
            axum::routing::post(weather::forecast),
        )
        .merge(weather::routes())
        .merge(location::routes())
        .merge(network_setup::routes())
        .merge(auth::routes())
        .merge(backup::routes())
        .merge(backup_operations::routes())
        .merge(restore::routes())
        .merge(remote_backup::routes())
        .merge(security_events::routes())
        .merge(data_platform::routes())
        .merge(documents::routes())
        .merge(entitlement_activation::routes())
        // Only immutable UI assets beside the packaged executable are served.
        // Data, documents, and backups remain behind their authenticated APIs.
        .fallback_service(ui_assets::routes(
            std::env::current_exe()
                .expect("Executable location is available")
                .parent()
                .expect("Executable has a parent")
                .join("ui"),
        ))
        .with_state(state)
        .layer(cors)
        .layer(DefaultBodyLimit::max(1_048_576))
        .layer(SetResponseHeaderLayer::overriding(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::REFERRER_POLICY,
            HeaderValue::from_static("no-referrer"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::X_FRAME_OPTIONS,
            HeaderValue::from_static("DENY"),
        ))
        .layer(axum::middleware::from_fn(ui_security_headers))
        .layer(axum::middleware::from_fn(api_cache_headers))
        .layer(TraceLayer::new_for_http())
}

async fn api_cache_headers(
    request: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let path = request.uri().path();
    let api = path == "/api" || path.starts_with("/api/");
    let mut response = next.run(request).await;
    if api {
        // Authenticated and unauthenticated API payloads stay out of shared caches.
        response.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("private, no-store"),
        );
    }
    response
}

async fn ui_security_headers(
    request: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let presentation = request.uri().path().starts_with("/presentation/");
    let mut response = next.run(request).await;
    if !presentation {
        response.headers_mut().insert(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static(UI_CONTENT_SECURITY_POLICY),
        );
    }
    response
}

async fn runtime_status(State(state): State<AppState>) -> Json<RuntimeResponse> {
    let schema_version = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
        .fetch_one(&state.database)
        .await
        .unwrap_or(0);
    let available_data_bytes = fs4::available_space(&state.data_directory).ok();
    Json(RuntimeResponse {
        operating_system: std::env::consts::OS,
        architecture: std::env::consts::ARCH,
        listener: listener_label(),
        data_directory_source: if env::var_os("HOMESTEAD_DATA_DIR").is_some() {
            "HOMESTEAD_DATA_DIR"
        } else {
            "platform default"
        },
        available_data_bytes,
        schema_version,
        update_handoff: "not-running",
    })
}

async fn storage_location() -> Json<StorageResponse> {
    Json(StorageResponse {
        configured_by: if env::var_os("HOMESTEAD_DATA_DIR").is_some() {
            "HOMESTEAD_DATA_DIR"
        } else {
            "platform default"
        },
        restart_required_to_change: true,
    })
}

fn configured_port() -> u16 {
    env::var("HOMESTEAD_PORT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(DEFAULT_PORT)
}

fn configured_bind_ip() -> Result<IpAddr, String> {
    let raw = env::var("HOMESTEAD_BIND").unwrap_or_else(|_| DEFAULT_BIND.to_owned());
    parse_bind_ip(&raw)
}

fn parse_bind_ip(raw: &str) -> Result<IpAddr, String> {
    let value = raw.trim();
    if value.is_empty() {
        return DEFAULT_BIND
            .parse()
            .map_err(|_| "HOMESTEAD_BIND default is invalid.".to_owned());
    }
    value
        .parse::<IpAddr>()
        .map_err(|_| format!("HOMESTEAD_BIND must be a valid IP address, got '{value}'."))
}

fn listener_label() -> &'static str {
    match configured_bind_ip() {
        Ok(ip) if ip.is_loopback() => "loopback only",
        Ok(_) => "configured bind address",
        Err(_) => "invalid bind address",
    }
}

async fn healthcheck_against(url: &str) -> i32 {
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(4))
        .redirect(reqwest::redirect::Policy::none())
        .build()
    {
        Ok(client) => client,
        Err(_) => return 1,
    };
    match client.get(url).send().await {
        Ok(response) if response.status() == reqwest::StatusCode::OK => 0,
        _ => 1,
    }
}

async fn run_healthcheck() -> i32 {
    let port = configured_port();
    healthcheck_against(&format!("http://127.0.0.1:{port}/api/health")).await
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if env::args().any(|argument| argument == "--healthcheck") {
        std::process::exit(run_healthcheck().await);
    }
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    let storage = storage::resolve()?;
    let data_directory = storage::display_path(&storage.data_directory);
    let database = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(storage.database_options)
        .await?;
    migration_compatibility::run(&database).await?;
    let interrupted_backups = backup::recover_interrupted(&database).await?;
    if interrupted_backups > 0 {
        tracing::warn!(interrupted_backups, "recovered interrupted backup history");
    }
    let interrupted_restores = restore::recover_interrupted(&database).await?;
    if interrupted_restores > 0 {
        tracing::warn!(
            interrupted_restores,
            "recovered interrupted restore history"
        );
    }
    let port = configured_port();
    let bind_ip = configured_bind_ip().map_err(|error| {
        tracing::error!("{error}");
        error
    })?;
    let address = SocketAddr::new(bind_ip, port);
    tracing::info!(%address, "local API listening");
    let listener = tokio::net::TcpListener::bind(address).await?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()?;
    let bootstrap_token = auth::load_bootstrap_token();
    documents::migrate_legacy_attachments(&AppState {
        database: database.clone(),
        client: client.clone(),
        data_directory: data_directory.clone(),
        bootstrap_token: bootstrap_token.clone(),
    })
    .await?;
    axum::serve(
        listener,
        app(AppState {
            database,
            client,
            data_directory,
            bootstrap_token,
        }),
    )
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Ipv4Addr;
    fn test_state() -> AppState {
        AppState {
            database: SqlitePoolOptions::new()
                .max_connections(1)
                .connect_lazy("sqlite::memory:")
                .expect("test database URL should parse"),
            client: reqwest::Client::new(),
            data_directory: "C:\\private-host-data".to_owned(),
            bootstrap_token: None,
        }
    }

    #[tokio::test]
    async fn local_surface_rejects_untrusted_origins_and_hides_storage_path() {
        use axum::{
            body::Body,
            http::{header, Request},
        };
        use tower::ServiceExt;
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .uri("/api/storage")
                    .header(header::ORIGIN, "https://untrusted.example")
                    .body(Body::empty())
                    .expect("request should build"),
            )
            .await
            .expect("route should respond");
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN),
            None
        );
        assert_eq!(
            response
                .headers()
                .get(header::X_CONTENT_TYPE_OPTIONS)
                .and_then(|value| value.to_str().ok()),
            Some("nosniff")
        );
        let bytes = axum::body::to_bytes(response.into_body(), 1024)
            .await
            .expect("body should read");
        assert!(!String::from_utf8_lossy(&bytes).contains("private-host-data"));
    }

    #[tokio::test]
    async fn api_responses_are_private_and_uncompressed() {
        use axum::{
            body::Body,
            http::{header, Request},
        };
        use tower::ServiceExt;
        for path in ["/api/health", "/api/storage", "/api/runtime"] {
            let response = app(test_state())
                .oneshot(
                    Request::builder()
                        .uri(path)
                        .header(header::ACCEPT_ENCODING, "gzip")
                        .body(Body::empty())
                        .expect("request should build"),
                )
                .await
                .expect("API route should respond");
            assert_eq!(
                response
                    .headers()
                    .get(header::CACHE_CONTROL)
                    .and_then(|value| value.to_str().ok()),
                Some("private, no-store"),
                "{path}"
            );
            assert!(
                response.headers().get(header::CONTENT_ENCODING).is_none(),
                "{path}"
            );
        }
    }

    #[tokio::test]
    async fn runtime_surface_reports_safe_platform_state_without_data_path() {
        use axum::{body::Body, http::Request};
        use tower::ServiceExt;
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .uri("/api/runtime")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(response.into_body(), 4096)
            .await
            .unwrap();
        let body = String::from_utf8_lossy(&bytes);
        assert!(body.contains("loopback only") || body.contains("configured bind address"));
        assert!(!body.contains("private-host-data"));
    }

    #[test]
    fn production_listener_defaults_to_loopback() {
        assert_eq!(parse_bind_ip("").unwrap(), IpAddr::V4(Ipv4Addr::LOCALHOST));
        assert_eq!(
            parse_bind_ip("127.0.0.1").unwrap(),
            IpAddr::V4(Ipv4Addr::LOCALHOST)
        );
        assert!(parse_bind_ip("127.0.0.1").unwrap().is_loopback());
    }

    #[test]
    fn bind_address_accepts_container_all_interfaces_and_rejects_invalid_values() {
        assert_eq!(
            parse_bind_ip("0.0.0.0").unwrap(),
            IpAddr::V4(Ipv4Addr::UNSPECIFIED)
        );
        assert!(parse_bind_ip("localhost").is_err());
        assert!(parse_bind_ip("not-an-ip").is_err());
        let error = parse_bind_ip("localhost").unwrap_err();
        assert!(error.contains("HOMESTEAD_BIND"));
        assert!(!error.to_lowercase().contains("token"));
    }

    #[tokio::test]
    async fn ui_responses_include_strict_browser_security_headers() {
        use axum::{
            body::Body,
            http::{header, Request},
        };
        use tower::ServiceExt;
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .uri("/")
                    .body(Body::empty())
                    .expect("request should build"),
            )
            .await
            .expect("UI route should respond");
        let csp = response
            .headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .and_then(|value| value.to_str().ok())
            .expect("CSP header should be present");
        assert!(csp.contains("frame-ancestors 'none'"));
        assert!(csp.contains("object-src 'none'"));
        assert!(csp.contains("base-uri 'self'"));
        assert!(csp.contains("script-src 'self'"));
        assert!(!csp.contains("script-src 'self' 'unsafe-inline'"));
        assert!(!csp.contains("'unsafe-inline' 'unsafe-eval'"));
        assert_eq!(
            response
                .headers()
                .get(header::X_FRAME_OPTIONS)
                .and_then(|value| value.to_str().ok()),
            Some("DENY")
        );
        assert_eq!(
            response
                .headers()
                .get(header::X_CONTENT_TYPE_OPTIONS)
                .and_then(|value| value.to_str().ok()),
            Some("nosniff")
        );
        assert_eq!(
            response
                .headers()
                .get(header::REFERRER_POLICY)
                .and_then(|value| value.to_str().ok()),
            Some("no-referrer")
        );
        let presentation = app(test_state())
            .oneshot(
                Request::builder()
                    .uri("/presentation/index.html")
                    .body(Body::empty())
                    .expect("request should build"),
            )
            .await
            .expect("presentation route should respond");
        assert!(presentation
            .headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .is_none());
        assert_eq!(
            presentation
                .headers()
                .get(header::X_FRAME_OPTIONS)
                .and_then(|value| value.to_str().ok()),
            Some("DENY")
        );
    }

    #[tokio::test]
    async fn healthcheck_succeeds_only_for_http_200() {
        use axum::{http::StatusCode, routing::get, Router};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("ephemeral port");
        let port = listener.local_addr().expect("local addr").port();
        tokio::spawn(async move {
            axum::serve(
                listener,
                Router::new()
                    .route("/api/health", get(|| async { "ok" }))
                    .route(
                        "/api/degraded",
                        get(|| async { StatusCode::SERVICE_UNAVAILABLE }),
                    ),
            )
            .await
            .ok();
        });
        assert_eq!(
            healthcheck_against(&format!("http://127.0.0.1:{port}/api/health")).await,
            0
        );
        assert_eq!(
            healthcheck_against(&format!("http://127.0.0.1:{port}/api/degraded")).await,
            1
        );
        assert_eq!(
            healthcheck_against("http://127.0.0.1:1/api/health").await,
            1
        );
    }
    #[tokio::test]
    async fn in_memory_database_is_healthy() {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("in-memory database should open");
        let value: i64 = sqlx::query_scalar("SELECT 1")
            .fetch_one(&database)
            .await
            .expect("health query should succeed");
        assert_eq!(value, 1);
    }
}
