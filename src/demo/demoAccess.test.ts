import { describe, expect, it, vi } from "vitest";
import { createAppRuntime } from "./appMode";
import { parseDemoAccessSession } from "./demoAccess";
import { installDemoNetworkIsolation } from "./demoNetwork";

describe("hosted demo access contract", () => {
  it("selects hosted mode only from the dedicated build setting", () => {
    expect(createAppRuntime({ VITE_APP_MODE:"demo", VITE_DEMO_DEPLOYMENT:"hosted" }).isHostedDemo).toBe(true);
    expect(createAppRuntime({ VITE_APP_MODE:"demo" }).demoDeployment).toBe("local");
    expect(createAppRuntime({ VITE_DEMO_DEPLOYMENT:"hosted" }).isHostedDemo).toBe(false);
  });
  it("accepts only privacy-safe session fields", () => {
    const value=parseDemoAccessSession({ state:"authenticated", testerAccessId:"T-1234", alias:"TESTER-01", sessionExpiresAt:"2026-07-20T00:00:00Z", accessRoundId:"round-1", email:"private@example.com", token:"secret" });
    expect(value.alias).toBe("TESTER-01");
    expect(JSON.stringify(value)).not.toMatch(/private@example|secret/);
  });
  it("rejects invalid state and identifiers", () => {
    expect(()=>parseDemoAccessSession({state:"admin",testerAccessId:"T"})).toThrow();
    expect(parseDemoAccessSession({state:"revoked",testerAccessId:"unsafe id"}).testerAccessId).toBeNull();
  });
  it("allows only the hosted same-origin session endpoint", async () => {
    const fetcher=vi.fn(async()=>new Response("{}",{status:200}));
    const target={fetch:fetcher,location:{origin:"https://demo.havencreekfamilyfarm.com"}};
    const restore=installDemoNetworkIsolation(target as unknown as Record<string,unknown>,true,["/__demo/access/session"]);
    await (target.fetch as typeof fetch)("/__demo/access/session");
    expect(fetcher).toHaveBeenCalledOnce();
    await expect((target.fetch as typeof fetch)("https://api.example.com/private")).rejects.toMatchObject({code:"DEMO_NETWORK_BLOCKED"});
    await expect((target.fetch as typeof fetch)("/other")).rejects.toMatchObject({code:"DEMO_NETWORK_BLOCKED"});
    restore();
  });
});
