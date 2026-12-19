//! Pre-enrolled, single-use recovery for an existing active owner.
use super::*;

#[derive(Serialize)]
pub(super) struct RecoveryKeyView {
    recovery_key: String,
}
#[derive(Serialize)]
pub(super) struct RecoveryKeyStatus {
    configured: bool,
}
#[derive(Deserialize)]
pub(super) struct KeyRecoveryRequest {
    username: String,
    recovery_key: String,
    new_password: String,
}

pub(super) async fn status(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<RecoveryKeyStatus>> {
    let user = authenticated_user(&state, &headers).await?;
    if user.role != "owner" {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Only an owner can manage a recovery key.",
        ));
    }
    let configured: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM owner_recovery_keys WHERE user_id=?)")
            .bind(user.id)
            .fetch_one(&state.database)
            .await
            .map_err(internal_error)?;
    Ok(Json(RecoveryKeyStatus { configured }))
}

pub(super) async fn issue(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<RecoveryKeyView>> {
    let user = require_elevation(&state, &headers).await?;
    if user.role != "owner" {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Only an owner can manage a recovery key.",
        ));
    }
    let recovery_key = hex::encode(random::<[u8; 32]>());
    // Recheck session and role in the write, including concurrent revocation.
    let result = sqlx::query("INSERT INTO owner_recovery_keys(user_id,key_hash)
        SELECT u.id, ? FROM users u JOIN user_sessions s ON s.user_id=u.id
        WHERE u.id=? AND u.active=1 AND u.role='owner' AND s.token_hash=?
        AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
        AND s.elevated_until > strftime('%Y-%m-%dT%H:%M:%fZ','now')
        ON CONFLICT(user_id) DO UPDATE SET key_hash=excluded.key_hash, created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')")
        .bind(hash_token(&recovery_key)).bind(&user.id).bind(hash_token(bearer_token(&headers)?))
        .execute(&state.database).await.map_err(internal_error)?;
    if result.rows_affected() != 1 {
        return Err(api_error(
            StatusCode::UNAUTHORIZED,
            "Sign in and confirm your password again.",
        ));
    }
    security_events::record(
        &state,
        "auth.recovery-key.issued",
        "info",
        Some(&user.id),
        "success",
    )
    .await;
    Ok(Json(RecoveryKeyView { recovery_key }))
}

pub(super) async fn revoke(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<StatusCode> {
    let user = require_elevation(&state, &headers).await?;
    if user.role != "owner" {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Only an owner can manage a recovery key.",
        ));
    }
    sqlx::query("DELETE FROM owner_recovery_keys WHERE user_id=?")
        .bind(&user.id)
        .execute(&state.database)
        .await
        .map_err(internal_error)?;
    security_events::record(
        &state,
        "auth.recovery-key.revoked",
        "info",
        Some(&user.id),
        "success",
    )
    .await;
    Ok(StatusCode::NO_CONTENT)
}

