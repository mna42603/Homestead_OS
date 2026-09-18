//! Maintenance completion follows the existing plan generation and source dedup keys.
use super::*;
use chrono::{Datelike, Days, NaiveDate};
#[cfg(test)]
mod tests;

fn conflict(message: &str) -> (StatusCode, Json<auth::ErrorResponse>) {
    auth::api_error(StatusCode::CONFLICT, message)
}

pub(super) async fn load(
    state: &AppState,
    farm: &str,
    task: &Value,
) -> ApiResult<Option<(RecordRow, Value, usize)>> {
    if task["source"] != "property" {
        return Ok(None);
    }
    let rows = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner='property' AND record_type IN ('maintenance-repository','property-maintenance') AND status='active'")
        .bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let mut found = None;
    for row in rows {
        let document: Value =
            serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?;
        if let Some(index) = document["plans"].as_array().and_then(|plans| {
            plans
                .iter()
                .position(|plan| plan["id"].is_string() && plan["id"] == task["sourceRoutineId"])
        }) {
            let plan = &document["plans"][index];
            if found.is_some()
                || plan["farmContextId"] != task["farmContextId"]
                || plan["assetId"] != task["primaryAssetId"]
                || plan["assetId"] != task["sourceRecordId"]
                || plan["enabled"] != true
                || plan["archivedAt"].is_string()
            {
                return Err(conflict(
                    "The maintenance plan no longer matches this work.",
                ));
            }
            if plan["verificationRequired"] == true && task["verificationRequired"] != true {
                return Err(conflict("The maintenance verification requirements changed. Ask a manager to refresh this work."));
            }
            let key = format!(
                "property:{}:{}:{}:actionable",
                plan["assetId"].as_str().unwrap_or(""),
                plan["id"].as_str().unwrap_or(""),
                plan["generation"].as_u64().unwrap_or(0)
            );
            if task["dedupKey"] != key {
                return Err(conflict(
                    "This maintenance occurrence is no longer the current plan generation.",
                ));
            }
            found = Some((row, document, index));
        }
    }
    found
        .map(Some)
        .ok_or_else(|| conflict("The maintenance plan is unavailable."))
}

fn meter_kind(plan: &Value) -> Option<&str> {
    plan["intervalType"]
        .as_str()
        .filter(|kind| ["hours", "mileage", "usage"].contains(kind))
}
fn latest<'a>(document: &'a Value, plan: &Value) -> Option<&'a Value> {
    let kind = meter_kind(plan).unwrap_or("usage");
    document["readings"]
        .as_array()?
        .iter()
        .rev()
        .find(|r| r["assetId"] == plan["assetId"] && r["kind"] == kind)
}
pub(super) async fn requirement(state: &AppState, farm: &str, task: &Value) -> ApiResult<Value> {
    let Some((_, document, index)) = load(state, farm, task).await? else {
        return Ok(Value::Null);
    };
    let plan = &document["plans"][index];
    Ok(meter_kind(plan).map(|kind| json!({"kind":kind,"latest":latest(&document, plan).map(|r| json!({"value":r["value"]}))})).unwrap_or(Value::Null))
}

pub(super) fn local_date(value: Option<&str>) -> ApiResult<NaiveDate> {
    value
        .and_then(|value| NaiveDate::parse_from_str(value, "%Y-%m-%d").ok())
        .filter(|date| (*date - chrono::Utc::now().date_naive()).num_days().abs() <= 1)
        .ok_or_else(|| auth::api_error(StatusCode::BAD_REQUEST, "Supply today's local work date."))
}

