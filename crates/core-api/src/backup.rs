use crate::{auth, context, AppState};
use age::{
    scrypt::{Identity as ScryptIdentity, Recipient as ScryptRecipient},
    secrecy::SecretString,
};
use axum::{
    extract::{Path as AxumPath, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use std::{
    collections::HashSet,
    fs::{self, OpenOptions},
    io::Write,
    path::{Component, Path, PathBuf},
};
use uuid::Uuid;

const BACKUP_FORMAT: &str = "homestead-backup";
const BACKUP_FORMAT_VERSION: u32 = 1;
const DATA_SCHEMA_VERSION: i64 = 6;

type ApiResult<T> = auth::ApiResult<T>;
type BackupResult<T> = Result<T, String>;

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
enum BackupKind {
    Full,
    Incremental,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
enum DestinationKind {
    Folder,
    RemovableDrive,
    MountedNas,
    CloudSyncFolder,
}

impl DestinationKind {
    fn as_str(&self) -> &'static str {
        match self {
            Self::Folder => "folder",
            Self::RemovableDrive => "removable-drive",
            Self::MountedNas => "mounted-nas",
            Self::CloudSyncFolder => "cloud-sync-folder",
        }
    }

    fn parse(value: &str) -> BackupResult<Self> {
        match value {
            "folder" => Ok(Self::Folder),
            "removable-drive" => Ok(Self::RemovableDrive),
            "mounted-nas" => Ok(Self::MountedNas),
            "cloud-sync-folder" => Ok(Self::CloudSyncFolder),
            _ => Err("The saved backup destination kind is unsupported.".to_owned()),
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct JournalRange {
    from_exclusive: i64,
    to_inclusive: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ManifestEntry {
    path: String,
    sha256: String,
    byte_length: u64,
    role: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct SecretPolicy {
    password_verifiers: String,
    session_tokens: String,
    provider_credentials: String,
    plaintext_secrets: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupManifest {
    format: String,
    format_version: u32,
    backup_id: String,
    kind: BackupKind,
    parent_backup_id: Option<String>,
    created_at: String,
    application_version: String,
    data_schema_version: i64,
    minimum_restore_schema_version: i64,
    installation_id: String,
    farm_context_ids: Vec<String>,
    journal: JournalRange,
    encryption: String,
    completeness: String,
    entries: Vec<ManifestEntry>,
    secret_policy: SecretPolicy,
}

impl BackupManifest {
    pub(crate) fn backup_id(&self) -> &str {
        &self.backup_id
    }
    pub(crate) fn data_schema_version(&self) -> i64 {
        self.data_schema_version
    }
    pub(crate) fn installation_id(&self) -> &str {
        &self.installation_id
    }
    pub(crate) fn farm_context_ids(&self) -> &[String] {
        &self.farm_context_ids
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct BundleFile {
    path: String,
    data_hex: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupBundle {
    manifest: BackupManifest,
    files: Vec<BundleFile>,
}

#[derive(Clone)]
struct BackupFile {
    path: String,
    role: String,
    bytes: Vec<u8>,
}

struct ManifestInput {
    backup_id: String,
    kind: BackupKind,
    parent_backup_id: Option<String>,
    installation_id: String,
    farm_context_ids: Vec<String>,
    journal: JournalRange,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateBackupRequest {
    run_id: Option<String>,
    destination_id: Option<String>,
    destination_path: Option<String>,
    destination_kind: Option<DestinationKind>,
    passphrase: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveDestinationRequest {
    id: Option<String>,
    label: String,
    kind: DestinationKind,
    path: String,
}

#[derive(Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct DestinationView {
    id: String,
    farm_context_id: String,
    label: String,
    kind: String,
    path: String,
    status: String,
    available_bytes: Option<i64>,
    last_checked_at: Option<String>,
    last_error: Option<String>,
    created_at: String,
    updated_at: String,
}

#[derive(FromRow)]
struct BackupRunRow {
    id: String,
    farm_context_id: String,
    destination_id: String,
    kind: String,
    parent_backup_id: Option<String>,
    status: String,
    progress_percent: i64,
    cancellation_requested: bool,
    archive_path: Option<String>,
    manifest_json: Option<String>,
    error_code: Option<String>,
    error_message: Option<String>,
    created_at: String,
    started_at: Option<String>,
    completed_at: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupRunView {
    id: String,
    farm_context_id: String,
    destination_id: String,
    kind: String,
    parent_backup_id: Option<String>,
    status: String,
    progress_percent: i64,
    cancellation_requested: bool,
    archive_path: Option<String>,
    manifest: Option<BackupManifest>,
    error_code: Option<String>,
    error_message: Option<String>,
    created_at: String,
    started_at: Option<String>,
    completed_at: Option<String>,
}

impl From<BackupRunRow> for BackupRunView {
    fn from(row: BackupRunRow) -> Self {
        Self {
            id: row.id,
            farm_context_id: row.farm_context_id,
            destination_id: row.destination_id,
            kind: row.kind,
            parent_backup_id: row.parent_backup_id,
            status: row.status,
            progress_percent: row.progress_percent,
            cancellation_requested: row.cancellation_requested,
            archive_path: row.archive_path,
            manifest: row
                .manifest_json
                .and_then(|value| serde_json::from_str(&value).ok()),
            error_code: row.error_code,
            error_message: row.error_message,
            created_at: row.created_at,
            started_at: row.started_at,
            completed_at: row.completed_at,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VerifyBackupRequest {
    archive_path: String,
    passphrase: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupCreated {
    backup_id: String,
    archive_path: String,
    manifest: BackupManifest,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupVerified {
    valid: bool,
    manifest: BackupManifest,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct DestinationCapabilities {
    folder_semantics: bool,
    atomic_finalize: bool,
    removable: bool,
    network_mounted: bool,
    externally_synchronized: bool,
}

struct FolderDestination {
    root: PathBuf,
    kind: DestinationKind,
}

impl FolderDestination {
    fn new(root: impl Into<PathBuf>, kind: DestinationKind) -> BackupResult<Self> {
        let root = root.into();
        if !root.is_absolute() || !root.is_dir() {
            return Err("The backup destination must be an existing absolute folder.".to_owned());
        }
        Ok(Self { root, kind })
    }

    fn capabilities(&self) -> DestinationCapabilities {
        DestinationCapabilities {
            folder_semantics: true,
            atomic_finalize: true,
            removable: self.kind == DestinationKind::RemovableDrive,
            network_mounted: self.kind == DestinationKind::MountedNas,
            externally_synchronized: self.kind == DestinationKind::CloudSyncFolder,
        }
    }

    fn test(&self) -> BackupResult<u64> {
        let capabilities = self.capabilities();
        tracing::debug!(
            removable = capabilities.removable,
            network_mounted = capabilities.network_mounted,
            externally_synchronized = capabilities.externally_synchronized,
            "testing backup destination"
        );
        let available = fs4::available_space(&self.root)
            .map_err(|_| "The destination's available space could not be read.".to_owned())?;
        let probe = self
            .root
            .join(format!(".homestead-backup-probe-{}", Uuid::new_v4()));
        let result = (|| -> BackupResult<()> {
            let mut file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&probe)
                .map_err(|_| "The destination is not writable.".to_owned())?;
            file.write_all(b"homestead-backup-probe")
                .map_err(|_| "The destination write test failed.".to_owned())?;
            file.sync_all()
                .map_err(|_| "The destination flush test failed.".to_owned())?;
            Ok(())
        })();
        let _ = fs::remove_file(&probe);
        result.map(|_| available)
    }

    fn finalize(&self, backup_id: &str, encrypted: &[u8]) -> BackupResult<PathBuf> {
        let capabilities = self.capabilities();
        debug_assert!(capabilities.folder_semantics && capabilities.atomic_finalize);
        if !backup_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b':' | b'-'))
        {
            return Err("The backup ID cannot be used for a destination filename.".to_owned());
        }
        let name = format!("{}.homestead.age", backup_id.replace(':', "-"));
        let final_path = self.root.join(&name);
        let partial_path = self.root.join(format!(".{name}.partial"));
        if final_path.exists() || partial_path.exists() {
            return Err(
                "A backup with this stable ID already exists at the destination.".to_owned(),
            );
        }
        let result = (|| -> BackupResult<()> {
            let mut output = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&partial_path)
                .map_err(|_| "The backup staging file could not be created.".to_owned())?;
            output
                .write_all(encrypted)
                .map_err(|_| "The encrypted backup could not be written.".to_owned())?;
            output
                .sync_all()
                .map_err(|_| "The encrypted backup could not be flushed.".to_owned())?;
            drop(output);
            fs::rename(&partial_path, &final_path)
                .map_err(|_| "The backup could not be finalized atomically.".to_owned())?;
            Ok(())
        })();
        if result.is_err() {
            let _ = fs::remove_file(&partial_path);
        }
        result.map(|_| final_path)
    }
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/backups", get(list_backups).post(create_backup))
        .route("/api/backups/verify", post(verify_backup))
        .route("/api/backups/{id}/cancel", post(cancel_backup))
        .route(
            "/api/backup-destinations",
            get(list_destinations).post(save_destination),
        )
        .route("/api/backup-destinations/{id}/test", post(test_destination))
}

pub(crate) async fn manager_and_farm(
    state: &AppState,
    headers: &HeaderMap,
) -> ApiResult<(auth::UserRecord, String)> {
    let actor = auth::authenticated_user(state, headers).await?;
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a manager can create or verify backups.",
        ));
    }
    let farm = context::active_farm_context(&state.database)
        .await
        .map_err(auth::internal_error)?;
    if !context::require_membership(&state.database, &actor.id, &farm)
        .await
        .map_err(auth::internal_error)?
    {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "The active farm is unavailable to this account.",
        ));
    }
    Ok((actor, farm))
}

pub(crate) async fn recover_interrupted(database: &sqlx::SqlitePool) -> Result<u64, sqlx::Error> {
    Ok(sqlx::query(
        "UPDATE backup_runs
         SET status = 'interrupted', error_code = 'host-interrupted',
             error_message = 'The host stopped before this backup completed.',
             completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE status IN ('planned', 'snapshotting', 'encrypting', 'finalizing', 'verifying')",
    )
    .execute(database)
    .await?
    .rows_affected())
}

async fn list_destinations(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<DestinationView>>> {
    let (_actor, farm) = manager_and_farm(&state, &headers).await?;
    let rows = sqlx::query_as::<_, DestinationView>(
        "SELECT id, farm_context_id, label, kind, path, status, available_bytes,
                last_checked_at, last_error, created_at, updated_at
         FROM backup_destinations WHERE farm_context_id = ? ORDER BY label, id",
    )
    .bind(farm)
    .fetch_all(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok(Json(rows))
}

async fn save_destination(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<SaveDestinationRequest>,
) -> ApiResult<(StatusCode, Json<DestinationView>)> {
    let (actor, farm) = manager_and_farm(&state, &headers).await?;
    let label = request.label.trim();
    if label.is_empty() || label.chars().count() > 80 {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "A destination label must contain 1 to 80 characters.",
        ));
    }
    let destination =
        FolderDestination::new(PathBuf::from(request.path.trim()), request.kind.clone())
            .map_err(bad_request)?;
    let id = request
        .id
        .filter(|value| value.starts_with("backup-destination:"))
        .unwrap_or_else(|| format!("backup-destination:{}", Uuid::new_v4()));
    sqlx::query(
        "INSERT INTO backup_destinations
         (id, farm_context_id, label, kind, path, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(farm_context_id, path) DO UPDATE SET
           label = excluded.label, kind = excluded.kind,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
    )
    .bind(&id)
    .bind(&farm)
    .bind(label)
    .bind(request.kind.as_str())
    .bind(destination.root.to_string_lossy().as_ref())
    .bind(&actor.id)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?;
    let row = destination_by_path(&state, &farm, &destination.root).await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn test_destination(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<Json<DestinationView>> {
    let (_actor, farm) = manager_and_farm(&state, &headers).await?;
    Ok(Json(check_destination(&state, &farm, &id).await?))
}

async fn check_destination(state: &AppState, farm: &str, id: &str) -> ApiResult<DestinationView> {
    let row = destination_by_id(state, farm, id).await?;
    let kind = DestinationKind::parse(&row.kind).map_err(bad_request)?;
    let destination = FolderDestination::new(&row.path, kind);
    let checked = destination.and_then(|value| value.test());
    let (status, available, error) = match checked {
        Ok(bytes) if bytes < 64 * 1024 * 1024 => (
            "low-space",
            Some(bytes.min(i64::MAX as u64) as i64),
            Some("Less than 64 MiB is available at this destination.".to_owned()),
        ),
        Ok(bytes) => ("available", Some(bytes.min(i64::MAX as u64) as i64), None),
        Err(message) => ("unavailable", None, Some(message)),
    };
    sqlx::query(
        "UPDATE backup_destinations
         SET status = ?, available_bytes = ?, last_error = ?,
             last_checked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND farm_context_id = ?",
    )
    .bind(status)
    .bind(available)
    .bind(error)
    .bind(id)
    .bind(farm)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?;
    destination_by_id(state, farm, id).await
}

async fn destination_by_id(state: &AppState, farm: &str, id: &str) -> ApiResult<DestinationView> {
    sqlx::query_as::<_, DestinationView>(
        "SELECT id, farm_context_id, label, kind, path, status, available_bytes,
                last_checked_at, last_error, created_at, updated_at
         FROM backup_destinations WHERE id = ? AND farm_context_id = ?",
    )
    .bind(id)
    .bind(farm)
    .fetch_optional(&state.database)
    .await
    .map_err(auth::internal_error)?
    .ok_or_else(|| auth::api_error(StatusCode::NOT_FOUND, "Backup destination was not found."))
}

async fn destination_by_path(
    state: &AppState,
    farm: &str,
    path: &Path,
) -> ApiResult<DestinationView> {
    sqlx::query_as::<_, DestinationView>(
        "SELECT id, farm_context_id, label, kind, path, status, available_bytes,
                last_checked_at, last_error, created_at, updated_at
         FROM backup_destinations WHERE farm_context_id = ? AND path = ?",
    )
    .bind(farm)
    .bind(path.to_string_lossy().as_ref())
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)
}

async fn list_backups(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<BackupRunView>>> {
    let (_actor, farm) = manager_and_farm(&state, &headers).await?;
    let rows = sqlx::query_as::<_, BackupRunRow>(
        "SELECT id, farm_context_id, destination_id, kind, parent_backup_id, status,
                progress_percent, cancellation_requested, archive_path, manifest_json,
                error_code, error_message, created_at, started_at, completed_at
         FROM backup_runs WHERE farm_context_id = ? ORDER BY created_at DESC, id DESC LIMIT 100",
    )
    .bind(farm)
    .fetch_all(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok(Json(rows.into_iter().map(BackupRunView::from).collect()))
}

async fn cancel_backup(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<StatusCode> {
    let (_actor, farm) = manager_and_farm(&state, &headers).await?;
    let affected = sqlx::query(
        "UPDATE backup_runs SET cancellation_requested = 1
         WHERE id = ? AND farm_context_id = ?
           AND status IN ('planned', 'snapshotting', 'encrypting', 'finalizing', 'verifying')",
    )
    .bind(id)
    .bind(farm)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?
    .rows_affected();
    if affected == 0 {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "This backup is not currently cancellable.",
        ));
    }
    Ok(StatusCode::ACCEPTED)
}

async fn create_backup(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CreateBackupRequest>,
) -> ApiResult<(StatusCode, Json<BackupCreated>)> {
    let (actor, farm) = manager_and_farm(&state, &headers).await?;
    validate_passphrase(&request.passphrase).map_err(bad_request)?;
    let destination_row = if let Some(id) = request.destination_id.as_deref() {
        destination_by_id(&state, &farm, id).await?
    } else {
        let path = request.destination_path.as_deref().ok_or_else(|| {
            auth::api_error(
                StatusCode::BAD_REQUEST,
                "Choose a saved backup destination.",
            )
        })?;
        let kind = request.destination_kind.clone().ok_or_else(|| {
            auth::api_error(StatusCode::BAD_REQUEST, "Choose a backup destination kind.")
        })?;
        let destination = FolderDestination::new(path, kind.clone()).map_err(bad_request)?;
        let id = format!("backup-destination:{}", Uuid::new_v4());
        sqlx::query(
            "INSERT OR IGNORE INTO backup_destinations
             (id, farm_context_id, label, kind, path, created_by_user_id)
             VALUES (?, ?, 'Manual destination', ?, ?, ?)",
        )
        .bind(id)
        .bind(&farm)
        .bind(kind.as_str())
        .bind(destination.root.to_string_lossy().as_ref())
        .bind(&actor.id)
        .execute(&state.database)
        .await
        .map_err(auth::internal_error)?;
        destination_by_path(&state, &farm, &destination.root).await?
    };
    let kind = DestinationKind::parse(&destination_row.kind).map_err(bad_request)?;
    let backup_id = request
        .run_id
        .filter(|value| {
            value.starts_with("backup:")
                && value
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b':' | b'-'))
        })
        .unwrap_or_else(|| format!("backup:{}", Uuid::new_v4()));
    sqlx::query(
        "INSERT INTO backup_runs
         (id, farm_context_id, destination_id, kind, status, progress_percent, created_by_user_id, started_at)
         VALUES (?, ?, ?, 'full', 'planned', 0, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
    )
    .bind(&backup_id)
    .bind(&farm)
    .bind(&destination_row.id)
    .bind(&actor.id)
    .execute(&state.database)
    .await
    .map_err(|error| {
        if error.to_string().contains("UNIQUE") {
            auth::api_error(StatusCode::CONFLICT, "This backup run ID already exists.")
        } else {
            auth::internal_error(error)
        }
    })?;
    let checked = check_destination(&state, &farm, &destination_row.id).await?;
    if checked.status != "available" {
        let (status, code) = if checked.status == "low-space" {
            (StatusCode::INSUFFICIENT_STORAGE, "destination-low-space")
        } else {
            (StatusCode::SERVICE_UNAVAILABLE, "destination-unavailable")
        };
        mark_run_failed(&state, &farm, &backup_id, code).await?;
        return Err(auth::api_error(
            status,
            checked.last_error.unwrap_or_else(|| {
                "The saved backup destination is unavailable. Reconnect it and test it again."
                    .to_owned()
            }),
        ));
    }
    update_run_phase(&state, &farm, &backup_id, "snapshotting", 10).await?;
    let destination = FolderDestination {
        root: PathBuf::from(&destination_row.path),
        kind,
    };
    ensure_not_cancelled(&state, &farm, &backup_id).await?;
    let staging_root = PathBuf::from(&state.data_directory).join(".backup-staging");
    fs::create_dir_all(&staging_root).map_err(auth::internal_error)?;
    let snapshot_path = staging_root.join(format!("{}.db", Uuid::new_v4()));
    if let Err(error) = create_sanitized_snapshot(&state, &snapshot_path).await {
        let _ = fs::remove_file(&snapshot_path);
        mark_run_failed(&state, &farm, &backup_id, "snapshot-failed").await?;
        return Err(error);
    }
    update_run_phase(&state, &farm, &backup_id, "encrypting", 40).await?;
    if let Err(error) = ensure_not_cancelled(&state, &farm, &backup_id).await {
        let _ = fs::remove_file(&snapshot_path);
        return Err(error);
    }

    let result = create_encrypted_archive(
        &state,
        &farm,
        &backup_id,
        &snapshot_path,
        &request.passphrase,
        &destination,
        Some(&backup_id),
    )
    .await;
    let _ = fs::remove_file(&snapshot_path);
    let (archive_path, manifest) = match result {
        Ok(value) => value,
        Err(error) => {
            let status: Option<String> =
                sqlx::query_scalar("SELECT status FROM backup_runs WHERE id = ?")
                    .bind(&backup_id)
                    .fetch_optional(&state.database)
                    .await
                    .map_err(auth::internal_error)?;
            if status.as_deref() != Some("cancelled") {
                mark_run_failed(&state, &farm, &backup_id, "backup-failed").await?;
                let _ = check_destination(&state, &farm, &destination_row.id).await;
            }
            return Err(error);
        }
    };
    sqlx::query(
        "UPDATE backup_runs SET status = 'complete', progress_percent = 100,
             archive_path = ?, manifest_json = ?, completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND farm_context_id = ?",
    )
    .bind(archive_path.to_string_lossy().as_ref())
    .bind(serde_json::to_string(&manifest).map_err(auth::internal_error)?)
    .bind(&backup_id)
    .bind(&farm)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok((
        StatusCode::CREATED,
        Json(BackupCreated {
            backup_id,
            archive_path: archive_path.to_string_lossy().into_owned(),
            manifest,
        }),
    ))
}

async fn update_run_phase(
    state: &AppState,
    farm: &str,
    run_id: &str,
    status: &str,
    progress: i64,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE backup_runs SET status = ?, progress_percent = ?
         WHERE id = ? AND farm_context_id = ?",
    )
    .bind(status)
    .bind(progress)
    .bind(run_id)
    .bind(farm)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok(())
}

async fn ensure_not_cancelled(state: &AppState, farm: &str, run_id: &str) -> ApiResult<()> {
    let requested: bool = sqlx::query_scalar(
        "SELECT cancellation_requested FROM backup_runs WHERE id = ? AND farm_context_id = ?",
    )
    .bind(run_id)
    .bind(farm)
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)?;
    if requested {
        sqlx::query(
            "UPDATE backup_runs SET status = 'cancelled', progress_percent = 0,
                 completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ? AND farm_context_id = ?",
        )
        .bind(run_id)
        .bind(farm)
        .execute(&state.database)
        .await
        .map_err(auth::internal_error)?;
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The backup was cancelled before finalization.",
        ));
    }
    Ok(())
}

async fn mark_run_failed(state: &AppState, farm: &str, run_id: &str, code: &str) -> ApiResult<()> {
    let message = match code {
        "destination-unavailable" => "The backup could not start because its saved destination is unavailable. Reconnect it and test it again.",
        "destination-low-space" => "The backup could not start because its destination has too little free space. Free space and test it again.",
        _ => "The backup did not complete and was not finalized.",
    };
    sqlx::query(
        "UPDATE backup_runs SET status = 'failed', error_code = ?,
             error_message = ?,
             completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND farm_context_id = ?",
    )
    .bind(code)
    .bind(message)
    .bind(run_id)
    .bind(farm)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok(())
}

async fn create_encrypted_archive(
    state: &AppState,
    farm: &str,
    backup_id: &str,
    snapshot_path: &Path,
    passphrase: &str,
    destination: &FolderDestination,
    run_id: Option<&str>,
) -> ApiResult<(PathBuf, BackupManifest)> {
    let installation_id: String =
        sqlx::query_scalar("SELECT installation_id FROM active_contexts WHERE farm_context_id = ?")
            .bind(farm)
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let high_watermark: i64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(position), 0) FROM change_journal WHERE farm_context_id = ?",
    )
    .bind(farm)
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)?;
    let mut files = vec![BackupFile {
        path: "data/homestead.db".to_owned(),
        role: "sqlite-database".to_owned(),
        bytes: fs::read(snapshot_path).map_err(auth::internal_error)?,
    }];
    let attachments: Vec<(String,)> = sqlx::query_as(
        "SELECT relative_path FROM attachment_metadata WHERE farm_context_id = ? AND status = 'active' ORDER BY relative_path",
    )
    .bind(farm)
    .fetch_all(&state.database)
    .await
    .map_err(auth::internal_error)?;
    for (relative_path,) in attachments {
        let relative = safe_relative_path(&relative_path).map_err(bad_request)?;
        let source = PathBuf::from(&state.data_directory).join(&relative);
        let bytes = fs::read(&source).map_err(|_| {
            auth::api_error(
                StatusCode::CONFLICT,
                "An active attachment is missing; run diagnostics before backup.",
            )
        })?;
        files.push(BackupFile {
            path: format!(
                "attachments/{}",
                relative.to_string_lossy().replace(char::from(92), "/")
            ),
            role: "attachment".to_owned(),
            bytes,
        });
    }
    let documents: Vec<(String,)> = sqlx::query_as(
        "SELECT DISTINCT b.relative_path FROM document_blobs b JOIN document_versions v ON v.content_hash=b.content_hash JOIN documents d ON d.id=v.document_id WHERE d.farm_context_id=? AND d.status='active' ORDER BY b.relative_path",
    )
    .bind(farm)
    .fetch_all(&state.database)
    .await
    .map_err(auth::internal_error)?;
    for (relative_path,) in documents {
        let relative = safe_relative_path(&relative_path).map_err(bad_request)?;
        let source = PathBuf::from(&state.data_directory).join(&relative);
        let bytes = fs::read(&source).map_err(|_| {
            auth::api_error(
                StatusCode::CONFLICT,
                "An active document original is missing; run diagnostics before backup.",
            )
        })?;
        files.push(BackupFile {
            path: format!(
                "attachments/{}",
                relative.to_string_lossy().replace(char::from(92), "/")
            ),
            role: "document-original".to_owned(),
            bytes,
        });
    }
    let input = ManifestInput {
        backup_id: backup_id.to_owned(),
        kind: BackupKind::Full,
        parent_backup_id: None,
        installation_id,
        farm_context_ids: vec![farm.to_owned()],
        journal: JournalRange {
            from_exclusive: 0,
            to_inclusive: high_watermark,
        },
    };
    let (encrypted, manifest) =
        encrypt_backup(input, files, passphrase).map_err(internal_backup_error)?;
    if let Some(run_id) = run_id {
        ensure_not_cancelled(state, farm, run_id).await?;
        update_run_phase(state, farm, run_id, "finalizing", 75).await?;
    }
    let required = encrypted.len() as u64 + 16 * 1024 * 1024;
    let available = destination
        .test()
        .map_err(|message| auth::api_error(StatusCode::SERVICE_UNAVAILABLE, message))?;
    if !has_space(available, required) {
        return Err(auth::api_error(
            StatusCode::INSUFFICIENT_STORAGE,
            "The destination does not have enough space to finalize this backup.",
        ));
    }
    let archive_path = destination
        .finalize(backup_id, &encrypted)
        .map_err(internal_backup_error)?;
    if let Some(run_id) = run_id {
        update_run_phase(state, farm, run_id, "verifying", 90).await?;
    }
    let verified = fs::read(&archive_path)
        .map_err(auth::internal_error)
        .and_then(|bytes| {
            decrypt_and_verify(&bytes, passphrase).map_err(|_| {
                auth::api_error(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "The finalized backup did not pass verification.",
                )
            })
        });
    if let Err(error) = verified {
        let _ = fs::remove_file(&archive_path);
        return Err(error);
    }
    Ok((archive_path, manifest))
}

async fn create_sanitized_snapshot(state: &AppState, snapshot: &Path) -> ApiResult<()> {
    if snapshot.exists() {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The backup staging path already exists.",
        ));
    }
    let normalized = snapshot.to_string_lossy().replace(char::from(92), "/");
    let normalized = normalized.strip_prefix("//?/").unwrap_or(&normalized);
    let escaped = normalized.replace(char::from(39), "''");
    let mut connection = state
        .database
        .acquire()
        .await
        .map_err(auth::internal_error)?;
    sqlx::query(&format!("VACUUM INTO '{escaped}'"))
        .execute(&mut *connection)
        .await
        .map_err(|error| auth::internal_error(format!("snapshot create failed: {error}")))?;
    sqlx::query(&format!("ATTACH DATABASE '{escaped}' AS backup_snapshot"))
        .execute(&mut *connection)
        .await
        .map_err(|error| auth::internal_error(format!("snapshot open failed: {error}")))?;
    sqlx::query("DELETE FROM backup_snapshot.user_sessions")
        .execute(&mut *connection)
        .await
        .map_err(|error| auth::internal_error(format!("snapshot session purge failed: {error}")))?;
    sqlx::query("DELETE FROM backup_snapshot.owner_recovery_keys")
        .execute(&mut *connection)
        .await
        .map_err(auth::internal_error)?;
    sqlx::query("VACUUM backup_snapshot")
        .execute(&mut *connection)
        .await
        .map_err(|error| auth::internal_error(format!("snapshot compaction failed: {error}")))?;
    sqlx::query("DETACH DATABASE backup_snapshot")
        .execute(&mut *connection)
        .await
        .map_err(|error| auth::internal_error(format!("snapshot close failed: {error}")))?;
    Ok(())
}

pub(crate) async fn create_restore_safety_backup(
    state: &AppState,
    farm: &str,
    actor_id: &str,
    destination_id: &str,
    passphrase: &str,
    restore_id: &str,
) -> ApiResult<PathBuf> {
    validate_passphrase(passphrase).map_err(bad_request)?;
    let row = destination_by_id(state, farm, destination_id).await?;
    let kind = DestinationKind::parse(&row.kind).map_err(bad_request)?;
    let destination = FolderDestination::new(&row.path, kind).map_err(bad_request)?;
    destination
        .test()
        .map_err(|message| auth::api_error(StatusCode::SERVICE_UNAVAILABLE, message))?;
    let backup_id = format!("backup:safety:{}", restore_id.replace(':', "-"));
    let staging_root = PathBuf::from(&state.data_directory).join(".backup-staging");
    fs::create_dir_all(&staging_root).map_err(auth::internal_error)?;
    let snapshot = staging_root.join(format!("{}.db", Uuid::new_v4()));
    create_sanitized_snapshot(state, &snapshot).await?;
    let result = create_encrypted_archive(
        state,
        farm,
        &backup_id,
        &snapshot,
        passphrase,
        &destination,
        None,
    )
    .await;
    let _ = fs::remove_file(&snapshot);
    let (archive, manifest) = result?;
    sqlx::query(
        "INSERT INTO backup_runs
         (id, farm_context_id, destination_id, kind, status, progress_percent,
          archive_path, manifest_json, created_by_user_id, started_at, completed_at)
         VALUES (?, ?, ?, 'full', 'complete', 100, ?, ?, ?,
                 strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
    )
    .bind(&backup_id)
    .bind(farm)
    .bind(destination_id)
    .bind(archive.to_string_lossy().as_ref())
    .bind(serde_json::to_string(&manifest).map_err(auth::internal_error)?)
    .bind(actor_id)
    .execute(&state.database)
    .await
    .map_err(auth::internal_error)?;
    Ok(archive)
}

async fn verify_backup(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<VerifyBackupRequest>,
) -> ApiResult<Json<BackupVerified>> {
    manager_and_farm(&state, &headers).await?;
    validate_passphrase(&request.passphrase).map_err(bad_request)?;
    let path = PathBuf::from(&request.archive_path);
    if !path.is_absolute()
        || path.extension().and_then(|value| value.to_str()) != Some("age")
        || !path.is_file()
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "The archive path must identify an existing .age backup file.",
        ));
    }
    let encrypted = fs::read(path).map_err(auth::internal_error)?;
    let manifest = decrypt_and_verify(&encrypted, &request.passphrase).map_err(|_| {
        auth::api_error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "The backup is corrupted, incomplete, incompatible, or the credential is incorrect.",
        )
    })?;
    Ok(Json(BackupVerified {
        valid: true,
        manifest,
    }))
}

