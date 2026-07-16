import { describe, expect, it } from "vitest";
import { featureGeometryForKind } from "./landModel";
describe("land feature model", () => {
  it("maps land features to point, line, and polygon geometry", () => {
    expect(featureGeometryForKind("water-station")).toBe("Point");
    expect(featureGeometryForKind("cross-fence")).toBe("LineString");
    expect(featureGeometryForKind("property-boundary")).toBe("Polygon");
  });
});

