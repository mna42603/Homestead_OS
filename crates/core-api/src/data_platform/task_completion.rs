//! Server-derived completion changes. Clients submit work evidence, never record patches.
use super::*;
use serde_json::json;
mod assets;
mod garden;
mod maintenance;
mod recurrence;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct CompletionRequest {
    operation_id: String,
    task_id: String,
    expected_version: i64,
    #[serde(default)]
    notes: String,
    actual_duration_minutes: Option<i64>,
    #[serde(default)]
    checked_steps: Vec<String>,
    surface: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    completed_local_date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    maintenance_reading: Option<MaintenanceReading>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct MaintenanceReading {
    kind: String,
    value: f64,
}

pub(super) async fn complete(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CompletionRequest>,
) -> ApiResult<Json<TransactionResult>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    Ok(Json(execute(&state, &actor, &farm, request).await?))
}

fn deny(message: &str) -> (StatusCode, Json<auth::ErrorResponse>) {
    auth::api_error(StatusCode::FORBIDDEN, message)
}

fn write(row: &RecordRow, payload: Value) -> WriteRecord {
    WriteRecord {
        id: row.id.clone(),
        owner: row.owner.clone(),
        record_type: row.record_type.clone(),
        schema_version: row.schema_version.max(DATA_SCHEMA_VERSION),
        expected_version: Some(row.record_version),
        status: Some(row.status.clone()),
        payload,
        source_owner: row.source_owner.clone(),
        source_record_id: row.source_record_id.clone(),
        source_routine_id: row.source_routine_id.clone(),
    }
}

async fn authorized_task(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    task_id: &str,
) -> ApiResult<(RecordRow, Value, String, bool)> {
    if level(actor, "tasks") < 2 {
        return Err(deny("This account cannot complete tasks."));
    }
    let row = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id = ? AND owner = 'tasks' AND status = 'active' AND (id = ? OR source_record_id = ?)")
        .bind(farm).bind(task_id).bind(task_id).fetch_optional(&state.database).await.map_err(auth::internal_error)?
        .ok_or_else(|| auth::api_error(StatusCode::NOT_FOUND, "Task is unavailable."))?;
    let task: Value = serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?;
    let identity_rows: Vec<String> = sqlx::query_scalar("SELECT payload_json FROM data_records WHERE farm_context_id = ? AND owner = 'identity' AND status = 'active'").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let participant = identity_rows
        .iter()
        .filter_map(|raw| serde_json::from_str::<Value>(raw).ok())
        .find_map(|v| {
            v["participants"].as_object().and_then(|p| {
                p.values()
                    .find(|p| p["accountId"].as_str() == Some(&actor.id))
                    .cloned()
            })
        });
    let participant = participant.ok_or_else(|| deny("An active farm participant is required."))?;
    if participant["status"] != "active" {
        return Err(deny("Inactive participants cannot complete work."));
    }
    let participant_id = participant["id"]
        .as_str()
        .ok_or_else(|| deny("Participant identity is unavailable."))?;
    let manager = matches!(actor.role.as_str(), "owner" | "parent");
    if !manager
        && !task["assigneeIds"]
            .as_array()
            .is_some_and(|ids| ids.iter().any(|id| id.as_str() == Some(participant_id)))
    {
        return Err(deny("Only an assigned participant can complete this task."));
    }
    Ok((row, task, participant_id.to_owned(), manager))
}

pub(super) async fn work_context(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(task_id): Path<String>,
) -> ApiResult<Json<Value>> {
    let (actor, farm) = actor_and_farm(&state, &headers, None).await?;
    let (_, task, _, _) = authorized_task(&state, &actor, &farm, &task_id).await?;
    if task["done"] == true || task["status"] == "awaiting_verification" {
        if let Some(completion) = task["completionHistory"]
            .as_array()
            .and_then(|items| items.last())
        {
            return Ok(Json(
                json!({"assetSnapshot":completion["assetSnapshot"],"locationSnapshot":completion["locationSnapshot"],"locationResolutionSource":completion["locationResolutionSource"],"readingRequirement":null}),
            ));
        }
    }
    let mut context = assets::current(&state, &farm, &task).await?.value;
    context["readingRequirement"] = maintenance::requirement(&state, &farm, &task).await?;
    Ok(Json(context))
}

