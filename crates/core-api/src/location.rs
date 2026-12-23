use crate::{auth, context, AppState};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::post,
    Json, Router,
};
use serde::Deserialize;
use serde_json::Value;

const DISCLOSURE: &str = "map-climate.v1";

fn disclosure_for(provider_id: &str) -> Option<&'static str> {
    match provider_id {
        "open_meteo" | "open_meteo_noaa" | "open_meteo_ecmwf" | "nws" | "visual_crossing"
        | "home_assistant" | "mqtt" | "personal_station" => Some("weather.v1"),
        "usda_hardiness" | "census_geocoder" | "usgs_imagery" => Some(DISCLOSURE),
        _ => None,
    }
}

fn consent_record_id(provider_id: &str, farm: &str) -> String {
    format!("external-consent:{provider_id}:{farm}")
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct CensusRequest {
    address: String,
    farm_context_id: String,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new().route("/api/location/census", post(census))
}

pub(crate) fn validate_consent_write(
    user: &auth::UserRecord,
    write: &crate::data_platform::WriteRecord,
    farm: &str,
) -> auth::ApiResult<()> {
    if !write.id.starts_with("external-consent:")
        && write.record_type != "external-provider-consent"
    {
        return Ok(());
    }
    if !matches!(user.role.as_str(), "owner" | "parent") {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "Only a household manager can change provider consent.",
        ));
    }
    let provider_id = write.payload.get("providerId").and_then(Value::as_str);
    let disclosure = provider_id.and_then(disclosure_for);
    if write.owner != "settings"
        || write.record_type != "external-provider-consent"
        || provider_id.is_none()
        || disclosure.is_none()
        || write.id != consent_record_id(provider_id.unwrap_or_default(), farm)
        || write
            .payload
            .get("disclosureVersion")
            .and_then(Value::as_str)
            != disclosure
        || write
            .payload
            .get("approved")
            .and_then(Value::as_bool)
            .is_none()
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Provider consent needs a supported provider, disclosure, and approval state.",
        ));
    }
    Ok(())
}

async fn authorize(state: &AppState, headers: &HeaderMap, farm: &str) -> auth::ApiResult<()> {
    let actor = auth::authenticated_user(state, headers).await?;
    let active = context::active_farm_context(&state.database)
        .await
        .map_err(auth::internal_error)?;
    if farm != active
        || !context::require_membership(&state.database, &actor.id, farm)
            .await
            .map_err(auth::internal_error)?
    {
        return Err(auth::api_error(
            StatusCode::FORBIDDEN,
            "This farm is unavailable to the current account.",
        ));
    }
    let raw: Option<String> = sqlx::query_scalar("SELECT payload_json FROM data_records WHERE id=? AND farm_context_id=? AND owner='settings' AND record_type='external-provider-consent' AND status='active'")
        .bind(format!("external-consent:census_geocoder:{farm}")).bind(farm).fetch_optional(&state.database).await.map_err(auth::internal_error)?;
    let consent = raw.and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
    if !consent.is_some_and(|value| {
        value["providerId"] == "census_geocoder"
            && value["disclosureVersion"] == DISCLOSURE
            && value["approved"] == true
    }) {
        return Err(auth::api_error(StatusCode::FORBIDDEN, "Review and approve U.S. Census geocoder in External services before looking up an address."));
    }
    Ok(())
}

fn destination(address: &str) -> auth::ApiResult<reqwest::Url> {
    let address = address.trim();
    if address.len() < 8 || address.len() > 200 || address.chars().any(char::is_control) {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "Enter a street address, city, state, and ZIP in Homestead setup.",
        ));
    }
    let mut url =
        reqwest::Url::parse("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress")
            .expect("fixed Census URL");
    url.query_pairs_mut()
        .append_pair("address", address)
        .append_pair("benchmark", "Public_AR_Current")
        .append_pair("format", "json");
    Ok(url)
}

