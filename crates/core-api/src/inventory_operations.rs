use super::{
    object, required_text, validate_write, ITEM, LOCATION, LOT, RESERVATION, STOCK_TRANSACTION,
};
use crate::{auth, data_platform::WriteRecord};
use axum::http::StatusCode;
use serde_json::{Map, Value};
use sqlx::{Sqlite, Transaction};
use std::collections::{HashMap, HashSet};

type Payload = Map<String, Value>;
type Scope = (String, String, String);
#[derive(Clone)]
struct Record {
    kind: String,
    status: String,
    payload: Payload,
}
fn bad(message: impl Into<String>) -> (StatusCode, axum::Json<auth::ErrorResponse>) {
    auth::api_error(StatusCode::BAD_REQUEST, message)
}

fn scope(payload: &Payload) -> Scope {
    (
        string(payload, "itemId").to_owned(),
        string(payload, "lotId").to_owned(),
        string(payload, "locationId").to_owned(),
    )
}
fn string<'a>(payload: &'a Payload, key: &str) -> &'a str {
    payload.get(key).and_then(Value::as_str).unwrap_or("")
}
fn amount(payload: &Payload) -> f64 {
    payload
        .get("quantity")
        .and_then(|q| q.get("normalized"))
        .and_then(Value::as_f64)
        .unwrap_or(f64::NAN)
}
fn delta(payload: &Payload) -> f64 {
    amount(payload)
        * if string(payload, "direction") == "increase" {
            1.0
        } else {
            -1.0
        }
}
fn equal(a: f64, b: f64) -> bool {
    a.is_finite() && b.is_finite() && (a - b).abs() <= 0.000_001
}

