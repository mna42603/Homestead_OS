use crate::{auth, backup, AppState};
use axum::{
    extract::{Path as AxumPath, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Datelike, Duration, NaiveDateTime, NaiveTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};
use uuid::Uuid;
type ApiResult<T> = auth::ApiResult<T>;

#[derive(Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupPolicy {
    id: String,
    farm_context_id: String,
    destination_id: String,
    label: String,
    cadence: String,
    local_time: String,
    weekday: Option<i64>,
    timezone_offset_minutes: i64,
    keep_last: i64,
    tiered_retention: bool,
    enabled: bool,
    last_evaluated_at: Option<String>,
    last_due_at: Option<String>,
    last_completed_at: Option<String>,
    created_at: String,
    updated_at: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavePolicyRequest {
    id: Option<String>,
    destination_id: String,
    label: String,
    cadence: String,
    local_time: String,
    weekday: Option<i64>,
    timezone_offset_minutes: i64,
    keep_last: i64,
    tiered_retention: bool,
    enabled: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PolicyEvaluation {
    policy_id: String,
    label: String,
    destination_id: String,
    due_at: Option<String>,
    due: bool,
    missed: bool,
    destination_status: String,
    execution_capability: &'static str,
}
#[derive(Clone, FromRow)]
struct RetentionRun {
    id: String,
    archive_path: String,
    completed_at: String,
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RetentionPlan {
    operation_id: String,
    policy_id: String,
    destination_id: String,
    keep: Vec<String>,
    prune: Vec<String>,
    reclaim_bytes: u64,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RetentionPreviewRequest {
    policy_id: String,
}
#[derive(Deserialize)]
struct ExecuteRequest {
    confirmation: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RetentionResult {
    operation_id: String,
    pruned: i64,
    missing: i64,
    reclaimed_bytes: u64,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HealthReport {
    generated_at: String,
    status: &'static str,
    database_integrity: String,
    foreign_key_violations: i64,
    schema_version: i64,
    destinations_unavailable: i64,
    destinations_low_space: i64,
    missed_schedules: i64,
    missing_attachments: i64,
    orphan_attachment_metadata: i64,
    orphan_attachment_files: i64,
    incomplete_writes: i64,
    active_incomplete_runs: i64,
    storage: StorageUsage,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StorageUsage {
    database_bytes: u64,
    attachments_bytes: u64,
    backups_bytes: u64,
    cache_bytes: u64,
    logs_bytes: u64,
    staging_bytes: u64,
    other_bytes: u64,
    total_bytes: u64,
}
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct RepairAction {
    kind: String,
    target: String,
    bytes: u64,
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepairPlan {
    operation_id: String,
    actions: Vec<RepairAction>,
    reclaim_bytes: u64,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RepairResult {
    operation_id: String,
    attachment_records_marked_missing: i64,
    incomplete_files_removed: i64,
    cache_log_files_removed: i64,
    reclaimed_bytes: u64,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SupportBundleRequest {
    categories: Vec<String>,
    support_case_id: Option<String>,
    reproduction_steps: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SupportBundle {
    format: &'static str,
    generated_at: String,
    application_version: &'static str,
    platform: &'static str,
    installation_fingerprint: String,
    health: HealthReport,
    open_diagnostic_codes: Vec<(String, i64)>,
    recent_backup_states: Vec<(String, i64)>,
    included_categories: Vec<String>,
    support_case_id: Option<String>,
    reproduction_steps: Option<String>,
    privacy: &'static str,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/backup-policies", get(list_policies).post(save_policy))
        .route("/api/backup-policies/evaluate", post(evaluate_policies))
        .route("/api/backup-retention/preview", post(preview_retention))
        .route("/api/backup-retention/{id}/apply", post(apply_retention))
        .route("/api/backup-health", get(health))
        .route("/api/backup-repair/preview", post(preview_repair))
        .route("/api/backup-repair/{id}/apply", post(apply_repair))
        .route("/api/backup-support-bundle", post(support_bundle))
}

async fn list_policies(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<BackupPolicy>>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    Ok(Json(policy_rows(&state, &farm).await?))
}
async fn policy_rows(state: &AppState, farm: &str) -> ApiResult<Vec<BackupPolicy>> {
    sqlx::query_as("SELECT id,farm_context_id,destination_id,label,cadence,local_time,weekday,timezone_offset_minutes,keep_last,tiered_retention,enabled,last_evaluated_at,last_due_at,last_completed_at,created_at,updated_at FROM backup_policies WHERE farm_context_id=? ORDER BY label,id").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)
}
async fn policy_by_id(state: &AppState, farm: &str, id: &str) -> ApiResult<BackupPolicy> {
    policy_rows(state, farm)
        .await?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| auth::api_error(StatusCode::NOT_FOUND, "Backup policy not found."))
}

async fn save_policy(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(r): Json<SavePolicyRequest>,
) -> ApiResult<(StatusCode, Json<BackupPolicy>)> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    validate_policy(&r)?;
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM backup_destinations WHERE id=? AND farm_context_id=?)",
    )
    .bind(&r.destination_id)
    .bind(&farm)
    .fetch_one(&state.database)
    .await
    .map_err(auth::internal_error)?;
    if !exists {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Choose a destination owned by the active farm.",
        ));
    }
    let id =
        r.id.filter(|v| v.starts_with("backup-policy:"))
            .unwrap_or_else(|| format!("backup-policy:{}", Uuid::new_v4()));
    sqlx::query("INSERT INTO backup_policies(id,farm_context_id,destination_id,label,cadence,local_time,weekday,timezone_offset_minutes,keep_last,tiered_retention,enabled,created_by_user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET destination_id=excluded.destination_id,label=excluded.label,cadence=excluded.cadence,local_time=excluded.local_time,weekday=excluded.weekday,timezone_offset_minutes=excluded.timezone_offset_minutes,keep_last=excluded.keep_last,tiered_retention=excluded.tiered_retention,enabled=excluded.enabled,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE backup_policies.farm_context_id=excluded.farm_context_id")
  .bind(&id).bind(&farm).bind(&r.destination_id).bind(r.label.trim()).bind(&r.cadence).bind(&r.local_time).bind(r.weekday).bind(r.timezone_offset_minutes).bind(r.keep_last).bind(r.tiered_retention).bind(r.enabled).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok((
        StatusCode::CREATED,
        Json(policy_by_id(&state, &farm, &id).await?),
    ))
}

async fn evaluate_policies(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<PolicyEvaluation>>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    let now = Utc::now();
    let mut out = Vec::new();
    for p in policy_rows(&state, &farm)
        .await?
        .into_iter()
        .filter(|p| p.enabled)
    {
        let last:Option<String>=sqlx::query_scalar("SELECT MAX(completed_at) FROM backup_runs WHERE farm_context_id=? AND destination_id=? AND status='complete' AND retention_state='retained'").bind(&farm).bind(&p.destination_id).fetch_one(&state.database).await.map_err(auth::internal_error)?;
        let due_at = latest_due(&p, now, false);
        let completed = last.as_deref().and_then(parse_stamp);
        let due = due_at.is_some_and(|d| completed.is_none_or(|c| c < d));
        let missed = due_at.is_some_and(|d| due && now - d > Duration::hours(6));
        let status: String = sqlx::query_scalar(
            "SELECT status FROM backup_destinations WHERE id=? AND farm_context_id=?",
        )
        .bind(&p.destination_id)
        .bind(&farm)
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
        sqlx::query("UPDATE backup_policies SET last_evaluated_at=?,last_due_at=?,last_completed_at=? WHERE id=?").bind(now.to_rfc3339()).bind(due_at.map(|d|d.to_rfc3339())).bind(&last).bind(&p.id).execute(&state.database).await.map_err(auth::internal_error)?;
        if missed {
            record_diagnostic(&state, &farm, "backup-schedule-missed", &p.id).await?
        }
        out.push(PolicyEvaluation {
            policy_id: p.id,
            label: p.label,
            destination_id: p.destination_id,
            due_at: due_at.map(|d| d.to_rfc3339()),
            due,
            missed,
            destination_status: status,
            execution_capability: "foreground-manual-until-desktop-background-service",
        });
    }
    Ok(Json(out))
}

async fn preview_retention(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(r): Json<RetentionPreviewRequest>,
) -> ApiResult<(StatusCode, Json<RetentionPlan>)> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    let p = policy_by_id(&state, &farm, &r.policy_id).await?;
    let runs:Vec<RetentionRun>=sqlx::query_as("SELECT id,archive_path,completed_at FROM backup_runs WHERE farm_context_id=? AND destination_id=? AND status='complete' AND retention_state='retained' AND archive_path IS NOT NULL AND id NOT LIKE 'backup:safety:%' ORDER BY completed_at DESC,id DESC").bind(&farm).bind(&p.destination_id).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let (keep, prune) = retention_partition(&runs, p.keep_last as usize, p.tiered_retention);
    let reclaim_bytes = prune
        .iter()
        .filter_map(|id| runs.iter().find(|x| &x.id == id))
        .filter_map(|x| fs::metadata(&x.archive_path).ok().map(|m| m.len()))
        .sum();
    let plan = RetentionPlan {
        operation_id: format!("maintenance:{}", Uuid::new_v4()),
        policy_id: p.id,
        destination_id: p.destination_id,
        keep,
        prune,
        reclaim_bytes,
    };
    insert_maintenance(
        &state,
        &farm,
        &actor.id,
        "retention",
        &plan.operation_id,
        &plan,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(plan)))
}

async fn apply_retention(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(r): Json<ExecuteRequest>,
) -> ApiResult<Json<RetentionResult>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    if r.confirmation != format!("PRUNE {id}") {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "Retention confirmation is invalid.",
        ));
    }
    let plan: RetentionPlan = maintenance_plan(&state, &farm, &id, "retention").await?;
    let root = PathBuf::from(
        sqlx::query_scalar::<_, String>(
            "SELECT path FROM backup_destinations WHERE id=? AND farm_context_id=?",
        )
        .bind(&plan.destination_id)
        .bind(&farm)
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?,
    );
    let (mut pruned, mut missing, mut reclaimed) = (0, 0, 0);
    for run_id in &plan.prune {
        let path:Option<String>=sqlx::query_scalar("SELECT archive_path FROM backup_runs WHERE id=? AND farm_context_id=? AND retention_state='retained' AND id NOT LIKE 'backup:safety:%'").bind(run_id).bind(&farm).fetch_optional(&state.database).await.map_err(auth::internal_error)?.flatten();
        let Some(path) = path else { continue };
        let archive = PathBuf::from(&path);
        if archive.parent() != Some(root.as_path())
            || archive.extension().and_then(|v| v.to_str()) != Some("age")
        {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "A retention target moved outside its saved destination.",
            ));
        }
        match fs::metadata(&archive) {
            Ok(m) => {
                fs::remove_file(&archive).map_err(auth::internal_error)?;
                reclaimed += m.len();
                pruned += 1;
                sqlx::query("UPDATE backup_runs SET retention_state='pruned',archive_path=NULL,pruned_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").bind(run_id).execute(&state.database).await.map_err(auth::internal_error)?;
            }
            Err(_) => {
                missing += 1;
                sqlx::query("UPDATE backup_runs SET retention_state='missing' WHERE id=?")
                    .bind(run_id)
                    .execute(&state.database)
                    .await
                    .map_err(auth::internal_error)?;
            }
        }
    }
    let result = RetentionResult {
        operation_id: id.clone(),
        pruned,
        missing,
        reclaimed_bytes: reclaimed,
    };
    complete_maintenance(&state, &id, &result).await?;
    Ok(Json(result))
}

