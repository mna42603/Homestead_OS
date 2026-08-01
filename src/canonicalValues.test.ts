import { describe, expect, it } from "vitest";
import { addDateOnly, assertDateOnly, currentTimeZone, dateOnlyFromLocalDate, isIanaTimeZone } from "./canonicalValues";
import { convertMeasurement, formatMeasurement, measurement } from "./agricultureMeasurements";
import { nextOccurrence } from "./scheduling";

describe("canonical V1 values", () => {
  it("preserves date-only recurrence through DST boundaries", () => {
    expect(nextOccurrence("2026-03-08", "daily")).toBe("2026-03-09");
    expect(nextOccurrence("2026-11-01", "daily")).toBe("2026-11-02");
    expect(nextOccurrence("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(addDateOnly("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("uses validated local date-only and IANA time-zone contracts", () => {
    expect(dateOnlyFromLocalDate(new Date(2026, 2, 8))).toBe("2026-03-08");
    expect(assertDateOnly("2024-02-29")).toBe("2024-02-29");
    expect(() => assertDateOnly("2025-02-29")).toThrow("Invalid local date-only value.");
    expect(isIanaTimeZone(currentTimeZone())).toBe(true);
    expect(isIanaTimeZone("EST")).toBe(false);
  });

  it("retains an explicit dimension while converting and rounding deterministically", () => {
    const length = measurement(1, "m", "length");
    expect(length).toMatchObject({ unit: "m", dimension: "length" });
    expect(convertMeasurement(length, "ft")).toBeCloseTo(3.280839895);
    expect(formatMeasurement(length, "ft", 2)).toBe("3.28 ft");
    expect(formatMeasurement(measurement(20, "C", "temperature"), "F", 1)).toBe("68 F");
  });
});
