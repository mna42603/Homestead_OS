use crate::{auth, backup, AppState};
use axum::{
    extract::{Path as AxumPath, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sqlx::{sqlite::SqliteConnectOptions, Acquire, FromRow, SqlitePool};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    str::FromStr,
};
use uuid::Uuid;

const CURRENT_DATA_SCHEMA: i64 = 6;
type ApiResult<T> = auth::ApiResult<T>;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreviewRequest {
    archive_path: String,
    passphrase: String,
    mode: RestoreMode,
    #[serde(default)]
    selected_owners: Vec<String>,
}

#[derive(Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
enum RestoreMode {
    Full,
    Selected,
    NewInstallation,
}

impl RestoreMode {
    fn as_str(&self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::Selected => "selected",
            Self::NewInstallation => "new-installation",
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct RestoreConflict {
    record_id: String,
    owner: String,
    kind: String,
    current_version: Option<i64>,
    backup_version: i64,
}

#[derive(FromRow)]
struct ConflictSourceRecord {
    id: String,
    record_version: i64,
    payload_json: String,
    status: String,
    source_owner: Option<String>,
    source_record_id: Option<String>,
    source_routine_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RestorePreview {
    restore_id: String,
    backup_id: String,
    mode: String,
    source_installation_id: String,
    source_farm_context_id: String,
    migration_from: i64,
    migration_to: i64,
    migration_required: bool,
    selected_owners: Vec<String>,
    conflicts: Vec<RestoreConflict>,
    record_count: i64,
    attachment_count: i64,
    confirmation: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApplyRequest {
    passphrase: String,
    safety_destination_id: String,
    confirmation: String,
    #[serde(default)]
    resolutions: HashMap<String, String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RollbackRequest {
    passphrase: String,
    confirmation: String,
}

#[derive(FromRow)]
struct RestoreRow {
    source_archive_path: String,
    source_backup_id: String,
    source_farm_context_id: String,
    mode: String,
    selected_owners_json: String,
    status: String,
    conflicts_json: String,
    safety_backup_path: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RecoveryReport {
    restore_id: String,
    status: String,
    mode: String,
    source_backup_id: String,
    safety_backup_path: String,
    restored_records: i64,
    restored_attachments: i64,
    kept_current_conflicts: i64,
    foreign_key_violations: i64,
    missing_attachments: i64,
    owner_memberships: i64,
    migration_from: i64,
    migration_to: i64,
    rollback_available: bool,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/restores", get(list_restores))
        .route("/api/restores/preview", post(preview_restore))
        .route("/api/restores/{id}/apply", post(apply_restore))
        .route("/api/restores/{id}/rollback", post(rollback_restore))
}

pub(crate) async fn recover_interrupted(database: &SqlitePool) -> Result<u64, sqlx::Error> {
    Ok(sqlx::query("UPDATE restore_runs SET status='failed', report_json=NULL, error_message='Recovery was interrupted. Its completion could not be verified. Use the recorded safety backup to roll back.' WHERE status='applying'")
        .execute(database).await?.rows_affected())
}

async fn mark_failed(database: &SqlitePool, id: &str) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE restore_runs SET status='failed', report_json=NULL, error_message=COALESCE(error_message, 'Recovery did not finish. Use the recorded safety backup to roll back.') WHERE id=? AND status='applying'")
        .bind(id).execute(database).await?;
    Ok(())
}

async fn list_restores(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<serde_json::Value>>> {
    backup::manager_and_farm(&state, &headers).await?;
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT CASE WHEN status='failed' THEN json_object(
          'restoreId',id,'status',status,'mode',mode,'sourceBackupId',source_backup_id,
          'safetyBackupPath',safety_backup_path,'rollbackAvailable',json(CASE WHEN safety_backup_path IS NOT NULL THEN 'true' ELSE 'false' END),
          'restoredRecords',NULL,'restoredAttachments',NULL,'keptCurrentConflicts',NULL,
          'foreignKeyViolations',NULL,'missingAttachments',NULL,'ownerMemberships',NULL,
          'migrationFrom',migration_from,'migrationTo',migration_to,'errorMessage',error_message)
         ELSE report_json END FROM restore_runs WHERE report_json IS NOT NULL OR status='failed' ORDER BY created_at DESC LIMIT 50",
    )
    .fetch_all(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok(Json(
        rows.into_iter()
            .filter_map(|row| serde_json::from_str(&row.0).ok())
            .collect(),
    ))
}

async fn preview_restore(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(mut request): Json<PreviewRequest>,
) -> ApiResult<(StatusCode, Json<RestorePreview>)> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    request.selected_owners.sort();
    request.selected_owners.dedup();
    if request.mode == RestoreMode::Selected && request.selected_owners.is_empty() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Select at least one record owner.",
        ));
    }
    if request.mode != RestoreMode::Selected && !request.selected_owners.is_empty() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Owner selection is only valid for selected-module restore.",
        ));
    }
    if request.mode != RestoreMode::Selected {
        let farms: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM farm_contexts")
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
        if farms != 1 {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "Full restore requires a single-farm installation; use selected restore for isolated records.",
            ));
        }
    }
    if request
        .selected_owners
        .iter()
        .any(|owner| !valid_owner(owner))
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "A selected record owner is invalid.",
        ));
    }
    if request.mode == RestoreMode::NewInstallation {
        let populated: i64 = sqlx::query_scalar(
            "SELECT (SELECT COUNT(*) FROM data_records) + (SELECT COUNT(*) FROM users)",
        )
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
        if populated > 1 {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "New-installation restore requires an empty installation.",
            ));
        }
    }
    let archive = PathBuf::from(&request.archive_path);
    let payload = read_available_backup(&archive, &request.passphrase)?;
    let source_farm = payload
        .manifest
        .farm_context_ids()
        .first()
        .cloned()
        .ok_or_else(|| restore_validation_error("The backup has no farm context.".to_owned()))?;
    let restore_id = format!("restore:{}", Uuid::new_v4());
    let workspace = prepare_workspace(&state, &restore_id, &payload.database).await?;
    let source = open_source(&workspace).await?;
    validate_source(&source, &source_farm).await?;
    if request.mode == RestoreMode::Selected {
        let mut documents_present = false;
        for owner in &request.selected_owners {
            for (database, context) in [(&source, &source_farm), (&state.database, &farm)] {
                let linked: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM document_links WHERE farm_context_id=? AND owner=?)")
                    .bind(context).bind(owner).fetch_one(database).await.map_err(auth::internal_error)?;
                documents_present |= linked;
            }
        }
        if documents_present {
            source.close().await;
            cleanup_workspace(&workspace);
            return Err(selected_documents_error());
        }
    }
    let conflicts = if request.mode == RestoreMode::Selected {
        classify_conflicts(
            &state.database,
            &source,
            &farm,
            &source_farm,
            &request.selected_owners,
        )
        .await?
    } else {
        Vec::new()
    };
    let record_count = count_selected(
        &source,
        "data_records",
        &source_farm,
        &request.selected_owners,
    )
    .await?;
    let attachment_count = if request.mode == RestoreMode::Selected {
        count_selected(
            &source,
            "attachment_metadata",
            &source_farm,
            &request.selected_owners,
        )
        .await?
    } else {
        // The archive includes shared document blobs as well as legacy attachments.
        payload.attachments.len() as i64
    };
    source.close().await;
    cleanup_workspace(&workspace);
    let confirmation = payload.manifest.backup_id().to_owned();
    sqlx::query(
        "INSERT INTO restore_runs
         (id, requested_by_user_id, source_archive_path, source_backup_id, source_installation_id,
          source_farm_context_id, mode, selected_owners_json, status, migration_from, migration_to, conflicts_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'previewed', ?, ?, ?)",
    )
    .bind(&restore_id).bind(&actor.id).bind(&request.archive_path)
    .bind(payload.manifest.backup_id()).bind(payload.manifest.installation_id()).bind(&source_farm)
    .bind(request.mode.as_str()).bind(serde_json::to_string(&request.selected_owners).map_err(auth::internal_error)?)
    .bind(payload.manifest.data_schema_version()).bind(CURRENT_DATA_SCHEMA)
    .bind(serde_json::to_string(&conflicts).map_err(auth::internal_error)?)
    .execute(&state.database).await.map_err(auth::internal_error)?;
    Ok((
        StatusCode::CREATED,
        Json(RestorePreview {
            restore_id,
            backup_id: confirmation.clone(),
            mode: request.mode.as_str().to_owned(),
            source_installation_id: payload.manifest.installation_id().to_owned(),
            source_farm_context_id: source_farm,
            migration_from: payload.manifest.data_schema_version(),
            migration_to: CURRENT_DATA_SCHEMA,
            migration_required: payload.manifest.data_schema_version() < CURRENT_DATA_SCHEMA,
            selected_owners: request.selected_owners,
            conflicts,
            record_count,
            attachment_count,
            confirmation,
        }),
    ))
}

