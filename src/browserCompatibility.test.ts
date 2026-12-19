import { describe, expect, it } from "vitest";
import { installRandomUuidCompatibility } from "./browserCompatibility";

describe("browser UUID compatibility", () => {
  it("adds an RFC 4122 version-4 UUID generator when randomUUID is unavailable", () => {
    const cryptoRef: { getRandomValues: (values: Uint8Array) => Uint8Array; randomUUID?: () => string } = { getRandomValues: (values: Uint8Array) => values.fill(0xab) };
    expect(installRandomUuidCompatibility(cryptoRef)).toBe(true);
    expect(cryptoRef.randomUUID?.()).toMatch(/^abababab-abab-4bab-abab-abababababab$/);
  });

  it("preserves a native randomUUID implementation", () => {
    const native = () => "native-id";
    const cryptoRef = { randomUUID: native };
    expect(installRandomUuidCompatibility(cryptoRef)).toBe(true);
    expect(cryptoRef.randomUUID).toBe(native);
  });
});