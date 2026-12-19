use crate::{auth, context, AppState};
use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, SqlitePool};
use std::{
    collections::HashMap,
    fs,
    path::{Path as FsPath, PathBuf},
};

const MAX_DOCUMENT_BYTES: usize = 700_000;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct CreateDocumentRequest {
    id: String,
    farm_context_id: Option<String>,
    owner: String,
    record_id: String,
    file_name: String,
    media_type: String,
    content_base64: String,
    privacy_class: String,
    category: String,
    safe_caption: Option<String>,
    source_date: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LinkDocumentRequest {
    id: String,
    owner: String,
    record_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReplaceDocumentRequest {
    file_name: String,
    media_type: String,
    content_base64: String,
}

#[derive(Deserialize)]
struct DocumentQuery {
    farm_context_id: Option<String>,
    owner: Option<String>,
    record_id: Option<String>,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct DocumentView {
    id: String,
    farm_context_id: String,
    privacy_class: String,
    category: String,
    safe_caption: String,
    source_date: Option<String>,
    current_version: i64,
    status: String,
    file_name: String,
    media_type: String,
    byte_length: i64,
    content_hash: String,
    created_at: String,
}

#[derive(FromRow)]
struct LegacyAttachment {
    id: String,
    farm_context_id: String,
    owner: String,
    record_id: String,
    file_name: String,
    media_type: String,
    byte_length: i64,
    content_hash: String,
    relative_path: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RepairResult {
    missing_marked: i64,
    corrupt_marked: i64,
    orphan_marked: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Usage {
    documents: i64,
    bytes: i64,
    missing_blobs: i64,
    orphan_blobs: i64,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/documents", get(list_documents).post(create_document))
        .route("/api/documents/usage", get(usage))
        .route("/api/documents/repair", post(repair_documents))
        .route(
            "/api/documents/{id}",
            get(download_document).delete(archive_document),
        )
        .route("/api/documents/{id}/links", post(link_document))
        .route(
            "/api/documents/{id}/links/{link_id}",
            axum::routing::delete(archive_link),
        )
        .route("/api/documents/{id}/versions", post(replace_document))
}
async fn actor_and_farm(
    state: &AppState,
    headers: &HeaderMap,
    requested: Option<&str>,
) -> auth::ApiResult<(auth::UserRecord, String)> {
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

fn valid_media(media_type: &str, bytes: &[u8]) -> bool {
    match media_type {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(&[0xff, 0xd8, 0xff]),
        "application/pdf" => bytes.starts_with(b"%PDF-"),
        "text/plain" => std::str::from_utf8(bytes).is_ok(),
        _ => false,
    }
}

fn safe_name(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= 180
        && !value.contains(['/', '\\', ':', '"', '\0'])
        && !value.chars().any(char::is_control)
}
fn blob_path(data_directory: &str, hash: &str) -> PathBuf {
    PathBuf::from(data_directory)
        .join("documents")
        .join(&hash[..2])
        .join(hash)
}

async fn create_document(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CreateDocumentRequest>,
) -> auth::ApiResult<(StatusCode, Json<DocumentView>)> {
    let (actor, farm) =
        actor_and_farm(&state, &headers, request.farm_context_id.as_deref()).await?;
    if level(&actor, &request.owner) < 2 {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot attach documents to this record.",
        ));
    }
    if request.id.trim().is_empty()
        || !safe_name(&request.file_name)
        || !matches!(request.privacy_class.as_str(), "household" | "restricted")
        || request.category.trim().is_empty()
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Document metadata is invalid.",
        ));
    }
    let bytes = STANDARD.decode(&request.content_base64).map_err(|_| {
        auth::api_error(
            StatusCode::BAD_REQUEST,
            "Document content is not valid base64.",
        )
    })?;
    if bytes.is_empty()
        || bytes.len() > MAX_DOCUMENT_BYTES
        || !valid_media(&request.media_type, &bytes)
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Document type, signature, or size is not supported.",
        ));
    }
    let record: Option<(String, String)> = sqlx::query_as(
        "SELECT farm_context_id, owner FROM data_records WHERE (id=? OR source_record_id=?) AND status='active'",
    )
    .bind(&request.record_id)
    .bind(&request.record_id)
    .fetch_optional(&state.database)
    .await
    .map_err(auth::internal_error)?;
    if record.as_ref().map(|value| (&value.0, &value.1)) != Some((&farm, &request.owner)) {
        return Err(auth::api_error(
            StatusCode::NOT_FOUND,
            "The document link record was not found.",
        ));
    }
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM documents WHERE id=?)")
        .bind(&request.id)
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
    if exists {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The document identifier already exists.",
        ));
    }
    let hash = hex::encode(Sha256::digest(&bytes));
    let target = blob_path(&state.data_directory, &hash);
    if !target.is_file() {
        let parent = target
            .parent()
            .ok_or_else(|| auth::internal_error("document path has no parent"))?
            .to_owned();
        let temporary = parent.join(format!(".{hash}.partial"));
        fs::create_dir_all(&parent).map_err(auth::internal_error)?;
        fs::write(&temporary, &bytes).map_err(auth::internal_error)?;
        if fs::rename(&temporary, &target).is_err() {
            let _ = fs::remove_file(&temporary);
            if !target.is_file() {
                return Err(auth::internal_error(
                    "document write could not be committed",
                ));
            }
        }
    }
    let relative = target
        .strip_prefix(&state.data_directory)
        .map_err(auth::internal_error)?
        .to_string_lossy()
        .replace('\\', "/");
    let mut transaction = state.database.begin().await.map_err(auth::internal_error)?;
    sqlx::query("INSERT OR IGNORE INTO document_blobs(content_hash,relative_path,media_type,byte_length) VALUES(?,?,?,?)").bind(&hash).bind(&relative).bind(&request.media_type).bind(bytes.len() as i64).execute(&mut *transaction).await.map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO documents(id,farm_context_id,privacy_class,category,safe_caption,source_date,created_by_user_id) VALUES(?,?,?,?,?,?,?)").bind(&request.id).bind(&farm).bind(&request.privacy_class).bind(&request.category).bind(request.safe_caption.as_deref().unwrap_or("")).bind(&request.source_date).bind(&actor.id).execute(&mut *transaction).await.map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO document_versions(document_id,version,content_hash,file_name,media_type,byte_length,created_by_user_id) VALUES(?,1,?,?,?,?,?)").bind(&request.id).bind(&hash).bind(&request.file_name).bind(&request.media_type).bind(bytes.len() as i64).bind(&actor.id).execute(&mut *transaction).await.map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO document_links(id,document_id,farm_context_id,owner,record_id,link_snapshot_json,created_by_user_id) VALUES(?,?,?,?,?,?,?)").bind(format!("document-link:{}:{}", request.id, request.record_id)).bind(&request.id).bind(&farm).bind(&request.owner).bind(&request.record_id).bind(serde_json::json!({"fileName":request.file_name,"version":1}).to_string()).bind(&actor.id).execute(&mut *transaction).await.map_err(auth::internal_error)?;
    transaction.commit().await.map_err(auth::internal_error)?;
    document_view(&state.database, &request.id)
        .await
        .map(|item| (StatusCode::CREATED, Json(item)))
}

