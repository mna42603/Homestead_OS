import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CloudRain, History, Leaf, ThermometerSun, Wind } from "lucide-react";
import { readWeatherConfig, readCachedForecast, type Forecast } from "./weatherClient";
import { readWeatherHistory, summarizeWeatherForPlants } from "./weatherHistory";
import { appRuntime } from "./demo/appMode";
import { OperationalState } from "./OperationalState";
import "./weatherHistory.css";
import { dateOnlyFromLocalDate } from "./canonicalValues";

function number(value: number | null) {
  return value === null ? "—" : Math.round(value).toString();
}

export function WeatherHistoryPage() {
  const [history, setHistory] = useState(readWeatherHistory);
  const [forecast, setForecast] = useState<Forecast | null>(readCachedForecast);
  const config = readWeatherConfig();
  useEffect(() => {
    const update = () => {
      setHistory(readWeatherHistory());
      setForecast(readCachedForecast());
    };
    window.addEventListener("hearthland-weather-history", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("hearthland-weather-history", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  const summary = useMemo(() => summarizeWeatherForPlants(history), [history]);
  const unit = summary.unit;
  const age = forecast ? Date.now() - Date.parse(forecast.fetchedAt) : Infinity;
  const usableForecast = appRuntime.isDemo || Boolean(config?.enabled && forecast?.provider === config.provider && !forecast.stale && age >= 0 && age <= config.refreshMinutes * 60_000);
  const upcoming = usableForecast ? forecast?.daily?.filter(day => day.date >= dateOnlyFromLocalDate(new Date())) ?? [] : [];
  return (
    <div className="weather-history-page">
      <section className="page-title"><div><span className="eyebrow">Weather intelligence</span><h1>History & work planning</h1><p>Use recent conditions and the upcoming forecast across Garden, Property, Livestock, and Tasks.</p></div></section>
      {appRuntime.isDemo && <section className="planning-panel demo-weather-disclosure" role="status"><div className="planning-head"><CloudRain/><div><h2>Demo forecast: fixture data, not a live provider</h2><p>These sample conditions explain the Garden timing example. The preview blocks provider requests and remains usable offline; reset restores this browser-local fixture.</p></div></div></section>}
      <div className="history-stats">
        <article><ThermometerSun/><span><small>7-day average high</small><b>{number(summary.averageHigh)}{unit}</b></span></article>
        <article><Leaf/><span><small>Average low</small><b>{number(summary.averageLow)}{unit}</b></span></article>
        <article><CloudRain/><span><small>Wet observations</small><b>{summary.observationCount ? summary.rainRiskDays : "—"}</b></span></article>
        <article><Wind/><span><small>Windy observations</small><b>{summary.observationCount ? summary.windyDays : "—"}</b></span></article>
      </div>
      <section className="planning-panel">
        <div className="planning-head"><CalendarClock/><div><h2>Upcoming work window</h2><p>Forecast guidance shared with other modules.</p></div></div>
        {forecast && upcoming.length ? <div className="forecast-strip">{upcoming.map((day) => <article key={day.date}><time>{new Date(`${day.date}T12:00:00`).toLocaleDateString([], {weekday:"short"})}</time><b>{Math.round(day.high)}° / {Math.round(day.low)}°</b><span>{day.rainChance}% rain</span><small>{day.rainChance >= 60 ? "Plan indoor or sheltered work" : day.windSpeed >= (forecast.windUnit === "mph" ? 20 : 32) ? "Avoid spraying" : day.high >= (forecast.unit === "°F" ? 90 : 32) ? "Water early" : "Good outdoor work window"}</small></article>)}</div> : <OperationalState kind="unavailable" title={forecast ? "Forecast needs a refresh" : "No forecast is available yet"} detail={appRuntime.isDemo ? "The browser-local demo only shows its seeded fixture after reset." : "There is no current forecast for work planning. Enable a provider and refresh from Overview; older cached conditions do not establish that outdoor work is suitable."} action={appRuntime.isDemo ? undefined : { label: "Weather settings", href: "#setup/weather" }} />}
      </section>
      <section className="planning-panel">
        <div className="planning-head"><History/><div><h2>Recent observations</h2><p>Stored locally for 30 days, at most once per hour.</p></div></div>
        {history.length ? <div className="history-table">{history.slice(0, 14).map((item) => <article key={`${item.provider}-${item.fetchedAt}`}><time>{new Date(item.fetchedAt).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}</time><b>{Math.round(item.temperature)}{item.unit}</b><span>High {Math.round(item.high)}° · Low {Math.round(item.low)}°</span><span>{item.rainChance}% rain · {Math.round(item.windSpeed)} {item.windUnit} wind</span></article>)}</div> : <OperationalState kind="empty" title="No local observations yet" detail={appRuntime.isDemo ? "Reset restores the browser-local sample history; the demo does not contact a weather provider." : "Enable weather and refresh Overview to save local observations for planning."} action={appRuntime.isDemo ? undefined : { label: "Weather settings", href: "#setup/weather" }} />}
      </section>
      <div className="plant-signals"><h2>Plant-management signals</h2>{!summary.observationCount ? <p>No valid observations in the last 7 days. Frost, heat, rain, and wind risk are unknown.</p> : <><p>{summary.freezingNights ? `${summary.freezingNights} freezing observation${summary.freezingNights === 1 ? "" : "s"}: protect tender plants.` : "No freezing observations in the recent record."}</p><p>{summary.hotDays ? `${summary.hotDays} hot observation${summary.hotDays === 1 ? "" : "s"}: favor early watering and check soil moisture.` : "No extreme-heat observations in the recent record."}</p></>}<small>Planning guidance is informational; check field conditions before acting.</small></div>
    </div>
  );
}
