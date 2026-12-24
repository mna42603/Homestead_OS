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
                    // Visible-window tasks stay on their due dates. Unfinished overdue
                    // work remains discoverable even when its due date is older than
                    // the requested Calendar range.
                    sql.push(" AND ((json_extract(payload_json, '$.dueDate') >= ")
                        .push_bind(from.clone())
                        .push(" AND json_extract(payload_json, '$.dueDate') <= ")
                        .push_bind(through.clone())
                        .push(")");
                    if !*archived {
                        sql.push(" OR (json_extract(payload_json, '$.dueDate') < ")
                            .push_bind(from.clone())
                            .push(" AND COALESCE(json_extract(payload_json, '$.status'), CASE WHEN json_extract(payload_json, '$.done') = 1 THEN 'completed' ELSE 'open' END) NOT IN ('completed', 'cancelled', 'archived'))");
                    }
                    sql.push(")");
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

pub(super) fn search_term(query: &RecordQuery) -> ApiResult<Option<String>> {
    let Some(raw) = query.search.as_deref() else {
        return Ok(None);
    };
    let term = raw.trim();
    if term.is_empty() || term.len() > 80 || query.owner.is_none() {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Search needs one authorized owner and 1 to 80 characters.",
        ));
    }
    Ok(Some(term.to_owned()))
}

pub(super) fn append_search(
    query: &RecordQuery,
    sql: &mut sqlx::QueryBuilder<'_, Sqlite>,
) -> ApiResult<()> {
    let Some(term) = search_term(query)? else {
        return Ok(());
    };
    let escaped = term
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    sql.push(" AND lower(payload_json) LIKE lower(")
        .push_bind(format!("%{escaped}%"))
        .push(") ESCAPE '\\'");
    Ok(())
}

