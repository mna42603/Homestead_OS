import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./browser-tests",
  timeout: 30_000,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: { trace: "retain-on-failure", screenshot: "only-on-failure", video: "retain-on-failure" },
  projects: [
    { name: "production", use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4175" } },
    { name: "demo", use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4176" } },
    { name: "hosted-demo", use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4177" } },
  ],
  webServer: [
    { command: "npm.cmd exec vite preview -- --host 127.0.0.1 --port 4175", url: "http://127.0.0.1:4175", reuseExistingServer: false, timeout: 60_000 },
    { command: "npm.cmd exec vite preview -- --host 127.0.0.1 --port 4176 --outDir dist-demo", url: "http://127.0.0.1:4176", reuseExistingServer: false, timeout: 60_000 },
    { command: "npm.cmd exec vite preview -- --host 127.0.0.1 --port 4177 --outDir dist-demo-hosted", url: "http://127.0.0.1:4177", reuseExistingServer: false, timeout: 60_000 },
  ],
});