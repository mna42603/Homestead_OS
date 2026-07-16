use crate::AppState;
use axum::{extract::State, http::StatusCode, Json};
use serde_json::json;

pub(crate) async fn forecast(State(_state): State<AppState>, Json(_request): Json<serde_json::Value>) -> (StatusCode, Json<serde_json::Value>) {
    (StatusCode::NOT_IMPLEMENTED, Json(json!({"error":"Weather provider integration is not yet restored."})))
}