fn validate_policy(r: &SavePolicyRequest) -> ApiResult<()> {
    if r.label.trim().is_empty()
        || r.label.chars().count() > 80
        || !matches!(
            r.cadence.as_str(),
            "manual" | "daily" | "weekly" | "on-exit"
        )
        || NaiveTime::parse_from_str(&r.local_time, "%H:%M").is_err()
        || r.timezone_offset_minutes.abs() > 840
        || !(1..=100).contains(&r.keep_last)
        || (r.cadence == "weekly" && !matches!(r.weekday, Some(1..=7)))
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "The backup policy is invalid.",
        ));
    }
    Ok(())
}
fn latest_due(p: &BackupPolicy, now: DateTime<Utc>, on_exit: bool) -> Option<DateTime<Utc>> {
    if !p.enabled || p.cadence == "manual" {
        return None;
    }
    if p.cadence == "on-exit" {
        return on_exit.then_some(now);
    }
    let time = NaiveTime::parse_from_str(&p.local_time, "%H:%M").ok()?;
    let offset = Duration::minutes(p.timezone_offset_minutes);
    let local = now.naive_utc() + offset;
    let mut date = local.date();
    if p.cadence == "weekly" {
        let wanted = p.weekday? as u32;
        date -= Duration::days(((local.weekday().number_from_monday() + 7 - wanted) % 7) as i64)
    }
    let mut slot = NaiveDateTime::new(date, time);
    if slot > local {
        slot -= if p.cadence == "weekly" {
            Duration::weeks(1)
        } else {
            Duration::days(1)
        }
    }
    Some(Utc.from_utc_datetime(&(slot - offset)))
}
fn retention_partition(
    runs: &[RetentionRun],
    last: usize,
    tiered: bool,
) -> (Vec<String>, Vec<String>) {
    let mut keep: HashSet<String> = runs.iter().take(last).map(|r| r.id.clone()).collect();
    if tiered {
        let now = runs
            .first()
            .and_then(|r| parse_stamp(&r.completed_at))
            .unwrap_or_else(Utc::now);
        let (mut weeks, mut months) = (HashSet::new(), HashSet::new());
        for r in runs.iter().skip(last) {
            let Some(s) = parse_stamp(&r.completed_at) else {
                continue;
            };
            let age = now - s;
            if age <= Duration::weeks(8) {
                if weeks.insert((s.iso_week().year(), s.iso_week().week())) {
                    keep.insert(r.id.clone());
                }
            } else if age <= Duration::days(366) && months.insert((s.year(), s.month())) {
                keep.insert(r.id.clone());
            }
        }
    }
    runs.iter()
        .map(|r| r.id.clone())
        .partition(|id| keep.contains(id))
}
fn parse_stamp(v: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(v)
        .ok()
        .map(|s| s.with_timezone(&Utc))
}