async fn execute(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    request: CompletionRequest,
) -> ApiResult<TransactionResult> {
    if level(actor, "tasks") < 2 {
        return Err(deny("This account cannot complete tasks."));
    }
    if request.operation_id.trim().is_empty()
        || request.notes.len() > 10000
        || request
            .actual_duration_minutes
            .is_some_and(|n| !(0..=100000).contains(&n))
        || !["tasks", "calendar", "overview", "module"].contains(&request.surface.as_str())
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Invalid completion evidence.",
        ));
    }
    let (row, mut task, participant_id, _manager) =
        authorized_task(state, actor, farm, &request.task_id).await?;
    let fingerprint = hex::encode(Sha256::digest(
        serde_json::to_vec(
            &json!({"command":"tasks.complete.v1","actor":actor.id,"farm":farm,"request":request}),
        )
        .map_err(auth::internal_error)?,
    ));
    // Authorize again on every replay. Never expose another actor's saved result.
    if let Some((prior, result)) = sqlx::query_as::<_, (String,String)>("SELECT fingerprint, result_json FROM data_operations WHERE operation_id = ? AND farm_context_id = ?").bind(&request.operation_id).bind(farm).fetch_optional(&state.database).await.map_err(auth::internal_error)? {
        if prior != fingerprint { return Err(auth::api_error(StatusCode::CONFLICT, "This completion identity was used for different input.")); }
        let mut result: TransactionResult = serde_json::from_str(&result).map_err(auth::internal_error)?;
        result.replayed = true;
        return Ok(project(result, actor, &participant_id));
    }
    if row.record_version != request.expected_version {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "The task changed. Refresh before completing it.",
        ));
    }
    if task["done"] == true
        || task["archived"] == true
        || !["open", "needs_rework"].contains(&task["status"].as_str().unwrap_or("open"))
    {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "This task is no longer actionable.",
        ));
    }
    // Source and recurring workflows retain their existing authority until their
    // production transition is implemented here, rather than losing side effects.
    if ![
        "manual",
        "livestock",
        "poultry",
        "events",
        "homeschool",
        "garden",
        "property",
    ]
    .contains(&task["source"].as_str().unwrap_or("manual"))
    {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "This linked or recurring task still requires its source workflow.",
        ));
    }
    let mut snapshots = assets::current(state, farm, &task).await?;
    let checklist = task["checklist"].as_array().cloned().unwrap_or_default();
    if checklist.iter().any(|step| {
        !request
            .checked_steps
            .iter()
            .any(|checked| step.as_str() == Some(checked))
    }) {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Confirm each listed work step before completing.",
        ));
    }
    let stamp = chrono::Utc::now().to_rfc3339();
    let verification = task["verificationRequired"].as_bool().unwrap_or(false);
    let status = if verification {
        "awaiting_verification"
    } else {
        "completed"
    };
    let verification_state = if verification {
        "awaiting"
    } else {
        "not_required"
    };
    let completion = json!({"id":request.operation_id,"taskId":task["id"],"occurrenceId":task["occurrenceId"],"seriesId":task["seriesId"],"completedAt":stamp,"completedById":participant_id,"previousState":task["status"],"resultingState":status,"source":request.surface,"notes":request.notes.trim(),"actualDurationMinutes":request.actual_duration_minutes,"checkedSteps":checklist,"verificationState":verification_state,"assetSnapshot":snapshots.value["assetSnapshot"],"locationSnapshot":snapshots.value["locationSnapshot"],"locationResolutionSource":snapshots.value["locationResolutionSource"],"audit":{"createdAt":stamp}});
    let mut history = task["completionHistory"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    history.push(completion);
    let mut audit = task["auditHistory"].as_array().cloned().unwrap_or_default();
    audit.push(json!({"id":request.operation_id,"action":"completed","actorId":participant_id,"at":stamp,"detail":request.surface}));
    task["derivedCurrentLocationId"] = snapshots.value["locationSnapshot"]["id"].clone();
    task["locationResolutionSource"] = snapshots.value["locationResolutionSource"].clone();
    task["completionHistory"] = json!(history);
    task["auditHistory"] = json!(audit);
    task["done"] = json!(!verification);
    task["status"] = json!(status);
    task["verificationState"] = json!(verification_state);
    task["completedAt"] = json!(stamp);
    task["completedById"] = json!(participant_id);
    task["updatedAt"] = json!(stamp);
    let mut writes = vec![write(&row, task.clone())];
    if let Some(schedule_id) = task["scheduleId"].as_str() {
        let schedule_row = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id = ? AND owner = 'scheduling' AND status = 'active' AND source_record_id = ?").bind(farm).bind(schedule_id).fetch_optional(&state.database).await.map_err(auth::internal_error)?.ok_or_else(|| auth::api_error(StatusCode::CONFLICT, "Linked schedule is missing; no completion was saved."))?;
        let mut schedule: Value =
            serde_json::from_str(&schedule_row.payload_json).map_err(auth::internal_error)?;
        if schedule["taskId"] != task["id"] || schedule["archived"] == true {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "Linked schedule does not match this task.",
            ));
        }
        schedule["state"] = json!(status);
        schedule["completedAt"] = json!(stamp);
        schedule["completedById"] = json!(participant_id);
        schedule["updatedAt"] = json!(stamp);
        if !verification {
            recurrence::append_next(
                state,
                farm,
                &row,
                &schedule_row,
                &mut task,
                &schedule,
                &participant_id,
                &stamp,
                &mut writes,
            )
            .await?;
        }
        writes[0] = write(&row, task.clone());
        writes.push(write(&schedule_row, schedule));
    } else if task["dueDate"]
        .as_str()
        .is_some_and(|date| !date.is_empty())
    {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "Dated task has no linked schedule; repair it before completion.",
        ));
    }
    garden::append_actual_date(
        state,
        farm,
        &task,
        request.completed_local_date.as_deref(),
        &mut writes,
        &mut snapshots.guards,
    )
    .await?;
    maintenance::append(
        state,
        farm,
        &row,
        &task,
        &request,
        &mut writes,
        &mut snapshots.guards,
    )
    .await?;
    let command = TransactionRequest {
        operation_id: request.operation_id,
        correlation_id: None,
        causation_id: None,
        source_kind: Some("user".into()),
        correction_of_operation_id: None,
        client_id: None,
        farm_context_id: Some(farm.into()),
        writes,
    };
    let (result, _) = apply_transaction_inner(
        state,
        actor,
        farm,
        command,
        "update",
        Some((fingerprint, snapshots.guards)),
    )
    .await?;
    Ok(project(result, actor, &participant_id))
}

