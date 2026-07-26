import { afterEach, describe, expect, it, vi } from "vitest";
import { accountFixture, createDeterministicIdFactory, createTestStorage, participantFixture, TEST_INSTANT, useFixedClock } from "./testSupport";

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
  });
});
