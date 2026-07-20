// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { emptyHomesteadProfile, saveHomesteadProfile } from "./homesteadProfile";
afterEach(() => localStorage.clear());
describe("homestead profile", () => {
  it("starts with editable practice groups and 2023 zone metadata", () => {
    const profile = emptyHomesteadProfile();
    expect(profile.hardinessZoneDataYear).toBe(2023);
    expect(profile.propertyAcres).toBeNull();
    expect(profile.interests).toEqual([]);
    expect(profile.practices).toEqual({ animals: [], garden: [], property: [] });
  });
  it("synchronizes address-derived coordinates into an existing weather configuration", () => {
    localStorage.setItem("hearthland.weather.config.v1", JSON.stringify({ locationMode: "postal", postalCode: "78624", latitude: 30, longitude: -98 }));
    saveHomesteadProfile({ ...emptyHomesteadProfile(), name: "Farm", address: "123 Farm Rd, Sulphur Springs, AR 72768", postalCode: "78624", latitude: 36.48, longitude: -94.45 });
    expect(JSON.parse(localStorage.getItem("hearthland.weather.config.v1")!)).toMatchObject({ locationMode: "address", latitude: 36.48, longitude: -94.45 });
  });
});