async fn apply_restore(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(request): Json<ApplyRequest>,
) -> ApiResult<Json<RecoveryReport>> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    auth::require_elevation(&state, &headers).await?;
    let row = restore_row(&state.database, &id).await?;
    if row.status != "previewed" || request.confirmation != row.source_backup_id {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "Restore confirmation or state is no longer valid.",
        ));
    }
    let conflicts: Vec<RestoreConflict> =
        serde_json::from_str(&row.conflicts_json).map_err(auth::internal_error)?;
    for conflict in &conflicts {
        if !matches!(
            request
                .resolutions
                .get(&conflict.record_id)
                .map(String::as_str),
            Some("use-backup" | "keep-current")
        ) {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "Every conflict requires an explicit resolution.",
            ));
        }
    }
    let payload = read_available_backup(Path::new(&row.source_archive_path), &request.passphrase)?;
    if payload.manifest.backup_id() != row.source_backup_id {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The selected archive no longer matches the preview.",
        ));
    }
    let safety = backup::create_restore_safety_backup(
        &state,
        &farm,
        &actor.id,
        &request.safety_destination_id,
        &request.passphrase,
        &id,
    )
    .await?;
    let claimed = sqlx::query("UPDATE restore_runs SET status = 'applying', safety_backup_path = ? WHERE id = ? AND status='previewed'")
        .bind(safety.to_string_lossy().as_ref())
        .bind(&id)
        .execute(&state.database)
        .await
        .map_err(auth::internal_error)?;
    if claimed.rows_affected() != 1 {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "This restore is already running or has finished.",
        ));
    }
    let result = async {
    let workspace = prepare_workspace(&state, &id, &payload.database).await?;
    let source = open_source(&workspace).await?;
    validate_source(&source, &row.source_farm_context_id).await?;
    let selected: Vec<String> =
        serde_json::from_str(&row.selected_owners_json).map_err(auth::internal_error)?;
    let mode = parse_mode(&row.mode)?;
    let attachment_paths = if mode == RestoreMode::Selected {
        selected_attachment_paths(
            &source,
            &row.source_farm_context_id,
            &selected,
            &request.resolutions,
        )
        .await?
    } else {
        payload
            .attachments
            .iter()
            .map(|item| item.0.clone())
            .collect()
    };
    source.close().await;
    let restore_attachments: Vec<(String, Vec<u8>)> = payload
        .attachments
        .iter()
        .filter(|item| attachment_paths.contains(&item.0))
        .cloned()
        .collect();
    stage_attachments(&state, &id, &restore_attachments)?;
    let outcome = apply_database(
        &state,
        &workspace,
        &farm,
        &row.source_farm_context_id,
        &mode,
        &selected,
        &request.resolutions,
    )
    .await;
    let (restored_records, kept) = match outcome {
        Ok(value) => value,
        Err(error) => {
            cleanup_workspace(&workspace);
            sqlx::query("UPDATE restore_runs SET status='failed', error_message=? WHERE id=?")
                .bind("The transactional restore failed; the safety backup remains available.")
                .bind(&id)
                .execute(&state.database)
                .await
                .map_err(auth::internal_error)?;
            return Err(error);
        }
    };
    let restored_attachments = commit_attachments(&state, &id, &restore_attachments)?;
    cleanup_workspace(&workspace);
    let checks = integrity_checks(&state).await?;
    if checks.0 != 0 || checks.1 != 0 || checks.2 == 0 {
        sqlx::query("UPDATE restore_runs SET status='failed', error_message=? WHERE id=?")
            .bind("Post-restore integrity checks failed; use the recorded rollback path.")
            .bind(&id)
            .execute(&state.database)
            .await
            .map_err(auth::internal_error)?;
        return Err(auth::api_error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Post-restore integrity checks failed; rollback is available.",
        ));
    }
    let report = RecoveryReport {
        restore_id: id.clone(),
        status: "complete".to_owned(),
        mode: row.mode,
        source_backup_id: row.source_backup_id,
        safety_backup_path: safety.to_string_lossy().into_owned(),
        restored_records,
        restored_attachments,
        kept_current_conflicts: kept,
        foreign_key_violations: checks.0,
        missing_attachments: checks.1,
        owner_memberships: checks.2,
        migration_from: payload.manifest.data_schema_version(),
        migration_to: CURRENT_DATA_SCHEMA,
        rollback_available: true,
    };
    sqlx::query(
        "UPDATE restore_runs SET status='complete', report_json=?, completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?",
    ).bind(serde_json::to_string(&report).map_err(auth::internal_error)?).bind(&id)
      .execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(report))
    }.await;
    if result.is_err() {
        mark_failed(&state.database, &id)
            .await
            .map_err(auth::internal_error)?;
    }
    result
}

