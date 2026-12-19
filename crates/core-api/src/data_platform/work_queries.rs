//! Filtered operational reads never imply that an owner's history is hydrated.
use super::*;

pub(super) enum WorkFilter {
    All,
    CurrentTasks,
    CompletedTasks,
    ArchivedTasks,
    Calendar {
        from: String,
        through: String,
        tasks: bool,
        archived: bool,
    },
}

impl WorkFilter {
    pub(super) fn parse(query: &RecordQuery) -> ApiResult<Self> {
        let invalid = || {
            auth::api_error(
                StatusCode::BAD_REQUEST,
                "Select current Tasks or a valid inclusive Calendar date range.",
            )
        };
        match query.work_view.as_deref() {
            None if query.from_date.is_none()
                && query.through_date.is_none()
                && query.archived.is_none()
                && query.category_id.is_none()
                && query.participant_id.is_none()
                && query.asset_id.is_none()
                && query.location_id.is_none()
                && query.maintenance_only.is_none() =>
            {
                Ok(Self::All)
            }
            Some("current")
                if query.owner.as_deref() == Some("tasks")
                    && query.archived.is_none()
                    && query.from_date.is_none()
                    && query.through_date.is_none()
                    && query
                        .status
                        .as_deref()
                        .is_none_or(|status| status == "active") =>
            {
                Ok(Self::CurrentTasks)
            }
            Some("completed" | "archived")
                if query.owner.as_deref() == Some("tasks")
                    && query.archived.is_none()
                    && query.from_date.is_none()
                    && query.through_date.is_none()
                    && query
                        .status
                        .as_deref()
                        .is_none_or(|value| value == "active") =>
            {
                Ok(if query.work_view.as_deref() == Some("completed") {
                    Self::CompletedTasks
                } else {
                    Self::ArchivedTasks
                })
            }
            Some("calendar")
                if matches!(query.owner.as_deref(), Some("calendar" | "tasks"))
                    && query
                        .status
                        .as_deref()
                        .is_none_or(|status| status == "active") =>
            {
                let from = query.from_date.as_deref().ok_or_else(invalid)?;
                let through = query.through_date.as_deref().ok_or_else(invalid)?;
                for value in [from, through] {
                    let date = chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d")
                        .map_err(|_| invalid())?;
                    if date.format("%Y-%m-%d").to_string() != value {
                        return Err(invalid());
                    }
                }
                if from > through {
                    return Err(invalid());
                }
                Ok(Self::Calendar {
                    from: from.to_owned(),
                    through: through.to_owned(),
                    tasks: query.owner.as_deref() == Some("tasks"),
                    archived: query.archived.unwrap_or(false),
                })
            }
            _ => Err(invalid()),
        }
    }

    pub(super) fn append(&self, sql: &mut sqlx::QueryBuilder<'_, Sqlite>) {
        match self {
            Self::All => {}
            Self::CurrentTasks => {
                // No lower date bound: every unfinished overdue task remains discoverable.
                // Legacy tasks without status use done, matching migrateTask.
                sql.push(" AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 0 AND COALESCE(json_extract(payload_json, '$.status'), CASE WHEN json_extract(payload_json, '$.done') = 1 THEN 'completed' ELSE 'open' END) NOT IN ('completed', 'cancelled', 'archived')");
            }
            Self::CompletedTasks => {
                sql.push(" AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 0 AND COALESCE(json_extract(payload_json, '$.status'), CASE WHEN json_extract(payload_json, '$.done') = 1 THEN 'completed' ELSE 'open' END) = 'completed'");
            }
            Self::ArchivedTasks => {
                sql.push(" AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 1");
            }
            Self::Calendar {
                from,
                through,
                tasks,
                archived,
            } => {
                sql.push(if *archived {
                    " AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 1"
                } else {
                    " AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 0"
                });
                if *tasks {
                    sql.push(" AND json_extract(payload_json, '$.dueDate') >= ")
                        .push_bind(from.clone())
                        .push(" AND json_extract(payload_json, '$.dueDate') <= ")
                        .push_bind(through.clone());
                    return;
                }
                sql.push(" AND json_extract(payload_json, '$.startDate') <= ")
                    .push_bind(through.clone());
                // A recurring series is an anchor, not a single historical occurrence.
                // Keep anchors; the established occurrence projector expands the window.
                sql.push(" AND (COALESCE(json_extract(payload_json, '$.recurrence'), 'none') <> 'none' OR MAX(COALESCE(json_extract(payload_json, '$.startDate'), ''), COALESCE(json_extract(payload_json, '$.endDate'), '')) >= ").push_bind(from.clone()).push(")");
            }
        }
    }
}

