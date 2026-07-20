// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { emptyHomesteadProfile } from "./homesteadProfile";
describe("homestead profile", () => {
  it("starts with editable practice groups and 2023 zone metadata", () => {
    const profile = emptyHomesteadProfile();
    expect(profile.hardinessZoneDataYear).toBe(2023);
    expect(profile.propertyAcres).toBeNull();
    expect(profile.interests).toEqual([]);
    expect(profile.practices).toEqual({ animals: [], garden: [], property: [] });
  });
});

