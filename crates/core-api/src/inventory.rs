use crate::{auth, data_platform::WriteRecord};
use axum::http::StatusCode;
use serde_json::Value;
use sqlx::{Sqlite, Transaction};
use std::collections::HashMap;

const ITEM: &str = "inventory-item";
const LOT: &str = "inventory-lot";
const LOCATION: &str = "inventory-location";
const RESERVATION: &str = "inventory-reservation";
const STOCK_TRANSACTION: &str = "inventory-transaction";

/// Validates Inventory's append-only record contract before a shared data-platform
/// transaction is accepted. Quantities are always stored in their stated canonical
/// unit; balances remain derived from transaction records, never mutable summaries.
pub(crate) fn validate_write(write: &WriteRecord) -> Result<(), String> {
    let expected_prefix = match write.record_type.as_str() {
        ITEM => "inventory:item:",
        LOT => "inventory:lot:",
        LOCATION => "inventory:location:",
        RESERVATION => "inventory:reservation:",
        STOCK_TRANSACTION => "inventory:transaction:",
        _ => {
            return Err("Inventory records must use a supported inventory record type.".to_owned())
        }
    };
    if !write.id.starts_with(expected_prefix) || write.id.len() == expected_prefix.len() {
        return Err(format!(
            "{} records need an ID beginning with {}.",
            write.record_type, expected_prefix
        ));
    }
    let payload = object(&write.payload, "Inventory payload")?;
    match write.record_type.as_str() {
        ITEM => {
            required_text(payload, "name")?;
            let dimension = required_text(payload, "quantityKind")?;
            let canonical = required_text(payload, "canonicalUnit")?;
            if canonical_unit(dimension) != Some(canonical) {
                return Err(
                    "An inventory item must declare the canonical unit for its quantity kind."
                        .to_owned(),
                );
            }
        }
        LOT => {
            reference(payload, "itemId", "inventory:item:")?;
            required_text(payload, "label")?;
        }
        LOCATION => {
            required_text(payload, "name")?;
            optional_text(payload, "propertyLocationId")?;
        }
        RESERVATION => {
            reference(payload, "itemId", "inventory:item:")?;
            optional_reference(payload, "lotId", "inventory:lot:")?;
            optional_reference(payload, "locationId", "inventory:location:")?;
            quantity(payload)?;
            let state = required_text(payload, "status")?;
            if !matches!(state, "active" | "released" | "fulfilled") {
                return Err(
                    "An inventory reservation status must be active, released, or fulfilled."
                        .to_owned(),
                );
            }
        }
        STOCK_TRANSACTION => {
            if write.expected_version.unwrap_or(0) != 0
                || write.status.as_deref().unwrap_or("active") != "active"
            {
                return Err("Inventory transactions are append-only; create a correction instead of editing, archiving, or deleting one.".to_owned());
            }
            reference(payload, "itemId", "inventory:item:")?;
            optional_reference(payload, "lotId", "inventory:lot:")?;
            optional_reference(payload, "locationId", "inventory:location:")?;
            optional_reference(payload, "reservationId", "inventory:reservation:")?;
            let kind = required_text(payload, "kind")?;
            if !matches!(
                kind,
                "opening-balance"
                    | "purchase"
                    | "production"
                    | "transfer-in"
                    | "transfer-out"
                    | "consumption"
                    | "waste"
                    | "count-adjustment"
                    | "correction"
                    | "disposal"
            ) {
                return Err("An inventory transaction kind is invalid.".to_owned());
            }
            quantity(payload)?;
            required_text(payload, "occurredAt")?;
            if kind == "correction" {
                let prior = reference(
                    payload,
                    "correctionOfTransactionId",
                    "inventory:transaction:",
                )?;
                if prior == write.id {
                    return Err(
                        "An inventory correction must reference a different transaction."
                            .to_owned(),
                    );
                }
            } else if payload.get("correctionOfTransactionId").is_some() {
                return Err(
                    "Only a correction transaction can reference a prior transaction.".to_owned(),
                );
            }
        }
        _ => unreachable!(),
    }
    Ok(())
}

