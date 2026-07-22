use crate::{auth, backup, AppState};
use aws_credential_types::Credentials;
use aws_sdk_s3::{
    config::{BehaviorVersion, Region},
    primitives::ByteStream,
    types::{ChecksumAlgorithm, CompletedMultipartUpload, CompletedPart},
    Client,
};
use axum::{
    extract::{Path as AxumPath, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};
use uuid::Uuid;
type ApiResult<T> = auth::ApiResult<T>;

#[derive(Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
struct RemoteDestination {
    id: String,
    farm_context_id: String,
    label: String,
    adapter: String,
    endpoint: String,
    region: String,
    bucket: String,
    prefix: String,
    status: String,
    last_checked_at: Option<String>,
    last_error_code: Option<String>,
    created_at: String,
    updated_at: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveRemoteRequest {
    id: Option<String>,
    label: String,
    endpoint: String,
    region: String,
    bucket: String,
    prefix: String,
    access_key_id: String,
    secret_access_key: String,
    session_token: Option<String>,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct StoredCredentials {
    access_key_id: String,
    secret_access_key: String,
    session_token: Option<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadRequest {
    backup_run_id: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UploadResult {
    upload_id: String,
    object_key: String,
    status: String,
    resumed_parts: usize,
    uploaded_parts: usize,
    verified_sha256: String,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct StoredPart {
    part_number: i32,
    e_tag: String,
    checksum_sha256: Option<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RetentionRequest {
    keep_last: usize,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteRetentionPlan {
    operation_id: String,
    destination_id: String,
    keep: Vec<String>,
    prune: Vec<String>,
}
#[derive(Deserialize)]
struct ConfirmRequest {
    confirmation: String,
}

trait CredentialVault: Send + Sync {
    fn store(&self, key: &str, value: &str) -> Result<(), String>;
    fn load(&self, key: &str) -> Result<String, String>;
}
struct OsCredentialVault;
impl CredentialVault for OsCredentialVault {
    fn store(&self, key: &str, value: &str) -> Result<(), String> {
        let entry = keyring::Entry::new("Homestead OS Remote Backup", key)
            .map_err(|_| "credential-store-unavailable".to_owned())?;
        entry
            .set_password(value)
            .map_err(|_| "credential-store-write-failed".to_owned())
    }
    fn load(&self, key: &str) -> Result<String, String> {
        let entry = keyring::Entry::new("Homestead OS Remote Backup", key)
            .map_err(|_| "credential-store-unavailable".to_owned())?;
        entry
            .get_password()
            .map_err(|_| "credential-not-found".to_owned())
    }
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/remote-backup-destinations",
            get(list_destinations).post(save_destination),
        )
        .route(
            "/api/remote-backup-destinations/{id}/test",
            post(test_destination),
        )
        .route(
            "/api/remote-backup-destinations/{id}/upload",
            post(upload_backup),
        )
        .route(
            "/api/remote-backup-destinations/{id}/retention/preview",
            post(preview_retention),
        )
        .route(
            "/api/remote-backup-retention/{id}/apply",
            post(apply_retention),
        )
}

async fn list_destinations(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<RemoteDestination>>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    let rows=sqlx::query_as("SELECT id,farm_context_id,label,adapter,endpoint,region,bucket,prefix,status,last_checked_at,last_error_code,created_at,updated_at FROM remote_backup_destinations WHERE farm_context_id=? ORDER BY label,id").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(rows))
}

async fn save_destination(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(r): Json<SaveRemoteRequest>,
) -> ApiResult<(StatusCode, Json<RemoteDestination>)> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    validate_setup(&r).map_err(bad_request)?;
    let id =
        r.id.filter(|v| v.starts_with("remote-destination:"))
            .unwrap_or_else(|| format!("remote-destination:{}", Uuid::new_v4()));
    let reference = format!("remote-backup:{}", id);
    let credentials = serde_json::to_string(&StoredCredentials {
        access_key_id: r.access_key_id,
        secret_access_key: r.secret_access_key,
        session_token: r.session_token.filter(|v| !v.is_empty()),
    })
    .map_err(auth::internal_error)?;
    let key = reference.clone();
    tokio::task::spawn_blocking(move || OsCredentialVault.store(&key, &credentials))
        .await
        .map_err(auth::internal_error)?
        .map_err(credential_error)?;
    sqlx::query("INSERT INTO remote_backup_destinations(id,farm_context_id,label,adapter,endpoint,region,bucket,prefix,credential_reference,created_by_user_id)VALUES(?,? ,?,'s3-compatible',?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET label=excluded.label,endpoint=excluded.endpoint,region=excluded.region,bucket=excluded.bucket,prefix=excluded.prefix,credential_reference=excluded.credential_reference,status='unknown',last_error_code=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE remote_backup_destinations.farm_context_id=excluded.farm_context_id")
  .bind(&id).bind(&farm).bind(r.label.trim()).bind(r.endpoint.trim_end_matches('/')).bind(r.region.trim()).bind(r.bucket.trim()).bind(normalize_prefix(&r.prefix)).bind(&reference).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok((
        StatusCode::CREATED,
        Json(destination_by_id(&state, &farm, &id).await?),
    ))
}

async fn test_destination(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<Json<RemoteDestination>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    let destination = destination_by_id(&state, &farm, &id).await?;
    let result = test_connection(&state, &destination).await;
    let (status, code) = match result {
        Ok(()) => ("available", None),
        Err(code) => ("unavailable", Some(code)),
    };
    sqlx::query("UPDATE remote_backup_destinations SET status=?,last_error_code=?,last_checked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(status).bind(code).bind(&id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(destination_by_id(&state, &farm, &id).await?))
}

async fn upload_backup(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(r): Json<UploadRequest>,
) -> ApiResult<Json<UploadResult>> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    let destination = destination_by_id(&state, &farm, &id).await?;
    let archive:Option<String>=sqlx::query_scalar("SELECT archive_path FROM backup_runs WHERE id=? AND farm_context_id=? AND status='complete' AND retention_state='retained'").bind(&r.backup_run_id).bind(&farm).fetch_optional(&state.database).await.map_err(auth::internal_error)?.flatten();
    let archive = PathBuf::from(archive.ok_or_else(|| {
        auth::api_error(
            StatusCode::BAD_REQUEST,
            "Choose a complete retained local backup.",
        )
    })?);
    if !archive.is_file() || archive.extension().and_then(|v| v.to_str()) != Some("age") {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The local backup archive is unavailable.",
        ));
    }
    let bytes = fs::read(&archive).map_err(auth::internal_error)?;
    let hash = hex::encode(Sha256::digest(&bytes));
    let name = archive
        .file_name()
        .and_then(|v| v.to_str())
        .ok_or_else(|| {
            auth::api_error(StatusCode::BAD_REQUEST, "The archive filename is invalid.")
        })?;
    let key = object_key(&destination.prefix, name);
    let row_id = format!("remote-upload:{}", Uuid::new_v4());
    sqlx::query("INSERT OR IGNORE INTO remote_backup_uploads(id,farm_context_id,destination_id,backup_run_id,archive_path,object_key,status,local_sha256,created_by_user_id)VALUES(?,?,?,?,?,?,'planned',?,?)").bind(&row_id).bind(&farm).bind(&id).bind(&r.backup_run_id).bind(archive.to_string_lossy().as_ref()).bind(&key).bind(&hash).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
    let upload_row:(String,Option<String>)=sqlx::query_as("SELECT id,upload_id FROM remote_backup_uploads WHERE destination_id=? AND object_key=? AND local_sha256=?").bind(&id).bind(&key).bind(&hash).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let result = perform_upload(
        &state,
        &destination,
        &upload_row.0,
        upload_row.1.as_deref(),
        &archive,
        &key,
        &hash,
    )
    .await;
    match result {
        Ok(value) => Ok(Json(value)),
        Err(code) => {
            sqlx::query("UPDATE remote_backup_uploads SET status='interrupted',error_code=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(&code).bind(&upload_row.0).execute(&state.database).await.map_err(auth::internal_error)?;
            Err(remote_error(code))
        }
    }
}

async fn preview_retention(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(r): Json<RetentionRequest>,
) -> ApiResult<(StatusCode, Json<RemoteRetentionPlan>)> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    if !(1..=100).contains(&r.keep_last) {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Keep-last must be between 1 and 100.",
        ));
    }
    let d = destination_by_id(&state, &farm, &id).await?;
    let credentials = credentials_for(&state, &d).await.map_err(remote_error)?;
    let client = client(&d, &credentials);
    let mut token = None;
    let mut objects = Vec::new();
    loop {
        let response = client
            .list_objects_v2()
            .bucket(&d.bucket)
            .set_prefix(if d.prefix.is_empty() {
                None
            } else {
                Some(format!("{}/", d.prefix))
            })
            .set_continuation_token(token)
            .send()
            .await
            .map_err(|_| remote_error("remote-list-failed".into()))?;
        for object in response.contents() {
            if let Some(key) = object.key() {
                objects.push((
                    object
                        .last_modified()
                        .map(|stamp| stamp.secs())
                        .unwrap_or(0),
                    key.to_owned(),
                ))
            }
        }
        if response.is_truncated() != Some(true) {
            break;
        }
        token = response.next_continuation_token().map(str::to_owned);
    }
    let (keep, prune) = remote_retention_partition(objects, r.keep_last);
    let plan = RemoteRetentionPlan {
        operation_id: format!("remote-retention:{}", Uuid::new_v4()),
        destination_id: id,
        keep,
        prune,
    };
    sqlx::query("INSERT INTO remote_backup_retention_operations(id,farm_context_id,destination_id,status,plan_json,requested_by_user_id)VALUES(?,?,?,'previewed',?,?)").bind(&plan.operation_id).bind(&farm).bind(&plan.destination_id).bind(serde_json::to_string(&plan).map_err(auth::internal_error)?).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok((StatusCode::CREATED, Json(plan)))
}

async fn apply_retention(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(r): Json<ConfirmRequest>,
) -> ApiResult<Json<RemoteRetentionPlan>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    if r.confirmation != format!("DELETE REMOTE {id}") {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "Remote retention confirmation is invalid.",
        ));
    }
    let value:Option<String>=sqlx::query_scalar("SELECT plan_json FROM remote_backup_retention_operations WHERE id=? AND farm_context_id=? AND status='previewed'").bind(&id).bind(&farm).fetch_optional(&state.database).await.map_err(auth::internal_error)?;
    let plan: RemoteRetentionPlan = value
        .and_then(|v| serde_json::from_str(&v).ok())
        .ok_or_else(|| {
            auth::api_error(
                StatusCode::CONFLICT,
                "Remote retention preview is missing or already applied.",
            )
        })?;
    let d = destination_by_id(&state, &farm, &plan.destination_id).await?;
    let credentials = credentials_for(&state, &d).await.map_err(remote_error)?;
    let client = client(&d, &credentials);
    let prefix = if d.prefix.is_empty() {
        String::new()
    } else {
        format!("{}/", d.prefix)
    };
    for key in &plan.prune {
        if !key.starts_with(&prefix) || !key.ends_with(".age") || key.contains("backup-safety-") {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "A remote retention target is outside the approved prefix.",
            ));
        }
        client
            .delete_object()
            .bucket(&d.bucket)
            .key(key)
            .send()
            .await
            .map_err(|_| remote_error("remote-delete-failed".into()))?;
    }
    sqlx::query("UPDATE remote_backup_retention_operations SET status='complete',completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(&id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(Json(plan))
}

