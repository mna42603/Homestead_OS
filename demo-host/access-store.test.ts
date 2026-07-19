// @ts-nocheck
import { describe, expect, it } from "vitest";
import { createInvitation, emptyAccessState, redeemInvitation, resolveTesterSession, revokeTester, resetInvitation } from "./access-store.mjs";

const clock=(value="2026-07-19T12:00:00Z")=>()=>new Date(value);
describe("tester access store",()=>{
  it("creates identity-bound, single-use invitations",()=>{
    const state=emptyAccessState(clock());
    const {tester,token}=createInvitation(state,{alias:"TESTER-01",email:"one@example.com"},clock());
    expect(redeemInvitation(state,token,"other@example.com",clock()).reason).toBe("identity-mismatch");
    expect(redeemInvitation(state,token,"one@example.com",clock()).ok).toBe(true);
    expect(redeemInvitation(state,token,"one@example.com",clock()).reason).toBe("invitation-invalid");
    expect(tester.emailHash).toHaveLength(64);
  });
  it("expires invitations and testing rounds",()=>{
    const state=emptyAccessState(clock());
    const {token}=createInvitation(state,{alias:"TESTER-02",email:"two@example.com",expiresAt:"2026-07-18T00:00:00Z"},clock());
    expect(redeemInvitation(state,token,"two@example.com",clock()).reason).toBe("invitation-expired");
    state.round.expiresAt="2026-07-18T00:00:00Z";
    expect(resolveTesterSession(state,"two@example.com","device", {clock:clock()}).state).toBe("expired");
  });
  it("revokes one tester and replaces invitations without affecting others",()=>{
    const state=emptyAccessState(clock());
    const first=createInvitation(state,{alias:"TESTER-01",email:"one@example.com"},clock());
    const second=createInvitation(state,{alias:"TESTER-02",email:"two@example.com"},clock());
    redeemInvitation(state,first.token,"one@example.com",clock());
    redeemInvitation(state,second.token,"two@example.com",clock());
    revokeTester(state,first.tester.id,clock());
    expect(resolveTesterSession(state,"one@example.com","a",{clock:clock()}).state).toBe("revoked");
    expect(resolveTesterSession(state,"two@example.com","b",{clock:clock()}).state).toBe("authenticated");
    const reset=resetInvitation(state,first.tester.id,clock());
    expect(reset.token).toBeTruthy();
  });
  it("enforces device limits without fingerprinting",()=>{
    const state=emptyAccessState(clock());
    const invited=createInvitation(state,{alias:"TESTER-03",email:"three@example.com"},clock());
    redeemInvitation(state,invited.token,"three@example.com",clock());
    expect(resolveTesterSession(state,"three@example.com","device-a",{clock:clock(),maxDevices:2}).state).toBe("authenticated");
    expect(resolveTesterSession(state,"three@example.com","device-b",{clock:clock(),maxDevices:2}).state).toBe("authenticated");
    expect(resolveTesterSession(state,"three@example.com","device-c",{clock:clock(),maxDevices:2}).reason).toBe("concurrent-device-limit");
  });
  it("supports an immediate global disable",()=>{
    const state=emptyAccessState(clock()); state.enabled=false;
    expect(resolveTesterSession(state,"any@example.com","device",{clock:clock()}).state).toBe("disabled");
  });
});
