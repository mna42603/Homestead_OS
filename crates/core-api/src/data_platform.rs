mod task_completion;
mod task_supplies;
mod work_queries;
mod work_scope;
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

const DATA_SCHEMA_VERSION: i64 = 6;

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
    work_view: Option<String>,
    from_date: Option<String>,
    through_date: Option<String>,
    archived: Option<bool>,
    category_id: Option<String>,
    participant_id: Option<String>,
    asset_id: Option<String>,
    location_id: Option<String>,
    maintenance_only: Option<bool>,
    search: Option<String>,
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
    coverage: &'static str,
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
    correlation_id: Option<String>,
    causation_id: Option<String>,
    source_kind: String,
    client_id: Option<String>,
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
pub(crate) struct WriteRecord {
    pub(crate) id: String,
    pub(crate) owner: String,
    pub(crate) record_type: String,
    pub(crate) schema_version: i64,
    pub(crate) expected_version: Option<i64>,
    pub(crate) status: Option<String>,
    pub(crate) payload: Value,
    pub(crate) source_owner: Option<String>,
    pub(crate) source_record_id: Option<String>,
    pub(crate) source_routine_id: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct TransactionRequest {
    operation_id: String,
    correlation_id: Option<String>,
    causation_id: Option<String>,
    source_kind: Option<String>,
    correction_of_operation_id: Option<String>,
    client_id: Option<String>,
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepairRequest {
    operation_id: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RepairResult {
    operation_id: String,
    repaired_history: u64,
    quarantined_attachments: u64,
    failed_migrations: u64,
    diagnostics_recorded: u64,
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
    failed_migrations: i64,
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
    restricted: bool,
    readable_owners: Vec<String>,
    writable_owners: Vec<String>,
    shared_documents: Vec<Value>,
}

type ApiResult<T> = auth::ApiResult<T>;

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/tasks/complete", post(task_completion::complete))
        .route("/api/tasks/{id}/work", get(task_completion::work_context))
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
        .route("/api/data/repair", post(repair))
}

async fn data_context(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<DataContext>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    let installation_id: String =
        sqlx::query_scalar("SELECT installation_id FROM active_contexts WHERE farm_context_id = ?")
            .bind(&farm)
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let restricted = !matches!(actor.role.as_str(), "owner" | "parent");
    let owners = [
        "context",
        "identity",
        "settings",
        "tasks",
        "calendar",
        "scheduling",
        "audit",
        "garden",
        "property",
        "livestock",
        "weather",
        "homeschool",
        "documents",
        "inventory",
        "accounting",
    ];
    let readable_owners = owners
        .iter()
        .filter(|owner| level(&actor, owner) >= 1)
        .map(|owner| (*owner).to_owned())
        .collect();
    let writable_owners = owners
        .iter()
        .filter(|owner| level(&actor, owner) >= 2)
        .map(|owner| (*owner).to_owned())
        .collect();
    let shared_documents = if restricted {
        crate::restricted_bootstrap::documents(&state.database, &actor, &farm, &installation_id)
            .await
            .map_err(auth::internal_error)?
    } else {
        vec![]
    };
    Ok(Json(DataContext {
        installation_id,
        farm_context_id: farm,
        restricted,
        readable_owners,
        writable_owners,
        shared_documents,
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
        "SELECT position, operation_id, correlation_id, causation_id, source_kind, client_id, owner, record_type, record_id, record_version, action, changed_by_user_id, changed_at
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

fn validate_write(user: &auth::UserRecord, value: &WriteRecord, farm: &str) -> ApiResult<()> {
    validate_write_scope(user, value, false, farm)
}

fn validate_write_scope(
    user: &auth::UserRecord,
    value: &WriteRecord,
    task_command: bool,
    farm: &str,
) -> ApiResult<()> {
    if !task_command
        && !matches!(user.role.as_str(), "owner" | "parent")
        && matches!(value.owner.as_str(), "tasks" | "calendar" | "scheduling")
    {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Use an authorized work action; direct coordination record changes require a manager.",
        ));
    }
    crate::location::validate_consent_write(user, value, farm)?;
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
    if contains_secret_field(&value.payload) {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Record payloads cannot contain credentials or secrets; store them through the credential boundary instead.",
        ));
    }
    if value.owner == "inventory" {
        if !matches!(user.role.as_str(), "owner" | "parent") {
            return Err(auth::api_error(
                StatusCode::FORBIDDEN,
                "Only a household manager can change inventory.",
            ));
        }
        crate::inventory::validate_write(value)
            .map_err(|message| auth::api_error(StatusCode::BAD_REQUEST, message))?;
    }
    if level(user, &value.owner) < 2
        && !(task_command
            && matches!(
                value.owner.as_str(),
                "tasks" | "scheduling" | "garden" | "property" | "calendar"
            ))
    {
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

fn contains_secret_field(value: &Value) -> bool {
    match value {
        Value::Object(object) => object.iter().any(|(key, nested)| {
            matches!(
                key.to_ascii_lowercase().replace(['-', '_'], "").as_str(),
                "password"
                    | "passwordhash"
                    | "passphrase"
                    | "secret"
                    | "token"
                    | "apikey"
                    | "authorization"
            ) || contains_secret_field(nested)
        }),
        Value::Array(values) => values.iter().any(contains_secret_field),
        _ => false,
    }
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
    let work_filter = work_queries::WorkFilter::parse(&query)?;
    let record_type = query.record_type.clone();
    let status = query.status.clone().unwrap_or_else(|| "active".to_owned());
    let after = query.after_id.clone().unwrap_or_default();
    let limit = query.limit.unwrap_or(100).clamp(1, 500);
    let search_term = work_queries::search_term(&query)?;
    let manager = matches!(actor.role.as_str(), "owner" | "parent");
    let coverage =
        if query.work_view.is_some() || query.record_type.is_some() || search_term.is_some() {
            "filtered"
        } else {
            "owner"
        };
    if let Some(term) = search_term.as_deref().filter(|_| !manager) {
        let items = list_projected_search_page(
            &state,
            &actor,
            &farm,
            ProjectedSearch {
                query: &query,
                work_filter: &work_filter,
                status: &status,
                after: &after,
                limit,
                term,
            },
        )
        .await?;
        let next_cursor = if items.len() == limit as usize {
            items.last().map(|item| item.id.clone())
        } else {
            None
        };
        return Ok(Json(RecordPage {
            items,
            next_cursor,
            limit,
            coverage,
        }));
    }
    let mut sql = record_list_sql(
        &farm,
        owner.as_deref(),
        record_type.as_deref(),
        &work_filter,
        &query,
        manager,
    )?;
    work_scope::append_visibility(&state, &actor, &farm, query.owner.as_deref(), &mut sql).await?;
    sql.push(" AND status = ")
        .push_bind(status)
        .push(" AND id > ")
        .push_bind(after)
        .push(" ORDER BY id LIMIT ")
        .push_bind(limit);
    let rows = sql
        .build_query_as::<RecordRow>()
        .fetch_all(&state.database)
        .await
        .map_err(auth::internal_error)?;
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
    let items = work_scope::project(&state, &actor, &farm, items).await?;
    Ok(Json(RecordPage {
        items,
        next_cursor,
        limit,
        coverage,
    }))
}

fn record_list_sql<'a>(
    farm: &'a str,
    owner: Option<&'a str>,
    record_type: Option<&'a str>,
    work_filter: &work_queries::WorkFilter,
    query: &'a RecordQuery,
    include_raw_search: bool,
) -> ApiResult<sqlx::QueryBuilder<'a, Sqlite>> {
    let mut sql = sqlx::QueryBuilder::<Sqlite>::new("SELECT id, farm_context_id, owner, record_type, schema_version, record_version, status, payload_json, source_owner, source_record_id, source_routine_id, created_at, updated_at, deleted_at FROM data_records WHERE farm_context_id = ");
    sql.push_bind(farm);
    if let Some(owner) = owner {
        sql.push(" AND owner = ").push_bind(owner);
    }
    if let Some(record_type) = record_type {
        sql.push(" AND record_type = ").push_bind(record_type);
    }
    work_filter.append(&mut sql);
    work_queries::append_filters(query, &mut sql);
    if include_raw_search {
        work_queries::append_search(query, &mut sql)?;
    } else {
        work_queries::search_term(query)?;
    }
    Ok(sql)
}

struct ProjectedSearch<'a> {
    query: &'a RecordQuery,
    work_filter: &'a work_queries::WorkFilter,
    status: &'a str,
    after: &'a str,
    limit: i64,
    term: &'a str,
}

async fn list_projected_search_page(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    search: ProjectedSearch<'_>,
) -> ApiResult<Vec<RecordView>> {
    let query = search.query;
    let work_filter = search.work_filter;
    let status = search.status;
    let limit = search.limit;
    let term = search.term;
    let owner = query.owner.as_deref();
    let record_type = query.record_type.as_deref();
    let mut matched = Vec::new();
    let mut scan_after = search.after.to_owned();
    loop {
        let mut sql = record_list_sql(farm, owner, record_type, work_filter, query, false)?;
        work_scope::append_visibility(state, actor, farm, owner, &mut sql).await?;
        sql.push(" AND status = ")
            .push_bind(status)
            .push(" AND id > ")
            .push_bind(scan_after.clone())
            .push(" ORDER BY id LIMIT 500");
        let rows = sql
            .build_query_as::<RecordRow>()
            .fetch_all(&state.database)
            .await
            .map_err(auth::internal_error)?;
        if rows.is_empty() {
            break;
        }
        scan_after = rows.last().map(|row| row.id.clone()).unwrap_or(scan_after);
        let projected = work_scope::project(
            state,
            actor,
            farm,
            rows.into_iter()
                .map(RecordView::try_from)
                .collect::<Result<Vec<_>, _>>()
                .map_err(auth::internal_error)?,
        )
        .await?;
        for item in projected {
            if work_queries::projected_payload_matches(&item.payload, term) {
                matched.push(item);
                if matched.len() == limit as usize {
                    return Ok(matched);
                }
            }
        }
    }
    Ok(matched)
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
    let record = RecordView::try_from(row).map_err(auth::internal_error)?;
    let mut records = work_scope::project(&state, &actor, &farm, vec![record]).await?;
    Ok(Json(records.pop().ok_or_else(|| {
        auth::api_error(StatusCode::NOT_FOUND, "Record was not found.")
    })?))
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
    apply_transaction_inner(state, actor, farm, request, action_hint, None).await
}

// Only the task command module can derive this scope; generic writes retain
// their existing owner permission requirements.
async fn apply_transaction_inner(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    mut request: TransactionRequest,
    action_hint: &str,
    task_fingerprint: Option<(String, Vec<(String, i64)>)>,
) -> ApiResult<(TransactionResult, bool)> {
    if request.operation_id.trim().is_empty() || request.writes.is_empty() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "A transaction needs an operation ID and at least one write.",
        ));
    }
    for write in &request.writes {
        validate_write_scope(actor, write, task_fingerprint.is_some(), farm)?;
    }
    let correlation_id = request
        .correlation_id
        .as_deref()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(&request.operation_id);
    let correction_of_operation_id = request
        .correction_of_operation_id
        .as_deref()
        .filter(|value| !value.trim().is_empty());
    let causation_id = request
        .causation_id
        .as_deref()
        .filter(|value| !value.trim().is_empty())
        .or(correction_of_operation_id);
    let client_id = request
        .client_id
        .as_deref()
        .filter(|value| !value.trim().is_empty());
    let source_kind = match (correction_of_operation_id, action_hint) {
        (Some(_), "update") => "correction",
        (Some(_), _) => {
            return Err(auth::api_error(
                StatusCode::BAD_REQUEST,
                "Corrections must use an update operation.",
            ));
        }
        (None, "migration") => "migration",
        (None, "repair") => "repair",
        (None, _) => request.source_kind.as_deref().unwrap_or("user"),
    };
    if !matches!(
        source_kind,
        "user" | "service" | "migration" | "repair" | "correction"
    ) {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "The mutation source kind is invalid.",
        ));
    }
    if let Some(corrected_operation_id) = correction_of_operation_id {
        if corrected_operation_id == request.operation_id {
            return Err(auth::api_error(
                StatusCode::BAD_REQUEST,
                "A correction must reference a prior operation.",
            ));
        }
        let exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_operations WHERE operation_id = ? AND farm_context_id = ?",
        )
        .bind(corrected_operation_id)
        .bind(farm)
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
        if exists == 0 {
            return Err(auth::api_error(
                StatusCode::NOT_FOUND,
                "The corrected operation was not found.",
            ));
        }
    }
    let request_bytes = serde_json::to_vec(&request).map_err(auth::internal_error)?;
    let (fingerprint, read_guards) = task_fingerprint
        .unwrap_or_else(|| (hex::encode(Sha256::digest(&request_bytes)), Vec::new()));
    // Reserve the writer before reading versions. Deferred transactions can both
    // read the same version and then fail while upgrading their SQLite locks.
    // Replay lookup belongs under this lock so concurrent retries see one result.
    let mut transaction = state
        .database
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(auth::internal_error)?;
    if let Some((saved_fingerprint, result_json)) = sqlx::query_as::<_, (String, String)>(
        "SELECT fingerprint, result_json FROM data_operations WHERE operation_id = ?",
    )
    .bind(&request.operation_id)
    .fetch_optional(&mut *transaction)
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
    for (id, version) in read_guards {
        let current: Option<i64> = sqlx::query_scalar("SELECT record_version FROM data_records WHERE id=? AND farm_context_id=? AND status='active'")
            .bind(id).bind(farm).fetch_optional(&mut *transaction).await.map_err(auth::internal_error)?;
        if current != Some(version) {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "The work context changed. Refresh before completing.",
            ));
        }
    }
    task_supplies::append_effects(&mut transaction, farm, &mut request.writes).await?;
    crate::inventory::validate_transaction(&mut transaction, farm, &request.writes).await?;
    let mut records = Vec::with_capacity(request.writes.len());
    for write in &request.writes {
        let existing = sqlx::query_as::<_, (i64, String, String, i64)>(
            "SELECT record_version, farm_context_id, owner, CASE WHEN owner='garden' AND (json_type(payload_json,'$._gardenDocumentPart') IS NOT NULL OR json_type(payload_json,'$._gardenDocumentParts') IS NOT NULL) THEN max(schema_version,6) ELSE 1 END FROM data_records WHERE id = ?",
        )
        .bind(&write.id)
        .fetch_optional(&mut *transaction)
        .await
        .map_err(auth::internal_error)?;
        let (version, action) = match existing {
            Some((current, record_farm, record_owner, minimum_schema)) => {
                if write.schema_version < minimum_schema {
                    return Err(auth::api_error(
                        StatusCode::CONFLICT,
                        "This record needs the current application. Reload before saving.",
                    ));
                }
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
        sqlx::query("INSERT INTO data_record_history (record_id, farm_context_id, owner, record_type, record_version, payload_json, status, changed_by_user_id, change_kind, operation_id, correlation_id, causation_id, source_kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(&write.id).bind(farm).bind(&write.owner).bind(&write.record_type).bind(version).bind(serde_json::to_string(&write.payload).map_err(auth::internal_error)?).bind(write.status.as_deref().unwrap_or("active")).bind(&actor.id).bind(action).bind(&request.operation_id).bind(correlation_id).bind(causation_id).bind(source_kind)
            .execute(&mut *transaction).await.map_err(map_constraint)?;
        sqlx::query("INSERT INTO change_journal (farm_context_id, operation_id, correlation_id, causation_id, source_kind, client_id, owner, record_type, record_id, record_version, action, changed_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(farm).bind(&request.operation_id).bind(correlation_id).bind(causation_id).bind(source_kind).bind(client_id).bind(&write.owner).bind(&write.record_type).bind(&write.id).bind(version).bind(action).bind(&actor.id)
            .execute(&mut *transaction).await.map_err(map_constraint)?;
        let row = fetch_record_tx(&mut transaction, &write.id).await?;
        records.push(RecordView::try_from(row).map_err(auth::internal_error)?);
    }
    let result = TransactionResult {
        operation_id: request.operation_id.clone(),
        records,
        replayed: false,
    };
    sqlx::query("INSERT INTO data_operations (operation_id, farm_context_id, actor_user_id, fingerprint, result_json, correlation_id, causation_id, source_kind, client_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(&request.operation_id).bind(farm).bind(&actor.id).bind(fingerprint).bind(serde_json::to_string(&result).map_err(auth::internal_error)?).bind(correlation_id).bind(causation_id).bind(source_kind).bind(client_id)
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
    Ok(Json(
        apply_browser_migration(&state, &actor, &farm, request).await?,
    ))
}

async fn apply_browser_migration(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    request: MigrationRequest,
) -> ApiResult<MigrationResult> {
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
            validate_write(actor, record, farm)?;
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
        let already_imported: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM browser_migration_items WHERE farm_context_id=? AND storage_key=? AND content_hash=?) OR EXISTS(SELECT 1 FROM data_operations WHERE farm_context_id=? AND operation_id=?)")
            .bind(farm).bind(&item.storage_key).bind(&item.content_hash).bind(farm)
            .bind(format!("migration:{}:{}", request.run_id, item.storage_key))
            .fetch_one(&state.database).await.map_err(auth::internal_error)?;
        if !already_imported {
            for record in &item.records {
                let collision: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM data_records WHERE farm_context_id=? AND (id=? OR (owner=? AND source_record_id IS NOT NULL AND source_owner IS ? AND source_record_id IS ? AND source_routine_id IS ?)))")
                    .bind(farm).bind(&record.id).bind(&record.owner).bind(&record.source_owner).bind(&record.source_record_id).bind(&record.source_routine_id)
                    .fetch_one(&state.database).await.map_err(auth::internal_error)?;
                if collision {
                    return Err(auth::api_error(StatusCode::CONFLICT, "Browser records overlap existing installed records. Automatic import was stopped to protect your saved work. Continue with installed records and keep the browser copy for review."));
                }
            }
        }
    }
    sqlx::query("INSERT OR IGNORE INTO browser_migration_runs (id, farm_context_id, source_version, state, started_by_user_id) VALUES (?, ?, ?, 'running', ?)")
        .bind(&request.run_id).bind(farm).bind(&request.source_version).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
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
            .bind(farm).bind(&storage_key).bind(&content_hash).fetch_one(&state.database).await.map_err(auth::internal_error)?;
        if exists > 0 {
            skipped += records.len();
            continue;
        }
        let operation_id = format!("migration:{}:{}", request.run_id, storage_key);
        let records_len = records.len();
        let operation_committed: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_operations WHERE operation_id = ? AND farm_context_id = ?",
        )
        .bind(&operation_id)
        .bind(farm)
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
        if operation_committed > 0 {
            sqlx::query("INSERT OR IGNORE INTO browser_migration_items (run_id, farm_context_id, storage_key, content_hash, authoritative_owner, record_count, imported_count, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'imported')")
                .bind(&request.run_id).bind(farm).bind(&storage_key).bind(&content_hash).bind(&authoritative_owner).bind(records_len as i64).bind(records_len as i64)
                .execute(&state.database).await.map_err(map_constraint)?;
            skipped += records_len;
            continue;
        }
        if records_len == 0 {
            sqlx::query("INSERT INTO browser_migration_items (run_id, farm_context_id, storage_key, content_hash, authoritative_owner, record_count, imported_count, state) VALUES (?, ?, ?, ?, ?, 0, 0, 'imported')")
                .bind(&request.run_id).bind(farm).bind(&storage_key).bind(&content_hash).bind(&authoritative_owner)
                .execute(&state.database).await.map_err(map_constraint)?;
            continue;
        }
        for record in &mut records {
            // Migration may create records, never overwrite them. The transaction
            // rechecks this even if another client writes after preflight.
            record.expected_version = Some(0);
        }
        let transaction_request = TransactionRequest {
            operation_id,
            correction_of_operation_id: None,
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            client_id: None,
            farm_context_id: Some(farm.to_owned()),
            writes: records,
        };
        apply_transaction(state, actor, farm, transaction_request, "migration").await?;
        sqlx::query("INSERT INTO browser_migration_items (run_id, farm_context_id, storage_key, content_hash, authoritative_owner, record_count, imported_count, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'imported')")
            .bind(&request.run_id).bind(farm).bind(&storage_key).bind(&content_hash).bind(&authoritative_owner).bind(records_len as i64).bind(records_len as i64)
            .execute(&state.database).await.map_err(map_constraint)?;
        imported += records_len;
    }
    sqlx::query("UPDATE browser_migration_runs SET state = 'completed', completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?")
        .bind(&request.run_id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(MigrationResult {
        run_id: request.run_id,
        imported,
        skipped,
    })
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
    let failed_migrations: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM browser_migration_runs WHERE farm_context_id = ? AND state IN ('failed', 'blocked')")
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
        failed_migrations,
        schema_version: DATA_SCHEMA_VERSION,
    }))
}

