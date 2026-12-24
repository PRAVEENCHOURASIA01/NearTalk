import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => e.parentPath + "/" + e.name)
  .map((p) => p.slice(p.indexOf("dist/") + 5))
  .filter((f) => !f.startsWith("install/") && f !== "sw.js")
  .sort();
const hash = createHash("sha256");
for (const f of files) hash.update(f).update(readFileSync("dist/" + f));
const worker = readFileSync("scripts/worker.js", "utf8");
writeFileSync(
  "dist/sw.js",
  `const version='${hash.update(worker).digest("hex").slice(0, 16)}',files=${JSON.stringify(files)};\n` +
    worker,
);
