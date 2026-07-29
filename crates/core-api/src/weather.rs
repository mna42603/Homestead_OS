use crate::{
    auth,
    credentials::{CredentialVault, OsCredentialVault},
    security_events, AppState,
};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::{delete, post},
    Json, Router,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WeatherCredentialRequest {
    provider: String,
    secret: String,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/weather/credentials", post(save_credential))
        .route(
            "/api/weather/credentials/{provider}",
            delete(delete_credential),
        )
}

async fn save_credential(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<WeatherCredentialRequest>,
) -> auth::ApiResult<StatusCode> {
    let actor = auth::require_elevation(&state, &headers).await?;
    if !matches!(
        request.provider.as_str(),
        "visual_crossing" | "home_assistant"
    ) || request.secret.trim().len() < 8
    {
        return Err(auth::api_error(
            StatusCode::BAD_REQUEST,
            "A supported weather credential is required.",
        ));
    }
    let reference = format!("weather:{}", request.provider);
    let secret = request.secret;
    let key = reference.clone();
    tokio::task::spawn_blocking(move || {
        OsCredentialVault::new("Homestead OS Weather").store(&key, &secret)
    })
    .await
    .map_err(auth::internal_error)?
    .map_err(|_| {
        auth::api_error(
            StatusCode::SERVICE_UNAVAILABLE,
            "The operating-system credential store could not save this weather credential.",
        )
    })?;
    sqlx::query("INSERT INTO weather_credential_references(provider,credential_reference,updated_by_user_id) VALUES(?,?,?) ON CONFLICT(provider) DO UPDATE SET credential_reference=excluded.credential_reference,updated_by_user_id=excluded.updated_by_user_id,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')").bind(&request.provider).bind(reference).bind(&actor.id).execute(&state.database).await.map_err(auth::internal_error)?;
    security_events::record(
        &state,
        "credential.weather.rotated",
        "high",
        Some(&actor.id),
        "success",
    )
    .await;
    Ok(StatusCode::NO_CONTENT)
}

async fn delete_credential(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(provider): axum::extract::Path<String>,
) -> auth::ApiResult<StatusCode> {
    let actor = auth::require_elevation(&state, &headers).await?;
    let reference: Option<String> = sqlx::query_scalar(
        "SELECT credential_reference FROM weather_credential_references WHERE provider=?",
    )
    .bind(&provider)
    .fetch_optional(&state.database)
    .await
    .map_err(auth::internal_error)?;
    if let Some(reference) = reference {
        tokio::task::spawn_blocking(move || {
            OsCredentialVault::new("Homestead OS Weather").delete(&reference)
        })
        .await
        .map_err(auth::internal_error)?
        .map_err(auth::internal_error)?;
    }
    sqlx::query("DELETE FROM weather_credential_references WHERE provider=?")
        .bind(provider)
        .execute(&state.database)
        .await
        .map_err(auth::internal_error)?;
    security_events::record(
        &state,
        "credential.weather.revoked",
        "high",
        Some(&actor.id),
        "success",
    )
    .await;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
pub(crate) struct ForecastRequest {
    provider: String,
    location: String,
    temperature_unit: String,
    #[serde(default)]
    force_refresh: bool,
    latitude: Option<f64>,
    longitude: Option<f64>,
}
fn failure(status: StatusCode, message: &str) -> (StatusCode, Json<Value>) {
    (status, Json(json!({"error":message})))
}
fn value(value: &Value, path: &[&str]) -> Option<f64> {
    let mut current = value;
    for key in path {
        current = current.get(*key)?
    }
    current.as_f64()
}
fn text<'a>(value: &'a Value, path: &[&str]) -> Option<&'a str> {
    let mut current = value;
    for key in path {
        current = current.get(*key)?
    }
    current.as_str()
}
fn c_to_f(value: f64) -> f64 {
    value * 9.0 / 5.0 + 32.0
}
fn kmh_to_mph(value: f64) -> f64 {
    value * 0.621_371
}
fn convert_temperature(value: f64, celsius: bool) -> f64 {
    if celsius {
        value
    } else {
        c_to_f(value)
    }
}
fn convert_forecast_temperature(value: f64, unit: &str, celsius: bool) -> f64 {
    match (unit, celsius) {
        ("F", true) => (value - 32.0) * 5.0 / 9.0,
        ("C", false) => c_to_f(value),
        _ => value,
    }
}

