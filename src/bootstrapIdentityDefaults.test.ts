// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
const runtime=vi.hoisted(()=>({state:"compatibility",readDocument:()=>null,writeDocument:()=>false}));
vi.mock("./dataPlatformRuntime",()=>({productionDataPlatform:runtime}));
import { initializeIdentityAuthority, createLocalParticipant } from "./identityModel";
import { initializePolicyAuthority } from "./authorizationPolicy";
import { isUntouchedBootstrapDefault } from "./bootstrapDefaults";
afterEach(()=>{localStorage.clear();sessionStorage.clear();runtime.state="compatibility";});
it("marks only untouched empty identity defaults, never entered participants",()=>{
  initializeIdentityAuthority();
  expect(isUntouchedBootstrapDefault(localStorage,"hearthland.identity.v1")).toBe(true);
  createLocalParticipant({displayName:"Synthetic Helper",type:"volunteer"});
  expect(isUntouchedBootstrapDefault(localStorage,"hearthland.identity.v1")).toBe(false);
});
it("does not mutate a generated policy while SQLite startup is retiring its browser source",()=>{
  initializePolicyAuthority();
  const key="hearthland.authorization.v1", before=localStorage.getItem(key);
  expect(isUntouchedBootstrapDefault(localStorage,key)).toBe(true);
  sessionStorage.setItem("hearthland.auth.account.v1",JSON.stringify({id:"owner",role:"owner",permissions:{"*":"manage"}}));
  runtime.state="starting";
  initializePolicyAuthority();
  expect(localStorage.getItem(key)).toBe(before);
  runtime.state="compatibility";
  initializePolicyAuthority();
  expect(isUntouchedBootstrapDefault(localStorage,key)).toBe(false);
});
it("preserves legacy participant input instead of classifying it as a generated default",()=>{
  localStorage.setItem("hearthland.participants.cache.v1",JSON.stringify([{id:"helper",displayName:"Existing helper",type:"volunteer",active:true}]));
  initializeIdentityAuthority();
  expect(isUntouchedBootstrapDefault(localStorage,"hearthland.identity.v1")).toBe(false);
});
