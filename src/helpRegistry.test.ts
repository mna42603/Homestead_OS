import { describe, expect, it } from "vitest";
import { searchHelp, validateHelp, v1Help } from "./helpRegistry";
describe("offline V1 help registry", () => { it("has stable owned offline content for every admitted workflow", () => { expect(validateHelp()).toEqual([]); expect(searchHelp("weather")[0]?.id).toBe("help.weather"); expect(v1Help.every(item => item.offline && item.version && item.locale && item.owner && item.reviewedAt)).toBe(true); }); });