async fn rollback_restore(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(request): Json<RollbackRequest>,
) -> ApiResult<Json<RecoveryReport>> {
    backup::manager_and_farm(&state, &headers).await?;
    auth::require_elevation(&state, &headers).await?;
    let row = restore_row(&state.database, &id).await?;
    if !matches!(row.status.as_str(), "complete" | "failed")
        || request.confirmation != format!("ROLLBACK {}", id)
    {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "Rollback confirmation or state is invalid.",
        ));
    }
    let safety = row
        .safety_backup_path
        .clone()
        .ok_or_else(|| auth::api_error(StatusCode::CONFLICT, "No safety backup is recorded."))?;
    let payload = read_available_backup(Path::new(&safety), &request.passphrase)?;
    let claimed = sqlx::query("UPDATE restore_runs SET status='applying',report_json=NULL,error_message=NULL WHERE id=? AND status=?")
        .bind(&id).bind(&row.status).execute(&state.database).await.map_err(auth::internal_error)?;
    if claimed.rows_affected() != 1 {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "This recovery is already running or has finished.",
        ));
    }
    let result = async {
    let source_farm = payload
        .manifest
        .farm_context_ids()
        .first()
        .cloned()
        .ok_or_else(|| restore_validation_error("Safety backup has no farm context.".to_owned()))?;
    let workspace =
        prepare_workspace(&state, &format!("{}-rollback", id), &payload.database).await?;
    let farm = crate::context::active_farm_context(&state.database)
        .await
        .map_err(auth::internal_error)?;
    stage_attachments(&state, &format!("{}-rollback", id), &payload.attachments)?;
    apply_database(
        &state,
        &workspace,
        &farm,
        &source_farm,
        &RestoreMode::Full,
        &[],
        &HashMap::new(),
    )
    .await?;
    let restored_attachments =
        commit_attachments(&state, &format!("{}-rollback", id), &payload.attachments)?;
    cleanup_workspace(&workspace);
    let checks = integrity_checks(&state).await?;
    if checks.0 != 0 || checks.1 != 0 || checks.2 == 0 {
        return Err(auth::api_error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "Rollback integrity validation failed.",
        ));
    }
    let report = RecoveryReport {
        restore_id: id.clone(),
        status: "rolled-back".to_owned(),
        mode: "rollback".to_owned(),
        source_backup_id: payload.manifest.backup_id().to_owned(),
        safety_backup_path: safety,
        restored_records: sqlx::query_scalar("SELECT COUNT(*) FROM data_records")
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?,
        restored_attachments,
        kept_current_conflicts: 0,
        foreign_key_violations: checks.0,
        missing_attachments: checks.1,
        owner_memberships: checks.2,
        migration_from: payload.manifest.data_schema_version(),
        migration_to: CURRENT_DATA_SCHEMA,
        rollback_available: false,
    };
    sqlx::query("UPDATE restore_runs SET status='rolled-back', report_json=?, completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?")
        .bind(serde_json::to_string(&report).map_err(auth::internal_error)?).bind(&id)
        .execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(report))
    }.await;
    if result.is_err() {
        mark_failed(&state.database, &id)
            .await
            .map_err(auth::internal_error)?;
    }
    result
}

async fn restore_row(database: &SqlitePool, id: &str) -> ApiResult<RestoreRow> {
    sqlx::query_as(
        "SELECT source_archive_path, source_backup_id,
                source_farm_context_id, mode, selected_owners_json, status, conflicts_json, safety_backup_path
         FROM restore_runs WHERE id = ?",
    ).bind(id).fetch_optional(database).await.map_err(auth::internal_error)?
      .ok_or_else(|| auth::api_error(StatusCode::NOT_FOUND, "Restore preview not found."))
}

async fn prepare_workspace(state: &AppState, id: &str, database: &[u8]) -> ApiResult<PathBuf> {
    require_recovery_space(
        Path::new(&state.data_directory),
        (database.len() as u64).saturating_mul(2),
    )?;
    let root = PathBuf::from(&state.data_directory)
        .join(".restore-staging")
        .join(id.replace(':', "-"));
    if root.exists() {
        fs::remove_dir_all(&root).map_err(auth::internal_error)?;
    }
    fs::create_dir_all(&root).map_err(auth::internal_error)?;
    let path = root.join("validated.db");
    fs::write(&path, database).map_err(auth::internal_error)?;
    let pool = open_source(&path).await?;
    sqlx::migrate!("../../migrations")
        .run(&pool)
        .await
        .map_err(auth::internal_error)?;
    pool.close().await;
    Ok(path)
}

async fn open_source(path: &Path) -> ApiResult<SqlitePool> {
    let options = SqliteConnectOptions::from_str(&format!("sqlite:{}", path.to_string_lossy()))
        .map_err(auth::internal_error)?
        .create_if_missing(false);
    SqlitePool::connect_with(options)
        .await
        .map_err(auth::internal_error)
}

async fn validate_source(source: &SqlitePool, farm: &str) -> ApiResult<()> {
    let quick: String = sqlx::query_scalar("PRAGMA quick_check")
        .fetch_one(source)
        .await
        .map_err(auth::internal_error)?;
    let foreign: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pragma_foreign_key_check")
        .fetch_one(source)
        .await
        .map_err(auth::internal_error)?;
    let owners: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM context_memberships m JOIN users u ON u.id=m.user_id
         WHERE m.farm_context_id=? AND m.status='active' AND u.active=1
           AND (u.role='owner' OR instr(m.roles_json, 'owner') > 0)",
    )
    .bind(farm)
    .fetch_one(source)
    .await
    .map_err(auth::internal_error)?;
    if quick != "ok" || foreign != 0 || owners == 0 {
        return Err(auth::api_error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "The temporary restore workspace failed database or authorization validation.",
        ));
    }
    Ok(())
}

async fn classify_conflicts(
    current: &SqlitePool,
    source: &SqlitePool,
    target_farm: &str,
    source_farm: &str,
    owners: &[String],
) -> ApiResult<Vec<RestoreConflict>> {
    let mut conflicts = Vec::new();
    for owner in owners {
        let rows: Vec<ConflictSourceRecord> = sqlx::query_as(
            "SELECT id, record_version, payload_json, status, source_owner, source_record_id, source_routine_id
             FROM data_records WHERE farm_context_id=? AND owner=? ORDER BY id",
        ).bind(source_farm).bind(owner).fetch_all(source).await.map_err(auth::internal_error)?;
        for row in rows {
            let id = row.id;
            let version = row.record_version;
            let existing: Option<(i64, String, String)> = sqlx::query_as(
                "SELECT record_version, payload_json, status FROM data_records WHERE farm_context_id=? AND id=?",
            ).bind(target_farm).bind(&id).fetch_optional(current).await.map_err(auth::internal_error)?;
            if let Some((current_version, current_payload, current_status)) = existing {
                if (current_version, &current_payload, &current_status)
                    != (version, &row.payload_json, &row.status)
                {
                    conflicts.push(RestoreConflict {
                        record_id: id.clone(),
                        owner: owner.clone(),
                        kind: "divergent-id".to_owned(),
                        current_version: Some(current_version),
                        backup_version: version,
                    });
                }
            }
            if let (Some(source_owner), Some(source_record_id)) =
                (row.source_owner, row.source_record_id)
            {
                let collision: Option<(String, i64)> = sqlx::query_as(
                    "SELECT id, record_version FROM data_records
                     WHERE farm_context_id=? AND owner=? AND source_owner=? AND source_record_id=?
                       AND COALESCE(source_routine_id, '')=COALESCE(?, '') AND id<>?",
                )
                .bind(target_farm)
                .bind(owner)
                .bind(source_owner)
                .bind(source_record_id)
                .bind(row.source_routine_id)
                .bind(&id)
                .fetch_optional(current)
                .await
                .map_err(auth::internal_error)?;
                if let Some((_, current_version)) = collision {
                    conflicts.push(RestoreConflict {
                        record_id: id,
                        owner: owner.clone(),
                        kind: "source-collision".to_owned(),
                        current_version: Some(current_version),
                        backup_version: version,
                    });
                }
            }
        }
    }
    Ok(conflicts)
}