/// Rejects broken aggregate links in the same atomic transaction or in the active
/// farm context. This prevents a transaction from inventing a lot, item, location,
/// or reservation reference while still permitting an item and its opening lot to
/// be created together.
pub(crate) async fn validate_transaction(
    transaction: &mut Transaction<'_, Sqlite>,
    farm: &str,
    writes: &[WriteRecord],
) -> auth::ApiResult<()> {
    let proposed: HashMap<&str, &str> = writes
        .iter()
        .filter(|write| write.owner == "inventory")
        .map(|write| (write.id.as_str(), write.record_type.as_str()))
        .collect();
    for write in writes.iter().filter(|write| write.owner == "inventory") {
        let payload = object(&write.payload, "Inventory payload")
            .map_err(|message| auth::api_error(StatusCode::BAD_REQUEST, message))?;
        for (id, record_type) in references(write.record_type.as_str(), payload) {
            if proposed.get(id).copied() == Some(record_type) {
                continue;
            }
            let exists: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM data_records WHERE id = ? AND farm_context_id = ? AND owner = 'inventory' AND record_type = ? AND status = 'active'",
            )
            .bind(id)
            .bind(farm)
            .bind(record_type)
            .fetch_one(&mut **transaction)
            .await
            .map_err(auth::internal_error)?;
            if exists == 0 {
                return Err(auth::api_error(
                    StatusCode::BAD_REQUEST,
                    format!("Inventory reference {id} was not found in this farm."),
                ));
            }
        }
    }
    validate_ledger_balances(transaction, farm, writes).await?;
    Ok(())
}

async fn validate_ledger_balances(
    transaction: &mut Transaction<'_, Sqlite>,
    farm: &str,
    writes: &[WriteRecord],
) -> auth::ApiResult<()> {
    let historical: Vec<String> = sqlx::query_scalar(
        "SELECT payload_json FROM data_records WHERE farm_context_id = ? AND owner = 'inventory' AND record_type = 'inventory-transaction' AND status = 'active'",
    )
    .bind(farm)
    .fetch_all(&mut **transaction)
    .await
    .map_err(auth::internal_error)?;
    let mut balances = HashMap::<String, f64>::new();
    for raw in historical {
        let payload: Value = serde_json::from_str(&raw).map_err(auth::internal_error)?;
        apply_balance(
            &mut balances,
            object(&payload, "Stored inventory transaction")
                .map_err(|message| auth::api_error(StatusCode::CONFLICT, message))?,
        )?;
    }
    for write in writes
        .iter()
        .filter(|write| write.owner == "inventory" && write.record_type == STOCK_TRANSACTION)
    {
        apply_balance(
            &mut balances,
            object(&write.payload, "Inventory transaction")
                .map_err(|message| auth::api_error(StatusCode::BAD_REQUEST, message))?,
        )?;
    }
    Ok(())
}

fn apply_balance(
    balances: &mut HashMap<String, f64>,
    payload: &serde_json::Map<String, Value>,
) -> auth::ApiResult<()> {
    let item_id = reference(payload, "itemId", "inventory:item:")
        .map_err(|message| auth::api_error(StatusCode::BAD_REQUEST, message))?;
    let amount = payload
        .get("quantity")
        .and_then(Value::as_object)
        .and_then(|quantity| quantity.get("normalized"))
        .and_then(Value::as_f64)
        .ok_or_else(|| {
            auth::api_error(
                StatusCode::BAD_REQUEST,
                "Inventory transaction quantity is invalid.",
            )
        })?;
    let direction = required_text(payload, "direction")
        .map_err(|message| auth::api_error(StatusCode::BAD_REQUEST, message))?;
    let delta = if direction == "increase" {
        amount
    } else {
        -amount
    };
    apply_bucket(balances, format!("item:{item_id}"), delta)?;
    if let Some(Value::String(lot_id)) = payload.get("lotId") {
        apply_bucket(balances, format!("lot:{lot_id}"), delta)?;
    }
    Ok(())
}

