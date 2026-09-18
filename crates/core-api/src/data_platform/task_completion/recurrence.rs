use super::*;
use chrono::{Datelike, Days, NaiveDate};

fn next_date(task: &Value) -> Option<String> {
    let date = NaiveDate::parse_from_str(task["dueDate"].as_str()?, "%Y-%m-%d").ok()?;
    let next = match task["recurrence"].as_str()? {
        "daily" => date.checked_add_days(Days::new(1)),
        "weekly" => date.checked_add_days(Days::new(7)),
        "interval" => date.checked_add_days(Days::new(
            task["recurrenceIntervalDays"].as_u64().unwrap_or(1).max(1),
        )),
        "monthly" => {
            let (year, month) = if date.month() == 12 {
                (date.year() + 1, 1)
            } else {
                (date.year(), date.month() + 1)
            };
            let anchor = task["recurrenceAnchorDay"]
                .as_u64()
                .unwrap_or(date.day() as u64);
            if !(1..=31).contains(&anchor) {
                return None;
            }
            (1..=anchor as u32)
                .rev()
                .find_map(|day| NaiveDate::from_ymd_opt(year, month, day))
        }
        _ => None,
    }?;
    Some(next.format("%Y-%m-%d").to_string())
}
pub(super) fn new_record(row: &RecordRow, id: &str, payload: Value) -> WriteRecord {
    let mut result = write(row, payload);
    result.id = match row.id.rsplit_once(':') {
        Some((prefix, _)) => format!("{prefix}:{id}"),
        None => id.into(),
    };
    result.expected_version = Some(0);
    result.source_record_id = Some(id.into());
    result
}
#[allow(clippy::too_many_arguments)]
pub(super) async fn append_next(
    state: &AppState,
    farm: &str,
    row: &RecordRow,
    schedule_row: &RecordRow,
    task: &mut Value,
    schedule: &Value,
    actor: &str,
    stamp: &str,
    writes: &mut Vec<WriteRecord>,
) -> ApiResult<()> {
    if task["recurrence"].as_str().unwrap_or("none") == "none"
        || task["seriesArchived"] == true
        || task["sourceEnabled"] == false
    {
        return Ok(());
    }
    let number = task["occurrenceNumber"].as_u64().unwrap_or(1);
    if task["recurrenceCount"]
        .as_u64()
        .is_some_and(|count| number >= count)
    {
        return Ok(());
    }
    let date = next_date(task).ok_or_else(|| {
        auth::api_error(
            StatusCode::CONFLICT,
            "Repair this task's recurrence before completing it.",
        )
    })?;
    if task["recurrenceEndDate"]
        .as_str()
        .is_some_and(|end| !end.is_empty() && date.as_str() > end)
    {
        return Ok(());
    }
    let series = task["seriesId"]
        .as_str()
        .or(task["id"].as_str())
        .unwrap_or("")
        .to_owned();
    let existing = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner='tasks' AND status='active' AND json_extract(payload_json,'$.seriesId')=? AND json_extract(payload_json,'$.occurrenceNumber')=?")
        .bind(farm).bind(&series).bind((number+1) as i64).fetch_optional(&state.database).await.map_err(auth::internal_error)?;
    task["recurrenceGenerated"] = json!(true);
    task["seriesId"] = json!(series);
    if let Some(existing) = existing {
        let mut next: Value =
            serde_json::from_str(&existing.payload_json).map_err(auth::internal_error)?;
        if next["archived"] == true && next["done"] != true {
            let reopened = next["auditHistory"]
                .as_array()
                .and_then(|items| items.last())
                .is_some_and(|item| item["action"] == "archived-after-reopen");
            if !reopened {
                return Err(auth::api_error(
                    StatusCode::CONFLICT,
                    "The next occurrence was archived. Review the series before completing.",
                ));
            }
            let schedule = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner='scheduling' AND status='active' AND source_record_id=?")
                .bind(farm).bind(next["scheduleId"].as_str().unwrap_or("")).fetch_optional(&state.database).await.map_err(auth::internal_error)?.ok_or_else(|| auth::api_error(StatusCode::CONFLICT,"The next occurrence's schedule needs repair."))?;
            let mut payload: Value =
                serde_json::from_str(&schedule.payload_json).map_err(auth::internal_error)?;
            payload["archived"] = json!(false);
            payload["state"] = json!("open");
            payload["updatedAt"] = json!(stamp);
            next["archived"] = json!(false);
            next["status"] = json!("open");
            next["updatedAt"] = json!(stamp);
            writes.push(write(&existing, next));
            writes.push(write(&schedule, payload));
        }
        return Ok(());
    }
    let id = uuid::Uuid::new_v4().to_string();
    let schedule_id = uuid::Uuid::new_v4().to_string();
    let mut next = task.clone();
    for key in [
        "completionHistory",
        "durationAdjustments",
        "verificationHistory",
        "auditHistory",
    ] {
        next[key] = json!([]);
    }
    for key in ["completedAt", "completedById"] {
        next[key] = Value::Null;
    }
    next["id"] = json!(id);
    next["occurrenceId"] = json!(id);
    next["scheduleId"] = json!(schedule_id);
    next["occurrenceNumber"] = json!(number + 1);
    next["dueDate"] = json!(date);
    next["status"] = json!("open");
    next["done"] = json!(false);
    next["recurrenceGenerated"] = json!(false);
    next["generated"] = json!(true);
    next["verificationState"] = json!("not_required");
    next["createdAt"] = json!(stamp);
    next["updatedAt"] = json!(stamp);
    next["auditHistory"] = json!([{"id":id,"action":"occurrence-generated","actorId":actor,"at":stamp,"detail":format!("Generated from {}", task["occurrenceId"].as_str().unwrap_or(""))}]);
    let mut next_schedule = schedule.clone();
    next_schedule["id"] = json!(schedule_id);
    next_schedule["taskId"] = json!(id);
    next_schedule["occurrenceId"] = json!(id);
    next_schedule["occurrenceNumber"] = json!(number + 1);
    next_schedule["dueDate"] = json!(date);
    next_schedule["seriesId"] = json!(series);
    next_schedule["state"] = json!("open");
    next_schedule["generated"] = json!(true);
    for key in ["completedAt", "completedById"] {
        next_schedule[key] = Value::Null;
    }
    next_schedule["createdAt"] = json!(stamp);
    next_schedule["updatedAt"] = json!(stamp);
    writes.push(new_record(row, &id, next));
    writes.push(new_record(schedule_row, &schedule_id, next_schedule));
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn monthly_recurrence_preserves_anchor_across_february() {
        let mut task =
            json!({"dueDate":"2028-01-31","recurrence":"monthly","recurrenceAnchorDay":31});
        assert_eq!(next_date(&task).as_deref(), Some("2028-02-29"));
        task["dueDate"] = json!("2028-02-29");
        assert_eq!(next_date(&task).as_deref(), Some("2028-03-31"));
    }
}