async fn link_document(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(document_id): Path<String>,
    Json(request): Json<LinkDocumentRequest>,
) -> auth::ApiResult<Json<DocumentView>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    let item = document_view(&state.database, &document_id).await?;
    if item.farm_context_id != farm || item.status != "active" || level(&actor, &request.owner) < 2
    {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot link this document.",
        ));
    }
    if request.id.trim().is_empty() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Document link metadata is invalid.",
        ));
    }
    let record: Option<(String, String)> = sqlx::query_as(
        "SELECT farm_context_id, owner FROM data_records WHERE (id=? OR source_record_id=?) AND status='active'",
    )
    .bind(&request.record_id)
    .bind(&request.record_id)
    .fetch_optional(&state.database)
    .await
    .map_err(auth::internal_error)?;
    if record.as_ref().map(|value| (&value.0, &value.1)) != Some((&farm, &request.owner)) {
        return Err(auth::api_error(
            StatusCode::NOT_FOUND,
            "The document link record was not found.",
        ));
    }
    sqlx::query(
        "INSERT OR IGNORE INTO document_links(id,document_id,farm_context_id,owner,record_id,link_snapshot_json,created_by_user_id) VALUES(?,?,?,?,?,?,?)",
    )
    .bind(&request.id)
    .bind(&document_id)
    .bind(&farm)
    .bind(&request.owner)
    .bind(&request.record_id)
    .bind(serde_json::json!({"fileName": item.file_name, "version": item.current_version}).to_string())
    .bind(&actor.id)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok(Json(document_view(&state.database, &document_id).await?))
}

