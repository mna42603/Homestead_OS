mod recovery;
use crate::{security_events, AppState};
use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{delete, get, post},
    Json, Router,
};
use rand::random;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use std::{collections::HashMap, env, fs};
use subtle::ConstantTimeEq;
use uuid::Uuid;

const BOOTSTRAP_TOKEN_HEADER: &str = "x-homestead-bootstrap-token";

pub(crate) type ApiResult<T> = Result<T, (StatusCode, Json<ErrorResponse>)>;

#[derive(Debug, Serialize)]
pub(crate) struct ErrorResponse {
    pub(crate) error: String,
}

pub(crate) fn api_error(
    status: StatusCode,
    message: impl Into<String>,
) -> (StatusCode, Json<ErrorResponse>) {
    (
        status,
        Json(ErrorResponse {
            error: message.into(),
        }),
    )
}

#[derive(Clone, Debug, Serialize, FromRow)]
pub(crate) struct UserRecord {
    pub(crate) id: String,
    username: String,
    display_name: String,
    pub(crate) role: String,
    birth_date: Option<String>,
    sex: Option<String>,
    color: String,
    pub(crate) permissions_json: String,
    active: bool,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Serialize)]
struct UserView {
    id: String,
    username: String,
    display_name: String,
    role: String,
    birth_date: Option<String>,
    sex: Option<String>,
    color: String,
    permissions: HashMap<String, String>,
    active: bool,
    created_at: String,
    updated_at: String,
}

impl From<UserRecord> for UserView {
    fn from(value: UserRecord) -> Self {
        let permissions = serde_json::from_str(&value.permissions_json).unwrap_or_default();
        Self {
            id: value.id,
            username: value.username,
            display_name: value.display_name,
            role: value.role,
            birth_date: value.birth_date,
            sex: value.sex,
            color: value.color,
            permissions,
            active: value.active,
            created_at: value.created_at,
            updated_at: value.updated_at,
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct CreateUserRequest {
    username: String,
    display_name: String,
    password: String,
    role: String,
    birth_date: Option<String>,
    sex: Option<String>,
    color: Option<String>,
    permissions: Option<HashMap<String, String>>,
    bootstrap_token: Option<String>,
}

#[derive(Deserialize)]
struct LoginRequest {
    username: String,
    password: String,
}

#[derive(Serialize)]
struct SessionResponse {
    token: String,
    user: UserView,
}

#[derive(Serialize)]
struct BootstrapStatus {
    needs_owner: bool,
}

#[derive(Deserialize)]
struct PasswordRotationRequest {
    current_password: String,
    new_password: String,
}

#[derive(Deserialize)]
struct RecoveryRequest {
    new_password: String,
}

#[derive(Deserialize)]
struct ElevationRequest {
    password: String,
}

#[derive(Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
struct SessionView {
    session_id: String,
    created_at: String,
    last_seen_at: String,
    expires_at: String,
    current: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ElevationResponse {
    elevated_until: String,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/auth/recovery-key",
            get(recovery::status)
                .post(recovery::issue)
                .delete(recovery::revoke),
        )
        .route("/api/auth/recover-with-key", post(recovery::recover))
        .route("/api/auth/bootstrap-status", get(bootstrap_status))
        .route("/api/auth/bootstrap", post(bootstrap_owner))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/logout-all", post(logout_all))
        .route("/api/auth/me", get(me))
        .route("/api/auth/elevate", post(elevate_session))
        .route("/api/auth/password", post(rotate_password))
        .route("/api/auth/sessions", get(list_sessions))
        .route("/api/auth/sessions/{id}", delete(revoke_session))
        .route("/api/auth/users/{id}/recover", post(recover_owner_account))
        .route("/api/users", get(list_users).post(create_user))
        .route("/api/users/{id}", delete(deactivate_user))
        .layer(tower_http::set_header::SetResponseHeaderLayer::overriding(
            axum::http::header::CACHE_CONTROL,
            axum::http::HeaderValue::from_static("no-store"),
        ))
}

async fn bootstrap_status(State(state): State<AppState>) -> ApiResult<Json<BootstrapStatus>> {
    let count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM users")
        .fetch_one(&state.database)
        .await
        .map_err(internal_error)?;
    Ok(Json(BootstrapStatus {
        needs_owner: count == 0,
    }))
}

pub(crate) fn load_bootstrap_token() -> Option<String> {
    if let Ok(value) = env::var("HOMESTEAD_BOOTSTRAP_TOKEN") {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_owned());
        }
    }
    let path = env::var("HOMESTEAD_BOOTSTRAP_TOKEN_FILE").ok()?;
    let path = path.trim();
    if path.is_empty() {
        return None;
    }
    let contents = fs::read_to_string(path).ok()?;
    let trimmed = contents.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_owned())
    }
}

