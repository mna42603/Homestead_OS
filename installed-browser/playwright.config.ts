import { defineConfig } from "@playwright/test";
const baseURL=process.env.HOMESTEAD_ACCEPTANCE_URL;
if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) throw new Error("Run through test-windows-browser.ps1 with an isolated service.");
export default defineConfig({
  testDir: ".", testMatch: "*.spec.ts", workers: 1, retries: 0, timeout: 120_000, expect: { timeout: 15_000 },
  reporter: [["list"]], outputDir: "../artifacts/installed-browser-results",
  use: { baseURL, viewport: {width:1366,height:900}, actionTimeout: 15_000, trace:"off", screenshot:"only-on-failure", video:"off" },
});