async fn archive_link(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((document_id, link_id)): Path<(String, String)>,
) -> auth::ApiResult<StatusCode> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    if !can_manage_document(&state, &actor, &document_id, &farm).await? {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot unlink this document.",
        ));
    }
    let changed = sqlx::query("UPDATE document_links SET status='archived', archived_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND document_id=? AND farm_context_id=? AND status='active'")
        .bind(link_id).bind(document_id).bind(farm).execute(&state.database).await.map_err(auth::internal_error)?;
    if changed.rows_affected() == 0 {
        return Err(auth::api_error(
            StatusCode::NOT_FOUND,
            "The active document link was not found.",
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}
async fn replace_document(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(document_id): Path<String>,
    Json(request): Json<ReplaceDocumentRequest>,
) -> auth::ApiResult<Json<DocumentView>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    let item = document_view(&state.database, &document_id).await?;
    if item.farm_context_id != farm
        || item.status != "active"
        || !can_manage_document(&state, &actor, &document_id, &farm).await?
    {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot replace this document.",
        ));
    }
    if !safe_name(&request.file_name) {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Document metadata is invalid.",
        ));
    }
    let bytes = STANDARD.decode(&request.content_base64).map_err(|_| {
        auth::api_error(
            StatusCode::BAD_REQUEST,
            "Document content is not valid base64.",
        )
    })?;
    if bytes.is_empty()
        || bytes.len() > MAX_DOCUMENT_BYTES
        || !valid_media(&request.media_type, &bytes)
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Document type, signature, or size is not supported.",
        ));
    }
    let hash = hex::encode(Sha256::digest(&bytes));
    let target = blob_path(&state.data_directory, &hash);
    if !target.is_file() {
        let parent = target
            .parent()
            .ok_or_else(|| auth::internal_error("document path has no parent"))?;
        fs::create_dir_all(parent).map_err(auth::internal_error)?;
        let temporary = parent.join(format!(".{hash}.partial"));
        fs::write(&temporary, &bytes).map_err(auth::internal_error)?;
        if fs::rename(&temporary, &target).is_err() {
            let _ = fs::remove_file(&temporary);
            if !target.is_file() {
                return Err(auth::internal_error(
                    "document write could not be committed",
                ));
            }
        }
    }
    let relative = target
        .strip_prefix(&state.data_directory)
        .map_err(auth::internal_error)?
        .to_string_lossy()
        .replace('\\', "/");
    let next_version = item.current_version + 1;
    let mut transaction = state.database.begin().await.map_err(auth::internal_error)?;
    sqlx::query("INSERT OR IGNORE INTO document_blobs(content_hash,relative_path,media_type,byte_length) VALUES(?,?,?,?)")
        .bind(&hash).bind(&relative).bind(&request.media_type).bind(bytes.len() as i64).execute(&mut *transaction).await.map_err(auth::internal_error)?;
    sqlx::query("INSERT INTO document_versions(document_id,version,content_hash,file_name,media_type,byte_length,created_by_user_id) VALUES(?,?,?,?,?,?,?)")
        .bind(&document_id).bind(next_version).bind(&hash).bind(&request.file_name).bind(&request.media_type).bind(bytes.len() as i64).bind(&actor.id).execute(&mut *transaction).await.map_err(auth::internal_error)?;
    sqlx::query("UPDATE documents SET current_version=? WHERE id=?")
        .bind(next_version)
        .bind(&document_id)
        .execute(&mut *transaction)
        .await
        .map_err(auth::internal_error)?;
    transaction.commit().await.map_err(auth::internal_error)?;
    Ok(Json(document_view(&state.database, &document_id).await?))
}