async fn health(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<HealthReport>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    Ok(Json(build_health(&state, &farm).await?))
}
async fn build_health(state: &AppState, farm: &str) -> ApiResult<HealthReport> {
    let integrity: String = sqlx::query_scalar("PRAGMA quick_check")
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
    let foreign: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pragma_foreign_key_check")
        .fetch_one(&state.database)
        .await
        .map_err(auth::internal_error)?;
    let missing = missing_attachment_ids(state, farm).await?;
    let orphan_metadata:i64=sqlx::query_scalar("SELECT COUNT(*) FROM attachment_metadata a LEFT JOIN data_records r ON r.id=a.record_id AND r.farm_context_id=a.farm_context_id WHERE a.farm_context_id=? AND r.id IS NULL").bind(farm).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let known: HashSet<String> = sqlx::query_scalar(
        "SELECT replace(relative_path,'\\','/') FROM attachment_metadata WHERE farm_context_id=?",
    )
    .bind(farm)
    .fetch_all(&state.database)
    .await
    .map_err(auth::internal_error)?
    .into_iter()
    .collect();
    let orphan_files = collect_files(&PathBuf::from(&state.data_directory).join("attachments"))
        .into_iter()
        .filter(|p| {
            p.strip_prefix(&state.data_directory)
                .ok()
                .map(|r| !known.contains(&r.to_string_lossy().replace('\\', "/")))
                .unwrap_or(false)
        })
        .count() as i64;
    let incomplete_writes = incomplete_files(state, farm).await?.len() as i64;
    let active:i64=sqlx::query_scalar("SELECT COUNT(*) FROM backup_runs WHERE farm_context_id=? AND status IN('planned','snapshotting','encrypting','finalizing','verifying')").bind(farm).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    let destinations: Vec<(String, String)> =
        sqlx::query_as("SELECT status,path FROM backup_destinations WHERE farm_context_id=?")
            .bind(farm)
            .fetch_all(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let unavailable = destinations
        .iter()
        .filter(|d| {
            let path = Path::new(&d.1);
            !path.is_dir() || fs4::available_space(path).is_err()
        })
        .count() as i64;
    let low = destinations
        .iter()
        .filter(|d| {
            fs4::available_space(Path::new(&d.1)).is_ok_and(|bytes| bytes < 64 * 1024 * 1024)
        })
        .count() as i64;
    let now = Utc::now();
    let missed = policy_rows(state, farm)
        .await?
        .iter()
        .filter(|p| p.enabled)
        .filter(|p| {
            latest_due(p, now, false).is_some_and(|due| {
                p.last_completed_at
                    .as_deref()
                    .and_then(parse_stamp)
                    .is_none_or(|last| last < due)
                    && now - due > Duration::hours(6)
            })
        })
        .count() as i64;
    let storage = storage_usage(state, &destinations);
    let degraded = integrity != "ok"
        || foreign > 0
        || !missing.is_empty()
        || orphan_metadata > 0
        || orphan_files > 0
        || incomplete_writes > 0
        || active > 0
        || unavailable > 0
        || low > 0
        || missed > 0;
    Ok(HealthReport {
        generated_at: now.to_rfc3339(),
        status: if degraded { "degraded" } else { "ok" },
        database_integrity: integrity,
        foreign_key_violations: foreign,
        schema_version: 5,
        destinations_unavailable: unavailable,
        destinations_low_space: low,
        missed_schedules: missed,
        missing_attachments: missing.len() as i64,
        orphan_attachment_metadata: orphan_metadata,
        orphan_attachment_files: orphan_files,
        incomplete_writes,
        active_incomplete_runs: active,
        storage,
    })
}

async fn preview_repair(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<(StatusCode, Json<RepairPlan>)> {
    let (actor, farm) = backup::manager_and_farm(&state, &headers).await?;
    let mut actions = Vec::new();
    for id in missing_attachment_ids(&state, &farm).await? {
        actions.push(RepairAction {
            kind: "mark-attachment-missing".into(),
            target: id,
            bytes: 0,
        })
    }
    actions.extend(
        incomplete_files(&state, &farm)
            .await?
            .into_iter()
            .filter(|action| action.kind == "remove-incomplete"),
    );
    for folder in ["cache", "logs"] {
        for path in collect_files(&PathBuf::from(&state.data_directory).join(folder)) {
            if let Ok(rel) = path.strip_prefix(&state.data_directory) {
                actions.push(RepairAction {
                    kind: "remove-cache-log".into(),
                    target: rel.to_string_lossy().replace('\\', "/"),
                    bytes: fs::metadata(path).map(|m| m.len()).unwrap_or(0),
                })
            }
        }
    }
    actions.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.target.cmp(&b.target)));
    let plan = RepairPlan {
        operation_id: format!("maintenance:{}", Uuid::new_v4()),
        reclaim_bytes: actions.iter().map(|a| a.bytes).sum(),
        actions,
    };
    insert_maintenance(
        &state,
        &farm,
        &actor.id,
        "repair",
        &plan.operation_id,
        &plan,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(plan)))
}
async fn apply_repair(
    State(state): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
    Json(r): Json<ExecuteRequest>,
) -> ApiResult<Json<RepairResult>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    if r.confirmation != format!("REPAIR {id}") {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "Repair confirmation is invalid.",
        ));
    }
    let plan: RepairPlan = maintenance_plan(&state, &farm, &id, "repair").await?;
    let missing: HashSet<String> = missing_attachment_ids(&state, &farm)
        .await?
        .into_iter()
        .collect();
    let incomplete: HashMap<String, RepairAction> = incomplete_files(&state, &farm)
        .await?
        .into_iter()
        .map(|a| (a.target.clone(), a))
        .collect();
    let (mut marked, mut partials, mut cache, mut reclaimed) = (0, 0, 0, 0);
    for a in plan.actions {
        match a.kind.as_str(){
  "mark-attachment-missing" if missing.contains(&a.target)=>{marked+=sqlx::query("UPDATE attachment_metadata SET status='missing' WHERE id=? AND farm_context_id=? AND status='active'").bind(&a.target).bind(&farm).execute(&state.database).await.map_err(auth::internal_error)?.rows_affected()as i64},
  "remove-incomplete" if incomplete.contains_key(&a.target)=>{let p=safe_data_relative(&state,&a.target,&[".backup-staging",".restore-staging"])?;if p.is_file(){reclaimed+=file_remove(&p)?;partials+=1}},
  "remove-cache-log" if a.target.starts_with("cache/")||a.target.starts_with("logs/")=>{let p=safe_data_relative(&state,&a.target,&["cache","logs"])?;if p.is_file(){reclaimed+=file_remove(&p)?;cache+=1}},_=>{}}
    }
    let result = RepairResult {
        operation_id: id.clone(),
        attachment_records_marked_missing: marked,
        incomplete_files_removed: partials,
        cache_log_files_removed: cache,
        reclaimed_bytes: reclaimed,
    };
    complete_maintenance(&state, &id, &result).await?;
    Ok(Json(result))
}

