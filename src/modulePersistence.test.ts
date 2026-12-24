// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { saveClimateProfile, deriveClimateProfile } from "./climateProfile";
import { loadGrowingAreas, saveGrowingAreas } from "./growingAreaStorage";
import { loadAnimalRecords, saveAnimalRecords } from "./livestockDomain";
import { loadAssets, saveAssets } from "./assetStorage";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority } from "./settingsRegistry";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  productionDataPlatform.fallbackToCompatibility();
});

describe("Garden Livestock Property persistence", () => {
  it("writes through the data platform when it is authoritative and keeps local fallback otherwise", () => {
    initializeContextAuthority(localStorage);
    initializeSettingsAuthority(localStorage);
    const write = vi.spyOn(productionDataPlatform, "writeDocument").mockReturnValue(true);
    const writeCollection = vi.spyOn(productionDataPlatform, "writeSourceCollection").mockReturnValue(true);
    productionDataPlatform.state = "authoritative";

    saveClimateProfile(deriveClimateProfile());
    expect(write).toHaveBeenCalled();

    saveGrowingAreas(loadGrowingAreas({ includeArchived: true }));
    expect(write).toHaveBeenCalled();

    saveAnimalRecords(loadAnimalRecords());
    expect(writeCollection).toHaveBeenCalled();

    saveAssets(loadAssets());
    expect(writeCollection).toHaveBeenCalled();

    write.mockReturnValue(false);
    writeCollection.mockReturnValue(false);
    productionDataPlatform.fallbackToCompatibility();
    saveAnimalRecords([]);
    expect(localStorage.getItem("homestead.livestock.animals.full")).toBe("[]");
  });
});