async fn can_manage_document(
    state: &AppState,
    actor: &auth::UserRecord,
    document_id: &str,
    farm: &str,
) -> auth::ApiResult<bool> {
    if matches!(actor.role.as_str(), "owner" | "parent") {
        return Ok(true);
    }
    let owners: Vec<String> = sqlx::query_scalar("SELECT owner FROM document_links WHERE document_id=? AND farm_context_id=? AND status='active'")
        .bind(document_id).bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(owners.iter().any(|owner| level(actor, owner) >= 2))
}
async fn list_documents(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<DocumentQuery>,
) -> auth::ApiResult<Json<Vec<DocumentView>>> {
    let (actor, farm) = actor_and_farm(&state, &headers, query.farm_context_id.as_deref()).await?;
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        let owner = query.owner.as_deref().ok_or_else(|| {
            auth::api_error(
                StatusCode::BAD_REQUEST,
                "Non-managers must select an authorized document owner.",
            )
        })?;
        if level(&actor, owner) < 1 {
            return Err(auth::api_error(
                StatusCode::FORBIDDEN,
                "The account cannot view these documents.",
            ));
        }
    }
    let rows: Vec<DocumentView> = sqlx::query_as("SELECT DISTINCT d.id,d.farm_context_id,d.privacy_class,d.category,d.safe_caption,d.source_date,d.current_version,d.status,v.file_name,v.media_type,v.byte_length,v.content_hash,d.created_at FROM documents d JOIN document_versions v ON v.document_id=d.id AND v.version=d.current_version JOIN document_links l ON l.document_id=d.id AND l.status='active' WHERE d.farm_context_id=? AND d.status='active' AND (? IS NULL OR l.owner=?) AND (? IS NULL OR l.record_id=?) ORDER BY d.created_at DESC,d.id").bind(&farm).bind(query.owner.clone()).bind(query.owner.clone()).bind(query.record_id.clone()).bind(query.record_id).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(rows))
}

async fn document_view(database: &SqlitePool, id: &str) -> auth::ApiResult<DocumentView> {
    sqlx::query_as("SELECT DISTINCT d.id,d.farm_context_id,d.privacy_class,d.category,d.safe_caption,d.source_date,d.current_version,d.status,v.file_name,v.media_type,v.byte_length,v.content_hash,d.created_at FROM documents d JOIN document_versions v ON v.document_id=d.id AND v.version=d.current_version WHERE d.id=?").bind(id).fetch_one(database).await.map_err(auth::internal_error)
}

async fn can_read(
    state: &AppState,
    actor: &auth::UserRecord,
    document_id: &str,
    farm: &str,
) -> auth::ApiResult<bool> {
    if matches!(actor.role.as_str(), "owner" | "parent") {
        return Ok(true);
    }
    let owners: Vec<String> = sqlx::query_scalar("SELECT owner FROM document_links WHERE document_id=? AND farm_context_id=? AND status='active'").bind(document_id).bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(owners.iter().any(|owner| level(actor, owner) >= 1))
}