async fn destination_by_id(state: &AppState, farm: &str, id: &str) -> ApiResult<RemoteDestination> {
    sqlx::query_as("SELECT id,farm_context_id,label,adapter,endpoint,region,bucket,prefix,status,last_checked_at,last_error_code,created_at,updated_at FROM remote_backup_destinations WHERE id=? AND farm_context_id=?").bind(id).bind(farm).fetch_optional(&state.database).await.map_err(auth::internal_error)?.ok_or_else(||auth::api_error(StatusCode::NOT_FOUND,"Remote destination not found."))
}
async fn credentials_for(
    state: &AppState,
    destination: &RemoteDestination,
) -> Result<StoredCredentials, String> {
    let reference: String = sqlx::query_scalar(
        "SELECT credential_reference FROM remote_backup_destinations WHERE id=?",
    )
    .bind(&destination.id)
    .fetch_one(&state.database)
    .await
    .map_err(|_| "credential-reference-unavailable".to_owned())?;
    let secret = tokio::task::spawn_blocking(move || OsCredentialVault.load(&reference))
        .await
        .map_err(|_| "credential-store-unavailable".to_owned())??;
    serde_json::from_str(&secret).map_err(|_| "credential-invalid".to_owned())
}
fn client(destination: &RemoteDestination, c: &StoredCredentials) -> Client {
    let credentials = Credentials::new(
        c.access_key_id.clone(),
        c.secret_access_key.clone(),
        c.session_token.clone(),
        None,
        "homestead-keyring",
    );
    let config = aws_sdk_s3::Config::builder()
        .behavior_version(BehaviorVersion::latest())
        .region(Region::new(destination.region.clone()))
        .endpoint_url(&destination.endpoint)
        .force_path_style(true)
        .credentials_provider(credentials)
        .build();
    Client::from_conf(config)
}
async fn test_connection(state: &AppState, d: &RemoteDestination) -> Result<(), String> {
    let c = credentials_for(state, d).await?;
    let client = client(d, &c);
    client
        .head_bucket()
        .bucket(&d.bucket)
        .send()
        .await
        .map_err(|_| "connection-or-credentials-rejected".to_owned())?;
    let key = object_key(
        &d.prefix,
        &format!(".homestead-permission-test-{}", Uuid::new_v4()),
    );
    client
        .put_object()
        .bucket(&d.bucket)
        .key(&key)
        .body(ByteStream::from_static(b"homestead-permission-test"))
        .send()
        .await
        .map_err(|_| "write-permission-rejected".to_owned())?;
    client
        .delete_object()
        .bucket(&d.bucket)
        .key(&key)
        .send()
        .await
        .map_err(|_| "delete-permission-rejected".to_owned())?;
    Ok(())
}

