//! Read projections for operational work. Owner permission alone is insufficient.
use super::*;
fn contains(payload: &Value, key: &str, participant: &str) -> bool {
    payload[key]
        .as_array()
        .is_some_and(|ids| ids.iter().any(|id| id.as_str() == Some(participant)))
}
fn visible(owner: &str, payload: &Value, participant: &str, child: bool) -> bool {
    match owner {
        "tasks" => {
            contains(payload, "assigneeIds", participant)
                || payload["creatorId"].as_str() == Some(participant)
                || (child && payload["visibility"] == "household")
        }
        "calendar" => {
            contains(payload, "participantIds", participant)
                || (child && payload["visibility"] == "household")
        }
        "scheduling" => {
            contains(payload, "assigneeIds", participant)
                || (child && payload["householdVisible"] == true)
        }
        _ => true,
    }
}
pub(super) async fn project(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    mut records: Vec<RecordView>,
) -> ApiResult<Vec<RecordView>> {
    if matches!(actor.role.as_str(), "owner" | "parent")
        || !records
            .iter()
            .any(|r| matches!(r.owner.as_str(), "tasks" | "calendar" | "scheduling"))
    {
        return Ok(records);
    }
    let rows:Vec<String>=sqlx::query_scalar("SELECT payload_json FROM data_records WHERE farm_context_id=? AND owner='identity' AND status='active'").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let participant = rows
        .iter()
        .filter_map(|raw| serde_json::from_str::<Value>(raw).ok())
        .find_map(|value| {
            value["participants"].as_object().and_then(|items| {
                items
                    .values()
                    .find(|item| {
                        item["accountId"].as_str() == Some(&actor.id) && item["status"] == "active"
                    })
                    .and_then(|item| item["id"].as_str())
                    .map(str::to_owned)
            })
        });
    records.retain(|record| {
        !matches!(record.owner.as_str(), "tasks" | "calendar" | "scheduling")
            || participant.as_ref().is_some_and(|id| {
                visible(&record.owner, &record.payload, id, actor.role == "child")
            })
    });
    for record in &mut records {
        if record.owner == "tasks" {
            if let Some(payload) = record.payload.as_object_mut() {
                payload.remove("managerNotes");
            }
        }
    }
    Ok(records)
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn child_work_visibility_never_includes_unassigned_private_records() {
        assert!(!visible(
            "tasks",
            &json!({"visibility":"private","assigneeIds":["other"]}),
            "child",
            true
        ));
        assert!(visible(
            "tasks",
            &json!({"visibility":"assigned","assigneeIds":["child"]}),
            "child",
            true
        ));
        assert!(visible(
            "tasks",
            &json!({"visibility":"household"}),
            "child",
            true
        ));
        assert!(!visible(
            "tasks",
            &json!({"visibility":"household"}),
            "worker",
            false
        ));
        assert!(!visible(
            "calendar",
            &json!({"visibility":"private","participantIds":[]}),
            "child",
            true
        ));
    }
}