async fn repair(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<RepairRequest>,
) -> ApiResult<Json<RepairResult>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a manager can repair data-platform inconsistencies.",
        ));
    }
    if request.operation_id.trim().is_empty() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "A repair operation needs a stable operation ID.",
        ));
    }
    Ok(Json(
        repair_farm(&state, &actor, &farm, &request.operation_id).await?,
    ))
}

async fn repair_farm(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    operation_id: &str,
) -> ApiResult<RepairResult> {
    let mut transaction = state.database.begin().await.map_err(auth::internal_error)?;

    sqlx::query(
        "INSERT OR IGNORE INTO change_journal
         (farm_context_id, operation_id, correlation_id, causation_id, source_kind, client_id, owner, record_type, record_id, record_version, action, changed_by_user_id)
         SELECT r.farm_context_id, ?, ?, NULL, 'repair', NULL, r.owner, r.record_type, r.id, r.record_version, 'repair', ?
         FROM data_records r
         WHERE r.farm_context_id = ?
           AND COALESCE((SELECT MAX(h.record_version) FROM data_record_history h WHERE h.record_id = r.id), 0) < r.record_version",
    )
    .bind(operation_id)
    .bind(operation_id)
    .bind(&actor.id)
    .bind(farm)
    .execute(&mut *transaction)
    .await
    .map_err(map_constraint)?;

    let repaired_history = sqlx::query(
        "INSERT INTO data_record_history
         (record_id, farm_context_id, owner, record_type, record_version, payload_json, status, changed_by_user_id, change_kind, operation_id, correlation_id, causation_id, source_kind)
         SELECT r.id, r.farm_context_id, r.owner, r.record_type, r.record_version, r.payload_json, r.status, ?, 'repair', ?, ?, NULL, 'repair'
         FROM data_records r
         WHERE r.farm_context_id = ?
           AND COALESCE((SELECT MAX(h.record_version) FROM data_record_history h WHERE h.record_id = r.id), 0) < r.record_version",
    )
    .bind(&actor.id)
    .bind(operation_id)
    .bind(operation_id)
    .bind(farm)
    .execute(&mut *transaction)
    .await
    .map_err(auth::internal_error)?
    .rows_affected();

    let quarantined_attachments = sqlx::query(
        "UPDATE attachment_metadata SET status = 'missing'
         WHERE farm_context_id = ? AND status = 'active'
           AND NOT EXISTS (SELECT 1 FROM data_records r WHERE r.id = attachment_metadata.record_id AND r.farm_context_id = attachment_metadata.farm_context_id)",
    )
    .bind(farm)
    .execute(&mut *transaction)
    .await
    .map_err(auth::internal_error)?
    .rows_affected();

    let failed_migrations = sqlx::query(
        "UPDATE browser_migration_runs
         SET state = 'failed', completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
             error_code = 'interrupted', error_message = 'An incomplete migration was closed by deterministic repair; start a new migration run.'
         WHERE farm_context_id = ? AND state IN ('planned', 'running')",
    )
    .bind(farm)
    .execute(&mut *transaction)
    .await
    .map_err(auth::internal_error)?
    .rows_affected();

    let unsafe_checks = [
        (
            "history-version-ahead",
            "record",
            "SELECT id FROM data_records r WHERE farm_context_id = ? AND COALESCE((SELECT MAX(h.record_version) FROM data_record_history h WHERE h.record_id = r.id), 0) > r.record_version",
        ),
        (
            "orphan-history",
            "record-history",
            "SELECT CAST(history_id AS TEXT) FROM data_record_history h WHERE farm_context_id = ? AND NOT EXISTS (SELECT 1 FROM data_records r WHERE r.id = h.record_id) AND change_kind != 'delete'",
        ),
        (
            "incompatible-schema",
            "record",
            "SELECT id FROM data_records WHERE farm_context_id = ? AND schema_version > 6",
        ),
    ];
    let mut diagnostics_recorded = 0;
    for (code, entity_type, query) in unsafe_checks {
        let ids: Vec<String> = sqlx::query_scalar(query)
            .bind(farm)
            .fetch_all(&mut *transaction)
            .await
            .map_err(auth::internal_error)?;
        for entity_id in ids {
            diagnostics_recorded += sqlx::query(
                "INSERT OR IGNORE INTO data_diagnostics
                 (id, farm_context_id, severity, code, entity_type, entity_id, detail_json)
                 VALUES (?, ?, 'error', ?, ?, ?, ?)",
            )
            .bind(format!("diagnostic:{code}:{farm}:{entity_id}"))
            .bind(farm)
            .bind(code)
            .bind(entity_type)
            .bind(entity_id)
            .bind(serde_json::json!({ "repair": "manual-review-required" }).to_string())
            .execute(&mut *transaction)
            .await
            .map_err(auth::internal_error)?
            .rows_affected();
        }
    }

    transaction.commit().await.map_err(auth::internal_error)?;
    Ok(RepairResult {
        operation_id: operation_id.to_owned(),
        repaired_history,
        quarantined_attachments,
        failed_migrations,
        diagnostics_recorded,
    })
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

    pub(super) async fn fixture() -> (AppState, auth::UserRecord, String) {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("in-memory database should open");
        fixture_on(database).await
    }

    async fn fixture_on(database: sqlx::SqlitePool) -> (AppState, auth::UserRecord, String) {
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
                bootstrap_token: None,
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
    async fn five_writers_replay_one_operation_without_lock_upgrade_errors() {
        let directory = tempfile::tempdir().unwrap();
        let database = SqlitePoolOptions::new()
            .max_connections(5)
            .connect_with(
                sqlx::sqlite::SqliteConnectOptions::new()
                    .filename(directory.path().join("race.db"))
                    .create_if_missing(true),
            )
            .await
            .unwrap();
        let (state, actor, farm) = fixture_on(database).await;
        let barrier = std::sync::Arc::new(tokio::sync::Barrier::new(5));
        let mut writers = Vec::new();
        for _ in 0..5 {
            let state = state.clone();
            let actor = actor.clone();
            let farm = farm.clone();
            let barrier = barrier.clone();
            writers.push(tokio::spawn(async move {
                barrier.wait().await;
                apply_transaction(
                    &state,
                    &actor,
                    &farm,
                    TransactionRequest {
                        operation_id: "simultaneous-retry".to_owned(),
                        correction_of_operation_id: None,
                        correlation_id: None,
                        causation_id: None,
                        source_kind: None,
                        client_id: None,
                        farm_context_id: Some(farm.clone()),
                        writes: vec![write("record:race", Some(0), "Inspect fence")],
                    },
                    "update",
                )
                .await
            }));
        }
        let mut created = 0;
        for writer in writers {
            let (result, was_created) = writer
                .await
                .unwrap()
                .expect("concurrent retry should succeed");
            created += usize::from(was_created);
            assert_eq!(result.records[0].record_version, 1);
        }
        assert_eq!(created, 1);
        let history: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_record_history WHERE record_id='record:race'",
        )
        .fetch_one(&state.database)
        .await
        .unwrap();
        assert_eq!(history, 1);
        state.database.close().await;
    }

    #[tokio::test]
    async fn older_client_cannot_replace_partitioned_garden_history() {
        let (state, actor, farm) = fixture().await;
        for (index, marker) in [
            serde_json::json!({"_gardenDocumentParts":{"version":1,"arrays":["plans"],"counts":{"plans":1}},"plans":[]}),
            serde_json::json!({"id":"garden-part:plans:p1","_gardenDocumentPart":{"name":"plans","position":0},"plans":[{"id":"p1"}]}),
        ].into_iter().enumerate() {
            let id = format!("garden:guard:{index}");
            sqlx::query("INSERT INTO data_records (id,farm_context_id,owner,record_type,schema_version,payload_json) VALUES (?,?,'garden','garden-records',6,?)")
                .bind(&id).bind(&farm).bind(marker.to_string()).execute(&state.database).await.unwrap();
            let mut stale = write(&id, Some(1), "Stale browser contents");
            stale.owner = "garden".to_owned();
            stale.schema_version = 5;
            stale.status = Some("deleted".to_owned());
            let request = TransactionRequest {
                operation_id: format!("older-client:{index}"), correction_of_operation_id: None,
                correlation_id: None, causation_id: None, source_kind: None, client_id: None,
                farm_context_id: Some(farm.clone()), writes: vec![stale],
            };
            assert!(apply_transaction(&state, &actor, &farm, request, "update").await.is_err());
            let saved: (String, i64, String) = sqlx::query_as("SELECT payload_json,record_version,status FROM data_records WHERE id=?")
                .bind(&id).fetch_one(&state.database).await.unwrap();
            assert_eq!(serde_json::from_str::<serde_json::Value>(&saved.0).unwrap(), marker);
            assert_eq!((saved.1, saved.2.as_str()), (1, "active"));
        }
    }

    #[tokio::test]
    async fn transaction_is_atomic_versioned_and_idempotent() {
        let (state, actor, farm) = fixture().await;
        let request = TransactionRequest {
            operation_id: "operation:create".to_owned(),
            correction_of_operation_id: None,
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            client_id: None,
            farm_context_id: Some(farm.clone()),
            writes: vec![write("record:task-1", Some(0), "Feed")],
        };
        let (created, was_created) = apply_transaction(&state, &actor, &farm, request, "update")
            .await
            .expect("create should succeed");
        assert!(was_created);
        assert_eq!(created.records[0].record_version, 1);
        let audit: (Option<String>, Option<String>, String) = sqlx::query_as(
            "SELECT operation_id, correlation_id, source_kind FROM data_record_history WHERE record_id = 'record:task-1'",
        )
        .fetch_one(&state.database)
        .await
        .expect("history attribution should be queryable");
        assert_eq!(audit.0.as_deref(), Some("operation:create"));
        assert_eq!(audit.1.as_deref(), Some("operation:create"));
        assert_eq!(audit.2, "user");
        let correction = TransactionRequest {
            operation_id: "operation:correct".to_owned(),
            correction_of_operation_id: Some("operation:create".to_owned()),
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            client_id: None,
            farm_context_id: Some(farm.clone()),
            writes: vec![write("record:task-1", Some(1), "Corrected feed task")],
        };
        let (corrected, was_created) =
            apply_transaction(&state, &actor, &farm, correction, "update")
                .await
                .expect("correction should append a new version");
        assert!(was_created);
        assert_eq!(corrected.records[0].record_version, 2);
        let correction_audit: (String, Option<String>) = sqlx::query_as(
            "SELECT source_kind, causation_id FROM data_record_history WHERE record_id = 'record:task-1' AND record_version = 2",
        )
        .fetch_one(&state.database)
        .await
        .expect("correction attribution should be queryable");
        assert_eq!(correction_audit.0, "correction");
        assert_eq!(correction_audit.1.as_deref(), Some("operation:create"));

        let replay = TransactionRequest {
            operation_id: "operation:create".to_owned(),
            correction_of_operation_id: None,
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            client_id: None,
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
            correction_of_operation_id: None,
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            client_id: None,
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
        assert_eq!(history, 2);
    }

    #[tokio::test]
    async fn generic_records_reject_secret_payloads_before_history_is_written() {
        let (_state, actor, farm) = fixture().await;
        let mut secret = write("record:secret", Some(0), "Private");
        secret.payload = serde_json::json!({ "details": { "api_key": "must-not-be-stored" } });
        let error = validate_write(&actor, &secret, &farm)
            .expect_err("generic records must reject credentials");
        assert_eq!(error.0, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn linked_writes_roll_back_when_any_record_conflicts() {
        let (state, actor, farm) = fixture().await;
        let request = TransactionRequest {
            operation_id: "operation:linked".to_owned(),
            correction_of_operation_id: None,
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            client_id: None,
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

    #[tokio::test]
    async fn deterministic_repair_restores_safe_invariants_and_is_repeatable() {
        let (state, actor, farm) = fixture().await;
        let request = TransactionRequest {
            operation_id: "operation:repair-fixture".to_owned(),
            correction_of_operation_id: None,
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            client_id: None,
            farm_context_id: Some(farm.clone()),
            writes: vec![write("record:repair", Some(0), "Repair me")],
        };
        apply_transaction(&state, &actor, &farm, request, "update")
            .await
            .expect("fixture record should be created");
        sqlx::query("DELETE FROM data_record_history WHERE record_id = 'record:repair'")
            .execute(&state.database)
            .await
            .expect("history fixture should be removed");
        sqlx::query(
            "INSERT INTO attachment_metadata
             (id, farm_context_id, owner, record_id, file_name, media_type, byte_length, content_hash, relative_path)
             VALUES ('attachment:orphan', ?, 'tasks', 'record:missing', 'note.txt', 'text/plain', 4, ?, 'attachments/note.txt')",
        )
        .bind(&farm)
        .bind("a".repeat(64))
        .execute(&state.database)
        .await
        .expect("orphan attachment fixture should be inserted");
        sqlx::query(
            "INSERT INTO browser_migration_runs (id, farm_context_id, source_version, state, started_by_user_id)
             VALUES ('migration:interrupted', ?, 'legacy-v1', 'running', ?)",
        )
        .bind(&farm)
        .bind(&actor.id)
        .execute(&state.database)
        .await
        .expect("migration fixture should be inserted");

        let repaired = repair_farm(&state, &actor, &farm, "operation:repair")
            .await
            .expect("safe inconsistencies should repair");
        assert_eq!(repaired.repaired_history, 1);
        assert_eq!(repaired.quarantined_attachments, 1);
        assert_eq!(repaired.failed_migrations, 1);
        assert_eq!(repaired.diagnostics_recorded, 0);

        let replay = repair_farm(&state, &actor, &farm, "operation:repair")
            .await
            .expect("repeated repair should be safe");
        assert_eq!(replay.repaired_history, 0);
        assert_eq!(replay.quarantined_attachments, 0);
        assert_eq!(replay.failed_migrations, 0);
        assert_eq!(replay.diagnostics_recorded, 0);

        let history: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_record_history WHERE record_id = 'record:repair' AND change_kind = 'repair'",
        )
        .fetch_one(&state.database)
        .await
        .expect("repaired history should be queryable");
        let attachment_status: String = sqlx::query_scalar(
            "SELECT status FROM attachment_metadata WHERE id = 'attachment:orphan'",
        )
        .fetch_one(&state.database)
        .await
        .expect("attachment status should be queryable");
        assert_eq!(history, 1);
        assert_eq!(attachment_status, "missing");
    }

    #[tokio::test]
    async fn owner_permissions_are_enforced_for_participant_writes() {
        let (state, _actor, farm) = fixture().await;
        sqlx::query(
            "INSERT INTO users
             (id, username, display_name, role, password_hash, permissions_json)
             VALUES ('user:worker', 'worker', 'Worker', 'employee', 'unused', ?)",
        )
        .bind(serde_json::json!({ "tasks": "participate", "settings": "view" }).to_string())
        .execute(&state.database)
        .await
        .expect("worker should be inserted");
        let worker = sqlx::query_as::<_, auth::UserRecord>(
            "SELECT id, username, display_name, role, birth_date, sex, color, permissions_json, active, created_at, updated_at
             FROM users WHERE id = 'user:worker'",
        )
        .fetch_one(&state.database)
        .await
        .expect("worker should be queryable");
        let error = validate_write(&worker, &write("record:allowed", Some(0), "Allowed"), &farm)
            .expect_err("participation uses typed work actions, never arbitrary task patches");
        assert_eq!(error.0, StatusCode::FORBIDDEN);
        let mut forbidden = write("record:forbidden", Some(0), "Forbidden");
        forbidden.owner = "settings".to_owned();
        let error = validate_write(&worker, &forbidden, &farm)
            .expect_err("view permission must not allow a write");
        assert_eq!(error.0, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn browser_migration_collision_preserves_installed_records_and_prevents_partial_import() {
        let (state, actor, farm) = fixture().await;
        let item = |key: &str, id: &str, title: &str, hash: &str| MigrationItem {
            storage_key: key.to_owned(),
            content_hash: hash.repeat(64),
            authoritative_owner: "tasks".to_owned(),
            records: vec![write(id, Some(0), title)],
        };
        apply_browser_migration(
            &state,
            &actor,
            &farm,
            MigrationRequest {
                run_id: "migration:first".to_owned(),
                source_version: "browser-v1".to_owned(),
                items: vec![item(
                    "homestead.chores.v1",
                    "record:installed",
                    "Installed work",
                    "a",
                )],
            },
        )
        .await
        .expect("initial import");
        let result = apply_browser_migration(
            &state,
            &actor,
            &farm,
            MigrationRequest {
                run_id: "migration:changed".to_owned(),
                source_version: "browser-v1".to_owned(),
                items: vec![
                    item("homestead.tasks.v1", "record:new", "New browser work", "b"),
                    item(
                        "homestead.chores.v1",
                        "record:installed",
                        "Old browser copy",
                        "c",
                    ),
                ],
            },
        )
        .await;
        assert_eq!(
            result.err().expect("collision must stop import").0,
            StatusCode::CONFLICT
        );
        let rows: Vec<(String, String)> =
            sqlx::query_as("SELECT id, payload_json FROM data_records ORDER BY id")
                .fetch_all(&state.database)
                .await
                .expect("saved records");
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].0, "record:installed");
        assert!(rows[0].1.contains("Installed work"));
    }

    #[tokio::test]
    async fn browser_migration_repeats_and_recovers_a_missing_item_marker() {
        let (state, actor, farm) = fixture().await;
        let migration = || MigrationRequest {
            run_id: "migration:stable".to_owned(),
            source_version: "browser-v1".to_owned(),
            items: vec![MigrationItem {
                storage_key: "homestead.chores.v1".to_owned(),
                content_hash: "b".repeat(64),
                authoritative_owner: "tasks".to_owned(),
                records: vec![write("record:migrated", Some(0), "Migrated")],
            }],
        };
        let first = apply_browser_migration(&state, &actor, &farm, migration())
            .await
            .expect("first migration should import");
        assert_eq!((first.imported, first.skipped), (1, 0));

        let repeated = apply_browser_migration(&state, &actor, &farm, migration())
            .await
            .expect("identical migration should skip");
        assert_eq!((repeated.imported, repeated.skipped), (0, 1));

        sqlx::query("DELETE FROM browser_migration_items WHERE run_id = 'migration:stable'")
            .execute(&state.database)
            .await
            .expect("crash-window marker should be removable");
        sqlx::query(
            "UPDATE browser_migration_runs SET state = 'running', completed_at = NULL WHERE id = 'migration:stable'",
        )
        .execute(&state.database)
        .await
        .expect("crash-window run should be restorable");
        let resumed = apply_browser_migration(&state, &actor, &farm, migration())
            .await
            .expect("committed operation should reconstruct its item marker");
        assert_eq!((resumed.imported, resumed.skipped), (0, 1));
        let markers: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM browser_migration_items WHERE run_id = 'migration:stable' AND state = 'imported'",
        )
        .fetch_one(&state.database)
        .await
        .expect("reconstructed marker should be queryable");
        let records: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM data_records WHERE id = 'record:migrated'")
                .fetch_one(&state.database)
                .await
                .expect("migrated record should be queryable");
        assert_eq!((markers, records), (1, 1));
    }

    #[tokio::test]
    async fn indexed_pagination_stays_bounded_for_large_farm_sets() {
        let (state, actor, farm) = fixture().await;
        let mut transaction = state
            .database
            .begin()
            .await
            .expect("bulk transaction should open");
        for index in 0..1_200 {
            sqlx::query(
                "INSERT INTO data_records
                 (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id)
                 VALUES (?, ?, 'tasks', 'task', 5, ?, ?)",
            )
            .bind(format!("record:perf:{index:04}"))
            .bind(&farm)
            .bind(serde_json::json!({ "index": index }).to_string())
            .bind(&actor.id)
            .execute(&mut *transaction)
            .await
            .expect("performance fixture should insert");
        }
        transaction
            .commit()
            .await
            .expect("bulk transaction should commit");

        let page: Vec<String> = sqlx::query_scalar(
            "SELECT id FROM data_records
             WHERE farm_context_id = ? AND owner = 'tasks' AND record_type = 'task'
               AND status = 'active' AND id > 'record:perf:0499'
             ORDER BY id LIMIT 500",
        )
        .bind(&farm)
        .fetch_all(&state.database)
        .await
        .expect("large indexed page should be queryable");
        assert_eq!(page.len(), 500);
        assert_eq!(page.first().map(String::as_str), Some("record:perf:0500"));
        assert_eq!(page.last().map(String::as_str), Some("record:perf:0999"));

        let plan: Vec<(i64, i64, i64, String)> = sqlx::query_as(
            "EXPLAIN QUERY PLAN
             SELECT id FROM data_records
             WHERE farm_context_id = 'farm:default' AND owner = 'tasks'
               AND record_type = 'task' AND status = 'active' AND id > 'record:perf:0499'
             ORDER BY id LIMIT 500",
        )
        .fetch_all(&state.database)
        .await
        .expect("query plan should be available");
        assert!(
            plan.iter()
                .any(|(_, _, _, detail)| detail.contains("INDEX")),
            "the bounded farm query should use an index: {plan:?}"
        );
    }

    fn consent_write(
        farm: &str,
        provider: &str,
        disclosure: &str,
        approved: bool,
        expected: i64,
    ) -> WriteRecord {
        WriteRecord {
            id: format!("external-consent:{provider}:{farm}"),
            owner: "settings".into(),
            record_type: "external-provider-consent".into(),
            schema_version: DATA_SCHEMA_VERSION,
            expected_version: Some(expected),
            status: Some("active".into()),
            payload: serde_json::json!({"providerId": provider, "disclosureVersion": disclosure, "approved": approved}),
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        }
    }

    fn owned_write(
        id: &str,
        owner: &str,
        record_type: &str,
        payload: serde_json::Value,
    ) -> WriteRecord {
        WriteRecord {
            id: id.to_owned(),
            owner: owner.to_owned(),
            record_type: record_type.to_owned(),
            schema_version: DATA_SCHEMA_VERSION,
            expected_version: Some(0),
            status: Some("active".into()),
            payload,
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        }
    }

    async fn snapshot_records(database: &sqlx::SqlitePool) -> Vec<(String, String, i64, String)> {
        sqlx::query_as(
            "SELECT id, payload_json, record_version, status FROM data_records ORDER BY id",
        )
        .fetch_all(database)
        .await
        .expect("saved records should be queryable")
    }

    #[tokio::test]
    async fn saved_settings_consents_and_user_records_survive_reopen_and_startup_migrations() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("persist.db");
        let options = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true);
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options.clone())
            .await
            .unwrap();
        let (state, actor, farm) = fixture_on(database).await;
        let writes = vec![
            owned_write(
                "settings:hearthland.settings.v1",
                "settings",
                "settings-document",
                serde_json::json!({"schemaVersion":1,"farmContextId": farm, "revision": 4, "modules":{"module.garden":{"enabled":true}}, "capabilities":{"capability.calendar-week-start":{"enabled":true,"value":"sunday"}}}),
            ),
            owned_write(
                "settings:hearthland.homestead.profile.v1",
                "settings",
                "homestead-profile",
                serde_json::json!({"name":"Sample Homestead","postalCode":"00000"}),
            ),
            owned_write(
                "settings:hearthland.weather.config.v1",
                "settings",
                "weather-config",
                serde_json::json!({"enabled":true,"provider":"nws"}),
            ),
            owned_write(
                "settings:hearthland.land.map-settings.v1",
                "settings",
                "map-settings",
                serde_json::json!({"provider":"usgs","allowOffline":true}),
            ),
            consent_write(&farm, "usgs_imagery", "map-climate.v1", true, 0),
            consent_write(&farm, "census_geocoder", "map-climate.v1", true, 0),
            consent_write(&farm, "nws", "weather.v1", false, 0),
            owned_write(
                "livestock:ewe-1",
                "livestock",
                "animal",
                serde_json::json!({"id":"ewe-1","name":"Sample ewe"}),
            ),
            owned_write(
                "garden:bed-1",
                "garden",
                "growing-area",
                serde_json::json!({"id":"bed-1","name":"Sample bed"}),
            ),
            owned_write(
                "property:coop-1",
                "property",
                "land-feature",
                serde_json::json!({"id":"coop-1","name":"Sample coop"}),
            ),
            owned_write(
                "tasks:feed-1",
                "tasks",
                "task",
                serde_json::json!({"id":"feed-1","title":"Sample chore"}),
            ),
            owned_write(
                "accounting:expense-1",
                "accounting",
                "expense",
                serde_json::json!({"id":"expense-1","description":"Sample feed","totalCents":1250}),
            ),
        ];
        apply_transaction(
            &state,
            &actor,
            &farm,
            TransactionRequest {
                operation_id: "operation:persist-seed".into(),
                correlation_id: None,
                causation_id: None,
                source_kind: None,
                correction_of_operation_id: None,
                client_id: None,
                farm_context_id: Some(farm.clone()),
                writes,
            },
            "update",
        )
        .await
        .expect("seed writes should persist");
        let before = snapshot_records(&state.database).await;
        assert!(before.len() >= 12);
        state.database.close().await;

        let reopened = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options.clone())
            .await
            .unwrap();
        crate::migration_compatibility::run(&reopened)
            .await
            .expect("startup migrations should re-run safely");
        crate::migration_compatibility::run(&reopened)
            .await
            .expect("repeated startup migrations should stay idempotent");
        let after = snapshot_records(&reopened).await;
        assert_eq!(after, before);
        reopened.close().await;

        let restarted = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&restarted)
            .await
            .unwrap();
        assert_eq!(snapshot_records(&restarted).await, before);
    }

    #[tokio::test]
    async fn consent_writes_require_auth_validation_and_never_clobber_with_stale_creates() {
        let (state, actor, farm) = fixture().await;
        apply_transaction(
            &state,
            &actor,
            &farm,
            TransactionRequest {
                operation_id: "operation:consent-grant".into(),
                correlation_id: None,
                causation_id: None,
                source_kind: None,
                correction_of_operation_id: None,
                client_id: None,
                farm_context_id: Some(farm.clone()),
                writes: vec![consent_write(
                    &farm,
                    "usgs_imagery",
                    "map-climate.v1",
                    true,
                    0,
                )],
            },
            "update",
        )
        .await
        .unwrap();
        let stale = apply_transaction(
            &state,
            &actor,
            &farm,
            TransactionRequest {
                operation_id: "operation:consent-stale".into(),
                correlation_id: None,
                causation_id: None,
                source_kind: None,
                correction_of_operation_id: None,
                client_id: None,
                farm_context_id: Some(farm.clone()),
                writes: vec![consent_write(
                    &farm,
                    "usgs_imagery",
                    "map-climate.v1",
                    false,
                    0,
                )],
            },
            "update",
        )
        .await
        .expect_err("a create against an existing consent must not overwrite it");
        assert_eq!(stale.0, StatusCode::CONFLICT);
        let saved: String = sqlx::query_scalar("SELECT payload_json FROM data_records WHERE id=?")
            .bind(format!("external-consent:usgs_imagery:{farm}"))
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert!(saved.contains("\"approved\":true"));

        let unauthenticated = write_transaction(
            State(state.clone()),
            HeaderMap::new(),
            Json(TransactionRequest {
                operation_id: "operation:consent-anon".into(),
                correlation_id: None,
                causation_id: None,
                source_kind: None,
                correction_of_operation_id: None,
                client_id: None,
                farm_context_id: Some(farm.clone()),
                writes: vec![consent_write(
                    &farm,
                    "census_geocoder",
                    "map-climate.v1",
                    true,
                    0,
                )],
            }),
        )
        .await
        .expect_err("consent writes require an authenticated session");
        assert_eq!(unauthenticated.0, StatusCode::UNAUTHORIZED);
    }
}
