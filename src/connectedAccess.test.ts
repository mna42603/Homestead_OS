import { describe, expect, it } from "vitest";
import { connectedAccessGuidance, connectedAccessState, detectConnectedBrowser } from "./connectedAccess";

describe("connected V1 browser access", () => {
  it("recognizes the supported Safari and Chrome client families", () => {
    expect(detectConnectedBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1")).toBe("ios-safari");
    expect(detectConnectedBrowser("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36")).toBe("android-chrome");
    expect(detectConnectedBrowser("Mozilla/5.0 (X11; Linux x86_64) Firefox/123.0")).toBe("unsupported");
  });
  it("fails closed during an outage and never advertises offline synchronization", () => {
    expect(connectedAccessState(false, "ios-safari")).toBe("unavailable");
    expect(connectedAccessGuidance.unavailable).toContain("does not offer offline work queues");
    expect(connectedAccessState(true, "unsupported")).toBe("unsupported");
  });
});