fn next_date(plan: &Value, completed: NaiveDate) -> ApiResult<Value> {
    let interval = plan["intervalValue"].as_f64().unwrap_or(0.0);
    let date = match plan["intervalType"].as_str() {
        Some("calendar" | "inspection") if interval > 0.0 => {
            completed.checked_add_days(Days::new(interval.floor() as u64))
        }
        Some("seasonal") => {
            let anchor = NaiveDate::parse_from_str(
                plan["recurrenceAnchor"].as_str().unwrap_or(""),
                "%Y-%m-%d",
            )
            .map_err(|_| conflict("The seasonal maintenance anchor needs repair."))?;
            let after = completed.max(anchor);
            // JavaScript Date rolls a February 29 anchor to March 1 in non-leap years.
            let candidate = |year| {
                NaiveDate::from_ymd_opt(year, anchor.month(), 1)
                    .and_then(|d| d.checked_add_days(Days::new((anchor.day() - 1) as u64)))
            };
            match candidate(after.year()) {
                Some(date) if date > after => Some(date),
                _ => candidate(after.year() + 1),
            }
        }
        Some("calendar" | "inspection") => {
            return Err(conflict("The maintenance interval needs repair."))
        }
        _ => return Ok(Value::Null),
    }
    .ok_or_else(|| conflict("The next maintenance date is out of range."))?;
    Ok(json!(date.to_string()))
}

fn push(document: &mut Value, key: &str, value: Value) -> ApiResult<()> {
    if document[key].is_null() {
        document[key] = json!([]);
    }
    document[key]
        .as_array_mut()
        .ok_or_else(|| conflict("The maintenance repository needs repair."))?
        .push(value);
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub(super) async fn append(
    state: &AppState,
    farm: &str,
    row: &RecordRow,
    task: &Value,
    request: &CompletionRequest,
    writes: &mut Vec<WriteRecord>,
    guards: &mut Vec<(String, i64)>,
) -> ApiResult<()> {
    let Some((source_row, mut document, index)) = load(state, farm, task).await? else {
        if request.maintenance_reading.is_some() {
            return Err(auth::api_error(
                StatusCode::BAD_REQUEST,
                "This task does not require a maintenance reading.",
            ));
        }
        return Ok(());
    };
    let date = local_date(request.completed_local_date.as_deref())?;
    let plan = document["plans"][index].clone();
    let completion = task["completionHistory"]
        .as_array()
        .and_then(|items| items.last())
        .unwrap();
    if let Some(kind) = meter_kind(&plan) {
        let reading = request
            .maintenance_reading
            .as_ref()
            .filter(|r| r.kind == kind && r.value.is_finite() && r.value >= 0.0)
            .ok_or_else(|| {
                auth::api_error(
                    StatusCode::BAD_REQUEST,
                    "Enter the required current meter reading.",
                )
            })?;
        let recorded = document["readings"]
            .as_array()
            .and_then(|items| items.iter().find(|r| r["sourceTaskId"] == task["id"]));
        if let Some(recorded) = recorded {
            if recorded["value"].as_f64() != Some(reading.value) {
                return Err(conflict("This occurrence already has a meter reading. A manager must record any correction."));
            }
        } else {
            if latest(&document, &plan)
                .and_then(|r| r["value"].as_f64())
                .is_some_and(|prior| reading.value < prior)
            {
                return Err(conflict(
                    "A decreasing meter reading requires an explicit manager correction.",
                ));
            }
            push(
                &mut document,
                "readings",
                json!({"id":format!("meter-reading:{}",request.operation_id),"assetId":plan["assetId"],"kind":kind,"value":reading.value,"recordedAt":completion["completedAt"],"correctionOfId":null,"reason":"","sourceTaskId":task["id"]}),
            )?;
        }
    } else if request.maintenance_reading.is_some() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "This plan does not use a meter reading.",
        ));
    }
    if task["status"] == "awaiting_verification" {
        writes.push(write(&source_row, document));
        return Ok(());
    }
    let reading = latest(&document, &plan)
        .map(|r| r["value"].clone())
        .unwrap_or(Value::Null);
    push(
        &mut document,
        "history",
        json!({"schemaVersion":1,"id":format!("maintenance-history:{}",request.operation_id),"farmContextId":plan["farmContextId"],"assetId":plan["assetId"],"planId":plan["id"],"taskId":task["id"],"completionId":completion["id"],"occurrenceId":task["occurrenceId"],"completedAt":completion["completedAt"],"completedById":completion["completedById"],"actualReading":reading,"actualDurationMinutes":completion["actualDurationMinutes"],"notes":completion["notes"],"partIds":[],"costRecordIds":[],"assetSnapshot":completion["assetSnapshot"],"locationSnapshot":completion["locationSnapshot"],"planSnapshot":{"generation":plan["generation"],"lastCompletedDate":plan["lastCompletedDate"],"lastCompletedValue":plan["lastCompletedValue"],"nextDueDate":plan["nextDueDate"],"nextDueValue":plan["nextDueValue"]},"verificationId":null,"audit":{"source":"task-completion","recordedAt":completion["completedAt"]}}),
    )?;
    let mut advanced = plan.clone();
    advanced["lastCompletedDate"] = json!(date.to_string());
    if !reading.is_null() {
        advanced["lastCompletedValue"] = reading;
    }
    advanced["generation"] = json!(plan["generation"].as_u64().unwrap_or(1) + 1);
    advanced["updatedAt"] = completion["completedAt"].clone();
    advanced["nextDueDate"] = next_date(&advanced, date)?;
    advanced["nextDueValue"] = if meter_kind(&plan).is_some() {
        let interval = plan["intervalValue"]
            .as_f64()
            .filter(|n| n.is_finite() && *n > 0.0)
            .ok_or_else(|| conflict("The meter interval needs repair."))?;
        let value = advanced["lastCompletedValue"].as_f64().unwrap_or(0.0) + interval;
        if !value.is_finite() {
            return Err(conflict("The next meter reading is out of range."));
        }
        json!(value)
    } else {
        Value::Null
    };
    next_work(state, farm, row, task, &advanced, date, writes, guards).await?;
    document["plans"][index] = advanced;
    writes.push(write(&source_row, document));
    Ok(())
}

