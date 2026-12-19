// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { SecondScreen, type ScreenItem } from "./SecondScreen";
vi.mock("./homesteadProfile", () => ({ loadHomesteadProfile: () => ({ name: "Cedar Creek" }) }));
vi.mock("./weatherClient", () => ({ readWeatherConfig: () => ({ enabled: true }), readCachedForecast: () => ({ temperature: 76, unit: "°F", weatherCode: 0, fetchedAt: "2026-09-08T09:00:00" }), weatherDescription: () => "Clear sky" }));
vi.mock("./weatherProviders", () => ({ fetchConfiguredWeather: vi.fn().mockRejectedValue(new Error("Offline")) }));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const days = Array.from({length:7}, (_, index) => new Date(2026,8,7 + index));
const items: ScreenItem[] = [
  {key:"event:one",id:"one",kind:"event",title:"Garden lunch",date:"2026-09-08",time:"12:00",participantIds:["sam"]},
  {key:"task:two",id:"two",kind:"task",title:"Water seedlings",date:"2026-09-08",time:"",participantIds:[],done:true},
  {key:"event:three",id:"three",kind:"event",title:"Market day",date:"2026-09-09",time:"09:00",participantIds:[]},
];
const callbacks = {onPerson:vi.fn(),onWeek:vi.fn(),onToday:vi.fn(),onOpen:vi.fn(),onCreate:vi.fn(),onExit:vi.fn(),onFullScreen:vi.fn()};
beforeEach(() => {
  (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026,8,8,10)); vi.clearAllMocks();
  host=document.createElement("div");document.body.append(host);root=createRoot(host);
});
afterEach(async () => {await act(async()=>root.unmount());host.remove();vi.useRealTimers();});
async function render(person="") {await act(async()=>root.render(<SecondScreen days={days} items={items} participants={[]} person={person} fullScreen={false} {...callbacks}/>));}
it("separates the selected day's events and completed chores, and labels saved weather age",async()=>{
  await render();
  expect(host.querySelector('.display-agenda')?.textContent).toContain("Garden lunch");
  expect(host.querySelector('.display-agenda')?.textContent).not.toContain("Market day");
  expect(host.querySelector('.display-chores')?.textContent).toContain("1 of 1 chores complete");
  expect(host.querySelector('.display-weather')?.textContent).toContain("Saved forecast · 1 hr ago");
});
it("uses the selected date for new events and only shows the chosen person's items",async()=>{
  await render("sam");
  expect(host.querySelector('.display-agenda')?.textContent).toContain("Garden lunch");
  expect(host.querySelector('.display-chores')?.textContent).not.toContain("Water seedlings");
  await act(async()=> (host.querySelectorAll('.display-week button')[2] as HTMLButtonElement).click());
  await act(async()=> (host.querySelector('.display-add') as HTMLButtonElement).click());
  expect(callbacks.onCreate.mock.calls[0][1]).toBe("2026-09-09");
});
it("advances a display following today after midnight",async()=>{
  await render();
  await act(async()=> {vi.setSystemTime(new Date(2026,8,9,0,1));vi.advanceTimersByTime(30_000);});
  expect(callbacks.onToday).toHaveBeenCalledOnce();
  expect(host.querySelector('.display-agenda')?.textContent).toContain("Market day");
});
it("pages busy days without dropping records",async()=>{
  const busy = Array.from({length:6},(_,index)=>({...items[0],key:`event:${index}`,id:String(index),title:`Visit ${index + 1}`}));
  await act(async()=>root.render(<SecondScreen days={days} items={busy} participants={[]} person="" fullScreen={false} {...callbacks}/>));
  for(let page=1;page<=6;page++){
    expect(host.querySelector('.display-agenda')?.textContent).toContain(`Visit ${page}`);
    if(page<6) await act(async()=> (host.querySelector('[aria-label="Next events"]') as HTMLButtonElement).click());
  }
  expect((host.querySelector('[aria-label="Next events"]') as HTMLButtonElement).disabled).toBe(true);
});