async fn count_selected(
    source: &SqlitePool,
    table: &str,
    farm: &str,
    owners: &[String],
) -> ApiResult<i64> {
    if owners.is_empty() {
        return sqlx::query_scalar(&format!(
            "SELECT COUNT(*) FROM {table} WHERE farm_context_id=?"
        ))
        .bind(farm)
        .fetch_one(source)
        .await
        .map_err(auth::internal_error);
    }
    let mut count = 0;
    for owner in owners {
        count += sqlx::query_scalar::<_, i64>(&format!(
            "SELECT COUNT(*) FROM {table} WHERE farm_context_id=? AND owner=?"
        ))
        .bind(farm)
        .bind(owner)
        .fetch_one(source)
        .await
        .map_err(auth::internal_error)?;
    }
    Ok(count)
}

async fn apply_database(
    state: &AppState,
    source_path: &Path,
    target_farm: &str,
    source_farm: &str,
    mode: &RestoreMode,
    owners: &[String],
    resolutions: &HashMap<String, String>,
) -> ApiResult<(i64, i64)> {
    let mut connection = state
        .database
        .acquire()
        .await
        .map_err(auth::internal_error)?;
    let escaped = source_path.to_string_lossy().replace('\'', "''");
    sqlx::query(&format!("ATTACH DATABASE '{escaped}' AS restore_source"))
        .execute(&mut *connection)
        .await
        .map_err(auth::internal_error)?;
    let mut transaction = connection.begin().await.map_err(auth::internal_error)?;
    sqlx::query("PRAGMA defer_foreign_keys = ON")
        .execute(&mut *transaction)
        .await
        .map_err(auth::internal_error)?;
    let result = if *mode == RestoreMode::Selected {
        apply_selected(
            &mut transaction,
            target_farm,
            source_farm,
            owners,
            resolutions,
        )
        .await
    } else {
        apply_full(&mut transaction, target_farm, source_farm).await
    };
    let outcome = match result {
        Ok(value) => {
            let foreign: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pragma_foreign_key_check")
                .fetch_one(&mut *transaction)
                .await
                .map_err(auth::internal_error)?;
            if foreign != 0 {
                transaction.rollback().await.map_err(auth::internal_error)?;
                Err(auth::api_error(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "The restore would violate database links.",
                ))
            } else {
                transaction.commit().await.map_err(auth::internal_error)?;
                Ok(value)
            }
        }
        Err(error) => {
            transaction.rollback().await.map_err(auth::internal_error)?;
            Err(error)
        }
    };
    sqlx::query("DETACH DATABASE restore_source")
        .execute(&mut *connection)
        .await
        .map_err(auth::internal_error)?;
    outcome
}

async fn apply_full(
    transaction: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    target_farm: &str,
    source_farm: &str,
) -> ApiResult<(i64, i64)> {
    let farms: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM farm_contexts")
        .fetch_one(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    if farms != 1 {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The installation context changed after preview; full restore was not applied.",
        ));
    }
    // Farm identity travels with its records. Browser-derived record IDs, payloads,
    // history and source links all embed it; changing only the partition column
    // makes a successful transfer invisible to a fresh client.
    let current_farm: String = sqlx::query_scalar("SELECT id FROM farm_contexts")
        .fetch_one(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    if current_farm != target_farm && current_farm != source_farm {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The active farm changed after preview.",
        ));
    }
    let target_farm = current_farm.as_str();
    for table in [
        "data_record_history",
        "change_journal",
        "data_operations",
        "journal_checkpoints",
        "browser_migration_items",
        "browser_migration_runs",
        "attachment_metadata",
        "document_links",
        "data_diagnostics",
        "data_records",
        "module_settings",
        "properties",
        "context_memberships",
    ] {
        sqlx::query(&format!("DELETE FROM {table} WHERE farm_context_id = ?"))
            .bind(target_farm)
            .execute(&mut **transaction)
            .await
            .map_err(auth::internal_error)?;
    }
    sqlx::query("DELETE FROM document_versions WHERE document_id IN (SELECT id FROM documents WHERE farm_context_id=?)")
        .bind(target_farm)
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query("DELETE FROM documents WHERE farm_context_id=?")
        .bind(target_farm)
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query("DELETE FROM user_sessions")
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query("DELETE FROM users")
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO users SELECT * FROM restore_source.users")
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query("DELETE FROM context_memberships WHERE farm_context_id=?")
        .bind(target_farm)
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query(
        "INSERT INTO context_memberships
         SELECT id, user_id, ?, roles_json, status, created_at, archived_at
         FROM restore_source.context_memberships WHERE farm_context_id=?",
    )
    .bind(target_farm)
    .bind(source_farm)
    .execute(&mut **transaction)
    .await
    .map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO properties SELECT id, ?, name, status, created_at, archived_at FROM restore_source.properties WHERE farm_context_id=?")
        .bind(target_farm).bind(source_farm).execute(&mut **transaction).await.map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO module_settings SELECT module_id, ?, enabled, settings_json, updated_at FROM restore_source.module_settings WHERE farm_context_id=?")
        .bind(target_farm).bind(source_farm).execute(&mut **transaction).await.map_err(auth::internal_error)?;
    sqlx::query("DELETE FROM application_settings")
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query(
        "INSERT INTO application_settings SELECT * FROM restore_source.application_settings",
    )
    .execute(&mut **transaction)
    .await
    .map_err(auth::internal_error)?;
    sqlx::query(
        "INSERT INTO data_records
         SELECT id, ?, owner, record_type, schema_version, record_version, status, payload_json,
                source_owner, source_record_id, source_routine_id, created_by_user_id, updated_by_user_id,
                created_at, updated_at, deleted_at
         FROM restore_source.data_records WHERE farm_context_id=?",
    ).bind(target_farm).bind(source_farm).execute(&mut **transaction).await.map_err(auth::internal_error)?;
    sqlx::query("DELETE FROM document_blobs WHERE NOT EXISTS(SELECT 1 FROM document_versions WHERE document_versions.content_hash=document_blobs.content_hash)")
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query(
        "INSERT OR IGNORE INTO document_blobs(content_hash,relative_path,media_type,byte_length,status,created_at)
         SELECT b.content_hash,b.relative_path,b.media_type,b.byte_length,b.status,b.created_at
         FROM restore_source.document_blobs b
         JOIN restore_source.document_versions v ON v.content_hash=b.content_hash
         JOIN restore_source.documents d ON d.id=v.document_id
         WHERE d.farm_context_id=?",
    )
    .bind(source_farm)
    .execute(&mut **transaction)
    .await
    .map_err(auth::internal_error)?;
    sqlx::query(
        "INSERT INTO documents SELECT id, ?, privacy_class, category, safe_caption, source_date, current_version, status, created_by_user_id, created_at, archived_at
         FROM restore_source.documents WHERE farm_context_id=?",
    )
    .bind(target_farm)
    .bind(source_farm)
    .execute(&mut **transaction)
    .await
    .map_err(auth::internal_error)?;
    sqlx::query(
        "INSERT INTO document_versions SELECT v.document_id,v.version,v.content_hash,v.file_name,v.media_type,v.byte_length,v.created_by_user_id,v.created_at
         FROM restore_source.document_versions v JOIN restore_source.documents d ON d.id=v.document_id WHERE d.farm_context_id=?",
    )
    .bind(source_farm)
    .execute(&mut **transaction)
    .await
    .map_err(auth::internal_error)?;
    sqlx::query(
        "INSERT INTO document_links SELECT id,document_id,?,owner,record_id,link_snapshot_json,status,created_by_user_id,created_at,archived_at
         FROM restore_source.document_links WHERE farm_context_id=?",
    )
    .bind(target_farm)
    .bind(source_farm)
    .execute(&mut **transaction)
    .await
    .map_err(auth::internal_error)?;
    sqlx::query("DELETE FROM data_record_history WHERE farm_context_id=?")
        .bind(target_farm)
        .execute(&mut **transaction)
        .await
        .map_err(auth::internal_error)?;
    copy_full_tables(transaction, target_farm, source_farm).await?;
    let count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM data_records WHERE farm_context_id=?")
            .bind(target_farm)
            .fetch_one(&mut **transaction)
            .await
            .map_err(auth::internal_error)?;
    if target_farm != source_farm {
        // Include local operational tables (destinations, policies, checkpoints)
        // so their references remain valid. Identifiers come only from SQLite's
        // own schema and are quoted; values remain bound parameters.
        let tables: Vec<String> = sqlx::query_scalar(
            "SELECT m.name FROM sqlite_master m WHERE m.type='table' AND EXISTS (SELECT 1 FROM pragma_table_info(m.name) p WHERE p.name='farm_context_id')",
        ).fetch_all(&mut **transaction).await.map_err(auth::internal_error)?;
        for table in tables {
            let quoted = table.replace('"', "\"\"");
            sqlx::query(&format!(
                "UPDATE \"{quoted}\" SET farm_context_id=? WHERE farm_context_id=?"
            ))
            .bind(source_farm)
            .bind(target_farm)
            .execute(&mut **transaction)
            .await
            .map_err(auth::internal_error)?;
        }
        sqlx::query("UPDATE farm_contexts SET id=?, name=(SELECT name FROM restore_source.farm_contexts WHERE id=?) WHERE id=?")
            .bind(source_farm).bind(source_farm).bind(target_farm).execute(&mut **transaction).await.map_err(auth::internal_error)?;
    }
    Ok((count, 0))
}

