// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { setNotificationState } from "./notificationCenter";

afterEach(() => localStorage.clear());

describe("notification interaction state", () => {
  it("persists read and snooze actions and notifies the shell to refresh", () => {
    const changed = vi.fn();
    window.addEventListener("hearthland-notifications-change", changed);
    setNotificationState("system:local-api-unavailable", { read: true });
    setNotificationState("system:local-api-unavailable", { dismissedUntil: "2030-01-01T00:00:00.000Z" });
    expect(JSON.parse(localStorage.getItem("hearthland.notifications.v1") ?? "{}"))
      .toEqual({ "system:local-api-unavailable": { read: true, dismissedUntil: "2030-01-01T00:00:00.000Z" } });
    expect(changed).toHaveBeenCalledTimes(2);
    window.removeEventListener("hearthland-notifications-change", changed);
  });
});