async fn get_json(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    let response = client
        .get(url)
        .header("Accept", "application/geo+json")
        .header(
            "User-Agent",
            "Homestead-OS/0.1 (local self-hosted weather client)",
        )
        .send()
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!("Weather provider returned {}.", response.status()));
    }
    response
        .json::<Value>()
        .await
        .map_err(|error| error.to_string())
}
pub(crate) async fn forecast(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<ForecastRequest>,
) -> (StatusCode, Json<Value>) {
    if auth::authenticated_user(&state, &headers).await.is_err() {
        return failure(StatusCode::UNAUTHORIZED, "Sign in to use weather.");
    }
    let _ = request.force_refresh;
    if request.provider != "nws" {
        return failure(
            StatusCode::BAD_REQUEST,
            "The local service currently supports the National Weather Service provider.",
        );
    }
    if request.location.trim().is_empty()
        && (request.latitude.is_none() || request.longitude.is_none())
    {
        return failure(
            StatusCode::BAD_REQUEST,
            "A saved location or coordinates are required.",
        );
    }
    let (latitude, longitude, location) =
        if let (Some(latitude), Some(longitude)) = (request.latitude, request.longitude) {
            if latitude.is_finite() && longitude.is_finite() {
                (latitude, longitude, request.location.trim().to_string())
            } else {
                return failure(
                    StatusCode::BAD_REQUEST,
                    "Saved weather coordinates are invalid.",
                );
            }
        } else {
            let geocode = match state
                .client
                .get("https://geocoding-api.open-meteo.com/v1/search")
                .query(&[
                    ("name", request.location.trim()),
                    ("count", "1"),
                    ("language", "en"),
                    ("countryCode", "US"),
                ])
                .send()
                .await
            {
                Ok(response) if response.status().is_success() => {
                    match response.json::<Value>().await {
                        Ok(value) => value,
                        Err(_) => {
                            return failure(
                                StatusCode::BAD_GATEWAY,
                                "The location service returned invalid data.",
                            )
                        }
                    }
                }
                _ => {
                    return failure(
                        StatusCode::BAD_GATEWAY,
                        "The location service could not be reached.",
                    )
                }
            };
            let place = match geocode
                .get("results")
                .and_then(Value::as_array)
                .and_then(|items| items.first())
            {
                Some(value) => value,
                None => {
                    return failure(
                        StatusCode::NOT_FOUND,
                        "Location not found. Include a city and state or a 5-digit ZIP code.",
                    )
                }
            };
            let latitude = match place.get("latitude").and_then(Value::as_f64) {
                Some(value) => value,
                None => {
                    return failure(
                        StatusCode::BAD_GATEWAY,
                        "The location did not include latitude.",
                    )
                }
            };
            let longitude = match place.get("longitude").and_then(Value::as_f64) {
                Some(value) => value,
                None => {
                    return failure(
                        StatusCode::BAD_GATEWAY,
                        "The location did not include longitude.",
                    )
                }
            };
            let location = [
                place.get("name").and_then(Value::as_str),
                place.get("admin1").and_then(Value::as_str),
            ]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(", ");
            (latitude, longitude, location)
        };
    let points = match get_json(
        &state.client,
        &format!("https://api.weather.gov/points/{latitude},{longitude}"),
    )
    .await
    {
        Ok(value) => value,
        Err(error) => return failure(StatusCode::BAD_GATEWAY, &error),
    };
    let forecast_url = match text(&points, &["properties", "forecast"]) {
        Some(value) => value,
        None => {
            return failure(
                StatusCode::BAD_GATEWAY,
                "NWS did not return a forecast office for this location.",
            )
        }
    };
    let stations_url = match text(&points, &["properties", "observationStations"]) {
        Some(value) => value,
        None => {
            return failure(
                StatusCode::BAD_GATEWAY,
                "NWS did not return observation stations for this location.",
            )
        }
    };
    let forecast = match get_json(&state.client, forecast_url).await {
        Ok(value) => value,
        Err(error) => return failure(StatusCode::BAD_GATEWAY, &error),
    };
    let periods = forecast
        .get("properties")
        .and_then(|value| value.get("periods"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if periods.is_empty() {
        return failure(
            StatusCode::BAD_GATEWAY,
            "NWS forecast periods are unavailable.",
        );
    }
    let stations = match get_json(&state.client, stations_url).await {
        Ok(value) => value,
        Err(error) => return failure(StatusCode::BAD_GATEWAY, &error),
    };
    let station_url = stations
        .get("features")
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .and_then(|item| item.get("id"))
        .and_then(Value::as_str);
    let observation = match station_url {
        Some(url) => get_json(&state.client, &format!("{url}/observations/latest"))
            .await
            .ok(),
        None => None,
    };
    let current_period = &periods[0];
    let celsius = request.temperature_unit == "celsius";
    let forecast_temp = value(current_period, &["temperature"]).unwrap_or(0.0);
    let forecast_unit = text(current_period, &["temperatureUnit"]).unwrap_or("F");
    let observed_c = observation
        .as_ref()
        .and_then(|item| value(item, &["properties", "temperature", "value"]));
    let apparent_c = observation
        .as_ref()
        .and_then(|item| value(item, &["properties", "heatIndex", "value"]))
        .or_else(|| {
            observation
                .as_ref()
                .and_then(|item| value(item, &["properties", "windChill", "value"]))
        })
        .or(observed_c);
    let temperature = observed_c
        .map(|value| convert_temperature(value, celsius))
        .unwrap_or_else(|| convert_forecast_temperature(forecast_temp, forecast_unit, celsius));
    let apparent = apparent_c
        .map(|value| convert_temperature(value, celsius))
        .unwrap_or(temperature);
    let wind_kmh = observation
        .as_ref()
        .and_then(|item| value(item, &["properties", "windSpeed", "value"]))
        .unwrap_or(0.0);
    let condition = observation
        .as_ref()
        .and_then(|item| text(item, &["properties", "textDescription"]))
        .filter(|value| !value.is_empty())
        .or_else(|| text(current_period, &["shortForecast"]))
        .unwrap_or("Current conditions");
    let day = periods
        .iter()
        .find(|item| item.get("isDaytime").and_then(Value::as_bool) == Some(true))
        .unwrap_or(current_period);
    let night = periods
        .iter()
        .find(|item| item.get("isDaytime").and_then(Value::as_bool) == Some(false))
        .unwrap_or(current_period);
    let high = convert_forecast_temperature(
        value(day, &["temperature"]).unwrap_or(forecast_temp),
        text(day, &["temperatureUnit"]).unwrap_or("F"),
        celsius,
    );
    let low = convert_forecast_temperature(
        value(night, &["temperature"]).unwrap_or(forecast_temp),
        text(night, &["temperatureUnit"]).unwrap_or("F"),
        celsius,
    );
    let rain = value(current_period, &["probabilityOfPrecipitation", "value"]).unwrap_or(0.0);
    let daily=periods.iter().filter(|item|item.get("isDaytime").and_then(Value::as_bool)==Some(true)).take(5).map(|period|{
  let index=periods.iter().position(|candidate|std::ptr::eq(candidate,period)).unwrap_or(0);
  let next_night=periods.iter().skip(index+1).find(|item|item.get("isDaytime").and_then(Value::as_bool)==Some(false)).unwrap_or(period);
  let unit=text(period,&["temperatureUnit"]).unwrap_or("F");
  json!({"date":text(period,&["startTime"]).unwrap_or("").get(0..10).unwrap_or(""),"high":convert_forecast_temperature(value(period,&["temperature"]).unwrap_or(0.0),unit,celsius),"low":convert_forecast_temperature(value(next_night,&["temperature"]).unwrap_or(0.0),text(next_night,&["temperatureUnit"]).unwrap_or(unit),celsius),"rainChance":value(period,&["probabilityOfPrecipitation","value"]).unwrap_or(0.0),"windSpeed":0.0,"weatherCode":0})
 }).collect::<Vec<_>>();
    (
        StatusCode::OK,
        Json(
            json!({"provider":"nws","location":location,"temperature":temperature,"apparent_temperature":apparent,"high":high,"low":low,"rain_chance":rain,"wind_speed":if celsius{wind_kmh}else{kmh_to_mph(wind_kmh)},"condition":condition,"temperature_unit":if celsius{"°C"}else{"°F"},"wind_unit":if celsius{"km/h"}else{"mph"},"fetchedAt":Utc::now().to_rfc3339(),"stale":false,"daily":daily}),
        ),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn temperature_conversion_is_stable() {
        assert!((c_to_f(0.0) - 32.0).abs() < 0.001);
        assert!((kmh_to_mph(16.0934) - 10.0).abs() < 0.001)
    }
}
