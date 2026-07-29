pub(crate) trait CredentialVault: Send + Sync {
    fn store(&self, key: &str, value: &str) -> Result<(), String>;
    fn load(&self, key: &str) -> Result<String, String>;
    #[allow(dead_code)] // Retained for the forthcoming remote-destination removal flow.
    fn delete(&self, key: &str) -> Result<(), String>;
}

pub(crate) struct OsCredentialVault {
    service: &'static str,
}

impl OsCredentialVault {
    pub(crate) const fn new(service: &'static str) -> Self {
        Self { service }
    }
}

impl CredentialVault for OsCredentialVault {
    fn store(&self, key: &str, value: &str) -> Result<(), String> {
        let entry = keyring::Entry::new(self.service, key)
            .map_err(|_| "credential-store-unavailable".to_owned())?;
        entry
            .set_password(value)
            .map_err(|_| "credential-store-write-failed".to_owned())
    }

    fn load(&self, key: &str) -> Result<String, String> {
        let entry = keyring::Entry::new(self.service, key)
            .map_err(|_| "credential-store-unavailable".to_owned())?;
        entry
            .get_password()
            .map_err(|_| "credential-not-found".to_owned())
    }

    fn delete(&self, key: &str) -> Result<(), String> {
        let entry = keyring::Entry::new(self.service, key)
            .map_err(|_| "credential-store-unavailable".to_owned())?;
        entry
            .delete_credential()
            .map_err(|_| "credential-store-delete-failed".to_owned())
    }
}
