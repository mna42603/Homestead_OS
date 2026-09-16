//! Read-only startup projections for accounts without shared administration access.
//! These are never authoritative records and cannot be submitted as identity writes.
use crate::auth;
use serde_json::{json, Map, Value};
use sqlx::SqlitePool;

fn selected(value: &Value, keys: &[&str]) -> Value {
    Value::Object(
        keys.iter()
            .filter_map(|key| value.get(*key).map(|v| ((*key).to_owned(), v.clone())))
            .collect(),
    )
}
fn document(owner: &str, key: &str, payload: Value) -> Value {
    json!({"owner":owner,"sourceKey":key,"payload":payload})
}

pub(crate) async fn documents(
    db: &SqlitePool,
    actor: &auth::UserRecord,
    farm: &str,
    installation: &str,
) -> Result<Vec<Value>, sqlx::Error> {
    let rows: Vec<(String, String)> = sqlx::query_as("SELECT id, payload_json FROM data_records WHERE farm_context_id = ? AND owner IN ('context','identity','settings') AND status = 'active'")
        .bind(farm).fetch_all(db).await?;
    let find = |key: &str| {
        rows.iter()
            .find(|(id, _)| id.contains(&format!(":{key}:")))
            .and_then(|(_, raw)| serde_json::from_str::<Value>(raw).ok())
            .unwrap_or(Value::Null)
    };
    let identity = find("hearthland.identity.v1");
    let context = find("hearthland.context.registry.v1");
    let settings = find("hearthland.settings.v1");
    let user = serde_json::to_value(actor).expect("serializable account");
    Ok(project(
        &user,
        farm,
        installation,
        &identity,
        &context,
        &settings,
    ))
}

