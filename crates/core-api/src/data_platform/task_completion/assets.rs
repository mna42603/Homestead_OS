//! Narrow operational snapshots for assigned work. Never return a Property document.
use super::*;

pub(super) struct Snapshots {
    pub value: Value,
    pub guards: Vec<(String, i64)>,
}

pub(super) async fn current(state: &AppState, farm: &str, task: &Value) -> ApiResult<Snapshots> {
    let mut guards = Vec::new();
    let mut asset = Value::Null;
    if let Some(id) = task["primaryAssetId"].as_str().filter(|id| !id.is_empty()) {
        let (row, payload) = lookup(state, farm, "asset", id).await?;
        if payload["archivedAt"].is_string() || payload["lifecycleStatus"] == "retired" {
            return Err(auth::api_error(
                StatusCode::CONFLICT,
                "The linked asset is retired or archived. Ask a manager to review this work.",
            ));
        }
        guards.push((row.id, row.record_version));
        asset = select(
            &payload,
            &[
                "id",
                "name",
                "assetTypeId",
                "assetTag",
                "conditionRating",
                "lifecycleStatus",
                "currentLocationId",
            ],
        );
    }
    let mut location = Value::Null;
    let mut source = "none";
    for (id, candidate) in [
        (&task["explicitLocationId"], "explicit-task-override"),
        (&asset["currentLocationId"], "primary-asset"),
        (&task["sourceLocationId"], "source-record"),
    ] {
        if let Some(id) = id.as_str().filter(|id| !id.is_empty()) {
            let (row, payload) = lookup(state, farm, "farm-location", id).await?;
            guards.push((row.id, row.record_version));
            location = select(&payload, &["id", "name", "type", "subtype", "active"]);
            source = candidate;
            break;
        }
    }
    Ok(Snapshots {
        value: json!({"assetSnapshot":asset,"locationSnapshot":location,"locationResolutionSource":source}),
        guards,
    })
}

async fn lookup(
    state: &AppState,
    farm: &str,
    kind: &str,
    id: &str,
) -> ApiResult<(RecordRow, Value)> {
    // Assets retain their Accounting authority; locations belong to Property.
    let owner = if kind == "asset" {
        "accounting"
    } else {
        "property"
    };
    let migrated_kind = if kind == "asset" {
        "assets"
    } else {
        "land-features"
    };
    let rows = sqlx::query_as::<_, RecordRow>("SELECT * FROM data_records WHERE farm_context_id=? AND owner=? AND record_type IN (?,?) AND status='active' AND json_extract(payload_json,'$.id')=?")
        .bind(farm).bind(owner).bind(kind).bind(migrated_kind).bind(id).fetch_all(&state.database).await.map_err(auth::internal_error)?;
    if rows.len() != 1 {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "A linked asset or location is unavailable. Ask a manager to repair the reference.",
        ));
    }
    let row = rows.into_iter().next().unwrap();
    let payload = serde_json::from_str(&row.payload_json).map_err(auth::internal_error)?;
    Ok((row, payload))
}

fn select(value: &Value, keys: &[&str]) -> Value {
    Value::Object(
        keys.iter()
            .map(|key| ((*key).to_owned(), value[*key].clone()))
            .collect(),
    )
}