async fn download_document(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> auth::ApiResult<Response> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    let item = document_view(&state.database, &id).await?;
    if item.farm_context_id != farm || !can_read(&state, &actor, &id, &farm).await? {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The account cannot download this document.",
        ));
    }
    let relative: String =
        sqlx::query_scalar("SELECT relative_path FROM document_blobs WHERE content_hash=?")
            .bind(&item.content_hash)
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let bytes = fs::read(PathBuf::from(&state.data_directory).join(&relative))
        .map_err(|_| auth::api_error(StatusCode::NOT_FOUND, "The document original is missing."))?;
    if hex::encode(Sha256::digest(&bytes)) != item.content_hash {
        sqlx::query("UPDATE document_blobs SET status='quarantined' WHERE content_hash=?")
            .bind(&item.content_hash)
            .execute(&state.database)
            .await
            .map_err(auth::internal_error)?;
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The document original failed its integrity check.",
        ));
    }
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, item.media_type)
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{}\"", item.file_name),
        )
        .body(bytes.into())
        .map_err(auth::internal_error)
}

async fn archive_document(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> auth::ApiResult<StatusCode> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    let item = document_view(&state.database, &id).await?;
    if item.farm_context_id != farm || !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a manager can archive a document.",
        ));
    }
    sqlx::query("UPDATE documents SET status='archived', archived_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='active'").bind(id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn usage(State(state): State<AppState>, headers: HeaderMap) -> auth::ApiResult<Json<Usage>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a manager can review document storage.",
        ));
    }
    let (documents, bytes): (i64, i64) = sqlx::query_as("SELECT COUNT(DISTINCT d.id), COALESCE(SUM(v.byte_length),0) FROM documents d JOIN document_versions v ON v.document_id=d.id AND v.version=d.current_version WHERE d.farm_context_id=? AND d.status='active'").bind(&farm).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let blobs: Vec<(String, String)> =
        sqlx::query_as("SELECT content_hash,relative_path FROM document_blobs")
            .fetch_all(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let missing_blobs = blobs
        .iter()
        .filter(|(_, relative)| !FsPath::new(&state.data_directory).join(relative).is_file())
        .count() as i64;
    let orphan_blobs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM document_blobs b WHERE NOT EXISTS(SELECT 1 FROM document_versions v WHERE v.content_hash=b.content_hash)").fetch_one(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(Usage {
        documents,
        bytes,
        missing_blobs,
        orphan_blobs,
    }))
}

