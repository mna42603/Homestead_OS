import { expect, it } from "vitest";
import { pageDataOwners } from "./pageDataOwners";

it("opens daily coordination without waiting for expenses or reference libraries", () => {
  for (const route of ["overview", "tasks", "calendar"]) {
    expect(pageDataOwners(route)).toEqual([]);
  }
});

it("keeps secondary modules gated until their owners are complete", () => {
  expect(pageDataOwners("garden")).toEqual(expect.arrayContaining(["garden", "accounting"]));
  expect(pageDataOwners("livestock")).toEqual(expect.arrayContaining(["livestock", "accounting"]));
  expect(pageDataOwners("property")).toEqual(expect.arrayContaining(["property", "accounting"]));
  expect(pageDataOwners("property/expenses")).toEqual(expect.arrayContaining(["accounting"]));
  expect(pageDataOwners("weather-history")).toEqual(["weather"]);
  expect(pageDataOwners("inventory")).toEqual(expect.arrayContaining(["inventory"]));
});