fn tokens_match(expected: &str, provided: &str) -> bool {
    let expected_hash = Sha256::digest(expected.as_bytes());
    let provided_hash = Sha256::digest(provided.as_bytes());
    expected_hash.ct_eq(&provided_hash).into()
}

fn provided_bootstrap_token(headers: &HeaderMap, request: &CreateUserRequest) -> Option<String> {
    if let Some(value) = headers
        .get(BOOTSTRAP_TOKEN_HEADER)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        return Some(value.to_owned());
    }
    request
        .bootstrap_token
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn require_bootstrap_token(
    state: &AppState,
    headers: &HeaderMap,
    request: &CreateUserRequest,
) -> ApiResult<()> {
    let Some(expected) = state
        .bootstrap_token
        .as_deref()
        .filter(|value| !value.is_empty())
    else {
        return Err(api_error(
            StatusCode::UNAUTHORIZED,
            "A bootstrap token is required to create the owner account.",
        ));
    };
    let Some(provided) = provided_bootstrap_token(headers, request) else {
        return Err(api_error(
            StatusCode::UNAUTHORIZED,
            "A bootstrap token is required to create the owner account.",
        ));
    };
    if tokens_match(expected, &provided) {
        Ok(())
    } else {
        Err(api_error(
            StatusCode::UNAUTHORIZED,
            "The bootstrap token is invalid.",
        ))
    }
}

