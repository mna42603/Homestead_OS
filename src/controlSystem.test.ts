import { describe, expect, it } from "vitest";
import { controlClass, controlContract, controlRoles } from "./controlSystem";

describe("shared control contract", () => {
  it("maps every semantic role to a stable shared class and safe target size", () => {
    expect(controlRoles).toEqual(["primary", "secondary", "neutral", "warning", "destructive", "link", "icon"]);
    expect(controlClass("primary")).toBe("control control-primary control-standard");
    expect(controlClass("warning")).toBe("control control-warning control-standard");
    expect(controlClass("destructive", "touch")).toBe("control control-destructive control-touch");
    expect(controlContract.minimumTouchTarget).toBe(44);
    expect(controlContract.standardHeight).toBe(44);
    expect(controlClass("secondary", "compact")).toBe("control control-secondary control-compact");
  });
});
