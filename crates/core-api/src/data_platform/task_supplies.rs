//! Reservation effects belong to the same transaction as the work transition.
use super::*;
use serde_json::json;

pub(super) async fn append_effects(
    transaction: &mut Transaction<'_, Sqlite>,
    farm: &str,
    writes: &mut Vec<WriteRecord>,
) -> ApiResult<()> {
    let transitions: Vec<(String, bool)> = writes
        .iter()
        .filter(|w| w.owner == "tasks")
        .filter_map(|w| {
            let task = &w.payload;
            let completed = task["done"] == true
                || matches!(
                    task["status"].as_str(),
                    Some("completed" | "awaiting_verification")
                );
            let cancelled = w.status.as_deref() == Some("deleted")
                || task["archived"] == true
                || matches!(task["status"].as_str(), Some("cancelled" | "archived"));
            if !completed && !cancelled {
                return None;
            }
            task["id"]
                .as_str()
                .map(|id| (id.to_owned(), completed && !cancelled))
        })
        .collect();
    if transitions.is_empty() {
        return Ok(());
    }
    let rows = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner='inventory' AND record_type='inventory-reservation' AND status='active'")
        .bind(farm).fetch_all(&mut **transaction).await.map_err(auth::internal_error)?;
    for row in rows {
        let mut reservation: Value =
            serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?;
        if reservation["status"] != "active" {
            continue;
        }
        let Some((task_id, consume)) = transitions
            .iter()
            .find(|(id, _)| reservation["taskId"].as_str() == Some(id.as_str()))
        else {
            continue;
        };
        if writes.iter().any(|w| w.id == row.id) {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "Change reserved supplies before completing or cancelling work.",
            ));
        }
        let stamp = chrono::Utc::now().to_rfc3339();
        reservation["status"] = json!(if *consume { "fulfilled" } else { "released" });
        reservation["resolvedAt"] = json!(stamp);
        if *consume {
            let id = format!("inventory:transaction:task-use:{}", row.id);
            let payload = json!({"id":id,"kind":"consumption","direction":"decrease","itemId":reservation["itemId"],"lotId":reservation["lotId"],"locationId":reservation["locationId"],"quantity":reservation["quantity"],"reservationId":row.id,"taskId":task_id,"occurredAt":stamp,"reason":"Reserved supplies used for completed work."});
            writes.push(WriteRecord {
                id,
                owner: "inventory".into(),
                record_type: "inventory-transaction".into(),
                schema_version: 5,
                expected_version: Some(0),
                status: Some("active".into()),
                payload,
                source_owner: Some("tasks".into()),
                source_record_id: Some(task_id.clone()),
                source_routine_id: None,
            });
        }
        writes.push(WriteRecord {
            id: row.id,
            owner: row.owner,
            record_type: row.record_type,
            schema_version: row.schema_version,
            expected_version: Some(row.record_version),
            status: Some("active".into()),
            payload: reservation,
            source_owner: row.source_owner,
            source_record_id: row.source_record_id,
            source_routine_id: row.source_routine_id,
        });
    }
    Ok(())
}
