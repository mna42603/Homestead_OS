use super::super::assets::tests::{insert, setup as assets};
use super::super::tests::{fixture, request};
use super::*;
async fn setup(state: &AppState, farm: &str, verify: bool) {
    assets(state, farm).await;
    sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$.farmContextId','domain:test','$.source','property','$.sourceRecordId','asset:test','$.sourceRoutineId','plan:test','$.dedupKey','property:asset:test:plan:test:1:actionable','$.verificationRequired',json(?)) WHERE id='task:test'").bind(if verify{"true"}else{"false"}).execute(&state.database).await.unwrap();
    insert(state,farm,"maintenance:test","maintenance-repository",json!({"schemaVersion":1,"plans":[{"id":"plan:test","farmContextId":"domain:test","assetId":"asset:test","title":"QA service","instructions":"Inspect","intervalType":"hours","intervalValue":25,"generation":1,"enabled":true,"archivedAt":null,"verificationRequired":verify,"lastCompletedValue":100,"lastCompletedDate":"2026-09-01","nextDueValue":125,"nextDueDate":null,"outputType":"both","dueTime":"","categoryId":"maintenance","assigneeIds":["participant:test"],"visibility":"assigned","priority":"normal","estimatedMinutes":15,"requiredParts":[],"requiredTools":[],"checklist":["Inspect"]}],"readings":[{"id":"reading:prior","assetId":"asset:test","kind":"hours","value":100}],"history":[],"corrections":[]})).await;
}
fn input() -> CompletionRequest {
    let mut r = request();
    r.completed_local_date = Some(chrono::Utc::now().date_naive().to_string());
    r.maintenance_reading = Some(MaintenanceReading {
        kind: "hours".into(),
        value: 125.0,
    });
    r
}
async fn document(state: &AppState) -> Value {
    serde_json::from_str(
        &fetch_record(&state.database, "maintenance:test")
            .await
            .unwrap()
            .payload_json,
    )
    .unwrap()
}
#[tokio::test]
async fn meter_completion_advances_plan_and_outputs_once_atomically() {
    let (state, worker, farm) = fixture().await;
    setup(&state, &farm, false).await;
    let result = execute(&state, &worker, &farm, input()).await.unwrap();
    assert!(result.records.iter().all(|r| r.owner == "tasks"));
    let doc = document(&state).await;
    assert_eq!(doc["readings"].as_array().unwrap().len(), 2);
    assert_eq!(doc["history"].as_array().unwrap().len(), 1);
    assert_eq!(doc["history"][0]["actualReading"], 125.0);
    assert_eq!(doc["history"][0]["assetSnapshot"]["name"], "QA tractor");
    assert_eq!(doc["plans"][0]["nextDueValue"], 150.0);
    assert_eq!(doc["plans"][0]["generation"], 2);
    assert_eq!(doc["history"][0]["farmContextId"], "domain:test");
    let next = by_key(
        &state,
        &farm,
        "tasks",
        "property:asset:test:plan:test:2:actionable",
    )
    .await
    .unwrap()
    .unwrap();
    let next: Value = serde_json::from_str(&next.payload_json).unwrap();
    assert_eq!(next["completionHistory"], json!([]));
    assert_eq!(next["status"], "open");
    let event = by_key(
        &state,
        &farm,
        "calendar",
        "property:asset:test:plan:test:2:informational",
    )
    .await
    .unwrap()
    .unwrap();
    let event: Value = serde_json::from_str(&event.payload_json).unwrap();
    assert_eq!(event["linkedTaskIds"][0], next["id"]);
    assert_eq!(event["farmContextId"], "domain:test");
    let schedule: String = sqlx::query_scalar(
        "SELECT payload_json FROM data_records WHERE owner='scheduling' AND source_record_id=?",
    )
    .bind(next["scheduleId"].as_str().unwrap())
    .fetch_one(&state.database)
    .await
    .unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&schedule).unwrap()["taskId"],
        next["id"]
    );
    assert!(
        execute(&state, &worker, &farm, input())
            .await
            .unwrap()
            .replayed
    );
    assert_eq!(document(&state).await, doc);
}
#[tokio::test]
async fn invalid_meter_or_missing_schedule_leaves_all_sources_unchanged() {
    for case in ["missing", "decreasing", "wrong-kind", "missing-schedule"] {
        let (state, worker, farm) = fixture().await;
        setup(&state, &farm, false).await;
        let mut r = input();
        match case {
            "missing" => r.maintenance_reading = None,
            "decreasing" => r.maintenance_reading.as_mut().unwrap().value = 99.0,
            "wrong-kind" => r.maintenance_reading.as_mut().unwrap().kind = "mileage".into(),
            _ => {
                sqlx::query("DELETE FROM data_records WHERE id='schedule:test'")
                    .execute(&state.database)
                    .await
                    .unwrap();
            }
        }
        assert!(execute(&state, &worker, &farm, r).await.is_err(), "{case}");
        assert_eq!(
            fetch_record(&state.database, "task:test")
                .await
                .unwrap()
                .record_version,
            1
        );
        assert_eq!(
            fetch_record(&state.database, "maintenance:test")
                .await
                .unwrap()
                .record_version,
            1
        );
        let doc = document(&state).await;
        assert_eq!(doc["readings"].as_array().unwrap().len(), 1);
        assert_eq!(doc["history"], json!([]));
        assert!(by_key(
            &state,
            &farm,
            "tasks",
            "property:asset:test:plan:test:2:actionable"
        )
        .await
        .unwrap()
        .is_none());
    }
}
#[tokio::test]
async fn verification_records_reading_but_defers_history_and_next_work() {
    let (state, worker, farm) = fixture().await;
    setup(&state, &farm, true).await;
    let result = execute(&state, &worker, &farm, input()).await.unwrap();
    assert_eq!(result.records[0].payload["status"], "awaiting_verification");
    let doc = document(&state).await;
    assert_eq!(doc["readings"].as_array().unwrap().len(), 2);
    assert_eq!(doc["history"], json!([]));
    assert_eq!(doc["plans"][0]["generation"], 1);
    assert!(by_key(
        &state,
        &farm,
        "tasks",
        "property:asset:test:plan:test:2:actionable"
    )
    .await
    .unwrap()
    .is_none());
}
#[test]
fn calendar_and_seasonal_dates_match_source_authority() {
    let date = NaiveDate::from_ymd_opt(2028, 2, 28).unwrap();
    assert_eq!(
        next_date(&json!({"intervalType":"calendar","intervalValue":2}), date).unwrap(),
        "2028-03-01"
    );
    assert_eq!(
        next_date(
            &json!({"intervalType":"seasonal","recurrenceAnchor":"2024-02-29"}),
            NaiveDate::from_ymd_opt(2027, 3, 1).unwrap()
        )
        .unwrap(),
        "2028-02-29"
    );
    assert_eq!(
        next_date(
            &json!({"intervalType":"seasonal","recurrenceAnchor":"2024-02-29"}),
            NaiveDate::from_ymd_opt(2026, 3, 1).unwrap()
        )
        .unwrap(),
        "2027-03-01"
    );
}

