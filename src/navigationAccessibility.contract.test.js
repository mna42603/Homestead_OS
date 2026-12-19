import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");

describe("shared navigation accessibility contract", () => {
  it("identifies the selected destination and avoids a duplicate Settings link", () => {
    expect(app).toContain('aria-current={active ? "page" : undefined}');
    expect(app.match(/aria-current=\{active \? "page" : undefined\}/g)).toHaveLength(3);
    expect(app).not.toContain('className={isSetupRoute(route) ? "settings active" : "settings"}');
  });
});