fn apply_bucket(
    balances: &mut HashMap<String, f64>,
    bucket: String,
    delta: f64,
) -> auth::ApiResult<()> {
    let next = balances.get(&bucket).copied().unwrap_or(0.0) + delta;
    if next < -0.000_001 {
        return Err(auth::api_error(
            StatusCode::CONFLICT,
            "This transaction would make inventory negative. Record an opening balance, correct the earlier transaction, or count the stock first.",
        ));
    }
    balances.insert(bucket, if next.abs() < 0.000_001 { 0.0 } else { next });
    Ok(())
}
fn references<'a>(
    record_type: &str,
    payload: &'a serde_json::Map<String, Value>,
) -> Vec<(&'a str, &'static str)> {
    let mut result = Vec::new();
    let push = |result: &mut Vec<(&'a str, &'static str)>, key: &str, expected: &'static str| {
        if let Some(Value::String(id)) = payload.get(key) {
            result.push((id, expected));
        }
    };
    match record_type {
        LOT => push(&mut result, "itemId", ITEM),
        RESERVATION => {
            push(&mut result, "itemId", ITEM);
            push(&mut result, "lotId", LOT);
            push(&mut result, "locationId", LOCATION);
        }
        STOCK_TRANSACTION => {
            push(&mut result, "itemId", ITEM);
            push(&mut result, "lotId", LOT);
            push(&mut result, "locationId", LOCATION);
            push(&mut result, "reservationId", RESERVATION);
            push(&mut result, "correctionOfTransactionId", STOCK_TRANSACTION);
        }
        _ => {}
    }
    result
}