fn encrypt_backup(
    input: ManifestInput,
    mut files: Vec<BackupFile>,
    passphrase: &str,
) -> BackupResult<(Vec<u8>, BackupManifest)> {
    validate_passphrase(passphrase)?;
    files.sort_by(|left, right| left.path.cmp(&right.path));
    let mut seen = HashSet::new();
    let mut entries = Vec::with_capacity(files.len());
    let mut bundle_files = Vec::with_capacity(files.len());
    for file in files {
        validate_bundle_path(&file.path)?;
        if !seen.insert(file.path.clone()) {
            return Err("A backup cannot contain duplicate entry paths.".to_owned());
        }
        entries.push(ManifestEntry {
            path: file.path.clone(),
            sha256: sha256(&file.bytes),
            byte_length: file.bytes.len() as u64,
            role: file.role,
        });
        bundle_files.push(BundleFile {
            path: file.path,
            data_hex: hex::encode(file.bytes),
        });
    }
    if !entries.iter().any(|entry| entry.role == "sqlite-database") {
        return Err("A complete backup requires its SQLite database entry.".to_owned());
    }
    if input.kind == BackupKind::Full && input.parent_backup_id.is_some() {
        return Err("A full backup cannot name a parent backup.".to_owned());
    }
    if input.kind == BackupKind::Incremental && input.parent_backup_id.is_none() {
        return Err("An incremental backup requires a parent backup ID.".to_owned());
    }
    if input.journal.from_exclusive < 0 || input.journal.to_inclusive < input.journal.from_exclusive
    {
        return Err("The backup journal range is invalid.".to_owned());
    }
    let manifest = BackupManifest {
        format: BACKUP_FORMAT.to_owned(),
        format_version: BACKUP_FORMAT_VERSION,
        backup_id: input.backup_id,
        kind: input.kind,
        parent_backup_id: input.parent_backup_id,
        created_at: Utc::now().to_rfc3339(),
        application_version: env!("CARGO_PKG_VERSION").to_owned(),
        data_schema_version: DATA_SCHEMA_VERSION,
        minimum_restore_schema_version: DATA_SCHEMA_VERSION,
        installation_id: input.installation_id,
        farm_context_ids: input.farm_context_ids,
        journal: input.journal,
        encryption: "age/v1 passphrase-scrypt".to_owned(),
        completeness: "complete".to_owned(),
        entries,
        secret_policy: SecretPolicy {
            password_verifiers: "included-inside-encryption".to_owned(),
            session_tokens: "excluded-and-purged".to_owned(),
            provider_credentials: "excluded-reconnect-after-restore".to_owned(),
            plaintext_secrets: "prohibited".to_owned(),
        },
    };
    let plaintext = serde_json::to_vec(&BackupBundle {
        manifest: manifest.clone(),
        files: bundle_files,
    })
    .map_err(|_| "The backup bundle could not be serialized.".to_owned())?;
    let recipient = ScryptRecipient::new(SecretString::from(passphrase.to_owned()));
    let encrypted = age::encrypt(&recipient, &plaintext)
        .map_err(|_| "The backup could not be encrypted.".to_owned())?;
    Ok((encrypted, manifest))
}

