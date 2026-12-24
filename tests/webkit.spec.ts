import { test, expect } from "@playwright/test";
test.use({ browserName: "webkit", launchOptions: { args: [] } });
test("WebKit launches cached app and restores profile at 320px", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("#cache")).toContainText("Ready offline");
  await page.locator("#nick").fill("Maple");
  await page.getByText("Find someone").click();
  await expect(page.locator(".panel")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".panel")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({ path: "test-results/webkit.png", fullPage: true });
});
