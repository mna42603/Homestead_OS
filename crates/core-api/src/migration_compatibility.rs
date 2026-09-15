//! Accept only a proven LF/CRLF representation of the same embedded migration.
//! Never rewrite applied migration checksums or accept changed SQL statements.
use sha2::{Digest, Sha384};
use sqlx::{
    migrate::{Migrate, MigrateError},
    SqlitePool,
};
use std::borrow::Cow;

fn equivalent_checksum(sql: &str, checksum: &[u8]) -> bool {
    // A newline inside a quoted SQL value can be meaningful. Refuse to normalize
    // these rather than guess at equivalence (including escaped quote segments).
    if sql
        .split('\'')
        .enumerate()
        .any(|(index, part)| index % 2 == 1 && part.contains(['\n', '\r']))
    {
        return false;
    }
    let lf = sql.replace("\r\n", "\n");
    [lf.clone(), lf.replace('\n', "\r\n")]
        .iter()
        .any(|variant| Sha384::digest(variant.as_bytes()).as_slice() == checksum)
}

pub(crate) async fn run(database: &SqlitePool) -> Result<(), MigrateError> {
    let mut connection = database.acquire().await?;
    connection.ensure_migrations_table().await?;
    let applied = connection.list_applied_migrations().await?;
    drop(connection);
    let mut migrator = sqlx::migrate!("../../migrations");
    for migration in migrator.migrations.to_mut() {
        if let Some(prior) = applied
            .iter()
            .find(|prior| prior.version == migration.version)
        {
            if migration.checksum != prior.checksum
                && equivalent_checksum(&migration.sql, &prior.checksum)
            {
                migration.checksum = Cow::Owned(prior.checksum.to_vec());
            }
        }
    }
    migrator.run(database).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;

    #[test]
    fn accepts_only_line_endings_not_changed_sql_or_literal_contents() {
        let sql = "CREATE TABLE example(id INTEGER);\n";
        assert!(equivalent_checksum(
            sql,
            &Sha384::digest(sql.replace('\n', "\r\n").as_bytes())
        ));
        assert!(!equivalent_checksum(
            sql,
            &Sha384::digest(b"CREATE TABLE example(id TEXT);\n")
        ));
        assert!(!equivalent_checksum(
            "SELECT 'a\nb';",
            &Sha384::digest(b"SELECT 'a\r\nb';")
        ));
    }

    #[tokio::test]
    async fn preserves_applied_checksums_and_records_across_mixed_line_endings() {
        let db = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        let mut legacy = sqlx::migrate!("../../migrations");
        for migration in legacy.migrations.to_mut() {
            let lf = migration.sql.replace("\r\n", "\n");
            let text = if migration.version < 5 {
                lf.replace('\n', "\r\n")
            } else {
                lf
            };
            migration.sql = Cow::Owned(text.clone());
            migration.checksum = Cow::Owned(Sha384::digest(text.as_bytes()).to_vec());
        }
        legacy.run(&db).await.unwrap();
        let before: Vec<(i64, Vec<u8>)> =
            sqlx::query_as("SELECT version, checksum FROM _sqlx_migrations ORDER BY version")
                .fetch_all(&db)
                .await
                .unwrap();
        run(&db).await.unwrap();
        run(&db).await.unwrap();
        let after: Vec<(i64, Vec<u8>)> =
            sqlx::query_as("SELECT version, checksum FROM _sqlx_migrations ORDER BY version")
                .fetch_all(&db)
                .await
                .unwrap();
        assert_eq!(before, after);
        sqlx::query("UPDATE _sqlx_migrations SET checksum = x'1234' WHERE version = 5")
            .execute(&db)
            .await
            .unwrap();
        assert!(matches!(
            run(&db).await,
            Err(MigrateError::VersionMismatch(5))
        ));
    }
}
