use crate::{auth, context, AppState};
use age::{
    scrypt::{Identity as ScryptIdentity, Recipient as ScryptRecipient},
    secrecy::SecretString,
};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::post,
    Json, Router,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs::{self, OpenOptions},
    io::Write,
    path::{Component, Path, PathBuf},
};
use uuid::Uuid;

const BACKUP_FORMAT: &str = "homestead-backup";
const BACKUP_FORMAT_VERSION: u32 = 1;
const DATA_SCHEMA_VERSION: i64 = 5;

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
struct BackupManifest {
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
    destination_path: String,
    destination_kind: DestinationKind,
    passphrase: String,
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

    fn finalize(&self, backup_id: &str, encrypted: &[u8]) -> BackupResult<PathBuf> {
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
        .route("/api/backups", post(create_backup))
        .route("/api/backups/verify", post(verify_backup))
}

async fn manager_and_farm(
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

async fn create_backup(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CreateBackupRequest>,
) -> ApiResult<(StatusCode, Json<BackupCreated>)> {
    let (_actor, farm) = manager_and_farm(&state, &headers).await?;
    validate_passphrase(&request.passphrase).map_err(bad_request)?;
    let destination = FolderDestination::new(&request.destination_path, request.destination_kind)
        .map_err(bad_request)?;
    if !destination.capabilities().atomic_finalize {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "The destination cannot finalize a backup atomically.",
        ));
    }
    let backup_id = format!("backup:{}", Uuid::new_v4());
    let staging_root = PathBuf::from(&state.data_directory).join(".backup-staging");
    fs::create_dir_all(&staging_root).map_err(auth::internal_error)?;
    let snapshot_path = staging_root.join(format!("{}.db", Uuid::new_v4()));
    if let Err(error) = create_sanitized_snapshot(&state, &snapshot_path).await {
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
    )
    .await;
    let _ = fs::remove_file(&snapshot_path);
    let (archive_path, manifest) = result?;
    Ok((
        StatusCode::CREATED,
        Json(BackupCreated {
            backup_id,
            archive_path: archive_path.to_string_lossy().into_owned(),
            manifest,
        }),
    ))
}

async fn create_encrypted_archive(
    state: &AppState,
    farm: &str,
    backup_id: &str,
    snapshot_path: &Path,
    passphrase: &str,
    destination: &FolderDestination,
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
    let archive_path = destination
        .finalize(backup_id, &encrypted)
        .map_err(internal_backup_error)?;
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
        let state = AppState {
            database,
            client: reqwest::Client::new(),
            data_directory: directory.path().to_string_lossy().into_owned(),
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
        )
        .await
        .expect("archive should be created");
        let verified =
            decrypt_and_verify(&fs::read(archive).expect("archive should read"), passphrase)
                .expect("archive should verify");
        assert_eq!(verified, expected);
    }
}
