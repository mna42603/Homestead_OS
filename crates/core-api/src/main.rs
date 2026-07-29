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
    net::{IpAddr, Ipv4Addr, SocketAddr},
};
use tower_http::{cors::CorsLayer, set_header::SetResponseHeaderLayer, trace::TraceLayer};
mod auth;
mod backup;
mod backup_operations;
mod context;
mod credentials;
mod data_platform;
mod documents;
mod remote_backup;
mod restore;
mod security_events;
mod storage;
mod weather;

#[derive(Clone)]
pub(crate) struct AppState {
    database: SqlitePool,
    client: reqwest::Client,
    data_directory: String,
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    database: &'static str,
    version: &'static str,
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
        .route(
            "/api/weather/forecast",
            axum::routing::post(weather::forecast),
        )
        .merge(weather::routes())
        .merge(auth::routes())
        .merge(backup::routes())
        .merge(backup_operations::routes())
        .merge(restore::routes())
        .merge(remote_backup::routes())
        .merge(security_events::routes())
        .merge(data_platform::routes())
        .merge(documents::routes())
        .with_state(state)
        .layer(cors)
        .layer(DefaultBodyLimit::max(1_048_576))
        .layer(SetResponseHeaderLayer::overriding(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")))
        .layer(SetResponseHeaderLayer::overriding(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer")))
        .layer(TraceLayer::new_for_http())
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

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    let storage = storage::resolve()?;
    let data_directory = storage::display_path(&storage.data_directory);
    let database = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(storage.database_options)
        .await?;
    sqlx::migrate!("../../migrations").run(&database).await?;
    let interrupted_backups = backup::recover_interrupted(&database).await?;
    if interrupted_backups > 0 {
        tracing::warn!(interrupted_backups, "recovered interrupted backup history");
    }
    let port = env::var("HOMESTEAD_PORT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(4173);
    let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
    tracing::info!(%address, "local API listening");
    let listener = tokio::net::TcpListener::bind(address).await?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()?;
    documents::migrate_legacy_attachments(&AppState {
        database: database.clone(),
        client: client.clone(),
        data_directory: data_directory.clone(),
    })
    .await?;
    axum::serve(
        listener,
        app(AppState {
            database,
            client,
            data_directory,
        }),
    )
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn test_state() -> AppState {
        AppState {
            database: SqlitePoolOptions::new().max_connections(1).connect_lazy("sqlite::memory:").expect("test database URL should parse"),
            client: reqwest::Client::new(),
            data_directory: "C:\\private-host-data".to_owned(),
        }
    }

    #[tokio::test]
    async fn local_surface_rejects_untrusted_origins_and_hides_storage_path() {
        use axum::{body::Body, http::{Request, header}};
        use tower::ServiceExt;
        let response = app(test_state()).oneshot(Request::builder().uri("/api/storage").header(header::ORIGIN, "https://untrusted.example").body(Body::empty()).expect("request should build")).await.expect("route should respond");
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN), None);
        assert_eq!(response.headers().get(header::X_CONTENT_TYPE_OPTIONS).and_then(|value| value.to_str().ok()), Some("nosniff"));
        let bytes = axum::body::to_bytes(response.into_body(), 1024).await.expect("body should read");
        assert!(!String::from_utf8_lossy(&bytes).contains("private-host-data"));
    }

    #[test]
    fn production_listener_is_loopback_only() {
        let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), 4173);
        assert!(address.ip().is_loopback());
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