fn decrypt_and_verify(encrypted: &[u8], passphrase: &str) -> BackupResult<BackupManifest> {
    validate_passphrase(passphrase)?;
    let identity = ScryptIdentity::new(SecretString::from(passphrase.to_owned()));
    let plaintext =
        age::decrypt(&identity, encrypted).map_err(|_| "Backup decryption failed.".to_owned())?;
    let bundle: BackupBundle = serde_json::from_slice(&plaintext)
        .map_err(|_| "The decrypted backup bundle is invalid.".to_owned())?;
    verify_bundle(bundle)
}

pub(crate) struct RestorePayload {
    pub(crate) manifest: BackupManifest,
    pub(crate) database: Vec<u8>,
    pub(crate) attachments: Vec<(String, Vec<u8>)>,
}

pub(crate) fn read_restore_payload(path: &Path, passphrase: &str) -> BackupResult<RestorePayload> {
    if !path.is_absolute()
        || path.extension().and_then(|value| value.to_str()) != Some("age")
        || !path.is_file()
    {
        return Err("The archive path must identify an existing .age backup file.".to_owned());
    }
    validate_passphrase(passphrase)?;
    let identity = ScryptIdentity::new(SecretString::from(passphrase.to_owned()));
    let encrypted =
        fs::read(path).map_err(|_| "The backup archive could not be read.".to_owned())?;
    let plaintext =
        age::decrypt(&identity, &encrypted).map_err(|_| "Backup decryption failed.".to_owned())?;
    let bundle: BackupBundle = serde_json::from_slice(&plaintext)
        .map_err(|_| "The decrypted backup bundle is invalid.".to_owned())?;
    let manifest = verify_bundle(bundle.clone())?;
    let mut database = None;
    let mut attachments = Vec::new();
    for file in bundle.files {
        let bytes =
            hex::decode(file.data_hex).map_err(|_| "A backup entry is malformed.".to_owned())?;
        if file.path == "data/homestead.db" {
            database = Some(bytes);
        } else if let Some(relative) = file.path.strip_prefix("attachments/") {
            validate_bundle_path(relative)?;
            attachments.push((relative.to_owned(), bytes));
        }
    }
    Ok(RestorePayload {
        manifest,
        database: database.ok_or_else(|| "The backup database is missing.".to_owned())?,
        attachments,
    })
}

