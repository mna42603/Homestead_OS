use crate::{auth, context, AppState};
use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::{FromRow, Sqlite, Transaction};
use std::collections::{HashMap, HashSet};

const DATA_SCHEMA_VERSION: i64 = 5;

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
struct RecordRow {
    id: String,
    farm_context_id: String,
    owner: String,
    record_type: String,
    schema_version: i64,
    record_version: i64,
    status: String,
    payload_json: String,
    source_owner: Option<String>,
    source_record_id: Option<String>,
    source_routine_id: Option<String>,
    created_at: String,
    updated_at: String,
    deleted_at: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct RecordView {
    id: String,
    farm_context_id: String,
    owner: String,
    record_type: String,
    schema_version: i64,
    record_version: i64,
    status: String,
    payload: Value,
    source_owner: Option<String>,
    source_record_id: Option<String>,
    source_routine_id: Option<String>,
    created_at: String,
    updated_at: String,
    deleted_at: Option<String>,
}

impl TryFrom<RecordRow> for RecordView {
    type Error = serde_json::Error;
    fn try_from(row: RecordRow) -> Result<Self, Self::Error> {
        Ok(Self {
            id: row.id,
            farm_context_id: row.farm_context_id,
            owner: row.owner,
            record_type: row.record_type,
            schema_version: row.schema_version,
            record_version: row.record_version,
            status: row.status,
            payload: serde_json::from_str(&row.payload_json)?,
            source_owner: row.source_owner,
            source_record_id: row.source_record_id,
            source_routine_id: row.source_routine_id,
            created_at: row.created_at,
            updated_at: row.updated_at,
            deleted_at: row.deleted_at,
        })
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RecordQuery {
    farm_context_id: Option<String>,
    owner: Option<String>,
    record_type: Option<String>,
    status: Option<String>,
    after_id: Option<String>,
    limit: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FarmQuery {
    farm_context_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RecordPage {
    items: Vec<RecordView>,
    next_cursor: Option<String>,
    limit: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct JournalQuery {
    farm_context_id: Option<String>,
    owner: Option<String>,
    after: Option<i64>,
    limit: Option<i64>,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct JournalEntry {
    position: i64,
    operation_id: String,
    owner: String,
    record_type: String,
    record_id: String,
    record_version: i64,
    action: String,
    changed_by_user_id: Option<String>,
    changed_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct JournalPage {
    items: Vec<JournalEntry>,
    high_watermark: i64,
    next_position: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AttachmentQuery {
    farm_context_id: Option<String>,
    owner: String,
    record_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AttachmentRequest {
    id: String,
    farm_context_id: Option<String>,
    owner: String,
    record_id: String,
    file_name: String,
    media_type: String,
    byte_length: i64,
    content_hash: String,
    relative_path: String,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct AttachmentView {
    id: String,
    farm_context_id: String,
    owner: String,
    record_id: String,
    file_name: String,
    media_type: String,
    byte_length: i64,
    content_hash: String,
    relative_path: String,
    status: String,
    created_at: String,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WriteRecord {
    id: String,
    owner: String,
    record_type: String,
    schema_version: i64,
    expected_version: Option<i64>,
    status: Option<String>,
    payload: Value,
    source_owner: Option<String>,
    source_record_id: Option<String>,
    source_routine_id: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct TransactionRequest {
    operation_id: String,
    farm_context_id: Option<String>,
    writes: Vec<WriteRecord>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TransactionResult {
    operation_id: String,
    records: Vec<RecordView>,
    replayed: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MigrationItem {
    storage_key: String,
    content_hash: String,
    authoritative_owner: String,
    records: Vec<WriteRecord>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MigrationRequest {
    run_id: String,
    source_version: String,
    items: Vec<MigrationItem>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MigrationResult {
    run_id: String,
    imported: usize,
    skipped: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Diagnostics {
    status: &'static str,
    integrity: String,
    records: i64,
    history: i64,
    journal_high_watermark: i64,
    open_diagnostics: i64,
    orphan_history: i64,
    orphan_attachments: i64,
    history_mismatches: i64,
    incompatible_records: i64,
    incomplete_migrations: i64,
    schema_version: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DataContract {
    contract: &'static str,
    schema_version: i64,
    authority: &'static str,
    pagination: &'static str,
    concurrency: &'static str,
    journal: &'static str,
    migration: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DataContext {
    installation_id: String,
    farm_context_id: String,
}

type ApiResult<T> = auth::ApiResult<T>;

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/data/contract", get(contract))
        .route("/api/data/context", get(data_context))
        .route("/api/data/records", get(list_records))
        .route("/api/data/records/{id}", get(get_record))
        .route("/api/data/transactions", post(write_transaction))
        .route("/api/data/journal", get(read_journal))
        .route(
            "/api/data/attachments",
            get(list_attachments).post(create_attachment),
        )
        .route("/api/data/migrations/browser", post(import_browser))
        .route("/api/data/diagnostics", get(diagnostics))
}

async fn data_context(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<DataContext>> {
    let (_actor, farm) = actor_and_farm(&state, &headers, None).await?;
    let installation_id =
        sqlx::query_scalar("SELECT installation_id FROM active_contexts WHERE farm_context_id = ?")
            .bind(&farm)
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
    Ok(Json(DataContext {
        installation_id,
        farm_context_id: farm,
    }))
}

async fn read_journal(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<JournalQuery>,
) -> ApiResult<Json<JournalPage>> {
    let (actor, farm) = actor_and_farm(&state, &headers, query.farm_context_id.as_deref()).await?;
    if let Some(owner) = query.owner.as_deref() {
        if level(&actor, owner) < 1 {
            return Err(auth::api_error(
                StatusCode::FORBIDDEN,
                "The account cannot read this journal owner.",
            ));
        }
    } else if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Non-manager journal reads must select one authorized owner.",
        ));
    }
    let after = query.after.unwrap_or(0).max(0);
    let limit = query.limit.unwrap_or(100).clamp(1, 500);
    let owner = query.owner;
    let items = sqlx::query_as::<_, JournalEntry>(
        "SELECT position, operation_id, owner, record_type, record_id, record_version, action, changed_by_user_id, changed_at
         FROM change_journal WHERE farm_context_id = ? AND position > ? AND (? IS NULL OR owner = ?) ORDER BY position LIMIT ?",
    )
    .bind(&farm).bind(after).bind(owner.clone()).bind(owner).bind(limit)
    .fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let high_watermark = sqlx::query_scalar(
        "SELECT COALESCE(MAX(position), 0) FROM change_journal WHERE farm_context_id = ?",
    )
    .bind(&farm)
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)?;
    let next_position = items.last().map(|item| item.position).unwrap_or(after);
    Ok(Json(JournalPage {
        items,
        high_watermark,
        next_position,
    }))
}

async fn list_attachments(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<AttachmentQuery>,
) -> ApiResult<Json<Vec<AttachmentView>>> {
    let (actor, farm) = actor_and_farm(&state, &headers, query.farm_context_id.as_deref()).await?;
    if level(&actor, &query.owner) < 1 {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot view these attachments.",
        ));
    }
    let items = sqlx::query_as::<_, AttachmentView>(
        "SELECT id, farm_context_id, owner, record_id, file_name, media_type, byte_length, content_hash, relative_path, status, created_at
         FROM attachment_metadata WHERE farm_context_id = ? AND owner = ? AND (? IS NULL OR record_id = ?) ORDER BY created_at, id",
    )
    .bind(&farm).bind(&query.owner).bind(query.record_id.clone()).bind(query.record_id)
    .fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(items))
}

async fn create_attachment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<AttachmentRequest>,
) -> ApiResult<(StatusCode, Json<AttachmentView>)> {
    let (actor, farm) =
        actor_and_farm(&state, &headers, request.farm_context_id.as_deref()).await?;
    let safe_path = request.relative_path.replace('\\', "/");
    if level(&actor, &request.owner) < 2 {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot attach files to this owner.",
        ));
    }
    if request.id.trim().is_empty()
        || request.file_name.trim().is_empty()
        || request.media_type.trim().is_empty()
        || request.byte_length < 0
        || request.content_hash.len() != 64
        || !request
            .content_hash
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit())
        || safe_path.starts_with('/')
        || safe_path.split('/').any(|part| part == "..")
        || safe_path.contains(':')
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Attachment metadata or relative path is invalid.",
        ));
    }
    let record = fetch_record(&state.database, &request.record_id).await?;
    if record.farm_context_id != farm || record.owner != request.owner {
        return Err(auth::api_error(
            StatusCode::NOT_FOUND,
            "The attachment record was not found.",
        ));
    }
    sqlx::query("INSERT INTO attachment_metadata (id, farm_context_id, owner, record_id, file_name, media_type, byte_length, content_hash, relative_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(&request.id).bind(&farm).bind(&request.owner).bind(&request.record_id).bind(&request.file_name)
        .bind(&request.media_type).bind(request.byte_length).bind(request.content_hash.to_ascii_lowercase()).bind(&safe_path)
        .execute(&state.database).await.map_err(map_constraint)?;
    let item = sqlx::query_as::<_, AttachmentView>(
        "SELECT id, farm_context_id, owner, record_id, file_name, media_type, byte_length, content_hash, relative_path, status, created_at FROM attachment_metadata WHERE id = ?",
    )
    .bind(&request.id).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    Ok((StatusCode::CREATED, Json(item)))
}

async fn actor_and_farm(
    state: &AppState,
    headers: &HeaderMap,
    requested: Option<&str>,
) -> ApiResult<(auth::UserRecord, String)> {
    let actor = auth::authenticated_user(state, headers).await?;
    let active = context::active_farm_context(&state.database)
        .await
        .map_err(auth::internal_error)?;
    let farm = requested.unwrap_or(&active).to_owned();
    if farm != active
        || !context::require_membership(&state.database, &actor.id, &farm)
            .await
            .map_err(auth::internal_error)?
    {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The requested farm context is unavailable to this account.",
        ));
    }
    Ok((actor, farm))
}

fn level(user: &auth::UserRecord, owner: &str) -> i8 {
    if matches!(user.role.as_str(), "owner" | "parent") {
        return 3;
    }
    let permissions: HashMap<String, String> =
        serde_json::from_str(&user.permissions_json).unwrap_or_default();
    match permissions
        .get(owner)
        .or_else(|| permissions.get("*"))
        .map(String::as_str)
    {
        Some("manage") => 3,
        Some("participate") => 2,
        Some("view") => 1,
        _ => 0,
    }
}

fn validate_write(user: &auth::UserRecord, value: &WriteRecord) -> ApiResult<()> {
    if value.id.trim().is_empty()
        || value.owner.trim().is_empty()
        || value.record_type.trim().is_empty()
        || value.schema_version < 1
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "A record needs stable identity, owner, type, and schema version.",
        ));
    }
    if !value.payload.is_object() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Record payload must be a JSON object.",
        ));
    }
    if level(user, &value.owner) < 2 {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot write this record owner.",
        ));
    }
    let status = value.status.as_deref().unwrap_or("active");
    if !matches!(status, "active" | "inactive" | "archived" | "deleted") {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Record status is invalid.",
        ));
    }
    Ok(())
}