pub(super) async fn validate(
    transaction: &mut Transaction<'_, Sqlite>,
    farm: &str,
    writes: &[WriteRecord],
) -> auth::ApiResult<()> {
    let writes: Vec<_> = writes
        .iter()
        .filter(|write| write.owner == "inventory")
        .collect();
    if writes.is_empty() {
        return Ok(());
    }
    let rows: Vec<(String, String, String, String)> = sqlx::query_as("SELECT id, record_type, status, payload_json FROM data_records WHERE farm_context_id=? AND owner='inventory'")
        .bind(farm).fetch_all(&mut **transaction).await.map_err(auth::internal_error)?;
    let mut existing = HashMap::new();
    for (id, kind, status, raw) in rows {
        let value: Value = serde_json::from_str(&raw).map_err(auth::internal_error)?;
        existing.insert(
            id,
            Record {
                kind,
                status,
                payload: object(&value, "Stored inventory record")
                    .map_err(bad)?
                    .clone(),
            },
        );
    }
    let mut proposed = existing.clone();
    let mut ids = HashSet::new();
    for write in &writes {
        validate_write(write).map_err(bad)?;
        if !ids.insert(&write.id) {
            return Err(bad(
                "An inventory operation cannot write the same record twice.",
            ));
        }
        let payload = object(&write.payload, "Inventory record")
            .map_err(bad)?
            .clone();
        if let Some(prior) = existing.get(&write.id) {
            if prior.kind != write.record_type || prior.kind == STOCK_TRANSACTION {
                return Err(bad(
                    "Inventory record types and ledger entries cannot be rewritten.",
                ));
            }
            let immutable: &[&str] = match prior.kind.as_str() {
                ITEM => &["quantityKind", "canonicalUnit"],
                LOT => &["itemId"],
                RESERVATION => &["taskId", "itemId", "lotId", "locationId", "quantity"],
                _ => &[],
            };
            if prior.kind == RESERVATION
                && string(&prior.payload, "status") != "active"
                && prior.payload.get("status") != payload.get("status")
            {
                return Err(bad(
                    "Resolved reservations cannot be reactivated. Create a new reservation.",
                ));
            }
            if immutable
                .iter()
                .any(|key| prior.payload.get(*key) != payload.get(*key))
            {
                return Err(bad(
                    "An existing item's units or lot ownership cannot change.",
                ));
            }
        }
        if write.status.as_deref() == Some("deleted") {
            return Err(bad(
                "Archive inventory records instead of deleting their history.",
            ));
        }
        proposed.insert(
            write.id.clone(),
            Record {
                kind: write.record_type.clone(),
                status: write.status.clone().unwrap_or_else(|| "active".into()),
                payload,
            },
        );
    }
    let resolve = |id: &str, kind: &str| -> auth::ApiResult<&Record> {
        proposed
            .get(id)
            .filter(|r| r.kind == kind && r.status == "active")
            .ok_or_else(|| {
                bad("A linked inventory record is missing, archived, or outside this farm.")
            })
    };
    let mut corrected: HashSet<String> = existing
        .values()
        .filter(|r| r.kind == STOCK_TRANSACTION)
        .filter_map(|r| {
            r.payload
                .get("correctionOfTransactionId")
                .and_then(Value::as_str)
                .map(str::to_owned)
        })
        .collect();
    let mut balances = HashMap::<Scope, f64>::new();
    // Stored entries are summed without relying on UUID, timestamp, or query order.
    for record in existing
        .values()
        .filter(|r| r.kind == STOCK_TRANSACTION && r.status == "active")
    {
        *balances.entry(scope(&record.payload)).or_default() += delta(&record.payload);
    }
    for write in &writes {
        let payload = object(&write.payload, "Inventory record").map_err(bad)?;
        if write.status.as_deref().unwrap_or("active") != "active" {
            continue;
        }
        if matches!(
            write.record_type.as_str(),
            LOT | RESERVATION | STOCK_TRANSACTION
        ) {
            let item = resolve(string(payload, "itemId"), ITEM)?;
            if let Some(quantity) = payload.get("quantity") {
                if quantity.get("dimension") != item.payload.get("quantityKind") {
                    return Err(bad("Stock quantity must use the item's quantity type."));
                }
            }
            if !string(payload, "lotId").is_empty() {
                let lot = resolve(string(payload, "lotId"), LOT)?;
                if lot.payload.get("itemId") != payload.get("itemId") {
                    return Err(bad("The lot belongs to another item."));
                }
            }
            if !string(payload, "locationId").is_empty() {
                resolve(string(payload, "locationId"), LOCATION)?;
            }
            if !string(payload, "reservationId").is_empty() {
                let reservation = resolve(string(payload, "reservationId"), RESERVATION)?;
                if reservation.payload.get("itemId") != payload.get("itemId") {
                    return Err(bad("The reservation belongs to another item."));
                }
            }
        }
        if !string(payload, "propertyLocationId").is_empty() {
            let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM data_records WHERE (id=? OR source_record_id=?) AND farm_context_id=? AND owner='property' AND status='active')")
                .bind(string(payload,"propertyLocationId")).bind(string(payload,"propertyLocationId")).bind(farm).fetch_one(&mut **transaction).await.map_err(auth::internal_error)?;
            if !exists {
                return Err(bad(
                    "The linked property location is unavailable in this farm.",
                ));
            }
        }
        if !string(payload, "documentId").is_empty() {
            let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM documents WHERE id=? AND farm_context_id=? AND status='active')")
                .bind(string(payload,"documentId")).bind(farm).fetch_one(&mut **transaction).await.map_err(auth::internal_error)?;
            if !exists {
                return Err(bad("The linked document is unavailable in this farm."));
            }
        }
        if write.record_type == RESERVATION
            && !string(payload, "taskId").is_empty()
            && string(payload, "status") == "active"
        {
            let task: Option<String> = sqlx::query_scalar("SELECT payload_json FROM data_records WHERE farm_context_id=? AND owner='tasks' AND status='active' AND (id=? OR source_record_id=?)")
                .bind(farm).bind(string(payload,"taskId")).bind(string(payload,"taskId")).fetch_optional(&mut **transaction).await.map_err(auth::internal_error)?;
            let task: Value = task
                .and_then(|raw| serde_json::from_str(&raw).ok())
                .ok_or_else(|| bad("Choose an existing task in this farm."))?;
            if task["id"].as_str() != Some(string(payload, "taskId"))
                || task["done"] == true
                || task["archived"] == true
                || !matches!(task["status"].as_str(), Some("open" | "needs_rework"))
            {
                return Err(bad("Supplies can only be reserved for unfinished work."));
            }
        }
        if write.record_type != STOCK_TRANSACTION {
            continue;
        }
        let kind = string(payload, "kind");
        if matches!(kind, "transfer-in" | "transfer-out") {
            let transfer = required_text(payload, "transferId").map_err(bad)?;
            let pair: Vec<_> = writes
                .iter()
                .filter(|w| {
                    w.record_type == STOCK_TRANSACTION
                        && w.payload.get("transferId").and_then(Value::as_str) == Some(transfer)
                })
                .collect();
            if pair.len() != 2
                || existing.values().any(|r| {
                    r.kind == STOCK_TRANSACTION && string(&r.payload, "transferId") == transfer
                })
            {
                return Err(bad("A transfer requires one new, atomic out/in pair."));
            }
            let other = object(
                &pair
                    .iter()
                    .find(|w| w.id != write.id)
                    .ok_or_else(|| bad("Transfer pair is missing."))?
                    .payload,
                "Transfer",
            )
            .map_err(bad)?;
            if string(other, "kind")
                != if kind == "transfer-in" {
                    "transfer-out"
                } else {
                    "transfer-in"
                }
                || payload.get("itemId") != other.get("itemId")
                || string(payload, "lotId") != string(other, "lotId")
                || string(payload, "locationId") == string(other, "locationId")
                || !equal(amount(payload), amount(other))
            {
                return Err(bad("A transfer must move equal quantities of the same item and lot between different locations."));
            }
        } else if payload.get("transferId").is_some_and(|v| !v.is_null()) {
            return Err(bad("Only transfers can declare a transfer pair."));
        }
        if kind == "correction" {
            required_text(payload, "reason").map_err(bad)?;
            let original_id = required_text(payload, "correctionOfTransactionId").map_err(bad)?;
            let original = existing
                .get(original_id)
                .filter(|r| r.kind == STOCK_TRANSACTION && r.status == "active")
                .ok_or_else(|| bad("A correction needs an existing ledger entry in this farm."))?;
            if !corrected.insert(original_id.into()) {
                return Err(auth::api_error(
                    StatusCode::CONFLICT,
                    "This ledger entry already has a reversal.",
                ));
            }
            if scope(payload) != scope(&original.payload)
                || !equal(delta(payload), -delta(&original.payload))
            {
                return Err(bad("A reversal must exactly offset the original item, lot, location, and quantity."));
            }
            let original_transfer = string(&original.payload, "transferId");
            if !original_transfer.is_empty() {
                let originals: Vec<_> = existing
                    .iter()
                    .filter(|(_, r)| {
                        r.kind == STOCK_TRANSACTION
                            && string(&r.payload, "transferId") == original_transfer
                    })
                    .collect();
                if originals.len() != 2
                    || !originals.iter().all(|(id, _)| {
                        writes.iter().any(|w| {
                            w.payload.get("kind").and_then(Value::as_str) == Some("correction")
                                && w.payload
                                    .get("correctionOfTransactionId")
                                    .and_then(Value::as_str)
                                    == Some(id.as_str())
                        })
                    })
                {
                    return Err(bad("Reverse both sides of a transfer in one operation."));
                }
            }
        }
        if kind == "count-adjustment" {
            required_text(payload, "reason").map_err(bad)?;
            let expected = payload
                .get("expectedBalance")
                .and_then(Value::as_f64)
                .ok_or_else(|| bad("A count needs its reviewed expected balance."))?;
            let observed = payload
                .get("observedBalance")
                .and_then(Value::as_f64)
                .filter(|v| v.is_finite() && *v >= 0.0)
                .ok_or_else(|| bad("Observed stock cannot be negative."))?;
            let current = balances.get(&scope(payload)).copied().unwrap_or(0.0);
            if !equal(expected, current) {
                return Err(auth::api_error(StatusCode::CONFLICT,"Stock changed since this count was reviewed. Refresh and review the count again."));
            }
            if !equal(delta(payload), observed - expected) {
                return Err(bad(
                    "The count adjustment must equal observed stock minus reviewed stock.",
                ));
            }
        }
        *balances.entry(scope(payload)).or_default() += delta(payload);
    }
    if balances
        .values()
        .any(|value| !value.is_finite() || *value < -0.000_001)
    {
        return Err(auth::api_error(StatusCode::CONFLICT,"This operation would make stock negative at the selected lot or location. Review the history, record missing stock, or count it first."));
    }
    let mut reserved = HashMap::<Scope, f64>::new();
    for record in proposed.values().filter(|r| {
        r.kind == RESERVATION && r.status == "active" && string(&r.payload, "status") == "active"
    }) {
        *reserved.entry(scope(&record.payload)).or_default() += amount(&record.payload);
    }
    if reserved
        .iter()
        .any(|(scope, amount)| *amount > balances.get(scope).copied().unwrap_or(0.0) + 0.000_001)
    {
        return Err(auth::api_error(StatusCode::CONFLICT, "There is not enough unreserved stock at this lot or location. Release a reservation or record missing stock first."));
    }
    for write in writes
        .iter()
        .filter(|w| w.status.as_deref().unwrap_or("active") != "active")
    {
        let has_stock = balances.iter().any(|((item, lot, location), v)| {
            *v > 0.000_001
                && match write.record_type.as_str() {
                    ITEM => item == &write.id,
                    LOT => lot == &write.id,
                    LOCATION => location == &write.id,
                    _ => false,
                }
        });
        let active_child = proposed.values().any(|r| {
            r.status == "active"
                && matches!(r.kind.as_str(), LOT | RESERVATION)
                && (r.kind != RESERVATION || string(&r.payload, "status") == "active")
                && ["itemId", "lotId", "locationId"]
                    .iter()
                    .any(|key| string(&r.payload, key) == write.id)
        });
        if has_stock || active_child {
            return Err(auth::api_error(StatusCode::CONFLICT,"Move or reconcile remaining stock and archive active lots or reservations before archiving this record."));
        }
    }
    Ok(())
}
