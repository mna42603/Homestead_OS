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
    let participant = participant_id(state, actor, farm).await?;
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

async fn participant_id(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
) -> ApiResult<Option<String>> {
    let rows:Vec<String>=sqlx::query_scalar("SELECT payload_json FROM data_records WHERE farm_context_id=? AND owner='identity' AND status='active'").bind(farm).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    Ok(rows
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
        }))
}

/// Apply the same row visibility as the final projection before LIMIT and cursor selection.
pub(super) async fn append_visibility(
    state: &AppState,
    actor: &auth::UserRecord,
    farm: &str,
    owner: Option<&str>,
    sql: &mut sqlx::QueryBuilder<'_, Sqlite>,
) -> ApiResult<()> {
    if matches!(actor.role.as_str(), "owner" | "parent") {
        return Ok(());
    }
    let Some(owner @ ("tasks" | "calendar" | "scheduling")) = owner else {
        return Ok(());
    };
    let Some(participant) = participant_id(state, actor, farm).await? else {
        sql.push(" AND 0 = 1");
        return Ok(());
    };
    let array_path = if owner == "calendar" {
        "$.participantIds"
    } else {
        "$.assigneeIds"
    };
    sql.push(" AND ((json_type(payload_json, ")
        .push_bind(array_path)
        .push(") = 'array' AND EXISTS (SELECT 1 FROM json_each(payload_json, ")
        .push_bind(array_path)
        .push(") AS assigned WHERE assigned.type = 'text' AND assigned.value = ")
        .push_bind(participant.clone())
        .push("))");
    if owner == "tasks" {
        sql.push(" OR json_extract(payload_json, '$.creatorId') = ")
            .push_bind(participant);
    }
    if actor.role == "child" {
        sql.push(if owner == "scheduling" {
            " OR json_extract(payload_json, '$.householdVisible') = 1"
        } else {
            " OR json_extract(payload_json, '$.visibility') = 'household'"
        });
    }
    sql.push(")");
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn restricted_pages_apply_visibility_before_limit_and_keep_cursors_stable() {
        let (state, mut actor, farm) = super::super::tests::fixture().await;
        let identity = json!({"participants":{"worker":{"id":"participant:worker","accountId":actor.id,"status":"active"}}});
        let examples = [
            ("identity", "identity", identity),
            (
                "tasks",
                "a-hidden",
                json!({"assigneeIds":["another"],"visibility":"private"}),
            ),
            (
                "tasks",
                "b-visible",
                json!({"assigneeIds":["participant:worker"],"managerNotes":"private"}),
            ),
            ("tasks", "c-hidden", json!({"visibility":"household"})),
            (
                "tasks",
                "d-visible",
                json!({"creatorId":"participant:worker"}),
            ),
            (
                "tasks",
                "e-invalid",
                json!({"assigneeIds":"participant:worker"}),
            ),
        ];
        for (owner, id, payload) in examples {
            sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES (?, ?, ?, 'fixture', 6, ?, ?)")
                .bind(id).bind(&farm).bind(owner).bind(payload.to_string()).bind(&actor.id).execute(&state.database).await.unwrap();
        }
        actor.role = "worker".to_owned();
        async fn page(
            state: &AppState,
            actor: &auth::UserRecord,
            farm: &str,
            after: &str,
        ) -> Vec<String> {
            let mut sql = sqlx::QueryBuilder::<Sqlite>::new(
                "SELECT id FROM data_records WHERE farm_context_id = ",
            );
            sql.push_bind(farm)
                .push(" AND owner = 'tasks' AND status = 'active'");
            append_visibility(state, actor, farm, Some("tasks"), &mut sql)
                .await
                .unwrap();
            sql.push(" AND id > ")
                .push_bind(after)
                .push(" ORDER BY id LIMIT 1");
            sql.build_query_scalar()
                .fetch_all(&state.database)
                .await
                .unwrap()
        }
        assert_eq!(page(&state, &actor, &farm, "").await, vec!["b-visible"]);
        // A concurrent insertion before the cursor cannot duplicate a delivered row.
        sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES ('aa-new', ?, 'tasks', 'fixture', 6, ?, ?)")
            .bind(&farm).bind(json!({"assigneeIds":["participant:worker"]}).to_string()).bind(&actor.id).execute(&state.database).await.unwrap();
        assert_eq!(
            page(&state, &actor, &farm, "b-visible").await,
            vec!["d-visible"]
        );
        assert!(page(&state, &actor, &farm, "d-visible").await.is_empty());
        actor.role = "child".to_owned();
        assert_eq!(
            page(&state, &actor, &farm, "b-visible").await,
            vec!["c-hidden"]
        );
        actor.id = "unlinked-account".to_owned();
        assert!(page(&state, &actor, &farm, "").await.is_empty());
    }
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