fn project(
    user: &Value,
    farm: &str,
    installation: &str,
    identity: &Value,
    context: &Value,
    settings: &Value,
) -> Vec<Value> {
    // Imported domain payloads retain their canonical context identity. The API
    // storage partition is independently authorized before this projection.
    let farm = context["activeFarmContextId"].as_str().unwrap_or(farm);
    let user_id = user["id"].as_str().unwrap_or_default();
    let participant = identity["participants"].as_object().and_then(|items| {
        items
            .values()
            .find(|p| p["accountId"].as_str() == Some(user_id))
    });
    let participant_id = participant
        .and_then(|p| p["id"].as_str())
        .unwrap_or(user_id);
    let role = user["role"].as_str().unwrap_or("volunteer");
    let kind = if role == "child" { "dependent" } else { role };
    let mut own = json!({"id":participant_id,"accountId":user_id,"farmContextId":farm,"displayName":user["display_name"],"inactiveLabel":user["display_name"],"color":user["color"],"type":kind,"status":"active","updatedAt":user["updated_at"]});
    if let Some(saved) = participant {
        for key in ["status", "type"] {
            if let Some(value) = saved.get(key) {
                own[key] = value.clone();
            }
        }
    }
    let mut participants = Map::new();
    participants.insert(participant_id.to_owned(), own);
    let memberships = context["memberships"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter(|m| {
                    m["participantId"].as_str() == Some(participant_id)
                        && m["farmContextId"].as_str() == Some(farm)
                })
                .map(|m| {
                    selected(
                        m,
                        &[
                            "id",
                            "participantId",
                            "farmContextId",
                            "roles",
                            "status",
                            "createdAt",
                            "updatedAt",
                            "archivedAt",
                        ],
                    )
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let household = format!("household-view:{farm}");
    let modules = settings["modules"]
        .as_object()
        .map(|items| {
            items
                .iter()
                .filter_map(|(key, value)| {
                    value["enabled"]
                        .as_bool()
                        .map(|enabled| (key.clone(), json!({"enabled":enabled})))
                })
                .collect::<Map<_, _>>()
        })
        .unwrap_or_default();
    // Keep only non-private navigation/workflow choices, never profile/location/provider fields.
    let mut capabilities = Map::new();
    if let Some(items) = settings["capabilities"].as_object() {
        for (key, value) in items {
            if value["value"].is_boolean()
                || [
                    "capability.calendar-week-start",
                    "capability.operational-preferences",
                ]
                .contains(&key.as_str())
            {
                capabilities.insert(key.clone(), selected(value, &["enabled", "value"]));
            }
        }
    }
    vec![
        document(
            "context",
            "hearthland.context.registry.v1",
            json!({"schemaVersion":1,"productMode":"single-farm-v1","installation":{"id":installation,"label":"Homestead host","createdAt":""},"households":[{"id":household,"installationId":installation,"name":"Household","status":"active","createdAt":""}],"farms":[{"id":farm,"householdId":household,"name":"Homestead","status":"active","createdAt":"","archivedAt":null}],"properties":[],"memberships":memberships,"activeFarmContextId":farm,"migratedLegacyAliases":[],"updatedAt":""}),
        ),
        document(
            "identity",
            "hearthland.identity.v1",
            json!({"schemaVersion":1,"farmContextId":farm,"accounts":{},"participants":participants,"profiles":{},"migratedLegacyKeys":["hearthland.participants.cache.v1","hearthland.auth.account.v1"],"updatedAt":""}),
        ),
        document(
            "identity",
            "hearthland.authorization.v1",
            json!({"schemaVersion":1,"farmContextId":farm,"grants":{},"audit":[],"migratedLegacyAccountIds":[],"updatedAt":""}),
        ),
        document(
            "settings",
            "hearthland.settings.v1",
            json!({"schemaVersion":1,"farmContextId":farm,"revision":1,"modules":modules,"capabilities":capabilities,"readiness":{},"migratedLegacyKeys":["hearthland.homestead.profile.v1","hearthland.weather.config.v1","hearthland.land.map-settings.v1"],"updatedAt":""}),
        ),
        document(
            "settings",
            "hearthland.homestead.profile.v1",
            json!({"farmContextId":farm}),
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn projection_preserves_imported_domain_context_identity() {
        let user = json!({"id":"self","role":"child"});
        let context = json!({"activeFarmContextId":"farm:imported", "memberships":[{"id":"own-membership","participantId":"self","farmContextId":"farm:imported","roles":["member"],"status":"active"}]});
        let views = project(
            &user,
            "farm:storage",
            "installation:test",
            &Value::Null,
            &context,
            &Value::Null,
        );
        assert_eq!(views[0]["payload"]["activeFarmContextId"], "farm:imported");
        assert_eq!(
            views[0]["payload"]["memberships"].as_array().unwrap().len(),
            1
        );
        assert_eq!(views[1]["payload"]["farmContextId"], "farm:imported");
    }
    #[test]
    fn projection_excludes_other_people_profiles_audit_and_private_settings() {
        let user = json!({"id":"child-account","role":"child","display_name":"Child","color":"#123","updated_at":"now"});
        let identity = json!({"participants":{"self":{"id":"self","accountId":"child-account","type":"dependent","status":"active","secret":"PRIVATE"},"other":{"id":"other","displayName":"PRIVATE"}},"profiles":{"self":{"birthDate":"PRIVATE","emergencyContact":"PRIVATE"}},"managementState":{"audit":["PRIVATE"]}});
        let context = json!({"memberships":[{"id":"member-self","participantId":"self","farmContextId":"farm:test","roles":["member"],"status":"active"},{"id":"PRIVATE","participantId":"other","farmContextId":"farm:test"}],"properties":["PRIVATE"]});
        let settings = json!({"modules":{"module.tasks":{"enabled":true,"secret":"PRIVATE"}},"capabilities":{"capability.calendar-week-start":{"enabled":true,"value":"monday"},"capability.weather-provider":{"enabled":true,"value":"PRIVATE"}},"address":"PRIVATE"});
        let projection = project(
            &user,
            "farm:test",
            "installation:test",
            &identity,
            &context,
            &settings,
        );
        let text = serde_json::to_string(&projection).unwrap();
        assert!(!text.contains("PRIVATE"));
        assert!(text.contains("member-self"));
        assert!(text.contains("monday"));
        assert_eq!(
            projection[1]["payload"]["participants"]
                .as_object()
                .unwrap()
                .len(),
            1
        );
        assert_eq!(
            projection[0]["payload"]["memberships"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
    }
}