fn verify_bundle(bundle: BackupBundle) -> BackupResult<BackupManifest> {
    let manifest = &bundle.manifest;
    if manifest.format != BACKUP_FORMAT
        || manifest.format_version != BACKUP_FORMAT_VERSION
        || manifest.data_schema_version > DATA_SCHEMA_VERSION
        || manifest.minimum_restore_schema_version > DATA_SCHEMA_VERSION
        || manifest.completeness != "complete"
        || manifest.encryption != "age/v1 passphrase-scrypt"
    {
        return Err("The backup manifest is incomplete or incompatible.".to_owned());
    }
    if manifest.kind == BackupKind::Full && manifest.parent_backup_id.is_some()
        || manifest.kind == BackupKind::Incremental && manifest.parent_backup_id.is_none()
    {
        return Err("The backup lineage is invalid.".to_owned());
    }
    if manifest.journal.from_exclusive < 0
        || manifest.journal.to_inclusive < manifest.journal.from_exclusive
    {
        return Err("The backup journal range is invalid.".to_owned());
    }
    if manifest.entries.len() != bundle.files.len()
        || !manifest
            .entries
            .iter()
            .any(|entry| entry.role == "sqlite-database")
    {
        return Err("The backup is incomplete.".to_owned());
    }
    let mut seen = HashSet::new();
    for entry in &manifest.entries {
        validate_bundle_path(&entry.path)?;
        if !seen.insert(entry.path.clone()) {
            return Err("The backup manifest contains duplicate paths.".to_owned());
        }
        let file = bundle
            .files
            .iter()
            .find(|file| file.path == entry.path)
            .ok_or_else(|| "A manifest entry is missing from the bundle.".to_owned())?;
        let bytes =
            hex::decode(&file.data_hex).map_err(|_| "A backup entry is malformed.".to_owned())?;
        if bytes.len() as u64 != entry.byte_length || sha256(&bytes) != entry.sha256 {
            return Err("A backup entry failed integrity validation.".to_owned());
        }
    }
    if bundle
        .files
        .iter()
        .any(|file| !manifest.entries.iter().any(|entry| entry.path == file.path))
    {
        return Err("The bundle contains an unmanifested entry.".to_owned());
    }
    Ok(bundle.manifest)
}

