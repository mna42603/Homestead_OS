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
test("browser-local demo disclosure and reset controls are actionable without mutating data on cancel", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "demo", "Demo-local disclosure behavior is covered only by the browser-local demo composition.");
  const errors: string[] = []; page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); }); page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const disclosure = page.getByRole("dialog", { name: "Know what this preview is before you begin" }); await expect(disclosure).toBeVisible();
  await disclosure.getByRole("button", { name: /I understand/ }).click(); await expect(disclosure).toHaveCount(0);
  const reset = page.getByRole("button", { name: "Reset" }); await reset.click();
  const resetDialog = page.getByRole("dialog", { name: "Reset this browser-local demo?" }); await expect(resetDialog).toBeVisible();
  await expect(resetDialog.getByRole("button", { name: "Reset demo data" })).toBeDisabled(); await resetDialog.getByRole("button", { name: "Cancel" }).click(); await expect(resetDialog).toHaveCount(0); await expect(reset).toBeFocused();
  const feedback = page.getByRole("button", { name: "Send feedback" }); await feedback.click(); const feedbackDialog = page.getByRole("dialog", { name: "Tell us exactly where something needs work" }); await expect(feedbackDialog).toContainText("explicitly confirm before anything is sent"); await feedbackDialog.getByRole("button", { name: "Cancel" }).click(); await expect(feedbackDialog).toHaveCount(0); await expect(feedback).toBeFocused();
  expect(errors).toEqual([]);
});