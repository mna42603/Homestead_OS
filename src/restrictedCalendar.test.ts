// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { moduleScheduleItems } from "./scheduling";
afterEach(() => vi.restoreAllMocks());
it("does not read denied Garden or Property documents when composing Calendar", () => {
  vi.spyOn(productionDataPlatform, "canReadOwner").mockReturnValue(false);
  const read = vi.spyOn(productionDataPlatform, "readDocument").mockImplementation(() => { throw new Error("denied"); });
  expect(moduleScheduleItems([])).toEqual([]);
  expect(read).not.toHaveBeenCalled();
});