async fn copy_full_tables(
    transaction: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    target: &str,
    source: &str,
) -> ApiResult<()> {
    let statements = [
        "INSERT INTO data_record_history SELECT history_id, record_id, ?, owner, record_type, record_version, payload_json, status, changed_by_user_id, changed_at, change_kind, operation_id, correlation_id, causation_id, source_kind FROM restore_source.data_record_history WHERE farm_context_id=?",
        "INSERT INTO data_operations SELECT operation_id, ?, actor_user_id, fingerprint, result_json, created_at, correlation_id, causation_id, source_kind, client_id FROM restore_source.data_operations WHERE farm_context_id=?",
        "INSERT INTO change_journal SELECT position, ?, operation_id, owner, record_type, record_id, record_version, action, changed_by_user_id, changed_at, correlation_id, causation_id, source_kind, client_id FROM restore_source.change_journal WHERE farm_context_id=?",
        "INSERT INTO journal_checkpoints SELECT consumer_id, ?, position, updated_at FROM restore_source.journal_checkpoints WHERE farm_context_id=?",
        "INSERT INTO browser_migration_runs SELECT id, ?, source_kind, source_version, state, started_by_user_id, started_at, completed_at, error_code, error_message FROM restore_source.browser_migration_runs WHERE farm_context_id=?",
        "INSERT INTO browser_migration_items SELECT run_id, ?, storage_key, content_hash, authoritative_owner, record_count, imported_count, state, error_message FROM restore_source.browser_migration_items WHERE farm_context_id=?",
        "INSERT INTO attachment_metadata SELECT id, ?, owner, record_id, file_name, media_type, byte_length, content_hash, relative_path, status, created_at FROM restore_source.attachment_metadata WHERE farm_context_id=?",
        "INSERT INTO data_diagnostics SELECT id, ?, severity, code, entity_type, entity_id, detail_json, detected_at, resolved_at, resolution FROM restore_source.data_diagnostics WHERE farm_context_id=?",
    ];
    for statement in statements {
        sqlx::query(statement)
            .bind(target)
            .bind(source)
            .execute(&mut **transaction)
            .await
            .map_err(auth::internal_error)?;
    }
    Ok(())
}

fn selected_documents_error() -> (StatusCode, Json<auth::ErrorResponse>) {
    auth::api_error(StatusCode::CONFLICT, "Selected recovery cannot safely restore shared documents. Use full replacement to restore records and their evidence together. No records were changed.")
}