#[cfg(test)]
pub(super) mod tests {
    use super::super::tests::{fixture, request};
    use super::*;
    pub(in super::super) async fn insert(
        state: &AppState,
        farm: &str,
        id: &str,
        kind: &str,
        payload: Value,
    ) {
        let owner = if kind == "asset" {
            "accounting"
        } else {
            "property"
        };
        sqlx::query("INSERT INTO data_records (id,farm_context_id,owner,record_type,schema_version,record_version,status,payload_json,source_record_id,created_at,updated_at) VALUES (?,?,?,?,5,1,'active',?,?,datetime('now'),datetime('now'))")
            .bind(id).bind(farm).bind(owner).bind(kind).bind(payload.to_string()).bind(id).execute(&state.database).await.unwrap();
    }
    pub(in super::super) async fn setup(state: &AppState, farm: &str) {
        insert(state,farm,"asset:test","asset",json!({"id":"asset:test","name":"QA tractor","assetTypeId":"tractor","assetTag":"QA","lifecycleStatus":"active","conditionRating":"good","currentLocationId":"location:test","archivedAt":null,"acquisitionCostCents":999999,"serialNumber":"PRIVATE"})).await;
        insert(state,farm,"location:test","farm-location",json!({"id":"location:test","name":"QA barn","type":"building","subtype":"barn","active":true,"coordinates":"PRIVATE"})).await;
        sqlx::query("UPDATE data_records SET payload_json=json_set(payload_json,'$.primaryAssetId','asset:test','$.assignmentAssetSnapshot.name','Old name','$.assignmentLocationSnapshot.name','Old location') WHERE id='task:test'").execute(&state.database).await.unwrap();
    }
    #[tokio::test]
    async fn assigned_asset_work_captures_current_narrow_snapshots() {
        let (state, worker, farm) = fixture().await;
        setup(&state, &farm).await;
        let (_, task, _, _) = authorized_task(&state, &worker, &farm, "task:test")
            .await
            .unwrap();
        let context = current(&state, &farm, &task).await.unwrap();
        assert_eq!(context.value["assetSnapshot"]["name"], "QA tractor");
        assert!(!context.value.to_string().contains("PRIVATE"));
        execute(&state, &worker, &farm, request()).await.unwrap();
        let row = fetch_record(&state.database, "task:test").await.unwrap();
        let task: Value = serde_json::from_str(&row.payload_json).unwrap();
        assert_eq!(task["assignmentLocationSnapshot"]["name"], "Old location");
        assert_eq!(
            task["completionHistory"][0]["locationSnapshot"]["name"],
            "QA barn"
        );
        assert_eq!(
            task["completionHistory"][0]["locationResolutionSource"],
            "primary-asset"
        );
    }
    #[tokio::test]
    async fn missing_or_retired_asset_cannot_complete() {
        for change in ["DELETE FROM data_records WHERE id='asset:test'", "UPDATE data_records SET payload_json=json_set(payload_json,'$.lifecycleStatus','retired') WHERE id='asset:test'"] {
            let (state,worker,farm)=fixture().await; setup(&state,&farm).await;
            sqlx::query(change).execute(&state.database).await.unwrap();
            assert_eq!(execute(&state,&worker,&farm,request()).await.unwrap_err().0,StatusCode::CONFLICT);
            assert_eq!(fetch_record(&state.database,"task:test").await.unwrap().record_version,1);
        }
    }
    #[tokio::test]
    async fn changed_snapshot_guard_rejects_transaction_before_any_write() {
        let (state, worker, farm) = fixture().await;
        setup(&state, &farm).await;
        let row = fetch_record(&state.database, "task:test").await.unwrap();
        let task: Value = serde_json::from_str(&row.payload_json).unwrap();
        let context = current(&state, &farm, &task).await.unwrap();
        sqlx::query(
            "UPDATE data_records SET record_version=record_version+1 WHERE id='asset:test'",
        )
        .execute(&state.database)
        .await
        .unwrap();
        let command = TransactionRequest {
            operation_id: "guard-test".into(),
            correlation_id: None,
            causation_id: None,
            source_kind: None,
            correction_of_operation_id: None,
            client_id: None,
            farm_context_id: Some(farm.clone()),
            writes: vec![write(&row, task)],
        };
        assert_eq!(
            apply_transaction_inner(
                &state,
                &worker,
                &farm,
                command,
                "update",
                Some(("guard".into(), context.guards))
            )
            .await
            .unwrap_err()
            .0,
            StatusCode::CONFLICT
        );
        assert_eq!(
            fetch_record(&state.database, "task:test")
                .await
                .unwrap()
                .record_version,
            1
        );
    }
}
