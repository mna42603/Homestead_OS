import { useEffect, useState } from "react";
import { CloudSun, Leaf, RefreshCw, Settings } from "lucide-react";
import { readWeatherConfig, weatherDescription, type Forecast } from "./weatherClient";
import { fetchConfiguredWeather } from "./weatherProviders";
import { recordWeatherObservation } from "./weatherHistory";

const ageLabel = (f: Forecast) => { const minutes=Math.max(0,Math.round((Date.now()-Date.parse(f.fetchedAt))/60000)); return minutes<60 ? `${minutes} min old` : `${Math.round(minutes/60)} hr old`; };

export function WeatherCard() {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const config = readWeatherConfig();
  async function refresh(force = false) {
    if (!config || !config.enabled) return;
    setLoading(true);
    setError("");
    try {
      const next = await fetchConfiguredWeather(config, force);
      setForecast(next);
      recordWeatherObservation(next);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Weather is unavailable.",
      );
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh(false);
    const retry = () => { void refresh(false); };
    window.addEventListener("hearthland-data-owner-change", retry);
    return () => window.removeEventListener("hearthland-data-owner-change", retry);
  }, []);
  if (!config?.enabled)
    return (
      <section className="weather-card weather-setup">
        <CloudSun />
        <div>
          <strong>Local weather is off</strong>
          <span>Add a postal code or address when you’re ready.</span>
        </div>
        <a href="#weather-settings">
          <Settings />
          Configure weather
        </a>
      </section>
    );
  if (!forecast)
    return (
      <section className="weather-card weather-setup">
        <CloudSun />
        <div>
          <strong>
            {loading ? "Loading local weather…" : "Weather unavailable"}
          </strong>
          <span>{error || "Check the saved location and try again."}</span>
        </div>
        <button onClick={() => refresh(true)} disabled={loading}>
          <RefreshCw />
          Try again
        </button>
      </section>
    );
  return (
    <section className="weather-card">
      <div className="weather-main">
        <CloudSun />
        <div>
          <strong>
            {Math.round(forecast.temperature)}
            {forecast.unit}
          </strong>
          <span>
            {weatherDescription(forecast.weatherCode)} · {forecast.location}
          </span>
        </div>
      </div>
      <div className="weather-details">
        <span>
          <small>Feels like</small>
          <b>
            {Math.round(forecast.apparentTemperature)}
            {forecast.unit}
          </b>
        </span>
        <span>
          <small>High / Low</small>
          <b>
            {Math.round(forecast.high)}° / {Math.round(forecast.low)}°
          </b>
        </span>
        <span>
          <small>Rain</small>
          <b>{forecast.rainChance}%</b>
        </span>
        <span>
          <small>Wind</small>
          <b>
            {Math.round(forecast.windSpeed)} {forecast.windUnit}
          </b>
        </span>
      </div>
      <div className="weather-note">
        <Leaf />
        <span>
          <b>{forecast.stale ? "Showing saved forecast" : "Forecast updated"}</b>
          <small>
            {forecast.stale
              ? `${forecast.staleReason || "The latest weather could not be loaded."} Saved forecast: ${ageLabel(forecast)}.`
              : new Date(forecast.fetchedAt).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })}
          </small>
        </span>
        <button
          aria-label="Refresh weather"
          onClick={() => refresh(true)}
          disabled={loading}
        >
          <RefreshCw />
        </button>
      </div>
      <a className="weather-history-link" href="#weather-history">History & work plan</a>
    </section>
  );
}
