use base64::{engine::general_purpose::STANDARD, Engine};
use chrono::{DateTime, Utc};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};

pub(crate) const PRODUCT_ID: &str = "homestead-os";

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Entitlement {
    pub(crate) entitlement_id: String,
    pub(crate) license_id: String,
    pub(crate) customer_reference: String,
    pub(crate) installation_id: String,
    pub(crate) farm_id: String,
    pub(crate) product_id: String,
    pub(crate) major_version: u32,
    pub(crate) issued_at: DateTime<Utc>,
    pub(crate) coverage_ends_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SignedEntitlement {
    pub(crate) key_id: String,
    pub(crate) entitlement: Entitlement,
    pub(crate) signature: String,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum CoverageStatus {
    Current,
    Expired,
}

pub(crate) fn verify(
    envelope: &SignedEntitlement,
    public_key_base64: &str,
    expected_installation_id: &str,
    expected_farm_id: &str,
    installed_major_version: u32,
    now: DateTime<Utc>,
) -> Result<CoverageStatus, &'static str> {
    if envelope.entitlement.product_id != PRODUCT_ID {
        return Err("license.product-mismatch");
    }
    if envelope.entitlement.major_version != installed_major_version {
        return Err("license.major-version-mismatch");
    }
    if envelope.entitlement.installation_id != expected_installation_id
        || envelope.entitlement.farm_id != expected_farm_id
    {
        return Err("license.installation-mismatch");
    }
    let key_bytes = STANDARD
        .decode(public_key_base64)
        .map_err(|_| "license.public-key-invalid")?;
    let key_array: [u8; 32] = key_bytes
        .try_into()
        .map_err(|_| "license.public-key-invalid")?;
    let key = VerifyingKey::from_bytes(&key_array).map_err(|_| "license.public-key-invalid")?;
    let signature_bytes = STANDARD
        .decode(&envelope.signature)
        .map_err(|_| "license.signature-invalid")?;
    let signature =
        Signature::from_slice(&signature_bytes).map_err(|_| "license.signature-invalid")?;
    let payload =
        serde_json::to_vec(&envelope.entitlement).map_err(|_| "license.payload-invalid")?;
    key.verify(&payload, &signature)
        .map_err(|_| "license.signature-invalid")?;
    Ok(if now <= envelope.entitlement.coverage_ends_at {
        CoverageStatus::Current
    } else {
        CoverageStatus::Expired
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    fn signed() -> (SignedEntitlement, String) {
        let signer = SigningKey::from_bytes(&[7; 32]);
        let entitlement = Entitlement {
            entitlement_id: "entitlement:one".into(),
            license_id: "license:one".into(),
            customer_reference: "customer:opaque".into(),
            installation_id: "install:one".into(),
            farm_id: "farm:one".into(),
            product_id: PRODUCT_ID.into(),
            major_version: 1,
            issued_at: "2026-01-01T00:00:00Z".parse().unwrap(),
            coverage_ends_at: "2027-01-01T00:00:00Z".parse().unwrap(),
        };
        let signature = signer.sign(&serde_json::to_vec(&entitlement).unwrap());
        (
            SignedEntitlement {
                key_id: "test-2026".into(),
                entitlement,
                signature: STANDARD.encode(signature.to_bytes()),
            },
            STANDARD.encode(signer.verifying_key().to_bytes()),
        )
    }

    #[test]
    fn accepts_current_signed_entitlement() {
        let (envelope, key) = signed();
        assert_eq!(
            verify(
                &envelope,
                &key,
                "install:one",
                "farm:one",
                1,
                "2026-06-01T00:00:00Z".parse().unwrap()
            ),
            Ok(CoverageStatus::Current)
        );
    }

    #[test]
    fn rejects_tampering_wrong_target_and_wrong_major() {
        let (mut envelope, key) = signed();
        envelope.entitlement.customer_reference = "tampered".into();
        assert_eq!(
            verify(&envelope, &key, "install:one", "farm:one", 1, Utc::now()),
            Err("license.signature-invalid")
        );
        let (envelope, key) = signed();
        assert_eq!(
            verify(&envelope, &key, "install:other", "farm:one", 1, Utc::now()),
            Err("license.installation-mismatch")
        );
        assert_eq!(
            verify(&envelope, &key, "install:one", "farm:one", 2, Utc::now()),
            Err("license.major-version-mismatch")
        );
    }

    #[test]
    fn expired_coverage_preserves_installed_entitlement() {
        let (envelope, key) = signed();
        assert_eq!(
            verify(
                &envelope,
                &key,
                "install:one",
                "farm:one",
                1,
                "2027-01-02T00:00:00Z".parse().unwrap()
            ),
            Ok(CoverageStatus::Expired)
        );
    }
}