pub(crate) async fn migrate_legacy_attachments(state: &AppState) -> Result<(), sqlx::Error> {
    let legacy: Vec<LegacyAttachment> = sqlx::query_as(
        "SELECT id,farm_context_id,owner,record_id,file_name,media_type,byte_length,content_hash,relative_path FROM attachment_metadata WHERE status='active' ORDER BY id",
    )
    .fetch_all(&state.database)
    .await?;
    for LegacyAttachment {
        id: legacy_id,
        farm_context_id: farm,
        owner,
        record_id,
        file_name,
        media_type,
        byte_length,
        content_hash: expected_hash,
        relative_path,
    } in legacy
    {
        let document_id = format!("document:legacy:{legacy_id}");
        let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM documents WHERE id=?)")
            .bind(&document_id)
            .fetch_one(&state.database)
            .await?;
        if exists {
            continue;
        }
        let safe_relative = !relative_path.starts_with('/')
            && !relative_path.contains(':')
            && !relative_path
                .split(['/', '\\'])
                .any(|part| part == ".." || part.is_empty());
        let path = PathBuf::from(&state.data_directory).join(&relative_path);
        let bytes = fs::read(&path).ok();
        let valid = safe_relative
            && safe_name(&file_name)
            && byte_length >= 0
            && bytes.as_ref().is_some_and(|value| {
                value.len() == byte_length as usize
                    && value.len() <= MAX_DOCUMENT_BYTES
                    && valid_media(&media_type, value)
                    && hex::encode(Sha256::digest(value)) == expected_hash.to_ascii_lowercase()
            });
        let record_exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM data_records WHERE (id=? OR source_record_id=?) AND farm_context_id=? AND owner=? AND status='active')")
            .bind(&record_id).bind(&record_id).bind(&farm).bind(&owner).fetch_one(&state.database).await?;
        if !valid || !record_exists {
            sqlx::query("INSERT INTO data_diagnostics(id,farm_context_id,severity,code,entity_type,entity_id,detail_json) SELECT ?,?,'warning','legacy-document-review-required','attachment',?,? WHERE NOT EXISTS(SELECT 1 FROM data_diagnostics WHERE code='legacy-document-review-required' AND entity_id=? AND resolved_at IS NULL)")
                .bind(format!("diagnostic:legacy-document:{legacy_id}")).bind(&farm).bind(&legacy_id).bind(serde_json::json!({"validFile":valid,"recordExists":record_exists}).to_string()).bind(&legacy_id).execute(&state.database).await?;
            continue;
        }
        let bytes = bytes.expect("validated bytes");
        let hash = hex::encode(Sha256::digest(&bytes));
        let target = blob_path(&state.data_directory, &hash);
        if !target.is_file() {
            let parent = target.parent().expect("content-addressed path has parent");
            fs::create_dir_all(parent).map_err(sqlx::Error::Io)?;
            let temporary = parent.join(format!(".{hash}.partial"));
            fs::write(&temporary, &bytes).map_err(sqlx::Error::Io)?;
            fs::rename(&temporary, &target).map_err(sqlx::Error::Io)?;
        }
        let relative = target
            .strip_prefix(&state.data_directory)
            .expect("document target under data directory")
            .to_string_lossy()
            .replace('\\', "/");
        let mut transaction = state.database.begin().await?;
        sqlx::query("INSERT OR IGNORE INTO document_blobs(content_hash,relative_path,media_type,byte_length) VALUES(?,?,?,?)").bind(&hash).bind(&relative).bind(&media_type).bind(byte_length).execute(&mut *transaction).await?;
        sqlx::query("INSERT INTO documents(id,farm_context_id,privacy_class,category,safe_caption,created_by_user_id) VALUES(?,?, 'household','legacy-attachment',?,NULL)").bind(&document_id).bind(&farm).bind(&file_name).execute(&mut *transaction).await?;
        sqlx::query("INSERT INTO document_versions(document_id,version,content_hash,file_name,media_type,byte_length,created_by_user_id) VALUES(?,1,?,?,?,?,NULL)").bind(&document_id).bind(&hash).bind(&file_name).bind(&media_type).bind(byte_length).execute(&mut *transaction).await?;
        sqlx::query("INSERT INTO document_links(id,document_id,farm_context_id,owner,record_id,link_snapshot_json,created_by_user_id) VALUES(?,?,?,?,?,?,NULL)").bind(format!("document-link:legacy:{legacy_id}")).bind(&document_id).bind(&farm).bind(&owner).bind(&record_id).bind(serde_json::json!({"legacyAttachmentId":legacy_id,"fileName":file_name,"version":1}).to_string()).execute(&mut *transaction).await?;
        sqlx::query(
            "UPDATE attachment_metadata SET status='archived' WHERE id=? AND status='active'",
        )
        .bind(&legacy_id)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
    }
    Ok(())
}
async fn repair_documents(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> auth::ApiResult<Json<RepairResult>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a manager can repair document storage.",
        ));
    }
    let blobs: Vec<(String, String)> =
        sqlx::query_as("SELECT content_hash,relative_path FROM document_blobs")
            .fetch_all(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let mut missing_marked = 0;
    let mut corrupt_marked = 0;
    for (hash, relative) in blobs {
        match fs::read(PathBuf::from(&state.data_directory).join(relative)) {
            Err(_) => {
                missing_marked += sqlx::query("UPDATE document_blobs SET status='missing' WHERE content_hash=? AND status!='missing'").bind(&hash).execute(&state.database).await.map_err(auth::internal_error)?.rows_affected() as i64;
            }
            Ok(bytes) if hex::encode(Sha256::digest(&bytes)) != hash => {
                corrupt_marked += sqlx::query("UPDATE document_blobs SET status='quarantined' WHERE content_hash=? AND status!='quarantined'").bind(&hash).execute(&state.database).await.map_err(auth::internal_error)?.rows_affected() as i64;
            }
            Ok(_) => {}
        }
    }
    let affected = sqlx::query("UPDATE documents SET status='missing' WHERE farm_context_id=? AND status='active' AND EXISTS(SELECT 1 FROM document_versions v JOIN document_blobs b ON b.content_hash=v.content_hash WHERE v.document_id=documents.id AND v.version=documents.current_version AND b.status IN ('missing','quarantined'))").bind(&farm).execute(&state.database).await.map_err(auth::internal_error)?;
    let orphan_marked = sqlx::query("UPDATE document_blobs SET status='quarantined' WHERE status='active' AND NOT EXISTS(SELECT 1 FROM document_versions v WHERE v.content_hash=document_blobs.content_hash)").execute(&state.database).await.map_err(auth::internal_error)?.rows_affected() as i64;
    let _ = affected;
    Ok(Json(RepairResult {
        missing_marked,
        corrupt_marked,
        orphan_marked,
    }))
}
#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;
    use tempfile::TempDir;
    async fn fixture() -> (AppState, auth::UserRecord, String, TempDir) {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        sqlx::query("INSERT INTO users(id,username,display_name,role,password_hash) VALUES('user:owner','owner','Owner','owner','hash')").execute(&database).await.unwrap();
        let actor=sqlx::query_as("SELECT id,username,display_name,role,birth_date,sex,color,permissions_json,active,created_at,updated_at FROM users WHERE id='user:owner'").fetch_one(&database).await.unwrap();
        let farm = context::active_farm_context(&database).await.unwrap();
        sqlx::query("INSERT INTO data_records(id,farm_context_id,owner,record_type,schema_version,payload_json,updated_by_user_id) VALUES('record:task',?,'tasks','task',5,'{}','user:owner')").bind(&farm).execute(&database).await.unwrap();
        let directory = TempDir::new().unwrap();
        (
            AppState {
                database,
                client: reqwest::Client::new(),
                data_directory: directory.path().to_string_lossy().to_string(),
                bootstrap_token: None,
            },
            actor,
            farm,
            directory,
        )
    }
    #[tokio::test]
    async fn migrates_verified_legacy_attachments_once_and_flags_missing_ones() {
        let (state, _actor, farm, _directory) = fixture().await;
        let legacy = FsPath::new(&state.data_directory).join("attachments/tasks/note.txt");
        fs::create_dir_all(legacy.parent().unwrap()).unwrap();
        let bytes = b"legacy note";
        fs::write(&legacy, bytes).unwrap();
        let hash = hex::encode(Sha256::digest(bytes));
        let missing_hash = "0".repeat(64);
        for (id, path, content_hash) in [
            (
                "attachment:good",
                "attachments/tasks/note.txt",
                hash.as_str(),
            ),
            (
                "attachment:missing",
                "attachments/tasks/missing.txt",
                missing_hash.as_str(),
            ),
        ] {
            sqlx::query("INSERT INTO attachment_metadata(id,farm_context_id,owner,record_id,file_name,media_type,byte_length,content_hash,relative_path) VALUES(?,?,?,?,?,'text/plain',?,?,?)")
                .bind(id).bind(&farm).bind("tasks").bind("record:task").bind("note.txt").bind(bytes.len() as i64).bind(content_hash).bind(path).execute(&state.database).await.unwrap();
        }
        migrate_legacy_attachments(&state).await.unwrap();
        migrate_legacy_attachments(&state).await.unwrap();
        let imported: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM documents WHERE id='document:legacy:attachment:good'",
        )
        .fetch_one(&state.database)
        .await
        .unwrap();
        let archived: String =
            sqlx::query_scalar("SELECT status FROM attachment_metadata WHERE id='attachment:good'")
                .fetch_one(&state.database)
                .await
                .unwrap();
        let review: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM data_diagnostics WHERE entity_id='attachment:missing' AND code='legacy-document-review-required'").fetch_one(&state.database).await.unwrap();
        assert_eq!((imported, archived.as_str(), review), (1, "archived", 1));
    }
    #[tokio::test]
    async fn stores_deduplicated_signature_checked_originals_outside_browser_storage() {
        let (state, actor, farm, _directory) = fixture().await;
        let request = CreateDocumentRequest {
            id: "document:one".into(),
            farm_context_id: Some(farm.clone()),
            owner: "tasks".into(),
            record_id: "record:task".into(),
            file_name: "note.txt".into(),
            media_type: "text/plain".into(),
            content_base64: STANDARD.encode(b"private field note"),
            privacy_class: "household".into(),
            category: "evidence".into(),
            safe_caption: Some("Field note".into()),
            source_date: None,
        };
        let created = create_for_test(&state, &actor, &farm, request.clone())
            .await
            .unwrap();
        assert_eq!(created.byte_length, 18);
        let blobs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM document_blobs")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(blobs, 1);
        let mut duplicate = request;
        duplicate.id = "document:two".into();
        let second = create_for_test(&state, &actor, &farm, duplicate)
            .await
            .unwrap();
        assert_eq!(second.content_hash, created.content_hash);
        let blobs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM document_blobs")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(blobs, 1);
        let relative: String = sqlx::query_scalar("SELECT relative_path FROM document_blobs")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert!(FsPath::new(&state.data_directory).join(relative).is_file());
    }
    async fn create_for_test(
        state: &AppState,
        actor: &auth::UserRecord,
        farm: &str,
        request: CreateDocumentRequest,
    ) -> auth::ApiResult<DocumentView> {
        let bytes = STANDARD.decode(&request.content_base64).unwrap();
        let hash = hex::encode(Sha256::digest(&bytes));
        let target = blob_path(&state.data_directory, &hash);
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        fs::write(&target, &bytes).unwrap();
        let relative = target
            .strip_prefix(&state.data_directory)
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        let mut tx = state.database.begin().await.map_err(auth::internal_error)?;
        sqlx::query("INSERT OR IGNORE INTO document_blobs(content_hash,relative_path,media_type,byte_length) VALUES(?,?,?,?)").bind(&hash).bind(&relative).bind(&request.media_type).bind(bytes.len() as i64).execute(&mut *tx).await.map_err(auth::internal_error)?;
        sqlx::query("INSERT INTO documents(id,farm_context_id,privacy_class,category,safe_caption,created_by_user_id) VALUES(?,?,?,?,?,?)").bind(&request.id).bind(farm).bind(&request.privacy_class).bind(&request.category).bind(request.safe_caption.unwrap_or_default()).bind(&actor.id).execute(&mut *tx).await.map_err(auth::internal_error)?;
        sqlx::query("INSERT INTO document_versions(document_id,version,content_hash,file_name,media_type,byte_length,created_by_user_id) VALUES(?,1,?,?,?,?,?)").bind(&request.id).bind(&hash).bind(&request.file_name).bind(&request.media_type).bind(bytes.len() as i64).bind(&actor.id).execute(&mut *tx).await.map_err(auth::internal_error)?;
        sqlx::query("INSERT INTO document_links(id,document_id,farm_context_id,owner,record_id,created_by_user_id) VALUES(?,?,?,?,?,?)").bind(format!("link:{}",request.id)).bind(&request.id).bind(farm).bind(&request.owner).bind(&request.record_id).bind(&actor.id).execute(&mut *tx).await.map_err(auth::internal_error)?;
        tx.commit().await.map_err(auth::internal_error)?;
        document_view(&state.database, &request.id).await
    }

    #[test]
    fn rejects_invalid_names_and_mismatched_file_signatures() {
        assert!(valid_media("image/png", b"\x89PNG\r\n\x1a\ncontent"));
        assert!(!valid_media("image/png", b"not-a-png"));
        assert!(valid_media("application/pdf", b"%PDF-1.7"));
        assert!(!valid_media("application/pdf", b"plain text"));
        assert!(safe_name("farm-note.txt"));
        assert!(!safe_name("../escape.txt"));
        assert!(!safe_name("folder/file.txt"));
        assert!(!safe_name("unsafe\".txt"));
    }
}