fn object<'a>(value: &'a Value, label: &str) -> Result<&'a serde_json::Map<String, Value>, String> {
    value
        .as_object()
        .ok_or_else(|| format!("{label} must be an object."))
}
fn required_text<'a>(
    value: &'a serde_json::Map<String, Value>,
    key: &str,
) -> Result<&'a str, String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| format!("Inventory payload requires {key}."))
}
fn optional_text(value: &serde_json::Map<String, Value>, key: &str) -> Result<(), String> {
    if let Some(value) = value.get(key) {
        value
            .as_str()
            .filter(|value| !value.trim().is_empty())
            .ok_or_else(|| format!("Inventory payload {key} must be a non-empty string."))?;
    }
    Ok(())
}
fn reference<'a>(
    value: &'a serde_json::Map<String, Value>,
    key: &str,
    prefix: &str,
) -> Result<&'a str, String> {
    let id = required_text(value, key)?;
    if !id.starts_with(prefix) {
        return Err(format!(
            "Inventory payload {key} must reference a {prefix} record."
        ));
    }
    Ok(id)
}
fn optional_reference(
    value: &serde_json::Map<String, Value>,
    key: &str,
    prefix: &str,
) -> Result<(), String> {
    if value.get(key).is_some() {
        reference(value, key, prefix)?;
    }
    Ok(())
}
fn canonical_unit(dimension: &str) -> Option<&'static str> {
    match dimension {
        "count" => Some("count"),
        "mass" => Some("g"),
        "volume" => Some("liter"),
        "length" => Some("ft"),
        _ => None,
    }
}
fn factor(dimension: &str, unit: &str) -> Option<f64> {
    match (dimension, unit) {
        ("count", "count") => Some(1.0),
        ("count", "dozen") => Some(12.0),
        ("mass", "g") => Some(1.0),
        ("mass", "kg") => Some(1000.0),
        ("mass", "oz") => Some(28.349523125),
        ("mass", "lb") => Some(453.59237),
        ("volume", "ml") => Some(0.001),
        ("volume", "liter") => Some(1.0),
        ("volume", "qt") => Some(0.946352946),
        ("volume", "gal") => Some(3.785411784),
        ("length", "in") => Some(1.0 / 12.0),
        ("length", "ft") => Some(1.0),
        ("length", "m") => Some(3.280839895),
        _ => None,
    }
}
fn quantity(payload: &serde_json::Map<String, Value>) -> Result<(), String> {
    let value = payload
        .get("quantity")
        .and_then(Value::as_object)
        .ok_or_else(|| "Inventory payload requires a quantity object.".to_owned())?;
    let amount = value
        .get("value")
        .and_then(Value::as_f64)
        .filter(|number| number.is_finite() && *number > 0.0)
        .ok_or_else(|| "Inventory quantity value must be a positive finite number.".to_owned())?;
    let dimension = required_text(value, "dimension")?;
    let unit = required_text(value, "unit")?;
    let normalized = value
        .get("normalized")
        .and_then(Value::as_f64)
        .filter(|number| number.is_finite() && *number > 0.0)
        .ok_or_else(|| {
            "Inventory quantity normalized value must be a positive finite number.".to_owned()
        })?;
    let expected = factor(dimension, unit).ok_or_else(|| {
        "Inventory quantity uses an unsupported unit for its dimension.".to_owned()
    })? * amount;
    if (normalized - expected).abs() > expected.abs().max(1.0) * 0.000_001 {
        return Err(
            "Inventory quantity normalized value does not match its unit conversion.".to_owned(),
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use sqlx::sqlite::SqlitePoolOptions;

    fn item() -> WriteRecord {
        WriteRecord {
            id: "inventory:item:feed".to_owned(),
            owner: "inventory".to_owned(),
            record_type: ITEM.to_owned(),
            schema_version: 5,
            expected_version: Some(0),
            status: Some("active".to_owned()),
            payload: json!({"name":"Layer feed","quantityKind":"mass","canonicalUnit":"g"}),
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        }
    }
    fn stock_transaction(item_id: &str) -> WriteRecord {
        WriteRecord {
            id: "inventory:transaction:opening-feed".to_owned(),
            owner: "inventory".to_owned(),
            record_type: STOCK_TRANSACTION.to_owned(),
            schema_version: 5,
            expected_version: Some(0),
            status: Some("active".to_owned()),
            payload: json!({"kind":"opening-balance","direction":"increase","itemId":item_id,"quantity":{"value":2.0,"unit":"kg","dimension":"mass","normalized":2000.0},"occurredAt":"2026-08-14T00:00:00Z"}),
            source_owner: None,
            source_record_id: None,
            source_routine_id: None,
        }
    }

    #[test]
    fn validates_canonical_units_and_append_only_transactions() {
        validate_write(&item()).expect("canonical item should be valid");
        validate_write(&stock_transaction("inventory:item:feed"))
            .expect("converted opening balance should be valid");
        let mut invalid = stock_transaction("inventory:item:feed");
        invalid.payload["quantity"]["normalized"] = json!(20.0);
        assert!(validate_write(&invalid)
            .unwrap_err()
            .contains("does not match"));
        let mut edit = stock_transaction("inventory:item:feed");
        edit.expected_version = Some(1);
        assert!(validate_write(&edit).unwrap_err().contains("append-only"));
    }

    #[tokio::test]
    async fn rejects_unknown_inventory_references_before_mutation() {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("database");
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .expect("migrations");
        let mut transaction = database.begin().await.expect("transaction");
        let error = validate_transaction(
            &mut transaction,
            "farm:default",
            &[stock_transaction("inventory:item:missing")],
        )
        .await
        .expect_err("missing item must be rejected");
        assert_eq!(error.0, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn rejects_a_transaction_that_would_make_stock_negative() {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("database");
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .expect("migrations");
        let mut database_transaction = database.begin().await.expect("transaction");
        let mut consumption = stock_transaction("inventory:item:feed");
        consumption.id = "inventory:transaction:feed-consumption".to_owned();
        consumption.payload["kind"] = json!("consumption");
        consumption.payload["direction"] = json!("decrease");
        let error = validate_transaction(
            &mut database_transaction,
            "farm:default",
            &[item(), consumption],
        )
        .await
        .expect_err("stock cannot fall below zero");
        assert_eq!(error.0, StatusCode::CONFLICT);
    }
    #[tokio::test]
    async fn accepts_linked_item_and_opening_balance_in_one_operation() {
        let database = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("database");
        sqlx::migrate!("../../migrations")
            .run(&database)
            .await
            .expect("migrations");
        let mut database_transaction = database.begin().await.expect("transaction");
        validate_transaction(
            &mut database_transaction,
            "farm:default",
            &[item(), stock_transaction("inventory:item:feed")],
        )
        .await
        .expect("linked records should validate together");
    }
}
