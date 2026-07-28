use sqlx::sqlite::SqliteConnectOptions;
use std::{
    env, fs, io,
    path::{Path, PathBuf},
    str::FromStr,
};

pub(crate) struct StorageConfig {
    pub(crate) data_directory: PathBuf,
    pub(crate) database_options: SqliteConnectOptions,
}

const RUNTIME_DIRECTORIES: &[&str] = &["documents", "cache", "logs", "tmp", "exports", "backups"];

pub(crate) fn resolve() -> Result<StorageConfig, Box<dyn std::error::Error>> {
    let data_directory = configured_data_directory()?;
    fs::create_dir_all(&data_directory)?;
    ensure_runtime_directories(&data_directory)?;
    let database_options = match env::var("DATABASE_URL") {
        Ok(url) if !url.trim().is_empty() => {
            SqliteConnectOptions::from_str(url.trim())?.create_if_missing(true)
        }
        _ => SqliteConnectOptions::new()
            .filename(data_directory.join("homestead.db"))
            .create_if_missing(true),
    };
    Ok(StorageConfig {
        data_directory,
        database_options,
    })
}

pub(crate) fn ensure_runtime_directories(data_directory: &Path) -> Result<(), io::Error> {
    for directory in RUNTIME_DIRECTORIES {
        fs::create_dir_all(data_directory.join(directory))?;
    }
    Ok(())
}

fn configured_data_directory() -> Result<PathBuf, io::Error> {
    if let Some(path) = env::var_os("HOMESTEAD_DATA_DIR").filter(|value| !value.is_empty()) {
        return Ok(PathBuf::from(path));
    }
    default_data_directory()
}

#[cfg(target_os = "windows")]
fn default_data_directory() -> Result<PathBuf, io::Error> {
    env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|root| root.join("Hearthland").join("Homestead OS"))
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "LOCALAPPDATA is not set"))
}

#[cfg(target_os = "macos")]
fn default_data_directory() -> Result<PathBuf, io::Error> {
    home_directory().map(|root| {
        root.join("Library")
            .join("Application Support")
            .join("Hearthland")
            .join("Homestead OS")
    })
}

#[cfg(all(unix, not(target_os = "macos")))]
fn default_data_directory() -> Result<PathBuf, io::Error> {
    if let Some(root) = env::var_os("XDG_DATA_HOME").filter(|value| !value.is_empty()) {
        return Ok(PathBuf::from(root).join("hearthland").join("homestead-os"));
    }
    home_directory().map(|root| {
        root.join(".local")
            .join("share")
            .join("hearthland")
            .join("homestead-os")
    })
}

#[cfg(not(target_os = "windows"))]
fn home_directory() -> Result<PathBuf, io::Error> {
    env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "HOME is not set"))
}

pub(crate) fn display_path(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn display_path_preserves_a_real_path() {
        assert!(display_path(&PathBuf::from("hearthland-data")).contains("hearthland-data"));
    }
    #[test]
    fn runtime_directories_are_materialized_under_the_data_root() {
        let root = tempfile::tempdir().expect("temporary data root");
        ensure_runtime_directories(root.path()).expect("runtime directories");
        for directory in RUNTIME_DIRECTORIES {
            assert!(
                root.path().join(directory).is_dir(),
                "{directory} is missing"
            );
        }
    }
}