async fn apply_selected(
    transaction: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    target: &str,
    source: &str,
    owners: &[String],
    resolutions: &HashMap<String, String>,
) -> ApiResult<(i64, i64)> {
    // Recheck in the write transaction: documents may have been linked after
    // preview. Never silently restore a record while skipping its evidence.
    for owner in owners {
        let linked: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM document_links WHERE farm_context_id=? AND owner=?) OR EXISTS(SELECT 1 FROM restore_source.document_links WHERE farm_context_id=? AND owner=?)")
            .bind(target).bind(owner).bind(source).bind(owner)
            .fetch_one(&mut **transaction).await.map_err(auth::internal_error)?;
        if linked {
            return Err(selected_documents_error());
        }
    }
    let mut restored = 0;
    let mut kept = 0;
    for owner in owners {
        let ids: Vec<(String,)> = sqlx::query_as(
            "SELECT id FROM restore_source.data_records WHERE farm_context_id=? AND owner=? ORDER BY id",
        ).bind(source).bind(owner).fetch_all(&mut **transaction).await.map_err(auth::internal_error)?;
        for (id,) in ids {
            if resolutions.get(&id).map(String::as_str) == Some("keep-current") {
                kept += 1;
                continue;
            }
            let identical: bool = sqlx::query_scalar(
                "SELECT EXISTS(
                   SELECT 1 FROM data_records current_record
                   JOIN restore_source.data_records source_record ON source_record.id=current_record.id
                   WHERE current_record.farm_context_id=? AND source_record.farm_context_id=?
                     AND current_record.id=? AND current_record.owner=source_record.owner
                     AND current_record.record_type=source_record.record_type
                     AND current_record.schema_version=source_record.schema_version
                     AND current_record.record_version=source_record.record_version
                     AND current_record.status=source_record.status
                     AND current_record.payload_json=source_record.payload_json
                     AND COALESCE(current_record.source_owner, '')=COALESCE(source_record.source_owner, '')
                     AND COALESCE(current_record.source_record_id, '')=COALESCE(source_record.source_record_id, '')
                     AND COALESCE(current_record.source_routine_id, '')=COALESCE(source_record.source_routine_id, '')
                 )",
            )
            .bind(target).bind(source).bind(&id)
            .fetch_one(&mut **transaction).await.map_err(auth::internal_error)?;
            if identical {
                continue;
            }
            sqlx::query(
                "DELETE FROM attachment_metadata WHERE farm_context_id=? AND record_id IN (
                   SELECT current_record.id FROM data_records current_record
                   JOIN restore_source.data_records source_record
                     ON source_record.id=? AND source_record.source_owner=current_record.source_owner
                    AND source_record.source_record_id=current_record.source_record_id
                    AND COALESCE(source_record.source_routine_id, '')=COALESCE(current_record.source_routine_id, '')
                   WHERE current_record.farm_context_id=? AND current_record.id<>?
                 )",
            )
            .bind(target).bind(&id).bind(target).bind(&id)
            .execute(&mut **transaction).await.map_err(auth::internal_error)?;
            sqlx::query(
                "DELETE FROM data_records WHERE farm_context_id=? AND id<>? AND EXISTS (
                   SELECT 1 FROM restore_source.data_records source_record
                   WHERE source_record.id=? AND source_record.source_owner=data_records.source_owner
                     AND source_record.source_record_id=data_records.source_record_id
                     AND COALESCE(source_record.source_routine_id, '')=COALESCE(data_records.source_routine_id, '')
                 )",
            )
            .bind(target).bind(&id).bind(&id)
            .execute(&mut **transaction).await.map_err(auth::internal_error)?;
            sqlx::query("DELETE FROM data_records WHERE farm_context_id=? AND id=?")
                .bind(target)
                .bind(&id)
                .execute(&mut **transaction)
                .await
                .map_err(auth::internal_error)?;
            sqlx::query(
                "INSERT INTO data_records
                 SELECT id, ?, owner, record_type, schema_version, record_version, status, payload_json,
                        source_owner, source_record_id, source_routine_id, NULL, NULL, created_at, updated_at, deleted_at
                 FROM restore_source.data_records WHERE farm_context_id=? AND id=?",
            ).bind(target).bind(source).bind(&id).execute(&mut **transaction).await.map_err(auth::internal_error)?;
            sqlx::query("DELETE FROM attachment_metadata WHERE farm_context_id=? AND record_id=?")
                .bind(target)
                .bind(&id)
                .execute(&mut **transaction)
                .await
                .map_err(auth::internal_error)?;
            sqlx::query(
                "INSERT INTO attachment_metadata
                 SELECT id, ?, owner, record_id, file_name, media_type, byte_length, content_hash, relative_path, status, created_at
                 FROM restore_source.attachment_metadata WHERE farm_context_id=? AND record_id=?",
            ).bind(target).bind(source).bind(&id).execute(&mut **transaction).await.map_err(auth::internal_error)?;
            restored += 1;
        }
    }
    Ok((restored, kept))
}

async fn selected_attachment_paths(
    source: &SqlitePool,
    source_farm: &str,
    owners: &[String],
    resolutions: &HashMap<String, String>,
) -> ApiResult<Vec<String>> {
    let mut paths = Vec::new();
    for owner in owners {
        let rows: Vec<(String, String)> = sqlx::query_as(
            "SELECT record_id, relative_path FROM attachment_metadata
             WHERE farm_context_id=? AND owner=? AND status='active' ORDER BY relative_path",
        )
        .bind(source_farm)
        .bind(owner)
        .fetch_all(source)
        .await
        .map_err(auth::internal_error)?;
        paths.extend(rows.into_iter().filter_map(|(record_id, path)| {
            (resolutions.get(&record_id).map(String::as_str) != Some("keep-current"))
                .then_some(path)
        }));
    }
    Ok(paths)
}

fn validate_recovery_space(available: u64, working_bytes: u64) -> ApiResult<()> {
    let required = working_bytes.saturating_add(16 * 1024 * 1024);
    if available < required {
        return Err(auth::api_error(StatusCode::INSUFFICIENT_STORAGE, "There is not enough free space in the homestead data folder for recovery. Free space and try again; keep the backup and safety backup."));
    }
    Ok(())
}

fn require_recovery_space(root: &Path, working_bytes: u64) -> ApiResult<()> {
    let available = fs4::available_space(root).map_err(|_| {
        auth::api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "The recovery data folder's free space could not be checked.",
        )
    })?;
    validate_recovery_space(available, working_bytes)
}

fn stage_attachments(
    state: &AppState,
    id: &str,
    attachments: &[(String, Vec<u8>)],
) -> ApiResult<()> {
    let bytes = attachments.iter().fold(0u64, |total, (_, bytes)| {
        total.saturating_add(bytes.len() as u64)
    });
    // Account for both staged bytes and their final copy on the same volume.
    require_recovery_space(Path::new(&state.data_directory), bytes.saturating_mul(2))?;
    let root = PathBuf::from(&state.data_directory)
        .join(".restore-staging")
        .join(id.replace(':', "-"))
        .join("attachments");
    for (relative, bytes) in attachments {
        let target = root.join(relative);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(auth::internal_error)?;
        }
        fs::write(target, bytes).map_err(auth::internal_error)?;
    }
    Ok(())
}

fn commit_attachments(
    state: &AppState,
    id: &str,
    attachments: &[(String, Vec<u8>)],
) -> ApiResult<i64> {
    let staging = PathBuf::from(&state.data_directory)
        .join(".restore-staging")
        .join(id.replace(':', "-"))
        .join("attachments");
    for (relative, _) in attachments {
        let source = staging.join(relative);
        let target = PathBuf::from(&state.data_directory).join(relative);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(auth::internal_error)?;
        }
        fs::copy(source, target).map_err(auth::internal_error)?;
    }
    Ok(attachments.len() as i64)
}

async fn integrity_checks(state: &AppState) -> ApiResult<(i64, i64, i64)> {
    let foreign: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pragma_foreign_key_check")
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
    let rows: Vec<(String,)> =
        sqlx::query_as("SELECT relative_path FROM attachment_metadata WHERE status='active' UNION SELECT b.relative_path FROM document_blobs b JOIN document_versions v ON v.content_hash=b.content_hash JOIN documents d ON d.id=v.document_id WHERE d.status='active'")
            .fetch_all(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let missing = rows
        .iter()
        .filter(|row| !PathBuf::from(&state.data_directory).join(&row.0).is_file())
        .count() as i64;
    let owners: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM context_memberships m JOIN users u ON u.id=m.user_id
         WHERE m.status='active' AND u.active=1 AND (u.role='owner' OR instr(m.roles_json, 'owner') > 0)",
    ).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    Ok((foreign, missing, owners))
}

fn cleanup_workspace(database_path: &Path) {
    if let Some(root) = database_path.parent() {
        let _ = fs::remove_dir_all(root);
    }
}

fn read_available_backup(path: &Path, passphrase: &str) -> ApiResult<backup::RestorePayload> {
    let metadata = fs::metadata(path).map_err(|error| auth::api_error(
        if error.kind() == std::io::ErrorKind::NotFound { StatusCode::NOT_FOUND } else { StatusCode::SERVICE_UNAVAILABLE },
        "The backup file is unavailable. Reconnect its destination or choose another saved backup, then try again.",
    ))?;
    if !metadata.is_file() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Choose an encrypted backup file, not a folder.",
        ));
    }
    backup::read_restore_payload(path, passphrase).map_err(restore_validation_error)
}

