import { describe, expect, it } from "vitest";
import { weatherDescription, weatherLocationCandidates } from "./weatherClient";
describe("Open-Meteo weather codes", () => { it("maps common codes to plain language", () => { expect(weatherDescription(0)).toBe("Clear sky"); expect(weatherDescription(63)).toBe("Rain or drizzle"); expect(weatherDescription(95)).toBe("Thunderstorms"); }); });

describe("weather location candidates", () => {
  it("reduces a street address to city/state and ZIP candidates", () => {
    const candidates = weatherLocationCandidates({
      locationMode: "address",
      address: "123 Farm Rd, Fredericksburg, TX 78624",
    } as never);
    expect(candidates).toEqual(["Fredericksburg, TX", "78624"]);
  });
});