fn project(
    mut result: TransactionResult,
    actor: &auth::UserRecord,
    participant_id: &str,
) -> TransactionResult {
    if !matches!(actor.role.as_str(), "owner" | "parent") {
        result.records.retain(|record| {
            record.owner == "tasks"
                && record.payload["assigneeIds"]
                    .as_array()
                    .is_some_and(|ids| ids.iter().any(|id| id.as_str() == Some(participant_id)))
        });
        for record in &mut result.records {
            if let Some(object) = record.payload.as_object_mut() {
                object.remove("managerNotes");
            }
        }
    }
    result
        .records
        .retain(|record| level(actor, &record.owner) >= 1);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    pub(super) async fn fixture() -> (AppState, auth::UserRecord, String) {
        let (state, owner, farm) = super::super::tests::fixture().await;
        let values = [
            (
                "identity",
                "identity",
                json!({"participants":{"participant:test":{"id":"participant:test","accountId":owner.id,"status":"active"}}}),
            ),
            (
                "tasks",
                "task:test",
                json!({"id":"task:test","status":"open","source":"manual","recurrence":"none","done":false,"archived":false,"assigneeIds":["participant:test"],"checklist":["Inspect"],"scheduleId":"schedule:test","dueDate":"2026-09-20","occurrenceId":"occurrence:test","managerNotes":"PRIVATE","completionHistory":[],"auditHistory":[]}),
            ),
            (
                "scheduling",
                "schedule:test",
                json!({"id":"schedule:test","taskId":"task:test","state":"open","archived":false}),
            ),
        ];
        let writes = values
            .into_iter()
            .map(|(owner, id, payload)| WriteRecord {
                id: id.into(),
                owner: owner.into(),
                record_type: owner.into(),
                schema_version: 5,
                expected_version: Some(0),
                status: Some("active".into()),
                payload,
                source_owner: Some(owner.into()),
                source_record_id: Some(id.into()),
                source_routine_id: None,
            })
            .collect();
        apply_transaction(
            &state,
            &owner,
            &farm,
            TransactionRequest {
                operation_id: "fixture".into(),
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
        .unwrap();
        let mut worker = owner;
        worker.role = "employee".into();
        worker.permissions_json = json!({"tasks":"participate"}).to_string();
        (state, worker, farm)
    }
    pub(super) fn request() -> CompletionRequest {
        CompletionRequest {
            operation_id: "complete:test".into(),
            task_id: "task:test".into(),
            expected_version: 1,
            notes: "Synthetic".into(),
            actual_duration_minutes: Some(12),
            checked_steps: vec!["Inspect".into()],
            surface: "tasks".into(),
            completed_local_date: None,
            maintenance_reading: None,
        }
    }
    #[tokio::test]
    async fn assignee_completion_and_schedule_commit_once_with_private_projection() {
        let (state, worker, farm) = fixture().await;
        let completed = execute(&state, &worker, &farm, request()).await.unwrap();
        assert_eq!(completed.records.len(), 1);
        assert_eq!(completed.records[0].payload["status"], "completed");
        assert!(completed.records[0].payload.get("managerNotes").is_none());
        let replay = execute(&state, &worker, &farm, request()).await.unwrap();
        assert!(replay.replayed);
        let task = fetch_record(&state.database, "task:test").await.unwrap();
        let task: Value = serde_json::from_str(&task.payload_json).unwrap();
        assert_eq!(task["managerNotes"], "PRIVATE");
        assert_eq!(task["completionHistory"].as_array().unwrap().len(), 1);
        let schedule = fetch_record(&state.database, "schedule:test")
            .await
            .unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&schedule.payload_json).unwrap()["state"],
            "completed"
        );
        let mut changed = request();
        changed.notes = "Different".into();
        assert_eq!(
            execute(&state, &worker, &farm, changed)
                .await
                .unwrap_err()
                .0,
            StatusCode::CONFLICT
        );
    }
    #[tokio::test]
    async fn rejects_checklist_stale_version_and_unassigned_work_without_changes() {
        let (state, worker, farm) = fixture().await;
        let mut incomplete = request();
        incomplete.checked_steps.clear();
        assert_eq!(
            execute(&state, &worker, &farm, incomplete)
                .await
                .unwrap_err()
                .0,
            StatusCode::BAD_REQUEST
        );
        let mut stale = request();
        stale.expected_version = 0;
        assert_eq!(
            execute(&state, &worker, &farm, stale).await.unwrap_err().0,
            StatusCode::CONFLICT
        );
        sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$.assigneeIds',json('[]')) WHERE id='task:test'").execute(&state.database).await.unwrap();
        assert_eq!(
            execute(&state, &worker, &farm, request())
                .await
                .unwrap_err()
                .0,
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            fetch_record(&state.database, "task:test")
                .await
                .unwrap()
                .record_version,
            1
        );
    }
    #[tokio::test]
    async fn rolls_back_task_history_when_schedule_write_fails() {
        let (state, worker, farm) = fixture().await;
        sqlx::query("CREATE TRIGGER fail_schedule BEFORE UPDATE ON data_records WHEN NEW.owner='scheduling' BEGIN SELECT RAISE(ABORT,'injected schedule failure'); END").execute(&state.database).await.unwrap();
        assert!(execute(&state, &worker, &farm, request()).await.is_err());
        assert_eq!(
            fetch_record(&state.database, "task:test")
                .await
                .unwrap()
                .record_version,
            1
        );
        let count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_operations WHERE operation_id='complete:test'",
        )
        .fetch_one(&state.database)
        .await
        .unwrap();
        assert_eq!(count, 0);
    }
    async fn stock_fixture() -> (AppState, auth::UserRecord, String) {
        let (state, worker, farm) = fixture().await;
        let mut owner = worker.clone();
        owner.role = "owner".into();
        let values = [
            (
                "inventory:item:test",
                "inventory-item",
                json!({"name":"Feed","quantityKind":"count","canonicalUnit":"count"}),
            ),
            (
                "inventory:transaction:opening",
                "inventory-transaction",
                json!({"id":"inventory:transaction:opening","kind":"opening-balance","direction":"increase","itemId":"inventory:item:test","quantity":{"value":10,"unit":"count","dimension":"count","normalized":10},"occurredAt":"2026-09-17T00:00:00Z"}),
            ),
            (
                "inventory:reservation:test",
                "inventory-reservation",
                json!({"id":"inventory:reservation:test","taskId":"task:test","itemId":"inventory:item:test","quantity":{"value":2,"unit":"count","dimension":"count","normalized":2},"status":"active"}),
            ),
        ];
        let writes = values
            .into_iter()
            .map(|(id, kind, payload)| WriteRecord {
                id: id.into(),
                owner: "inventory".into(),
                record_type: kind.into(),
                schema_version: 5,
                expected_version: Some(0),
                status: Some("active".into()),
                payload,
                source_owner: None,
                source_record_id: None,
                source_routine_id: None,
            })
            .collect();
        apply_transaction(
            &state,
            &owner,
            &farm,
            TransactionRequest {
                operation_id: "stock:setup".into(),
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
        .unwrap();
        (state, worker, farm)
    }
    #[tokio::test]
    async fn consumes_reserved_stock_once_in_the_completion_transaction() {
        let (state, worker, farm) = stock_fixture().await;
        execute(&state, &worker, &farm, request()).await.unwrap();
        execute(&state, &worker, &farm, request()).await.unwrap();
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM data_records WHERE owner='inventory' AND json_extract(payload_json,'$.kind')='consumption'").fetch_one(&state.database).await.unwrap();
        assert_eq!(count, 1);
        let reservation = fetch_record(&state.database, "inventory:reservation:test")
            .await
            .unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&reservation.payload_json).unwrap()["status"],
            "fulfilled"
        );
    }
    #[tokio::test]
    async fn stock_failure_rolls_back_completion_schedule_and_reservation() {
        let (state, worker, farm) = stock_fixture().await;
        sqlx::query("CREATE TRIGGER fail_stock BEFORE INSERT ON data_records WHEN NEW.record_type='inventory-transaction' BEGIN SELECT RAISE(ABORT,'injected stock failure'); END").execute(&state.database).await.unwrap();
        assert!(execute(&state, &worker, &farm, request()).await.is_err());
        assert_eq!(
            fetch_record(&state.database, "task:test")
                .await
                .unwrap()
                .record_version,
            1
        );
        assert_eq!(
            fetch_record(&state.database, "schedule:test")
                .await
                .unwrap()
                .record_version,
            1
        );
        assert_eq!(
            fetch_record(&state.database, "inventory:reservation:test")
                .await
                .unwrap()
                .record_version,
            1
        );
    }
    #[tokio::test]
    async fn cancellation_releases_stock_without_consuming_it() {
        let (state, mut owner, farm) = stock_fixture().await;
        owner.role = "owner".into();
        let row = fetch_record(&state.database, "task:test").await.unwrap();
        let mut payload: Value = serde_json::from_str(&row.payload_json).unwrap();
        payload["archived"] = json!(true);
        payload["status"] = json!("archived");
        apply_transaction(
            &state,
            &owner,
            &farm,
            TransactionRequest {
                operation_id: "cancel:test".into(),
                correlation_id: None,
                causation_id: None,
                source_kind: None,
                correction_of_operation_id: None,
                client_id: None,
                farm_context_id: Some(farm.clone()),
                writes: vec![write(&row, payload)],
            },
            "update",
        )
        .await
        .unwrap();
        let reservation = fetch_record(&state.database, "inventory:reservation:test")
            .await
            .unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&reservation.payload_json).unwrap()["status"],
            "released"
        );
        let count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM data_records WHERE record_type='inventory-transaction'",
        )
        .fetch_one(&state.database)
        .await
        .unwrap();
        assert_eq!(count, 1);
    }
    #[tokio::test]
    async fn competing_reservations_cannot_claim_more_than_available_stock() {
        let (state, mut owner, farm) = stock_fixture().await;
        owner.role = "owner".into();
        let row = fetch_record(&state.database, "inventory:reservation:test")
            .await
            .unwrap();
        let mut payload: Value = serde_json::from_str(&row.payload_json).unwrap();
        payload["quantity"] = json!({"value":9,"unit":"count","dimension":"count","normalized":9});
        let mut reservation = write(&row, payload);
        reservation.id = "inventory:reservation:second".into();
        reservation.expected_version = Some(0);
        let result = apply_transaction(
            &state,
            &owner,
            &farm,
            TransactionRequest {
                operation_id: "reserve:second".into(),
                correlation_id: None,
                causation_id: None,
                source_kind: None,
                correction_of_operation_id: None,
                client_id: None,
                farm_context_id: Some(farm.clone()),
                writes: vec![reservation],
            },
            "update",
        )
        .await;
        assert_eq!(result.unwrap_err().0, StatusCode::CONFLICT);
    }
    #[tokio::test]
    async fn recurring_completion_replay_generates_one_next_task_and_schedule() {
        let (state, worker, farm) = fixture().await;
        sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$.recurrence','daily','$.occurrenceNumber',1) WHERE id='task:test'").execute(&state.database).await.unwrap();
        execute(&state, &worker, &farm, request()).await.unwrap();
        execute(&state, &worker, &farm, request()).await.unwrap();
        let count:i64=sqlx::query_scalar("SELECT COUNT(*) FROM data_records WHERE owner='tasks' AND json_extract(payload_json,'$.occurrenceNumber')=2").fetch_one(&state.database).await.unwrap();
        assert_eq!(count, 1);
        let date:String=sqlx::query_scalar("SELECT json_extract(payload_json,'$.dueDate') FROM data_records WHERE owner='tasks' AND json_extract(payload_json,'$.occurrenceNumber')=2").fetch_one(&state.database).await.unwrap();
        assert_eq!(date, "2026-09-21");
    }
}
