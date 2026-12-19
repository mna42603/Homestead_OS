import { useEffect, useState } from "react";
import { readCachedForecast, readWeatherConfig, weatherDescription, type Forecast } from "./weatherClient";
import { fetchConfiguredWeather } from "./weatherProviders";
import "./displayWeather.css";

export function weatherScene(code?: number) {
  if (code === 0 || code === 1) return "sunny";
  if (code === 2) return "partly-cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ([71,73,75,77,85,86].includes(code ?? -1)) return "snow";
  if ([95,96,99].includes(code ?? -1)) return "storm";
  if ([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code ?? -1)) return "rain";
  return "unknown";
}
function valid(value: Forecast | null) { return value && Number.isFinite(value.temperature) && Number.isFinite(Date.parse(value.fetchedAt)) ? value : null; }
export function WeatherScene({ code }: { code?: number }) {
  const scene = weatherScene(code), sunny = scene === "sunny" || scene === "partly-cloudy";
  return <div className={`weather-scene weather-scene--${scene}`} data-condition={scene} aria-hidden="true">
    <svg viewBox="0 0 300 150" preserveAspectRatio="xMidYMid slice">
      {sunny && <g className="weather-sun"><circle cx="215" cy="45" r="34" className="weather-glow"/><circle cx="215" cy="45" r="22" fill="#f3d58d"/></g>}
      {!["sunny","unknown"].includes(scene) && <><g className="weather-cloud weather-cloud-back"><path d="M24 55 Q15 35 39 34 Q47 12 69 26 Q94 17 103 40 Q122 43 114 56Z"/></g><g className="weather-cloud weather-cloud-front"><path d="M132 72 Q118 48 146 44 Q151 19 178 28 Q199 13 214 40 Q242 39 237 64 Q260 73 236 82 H153Z"/></g></>}
      <path d="M0 112 Q70 33 160 94 T300 82 V150 H0Z" className="weather-hill-back"/>
      <path d="M0 136 Q100 76 206 121 T300 112 V150 H0Z" className="weather-hill-front"/>
      {(scene === "rain" || scene === "storm") && Array.from({length:14}, (_,i)=><path key={i} className="weather-drop" style={{animationDelay:`${i * -.17}s`}} d={`M${18+i*21} ${40+(i%3)*16} l-5 15`}/>)}
      {scene === "snow" && Array.from({length:16}, (_,i)=><circle key={i} className="weather-flake" style={{animationDelay:`${i * -.47}s`}} cx={12+i*19} cy={15+(i%5)*20} r={i%2 ? 2:3}/>)}
      {scene === "fog" && <g className="weather-mist"><path d="M-20 75H210M50 93H330M-30 111H245"/></g>}
      {scene === "storm" && <path className="weather-lightning" d="M183 65l-14 25h13l-9 26 31-36h-16l13-15Z"/>}
    </svg>
  </div>;
}
export function DisplayWeather({ now }: {now: Date}) {
  const [forecast,setForecast] = useState(() => readWeatherConfig()?.enabled ? valid(readCachedForecast()) : null);
  const [unavailable,setUnavailable] = useState(false);
  useEffect(() => {
    let active = true, generation = 0, pending = false;
    async function refresh() {
      if (document.hidden || pending) return;
      const config = readWeatherConfig();
      if (!config?.enabled) { setForecast(null); return; }
      pending = true; const request = ++generation;
      try { const next = await fetchConfiguredWeather(config, false); if(active && request === generation) {setForecast(valid(next));setUnavailable(false);} }
      catch { if(active && request === generation) setUnavailable(true); }
      finally {pending = false; if(active && request !== generation) void refresh();}
    }
    const settingsChanged = () => { generation++; setForecast(null); void refresh(); };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10*60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("hearthland-settings-change", settingsChanged);
    return () => { active=false;generation++;window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);window.removeEventListener("hearthland-settings-change",settingsChanged); };
  }, []);
  const age = forecast ? Math.max(0,Math.floor((now.getTime()-Date.parse(forecast.fetchedAt))/60_000)) : 0;
  const ageText = age<60 ? `${age} min ago` : age<1440 ? `${Math.floor(age/60)} hr ago` : `${Math.floor(age/1440)} days ago`;
  const stale = unavailable || forecast?.stale || age>=60;
  return <section className={`display-weather animated-weather ${forecast ? "has-forecast" : "no-forecast"}`} aria-label="Weather conditions">
    <WeatherScene code={forecast?.weatherCode}/>
    <div className="animated-weather-copy">{forecast ? <><strong>{Math.round(forecast.temperature)}<small>{forecast.unit}</small></strong><p>{forecast.weatherCode===3 ? "Overcast" : weatherDescription(forecast.weatherCode)}</p><span>{stale ? "Saved forecast" : "Updated"} · {ageText}</span>{Number.isFinite(forecast.high) && Number.isFinite(forecast.low) && <div className="weather-range">High {Math.round(forecast.high)}° <span>Low {Math.round(forecast.low)}°</span></div>}</> : <><strong>Weather</strong><p>{unavailable ? "Weather unavailable" : "No forecast yet"}</p><a href="#setup/weather">Weather settings</a></>}</div>
  </section>;
}