async fn support_bundle(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<SupportBundleRequest>,
) -> ApiResult<Json<SupportBundle>> {
    let (_, farm) = backup::manager_and_farm(&state, &headers).await?;
    Ok(Json(build_support_bundle(&state, &farm, request).await?))
}

fn safe_support_text(value: Option<String>, limit: usize) -> Option<String> {
    let value = value?.trim().chars().take(limit).collect::<String>();
    if value.is_empty() {
        return None;
    }
    let lower = value.to_ascii_lowercase();
    if [
        "password",
        "passphrase",
        "secret",
        "token",
        "api-key",
        "apikey",
        "bearer",
    ]
    .iter()
    .any(|term| lower.contains(term))
        || value.contains('\\')
        || value.split_whitespace().any(|word| word.starts_with('/'))
    {
        return Some("[redacted: case note contained a credential or path]".into());
    }
    Some(value)
}

async fn build_support_bundle(
    state: &AppState,
    farm: &str,
    request: SupportBundleRequest,
) -> ApiResult<SupportBundle> {
    const ALLOWED_CATEGORIES: [&str; 3] = ["system-health", "data-integrity", "backup-recovery"];
    let mut included_categories = request
        .categories
        .into_iter()
        .filter(|category| ALLOWED_CATEGORIES.contains(&category.as_str()))
        .collect::<Vec<_>>();
    included_categories.sort();
    included_categories.dedup();
    if included_categories.is_empty() {
        included_categories = ALLOWED_CATEGORIES
            .iter()
            .map(|value| (*value).to_owned())
            .collect();
    }
    let installation: String =
        sqlx::query_scalar("SELECT installation_id FROM active_contexts WHERE farm_context_id=?")
            .bind(farm)
            .fetch_one(&state.database)
            .await
            .map_err(auth::internal_error)?;
    let codes:Vec<(String,i64)>=sqlx::query_as("SELECT code,COUNT(*) FROM data_diagnostics WHERE farm_context_id=? AND resolved_at IS NULL GROUP BY code ORDER BY code").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let states:Vec<(String,i64)>=sqlx::query_as("SELECT status,COUNT(*) FROM backup_runs WHERE farm_context_id=? GROUP BY status ORDER BY status").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let fingerprint = hex::encode(Sha256::digest(installation.as_bytes()));
    Ok(SupportBundle{format:"homestead-support-bundle.v2",generated_at:Utc::now().to_rfc3339(),application_version:env!("CARGO_PKG_VERSION"),platform:std::env::consts::OS,installation_fingerprint:fingerprint[..16].into(),health:build_health(state,farm).await?,open_diagnostic_codes:codes,recent_backup_states:states,included_categories,support_case_id:safe_support_text(request.support_case_id,80),reproduction_steps:safe_support_text(request.reproduction_steps,2000),privacy:"aggregate counts and opaque fingerprint only; no paths, names, payloads, credentials, or log contents. User-entered case notes are redacted before preview."})
}