pub(super) fn append_filters(query: &RecordQuery, sql: &mut sqlx::QueryBuilder<'_, Sqlite>) {
    if query.work_view.is_none() {
        return;
    }
    if let Some(category) = &query.category_id {
        sql.push(" AND json_extract(payload_json, '$.categoryId') = ")
            .push_bind(category.clone());
    }
    if let Some(participant) = &query.participant_id {
        let path = if query.owner.as_deref() == Some("calendar") {
            "$.participantIds"
        } else {
            "$.assigneeIds"
        };
        sql.push(" AND EXISTS (SELECT 1 FROM json_each(payload_json, ")
            .push_bind(path)
            .push(") WHERE value = ")
            .push_bind(participant.clone())
            .push(")");
    }
    if query.maintenance_only == Some(true) {
        sql.push(" AND json_extract(payload_json, '$.source') = 'property' AND json_extract(payload_json, '$.sourceRoutineId') LIKE 'maintenance-plan:%'");
    }
    if let Some(asset) = &query.asset_id {
        sql.push(" AND (json_extract(payload_json, '$.primaryAssetId') = ").push_bind(asset.clone()).push(" OR EXISTS (SELECT 1 FROM json_each(payload_json, '$.relatedAssetIds') WHERE value = ").push_bind(asset.clone()).push("))");
    }
    if let Some(location) = &query.location_id {
        sql.push(" AND COALESCE(NULLIF(json_extract(payload_json, '$.explicitLocationId'), ''), (SELECT NULLIF(json_extract(a.payload_json, '$.currentLocationId'), '') FROM data_records a WHERE a.farm_context_id = data_records.farm_context_id AND a.owner = 'accounting' AND a.status = 'active' AND a.record_type IN ('asset', 'assets') AND json_extract(a.payload_json, '$.id') = json_extract(data_records.payload_json, '$.primaryAssetId') ORDER BY a.id LIMIT 1), NULLIF(json_extract(payload_json, '$.sourceLocationId'), '')) = ").push_bind(location.clone());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn query(value: Value) -> RecordQuery {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn rejects_ambiguous_or_invalid_filters() {
        for value in [
            json!({"owner":"tasks","fromDate":"2026-09-01"}),
            json!({"owner":"accounting","workView":"current"}),
            json!({"owner":"tasks","workView":"current","status":"deleted"}),
            json!({"owner":"tasks","workView":"current","archived":true}),
            json!({"owner":"tasks","categoryId":"garden"}),
            json!({"owner":"calendar","workView":"calendar","fromDate":"2026-02-30","throughDate":"2026-03-01"}),
            json!({"owner":"calendar","workView":"calendar","fromDate":"2026-09-20","throughDate":"2026-09-19"}),
            json!({"owner":"calendar","workView":"calendar","fromDate":"2026-9-01","throughDate":"2026-09-19"}),
        ] {
            assert!(WorkFilter::parse(&query(value)).is_err());
        }
    }

    #[tokio::test]
    async fn history_and_calendar_task_filters_run_before_page_limit() {
        let (state, actor, farm) = super::super::tests::fixture().await;
        for (id, payload) in [
            (
                "a-hidden",
                json!({"done":true,"categoryId":"other","dueDate":"2026-09-19"}),
            ),
            (
                "b-completed",
                json!({"done":true,"categoryId":"garden","dueDate":"2026-09-19","assigneeIds":["worker"],"relatedAssetIds":["tractor"]}),
            ),
            (
                "c-maintenance",
                json!({"done":false,"categoryId":"garden","dueDate":"2026-09-20","source":"property","sourceRoutineId":"maintenance-plan:test","primaryAssetId":"tractor","explicitLocationId":"shed"}),
            ),
            (
                "d-archived",
                json!({"done":false,"archived":true,"dueDate":"2026-09-20"}),
            ),
            ("e-outside", json!({"done":false,"dueDate":"2026-09-21"})),
        ] {
            sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES (?, ?, 'tasks', 'fixture', 6, ?, ?)")
                .bind(id).bind(&farm).bind(payload.to_string()).bind(&actor.id).execute(&state.database).await.unwrap();
        }
        for (input, expected) in [
            (
                json!({"owner":"tasks","workView":"completed","categoryId":"garden","participantId":"worker","assetId":"tractor"}),
                "b-completed",
            ),
            (
                json!({"owner":"tasks","workView":"current","maintenanceOnly":true,"assetId":"tractor","locationId":"shed"}),
                "c-maintenance",
            ),
            (json!({"owner":"tasks","workView":"archived"}), "d-archived"),
            (
                json!({"owner":"tasks","workView":"calendar","fromDate":"2026-09-20","throughDate":"2026-09-20"}),
                "c-maintenance",
            ),
            (
                json!({"owner":"tasks","workView":"calendar","fromDate":"2026-09-20","throughDate":"2026-09-20","archived":true}),
                "d-archived",
            ),
        ] {
            let query = query(input);
            let mut sql = sqlx::QueryBuilder::<Sqlite>::new(
                "SELECT id FROM data_records WHERE farm_context_id = ",
            );
            sql.push_bind(&farm)
                .push(" AND owner = 'tasks' AND status = 'active'");
            WorkFilter::parse(&query).unwrap().append(&mut sql);
            append_filters(&query, &mut sql);
            sql.push(" ORDER BY id LIMIT 1");
            let ids: Vec<String> = sql
                .build_query_scalar()
                .fetch_all(&state.database)
                .await
                .unwrap();
            assert_eq!(ids, vec![expected]);
        }
    }

    #[tokio::test]
    async fn current_tasks_keep_old_unfinished_work_and_calendar_keeps_series_and_overlaps() {
        let (state, actor, farm) = super::super::tests::fixture().await;
        let examples = [
            (
                "tasks",
                "old-open",
                json!({"dueDate":"2016-01-01","done":false}),
            ),
            (
                "tasks",
                "verify",
                json!({"done":true,"status":"awaiting_verification"}),
            ),
            ("tasks", "rework", json!({"status":"needs_rework"})),
            ("tasks", "finished", json!({"done":true})),
            ("tasks", "cancelled", json!({"status":"cancelled"})),
            ("tasks", "archived", json!({"archived":true})),
            (
                "calendar",
                "old-series",
                json!({"startDate":"2016-01-01","recurrence":"weekly"}),
            ),
            (
                "calendar",
                "overlap",
                json!({"startDate":"2026-09-01","endDate":"2026-09-19"}),
            ),
            ("calendar", "edge", json!({"startDate":"2026-09-20"})),
            ("calendar", "past", json!({"startDate":"2016-01-01"})),
            (
                "calendar",
                "future",
                json!({"startDate":"2026-09-21","recurrence":"daily"}),
            ),
            (
                "calendar",
                "archived-event",
                json!({"startDate":"2026-09-19","archived":true}),
            ),
        ];
        for (owner, id, payload) in examples {
            sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES (?, ?, ?, 'fixture', 6, ?, ?)")
                .bind(id).bind(&farm).bind(owner).bind(payload.to_string()).bind(&actor.id).execute(&state.database).await.unwrap();
        }
        for (input, expected) in [
            (
                json!({"owner":"tasks","workView":"current"}),
                vec!["old-open", "rework", "verify"],
            ),
            (
                json!({"owner":"calendar","workView":"calendar","fromDate":"2026-09-19","throughDate":"2026-09-20"}),
                vec!["edge", "old-series", "overlap"],
            ),
        ] {
            let query = query(input);
            let mut sql = sqlx::QueryBuilder::<Sqlite>::new(
                "SELECT id FROM data_records WHERE farm_context_id = ",
            );
            sql.push_bind(&farm)
                .push(" AND owner = ")
                .push_bind(query.owner.clone().unwrap())
                .push(" AND status = 'active'");
            WorkFilter::parse(&query).unwrap().append(&mut sql);
            sql.push(" ORDER BY id LIMIT 500");
            let ids: Vec<String> = sql
                .build_query_scalar()
                .fetch_all(&state.database)
                .await
                .unwrap();
            assert_eq!(ids, expected);
            let mut plan = sqlx::QueryBuilder::<Sqlite>::new("EXPLAIN QUERY PLAN SELECT id, payload_json FROM data_records WHERE farm_context_id = ");
            plan.push_bind(&farm)
                .push(" AND owner = ")
                .push_bind(query.owner.clone().unwrap())
                .push(" AND status = 'active'");
            WorkFilter::parse(&query).unwrap().append(&mut plan);
            plan.push(" AND id > '' ORDER BY id LIMIT 100");
            let steps: Vec<(i64, i64, i64, String)> = plan
                .build_query_as()
                .fetch_all(&state.database)
                .await
                .unwrap();
            let index = if query.owner.as_deref() == Some("tasks") {
                "data_records_current_tasks_page_idx"
            } else {
                "data_records_calendar_window_page_idx"
            };
            assert!(steps.iter().any(|step| step.3.contains(index)), "{steps:?}");
        }
        // Completion and reopen must enter/leave the partial index automatically.
        for (payload, present) in [
            (json!({"done":true,"status":"completed"}), false),
            (json!({"done":false,"status":"open"}), true),
        ] {
            sqlx::query("UPDATE data_records SET payload_json = ? WHERE id = 'old-open'")
                .bind(payload.to_string())
                .execute(&state.database)
                .await
                .unwrap();
            let mut sql = sqlx::QueryBuilder::<Sqlite>::new(
                "SELECT id FROM data_records WHERE owner = 'tasks' AND status = 'active'",
            );
            WorkFilter::CurrentTasks.append(&mut sql);
            let ids: Vec<String> = sql
                .build_query_scalar()
                .fetch_all(&state.database)
                .await
                .unwrap();
            assert_eq!(ids.iter().any(|id| id == "old-open"), present);
        }
    }
}
