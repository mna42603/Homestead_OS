// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DisplayWeather, weatherScene } from "./DisplayWeather";
import { fetchConfiguredWeather } from "./weatherProviders";
import { readWeatherConfig } from "./weatherClient";
const forecast = vi.hoisted(() => ({temperature:72,unit:"°F",weatherCode:0,fetchedAt:"2026-09-08T09:00:00",high:80,low:60}));
vi.mock("./weatherClient",()=>({readCachedForecast:()=>forecast,readWeatherConfig:vi.fn(()=>({enabled:true})),weatherDescription:()=>"Conditions"}));
vi.mock("./weatherProviders",()=>({fetchConfiguredWeather:vi.fn()}));
let root:ReturnType<typeof createRoot>,host:HTMLDivElement;
beforeEach(()=>{(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();vi.clearAllMocks();vi.mocked(readWeatherConfig).mockReturnValue({enabled:true} as never);Object.defineProperty(document,"hidden",{configurable:true,value:false});host=document.createElement("div");document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.useRealTimers();});
it.each([[0,"sunny"],[2,"partly-cloudy"],[3,"cloudy"],[48,"fog"],[57,"rain"],[67,"rain"],[82,"rain"],[77,"snow"],[86,"snow"],[99,"storm"],[undefined,"unknown"]])("maps weather code %s to %s",(code,scene)=>{expect(weatherScene(code as number|undefined)).toBe(scene);});
it("changes the scene after an approved provider refresh and keeps the result on failure",async()=>{
  vi.mocked(fetchConfiguredWeather).mockResolvedValueOnce({...forecast,weatherCode:61} as never).mockRejectedValueOnce(new Error("Offline"));
  await act(async()=>root.render(<DisplayWeather now={new Date(2026,8,8,9,5)}/>));
  expect(host.querySelector('.weather-scene')?.getAttribute('data-condition')).toBe('rain');
  await act(async()=>vi.advanceTimersByTimeAsync(600_000));
  expect(host.querySelector('.weather-scene')?.getAttribute('data-condition')).toBe('rain');
  expect(host.textContent).toContain('Saved forecast');
});
it("does not contact a provider when weather is disabled",async()=>{
  vi.mocked(readWeatherConfig).mockReturnValue({enabled:false} as never);
  await act(async()=>root.render(<DisplayWeather now={new Date()}/>));
  expect(fetchConfiguredWeather).not.toHaveBeenCalled();
  expect(host.querySelector('.weather-scene')?.getAttribute('data-condition')).toBe('unknown');
});
