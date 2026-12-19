use crate::{auth, AppState};
use axum::{
    extract::{Query, State},
    http::HeaderMap,
    routing::get,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Deserialize)]
struct EventQuery {
    limit: Option<i64>,
}

#[derive(Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
struct SecurityEvent {
    id: String,
    event_type: String,
    severity: String,
    actor_user_id: Option<String>,
    session_id: Option<String>,
    source: String,
    correlation_id: Option<String>,
    outcome: String,
    safe_metadata_json: String,
    occurred_at: String,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new().route("/api/security/events", get(list_events))
}

async fn list_events(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<EventQuery>,
) -> auth::ApiResult<Json<Vec<SecurityEvent>>> {
    let actor = auth::authenticated_user(&state, &headers).await?;
    if actor.role != "owner" {
        return Err(auth::api_error(
            axum::http::StatusCode::FORBIDDEN,
            "Only the owner can review security history.",
        ));
    }
    let events = sqlx::query_as("SELECT id,event_type,severity,actor_user_id,session_id,source,correlation_id,outcome,safe_metadata_json,occurred_at FROM security_events ORDER BY occurred_at DESC LIMIT ?")
        .bind(query.limit.unwrap_or(100).clamp(1, 500)).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(events))
}

pub(crate) async fn record(
    state: &AppState,
    event_type: &str,
    severity: &str,
    actor_user_id: Option<&str>,
    outcome: &str,
) {
    let _ = sqlx::query("INSERT INTO security_events(id,event_type,severity,actor_user_id,outcome) VALUES(lower(hex(randomblob(16))),?,?,?,?)")
        .bind(event_type).bind(severity).bind(actor_user_id).bind(outcome).execute(&state.database).await;
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn event_rows_store_only_safe_taxonomy_fields() {
        let database = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("database should open");
        sqlx::query("CREATE TABLE security_events (id TEXT PRIMARY KEY,event_type TEXT,severity TEXT,actor_user_id TEXT,session_id TEXT,source TEXT DEFAULT 'local-api',correlation_id TEXT,outcome TEXT,safe_metadata_json TEXT DEFAULT '{}',occurred_at TEXT DEFAULT CURRENT_TIMESTAMP)").execute(&database).await.expect("event table should create");
        let state = AppState {
            database: database.clone(),
            client: reqwest::Client::new(),
            data_directory: String::new(),
            bootstrap_token: None,
        };
        record(&state, "auth.login.failed", "warning", None, "denied").await;
        let row: (String, String, Option<String>) =
            sqlx::query_as("SELECT event_type,outcome,actor_user_id FROM security_events")
                .fetch_one(&database)
                .await
                .expect("event should persist");
        assert_eq!(row.0, "auth.login.failed");
        assert_eq!(row.1, "denied");
        assert_eq!(row.2, None);
    }
}
