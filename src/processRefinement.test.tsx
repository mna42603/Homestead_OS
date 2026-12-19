import { OnboardingPage } from "./OnboardingPage";
import * as hardiness from "./hardinessZone";
import * as external from "./application/externalAdapters";
// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority } from "./settingsRegistry";
import { createLocalParticipant } from "./identityModel";
import { LandMapPage } from "./LandMapPage";
import { HomeschoolPlanningPanel } from "./HomeschoolPlanningPanel";
import { loadHomesteadProfile, saveHomesteadProfile } from "./homesteadProfile";
import * as planning from "./homeschoolPlanning";
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(()=>{
 (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT:boolean }).IS_REACT_ACT_ENVIRONMENT=true;
 localStorage.clear();sessionStorage.clear();initializeContextAuthority(localStorage);initializeSettingsAuthority(localStorage);
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();localStorage.clear();sessionStorage.clear();});
const enter=async(input:HTMLInputElement,value:string)=>{await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});};
it('edits map prerequisites in place, preserves unrelated profile fields, and makes no provider request',async()=>{
 const fetch=vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('No external request expected'));
 saveHomesteadProfile({...loadHomesteadProfile(),name:'Keep this name',postalCode:'20746'});
 await act(async()=>root.render(<LandMapPage/>));
 const fields=host.querySelectorAll<HTMLInputElement>('.landmap-setup input');
 await enter(fields[0],'4600 Silver Hill Rd, Suitland, MD 20746');await enter(fields[1],'2.5');
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,850));});
 expect(loadHomesteadProfile()).toMatchObject({address:'4600 Silver Hill Rd, Suitland, MD 20746',propertyAcres:2.5,name:'Keep this name',postalCode:'20746'});
 expect(host.querySelector('a[href="#setup"]')).toBeNull();expect(fetch).not.toHaveBeenCalled();
 expect(host.querySelector('.landmap-setup [role="status"]')?.textContent).toBe('Saved');
});
it('retains planning entries on failure and closes only after a successful retry',async()=>{
 const owner=createLocalParticipant({displayName:'Owner',type:'owner'},localStorage);
 const create=vi.spyOn(planning,'createSchoolYear').mockImplementationOnce(()=>{throw new Error('Review these dates');});
 await act(async()=>root.render(<HomeschoolPlanningPanel actor={{id:owner.id}} manager learnerIds={[]}/>));
 const button=[...host.querySelectorAll('button')].find(b=>b.textContent==='School year')!;
 await act(async()=>button.click());
 const form=host.querySelector<HTMLFormElement>('form')!;
 await enter(form.querySelector('input[name="name"]')!,'Our learning year');await enter(form.querySelector('input[name="start"]')!,'2026-09-01');await enter(form.querySelector('input[name="end"]')!,'2027-05-31');
 await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
 expect(host.querySelector('form')).toBe(form);expect(form.querySelector<HTMLInputElement>('input[name="name"]')!.value).toBe('Our learning year');expect(host.querySelector('[role="alert"]')?.textContent).toBe('Review these dates');
 await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
 expect(create).toHaveBeenCalledTimes(2);expect(host.querySelector('form')).toBeNull();expect(Object.values(planning.loadHomeschoolPlanning().years)).toHaveLength(1);
});

it('ignores a growing-zone response when the lookup address changes in flight',async()=>{
 saveHomesteadProfile({...loadHomesteadProfile(),address:'Original place',postalCode:'20746',hardinessZone:'6a'});
 vi.spyOn(external,'hasProviderConsent').mockReturnValue(true);
 let finish!: (result:Awaited<ReturnType<typeof hardiness.lookupHardinessZone>>)=>void;
 vi.spyOn(hardiness,'lookupHardinessZone').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 await act(async()=>root.render(<OnboardingPage/>));
 const lookup=[...host.querySelectorAll('button')].find(button=>button.textContent==='Find from location')!;
 await act(async()=>lookup.click());
 const address=[...host.querySelectorAll('label')].find(label=>label.textContent==='Growing lookup address')!.querySelector('input')!;
 await enter(address,'Different place');
 await act(async()=>finish({zone:'9b',latitude:30,longitude:-90,precision:'address',place:'Original place'} as Awaited<ReturnType<typeof hardiness.lookupHardinessZone>>));
 expect((host.querySelector('[aria-label="USDA hardiness zone"]') as HTMLSelectElement).value).toBe('6a');
 expect(host.textContent).toContain('Location changed during lookup');
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,850));});
 expect(loadHomesteadProfile()).toMatchObject({address:'Different place',hardinessZone:'6a',latitude:null,longitude:null});
});
