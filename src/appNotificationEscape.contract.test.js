import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");

describe("notification panel keyboard dismissal", () => {
  it("uses the shared Escape behavior while the panel is open", () => {
    expect(app).toMatch(/if \(!notificationsOpen\) return;[\s\S]*shouldCloseTransientDialogForKey\(event\.key\)[\s\S]*setNotificationsOpen\(false\)/);
  });
});