async fn contract() -> Json<DataContract> {
    Json(DataContract {
        contract: "homestead-data.v1",
        schema_version: DATA_SCHEMA_VERSION,
        authority: "sqlite",
        pagination: "stable-id-cursor",
        concurrency: "expected-record-version",
        journal: "monotonic-farm-position",
        migration: "content-hash-idempotent",
    })
}

async fn list_records(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<RecordQuery>,
) -> ApiResult<Json<RecordPage>> {
    let (actor, farm) = actor_and_farm(&state, &headers, query.farm_context_id.as_deref()).await?;
    if let Some(owner) = query.owner.as_deref() {
        if level(&actor, owner) < 1 {
            return Err(auth::api_error(
                StatusCode::FORBIDDEN,
                "The account cannot view this record owner.",
            ));
        }
    } else if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Non-manager queries must select one authorized owner.",
        ));
    }
    let owner = query.owner.clone();
    let record_type = query.record_type.clone();
    let status = query.status.clone().unwrap_or_else(|| "active".to_owned());
    let after = query.after_id.unwrap_or_default();
    let limit = query.limit.unwrap_or(100).clamp(1, 500);
    let rows = sqlx::query_as::<_, RecordRow>(
        "SELECT id, farm_context_id, owner, record_type, schema_version, record_version, status, payload_json, source_owner, source_record_id, source_routine_id, created_at, updated_at, deleted_at
         FROM data_records WHERE farm_context_id = ? AND (? IS NULL OR owner = ?) AND (? IS NULL OR record_type = ?) AND status = ? AND id > ? ORDER BY id LIMIT ?",
    )
    .bind(farm).bind(owner.clone()).bind(owner).bind(record_type.clone()).bind(record_type).bind(status).bind(after).bind(limit)
    .fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let next_cursor = if rows.len() == limit as usize {
        rows.last().map(|row| row.id.clone())
    } else {
        None
    };
    let items = rows
        .into_iter()
        .map(RecordView::try_from)
        .collect::<Result<Vec<_>, _>>()
        .map_err(auth::internal_error)?;
    Ok(Json(RecordPage {
        items,
        next_cursor,
        limit,
    }))
}

