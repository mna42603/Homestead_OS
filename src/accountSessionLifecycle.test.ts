// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({pending:false,flush:vi.fn(),request:vi.fn()}));
vi.mock("./dataPlatformRuntime",()=>({productionDataPlatform:{get hasPendingWrites(){return mocks.pending;},flush:mocks.flush}}));
vi.mock("./localApi",()=>({LocalApiError:class extends Error{},localApiRequest:mocks.request}));
import { logout, loadSessionAccount } from "./userAccounts";
beforeEach(()=>{sessionStorage.clear();sessionStorage.setItem("hearthland.auth.account.v1",JSON.stringify({id:"synthetic-owner"}));sessionStorage.setItem("hearthland.auth.token.v1","synthetic-token");mocks.pending=true;mocks.flush.mockReset();mocks.request.mockReset().mockResolvedValue(undefined);});
it("finishes queued writes before revoking the session",async()=>{
 let finish!:()=>void;mocks.flush.mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));
 const result=logout();
 expect(mocks.request).not.toHaveBeenCalled();expect(loadSessionAccount()?.id).toBe("synthetic-owner");
 finish();await result;
 expect(mocks.request).toHaveBeenCalledWith("/api/auth/logout",{method:"POST"});
 expect(loadSessionAccount()).toBeNull();expect(sessionStorage.getItem("hearthland.auth.token.v1")).toBeNull();
});
it("keeps the account available to retry when pending writes fail",async()=>{
 mocks.flush.mockRejectedValue(new Error("Pending changes need retry"));
 await expect(logout()).rejects.toThrow("Pending changes need retry");
 expect(mocks.request).not.toHaveBeenCalled();expect(loadSessionAccount()?.id).toBe("synthetic-owner");
});