pub(super) async fn recover(
    State(state): State<AppState>,
    Json(request): Json<KeyRecoveryRequest>,
) -> ApiResult<StatusCode> {
    validate_password(&request.new_password)?;
    let attempt_key = hash_username(&format!("recovery:{}", request.username.trim()));
    let locked: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM auth_login_attempts WHERE username_hash=? AND locked_until > strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
        .bind(&attempt_key).fetch_one(&state.database).await.map_err(internal_error)?;
    if locked {
        return Err(api_error(
            StatusCode::TOO_MANY_REQUESTS,
            "Recovery is temporarily unavailable. Try again later.",
        ));
    }
    let key = request.recovery_key.trim().to_ascii_lowercase();
    let mut transaction = state.database.begin().await.map_err(internal_error)?;
    // Consumption, password change and session revocation are atomic. Failed
    // transactions leave the key usable; concurrent attempts cannot reuse it.
    let user_id: Option<String> = sqlx::query_scalar("DELETE FROM owner_recovery_keys WHERE key_hash=?
        AND user_id IN (SELECT id FROM users WHERE username=? AND active=1 AND role='owner') RETURNING user_id")
        .bind(hash_token(&key)).bind(request.username.trim()).fetch_optional(&mut *transaction).await.map_err(internal_error)?;
    let Some(user_id) = user_id else {
        transaction.rollback().await.map_err(internal_error)?;
        record_failed_login(&state, &attempt_key).await?;
        return Err(api_error(
            StatusCode::UNAUTHORIZED,
            "Username or recovery key is incorrect or no longer available.",
        ));
    };
    sqlx::query("UPDATE users SET password_hash=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?")
        .bind(hash_password(&request.new_password)?).bind(&user_id).execute(&mut *transaction).await.map_err(internal_error)?;
    sqlx::query("DELETE FROM user_sessions WHERE user_id=?")
        .bind(&user_id)
        .execute(&mut *transaction)
        .await
        .map_err(internal_error)?;
    sqlx::query("DELETE FROM auth_login_attempts WHERE username_hash IN (?,?)")
        .bind(attempt_key)
        .bind(hash_username(&request.username))
        .execute(&mut *transaction)
        .await
        .map_err(internal_error)?;
    transaction.commit().await.map_err(internal_error)?;
    security_events::record(
        &state,
        "auth.owner.recovered-with-key",
        "warning",
        Some(&user_id),
        "success",
    )
    .await;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::Request,
    };
    use serde_json::{json, Value};
    use tower::ServiceExt;

    async fn fixture() -> (AppState, String) {
        let database = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        let state = AppState {
            database,
            client: reqwest::Client::new(),
            data_directory: String::new(),
            bootstrap_token: Some("test-bootstrap-token".to_owned()),
        };
        let (_, body) = request(&state,"POST","/api/auth/bootstrap",None,json!({"username":"owner","display_name":"Test Owner","password":"original-password","role":"owner","bootstrap_token":"test-bootstrap-token"})).await;
        let token = body["token"].as_str().unwrap().to_owned();
        (state, token)
    }

    async fn request(
        state: &AppState,
        method: &str,
        path: &str,
        token: Option<&str>,
        body: Value,
    ) -> (StatusCode, Value) {
        let mut builder = Request::builder()
            .method(method)
            .uri(path)
            .header("content-type", "application/json");
        if let Some(token) = token {
            builder = builder.header("authorization", format!("Bearer {token}"));
        }
        let response = super::super::routes()
            .with_state(state.clone())
            .oneshot(builder.body(Body::from(body.to_string())).unwrap())
            .await
            .unwrap();
        let status = response.status();
        let bytes = to_bytes(response.into_body(), 100_000).await.unwrap();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    async fn key(state: &AppState, token: &str) -> String {
        assert_eq!(
            request(
                state,
                "POST",
                "/api/auth/elevate",
                Some(token),
                json!({"password":"original-password"})
            )
            .await
            .0,
            StatusCode::OK
        );
        let (status, body) = request(
            state,
            "POST",
            "/api/auth/recovery-key",
            Some(token),
            json!({}),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{body}");
        body["recovery_key"].as_str().unwrap().to_owned()
    }

    fn recovery(key: &str) -> Value {
        json!({"username":"owner","recovery_key":key,"new_password":"recovered-password"})
    }

    #[tokio::test]
    async fn password_rotation_rolls_back_when_session_revocation_fails() {
        let (state, token) = fixture().await;
        let _key = key(&state, &token).await;
        request(
            &state,
            "POST",
            "/api/auth/login",
            None,
            json!({"username":"owner","password":"original-password"}),
        )
        .await;
        sqlx::query("CREATE TRIGGER fixture_revoke_failure BEFORE DELETE ON user_sessions BEGIN SELECT RAISE(ABORT,'synthetic revocation failure'); END")
            .execute(&state.database).await.unwrap();
        assert_eq!(request(&state,"POST","/api/auth/password",Some(&token),json!({"current_password":"original-password","new_password":"replacement-password"})).await.0,StatusCode::INTERNAL_SERVER_ERROR);
        let hash: String = sqlx::query_scalar("SELECT password_hash FROM users")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert!(verify_password("original-password", &hash).is_ok());
        let keys: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM owner_recovery_keys")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(keys, 1);
        sqlx::query("DROP TRIGGER fixture_revoke_failure")
            .execute(&state.database)
            .await
            .unwrap();
        assert_eq!(request(&state,"POST","/api/auth/password",Some(&token),json!({"current_password":"original-password","new_password":"replacement-password"})).await.0,StatusCode::NO_CONTENT);
        let sessions: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM user_sessions")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(sessions, 1);
    }

    #[tokio::test]
    async fn single_use_recovery_preserves_identity_revokes_sessions_and_never_stores_plaintext() {
        let (state, token) = fixture().await;
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recovery-key",
                Some(&token),
                json!({})
            )
            .await
            .0,
            StatusCode::FORBIDDEN
        );
        let key = key(&state, &token).await;
        assert_eq!(key.len(), 64);
        let stored: String = sqlx::query_scalar("SELECT key_hash FROM owner_recovery_keys")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(stored, hash_token(&key));
        assert_ne!(stored, key);
        let before: (String, String, String) =
            sqlx::query_as("SELECT id,role,permissions_json FROM users")
                .fetch_one(&state.database)
                .await
                .unwrap();
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
            .await
            .0,
            StatusCode::NO_CONTENT
        );
        assert_eq!(
            request(&state, "GET", "/api/auth/me", Some(&token), json!({}))
                .await
                .0,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/login",
                None,
                json!({"username":"owner","password":"original-password"})
            )
            .await
            .0,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/login",
                None,
                json!({"username":"owner","password":"recovered-password"})
            )
            .await
            .0,
            StatusCode::OK
        );
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
            .await
            .0,
            StatusCode::UNAUTHORIZED
        );
        let after: (String, String, String) =
            sqlx::query_as("SELECT id,role,permissions_json FROM users")
                .fetch_one(&state.database)
                .await
                .unwrap();
        assert_eq!(before, after);
        let metadata: Vec<String> =
            sqlx::query_scalar("SELECT safe_metadata_json FROM security_events")
                .fetch_all(&state.database)
                .await
                .unwrap();
        assert!(metadata.iter().all(|value| !value.contains(&key)));
    }

    #[tokio::test]
    async fn replacement_revocation_and_account_changes_invalidate_keys() {
        let (state, token) = fixture().await;
        let old = key(&state, &token).await;
        let replacement = key(&state, &token).await;
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&old)
            )
            .await
            .0,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            request(
                &state,
                "DELETE",
                "/api/auth/recovery-key",
                Some(&token),
                json!({})
            )
            .await
            .0,
            StatusCode::NO_CONTENT
        );
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&replacement)
            )
            .await
            .0,
            StatusCode::UNAUTHORIZED
        );
        for statement in [
            "UPDATE users SET password_hash=password_hash",
            "UPDATE users SET active=active",
            "UPDATE users SET role=role",
        ] {
            let issued = key(&state, &token).await;
            sqlx::query(statement)
                .execute(&state.database)
                .await
                .unwrap();
            assert_eq!(
                request(
                    &state,
                    "POST",
                    "/api/auth/recover-with-key",
                    None,
                    recovery(&issued)
                )
                .await
                .0,
                StatusCode::UNAUTHORIZED
            );
        }
    }

    #[tokio::test]
    async fn recovery_is_throttled_and_does_not_disclose_unknown_accounts() {
        let (state, token) = fixture().await;
        let key = key(&state, &token).await;
        let existing = request(
            &state,
            "POST",
            "/api/auth/recover-with-key",
            None,
            recovery("wrong"),
        )
        .await;
        let mut unknown = recovery("wrong");
        unknown["username"] = json!("unknown");
        assert_eq!(
            existing,
            request(&state, "POST", "/api/auth/recover-with-key", None, unknown).await
        );
        for _ in 0..4 {
            assert_eq!(
                request(
                    &state,
                    "POST",
                    "/api/auth/recover-with-key",
                    None,
                    recovery("wrong")
                )
                .await
                .0,
                StatusCode::UNAUTHORIZED
            );
        }
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
            .await
            .0,
            StatusCode::TOO_MANY_REQUESTS
        );
        // Recovery abuse must not lock out ordinary password sign-in.
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/login",
                None,
                json!({"username":"owner","password":"original-password"})
            )
            .await
            .0,
            StatusCode::OK
        );
        sqlx::query("UPDATE auth_login_attempts SET locked_until='2000-01-01T00:00:00Z'")
            .execute(&state.database)
            .await
            .unwrap();
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
            .await
            .0,
            StatusCode::NO_CONTENT
        );
    }

    #[tokio::test]
    async fn failed_password_write_rolls_back_key_consumption_and_concurrent_replay_loses() {
        let (state, token) = fixture().await;
        let key = key(&state, &token).await;
        sqlx::query("CREATE TRIGGER fixture_failed_write BEFORE UPDATE OF password_hash ON users BEGIN SELECT RAISE(ABORT,'synthetic write failure'); END").execute(&state.database).await.unwrap();
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
            .await
            .0,
            StatusCode::INTERNAL_SERVER_ERROR
        );
        assert_eq!(
            request(&state, "GET", "/api/auth/me", Some(&token), json!({}))
                .await
                .0,
            StatusCode::OK
        );
        sqlx::query("DROP TRIGGER fixture_failed_write")
            .execute(&state.database)
            .await
            .unwrap();
        let (left, right) = tokio::join!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            ),
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
        );
        assert!([left.0, right.0].contains(&StatusCode::NO_CONTENT));
        assert!([left.0, right.0].contains(&StatusCode::UNAUTHORIZED));
    }

    #[tokio::test]
    async fn nonowners_and_inactive_accounts_cannot_use_recovery() {
        let (state, token) = fixture().await;
        let key = key(&state, &token).await;
        sqlx::query("UPDATE users SET role='parent'")
            .execute(&state.database)
            .await
            .unwrap();
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recovery-key",
                Some(&token),
                json!({})
            )
            .await
            .0,
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
            .await
            .0,
            StatusCode::UNAUTHORIZED
        );
        sqlx::query("UPDATE users SET role='owner'")
            .execute(&state.database)
            .await
            .unwrap();
        let key = super::tests::key(&state, &token).await;
        sqlx::query("UPDATE users SET active=0")
            .execute(&state.database)
            .await
            .unwrap();
        assert_eq!(
            request(
                &state,
                "POST",
                "/api/auth/recover-with-key",
                None,
                recovery(&key)
            )
            .await
            .0,
            StatusCode::UNAUTHORIZED
        );
    }
}
