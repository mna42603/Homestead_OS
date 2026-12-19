//! Record the actual stage date through the existing Garden document authority.
use super::*;

pub(super) async fn append_actual_date(
    state: &AppState,
    farm: &str,
    task: &Value,
    date: Option<&str>,
    writes: &mut Vec<WriteRecord>,
    guards: &mut Vec<(String, i64)>,
) -> ApiResult<()> {
    if task["source"] != "garden" {
        return Ok(());
    }
    let date = date
        .and_then(|value| chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d").ok())
        .filter(|date| (*date - chrono::Utc::now().date_naive()).num_days().abs() <= 1)
        .ok_or_else(|| {
            auth::api_error(StatusCode::BAD_REQUEST, "Supply today's local work date.")
        })?;
    let rows = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner='garden' AND record_type='garden-records' AND status='active' AND (json_extract(payload_json,'$.plans[0].id')=? OR json_extract(payload_json,'$.mitigationPlans[0].id')=? OR (json_type(payload_json,'$._gardenDocumentPart') IS NULL AND json_type(payload_json,'$._gardenDocumentParts') IS NULL))")
        .bind(farm).bind(task["sourceRecordId"].as_str().unwrap_or("")).bind(task["sourceRecordId"].as_str().unwrap_or("")).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    let mut matched = None;
    let mut mitigation_guard = None;
    for row in rows {
        let mut document: Value =
            serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?;
        if let Some(plan) = document["mitigationPlans"].as_array().and_then(|plans| {
            plans
                .iter()
                .find(|plan| plan["id"].is_string() && plan["id"] == task["sourceRecordId"])
        }) {
            if matched.is_some()
                || mitigation_guard.is_some()
                || !matches!(plan["status"].as_str(), Some("accepted" | "completed"))
                || plan["taskId"] != task["id"]
                || plan["scheduleId"] != task["scheduleId"]
                || plan["mitigationId"] != task["sourceRoutineId"]
            {
                return Err(auth::api_error(
                    StatusCode::CONFLICT,
                    "The Garden mitigation no longer matches this work.",
                ));
            }
            // Mitigation treatment evidence has its own form; task completion
            // must not invent a treatment, product, or application record.
            mitigation_guard = Some((row.id.clone(), row.record_version));
            continue;
        }
        let Some(plan) = document["plans"].as_array_mut().and_then(|plans| {
            plans
                .iter_mut()
                .find(|plan| plan["id"].is_string() && plan["id"] == task["sourceRecordId"])
        }) else {
            continue;
        };
        if matched.is_some()
            || mitigation_guard.is_some()
            || !matches!(plan["status"].as_str(), Some("accepted" | "active"))
        {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "The Garden plan is unavailable for completion.",
            ));
        }
        let stage = plan["stages"]
            .as_array_mut()
            .and_then(|stages| {
                stages.iter_mut().find(|stage| {
                    stage["stageId"].is_string() && stage["stageId"] == task["sourceRoutineId"]
                })
            })
            .ok_or_else(|| {
                auth::api_error(StatusCode::CONFLICT, "The Garden stage is unavailable.")
            })?;
        if stage["taskId"] != task["id"]
            || stage["scheduleId"] != task["scheduleId"]
            || stage["enabled"] != true
        {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "The Garden stage no longer matches this task.",
            ));
        }
        // Existing actuals are historical evidence, including after reopen.
        if stage["actualDate"].as_str().is_none_or(str::is_empty) {
            stage["actualDate"] = json!(date.format("%Y-%m-%d").to_string());
        }
        plan["updatedAt"] = json!(chrono::Utc::now().to_rfc3339());
        matched = Some(write(&row, document));
    }
    if let Some(guard) = mitigation_guard {
        guards.push(guard);
        return Ok(());
    }
    writes.push(matched.ok_or_else(|| {
        auth::api_error(
            StatusCode::CONFLICT,
            "The Garden plan is unavailable; no completion was saved.",
        )
    })?);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::tests::{fixture, request};
    use super::*;

    #[tokio::test]
    async fn partitioned_plan_completion_preserves_header_and_unrelated_history() {
        let (state, worker, farm) = fixture().await;
        setup(&state, &farm, "accepted", None).await;
        sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$._gardenDocumentPart',json('{\"name\":\"plans\",\"position\":0}')) WHERE id='garden:test'")
            .execute(&state.database).await.unwrap();
        for (id, payload) in [
            (
                "garden:header",
                json!({"schemaVersion":2,"plans":[],"_gardenDocumentParts":{"version":1,"arrays":["plans"]}}),
            ),
            (
                "garden:other",
                json!({"_gardenDocumentPart":{"name":"plans","position":1},"plans":[{"id":"unrelated","status":"completed","notes":"Preserve original history"}]}),
            ),
        ] {
            sqlx::query("INSERT INTO data_records (id,farm_context_id,owner,record_type,schema_version,record_version,status,payload_json,created_at,updated_at) VALUES (?,?,'garden','garden-records',5,1,'active',?,datetime('now'),datetime('now'))")
                .bind(id).bind(&farm).bind(payload.to_string()).execute(&state.database).await.unwrap();
        }
        let mut input = request();
        input.completed_local_date = Some(chrono::Utc::now().date_naive().to_string());
        execute(&state, &worker, &farm, input).await.unwrap();
        assert_eq!(
            fetch_record(&state.database, "garden:header")
                .await
                .unwrap()
                .record_version,
            1
        );
        assert_eq!(
            fetch_record(&state.database, "garden:other")
                .await
                .unwrap()
                .record_version,
            1
        );
        let changed = fetch_record(&state.database, "garden:test").await.unwrap();
        assert_eq!(changed.record_version, 2);
        let payload: Value = serde_json::from_str(&changed.payload_json).unwrap();
        assert!(payload["plans"][0]["stages"][0]["actualDate"].is_string());
        assert_eq!(payload["_gardenDocumentPart"]["name"], "plans");
    }

    #[tokio::test]
    async fn mitigation_work_validates_source_without_inventing_treatment_evidence() {
        let (state, worker, farm) = fixture().await;
        setup(&state, &farm, "accepted", None).await;
        let document = json!({"plans":[],"mitigationPlans":[{"id":"plan:test","status":"accepted","taskId":"task:test","scheduleId":"schedule:test","mitigationId":"plant","treatmentNotes":"","completedAt":null}]});
        sqlx::query("UPDATE data_records SET payload_json=? WHERE id='garden:test'")
            .bind(document.to_string())
            .execute(&state.database)
            .await
            .unwrap();
        let mut input = request();
        input.completed_local_date = Some(chrono::Utc::now().date_naive().to_string());
        execute(&state, &worker, &farm, input).await.unwrap();
        let saved = fetch_record(&state.database, "garden:test").await.unwrap();
        assert_eq!(saved.record_version, 1);
        assert_eq!(
            serde_json::from_str::<Value>(&saved.payload_json).unwrap(),
            document
        );
    }

    async fn setup(state: &AppState, farm: &str, status: &str, actual: Option<&str>) {
        sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$.source','garden','$.sourceRecordId','plan:test','$.sourceRoutineId','plant') WHERE id='task:test'")
            .execute(&state.database).await.unwrap();
        let document = json!({"plans":[{"id":"plan:test","status":status,"stages":[{"stageId":"plant","taskId":"task:test","scheduleId":"schedule:test","enabled":true,"actualDate":actual},{"stageId":"harvest","actualDate":null}]}],"placements":[{"id":"placement:untouched"}]});
        sqlx::query("INSERT INTO data_records (id,farm_context_id,owner,record_type,schema_version,record_version,status,payload_json,created_at,updated_at) VALUES ('garden:test',?,'garden','garden-records',5,1,'active',?,datetime('now'),datetime('now'))")
            .bind(farm).bind(document.to_string()).execute(&state.database).await.unwrap();
    }
    #[tokio::test]
    async fn assigned_garden_work_updates_actual_once_without_exposing_source() {
        let (state, worker, farm) = fixture().await;
        setup(&state, &farm, "accepted", None).await;
        let mut input = request();
        let date = chrono::Utc::now().date_naive().to_string();
        input.completed_local_date = Some(date.clone());
        let result = execute(&state, &worker, &farm, input).await.unwrap();
        assert!(result.records.iter().all(|row| row.owner == "tasks"));
        let saved = fetch_record(&state.database, "garden:test").await.unwrap();
        let document: Value = serde_json::from_str(&saved.payload_json).unwrap();
        assert_eq!(document["plans"][0]["stages"][0]["actualDate"], date);
        assert!(document["plans"][0]["stages"][1]["actualDate"].is_null());
        assert_eq!(document["placements"][0]["id"], "placement:untouched");
        let mut input = request();
        input.completed_local_date = Some(date);
        assert!(
            execute(&state, &worker, &farm, input)
                .await
                .unwrap()
                .replayed
        );
        assert_eq!(
            fetch_record(&state.database, "garden:test")
                .await
                .unwrap()
                .record_version,
            2
        );
    }
    #[tokio::test]
    async fn cancelled_or_mislinked_garden_plan_rolls_back_every_record() {
        for status in ["cancelled", "accepted"] {
            let (state, worker, farm) = fixture().await;
            setup(&state, &farm, status, None).await;
            if status == "accepted" {
                sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$.plans[0].stages[0].taskId','other-task') WHERE id='garden:test'").execute(&state.database).await.unwrap();
            }
            let mut input = request();
            input.completed_local_date = Some(chrono::Utc::now().date_naive().to_string());
            assert_eq!(
                execute(&state, &worker, &farm, input).await.unwrap_err().0,
                StatusCode::CONFLICT
            );
            for id in ["task:test", "schedule:test", "garden:test"] {
                assert_eq!(
                    fetch_record(&state.database, id)
                        .await
                        .unwrap()
                        .record_version,
                    1
                );
            }
        }
    }
    #[tokio::test]
    async fn existing_actual_is_preserved_and_invalid_date_rejected() {
        let (state, worker, farm) = fixture().await;
        setup(&state, &farm, "active", Some("2026-09-01")).await;
        let mut input = request();
        input.completed_local_date = Some("2026-02-30".into());
        assert_eq!(
            execute(&state, &worker, &farm, input).await.unwrap_err().0,
            StatusCode::BAD_REQUEST
        );
        let mut input = request();
        input.completed_local_date = Some(chrono::Utc::now().date_naive().to_string());
        execute(&state, &worker, &farm, input).await.unwrap();
        let saved = fetch_record(&state.database, "garden:test").await.unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&saved.payload_json).unwrap()["plans"][0]["stages"][0]
                ["actualDate"],
            "2026-09-01"
        );
    }
}