async fn by_key(
    state: &AppState,
    farm: &str,
    owner: &str,
    key: &str,
) -> ApiResult<Option<RecordRow>> {
    let rows = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner=? AND status='active' AND json_extract(payload_json,'$.dedupKey')=?")
        .bind(farm).bind(owner).bind(key).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    if rows.len() > 1 {
        return Err(conflict(
            "Duplicate maintenance outputs require manager review.",
        ));
    }
    Ok(rows.into_iter().next())
}

#[allow(clippy::too_many_arguments)]
async fn next_work(
    state: &AppState,
    farm: &str,
    row: &RecordRow,
    task: &Value,
    plan: &Value,
    today: NaiveDate,
    writes: &mut Vec<WriteRecord>,
    guards: &mut Vec<(String, i64)>,
) -> ApiResult<()> {
    let output = plan["outputType"].as_str().unwrap_or("actionable");
    let date = plan["nextDueDate"]
        .as_str()
        .map(str::to_owned)
        .unwrap_or_else(|| today.to_string());
    let stamp = plan["updatedAt"].clone();
    let base = format!(
        "property:{}:{}:{}",
        plan["assetId"].as_str().unwrap_or(""),
        plan["id"].as_str().unwrap_or(""),
        plan["generation"].as_u64().unwrap_or(1)
    );
    let mut next_id = None;
    if ["actionable", "both"].contains(&output) {
        let key = format!("{base}:actionable");
        let existing = by_key(state, farm, "tasks", &key).await?;
        let mut next = match &existing {
            Some(row) => serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?,
            None => task.clone(),
        };
        let id = existing
            .as_ref()
            .and_then(|_| next["id"].as_str())
            .map(str::to_owned)
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let schedule_existing = if existing.is_some() {
            sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner='scheduling' AND status='active' AND source_record_id=?")
                .bind(farm).bind(next["scheduleId"].as_str().unwrap_or("")).fetch_optional(&state.database).await.map_err(auth::internal_error)?
        } else {
            None
        };
        if existing.is_some() && schedule_existing.is_none() {
            return Err(conflict("The next maintenance schedule needs repair."));
        }
        let schedule_id = schedule_existing
            .as_ref()
            .and_then(|r| r.source_record_id.clone())
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        if existing.is_none() {
            for key in [
                "completionHistory",
                "verificationHistory",
                "durationAdjustments",
                "auditHistory",
                "userOverriddenFields",
                "relatedAssetIds",
            ] {
                next[key] = json!([]);
            }
            for key in [
                "completedAt",
                "completedById",
                "seriesId",
                "explicitLocationId",
                "sourceLocationId",
            ] {
                next[key] = Value::Null;
            }
            next["id"] = json!(id);
            next["occurrenceId"] = json!(uuid::Uuid::new_v4().to_string());
            next["occurrenceNumber"] = json!(1);
            next["done"] = json!(false);
            next["status"] = json!("open");
            next["verificationState"] = json!("not_required");
            next["recurrenceGenerated"] = json!(false);
            next["createdAt"] = stamp.clone();
            next["managerNotes"] = json!("");
            next["safetyNotes"] = json!("");
            next["accessNotes"] = json!("");
            let completion = task["completionHistory"]
                .as_array()
                .unwrap()
                .last()
                .unwrap();
            next["assignmentAssetSnapshot"] = completion["assetSnapshot"].clone();
            next["assignmentLocationSnapshot"] = completion["locationSnapshot"].clone();
            next["assignmentCapturedAt"] = stamp.clone();
        }
        let controlled = json!({"title":plan["title"],"description":plan["instructions"],"detail":plan["instructions"],"dueDate":date,"dueTime":plan["dueTime"].as_str().unwrap_or(""),"time":plan["dueTime"].as_str().unwrap_or(""),"categoryId":plan["categoryId"],"recurrence":"none","recurrenceIntervalDays":null,"recurrenceEndDate":null,"recurrenceCount":null,"reminderMinutes":plan["reminderMinutes"],"assigneeIds":plan["assigneeIds"],"visibility":plan["visibility"],"verificationRequired":plan["verificationRequired"],"primaryAssetId":plan["assetId"],"workInstructions":plan["instructions"],"requiredEquipment":plan["requiredTools"],"requiredParts":plan["requiredParts"],"checklist":plan["checklist"],"priority":plan["priority"],"estimatedMinutes":plan["estimatedMinutes"],"sourceEnabled":true,"archived":false,"status":"open","syncStatus":"current"});
        let finished = next["done"] == true
            || ["completed", "awaiting_verification"]
                .contains(&next["status"].as_str().unwrap_or(""));
        if !finished {
            let overrides = next["userOverriddenFields"]
                .as_array()
                .cloned()
                .unwrap_or_default();
            for (key, value) in controlled.as_object().unwrap() {
                if !overrides.contains(&json!(key)) {
                    next[key] = value.clone();
                }
            }
            if existing.is_none() {
                let snapshots = assets::current(state, farm, &next).await?;
                next["assignmentAssetSnapshot"] = snapshots.value["assetSnapshot"].clone();
                next["assignmentLocationSnapshot"] = snapshots.value["locationSnapshot"].clone();
                next["derivedCurrentLocationId"] =
                    snapshots.value["locationSnapshot"]["id"].clone();
                next["locationResolutionSource"] =
                    snapshots.value["locationResolutionSource"].clone();
                guards.extend(snapshots.guards);
            }
            next["sourceOutputType"] = json!(output);
            next["dedupKey"] = json!(key);
            next["scheduleId"] = json!(schedule_id);
            next["seriesArchived"] = json!(false);
            next["updatedAt"] = stamp.clone();
            let mut schedule = match &schedule_existing {
                Some(row) => {
                    serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?
                }
                None => json!({}),
            };
            schedule["farmContextId"] = plan["farmContextId"].clone();
            for (target, source) in [
                ("title", "title"),
                ("description", "description"),
                ("dueDate", "dueDate"),
                ("time", "dueTime"),
                ("timeZone", "timeZone"),
                ("category", "categoryId"),
                ("assigneeIds", "assigneeIds"),
                ("reminderMinutes", "reminderMinutes"),
                ("sourceRecordId", "sourceRecordId"),
                ("sourceRoutineId", "sourceRoutineId"),
                ("occurrenceId", "occurrenceId"),
                ("userOverriddenFields", "userOverriddenFields"),
            ] {
                schedule[target] = next[source].clone();
            }
            for (key,value) in json!({"id":schedule_id,"taskId":id,"occurrenceNumber":1,"recurrence":"none","recurrenceAnchorDay":null,"intervalDays":null,"recurrenceEndDate":null,"recurrenceCount":null,"source":"property","dedupKey":format!("{base}:actionable:schedule"),"sourceEnabled":true,"generated":true,"seriesId":null,"state":"open","archived":false,"completedAt":null,"completedById":null,"points":0,"householdVisible":next["visibility"]=="household","updatedAt":stamp}).as_object().unwrap() { schedule[key]=value.clone(); }
            if schedule_existing.is_none() {
                schedule["createdAt"] = stamp.clone();
            }
            writes.push(match &existing {
                Some(row) => write(row, next),
                None => recurrence::new_record(row, &id, next),
            });
            writes.push(match &schedule_existing {
                Some(row) => write(row, schedule),
                None => new_record(
                    farm,
                    "scheduling",
                    "hearthland.schedule.v2",
                    "schedule",
                    &schedule_id,
                    schedule,
                ),
            });
        }
        next_id = Some(id);
    }
    if ["informational", "both"].contains(&output) {
        let key = format!("{base}:informational");
        let existing = by_key(state, farm, "calendar", &key).await?;
        let mut event: Value = match &existing {
            Some(row) => serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?,
            None => json!({}),
        };
        let id = event["id"]
            .as_str()
            .map(str::to_owned)
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let overrides = event["userOverriddenFields"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let controlled = json!({"title":plan["title"],"description":plan["instructions"],"categoryId":plan["categoryId"],"startDate":date,"startTime":plan["dueTime"].as_str().unwrap_or(""),"endDate":date,"endTime":"","allDay":plan["dueTime"].as_str().unwrap_or("").is_empty(),"participantIds":plan["assigneeIds"],"visibility":plan["visibility"],"recurrence":"none","reminderMinutes":plan["reminderMinutes"]});
        for (key, value) in controlled.as_object().unwrap() {
            if !overrides.contains(&json!(key)) {
                event[key] = value.clone();
            }
        }
        if existing.is_none() {
            event["createdAt"] = stamp.clone();
            event["sourceControlledFields"] =
                json!(controlled.as_object().unwrap().keys().collect::<Vec<_>>());
            event["timeZone"] = task["timeZone"].clone();
            event["location"] = json!("");
            event["userOverriddenFields"] = json!([]);
        }
        for(key,value) in json!({"id":id,"farmContextId":plan["farmContextId"],"source":"property","sourceRecordId":plan["assetId"],"sourceRoutineId":plan["id"],"sourceStageId":plan["generation"].as_u64().unwrap_or(1).to_string(),"outputType":output,"dedupKey":key,"generatedState":"generated","syncStatus":if overrides.is_empty(){"current"}else{"overridden"},"adapterVersion":"maintenance-v1","generated":true,"linkedTaskIds":next_id.into_iter().collect::<Vec<_>>(),"archived":false,"updatedAt":stamp}).as_object().unwrap(){event[key]=value.clone();}
        writes.push(match &existing {
            Some(row) => write(row, event),
            None => new_record(
                farm,
                "calendar",
                "hearthland.calendar.events.v1",
                "calendar-event",
                &id,
                event,
            ),
        });
    }
    Ok(())
}

fn new_record(
    farm: &str,
    owner: &str,
    key: &str,
    kind: &str,
    id: &str,
    payload: Value,
) -> WriteRecord {
    fn encode(value: &str) -> String {
        value
            .bytes()
            .map(|b| {
                if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
                    (b as char).to_string()
                } else {
                    format!("%{b:02X}")
                }
            })
            .collect()
    }
    WriteRecord {
        id: [farm, owner, key, id].map(encode).join(":"),
        owner: owner.into(),
        record_type: kind.into(),
        schema_version: 5,
        expected_version: Some(0),
        status: Some("active".into()),
        payload,
        source_owner: Some(owner.into()),
        source_record_id: Some(id.into()),
        source_routine_id: None,
    }
}
