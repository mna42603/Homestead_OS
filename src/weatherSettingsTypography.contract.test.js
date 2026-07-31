import { expect, it } from "vitest";
import fs from "node:fs";

it("keeps essential Weather Settings guidance and actions readable on narrow screens", () => {
  const stylesheet = fs.readFileSync(new URL("./weatherSettings.css", import.meta.url), "utf8");
  expect(stylesheet).toContain(".weather-settings-page .settings-card-head p,.weather-settings-page .saved-weather-location p,.weather-settings-page .privacy-callout p,.weather-settings-page .provider-note,.weather-settings-page .saved-weather-location a{font-size:15px;line-height:1.45}");
  expect(stylesheet).toContain(".weather-settings-page .field,.weather-settings-page .switch{font-size:15px;line-height:1.35}");
  expect(stylesheet).toContain(".weather-settings-page .field input,.weather-settings-page .field select{min-height:44px;font-size:16px;line-height:1.35}");
  expect(stylesheet).toContain(".weather-settings-page .settings-actions .primary{min-height:44px;font-size:15px;line-height:1.35}");
});
