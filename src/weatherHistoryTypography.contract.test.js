import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(new URL("./weatherHistory.css", import.meta.url), "utf8");

describe("Weather History mobile typography contract", () => {
  it("keeps forecast, history, empty-state, and planning context readable on phones", () => {
    expect(stylesheet).toContain(".history-stats small,.planning-head p,.forecast-strip time,.forecast-strip span,.forecast-strip small,.history-table article,.empty-history,.plant-signals p,.plant-signals small{font-size:15px;line-height:1.45}");
  });
});