pub(super) fn projected_payload_matches(payload: &Value, term: &str) -> bool {
    payload
        .to_string()
        .to_lowercase()
        .contains(&term.to_lowercase())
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
            (
                "0-overdue",
                json!({"done":false,"dueDate":"2016-01-01","title":"Overdue fence repair"}),
            ),
            (
                "f-finished-old",
                json!({"done":true,"dueDate":"2016-01-02","title":"Finished old work"}),
            ),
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
                "0-overdue",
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

    #[tokio::test]
    async fn calendar_task_pages_keep_unfinished_overdue_work() {
        let (state, actor, farm) = super::super::tests::fixture().await;
        for (id, payload) in [
            (
                "old-open",
                json!({"dueDate":"2016-01-01","done":false,"title":"Overdue gate latch"}),
            ),
            (
                "old-done",
                json!({"dueDate":"2016-01-02","done":true,"title":"Finished gate latch"}),
            ),
            (
                "in-window",
                json!({"dueDate":"2026-09-20","done":true,"title":"Window task"}),
            ),
        ] {
            sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES (?, ?, 'tasks', 'fixture', 6, ?, ?)")
                .bind(id).bind(&farm).bind(payload.to_string()).bind(&actor.id).execute(&state.database).await.unwrap();
        }
        let query = query(
            json!({"owner":"tasks","workView":"calendar","fromDate":"2026-09-20","throughDate":"2026-09-20"}),
        );
        let mut sql = sqlx::QueryBuilder::<Sqlite>::new(
            "SELECT id FROM data_records WHERE farm_context_id = ",
        );
        sql.push_bind(&farm)
            .push(" AND owner = 'tasks' AND status = 'active'");
        WorkFilter::parse(&query).unwrap().append(&mut sql);
        sql.push(" ORDER BY id");
        let ids: Vec<String> = sql
            .build_query_scalar()
            .fetch_all(&state.database)
            .await
            .unwrap();
        assert_eq!(ids, vec!["in-window", "old-open"]);
    }

    #[tokio::test]
    async fn search_requires_owner_and_matches_before_limit() {
        let (state, actor, farm) = super::super::tests::fixture().await;
        for (id, title) in [
            ("a-miss", "Water trough"),
            ("b-hit", "Repair north fence"),
            ("c-hit", "Fence charger check"),
        ] {
            sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES (?, ?, 'tasks', 'fixture', 6, ?, ?)")
                .bind(id).bind(&farm).bind(json!({"title": title, "done": false}).to_string()).bind(&actor.id).execute(&state.database).await.unwrap();
        }
        let missing_owner = query(json!({"search":"fence"}));
        let mut rejected =
            sqlx::QueryBuilder::<Sqlite>::new("SELECT id FROM data_records WHERE 1=1");
        assert!(append_search(&missing_owner, &mut rejected).is_err());
        let query = query(json!({"owner":"tasks","search":"fence"}));
        let mut sql = sqlx::QueryBuilder::<Sqlite>::new(
            "SELECT id FROM data_records WHERE farm_context_id = ",
        );
        sql.push_bind(&farm)
            .push(" AND owner = 'tasks' AND status = 'active'");
        append_search(&query, &mut sql).unwrap();
        sql.push(" ORDER BY id LIMIT 1");
        let ids: Vec<String> = sql
            .build_query_scalar()
            .fetch_all(&state.database)
            .await
            .unwrap();
        assert_eq!(ids, vec!["b-hit"]);
    }

    async fn session_headers(state: &AppState, user_id: &str, token: &str) -> HeaderMap {
        sqlx::query("INSERT INTO user_sessions(token_hash, session_id, user_id, expires_at) VALUES (?, ?, ?, '2099-01-01T00:00:00Z')")
            .bind(hex::encode(sha2::Sha256::digest(token.as_bytes())))
            .bind(format!("session:{user_id}"))
            .bind(user_id)
            .execute(&state.database)
            .await
            .unwrap();
        let mut headers = HeaderMap::new();
        headers.insert("authorization", format!("Bearer {token}").parse().unwrap());
        headers
    }

    async fn get_page(
        state: &AppState,
        headers: &HeaderMap,
        query: RecordQuery,
    ) -> Result<(RecordPage, usize), StatusCode> {
        match list_records(State(state.clone()), headers.clone(), Query(query)).await {
            Ok(Json(page)) => {
                let bytes = serde_json::to_vec(&page).unwrap().len();
                Ok((page, bytes))
            }
            Err((status, _)) => Err(status),
        }
    }

    fn record_query(value: Value) -> RecordQuery {
        serde_json::from_value(value).unwrap()
    }

    async fn insert_task(state: &AppState, farm: &str, actor: &str, id: &str, payload: Value) {
        sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES (?, ?, 'tasks', 'task', 6, ?, ?)")
            .bind(id)
            .bind(farm)
            .bind(payload.to_string())
            .bind(actor)
            .execute(&state.database)
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn http_pages_keep_stable_cursors_under_writes_and_bound_bytes() {
        let (state, actor, farm) = super::super::tests::fixture().await;
        let headers = session_headers(&state, &actor.id, "owner-query-token").await;
        for index in 0..6 {
            insert_task(
                &state,
                &farm,
                &actor.id,
                &format!("task:{index:02}"),
                json!({"title": format!("Current {index}"), "done": false, "dueDate": "2016-01-01"}),
            )
            .await;
        }
        for index in 0..20 {
            insert_task(
                &state,
                &farm,
                &actor.id,
                &format!("history:{index:02}"),
                json!({"title": format!("Completed history {index} with extra payload bytes {}", "x".repeat(80)), "done": true, "status": "completed", "dueDate": "2018-01-01"}),
            )
            .await;
        }

        let (first, first_bytes) = get_page(
            &state,
            &headers,
            record_query(
                json!({"farmContextId": farm, "owner": "tasks", "workView": "current", "limit": 2}),
            ),
        )
        .await
        .unwrap();
        assert_eq!(first.coverage, "filtered");
        assert_eq!(
            first
                .items
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            vec!["task:00", "task:01"]
        );
        let cursor = first.next_cursor.clone().expect("full page keeps a cursor");

        insert_task(
            &state,
            &farm,
            &actor.id,
            "task:00-before",
            json!({"title": "Inserted before cursor", "done": false, "dueDate": "2015-01-01"}),
        )
        .await;
        insert_task(
            &state,
            &farm,
            &actor.id,
            "task:03-after",
            json!({"title": "Inserted after cursor", "done": false, "dueDate": "2016-02-01"}),
        )
        .await;

        let mut seen = first
            .items
            .iter()
            .map(|item| item.id.clone())
            .collect::<Vec<_>>();
        let mut after = Some(cursor);
        let mut pages = 1;
        let mut transferred = first_bytes;
        while let Some(after_id) = after {
            let (page, bytes) = get_page(
                &state,
                &headers,
                record_query(json!({"farmContextId": farm, "owner": "tasks", "workView": "current", "limit": 2, "afterId": after_id})),
            )
            .await
            .unwrap();
            transferred += bytes;
            pages += 1;
            for item in &page.items {
                assert!(item.id > after_id, "cursor must advance");
                assert!(!seen.contains(&item.id), "pages must not duplicate records");
                seen.push(item.id.clone());
            }
            after = page.next_cursor;
            assert!(pages < 20);
        }
        assert!(!seen.iter().any(|id| id == "task:00-before"));
        assert!(seen.iter().any(|id| id == "task:03-after"));
        assert_eq!(seen.iter().collect::<HashSet<_>>().len(), seen.len());

        let (empty, _) = get_page(
            &state,
            &headers,
            record_query(json!({"farmContextId": farm, "owner": "tasks", "workView": "current", "limit": 2, "afterId": "task:99"})),
        )
        .await
        .unwrap();
        assert!(empty.items.is_empty());
        assert!(empty.next_cursor.is_none());

        let (history, history_bytes) = get_page(
            &state,
            &headers,
            record_query(json!({"farmContextId": farm, "owner": "tasks", "limit": 500})),
        )
        .await
        .unwrap();
        assert_eq!(history.coverage, "owner");
        assert!(history.items.len() > seen.len());
        assert!(
            first_bytes < history_bytes,
            "current-work page must transfer fewer bytes than the full owner: {first_bytes} vs {history_bytes}"
        );
        assert!(transferred < history_bytes * pages);

        let (none, _) = get_page(
            &state,
            &headers,
            record_query(json!({"farmContextId": farm, "owner": "tasks", "search": "no-such-work", "limit": 5})),
        )
        .await
        .unwrap();
        assert_eq!(none.coverage, "filtered");
        assert!(none.items.is_empty());
        assert!(none.next_cursor.is_none());
    }

    #[tokio::test]
    async fn restricted_http_pages_hide_unassigned_work_before_limit_and_counts() {
        let (state, actor, farm) = super::super::tests::fixture().await;
        sqlx::query("INSERT INTO users (id, username, display_name, role, password_hash, permissions_json) VALUES ('user:worker', 'worker', 'Worker', 'employee', 'unused', '{\"tasks\":\"participate\",\"calendar\":\"participate\"}')")
            .execute(&state.database)
            .await
            .unwrap();
        sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES ('identity', ?, 'identity', 'identity-document', 6, ?, ?)")
            .bind(&farm)
            .bind(json!({"participants":{"worker":{"id":"participant:worker","accountId":"user:worker","status":"active"}}}).to_string())
            .bind(&actor.id)
            .execute(&state.database)
            .await
            .unwrap();
        insert_task(
            &state,
            &farm,
            &actor.id,
            "a-hidden",
            json!({"title":"Hidden overdue","done":false,"dueDate":"2016-01-01","assigneeIds":["someone-else"], "managerNotes":"secret"}),
        )
        .await;
        insert_task(
            &state,
            &farm,
            &actor.id,
            "b-visible",
            json!({"title":"Assigned overdue","done":false,"dueDate":"2016-01-01","assigneeIds":["participant:worker"], "managerNotes":"secret"}),
        )
        .await;
        insert_task(
            &state,
            &farm,
            &actor.id,
            "c-visible",
            json!({"title":"Created overdue","done":false,"dueDate":"2016-01-02","creatorId":"participant:worker"}),
        )
        .await;
        let headers = session_headers(&state, "user:worker", "worker-query-token").await;
        let (first, _) = get_page(
            &state,
            &headers,
            record_query(
                json!({"farmContextId": farm, "owner": "tasks", "workView": "current", "limit": 1}),
            ),
        )
        .await
        .unwrap();
        assert_eq!(first.items.len(), 1);
        assert_eq!(first.items[0].id, "b-visible");
        assert!(first.items[0].payload.get("managerNotes").is_none());
        assert_eq!(first.next_cursor.as_deref(), Some("b-visible"));
        let (second, _) = get_page(
            &state,
            &headers,
            record_query(json!({"farmContextId": farm, "owner": "tasks", "workView": "current", "limit": 1, "afterId": "b-visible"})),
        )
        .await
        .unwrap();
        assert_eq!(second.items[0].id, "c-visible");
        let (search, _) = get_page(
            &state,
            &headers,
            record_query(
                json!({"farmContextId": farm, "owner": "tasks", "search": "overdue", "limit": 10}),
            ),
        )
        .await
        .unwrap();
        let ids: Vec<_> = search.items.iter().map(|item| item.id.as_str()).collect();
        assert_eq!(ids, vec!["b-visible", "c-visible"]);
        let denied = get_page(
            &state,
            &headers,
            record_query(json!({"farmContextId": farm, "owner": "accounting", "limit": 1})),
        )
        .await;
        assert_eq!(denied.err(), Some(StatusCode::FORBIDDEN));
    }

    #[tokio::test]
    async fn worker_search_cannot_oracle_manager_notes_and_keeps_visible_pages_exact() {
        let (state, actor, farm) = super::super::tests::fixture().await;
        sqlx::query("INSERT INTO users (id, username, display_name, role, password_hash, permissions_json) VALUES ('user:worker', 'worker', 'Worker', 'employee', 'unused', '{\"tasks\":\"participate\",\"calendar\":\"participate\"}')")
            .execute(&state.database)
            .await
            .unwrap();
        sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES ('identity', ?, 'identity', 'identity-document', 6, ?, ?)")
            .bind(&farm)
            .bind(json!({"participants":{"worker":{"id":"participant:worker","accountId":"user:worker","status":"active"}}}).to_string())
            .bind(&actor.id)
            .execute(&state.database)
            .await
            .unwrap();
        insert_task(
            &state,
            &farm,
            &actor.id,
            "a-notes-only",
            json!({"title":"Visible latch repair","done":false,"assigneeIds":["participant:worker"],"managerNotes":"secret-oracle-phrase"}),
        )
        .await;
        insert_task(
            &state,
            &farm,
            &actor.id,
            "b-fence",
            json!({"title":"Repair north fence","done":false,"assigneeIds":["participant:worker"],"managerNotes":"unrelated"}),
        )
        .await;
        insert_task(
            &state,
            &farm,
            &actor.id,
            "c-fence",
            json!({"title":"Paint south fence","done":false,"assigneeIds":["participant:worker"]}),
        )
        .await;
        let worker = session_headers(&state, "user:worker", "worker-search-token").await;
        let owner = session_headers(&state, &actor.id, "owner-search-token").await;

        let (hidden, _) = get_page(
            &state,
            &worker,
            record_query(
                json!({"farmContextId": farm, "owner": "tasks", "search": "secret-oracle-phrase", "limit": 10}),
            ),
        )
        .await
        .unwrap();
        assert!(hidden.items.is_empty());
        assert!(hidden.next_cursor.is_none());

        let (manager_hit, _) = get_page(
            &state,
            &owner,
            record_query(
                json!({"farmContextId": farm, "owner": "tasks", "search": "secret-oracle-phrase", "limit": 10}),
            ),
        )
        .await
        .unwrap();
        assert_eq!(
            manager_hit
                .items
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            vec!["a-notes-only"]
        );

        let (visible, _) = get_page(
            &state,
            &worker,
            record_query(
                json!({"farmContextId": farm, "owner": "tasks", "search": "Visible latch repair", "limit": 10}),
            ),
        )
        .await
        .unwrap();
        assert_eq!(visible.items.len(), 1);
        assert_eq!(visible.items[0].id, "a-notes-only");
        assert!(visible.items[0].payload.get("managerNotes").is_none());

        let (first, _) = get_page(
            &state,
            &worker,
            record_query(
                json!({"farmContextId": farm, "owner": "tasks", "search": "fence", "limit": 1}),
            ),
        )
        .await
        .unwrap();
        assert_eq!(first.items.len(), 1);
        assert_eq!(first.items[0].id, "b-fence");
        assert_eq!(first.next_cursor.as_deref(), Some("b-fence"));
        let (second, _) = get_page(
            &state,
            &worker,
            record_query(json!({"farmContextId": farm, "owner": "tasks", "search": "fence", "limit": 1, "afterId": "b-fence"})),
        )
        .await
        .unwrap();
        assert_eq!(second.items.len(), 1);
        assert_eq!(second.items[0].id, "c-fence");
        assert_eq!(second.next_cursor.as_deref(), Some("c-fence"));
        let (empty, _) = get_page(
            &state,
            &worker,
            record_query(json!({"farmContextId": farm, "owner": "tasks", "search": "fence", "limit": 1, "afterId": "c-fence"})),
        )
        .await
        .unwrap();
        assert!(empty.items.is_empty());
        assert!(empty.next_cursor.is_none());
    }

    #[tokio::test]
    async fn repeated_migrations_keep_saved_records_and_current_work_indexes() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("upgrade.db");
        let database = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(
                sqlx::sqlite::SqliteConnectOptions::new()
                    .filename(&path)
                    .create_if_missing(true),
            )
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        sqlx::query("INSERT INTO users (id, username, display_name, role, password_hash) VALUES ('user:owner', 'owner', 'Owner', 'owner', 'unused')")
            .execute(&database)
            .await
            .unwrap();
        let farm: String =
            sqlx::query_scalar("SELECT farm_context_id FROM active_contexts LIMIT 1")
                .fetch_one(&database)
                .await
                .unwrap();
        sqlx::query("INSERT INTO data_records (id, farm_context_id, owner, record_type, schema_version, payload_json, updated_by_user_id) VALUES ('keep-me', ?, 'tasks', 'task', 6, '{\"title\":\"Saved overdue\",\"done\":false}', 'user:owner')")
            .bind(&farm)
            .execute(&database)
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        let title: String = sqlx::query_scalar(
            "SELECT json_extract(payload_json, '$.title') FROM data_records WHERE id = 'keep-me'",
        )
        .fetch_one(&database)
        .await
        .unwrap();
        assert_eq!(title, "Saved overdue");
        let indexes: Vec<String> = sqlx::query_scalar(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('data_records_current_tasks_page_idx', 'data_records_calendar_window_page_idx') ORDER BY name",
        )
        .fetch_all(&database)
        .await
        .unwrap();
        assert_eq!(
            indexes,
            vec![
                "data_records_calendar_window_page_idx",
                "data_records_current_tasks_page_idx"
            ]
        );
    }
}