fn validate_passphrase(passphrase: &str) -> BackupResult<()> {
    if passphrase.chars().count() < 12 || passphrase.chars().count() > 1024 {
        return Err("A backup passphrase must contain between 12 and 1024 characters.".to_owned());
    }
    Ok(())
}

fn validate_bundle_path(path: &str) -> BackupResult<()> {
    safe_relative_path(path).map(|_| ())
}

fn safe_relative_path(path: &str) -> BackupResult<PathBuf> {
    let normalized = path.replace(char::from(92), "/");
    let candidate = Path::new(&normalized);
    if candidate.is_absolute()
        || normalized.is_empty()
        || candidate
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
    {
        return Err("Backup entry paths must be normalized relative paths.".to_owned());
    }
    Ok(candidate.to_path_buf())
}

fn sha256(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

fn bad_request(message: String) -> (StatusCode, Json<auth::ErrorResponse>) {
    auth::api_error(StatusCode::BAD_REQUEST, message)
}

fn internal_backup_error(message: String) -> (StatusCode, Json<auth::ErrorResponse>) {
    tracing::error!(error = %message, "backup operation failed");
    auth::api_error(
        StatusCode::INTERNAL_SERVER_ERROR,
        "The backup operation could not be completed safely.",
    )
}

fn has_space(available: u64, required: u64) -> bool {
    available >= required
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    use tempfile::TempDir;

    fn input(kind: BackupKind, parent_backup_id: Option<&str>) -> ManifestInput {
        ManifestInput {
            backup_id: "backup:test".to_owned(),
            kind,
            parent_backup_id: parent_backup_id.map(str::to_owned),
            installation_id: "installation:test".to_owned(),
            farm_context_ids: vec!["farm:test".to_owned()],
            journal: JournalRange {
                from_exclusive: 0,
                to_inclusive: 42,
            },
        }
    }

    fn files() -> Vec<BackupFile> {
        vec![
            BackupFile {
                path: "data/homestead.db".to_owned(),
                role: "sqlite-database".to_owned(),
                bytes: b"sqlite fixture".to_vec(),
            },
            BackupFile {
                path: "attachments/note.txt".to_owned(),
                role: "attachment".to_owned(),
                bytes: b"attachment fixture".to_vec(),
            },
        ]
    }

    #[test]
    fn encrypted_backup_round_trips_and_exposes_no_plaintext() {
        let passphrase = "correct horse battery staple";
        let (encrypted, expected) =
            encrypt_backup(input(BackupKind::Full, None), files(), passphrase)
                .expect("backup should encrypt");
        assert!(!encrypted
            .windows("sqlite fixture".len())
            .any(|window| window == b"sqlite fixture"));
        let verified = decrypt_and_verify(&encrypted, passphrase).expect("backup should verify");
        assert_eq!(verified, expected);
        assert_eq!(verified.secret_policy.session_tokens, "excluded-and-purged");
    }

    #[test]
    fn incorrect_credentials_and_corruption_are_rejected() {
        let (encrypted, _) = encrypt_backup(
            input(BackupKind::Full, None),
            files(),
            "correct horse battery staple",
        )
        .expect("backup should encrypt");
        assert!(decrypt_and_verify(&encrypted, "incorrect credential phrase").is_err());
        let mut corrupted = encrypted;
        let middle = corrupted.len() / 2;
        corrupted[middle] ^= 0x40;
        assert!(decrypt_and_verify(&corrupted, "correct horse battery staple").is_err());
    }

    #[test]
    fn incomplete_and_invalid_lineage_bundles_are_rejected() {
        assert!(encrypt_backup(
            input(BackupKind::Incremental, None),
            files(),
            "correct horse battery staple",
        )
        .is_err());
        let (encrypted, _) = encrypt_backup(
            input(BackupKind::Incremental, Some("backup:parent")),
            files(),
            "correct horse battery staple",
        )
        .expect("valid incremental relationship should encrypt");
        assert!(decrypt_and_verify(&encrypted, "correct horse battery staple").is_ok());
        assert!(encrypt_backup(
            input(BackupKind::Full, None),
            vec![BackupFile {
                path: "attachments/only.txt".to_owned(),
                role: "attachment".to_owned(),
                bytes: vec![1],
            }],
            "correct horse battery staple",
        )
        .is_err());
    }

    #[test]
    fn folder_destination_finalizes_without_leaving_partial_files() {
        let directory = TempDir::new().expect("temporary destination should open");
        let destination = FolderDestination::new(directory.path(), DestinationKind::MountedNas)
            .expect("test destination should be valid");
        assert_eq!(
            destination.capabilities(),
            DestinationCapabilities {
                folder_semantics: true,
                atomic_finalize: true,
                removable: false,
                network_mounted: true,
                externally_synchronized: false,
            }
        );
        let final_path = destination
            .finalize("backup-test", b"encrypted")
            .expect("backup should finalize");
        assert_eq!(
            fs::read(final_path).expect("backup should read"),
            b"encrypted"
        );
        assert!(fs::read_dir(directory.path())
            .expect("destination should list")
            .all(|entry| !entry
                .expect("entry should read")
                .file_name()
                .to_string_lossy()
                .ends_with(".partial")));
    }

    #[test]
    fn destination_probe_reports_unavailable_paths_and_space_boundaries() {
        let directory = TempDir::new().expect("temporary destination should open");
        let missing = directory.path().join("not-mounted");
        assert!(FolderDestination::new(&missing, DestinationKind::RemovableDrive).is_err());
        assert!(!has_space(63 * 1024 * 1024, 64 * 1024 * 1024));
        assert!(has_space(64 * 1024 * 1024, 64 * 1024 * 1024));
    }

    #[test]
    fn lost_destination_recovers_without_overwriting_the_only_good_copy() {
        let directory = TempDir::new().expect("temporary destination root should open");
        let destination_path = directory.path().join("destination");
        let offline_path = directory.path().join("destination-offline");
        fs::create_dir(&destination_path).expect("destination should be created");
        let destination = FolderDestination::new(&destination_path, DestinationKind::Folder)
            .expect("destination should be valid");
        let archive = destination
            .finalize("backup-disaster-drill", b"only-good-encrypted-copy")
            .expect("good archive should finalize");
        let archive_name = archive
            .file_name()
            .expect("archive should have a name")
            .to_owned();

        fs::rename(&destination_path, &offline_path)
            .expect("destination should become unavailable");
        assert!(destination.test().is_err());
        assert_eq!(
            fs::read(offline_path.join(&archive_name)).expect("offline archive should survive"),
            b"only-good-encrypted-copy"
        );

        fs::create_dir(&destination_path).expect("empty replacement mount should appear");
        assert!(destination.test().is_ok());
        assert!(!destination_path.join(&archive_name).exists());
        fs::remove_dir(&destination_path).expect("replacement mount should detach");
        fs::rename(&offline_path, &destination_path).expect("original destination should return");
        assert!(destination.test().is_ok());
        assert_eq!(
            fs::read(destination_path.join(&archive_name))
                .expect("restored destination archive should survive"),
            b"only-good-encrypted-copy"
        );
    }

    #[test]
    fn unsafe_entry_paths_are_rejected() {
        for path in ["../secret", "/absolute", "nested\\..\\secret", ""] {
            assert!(validate_bundle_path(path).is_err(), "{path} should fail");
        }
    }

    #[tokio::test]
    async fn sqlite_snapshot_purges_sessions_and_creates_a_verifiable_archive() {
        let _ = tracing_subscriber::fmt().with_test_writer().try_init();
        let directory = TempDir::new().expect("temporary data directory should open");
        let source_database = directory.path().join("source.db");
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(&source_database)
                    .create_if_missing(true),
            )
            .await
            .expect("file database should open");
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .expect("schema migrations should apply");
        sqlx::query(
            "INSERT INTO users (id, username, display_name, role, password_hash)
             VALUES ('user:backup', 'backup', 'Backup Owner', 'owner', 'verifier')",
        )
        .execute(&database)
        .await
        .expect("backup owner should insert");
        sqlx::query(
            "INSERT INTO user_sessions (token_hash, user_id, expires_at)
             VALUES ('secret-session-token-hash', 'user:backup', '2099-01-01T00:00:00Z')",
        )
        .execute(&database)
        .await
        .expect("session fixture should insert");
        sqlx::query("INSERT INTO owner_recovery_keys(user_id,key_hash) VALUES('user:backup','synthetic-recovery-verifier')")
            .execute(&database).await.unwrap();
        let state = AppState {
            database,
            client: reqwest::Client::new(),
            data_directory: directory.path().to_string_lossy().into_owned(),
            bootstrap_token: None,
        };
        let snapshot = directory.path().join("snapshot.db");
        create_sanitized_snapshot(&state, &snapshot)
            .await
            .expect("consistent snapshot should be created");
        let snapshot_database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(&snapshot)
                    .create_if_missing(false),
            )
            .await
            .expect("snapshot should open");
        let users: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
            .fetch_one(&snapshot_database)
            .await
            .expect("snapshot users should be queryable");
        let sessions: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM user_sessions")
            .fetch_one(&snapshot_database)
            .await
            .expect("snapshot sessions should be queryable");
        let recovery_keys: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM owner_recovery_keys")
            .fetch_one(&snapshot_database)
            .await
            .unwrap();
        assert_eq!(recovery_keys, 0);
        let live_keys: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM owner_recovery_keys")
            .fetch_one(&state.database)
            .await
            .unwrap();
        assert_eq!(live_keys, 1);
        snapshot_database.close().await;
        assert_eq!((users, sessions), (1, 0));

        let farm: String =
            sqlx::query_scalar("SELECT farm_context_id FROM active_contexts LIMIT 1")
                .fetch_one(&state.database)
                .await
                .expect("active farm should exist");
        let destination = FolderDestination::new(directory.path(), DestinationKind::Folder)
            .expect("destination should be valid");
        let passphrase = "correct horse battery staple";
        let (archive, expected) = create_encrypted_archive(
            &state,
            &farm,
            "backup-integration",
            &snapshot,
            passphrase,
            &destination,
            None,
        )
        .await
        .expect("archive should be created");
        let verified =
            decrypt_and_verify(&fs::read(archive).expect("archive should read"), passphrase)
                .expect("archive should verify");
        assert_eq!(verified, expected);

        sqlx::query(
            "INSERT INTO backup_destinations
             (id, farm_context_id, label, kind, path, status)
             VALUES ('backup-destination:test', ?, 'Test', 'folder', ?, 'available')",
        )
        .bind(&farm)
        .bind(directory.path().to_string_lossy().as_ref())
        .execute(&state.database)
        .await
        .expect("destination history fixture should insert");
        let safety = create_restore_safety_backup(
            &state,
            &farm,
            "user:backup",
            "backup-destination:test",
            passphrase,
            "restore:test",
        )
        .await
        .expect("restore safety backup should be created");
        decrypt_and_verify(
            &fs::read(safety).expect("safety archive should read"),
            passphrase,
        )
        .expect("safety archive should verify");
        let safety_status: String = sqlx::query_scalar(
            "SELECT status FROM backup_runs WHERE id='backup:safety:restore-test'",
        )
        .fetch_one(&state.database)
        .await
        .expect("safety history should persist");
        assert_eq!(safety_status, "complete");
        sqlx::query(
            "INSERT INTO backup_runs
             (id, farm_context_id, destination_id, status, cancellation_requested)
             VALUES ('backup:cancel', ?, 'backup-destination:test', 'encrypting', 1)",
        )
        .bind(&farm)
        .execute(&state.database)
        .await
        .expect("cancel fixture should insert");
        assert!(ensure_not_cancelled(&state, &farm, "backup:cancel")
            .await
            .is_err());
        let cancelled: String =
            sqlx::query_scalar("SELECT status FROM backup_runs WHERE id = 'backup:cancel'")
                .fetch_one(&state.database)
                .await
                .expect("cancelled status should be queryable");
        assert_eq!(cancelled, "cancelled");

        sqlx::query(
            "INSERT INTO backup_runs (id, farm_context_id, destination_id, status)
             VALUES ('backup:interrupted', ?, 'backup-destination:test', 'snapshotting')",
        )
        .bind(&farm)
        .execute(&state.database)
        .await
        .expect("interruption fixture should insert");
        assert_eq!(
            recover_interrupted(&state.database)
                .await
                .expect("recovery should succeed"),
            1
        );
        let interrupted: String =
            sqlx::query_scalar("SELECT status FROM backup_runs WHERE id = 'backup:interrupted'")
                .fetch_one(&state.database)
                .await
                .expect("interrupted status should be queryable");
        assert_eq!(interrupted, "interrupted");
    }
}