#[tokio::test]
async fn reopen_reuses_archived_outputs_and_retains_both_history_entries() {
    let (state, worker, farm) = fixture().await;
    setup(&state, &farm, false).await;
    execute(&state, &worker, &farm, input()).await.unwrap();
    let next = by_key(
        &state,
        &farm,
        "tasks",
        "property:asset:test:plan:test:2:actionable",
    )
    .await
    .unwrap()
    .unwrap();
    let event = by_key(
        &state,
        &farm,
        "calendar",
        "property:asset:test:plan:test:2:informational",
    )
    .await
    .unwrap()
    .unwrap();
    // Reproduce the existing manager reopen command's persisted source state.
    sqlx::query("UPDATE data_records SET record_version=record_version+1,payload_json=json_set(payload_json,'$.done',json('false'),'$.status','open') WHERE id='task:test'").execute(&state.database).await.unwrap();
    sqlx::query("UPDATE data_records SET record_version=record_version+1,payload_json=json_set(payload_json,'$.plans[0].generation',1) WHERE id='maintenance:test'").execute(&state.database).await.unwrap();
    for id in [&next.id, &event.id] {
        sqlx::query("UPDATE data_records SET record_version=record_version+1,payload_json=json_set(payload_json,'$.archived',json('true'),'$.status','archived') WHERE id=?").bind(id).execute(&state.database).await.unwrap();
    }
    let mut again = input();
    again.operation_id = "completion:again".into();
    again.expected_version = 3;
    execute(&state, &worker, &farm, again).await.unwrap();
    let restored = by_key(
        &state,
        &farm,
        "tasks",
        "property:asset:test:plan:test:2:actionable",
    )
    .await
    .unwrap()
    .unwrap();
    assert_eq!(restored.id, next.id);
    assert_eq!(
        serde_json::from_str::<Value>(&restored.payload_json).unwrap()["archived"],
        false
    );
    let restored = by_key(
        &state,
        &farm,
        "calendar",
        "property:asset:test:plan:test:2:informational",
    )
    .await
    .unwrap()
    .unwrap();
    assert_eq!(restored.id, event.id);
    assert_eq!(
        serde_json::from_str::<Value>(&restored.payload_json).unwrap()["archived"],
        false
    );
    let doc = document(&state).await;
    assert_eq!(doc["history"].as_array().unwrap().len(), 2);
    assert_eq!(doc["readings"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn changed_future_assignee_is_not_exposed_to_current_worker() {
    let (state, worker, farm) = fixture().await;
    setup(&state, &farm, false).await;
    sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$.plans[0].assigneeIds',json('[\"another-participant\"]')) WHERE id='maintenance:test'").execute(&state.database).await.unwrap();
    let result = execute(&state, &worker, &farm, input()).await.unwrap();
    assert_eq!(result.records.len(), 1);
    assert_eq!(result.records[0].payload["id"], "task:test");
}

#[tokio::test]
async fn migrated_source_record_types_keep_their_existing_authorities() {
    let (state, worker, farm) = fixture().await;
    setup(&state, &farm, false).await;
    for (id, kind) in [
        ("asset:test", "assets"),
        ("location:test", "land-features"),
        ("maintenance:test", "property-maintenance"),
    ] {
        sqlx::query("UPDATE data_records SET record_type=? WHERE id=?")
            .bind(kind)
            .bind(id)
            .execute(&state.database)
            .await
            .unwrap();
    }
    execute(&state, &worker, &farm, input()).await.unwrap();
    assert_eq!(
        fetch_record(&state.database, "asset:test")
            .await
            .unwrap()
            .owner,
        "accounting"
    );
    assert_eq!(document(&state).await["plans"][0]["generation"], 2);
}