async fn perform_upload(
    state: &AppState,
    d: &RemoteDestination,
    row_id: &str,
    existing_upload_id: Option<&str>,
    archive: &Path,
    key: &str,
    hash: &str,
) -> Result<UploadResult, String> {
    let credentials = credentials_for(state, d).await?;
    let client = client(d, &credentials);
    if let Ok(head) = client.head_object().bucket(&d.bucket).key(key).send().await {
        if head
            .metadata()
            .and_then(|m| m.get("homestead-sha256"))
            .is_some_and(|v| v == hash)
        {
            if remote_sha256(&client, &d.bucket, key).await? != hash {
                return Err("remote-integrity-mismatch".to_owned());
            }
            sqlx::query("UPDATE remote_backup_uploads SET status='complete',remote_etag=?,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(head.e_tag()).bind(row_id).execute(&state.database).await.map_err(|_|"upload-history-write-failed".to_owned())?;
            return Ok(UploadResult {
                upload_id: row_id.to_owned(),
                object_key: key.to_owned(),
                status: "complete".into(),
                resumed_parts: 0,
                uploaded_parts: 0,
                verified_sha256: hash.to_owned(),
            });
        }
    }
    let upload_id = if let Some(id) = existing_upload_id {
        id.to_owned()
    } else {
        let created = client
            .create_multipart_upload()
            .bucket(&d.bucket)
            .key(key)
            .checksum_algorithm(ChecksumAlgorithm::Sha256)
            .metadata("homestead-sha256", hash)
            .send()
            .await
            .map_err(|_| "multipart-create-failed".to_owned())?;
        let id = created
            .upload_id()
            .ok_or_else(|| "multipart-id-missing".to_owned())?
            .to_owned();
        sqlx::query("UPDATE remote_backup_uploads SET upload_id=?,status='uploading',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(&id).bind(row_id).execute(&state.database).await.map_err(|_|"upload-history-write-failed".to_owned())?;
        id
    };
    let listed = client
        .list_parts()
        .bucket(&d.bucket)
        .key(key)
        .upload_id(&upload_id)
        .send()
        .await
        .map_err(|_| "multipart-resume-failed".to_owned())?;
    let mut parts: HashMap<i32, StoredPart> = listed
        .parts()
        .iter()
        .filter_map(|p| {
            p.e_tag().map(|tag| {
                (
                    p.part_number().unwrap_or(0),
                    StoredPart {
                        part_number: p.part_number().unwrap_or(0),
                        e_tag: tag.to_owned(),
                        checksum_sha256: p.checksum_sha256().map(str::to_owned),
                    },
                )
            })
        })
        .collect();
    let resumed_parts = parts.len();
    let length = fs::metadata(archive)
        .map_err(|_| "local-archive-unavailable".to_owned())?
        .len();
    let part_size = (8 * 1024 * 1024u64).max(length.div_ceil(999));
    let count = length.div_ceil(part_size) as i32;
    let mut file = File::open(archive).map_err(|_| "local-archive-unavailable".to_owned())?;
    let mut uploaded = 0;
    for number in pending_part_numbers(count, &parts) {
        let offset = (number as u64 - 1) * part_size;
        let take = (length - offset).min(part_size) as usize;
        let mut bytes = vec![0; take];
        file.seek(SeekFrom::Start(offset))
            .map_err(|_| "local-archive-read-failed".to_owned())?;
        file.read_exact(&mut bytes)
            .map_err(|_| "local-archive-read-failed".to_owned())?;
        let checksum = BASE64.encode(Sha256::digest(&bytes));
        let response = client
            .upload_part()
            .bucket(&d.bucket)
            .key(key)
            .upload_id(&upload_id)
            .part_number(number)
            .checksum_sha256(&checksum)
            .body(ByteStream::from(bytes))
            .send()
            .await
            .map_err(|_| "multipart-part-interrupted".to_owned())?;
        let part = StoredPart {
            part_number: number,
            e_tag: response
                .e_tag()
                .ok_or_else(|| "multipart-etag-missing".to_owned())?
                .to_owned(),
            checksum_sha256: response.checksum_sha256().map(str::to_owned),
        };
        parts.insert(number, part);
        uploaded += 1;
        let ordered = ordered_parts(&parts);
        sqlx::query("UPDATE remote_backup_uploads SET status='uploading',uploaded_parts_json=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(serde_json::to_string(&ordered).map_err(|_|"upload-history-write-failed".to_owned())?).bind(row_id).execute(&state.database).await.map_err(|_|"upload-history-write-failed".to_owned())?;
    }
    let completed: Vec<CompletedPart> = ordered_parts(&parts)
        .into_iter()
        .map(|p| {
            CompletedPart::builder()
                .part_number(p.part_number)
                .e_tag(p.e_tag)
                .set_checksum_sha256(p.checksum_sha256)
                .build()
        })
        .collect();
    let response = client
        .complete_multipart_upload()
        .bucket(&d.bucket)
        .key(key)
        .upload_id(&upload_id)
        .multipart_upload(
            CompletedMultipartUpload::builder()
                .set_parts(Some(completed))
                .build(),
        )
        .send()
        .await
        .map_err(|_| "multipart-complete-failed".to_owned())?;
    sqlx::query("UPDATE remote_backup_uploads SET status='verifying',remote_etag=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(response.e_tag()).bind(row_id).execute(&state.database).await.map_err(|_|"upload-history-write-failed".to_owned())?;
    if remote_sha256(&client, &d.bucket, key).await? != hash {
        return Err("remote-integrity-mismatch".to_owned());
    }
    sqlx::query("UPDATE remote_backup_uploads SET status='complete',error_code=NULL,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(row_id).execute(&state.database).await.map_err(|_|"upload-history-write-failed".to_owned())?;
    Ok(UploadResult {
        upload_id: row_id.to_owned(),
        object_key: key.to_owned(),
        status: "complete".into(),
        resumed_parts,
        uploaded_parts: uploaded,
        verified_sha256: hash.to_owned(),
    })
}

async fn remote_sha256(client: &Client, bucket: &str, key: &str) -> Result<String, String> {
    let remote = client
        .get_object()
        .bucket(bucket)
        .key(key)
        .send()
        .await
        .map_err(|_| "remote-verification-read-failed".to_owned())?
        .body
        .collect()
        .await
        .map_err(|_| "remote-verification-read-failed".to_owned())?
        .into_bytes();
    Ok(hex::encode(Sha256::digest(&remote)))
}

fn ordered_parts(parts: &HashMap<i32, StoredPart>) -> Vec<StoredPart> {
    let mut values: Vec<_> = parts.values().cloned().collect();
    values.sort_by_key(|p| p.part_number);
    values
}
fn pending_part_numbers(count: i32, parts: &HashMap<i32, StoredPart>) -> Vec<i32> {
    (1..=count)
        .filter(|number| !parts.contains_key(number))
        .collect()
}
fn remote_retention_partition(
    mut objects: Vec<(i64, String)>,
    keep_last: usize,
) -> (Vec<String>, Vec<String>) {
    objects.retain(|(_, key)| key.ends_with(".age") && !key.contains("backup-safety-"));
    objects.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    let keep = objects
        .iter()
        .take(keep_last)
        .map(|object| object.1.clone())
        .collect();
    let prune = objects
        .iter()
        .skip(keep_last)
        .map(|object| object.1.clone())
        .collect();
    (keep, prune)
}
fn validate_setup(r: &SaveRemoteRequest) -> Result<(), String> {
    let url = reqwest::Url::parse(r.endpoint.trim())
        .map_err(|_| "Enter a valid endpoint URL.".to_owned())?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("The endpoint must be a credential-free HTTPS origin.".to_owned());
    }
    if r.label.trim().is_empty()
        || r.label.chars().count() > 80
        || r.region.trim().is_empty()
        || r.region.len() > 80
        || !valid_bucket(&r.bucket)
        || r.access_key_id.trim().is_empty()
        || r.secret_access_key.chars().count() < 8
    {
        return Err("Complete the label, region, bucket, access key, and secret key.".to_owned());
    }
    if normalize_prefix(&r.prefix)
        .split('/')
        .any(|p| p == ".." || p == ".")
    {
        return Err("The object prefix is invalid.".to_owned());
    }
    Ok(())
}
fn valid_bucket(value: &str) -> bool {
    (3..=63).contains(&value.len())
        && value
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'-'))
        && !value.starts_with(['.', '-'])
        && !value.ends_with(['.', '-'])
}
fn normalize_prefix(value: &str) -> String {
    value.trim().trim_matches('/').replace('\\', "/")
}
fn object_key(prefix: &str, name: &str) -> String {
    if prefix.is_empty() {
        name.to_owned()
    } else {
        format!("{prefix}/{name}")
    }
}
fn bad_request(message: String) -> (StatusCode, Json<auth::ErrorResponse>) {
    auth::api_error(StatusCode::BAD_REQUEST, message)
}
fn credential_error(code: String) -> (StatusCode, Json<auth::ErrorResponse>) {
    tracing::warn!(error_code=%code,"remote credential store unavailable");
    auth::api_error(
        StatusCode::SERVICE_UNAVAILABLE,
        "The operating-system credential store could not save this destination.",
    )
}
fn remote_error(code: String) -> (StatusCode, Json<auth::ErrorResponse>) {
    tracing::warn!(error_code=%code,"remote backup operation interrupted");
    auth::api_error(StatusCode::BAD_GATEWAY,"The remote backup operation was interrupted. The local backup is unchanged and the upload can resume.")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    #[derive(Default)]
    struct MemoryVault(Mutex<HashMap<String, String>>);
    impl CredentialVault for MemoryVault {
        fn store(&self, key: &str, value: &str) -> Result<(), String> {
            self.0.lock().unwrap().insert(key.into(), value.into());
            Ok(())
        }
        fn load(&self, key: &str) -> Result<String, String> {
            self.0
                .lock()
                .unwrap()
                .get(key)
                .cloned()
                .ok_or_else(|| "missing".into())
        }
    }
    fn request() -> SaveRemoteRequest {
        SaveRemoteRequest {
            id: None,
            label: "Farm archive".into(),
            endpoint: "https://objects.example.test".into(),
            region: "us-test-1".into(),
            bucket: "farm-backups".into(),
            prefix: "homestead/backups".into(),
            access_key_id: "ACCESS".into(),
            secret_access_key: "secret-value".into(),
            session_token: None,
        }
    }
    #[test]
    fn setup_requires_tls_and_clean_endpoint() {
        assert!(validate_setup(&request()).is_ok());
        let mut bad = request();
        bad.endpoint = "http://objects.example.test".into();
        assert!(validate_setup(&bad).is_err());
        let mut embedded = request();
        embedded.endpoint = "https://user:secret@objects.example.test".into();
        assert!(validate_setup(&embedded).is_err())
    }
    #[test]
    fn object_keys_and_parts_are_stable() {
        assert_eq!(
            object_key("farm/backups", "backup.age"),
            "farm/backups/backup.age"
        );
        let parts = HashMap::from([
            (
                2,
                StoredPart {
                    part_number: 2,
                    e_tag: "b".into(),
                    checksum_sha256: None,
                },
            ),
            (
                1,
                StoredPart {
                    part_number: 1,
                    e_tag: "a".into(),
                    checksum_sha256: None,
                },
            ),
        ]);
        assert_eq!(
            ordered_parts(&parts)
                .iter()
                .map(|p| p.part_number)
                .collect::<Vec<_>>(),
            vec![1, 2]
        );
        assert_eq!(pending_part_numbers(4, &parts), vec![3, 4]);
    }
    #[test]
    fn retention_is_deterministic_and_excludes_restore_safety_archives() {
        let (keep, prune) = remote_retention_partition(
            vec![
                (10, "farm/older.age".into()),
                (30, "farm/newer.age".into()),
                (40, "farm/backup-safety-restore.age".into()),
                (50, "farm/readme.txt".into()),
                (20, "farm/middle.age".into()),
            ],
            2,
        );
        assert_eq!(keep, vec!["farm/newer.age", "farm/middle.age"]);
        assert_eq!(prune, vec!["farm/older.age"]);
    }
    #[test]
    fn credential_abstraction_stores_secrets_outside_records() {
        let vault = MemoryVault::default();
        vault.store("destination:test", "secret-json").unwrap();
        assert_eq!(vault.load("destination:test").unwrap(), "secret-json")
    }
}