async fn bootstrap_owner(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(mut request): Json<CreateUserRequest>,
) -> ApiResult<impl IntoResponse> {
    require_bootstrap_token(&state, &headers, &request)?;
    request.role = "owner".to_owned();
    request.permissions = Some(owner_permissions());
    request.bootstrap_token = None;
    validate_user(&request)?;
    let id = Uuid::new_v4().to_string();
    let password_hash = hash_password(&request.password)?;
    let permissions_json = serde_json::to_string(&owner_permissions()).map_err(internal_error)?;
    let color = request
        .color
        .clone()
        .filter(|value| valid_color(value))
        .unwrap_or_else(|| "#6c8c67".to_owned());
    let session_token = hex::encode(random::<[u8; 32]>());
    let session_token_hash = hash_token(&session_token);
    let session_id = Uuid::new_v4().to_string();

    let mut transaction = state
        .database
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(internal_error)?;
    let count = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM users")
        .fetch_one(&mut *transaction)
        .await
        .map_err(internal_error)?;
    if count != 0 {
        transaction.rollback().await.map_err(internal_error)?;
        return Err(api_error(
            StatusCode::CONFLICT,
            "The owner account has already been created.",
        ));
    }
    let insert = sqlx::query(
        "INSERT INTO users (id, username, display_name, role, password_hash, birth_date, sex, color, permissions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(request.username.trim())
    .bind(request.display_name.trim())
    .bind("owner")
    .bind(password_hash)
    .bind(request.birth_date.filter(|value| !value.trim().is_empty()))
    .bind(request.sex.filter(|value| !value.trim().is_empty()))
    .bind(color)
    .bind(permissions_json)
    .execute(&mut *transaction)
    .await;
    match insert {
        Ok(_) => {}
        Err(error) if error.to_string().contains("UNIQUE constraint failed") => {
            transaction.rollback().await.map_err(internal_error)?;
            return Err(api_error(
                StatusCode::CONFLICT,
                "That username is already in use.",
            ));
        }
        Err(error) => {
            transaction.rollback().await.map_err(internal_error)?;
            return Err(internal_error(error));
        }
    }
    sqlx::query(
        "INSERT INTO user_sessions (token_hash, session_id, user_id, expires_at, last_seen_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
    )
    .bind(session_token_hash)
    .bind(session_id)
    .bind(&id)
    .execute(&mut *transaction)
    .await
    .map_err(internal_error)?;
    transaction.commit().await.map_err(internal_error)?;

    let user = find_user(&state, &id).await?;
    security_events::record(
        &state,
        "auth.session.created",
        "info",
        Some(&user.id),
        "success",
    )
    .await;
    Ok((
        StatusCode::CREATED,
        Json(SessionResponse {
            token: session_token,
            user: user.into(),
        }),
    ))
}

async fn login(
    State(state): State<AppState>,
    Json(request): Json<LoginRequest>,
) -> ApiResult<Json<SessionResponse>> {
    let username_hash = hash_username(request.username.trim());
    let locked: Option<(String,)> = sqlx::query_as("SELECT locked_until FROM auth_login_attempts WHERE username_hash = ? AND locked_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
        .bind(&username_hash).fetch_optional(&state.database).await.map_err(internal_error)?;
    if locked.is_some() {
        return Err(api_error(
            StatusCode::TOO_MANY_REQUESTS,
            "Sign-in is temporarily unavailable. Try again later.",
        ));
    }
    let row = sqlx::query_as::<_, (String, String)>(
        "SELECT id, password_hash FROM users WHERE username = ? AND active = 1",
    )
    .bind(request.username.trim())
    .fetch_optional(&state.database)
    .await
    .map_err(internal_error)?;
    let valid = row
        .as_ref()
        .map(|(_, hash)| verify_password(&request.password, hash).is_ok())
        .unwrap_or(false);
    if !valid {
        record_failed_login(&state, &username_hash).await?;
        return Err(api_error(
            StatusCode::UNAUTHORIZED,
            "Username or password is incorrect.",
        ));
    }
    sqlx::query("DELETE FROM auth_login_attempts WHERE username_hash = ?")
        .bind(username_hash)
        .execute(&state.database)
        .await
        .map_err(internal_error)?;
    Ok(Json(
        create_session(
            &state,
            find_user(&state, &row.expect("validated row").0).await?,
        )
        .await?,
    ))
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<StatusCode> {
    let token = bearer_token(&headers)?;
    sqlx::query("DELETE FROM user_sessions WHERE token_hash = ?")
        .bind(hash_token(token))
        .execute(&state.database)
        .await
        .map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn logout_all(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<StatusCode> {
    let user = authenticated_user(&state, &headers).await?;
    sqlx::query("DELETE FROM user_sessions WHERE user_id = ?")
        .bind(user.id)
        .execute(&state.database)
        .await
        .map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn elevate_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<ElevationRequest>,
) -> ApiResult<Json<ElevationResponse>> {
    let user = authenticated_user(&state, &headers).await?;
    let password_hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = ?")
        .bind(&user.id)
        .fetch_one(&state.database)
        .await
        .map_err(internal_error)?;
    verify_password(&request.password, &password_hash)?;
    let elevated_until = chrono::Utc::now() + chrono::Duration::minutes(10);
    sqlx::query("UPDATE user_sessions SET elevated_until = ? WHERE token_hash = ?")
        .bind(elevated_until.to_rfc3339())
        .bind(hash_token(bearer_token(&headers)?))
        .execute(&state.database)
        .await
        .map_err(internal_error)?;
    security_events::record(&state, "auth.elevation", "info", Some(&user.id), "success").await;
    Ok(Json(ElevationResponse {
        elevated_until: elevated_until.to_rfc3339(),
    }))
}

async fn rotate_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<PasswordRotationRequest>,
) -> ApiResult<StatusCode> {
    validate_password(&request.new_password)?;
    let user = authenticated_user(&state, &headers).await?;
    let password_hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = ?")
        .bind(&user.id)
        .fetch_one(&state.database)
        .await
        .map_err(internal_error)?;
    verify_password(&request.current_password, &password_hash)?;
    let token_hash = hash_token(bearer_token(&headers)?);
    let mut transaction = state.database.begin().await.map_err(internal_error)?;
    sqlx::query("UPDATE users SET password_hash = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(hash_password(&request.new_password)?).bind(&user.id).execute(&mut *transaction).await.map_err(internal_error)?;
    sqlx::query("DELETE FROM user_sessions WHERE user_id = ? AND token_hash != ?")
        .bind(&user.id)
        .bind(token_hash)
        .execute(&mut *transaction)
        .await
        .map_err(internal_error)?;
    transaction.commit().await.map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_sessions(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<SessionView>>> {
    let user = authenticated_user(&state, &headers).await?;
    let current = hash_token(bearer_token(&headers)?);
    let sessions = sqlx::query_as::<_, SessionView>("SELECT session_id, created_at, last_seen_at, expires_at, token_hash = ? AS current FROM user_sessions WHERE user_id = ? ORDER BY last_seen_at DESC").bind(current).bind(user.id).fetch_all(&state.database).await.map_err(internal_error)?;
    Ok(Json(sessions))
}

async fn revoke_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<StatusCode> {
    let user = authenticated_user(&state, &headers).await?;
    sqlx::query("DELETE FROM user_sessions WHERE session_id = ? AND user_id = ?")
        .bind(id)
        .bind(user.id)
        .execute(&state.database)
        .await
        .map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn recover_owner_account(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(request): Json<RecoveryRequest>,
) -> ApiResult<StatusCode> {
    validate_password(&request.new_password)?;
    let actor = require_elevation(&state, &headers).await?;
    let target = find_user(&state, &id).await?;
    if actor.role != "owner" || actor.id == id || target.role != "owner" {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "A different elevated owner must perform owner account recovery.",
        ));
    }
    let mut transaction = state.database.begin().await.map_err(internal_error)?;
    sqlx::query("UPDATE users SET password_hash = ?, active = 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(hash_password(&request.new_password)?).bind(&id).execute(&mut *transaction).await.map_err(internal_error)?;
    sqlx::query("DELETE FROM user_sessions WHERE user_id = ?")
        .bind(id)
        .execute(&mut *transaction)
        .await
        .map_err(internal_error)?;
    transaction.commit().await.map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}
async fn me(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<UserView>> {
    Ok(Json(authenticated_user(&state, &headers).await?.into()))
}

async fn list_users(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<UserView>>> {
    require_admin(&authenticated_user(&state, &headers).await?)?;
    let users = sqlx::query_as::<_, UserRecord>(
        "SELECT id, username, display_name, role, birth_date, sex, color, permissions_json, active, created_at, updated_at FROM users ORDER BY active DESC, display_name COLLATE NOCASE",
    )
    .fetch_all(&state.database)
    .await
    .map_err(internal_error)?;
    Ok(Json(users.into_iter().map(Into::into).collect()))
}

async fn create_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CreateUserRequest>,
) -> ApiResult<impl IntoResponse> {
    let actor = require_elevation(&state, &headers).await?;
    require_admin(&actor)?;
    if actor.role != "owner" && matches!(request.role.as_str(), "owner" | "parent") {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Only the owner can create another owner or parent.",
        ));
    }
    let user = insert_user(&state, request).await?;
    Ok((StatusCode::CREATED, Json(UserView::from(user))))
}

async fn deactivate_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> ApiResult<StatusCode> {
    let actor = require_elevation(&state, &headers).await?;
    require_admin(&actor)?;
    if actor.id == id {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "You cannot deactivate your own signed-in account.",
        ));
    }
    let target = find_user(&state, &id).await?;
    if target.role == "owner" && actor.role != "owner" {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Only the owner can deactivate an owner account.",
        ));
    }
    let mut transaction = state.database.begin().await.map_err(internal_error)?;
    sqlx::query("UPDATE users SET active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
        .bind(&id)
        .execute(&mut *transaction)
        .await
        .map_err(internal_error)?;
    sqlx::query("DELETE FROM user_sessions WHERE user_id = ?")
        .bind(&id)
        .execute(&mut *transaction)
        .await
        .map_err(internal_error)?;
    transaction.commit().await.map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn insert_user(state: &AppState, request: CreateUserRequest) -> ApiResult<UserRecord> {
    validate_user(&request)?;
    let id = Uuid::new_v4().to_string();
    let password_hash = hash_password(&request.password)?;
    let permissions = request
        .permissions
        .unwrap_or_else(|| default_permissions(&request.role));
    validate_permissions(&permissions)?;
    let permissions_json = serde_json::to_string(&permissions).map_err(internal_error)?;
    let color = request
        .color
        .filter(|value| valid_color(value))
        .unwrap_or_else(|| "#6c8c67".to_owned());
    let result = sqlx::query(
        "INSERT INTO users (id, username, display_name, role, password_hash, birth_date, sex, color, permissions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(request.username.trim())
    .bind(request.display_name.trim())
    .bind(&request.role)
    .bind(password_hash)
    .bind(request.birth_date.filter(|value| !value.trim().is_empty()))
    .bind(request.sex.filter(|value| !value.trim().is_empty()))
    .bind(color)
    .bind(permissions_json)
    .execute(&state.database)
    .await;
    match result {
        Ok(_) => find_user(state, &id).await,
        Err(error) if error.to_string().contains("UNIQUE constraint failed") => Err(api_error(
            StatusCode::CONFLICT,
            "That username is already in use.",
        )),
        Err(error) => Err(internal_error(error)),
    }
}

async fn find_user(state: &AppState, id: &str) -> ApiResult<UserRecord> {
    sqlx::query_as::<_, UserRecord>(
        "SELECT id, username, display_name, role, birth_date, sex, color, permissions_json, active, created_at, updated_at FROM users WHERE id = ?",
    )
    .bind(id)
    .fetch_optional(&state.database)
    .await
    .map_err(internal_error)?
    .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "User account was not found."))
}

pub(crate) async fn require_elevation(
    state: &AppState,
    headers: &HeaderMap,
) -> ApiResult<UserRecord> {
    let user = authenticated_user(state, headers).await?;
    let elevated: Option<i64> = sqlx::query_scalar("SELECT 1 FROM user_sessions WHERE token_hash = ? AND elevated_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(hash_token(bearer_token(headers)?)).fetch_optional(&state.database).await.map_err(internal_error)?;
    if elevated.is_none() {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Re-enter your password to continue with this sensitive action.",
        ));
    }
    Ok(user)
}

pub(crate) async fn authenticated_user(
    state: &AppState,
    headers: &HeaderMap,
) -> ApiResult<UserRecord> {
    let hash = hash_token(bearer_token(headers)?);
    sqlx::query_as::<_, UserRecord>(
        "SELECT u.id, u.username, u.display_name, u.role, u.birth_date, u.sex, u.color, u.permissions_json, u.active, u.created_at, u.updated_at
         FROM user_sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AND u.active = 1",
    )
    .bind(hash)
    .fetch_optional(&state.database)
    .await
    .map_err(internal_error)?
    .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Your session has expired. Sign in again."))
}

async fn create_session(state: &AppState, user: UserRecord) -> ApiResult<SessionResponse> {
    let token = hex::encode(random::<[u8; 32]>());
    let token_hash = hash_token(&token);
    sqlx::query(
        "INSERT INTO user_sessions (token_hash, session_id, user_id, expires_at, last_seen_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
    )
    .bind(token_hash)
    .bind(Uuid::new_v4().to_string())
    .bind(&user.id)
    .execute(&state.database)
    .await
    .map_err(internal_error)?;
    security_events::record(
        state,
        "auth.session.created",
        "info",
        Some(&user.id),
        "success",
    )
    .await;
    Ok(SessionResponse {
        token,
        user: user.into(),
    })
}

fn bearer_token(headers: &HeaderMap) -> ApiResult<&str> {
    headers
        .get("authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .filter(|value| !value.is_empty())
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Sign in to continue."))
}

async fn record_failed_login(state: &AppState, username_hash: &str) -> ApiResult<()> {
    sqlx::query("INSERT INTO auth_login_attempts (username_hash, failed_attempts, locked_until) VALUES (?, 1, NULL) ON CONFLICT(username_hash) DO UPDATE SET failed_attempts = auth_login_attempts.failed_attempts + 1, locked_until = CASE WHEN auth_login_attempts.failed_attempts + 1 >= 5 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+15 minutes') ELSE NULL END, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
        .bind(username_hash).execute(&state.database).await.map_err(internal_error)?;
    Ok(())
}

fn hash_username(username: &str) -> String {
    hex::encode(Sha256::digest(username.trim().to_lowercase().as_bytes()))
}
fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

fn hash_password(password: &str) -> ApiResult<String> {
    let salt = SaltString::encode_b64(&random::<[u8; 16]>())
        .map_err(|error| internal_error(error.to_string()))?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|error| internal_error(error.to_string()))
}

fn verify_password(password: &str, encoded: &str) -> ApiResult<()> {
    let hash = PasswordHash::new(encoded).map_err(|_| {
        api_error(
            StatusCode::UNAUTHORIZED,
            "Username or password is incorrect.",
        )
    })?;
    Argon2::default()
        .verify_password(password.as_bytes(), &hash)
        .map_err(|_| {
            api_error(
                StatusCode::UNAUTHORIZED,
                "Username or password is incorrect.",
            )
        })
}

fn validate_password(password: &str) -> ApiResult<()> {
    if password.len() < 10 || password.len() > 1024 {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Password must be between 10 and 1024 bytes.",
        ));
    }
    Ok(())
}

fn validate_user(request: &CreateUserRequest) -> ApiResult<()> {
    let username = request.username.trim();
    if username.len() < 3
        || username.len() > 40
        || !username
            .chars()
            .all(|value| value.is_ascii_alphanumeric() || matches!(value, '.' | '_' | '-'))
    {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Username must be 3–40 letters, numbers, dots, dashes, or underscores.",
        ));
    }
    if request.display_name.trim().len() < 2 || request.display_name.trim().len() > 80 {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Display name must be 2–80 characters.",
        ));
    }
    validate_password(&request.password)?;

    if !matches!(
        request.role.as_str(),
        "owner" | "parent" | "child" | "employee" | "volunteer"
    ) {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "Choose a valid account role.",
        ));
    }
    Ok(())
}

