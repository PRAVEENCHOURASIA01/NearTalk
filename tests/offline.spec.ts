import { test, expect, type Page } from "@playwright/test";
const click = (p: Page, label: string) =>
  p.getByRole("button", { name: label, exact: true }).click({ timeout: 5000 });
async function join(p: Page, name: string) {
  p.on("pageerror", (err) => console.error(err.message.slice(0, 120)));
  p.on("console", (m) => {
    console.error(m.text().slice(0, 400));
  });
  await p.goto("/");
  await expect(p.locator("#cache")).toContainText("Ready offline");
  await p.locator("#nick").fill(name);
  await click(p, "Find someone");
  await expect(p.locator(".panel")).toBeVisible();
}
test("cold start offline, missing cache and camera refusal", async ({
  page,
  context,
}) => {
  await join(page, "Ash");
  await context.grantPermissions([]);
  await context.setOffline(true);
  await page.close();
  const fresh = await context.newPage();
  await fresh.goto("/");
  await expect(fresh.locator("#cache")).toContainText("Ready offline");
  await fresh.evaluate(async () => {
    const c = await caches.open((await caches.keys())[0]);
    await c.delete("/capture.js");
  });
  await click(fresh, "Ready offline · Files saved");
  await expect(fresh.locator("#cache")).toContainText("Files missing");
  await click(fresh, "Scan code");
  await click(fresh, "Open camera");
  await expect(fresh.locator("#toast")).toContainText("Camera unavailable");
  await click(fresh, "Close");
  await expect(fresh.locator(".panel")).toBeVisible();
  await context.setOffline(false);
  await fresh.locator("#cache").click();
  await expect(fresh.locator("#cache")).toContainText("Ready offline");
});
