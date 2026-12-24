import { chromium, webkit } from "playwright";
import { createServer } from "vite";
const app = await createServer({
  server: { hmr: false, watch: null, host: "127.0.0.1", port: 5182 },
});
await app.listen();
const browser = await chromium.launch();
const other = process.env.WEBKIT ? await webkit.launch() : browser;
try {
  const pages = await Promise.all([browser.newPage(), other.newPage()]);
  const [a, b] = process.env.WEBKIT === "offer" ? pages.reverse() : pages;
  for (const p of [a, b]) {
    p.on("pageerror", (e) => console.error(e));
    p.on("console", (m) => console.log(m.text().slice(0, 180)));
    await p
      .context()
      .grantPermissions(
        p.context().browser() === browser
          ? ["microphone", "local-network-access"]
          : ["microphone"],
      )
      .catch((e) => console.log(e.message));
    await p.goto("http://127.0.0.1:5182/tests/proof.html");
    await p.waitForFunction(() => window.proof, null, { timeout: 5000 });
    await p.route("**/*", (route) => route.abort());
  }
  const begin = (p, x) => p.evaluate((x) => window.proof.begin(x), x);
  const o = await begin(a),
    r = await begin(b, o);
  await begin(a, r);
  await Promise.all(
    [a, b].map((p) =>
      p.waitForFunction(() => window.proof.received, null, { timeout: 8000 }),
    ),
  );
  const result = await Promise.all(
    [a, b].map((p) => p.evaluate(() => [proof.received, proof.code])),
  );
  if (
    result[0][0] !== "two" ||
    result[1][0] !== "one" ||
    result[0][1] !== result[1][1]
  )
    throw Error("Mismatch");
  console.log("Two-way text and comparison passed", o.length, r.length);
} finally {
  if (other !== browser) await other.close();
  await browser.close();
  await app.close();
}