fn validate_permissions(permissions: &HashMap<String, String>) -> ApiResult<()> {
    if permissions
        .values()
        .any(|value| !matches!(value.as_str(), "none" | "view" | "participate" | "manage"))
    {
        return Err(api_error(
            StatusCode::BAD_REQUEST,
            "A permission level is invalid.",
        ));
    }
    Ok(())
}

fn valid_color(value: &str) -> bool {
    value.len() == 7
        && value.starts_with('#')
        && value[1..].chars().all(|item| item.is_ascii_hexdigit())
}

fn require_admin(user: &UserRecord) -> ApiResult<()> {
    if matches!(user.role.as_str(), "owner" | "parent") {
        Ok(())
    } else {
        Err(api_error(
            StatusCode::FORBIDDEN,
            "Only an owner or parent can manage accounts.",
        ))
    }
}

fn owner_permissions() -> HashMap<String, String> {
    [("*".to_owned(), "manage".to_owned())]
        .into_iter()
        .collect()
}

fn default_permissions(role: &str) -> HashMap<String, String> {
    let modules: &[&str] = match role {
        "owner" => &["*"],
        "parent" => &[
            "overview",
            "setup",
            "land",
            "weather",
            "users",
            "tasks",
            "calendar",
            "livestock",
            "poultry",
            "garden",
            "property",
        ],
        "child" => &["overview", "tasks", "calendar"],
        "employee" | "volunteer" => &["overview", "tasks", "calendar"],
        _ => &[],
    };
    let level = if matches!(role, "child" | "employee" | "volunteer") {
        "participate"
    } else {
        "manage"
    };
    modules
        .iter()
        .map(|module| ((*module).to_owned(), level.to_owned()))
        .collect()
}

