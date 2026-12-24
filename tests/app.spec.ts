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
async function transfer(from: Page, to: Page) {
  const code = await from.locator("#code").inputValue({ timeout: 12000 });
  await to.getByText("Paste instead").click();
  await to.locator("#paste").fill(code);
  await click(to, "Use code");
}
async function pair(a: Page, b: Page) {
  await click(a, "Show code");
  await click(b, "Scan code");
  await transfer(a, b);
  await click(a, "Scan reply");
  await transfer(b, a);
  await expect(a.locator(".digits")).toBeVisible({ timeout: 18000 });
  expect(await a.locator(".digits").textContent()).toBe(
    await b.locator(".digits").textContent(),
  );
  await click(a, "Codes match");
  await click(b, "Codes match");
  for (const p of [a, b])
    await expect(p.locator("#status")).toHaveText("Wi-Fi · Ready");
}
test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
test("local text, photo, audio, call, restart and durable reconnect", async ({
  browser,
}) => {
  const clients = await Promise.all(
    [1, 2].map(() =>
      browser.newContext({
        permissions: ["microphone", "local-network-access"],
        viewport: { width: 375, height: 720 },
      }),
    ),
  );
  const [a, b] = await Promise.all(clients.map((c) => c.newPage()));
  await join(a, "Willow");
  await join(b, "Fern");
  await a.screenshot({ path: "test-results/home.png" });
  for (const c of clients)
    await c.route("**/*", (r) => {
      console.log("BLOCK", r.request().url());
      return r.abort();
    });
  await pair(a, b);
  const elapsed: number[] = [],
    shown: number[] = [];
  for (let i = 0; i < 100; i++) {
    const p = i % 2 ? b : a;
    const [ui, ack] = await p.evaluate(async (i) => {
      const box = document.querySelector("textarea")!;
      box.value = "Hello नमस्ते 🌳 " + i;
      const now = performance.now();
      document.querySelector<HTMLButtonElement>("[data-id=send]")!.click();
      let ui = 0;
      while (performance.now() - now < 6000) {
        const row = document.querySelector("article:last-child");
        if (
          row?.querySelector(".bubble")?.textContent ===
          "Hello नमस्ते 🌳 " + i
        ) {
          ui ||= performance.now() - now;
          if (row.textContent?.includes("Delivered"))
            return [ui, performance.now() - now];
        }
        await new Promise(requestAnimationFrame);
      }
      throw Error("delivery timeout");
    }, i);
    elapsed.push(ack);
    shown.push(ui);
  }
  console.log(
    browser.version(),
    "n=100 p95 ms UI / ACK",
    ...[shown, elapsed].map((x) => x.sort((a, b) => a - b)[94]),
  );
  for (const p of [a, b]) await expect(p.locator("article")).toHaveCount(100);
  await a.screenshot({ path: "test-results/chat.png" });
  await a.locator("#picker").setInputFiles("public/icon-512.png");
  await a.locator("[data-id=share]").click({ timeout: 5000 });
  await expect(b.locator("article img")).toBeVisible();
  await click(b, "Voice note");
  await click(b, "Record");
  await expect(b.locator("#time")).toHaveText(/^[1-9]\d* \/ 60 s$/, {
    timeout: 12000,
  });
  await click(b, "Stop recording");
  await b.locator("[data-id=share]").click({ timeout: 5000 });
  await expect(a.locator("article audio")).toBeVisible();
  await click(a, "Call");
  await click(a, "Start call");
  await click(b, "Decline");
  await expect(a.locator("#callUI")).toHaveCount(0);
  await click(b, "Call");
  await click(b, "Start call");
  const time = Date.now();
  await click(a, "Accept");
  for (const p of [a, b]) {
    await expect(p.getByText("In call", { exact: true })).toBeVisible();
    await p.waitForFunction(
      () =>
        document.querySelector("audio#remote") instanceof HTMLAudioElement &&
        (document.querySelector("audio#remote") as HTMLAudioElement)
          .currentTime > 0.1,
      null,
      { timeout: 6000 },
    );
  }
  console.log(
    "Remote playback clocks advanced on both sides in ms",
    Date.now() - time,
  );
  for (const p of [a, b]) {
    const peak = await p.evaluate(async () => {
      const ctx = new AudioContext();
      await ctx.resume();
      const src = ctx.createMediaStreamSource(
        (document.querySelector("#remote") as HTMLAudioElement)
          .srcObject as MediaStream,
      );
      const meter = ctx.createAnalyser();
      src.connect(meter);
      const samples = new Float32Array(2048);
      let peak = 0;
      for (let n = 0; n < 30 && peak < 0.001; n++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        meter.getFloatTimeDomainData(samples);
        peak = Math.max(peak, ...samples);
      }
      await ctx.close();
      return peak;
    });
    expect(peak).toBeGreaterThan(0.001);
  }
  console.log(
    "Signal detected on both remote tracks after ms",
    Date.now() - time,
  );
  if (process.env.LONG_CALL) {
    await a.waitForTimeout(120000);
    for (const p of [a, b])
      expect(
        await p
          .locator("#remote")
          .evaluate((e) => (e as HTMLAudioElement).currentTime),
      ).toBeGreaterThan(115);
  }
  await click(a, "Mute");
  await click(a, "Unmute");
  await click(a, "Hang up");
  await click(a, "Chat options");
  await click(a, "Disconnect");
  await a.locator("#text").fill("queued");
  await click(a, "Send");
  await expect(a.locator("article").last()).toContainText("Queued");
  await a.reload();
  await a.locator(".person").click({ timeout: 5000 });
  await expect
    .poll(() =>
      a
        .locator("article img")
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      a
        .locator("article audio")
        .evaluate((audio) => (audio as HTMLAudioElement).duration),
    )
    .toBeGreaterThan(0);
  await expect(a.locator("article").last()).toContainText("queued");
  await click(a, "Reconnect");
  await click(b, "Reconnect");
  await pair(a, b);
  await expect(b.locator("article").last()).toContainText("queued");
  await expect(b.locator("article")).toHaveCount(103);
  await click(a, "Chat options");
  await click(a, "Forget and delete chat");
  await click(a, "Delete on this phone");
  await expect(a.locator(".person")).toHaveCount(0);
  await Promise.all(clients.map((c) => c.close()));
});