async fn get_record(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Query(query): Query<FarmQuery>,
) -> ApiResult<Json<RecordView>> {
    let (actor, farm) = actor_and_farm(&state, &headers, query.farm_context_id.as_deref()).await?;
    let row = fetch_record(&state.database, &id).await?;
    if row.farm_context_id != farm || level(&actor, &row.owner) < 1 {
        return Err(auth::api_error(
            StatusCode::NOT_FOUND,
            "Record was not found.",
        ));
    }
    Ok(Json(
        RecordView::try_from(row).map_err(auth::internal_error)?,
    ))
}

async fn write_transaction(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<TransactionRequest>,
) -> ApiResult<(StatusCode, Json<TransactionResult>)> {
    let (actor, farm) =
        actor_and_farm(&state, &headers, request.farm_context_id.as_deref()).await?;
    let (result, created) = apply_transaction(&state, &actor, &farm, request, "update").await?;
    Ok((
        if created {
            StatusCode::CREATED
        } else {
            StatusCode::OK
        },
        Json(result),
    ))
}

async fn apply_transaction(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    request: TransactionRequest,
    action_hint: &str,
) -> ApiResult<(TransactionResult, bool)> {
    if request.operation_id.trim().is_empty() || request.writes.is_empty() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "A transaction needs an operation ID and at least one write.",
        ));
    }
    for write in &request.writes {
        validate_write(actor, write)?;
    }
    let request_bytes = serde_json::to_vec(&request).map_err(auth::internal_error)?;
    let fingerprint = hex::encode(Sha256::digest(&request_bytes));
    if let Some((saved_fingerprint, result_json)) = sqlx::query_as::<_, (String, String)>(
        "SELECT fingerprint, result_json FROM data_operations WHERE operation_id = ?",
    )
    .bind(&request.operation_id)
    .fetch_optional(&state.database)
    .await
    .map_err(auth::internal_error)?
    {
        if saved_fingerprint != fingerprint {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "The operation ID was already used for different input.",
            ));
        }
        let mut result: TransactionResult =
            serde_json::from_str(&result_json).map_err(auth::internal_error)?;
        result.replayed = true;
        return Ok((result, false));
    }
    let mut transaction = state.database.begin().await.map_err(auth::internal_error)?;
    let mut records = Vec::with_capacity(request.writes.len());
    for write in &request.writes {
        let existing = sqlx::query_as::<_, (i64, String, String)>(
            "SELECT record_version, farm_context_id, owner FROM data_records WHERE id = ?",
        )
        .bind(&write.id)
        .fetch_optional(&mut *transaction)
        .await
        .map_err(auth::internal_error)?;
        let (version, action) = match existing {
            Some((current, record_farm, record_owner)) => {
                if record_farm != farm || record_owner != write.owner {
                    return Err(auth::api_error(
                        StatusCode::CONFLICT,
                        "Stable record identity cannot change farm or owner.",
                    ));
                }
                if write.expected_version != Some(current) {
                    return Err(auth::api_error(
                        StatusCode::CONFLICT,
                        "The record version is stale.",
                    ));
                }
                let next = current + 1;
                sqlx::query(
                    "UPDATE data_records SET record_type = ?, schema_version = ?, record_version = ?, status = ?, payload_json = ?, source_owner = ?, source_record_id = ?, source_routine_id = ?, updated_by_user_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), deleted_at = CASE WHEN ? = 'deleted' THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END WHERE id = ?",
                )
                .bind(&write.record_type).bind(write.schema_version).bind(next).bind(write.status.as_deref().unwrap_or("active"))
                .bind(serde_json::to_string(&write.payload).map_err(auth::internal_error)?).bind(&write.source_owner).bind(&write.source_record_id).bind(&write.source_routine_id)
                .bind(&actor.id).bind(write.status.as_deref().unwrap_or("active")).bind(&write.id).execute(&mut *transaction).await.map_err(auth::internal_error)?;
                (
                    next,
                    if write.status.as_deref() == Some("deleted") {
                        "delete"
                    } else {
                        action_hint
                    },
                )
            }
            None => {
                if write.expected_version.unwrap_or(0) != 0 {
                    return Err(auth::api_error(
                        StatusCode::CONFLICT,
                        "A new record cannot require an existing version.",
                    ));
                }
                sqlx::query(
                    "INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, status, payload_json, source_owner, source_record_id, source_routine_id, created_by_user_id, updated_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                )
                .bind(&write.id).bind(farm).bind(&write.owner).bind(&write.record_type).bind(write.schema_version).bind(write.status.as_deref().unwrap_or("active"))
                .bind(serde_json::to_string(&write.payload).map_err(auth::internal_error)?).bind(&write.source_owner).bind(&write.source_record_id).bind(&write.source_routine_id)
                .bind(&actor.id).bind(&actor.id).execute(&mut *transaction).await.map_err(map_constraint)?;
                (
                    1,
                    if action_hint == "migration" {
                        "migration"
                    } else {
                        "create"
                    },
                )
            }
        };
        sqlx::query("INSERT INTO change_journal (farm_context_id, operation_id, owner, record_type, record_id, record_version, action, changed_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(farm).bind(&request.operation_id).bind(&write.owner).bind(&write.record_type).bind(&write.id).bind(version).bind(action).bind(&actor.id)
            .execute(&mut *transaction).await.map_err(map_constraint)?;
        if matches!(action_hint, "migration" | "repair") {
            sqlx::query("UPDATE data_record_history SET change_kind = ? WHERE record_id = ? AND record_version = ?")
                .bind(action_hint)
                .bind(&write.id)
                .bind(version)
                .execute(&mut *transaction)
                .await
                .map_err(auth::internal_error)?;
        }
        let row = fetch_record_tx(&mut transaction, &write.id).await?;
        records.push(RecordView::try_from(row).map_err(auth::internal_error)?);
    }
    let result = TransactionResult {
        operation_id: request.operation_id.clone(),
        records,
        replayed: false,
    };
    sqlx::query("INSERT INTO data_operations (operation_id, farm_context_id, actor_user_id, fingerprint, result_json) VALUES (?, ?, ?, ?, ?)")
        .bind(&request.operation_id).bind(farm).bind(&actor.id).bind(fingerprint).bind(serde_json::to_string(&result).map_err(auth::internal_error)?)
        .execute(&mut *transaction).await.map_err(map_constraint)?;
    transaction.commit().await.map_err(auth::internal_error)?;
    Ok((result, true))
}

async fn import_browser(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<MigrationRequest>,
) -> ApiResult<Json<MigrationResult>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a manager can run browser migration.",
        ));
    }
    if request.run_id.trim().is_empty() || request.items.is_empty() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Migration run and items are required.",
        ));
    }
    let mut record_ids = HashSet::new();
    for item in &request.items {
        if item.storage_key.trim().is_empty()
            || item.authoritative_owner.trim().is_empty()
            || item.content_hash.len() != 64
            || !item
                .content_hash
                .bytes()
                .all(|byte| byte.is_ascii_hexdigit())
        {
            return Err(auth::api_error(
                StatusCode::BAD_REQUEST,
                "Migration items require a storage key, owner, and SHA-256 content hash.",
            ));
        }
        for record in &item.records {
            validate_write(&actor, record)?;
            if record.owner != item.authoritative_owner {
                return Err(auth::api_error(
                    StatusCode::BAD_REQUEST,
                    "A migrated record owner does not match its source authority.",
                ));
            }
            if !record_ids.insert(record.id.clone()) {
                return Err(auth::api_error(
                    StatusCode::BAD_REQUEST,
                    "A migration plan contains duplicate stable record IDs.",
                ));
            }
        }
    }
    sqlx::query("INSERT OR IGNORE INTO browser_migration_runs (id, farm_context_id, source_version, state, started_by_user_id) VALUES (?, ?, ?, 'running', ?)")
        .bind(&request.run_id).bind(&farm).bind(&request.source_version).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
    let mut imported = 0usize;
    let mut skipped = 0usize;
    for item in request.items {
        let MigrationItem {
            storage_key,
            content_hash,
            authoritative_owner,
            mut records,
        } = item;
        let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM browser_migration_items WHERE farm_context_id = ? AND storage_key = ? AND content_hash = ?")
            .bind(&farm).bind(&storage_key).bind(&content_hash).fetch_one(&state.database).await.map_err(auth::internal_error)?;
        if exists > 0 {
            skipped += records.len();
            continue;
        }
        let operation_id = format!("migration:{}:{}", request.run_id, storage_key);
        let records_len = records.len();
        if records_len == 0 {
            sqlx::query("INSERT INTO browser_migration_items (run_id, farm_context_id, storage_key, content_hash, authoritative_owner, record_count, imported_count, state) VALUES (?, ?, ?, ?, ?, 0, 0, 'imported')")
                .bind(&request.run_id).bind(&farm).bind(&storage_key).bind(&content_hash).bind(&authoritative_owner)
                .execute(&state.database).await.map_err(map_constraint)?;
            continue;
        }
        for record in &mut records {
            record.expected_version = sqlx::query_scalar::<_, i64>(
                "SELECT record_version FROM data_records WHERE id = ? AND farm_context_id = ? AND owner = ?",
            )
            .bind(&record.id)
            .bind(&farm)
            .bind(&record.owner)
            .fetch_optional(&state.database)
            .await
            .map_err(auth::internal_error)?;
            if record.expected_version.is_none() {
                record.expected_version = Some(0);
            }
        }
        let transaction_request = TransactionRequest {
            operation_id,
            farm_context_id: Some(farm.clone()),
            writes: records,
        };
        apply_transaction(&state, &actor, &farm, transaction_request, "migration").await?;
        sqlx::query("INSERT INTO browser_migration_items (run_id, farm_context_id, storage_key, content_hash, authoritative_owner, record_count, imported_count, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'imported')")
            .bind(&request.run_id).bind(&farm).bind(&storage_key).bind(&content_hash).bind(&authoritative_owner).bind(records_len as i64).bind(records_len as i64)
            .execute(&state.database).await.map_err(map_constraint)?;
        imported += records_len;
    }
    sqlx::query("UPDATE browser_migration_runs SET state = 'completed', completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
        .bind(&request.run_id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(MigrationResult {
        run_id: request.run_id,
        imported,
        skipped,
    }))
}

