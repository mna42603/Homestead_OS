import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");

describe("module settings navigation", () => {
  it("keeps every module settings route visible in its page actions", () => {
    expect(read("./GardenPage.tsx")).toContain('className="module-settings-link" href="#garden/settings"');
    expect(read("./LivestockPage.tsx")).toContain('className="module-settings-link" href="#livestock/settings"');
    expect(read("./PropertyPage.tsx")).toContain('className="module-settings-link" href="#property/settings"');
  });

  it("preserves a readable settings link on narrow module pages", () => {
    const css = read("./modulePageActions.css");

    expect(css).toContain("@media (max-width: 620px)");
    expect(css).toContain(".module-page-actions > .module-settings-link");
    expect(css).toContain("display: inline-flex");
    expect(css).toContain("min-height: 44px");
    expect(css).toContain("font-size: 15px");
    expect(css).toContain(".module-page-actions > a:not(.module-settings-link)");
  });

  it("loads the shared module action treatment", () => {
    expect(read("./applicationStartup.tsx")).toContain('import "./modulePageActions.css"');
  });
});
