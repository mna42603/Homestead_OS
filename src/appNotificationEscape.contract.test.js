import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");

describe("notification panel keyboard dismissal", () => {
  it("uses the shared Escape behavior while the panel is open", () => {
    expect(app).toMatch(/if \(!notificationsOpen\) return;[\s\S]*shouldCloseTransientDialogForKey\(event\.key\)[\s\S]*setNotificationsOpen\(false\)/);
  });

  it("keeps non-modal search and notifications controlled and dismisses transient surfaces on route changes", () => {
    expect(app).toContain('aria-controls="global-search-results"');
    expect(app).toContain('id="global-search-results"');
    expect(app).toContain('aria-controls="notification-panel"');
    expect(app).toContain('id="notification-panel"');
    expect(app).toMatch(/setMenuOpen\(false\);[\s\S]*setSearchQuery\(""\);[\s\S]*setComposerOpen\(false\);/);
  });
});