fn restore_validation_error(_: String) -> (StatusCode, Json<auth::ErrorResponse>) {
    auth::api_error(
        StatusCode::UNPROCESSABLE_ENTITY,
        "The backup is corrupted, incompatible, or the credential is incorrect.",
    )
}

fn valid_owner(owner: &str) -> bool {
    !owner.is_empty()
        && owner.len() <= 80
        && owner
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn parse_mode(value: &str) -> ApiResult<RestoreMode> {
    match value {
        "full" => Ok(RestoreMode::Full),
        "selected" => Ok(RestoreMode::Selected),
        "new-installation" => Ok(RestoreMode::NewInstallation),
        _ => Err(auth::api_error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "The restore mode is invalid.",
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;
    use tempfile::TempDir;

    #[test]
    fn recovery_space_accounts_for_staging_and_reserve() {
        let reserve = 16 * 1024 * 1024;
        assert_eq!(
            validate_recovery_space(reserve + 99, 100).unwrap_err().0,
            StatusCode::INSUFFICIENT_STORAGE
        );
        assert!(validate_recovery_space(reserve + 100, 100).is_ok());
        assert!(validate_recovery_space(u64::MAX - 1, u64::MAX).is_err());
    }

    #[test]
    fn missing_archive_is_distinguished_from_damaged_archive() {
        let directory = tempfile::tempdir().unwrap();
        let missing = directory.path().join("missing.age");
        let error = read_available_backup(&missing, "synthetic passphrase")
            .err()
            .unwrap();
        assert_eq!(error.0, StatusCode::NOT_FOUND);
        assert!(error.1.error.contains("unavailable"));
        fs::write(&missing, b"damaged synthetic archive").unwrap();
        assert_eq!(
            read_available_backup(&missing, "synthetic passphrase")
                .err()
                .unwrap()
                .0,
            StatusCode::UNPROCESSABLE_ENTITY
        );
        assert_eq!(
            read_available_backup(directory.path(), "synthetic passphrase")
                .err()
                .unwrap()
                .0,
            StatusCode::BAD_REQUEST
        );
    }

    #[tokio::test]
    async fn restart_marks_only_unfinished_recovery_failed_and_retains_safety_path() {
        let directory = tempfile::tempdir().unwrap();
        let database = file_database(&directory.path().join("restart.sqlite")).await;
        for status in ["previewed", "applying", "complete", "rolled-back"] {
            sqlx::query("INSERT INTO restore_runs(id,source_archive_path,source_backup_id,source_installation_id,source_farm_context_id,mode,status,migration_from,migration_to,safety_backup_path) VALUES(?, 'synthetic.age','backup:test','installation:test','farm:test','full',?,5,5,'safety.age')")
                .bind(status).bind(status).execute(&database).await.unwrap();
        }
        assert_eq!(recover_interrupted(&database).await.unwrap(), 1);
        assert_eq!(recover_interrupted(&database).await.unwrap(), 0);
        let row: (String, String, String) = sqlx::query_as(
            "SELECT status,safety_backup_path,error_message FROM restore_runs WHERE id='applying'",
        )
        .fetch_one(&database)
        .await
        .unwrap();
        assert_eq!(row.0, "failed");
        assert_eq!(row.1, "safety.age");
        assert!(row.2.contains("interrupted"));
        let unchanged: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM restore_runs WHERE id=status")
                .fetch_one(&database)
                .await
                .unwrap();
        assert_eq!(unchanged, 3);
        database.close().await;
    }

    async fn file_database(path: &Path) -> SqlitePool {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(path)
                    .create_if_missing(true),
            )
            .await
            .expect("test database should open");
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .expect("migrations should apply");
        database
    }

    async fn seed_owner(database: &SqlitePool, user: &str) -> String {
        sqlx::query(
            "INSERT INTO users (id, username, display_name, role, password_hash)
             VALUES (?, ?, 'Restore Owner', 'owner', 'verifier')",
        )
        .bind(user)
        .bind(user)
        .execute(database)
        .await
        .expect("owner should insert");
        let farm: String = sqlx::query_scalar("SELECT farm_context_id FROM active_contexts")
            .fetch_one(database)
            .await
            .expect("active farm should exist");
        farm
    }

    async fn seed_owner_and_record(database: &SqlitePool, user: &str, payload: &str) -> String {
        let farm = seed_owner(database, user).await;
        sqlx::query(
            "INSERT INTO data_records
             (id, farm_context_id, owner, record_type, schema_version, record_version, payload_json)
             VALUES ('record:restore', ?, 'tasks', 'task', 1, 2, ?)",
        )
        .bind(&farm)
        .bind(payload)
        .execute(database)
        .await
        .expect("record should insert");
        sqlx::query(
            "INSERT INTO data_record_history (record_id, farm_context_id, owner, record_type, record_version, payload_json, status, changed_by_user_id, change_kind, operation_id, correlation_id, source_kind) VALUES ('record:restore', ?, 'tasks', 'task', 2, ?, 'active', ?, 'create', 'seed:restore', 'seed:restore', 'fixture')",
        )
        .bind(&farm)
        .bind(payload)
        .bind(user)
        .execute(database)
        .await
        .expect("seed history should insert");

        farm
    }

    #[tokio::test]
    async fn selected_restore_rechecks_document_links_before_changing_records() {
        for linked_in_source in [true, false] {
            let directory = tempfile::tempdir().unwrap();
            let source_path = directory.path().join("source.sqlite");
            let source = file_database(&source_path).await;
            let target = file_database(&directory.path().join("target.sqlite")).await;
            let source_farm =
                seed_owner_and_record(&source, "user:source", r#"{"title":"backup"}"#).await;
            let target_farm =
                seed_owner_and_record(&target, "user:target", r#"{"title":"current"}"#).await;
            let (linked_database, linked_farm) = if linked_in_source {
                (&source, &source_farm)
            } else {
                (&target, &target_farm)
            };
            sqlx::query("INSERT INTO documents(id,farm_context_id,privacy_class,category) VALUES('document:guard',?,'household','evidence')")
                .bind(linked_farm).execute(linked_database).await.unwrap();
            sqlx::query("INSERT INTO document_links(id,document_id,farm_context_id,owner,record_id) VALUES('link:guard','document:guard',?,'tasks','record:restore')")
                .bind(linked_farm).execute(linked_database).await.unwrap();
            source.close().await;
            let state = AppState {
                database: target,
                client: reqwest::Client::new(),
                data_directory: directory.path().to_string_lossy().into_owned(),
                bootstrap_token: None,
            };
            let error = apply_database(
                &state,
                &source_path,
                &target_farm,
                &source_farm,
                &RestoreMode::Selected,
                &["tasks".to_owned()],
                &HashMap::new(),
            )
            .await
            .unwrap_err();
            assert_eq!(error.0, StatusCode::CONFLICT);
            assert!(error.1.error.contains("shared documents"));
            let unchanged: String = sqlx::query_scalar(
                "SELECT payload_json FROM data_records WHERE id='record:restore'",
            )
            .fetch_one(&state.database)
            .await
            .unwrap();
            assert_eq!(unchanged, r#"{"title":"current"}"#);
            state.database.close().await;
        }
    }

    #[test]
    fn restore_inputs_are_bounded() {
        assert!(valid_owner("tasks"));
        assert!(valid_owner("garden_plans"));
        assert!(!valid_owner("../tasks"));
        assert!(parse_mode("selected").is_ok());
        assert!(parse_mode("merge").is_err());
    }

    #[tokio::test]
    async fn selected_and_full_restore_are_deterministic_and_preserve_authorization() {
        let directory = TempDir::new().expect("temporary restore directory should open");
        let source_path = directory.path().join("source.db");
        let target_path = directory.path().join("target.db");
        let source = file_database(&source_path).await;
        let target = file_database(&target_path).await;
        let source_farm =
            seed_owner_and_record(&source, "user:source", r#"{"title":"backup"}"#).await;
        let target_farm =
            seed_owner_and_record(&target, "user:target", r#"{"title":"current"}"#).await;
        source.close().await;
        let state = AppState {
            database: target,
            client: reqwest::Client::new(),
            data_directory: directory.path().to_string_lossy().into_owned(),
            bootstrap_token: None,
        };

        let source_check = open_source(&source_path)
            .await
            .expect("source should reopen");
        let conflicts = classify_conflicts(
            &state.database,
            &source_check,
            &target_farm,
            &source_farm,
            &["tasks".to_owned()],
        )
        .await
        .expect("conflicts should classify");
        source_check.close().await;
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].kind, "divergent-id");

        let resolutions = HashMap::from([("record:restore".to_owned(), "use-backup".to_owned())]);
        assert_eq!(
            apply_database(
                &state,
                &source_path,
                &target_farm,
                &source_farm,
                &RestoreMode::Selected,
                &["tasks".to_owned()],
                &resolutions,
            )
            .await
            .expect("selected restore should apply"),
            (1, 0)
        );
        let history_after_first: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_record_history WHERE record_id='record:restore'",
        )
        .fetch_one(&state.database)
        .await
        .expect("history should be queryable");
        assert_eq!(
            apply_database(
                &state,
                &source_path,
                &target_farm,
                &source_farm,
                &RestoreMode::Selected,
                &["tasks".to_owned()],
                &resolutions,
            )
            .await
            .expect("repeated selected restore should be a no-op"),
            (0, 0)
        );
        let history_after_second: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_record_history WHERE record_id='record:restore'",
        )
        .fetch_one(&state.database)
        .await
        .expect("history should remain queryable");
        assert_eq!(history_after_second, history_after_first);
        let payload: String =
            sqlx::query_scalar("SELECT payload_json FROM data_records WHERE id='record:restore'")
                .fetch_one(&state.database)
                .await
                .expect("restored record should exist");
        assert_eq!(payload, r#"{"title":"backup"}"#);

        for _ in 0..2 {
            apply_database(
                &state,
                &source_path,
                &target_farm,
                &source_farm,
                &RestoreMode::Full,
                &[],
                &HashMap::new(),
            )
            .await
            .expect("full restore should apply repeatedly");
        }
        let owner_memberships: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM context_memberships m JOIN users u ON u.id=m.user_id
             WHERE m.farm_context_id=? AND u.role='owner' AND m.status='active'",
        )
        .bind(&source_farm)
        .fetch_one(&state.database)
        .await
        .expect("authorization should remain valid");
        assert_eq!(owner_memberships, 1);
    }

    #[tokio::test]
    async fn clean_install_restore_preserves_history_source_links_and_attachments() {
        let directory = TempDir::new().expect("temporary drill directory should open");
        let source_path = directory.path().join("source-clean.db");
        let target_path = directory.path().join("target-clean.db");
        let source = file_database(&source_path).await;
        let source_farm =
            seed_owner_and_record(&source, "user:source-clean", r#"{"title":"field drill"}"#).await;
        sqlx::query(
            "UPDATE data_records
             SET source_owner='calendar', source_record_id='event:drill',
                 source_routine_id='routine:drill'
             WHERE id='record:restore'",
        )
        .execute(&source)
        .await
        .expect("source links should update");
        let attachment_path = "attachments/tasks/drill-evidence.txt";
        let attachment_bytes = b"verified disaster recovery evidence".to_vec();
        sqlx::query(
            "INSERT INTO attachment_metadata
             (id, farm_context_id, owner, record_id, file_name, media_type,
              byte_length, content_hash, relative_path)
             VALUES ('attachment:drill', ?, 'tasks', 'record:restore',
                     'drill-evidence.txt', 'text/plain', ?, 'drill-hash', ?)",
        )
        .bind(&source_farm)
        .bind(attachment_bytes.len() as i64)
        .bind(attachment_path)
        .execute(&source)
        .await
        .expect("attachment metadata should insert");
        let source_history: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_record_history
             WHERE farm_context_id=? AND record_id='record:restore'",
        )
        .bind(&source_farm)
        .fetch_one(&source)
        .await
        .expect("source history should be queryable");
        assert!(source_history > 0);
        source.close().await;

        let target = file_database(&target_path).await;
        let target_farm = seed_owner(&target, "user:bootstrap-clean").await;
        let state = AppState {
            database: target,
            client: reqwest::Client::new(),
            data_directory: directory.path().to_string_lossy().into_owned(),
            bootstrap_token: None,
        };
        let migrations_before: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
            .fetch_one(&state.database)
            .await
            .expect("migration history should be queryable");

        for attempt in 0..2 {
            apply_database(
                &state,
                &source_path,
                &target_farm,
                &source_farm,
                &RestoreMode::NewInstallation,
                &[],
                &HashMap::new(),
            )
            .await
            .expect("clean-install restore should be repeatable");
            stage_attachments(
                &state,
                "restore:clean-install-drill",
                &[(attachment_path.to_owned(), attachment_bytes.clone())],
            )
            .expect("attachment should stage");
            assert_eq!(
                commit_attachments(
                    &state,
                    "restore:clean-install-drill",
                    &[(attachment_path.to_owned(), attachment_bytes.clone())],
                )
                .expect("attachment should commit"),
                1
            );
            assert_eq!(
                integrity_checks(&state)
                    .await
                    .expect("restored installation should pass integrity checks"),
                (0, 0, 1)
            );
            if attempt == 0 {
                sqlx::migrate!("../../migrations")
                    .run(&state.database)
                    .await
                    .expect("repeated package migration should be a no-op");
            }
        }

        let restored_links: (Option<String>, Option<String>, Option<String>) = sqlx::query_as(
            "SELECT source_owner, source_record_id, source_routine_id
             FROM data_records WHERE id='record:restore'",
        )
        .fetch_one(&state.database)
        .await
        .expect("restored source links should be queryable");
        assert_eq!(
            restored_links,
            (
                Some("calendar".into()),
                Some("event:drill".into()),
                Some("routine:drill".into())
            )
        );
        let restored_history: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_record_history
             WHERE farm_context_id=? AND record_id='record:restore'",
        )
        .bind(&source_farm)
        .fetch_one(&state.database)
        .await
        .expect("restored history should be queryable");
        assert_eq!(restored_history, source_history);
        let migrations_after: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
            .fetch_one(&state.database)
            .await
            .expect("migration history should remain queryable");
        assert_eq!(migrations_after, migrations_before);
        assert_eq!(
            fs::read(directory.path().join(attachment_path))
                .expect("restored attachment should be readable"),
            attachment_bytes
        );
    }
}