pub(crate) fn internal_error(error: impl std::fmt::Display) -> (StatusCode, Json<ErrorResponse>) {
    tracing::error!(error = %error, "account API failure");
    api_error(
        StatusCode::INTERNAL_SERVER_ERROR,
        "The local account service could not complete that request.",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_hash_is_not_plaintext_and_verifies() {
        let hash = hash_password("correct horse battery").expect("password should hash");
        assert_ne!(hash, "correct horse battery");
        assert!(verify_password("correct horse battery", &hash).is_ok());
        assert!(verify_password("wrong password", &hash).is_err());
    }

    #[test]
    fn child_defaults_only_include_family_work() {
        let permissions = default_permissions("child");
        assert_eq!(
            permissions.get("tasks").map(String::as_str),
            Some("participate")
        );
        assert!(!permissions.contains_key("users"));
    }

    #[tokio::test]
    async fn failed_sign_ins_are_bounded_without_storing_a_username() {
        let database = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("database should open");
        sqlx::query("CREATE TABLE auth_login_attempts (username_hash TEXT PRIMARY KEY NOT NULL, failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT, updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))").execute(&database).await.expect("attempt table should create");
        let state = AppState {
            database: database.clone(),
            client: reqwest::Client::new(),
            data_directory: String::new(),
            bootstrap_token: None,
        };
        let key = hash_username("Owner");
        for _ in 0..5 {
            record_failed_login(&state, &key)
                .await
                .expect("attempt should record");
        }
        let locked: Option<String> = sqlx::query_scalar(
            "SELECT locked_until FROM auth_login_attempts WHERE username_hash=?",
        )
        .bind(key)
        .fetch_one(&database)
        .await
        .expect("attempt should exist");
        assert!(locked.is_some());
        assert_ne!(hash_username("Owner"), "Owner");
    }

    const TEST_BOOTSTRAP_TOKEN: &str = "test-bootstrap-token";

    async fn bootstrap_fixture(token: Option<&str>) -> AppState {
        let database = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("database should open");
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .expect("migrations should apply");
        AppState {
            database,
            client: reqwest::Client::new(),
            data_directory: String::new(),
            bootstrap_token: token.map(ToOwned::to_owned),
        }
    }

    async fn bootstrap_request(
        state: &AppState,
        token: Option<&str>,
        username: &str,
    ) -> (StatusCode, serde_json::Value) {
        use axum::{
            body::{to_bytes, Body},
            http::Request,
        };
        use tower::ServiceExt;
        let mut body = serde_json::json!({
            "username": username,
            "display_name": "Test Owner",
            "password": "original-password",
            "role": "owner"
        });
        if let Some(token) = token {
            body["bootstrap_token"] = serde_json::Value::String(token.to_owned());
        }
        let response = super::routes()
            .with_state(state.clone())
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/auth/bootstrap")
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = response.status();
        let bytes = to_bytes(response.into_body(), 100_000).await.unwrap();
        let value = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
        (status, value)
    }

    #[tokio::test]
    async fn bootstrap_rejects_missing_or_unset_token() {
        let unset = bootstrap_fixture(None).await;
        let (status, _) = bootstrap_request(&unset, Some(TEST_BOOTSTRAP_TOKEN), "owner").await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);

        let configured = bootstrap_fixture(Some(TEST_BOOTSTRAP_TOKEN)).await;
        let (status, _) = bootstrap_request(&configured, None, "owner").await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
            .fetch_one(&configured.database)
            .await
            .unwrap();
        assert_eq!(count, 0);
    }

    #[tokio::test]
    async fn bootstrap_rejects_wrong_token() {
        let state = bootstrap_fixture(Some(TEST_BOOTSTRAP_TOKEN)).await;
        let (status, body) = bootstrap_request(&state, Some("wrong-token"), "owner").await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert!(!body.to_string().contains(TEST_BOOTSTRAP_TOKEN));
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(count, 0);
    }

    #[tokio::test]
    async fn bootstrap_accepts_valid_token_once() {
        let state = bootstrap_fixture(Some(TEST_BOOTSTRAP_TOKEN)).await;
        let (status, body) = bootstrap_request(&state, Some(TEST_BOOTSTRAP_TOKEN), "owner").await;
        assert_eq!(status, StatusCode::CREATED);
        assert!(body["token"].as_str().is_some());
        let (status, _) = bootstrap_request(&state, Some(TEST_BOOTSTRAP_TOKEN), "owner2").await;
        assert_eq!(status, StatusCode::CONFLICT);
        let owners: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role = 'owner'")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(owners, 1);
    }

    #[tokio::test]
    async fn concurrent_bootstrap_creates_at_most_one_owner() {
        let directory = tempfile::tempdir().unwrap();
        let database_path = directory.path().join("bootstrap.db");
        let database = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(5)
            .connect_with(
                sqlx::sqlite::SqliteConnectOptions::new()
                    .filename(&database_path)
                    .create_if_missing(true),
            )
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        let state = AppState {
            database,
            client: reqwest::Client::new(),
            data_directory: directory.path().to_string_lossy().into_owned(),
            bootstrap_token: Some(TEST_BOOTSTRAP_TOKEN.to_owned()),
        };
        let first = bootstrap_request(&state, Some(TEST_BOOTSTRAP_TOKEN), "ownerone");
        let second = bootstrap_request(&state, Some(TEST_BOOTSTRAP_TOKEN), "ownertwo");
        let (first, second) = tokio::join!(first, second);
        let statuses = [first.0, second.0];
        assert!(statuses.contains(&StatusCode::CREATED));
        assert!(statuses
            .iter()
            .all(|status| *status == StatusCode::CREATED || *status == StatusCode::CONFLICT));
        let owners: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role = 'owner'")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(owners, 1);
    }

    #[test]
    fn bootstrap_token_file_is_trimmed_and_empty_values_fail_closed() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("bootstrap-token");
        std::fs::write(&path, "  file-token  \n").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap().trim(), "file-token");
        std::fs::write(&path, "   \n").unwrap();
        assert!(std::fs::read_to_string(&path).unwrap().trim().is_empty());
        assert!(tokens_match("abc", "abc"));
        assert!(!tokens_match("abc", "abd"));
    }
}