async fn diagnostics(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Diagnostics>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a manager can view data diagnostics.",
        ));
    }
    let integrity: String = sqlx::query_scalar("PRAGMA integrity_check")
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
    let records: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM data_records WHERE farm_context_id = ?")
            .bind(&farm)
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let history: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM data_record_history WHERE farm_context_id = ?")
            .bind(&farm)
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let journal_high_watermark: i64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(position), 0) FROM change_journal WHERE farm_context_id = ?",
    )
    .bind(&farm)
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)?;
    let open_diagnostics: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM data_diagnostics WHERE farm_context_id = ? AND resolved_at IS NULL",
    )
    .bind(&farm)
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)?;
    let orphan_history: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM data_record_history h LEFT JOIN data_records r ON r.id = h.record_id WHERE h.farm_context_id = ? AND r.id IS NULL AND h.change_kind != 'delete'").bind(&farm).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let orphan_attachments: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM attachment_metadata a LEFT JOIN data_records r ON r.id = a.record_id AND r.farm_context_id = a.farm_context_id WHERE a.farm_context_id = ? AND r.id IS NULL")
        .bind(&farm).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let history_mismatches: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM data_records r WHERE r.farm_context_id = ? AND COALESCE((SELECT MAX(h.record_version) FROM data_record_history h WHERE h.record_id = r.id), 0) != r.record_version")
        .bind(&farm).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let incompatible_records: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM data_records WHERE farm_context_id = ? AND schema_version > ?",
    )
    .bind(&farm)
    .bind(DATA_SCHEMA_VERSION)
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)?;
    let incomplete_migrations: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM browser_migration_runs WHERE farm_context_id = ? AND state != 'completed'")
        .bind(&farm).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let degraded = integrity != "ok"
        || orphan_history > 0
        || orphan_attachments > 0
        || history_mismatches > 0
        || incompatible_records > 0
        || incomplete_migrations > 0;
    Ok(Json(Diagnostics {
        status: if degraded { "degraded" } else { "ok" },
        integrity,
        records,
        history,
        journal_high_watermark,
        open_diagnostics,
        orphan_history,
        orphan_attachments,
        history_mismatches,
        incompatible_records,
        incomplete_migrations,
        schema_version: DATA_SCHEMA_VERSION,
    }))
}

