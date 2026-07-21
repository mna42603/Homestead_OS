use sqlx::SqlitePool;

pub(crate) async fn active_farm_context(database: &SqlitePool) -> Result<String, sqlx::Error> {
    sqlx::query_scalar("SELECT farm_context_id FROM active_contexts LIMIT 1")
        .fetch_one(database)
        .await
}

pub(crate) async fn require_membership(
    database: &SqlitePool,
    user_id: &str,
    farm_context_id: &str,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar::<_, i64>(
        "SELECT EXISTS(SELECT 1 FROM context_memberships WHERE user_id = ? AND farm_context_id = ? AND status = 'active')",
    )
    .bind(user_id)
    .bind(farm_context_id)
    .fetch_one(database)
    .await
    .map(|value| value == 1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;

    async fn database() -> SqlitePool {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        database
    }

    #[tokio::test]
    async fn migration_creates_distinct_stable_contexts_and_scopes_settings() {
        let database = database().await;
        let installation: String = sqlx::query_scalar("SELECT id FROM installations")
            .fetch_one(&database)
            .await
            .unwrap();
        let farm = active_farm_context(&database).await.unwrap();
        let property_farm: String = sqlx::query_scalar("SELECT farm_context_id FROM properties")
            .fetch_one(&database)
            .await
            .unwrap();
        assert_ne!(installation, farm);
        assert_ne!(farm, "local");
        assert_eq!(farm, property_farm);
        let setting_columns: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pragma_table_info('module_settings') WHERE name = 'farm_context_id'").fetch_one(&database).await.unwrap();
        assert_eq!(setting_columns, 1);
    }

    #[tokio::test]
    async fn membership_check_denies_a_different_context() {
        let database = database().await;
        sqlx::query("INSERT INTO users (id, username, display_name, role, password_hash) VALUES ('user-1', 'owner1', 'Owner', 'owner', 'hash')").execute(&database).await.unwrap();
        sqlx::query("DELETE FROM context_memberships WHERE user_id = 'user-1'")
            .execute(&database)
            .await
            .unwrap();
        let farm = active_farm_context(&database).await.unwrap();
        sqlx::query("INSERT INTO context_memberships (id, user_id, farm_context_id, roles_json) VALUES ('membership:test', 'user-1', ?, '[\"owner\"]')").bind(&farm).execute(&database).await.unwrap();
        assert!(require_membership(&database, "user-1", &farm)
            .await
            .unwrap());
        assert!(!require_membership(&database, "user-1", "farm:other")
            .await
            .unwrap());
    }
}