async fn insert_maintenance<T: Serialize>(
    state: &AppState,
    farm: &str,
    actor: &str,
    kind: &str,
    id: &str,
    plan: &T,
) -> ApiResult<()> {
    sqlx::query("INSERT INTO backup_maintenance_operations(id,farm_context_id,kind,status,plan_json,requested_by_user_id)VALUES(?,?,?,'previewed',?,?)").bind(id).bind(farm).bind(kind).bind(serde_json::to_string(plan).map_err(auth::internal_error)?).bind(actor).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(())
}
async fn maintenance_plan<T: for<'d> Deserialize<'d>>(
    state: &AppState,
    farm: &str,
    id: &str,
    kind: &str,
) -> ApiResult<T> {
    let value:Option<String>=sqlx::query_scalar("SELECT plan_json FROM backup_maintenance_operations WHERE id=? AND farm_context_id=? AND kind=? AND status='previewed'").bind(id).bind(farm).bind(kind).fetch_optional(&state.database).await.map_err(auth::internal_error)?;
    value
        .and_then(|v| serde_json::from_str(&v).ok())
        .ok_or_else(|| {
            auth::api_error(
                StatusCode::CONFLICT,
                "Maintenance preview is missing or already applied.",
            )
        })
}
async fn complete_maintenance<T: Serialize>(
    state: &AppState,
    id: &str,
    result: &T,
) -> ApiResult<()> {
    sqlx::query("UPDATE backup_maintenance_operations SET status='complete',result_json=?,completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND status='previewed'").bind(serde_json::to_string(result).map_err(auth::internal_error)?).bind(id).execute(&state.database).await.map_err(auth::internal_error)?;
    Ok(())
}
async fn record_diagnostic(
    state: &AppState,
    farm: &str,
    code: &str,
    entity: &str,
) -> ApiResult<()> {
    let exists:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM data_diagnostics WHERE farm_context_id=? AND code=? AND entity_id=? AND resolved_at IS NULL)").bind(farm).bind(code).bind(entity).fetch_one(&state.database).await.map_err(auth::internal_error)?;
    if !exists {
        sqlx::query("INSERT INTO data_diagnostics(id,farm_context_id,severity,code,entity_type,entity_id,detail_json)VALUES(?,?,'warning',?,'backup-policy',?,'{}')").bind(format!("diagnostic:{}",Uuid::new_v4())).bind(farm).bind(code).bind(entity).execute(&state.database).await.map_err(auth::internal_error)?;
    }
    Ok(())
}
async fn missing_attachment_ids(state: &AppState, farm: &str) -> ApiResult<Vec<String>> {
    let rows:Vec<(String,String)>=sqlx::query_as("SELECT id,relative_path FROM attachment_metadata WHERE farm_context_id=? AND status='active'").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, p)| {
            (!PathBuf::from(&state.data_directory).join(p).is_file()).then_some(id)
        })
        .collect())
}
async fn incomplete_files(state: &AppState, farm: &str) -> ApiResult<Vec<RepairAction>> {
    let mut out = Vec::new();
    for folder in [".backup-staging", ".restore-staging"] {
        for path in collect_files(&PathBuf::from(&state.data_directory).join(folder)) {
            if let Ok(rel) = path.strip_prefix(&state.data_directory) {
                out.push(RepairAction {
                    kind: "remove-incomplete".into(),
                    target: rel.to_string_lossy().replace('\\', "/"),
                    bytes: fs::metadata(path).map(|m| m.len()).unwrap_or(0),
                })
            }
        }
    }
    let destinations: Vec<String> =
        sqlx::query_scalar("SELECT path FROM backup_destinations WHERE farm_context_id=?")
            .bind(farm)
            .fetch_all(&state.database)
            .await
            .map_err(auth::internal_error)?;
    for root in destinations {
        for path in collect_files(Path::new(&root))
            .into_iter()
            .filter(|p| p.extension().and_then(|v| v.to_str()) == Some("partial"))
        {
            out.push(RepairAction {
                kind: "destination-incomplete-observed".into(),
                target: "redacted-destination-partial".into(),
                bytes: fs::metadata(path).map(|m| m.len()).unwrap_or(0),
            })
        }
    }
    Ok(out)
}
fn safe_data_relative(state: &AppState, relative: &str, allowed: &[&str]) -> ApiResult<PathBuf> {
    let normalized = relative.replace('\\', "/");
    let path = Path::new(&normalized);
    if path.is_absolute()
        || path
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
        || !allowed
            .iter()
            .any(|p| normalized == *p || normalized.starts_with(&format!("{p}/")))
    {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "A maintenance target is outside a non-authoritative folder.",
        ));
    }
    Ok(PathBuf::from(&state.data_directory).join(path))
}
fn collect_files(root: &Path) -> Vec<PathBuf> {
    fn visit(path: &Path, depth: usize, out: &mut Vec<PathBuf>) {
        if depth > 16 {
            return;
        }
        let Ok(m) = fs::symlink_metadata(path) else {
            return;
        };
        if m.file_type().is_symlink() {
            return;
        }
        if m.is_file() {
            out.push(path.to_owned());
            return;
        }
        let Ok(entries) = fs::read_dir(path) else {
            return;
        };
        for e in entries.flatten() {
            visit(&e.path(), depth + 1, out)
        }
    }
    let mut out = Vec::new();
    visit(root, 0, &mut out);
    out
}
fn storage_usage(state: &AppState, destinations: &[(String, String)]) -> StorageUsage {
    let base = PathBuf::from(&state.data_directory);
    let size = |p: &Path| {
        collect_files(p)
            .iter()
            .filter_map(|f| fs::metadata(f).ok().map(|m| m.len()))
            .sum()
    };
    let database_bytes = fs::metadata(base.join("homestead.db"))
        .map(|m| m.len())
        .unwrap_or(0);
    let attachments_bytes = size(&base.join("attachments"));
    let cache_bytes = size(&base.join("cache"));
    let logs_bytes = size(&base.join("logs"));
    let staging_bytes = size(&base.join(".backup-staging")) + size(&base.join(".restore-staging"));
    let backups_bytes = destinations.iter().map(|d| size(Path::new(&d.1))).sum();
    let total_bytes = size(&base);
    let known = database_bytes + attachments_bytes + cache_bytes + logs_bytes + staging_bytes;
    StorageUsage {
        database_bytes,
        attachments_bytes,
        backups_bytes,
        cache_bytes,
        logs_bytes,
        staging_bytes,
        other_bytes: total_bytes.saturating_sub(known),
        total_bytes,
    }
}
fn file_remove(path: &Path) -> ApiResult<u64> {
    let bytes = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    fs::remove_file(path).map_err(auth::internal_error)?;
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    use tempfile::TempDir;
    fn policy(cadence: &str, time: &str, weekday: Option<i64>) -> BackupPolicy {
        BackupPolicy {
            id: "policy:test".into(),
            farm_context_id: "farm:test".into(),
            destination_id: "destination:test".into(),
            label: "Test".into(),
            cadence: cadence.into(),
            local_time: time.into(),
            weekday,
            timezone_offset_minutes: -300,
            keep_last: 2,
            tiered_retention: true,
            enabled: true,
            last_evaluated_at: None,
            last_due_at: None,
            last_completed_at: None,
            created_at: String::new(),
            updated_at: String::new(),
        }
    }
    #[test]
    fn schedules_are_deterministic() {
        let now = DateTime::parse_from_rfc3339("2026-07-20T15:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        assert_eq!(
            latest_due(&policy("daily", "02:00", None), now, false)
                .unwrap()
                .to_rfc3339(),
            "2026-07-20T07:00:00+00:00"
        );
        assert_eq!(
            latest_due(&policy("weekly", "02:00", Some(1)), now, false)
                .unwrap()
                .to_rfc3339(),
            "2026-07-20T07:00:00+00:00"
        );
        assert!(latest_due(&policy("manual", "02:00", None), now, false).is_none());
        assert_eq!(
            latest_due(&policy("on-exit", "02:00", None), now, true),
            Some(now)
        )
    }
    #[test]
    fn retention_is_deterministic() {
        let stamps = [
            "2026-07-20T00:00:00Z",
            "2026-07-19T00:00:00Z",
            "2026-07-12T00:00:00Z",
            "2026-07-05T00:00:00Z",
            "2026-06-01T00:00:00Z",
            "2026-05-01T00:00:00Z",
            "2025-01-01T00:00:00Z",
        ];
        let runs: Vec<_> = stamps
            .iter()
            .enumerate()
            .map(|(i, s)| RetentionRun {
                id: format!("backup:{i}"),
                archive_path: format!("backup-{i}.age"),
                completed_at: (*s).into(),
            })
            .collect();
        let first = retention_partition(&runs, 2, true);
        assert_eq!(first, retention_partition(&runs, 2, true));
        assert!(first.0.contains(&"backup:0".into()));
        assert!(first.1.contains(&"backup:6".into()))
    }
    #[tokio::test]
    async fn cleanup_targets_are_bounded() {
        let root = std::env::temp_dir().join(format!("homestead-maintenance-{}", Uuid::new_v4()));
        fs::create_dir_all(root.join("cache")).unwrap();
        fs::write(root.join("cache/safe.tmp"), b"cache").unwrap();
        let state = AppState {
            database: sqlx::SqlitePool::connect_lazy("sqlite::memory:").unwrap(),
            client: reqwest::Client::new(),
            data_directory: root.to_string_lossy().into_owned(),
            bootstrap_token: None,
        };
        assert_eq!(collect_files(&root).len(), 1);
        assert!(safe_data_relative(&state, "cache/safe.tmp", &["cache"]).is_ok());
        assert!(safe_data_relative(&state, "../homestead.db", &["cache"]).is_err());
        fs::remove_dir_all(root).unwrap()
    }

    #[tokio::test]
    async fn health_and_safe_repair_preserve_authoritative_history() {
        let root = TempDir::new().unwrap();
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(
                SqliteConnectOptions::new()
                    .filename(root.path().join("data.db"))
                    .create_if_missing(true),
            )
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        sqlx::query("INSERT INTO users(id,username,display_name,role,password_hash)VALUES('user:ops','ops','Owner','owner','hash')").execute(&database).await.unwrap();
        let farm: String = sqlx::query_scalar("SELECT farm_context_id FROM active_contexts")
            .fetch_one(&database)
            .await
            .unwrap();
        sqlx::query("INSERT INTO data_records(id,farm_context_id,owner,record_type,schema_version,payload_json)VALUES('record:ops',?,'tasks','task',1,'{}')").bind(&farm).execute(&database).await.unwrap();
        sqlx::query("INSERT INTO attachment_metadata(id,farm_context_id,owner,record_id,file_name,media_type,byte_length,content_hash,relative_path)VALUES('attachment:missing',?,'tasks','record:ops','missing.txt','text/plain',1,'hash','attachments/missing.txt')").bind(&farm).execute(&database).await.unwrap();
        fs::create_dir_all(root.path().join(".backup-staging")).unwrap();
        fs::write(
            root.path().join(".backup-staging/incomplete.tmp"),
            b"partial",
        )
        .unwrap();
        fs::create_dir_all(root.path().join("cache")).unwrap();
        fs::write(root.path().join("cache/index.tmp"), b"cache").unwrap();
        let state = AppState {
            database,
            client: reqwest::Client::new(),
            data_directory: root.path().to_string_lossy().into_owned(),
            bootstrap_token: None,
        };
        sqlx::query(
            "INSERT INTO data_diagnostics
             (id, farm_context_id, severity, code, entity_type, entity_id, detail_json)
             VALUES ('diagnostic:redaction', ?, 'warning', 'drill-warning',
                     'account', 'Restore Owner',
                     json_object('path', 'private-path-marker',
                                 'credential', 'secret-value-marker'))",
        )
        .bind(&farm)
        .execute(&state.database)
        .await
        .unwrap();
        let history_before: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM data_record_history")
            .fetch_one(&state.database)
            .await
            .unwrap();
        let report = build_health(&state, &farm).await.unwrap();
        assert_eq!(
            (report.missing_attachments, report.incomplete_writes),
            (1, 1)
        );
        let missing = missing_attachment_ids(&state, &farm).await.unwrap();
        assert_eq!(missing, vec!["attachment:missing"]);
        sqlx::query("UPDATE attachment_metadata SET status='missing' WHERE id=?")
            .bind(&missing[0])
            .execute(&state.database)
            .await
            .unwrap();
        let staging = safe_data_relative(
            &state,
            ".backup-staging/incomplete.tmp",
            &[".backup-staging"],
        )
        .unwrap();
        file_remove(&staging).unwrap();
        let cache = safe_data_relative(&state, "cache/index.tmp", &["cache"]).unwrap();
        file_remove(&cache).unwrap();
        let history_after: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM data_record_history")
            .fetch_one(&state.database)
            .await
            .unwrap();
        let record_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM data_records WHERE id='record:ops'")
                .fetch_one(&state.database)
                .await
                .unwrap();
        assert_eq!(history_after, history_before);
        assert_eq!(record_count, 1);
        assert!(
            !serde_json::to_string(&build_health(&state, &farm).await.unwrap())
                .unwrap()
                .contains(root.path().to_string_lossy().as_ref())
        );
        let support = serde_json::to_string(
            &build_support_bundle(
                &state,
                &farm,
                SupportBundleRequest {
                    categories: vec!["system-health".into(), "not-a-category".into()],
                    support_case_id: Some("CASE-42 password secret-value-marker".into()),
                    reproduction_steps: Some(
                        "Open C:\\private-path-marker then use Bearer secret-value-marker".into(),
                    ),
                },
            )
            .await
            .unwrap(),
        )
        .expect("support bundle should serialize");
        assert!(support.contains("drill-warning"));
        assert!(support.contains("system-health"));
        assert!(!support.contains("not-a-category"));
        for secret in [
            "Restore Owner",
            "private-path-marker",
            "secret-value-marker",
            root.path().to_string_lossy().as_ref(),
        ] {
            assert!(!support.contains(secret), "support bundle leaked {secret}");
        }
    }
}