async fn census(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<CensusRequest>,
) -> auth::ApiResult<Json<Value>> {
    authorize(&state, &headers, &request.farm_context_id).await?;
    let url = destination(&request.address)?;
    // Never return reqwest error strings: they may contain the address query.
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(auth::internal_error)?;
    let mut response = client.get(url).send().await.map_err(|_| {
        auth::api_error(
            StatusCode::BAD_GATEWAY,
            "The Census address service could not be reached. Try again shortly.",
        )
    })?;
    if !response.status().is_success() {
        return Err(auth::api_error(
            StatusCode::BAD_GATEWAY,
            "The Census address service is unavailable. Try again shortly.",
        ));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| {
        auth::api_error(
            StatusCode::BAD_GATEWAY,
            "The Census response was interrupted. Try again shortly.",
        )
    })? {
        if bytes.len() + chunk.len() > 262_144 {
            return Err(auth::api_error(
                StatusCode::BAD_GATEWAY,
                "The Census response exceeded the lookup limit.",
            ));
        }
        bytes.extend_from_slice(&chunk);
    }
    let body = serde_json::from_slice::<Value>(&bytes).map_err(|_| {
        auth::api_error(
            StatusCode::BAD_GATEWAY,
            "The Census address service returned an unreadable response.",
        )
    })?;
    Ok(Json(body))
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    async fn fixture() -> (AppState, HeaderMap, String) {
        let database = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .unwrap();
        sqlx::query("INSERT INTO users(id,username,display_name,role,password_hash) VALUES('census-test','census-test','Test owner','owner','unused')").execute(&database).await.unwrap();
        sqlx::query("INSERT INTO user_sessions(token_hash,session_id,user_id,expires_at) VALUES(?,'census-test-session','census-test','2099-01-01T00:00:00Z')").bind(hex::encode(Sha256::digest(b"census-test-token"))).execute(&database).await.unwrap();
        let farm = context::active_farm_context(&database).await.unwrap();
        let mut headers = HeaderMap::new();
        headers.insert("authorization", "Bearer census-test-token".parse().unwrap());
        (
            AppState {
                database,
                client: reqwest::Client::new(),
                data_directory: String::new(),
                bootstrap_token: None,
            },
            headers,
            farm,
        )
    }

    async fn consent(state: &AppState, farm: &str, approved: bool, version: &str) {
        let payload = serde_json::json!({"providerId":"census_geocoder", "approved":approved, "disclosureVersion":version});
        sqlx::query("INSERT INTO data_records(id,farm_context_id,owner,record_type,schema_version,payload_json) VALUES(?,?,'settings','external-provider-consent',5,?) ON CONFLICT(id) DO UPDATE SET payload_json=excluded.payload_json")
            .bind(format!("external-consent:census_geocoder:{farm}")).bind(farm).bind(payload.to_string()).execute(&state.database).await.unwrap();
    }

    #[tokio::test]
    async fn requires_session_and_persisted_current_consent_and_honors_revocation() {
        let (state, headers, farm) = fixture().await;
        assert_eq!(
            authorize(&state, &HeaderMap::new(), &farm)
                .await
                .unwrap_err()
                .0,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            authorize(&state, &headers, &farm).await.unwrap_err().0,
            StatusCode::FORBIDDEN
        );
        consent(&state, &farm, true, DISCLOSURE).await;
        authorize(&state, &headers, &farm).await.unwrap();
        consent(&state, &farm, false, DISCLOSURE).await;
        assert_eq!(
            authorize(&state, &headers, &farm).await.unwrap_err().0,
            StatusCode::FORBIDDEN
        );
        consent(&state, &farm, true, "obsolete").await;
        assert_eq!(
            authorize(&state, &headers, &farm).await.unwrap_err().0,
            StatusCode::FORBIDDEN
        );
    }

    #[tokio::test]
    async fn rejects_cross_farm_and_removed_membership() {
        let (state, headers, farm) = fixture().await;
        consent(&state, &farm, true, DISCLOSURE).await;
        assert_eq!(
            authorize(&state, &headers, "another-farm")
                .await
                .unwrap_err()
                .0,
            StatusCode::FORBIDDEN
        );
        sqlx::query("DELETE FROM context_memberships WHERE user_id='census-test'")
            .execute(&state.database)
            .await
            .unwrap();
        assert_eq!(
            authorize(&state, &headers, &farm).await.unwrap_err().0,
            StatusCode::FORBIDDEN
        );
    }

    #[tokio::test]
    async fn only_managers_can_write_or_disguise_consent_records() {
        let (state, headers, farm) = fixture().await;
        let mut actor = auth::authenticated_user(&state, &headers).await.unwrap();
        let mut write = crate::data_platform::WriteRecord {
            id: format!("external-consent:census_geocoder:{farm}"),
            owner: "settings".into(),
            record_type: "external-provider-consent".into(),
            schema_version: 5,
            expected_version: Some(0),
            status: Some("active".into()),
            payload: serde_json::json!({"providerId":"census_geocoder","disclosureVersion":DISCLOSURE,"approved":true}),
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        };
        validate_consent_write(&actor, &write, &farm).unwrap();
        actor.role = "employee".into();
        actor.permissions_json = r#"{"settings":"manage","*":"manage"}"#.into();
        assert_eq!(
            validate_consent_write(&actor, &write, &farm).unwrap_err().0,
            StatusCode::FORBIDDEN
        );
        write.record_type = "ordinary-setting".into();
        assert_eq!(
            validate_consent_write(&actor, &write, &farm).unwrap_err().0,
            StatusCode::FORBIDDEN
        );
    }

    #[tokio::test]
    async fn accepts_supported_provider_consents_and_rejects_unknown_or_mismatched_payloads() {
        let (state, headers, farm) = fixture().await;
        let actor = auth::authenticated_user(&state, &headers).await.unwrap();
        for (provider, disclosure) in [
            ("usgs_imagery", DISCLOSURE),
            ("open_meteo", "weather.v1"),
            ("nws", "weather.v1"),
        ] {
            let write = crate::data_platform::WriteRecord {
                id: format!("external-consent:{provider}:{farm}"),
                owner: "settings".into(),
                record_type: "external-provider-consent".into(),
                schema_version: 6,
                expected_version: Some(0),
                status: Some("active".into()),
                payload: serde_json::json!({"providerId":provider,"disclosureVersion":disclosure,"approved":true}),
                source_owner: None,
                source_record_id: None,
                source_routine_id: None,
            };
            validate_consent_write(&actor, &write, &farm).unwrap();
        }
        let unknown = crate::data_platform::WriteRecord {
            id: format!("external-consent:unknown_provider:{farm}"),
            owner: "settings".into(),
            record_type: "external-provider-consent".into(),
            schema_version: 6,
            expected_version: Some(0),
            status: Some("active".into()),
            payload: serde_json::json!({"providerId":"unknown_provider","disclosureVersion":DISCLOSURE,"approved":true}),
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        };
        assert_eq!(
            validate_consent_write(&actor, &unknown, &farm)
                .unwrap_err()
                .0,
            StatusCode::BAD_REQUEST
        );
        let empty = crate::data_platform::WriteRecord {
            id: format!("external-consent:usgs_imagery:{farm}"),
            owner: "settings".into(),
            record_type: "external-provider-consent".into(),
            schema_version: 6,
            expected_version: Some(0),
            status: Some("active".into()),
            payload: serde_json::json!({"providerId":"usgs_imagery","disclosureVersion":DISCLOSURE}),
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        };
        assert_eq!(
            validate_consent_write(&actor, &empty, &farm).unwrap_err().0,
            StatusCode::BAD_REQUEST
        );
    }

    #[test]
    fn fixed_destination_encodes_address_and_rejects_extra_request_fields() {
        let url = destination("123 Main St & extra=value, Town, IA 50010").unwrap();
        assert_eq!(url.host_str(), Some("geocoding.geo.census.gov"));
        assert_eq!(url.query_pairs().count(), 3);
        assert!(destination("short").is_err());
        assert!(destination(&"a".repeat(201)).is_err());
        assert!(serde_json::from_value::<CensusRequest>(serde_json::json!({"address":"123 Main St","farmContextId":"farm","disclosureVersion":DISCLOSURE})).is_err());
    }
}