async fn fetch_record(database: &sqlx::SqlitePool, id: &str) -> ApiResult<RecordRow> {
    sqlx::query_as::<_, RecordRow>("SELECT id, farm_context_id, owner, record_type, schema_version, record_version, status, payload_json, source_owner, source_record_id, source_routine_id, created_at, updated_at, deleted_at FROM data_records WHERE id = ?")
        .bind(id).fetch_optional(database).await.map_err(auth::internal_error)?.ok_or_else(|| auth::api_error(StatusCode::NOT_FOUND, "Record was not found."))
}

async fn fetch_record_tx(
    transaction: &mut Transaction<'_, Sqlite>,
    id: &str,
) -> ApiResult<RecordRow> {
    sqlx::query_as::<_, RecordRow>("SELECT id, farm_context_id, owner, record_type, schema_version, record_version, status, payload_json, source_owner, source_record_id, source_routine_id, created_at, updated_at, deleted_at FROM data_records WHERE id = ?")
        .bind(id).fetch_one(&mut **transaction).await.map_err(auth::internal_error)
}

fn map_constraint(error: sqlx::Error) -> (StatusCode, Json<auth::ErrorResponse>) {
    if error.to_string().contains("UNIQUE constraint failed") {
        auth::api_error(
            StatusCode::CONFLICT,
            "A stable ID, source identity, or operation already exists.",
        )
    } else {
        auth::internal_error(error)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;

    async fn fixture() -> (AppState, auth::UserRecord, String) {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("in-memory database should open");
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .expect("schema migrations should apply");
        sqlx::query("INSERT INTO users (id, username, display_name, role, password_hash) VALUES ('user:owner', 'owner', 'Owner', 'owner', 'unused')")
            .execute(&database)
            .await
            .expect("owner should be inserted");
        let membership_count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM context_memberships WHERE user_id = 'user:owner'",
        )
        .fetch_one(&database)
        .await
        .expect("membership should be queryable");
        assert_eq!(
            membership_count, 1,
            "new users inherit the active farm context"
        );
        let actor = sqlx::query_as::<_, auth::UserRecord>("SELECT id, username, display_name, role, birth_date, sex, color, permissions_json, active, created_at, updated_at FROM users WHERE id = 'user:owner'")
            .fetch_one(&database)
            .await
            .expect("owner should be queryable");
        let farm = sqlx::query_scalar("SELECT farm_context_id FROM active_contexts LIMIT 1")
            .fetch_one(&database)
            .await
            .expect("active farm should exist");
        (
            AppState {
                database,
                client: reqwest::Client::new(),
                data_directory: "memory".to_owned(),
            },
            actor,
            farm,
        )
    }

    fn write(id: &str, expected_version: Option<i64>, title: &str) -> WriteRecord {
        WriteRecord {
            id: id.to_owned(),
            owner: "tasks".to_owned(),
            record_type: "task".to_owned(),
            schema_version: DATA_SCHEMA_VERSION,
            expected_version,
            status: Some("active".to_owned()),
            payload: serde_json::json!({ "title": title }),
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        }
    }

    #[tokio::test]
    async fn transaction_is_atomic_versioned_and_idempotent() {
        let (state, actor, farm) = fixture().await;
        let request = TransactionRequest {
            operation_id: "operation:create".to_owned(),
            farm_context_id: Some(farm.clone()),
            writes: vec![write("record:task-1", Some(0), "Feed")],
        };
        let (created, was_created) = apply_transaction(&state, &actor, &farm, request, "update")
            .await
            .expect("create should succeed");
        assert!(was_created);
        assert_eq!(created.records[0].record_version, 1);

        let replay = TransactionRequest {
            operation_id: "operation:create".to_owned(),
            farm_context_id: Some(farm.clone()),
            writes: vec![write("record:task-1", Some(0), "Feed")],
        };
        let (replayed, was_created) = apply_transaction(&state, &actor, &farm, replay, "update")
            .await
            .expect("replay should succeed");
        assert!(!was_created);
        assert!(replayed.replayed);

        let stale = TransactionRequest {
            operation_id: "operation:stale".to_owned(),
            farm_context_id: Some(farm.clone()),
            writes: vec![write("record:task-1", Some(0), "Changed")],
        };
        let error = apply_transaction(&state, &actor, &farm, stale, "update")
            .await
            .expect_err("stale update should fail");
        assert_eq!(error.0, StatusCode::CONFLICT);
        let history: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_record_history WHERE record_id = 'record:task-1'",
        )
        .fetch_one(&state.database)
        .await
        .expect("history should be queryable");
        assert_eq!(history, 1);
    }

    #[tokio::test]
    async fn linked_writes_roll_back_when_any_record_conflicts() {
        let (state, actor, farm) = fixture().await;
        let request = TransactionRequest {
            operation_id: "operation:linked".to_owned(),
            farm_context_id: Some(farm.clone()),
            writes: vec![
                write("record:first", Some(0), "First"),
                write("record:second", Some(2), "Second"),
            ],
        };
        let error = apply_transaction(&state, &actor, &farm, request, "update")
            .await
            .expect_err("invalid linked write should fail");
        assert_eq!(error.0, StatusCode::CONFLICT);
        let records: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM data_records")
            .fetch_one(&state.database)
            .await
            .expect("records should be queryable");
        let journal: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM change_journal")
            .fetch_one(&state.database)
            .await
            .expect("journal should be queryable");
        assert_eq!((records, journal), (0, 0));
    }
}
