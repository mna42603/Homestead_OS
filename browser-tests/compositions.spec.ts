import { expect, test } from "@playwright/test";

test("every built composition boots locally without product console errors", async ({ page }, testInfo) => {
  const errors: string[] = [];
  const external: string[] = [];
  const staticHostedAccessProbe = testInfo.project.name === "hosted-demo";
  page.on("console", (message) => {
    const optionalProbe = staticHostedAccessProbe && message.location().url.endsWith("/__demo/access/session");
    if (message.type() === "error" && !optionalProbe) errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    const optionalProbe = staticHostedAccessProbe && response.url().endsWith("/__demo/access/session");
    if (response.status() >= 400 && !optionalProbe) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on("request", (request) => { if (new URL(request.url()).origin !== new URL(testInfo.project.use.baseURL as string).origin) external.push(request.url()); });
  await page.goto("/");
  if (testInfo.project.name === "production") {
    await expect(page.locator("#root")).toBeVisible();
  } else if (testInfo.project.name === "demo") {
    await expect(page.getByText("Demo / Not Production", { exact: true })).toBeVisible();
    await expect(page.getByText("Browser-local preview data only")).toBeVisible();
  } else {
    await expect(page.getByText("Demo / Not Production", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Private preview access is locked" })).toBeVisible();
    await expect(page.getByText("Your browser-local records have not been uploaded or deleted.")).toBeVisible();
  }
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});