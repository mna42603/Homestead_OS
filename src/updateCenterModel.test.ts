import { describe, expect, it } from "vitest";
import { cumulativeReleaseDelta, deriveUpdateView, type InstalledRelease, type Release } from "./updateCenterModel";

const installed: InstalledRelease = { version: "1.0.0", build: "test", schemaVersion: 4, platform: "windows", architecture: "x64", channel: "stable" };
const release = (patch: Partial<Release> = {}): Release => ({ version: "1.1.0", publishedAt: "2026-07-01T00:00:00Z", channel: "stable", platform: "windows", architecture: "x64", schemaVersion: 4, packageSha256: "a".repeat(64), manifestFreshUntil: "2026-08-01T00:00:00Z", changes: [{ version: "1.1.0", category: "security", summary: "Signed manifest verification", modules: ["Shell"] }], ...patch });

describe("Update Center contract", () => {
  const freshNow = new Date("2026-07-15T00:00:00Z");
  it("never claims current without a fresh authorized manifest", () => expect(deriveUpdateView(installed, [], undefined).state).toBe("unknown-offline"));
  it("derives eligible, renewal, current, local-newer, backup, restart, stale, withdrawn, and incompatible boundaries", () => {
    expect(deriveUpdateView(installed, [release()], "2026-07-31T00:00:00Z", freshNow).state).toBe("eligible-update");
    expect(deriveUpdateView(installed, [release()], "2026-06-30T00:00:00Z", freshNow).state).toBe("renewal-required");
    expect(deriveUpdateView({ ...installed, version: "1.1.0" }, [release()], undefined, freshNow).state).toBe("current");
    expect(deriveUpdateView({ ...installed, version: "1.2.0" }, [release()], undefined, freshNow).state).toBe("local-version-newer");
    expect(deriveUpdateView(installed, [release({ requiresBackup: true })], undefined, freshNow).state).toBe("backup-required");
    expect(deriveUpdateView(installed, [release({ requiresRestart: true })], undefined, freshNow).state).toBe("restart-required");
    expect(deriveUpdateView(installed, [release({ manifestFreshUntil: "2026-06-01T00:00:00Z" })], undefined, freshNow).state).toBe("stale-manifest");
    expect(deriveUpdateView(installed, [release({ withdrawn: true })], undefined, freshNow).state).toBe("stale-manifest");
    expect(deriveUpdateView(installed, [release({ architecture: "x64", schemaVersion: 3 })], undefined, freshNow).state).toBe("unsupported-platform");
  });
  it("aggregates chronological skipped releases and their module filters", () => {
    const first = release({ version: "1.0.1", changes: [{ version: "1.0.1", category: "fix", summary: "Backup recovery", modules: ["Backups"] }] });
    const target = release({ version: "1.1.0", changes: [{ version: "1.1.0", category: "feature", summary: "Update Center", modules: ["Shell"] }] });
    expect(cumulativeReleaseDelta("1.0.0", "1.1.0", [target, first])).toEqual({ skippedVersions: ["1.0.1"], changes: [...first.changes, ...target.changes] });
  });
});
