use crate::{
    auth,
    credentials::{CredentialVault, OsCredentialVault},
    entitlement::{self, CoverageStatus, SignedEntitlement},
    security_events, AppState,
};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const VAULT_SERVICE: &str = "homestead-os-entitlements";
#[derive(Deserialize)]
struct ImportRequest {
    envelope: SignedEntitlement,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StatusResponse {
    state: String,
    coverage_ends_at: Option<String>,
    data_access_guarantee: &'static str,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/entitlement", get(status))
        .route("/api/entitlement/import", post(import))
}
async fn status(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> auth::ApiResult<Json<StatusResponse>> {
    let _ = auth::authenticated_user(&state, &headers).await?;
    let row: Option<(String, String)> =
        sqlx::query_as("SELECT status,coverage_ends_at FROM entitlement_state WHERE singleton=1")
            .fetch_optional(&state.database)
            .await
            .map_err(auth::internal_error)?;
    Ok(Json(match row {
        Some((state, coverage_ends_at)) => StatusResponse {
            state,
            coverage_ends_at: Some(coverage_ends_at),
            data_access_guarantee:
                "Local data, backup, export, restore, and recovery remain available.",
        },
        None => StatusResponse {
            state: "invalid-recovery".into(),
            coverage_ends_at: None,
            data_access_guarantee:
                "Local data, backup, export, restore, and recovery remain available.",
        },
    }))
}
async fn import(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<ImportRequest>,
) -> auth::ApiResult<Json<StatusResponse>> {
    let actor = auth::require_elevation(&state, &headers).await?;
    if actor.role != "owner" {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only the owner can import an entitlement.",
        ));
    }
    let installation = std::env::var("HOMESTEAD_INSTALLATION_ID").map_err(|_| {
        auth::api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "License binding is not configured.",
        )
    })?;
    let farm = std::env::var("HOMESTEAD_FARM_ID").map_err(|_| {
        auth::api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "License binding is not configured.",
        )
    })?;
    let public_key = std::env::var("HOMESTEAD_LICENSE_PUBLIC_KEY").map_err(|_| {
        auth::api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "License verification key is not configured.",
        )
    })?;
    let major = std::env::var("HOMESTEAD_MAJOR_VERSION")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(1);
    let coverage = entitlement::verify(
        &request.envelope,
        &public_key,
        &installation,
        &farm,
        major,
        Utc::now(),
    )
    .map_err(|code| auth::api_error(StatusCode::UNPROCESSABLE_ENTITY, code))?;
    let reference = format!(
        "entitlement:{}",
        request.envelope.entitlement.entitlement_id
    );
    let serialized = serde_json::to_string(&request.envelope).map_err(auth::internal_error)?;
    OsCredentialVault::new(VAULT_SERVICE)
        .store(&reference, &serialized)
        .map_err(|code| auth::api_error(StatusCode::SERVICE_UNAVAILABLE, code))?;
    let state_name = if coverage == CoverageStatus::Current {
        "current"
    } else {
        "expired"
    };
    let e = &request.envelope.entitlement;
    sqlx::query("INSERT INTO entitlement_state(singleton,entitlement_reference,entitlement_id,license_id,installation_id,farm_id,major_version,coverage_ends_at,status,updated_by_user_id) VALUES(1,?,?,?,?,?,?,?,?,?) ON CONFLICT(singleton) DO UPDATE SET entitlement_reference=excluded.entitlement_reference,entitlement_id=excluded.entitlement_id,license_id=excluded.license_id,installation_id=excluded.installation_id,farm_id=excluded.farm_id,major_version=excluded.major_version,coverage_ends_at=excluded.coverage_ends_at,status=excluded.status,last_verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_by_user_id=excluded.updated_by_user_id").bind(&reference).bind(&e.entitlement_id).bind(&e.license_id).bind(&e.installation_id).bind(&e.farm_id).bind(e.major_version).bind(e.coverage_ends_at.to_rfc3339()).bind(state_name).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO entitlement_audit(id,action,entitlement_id,actor_user_id,safe_outcome)VALUES(?,?,?,?,?)").bind(Uuid::new_v4().to_string()).bind("imported").bind(&e.entitlement_id).bind(&actor.id).bind(state_name).execute(&state.database).await.map_err(auth::internal_error)?;
    security_events::record(
        &state,
        "entitlement.import",
        "info",
        Some(&actor.id),
        "success",
    )
    .await;
    Ok(Json(StatusResponse {
        state: state_name.into(),
        coverage_ends_at: Some(e.coverage_ends_at.to_rfc3339()),
        data_access_guarantee:
            "Local data, backup, export, restore, and recovery remain available.",
    }))
}
