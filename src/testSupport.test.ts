// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { accountFixture, createDeterministicIdFactory, createTestStorage, participantFixture, settingsPatchFixture, TEST_INSTANT, useDeterministicUuid, useFixedClock } from "./testSupport";

describe("shared test support", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("provides isolated storage and deterministic identity factories", () => {
    const first = createTestStorage({ preserved: "yes" }), second = createTestStorage();
    first.setItem("record", "one");
    expect(first.getItem("record")).toBe("one");
    expect(second.getItem("record")).toBeNull();
    const id = createDeterministicIdFactory("asset");
    expect([id(), id()]).toEqual(["asset:1", "asset:2"]);
  });

  it("supplies stable clock, account, and participant fixtures", () => {
    useFixedClock();
    expect(new Date().toISOString()).toBe(TEST_INSTANT);
    expect(accountFixture().id).toBe("account:test-owner");
    expect(participantFixture({ type: "volunteer" }).type).toBe("volunteer");
    expect(settingsPatchFixture({ modules: { "module.garden": false } }).modules?.["module.garden"]).toBe(false);
  });

  it("can stub UUID generation without relying on production randomness", () => {
    const restore = useDeterministicUuid();
    expect([crypto.randomUUID(), crypto.randomUUID()]).toEqual([
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
    ]);
    restore();
  });
});
