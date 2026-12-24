import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import QR from "qrcode";

const site = "https://praveenchourasia01.github.io/NearTalk/";
const repo = "https://github.com/PRAVEENCHOURASIA01/NearTalk";
const release = JSON.parse(readFileSync("website/release.json", "utf8"));
if (
  !/^\d+\.\d+\.\d+$/.test(release.version) ||
  ![release.sha256, release.certificate].every((x) => /^[a-f0-9]{64}$/.test(x))
)
  throw new Error(
    "Update website/release.json from the signed public release.",
  );
const base = repo + "/releases/download/v" + release.version;
const apk = base + "/NearTalk-" + release.version + ".apk";
const values = { site, repo, apk, ...release };
const html = readFileSync("website/index.html", "utf8").replace(
  /{{(\w+)}}/g,
  (_, k) => {
    if (!Object.hasOwn(values, k)) throw new Error("Missing page value " + k);
    return values[k];
  },
);
mkdirSync(".pages", { recursive: true });
cpSync("dist", ".pages/app", {
  recursive: true,
  filter: (p) => !p.endsWith("/install"),
});
writeFileSync(".pages/index.html", html);
writeFileSync(".pages/.nojekyll", "");
for (const type of ["svg", "png"]) {
  await QR.toFile(".pages/install." + type, site, {
    type,
    margin: 3,
    width: 1200,
    errorCorrectionLevel: "M",
  });
}
for (const file of ["poster.jpg", "NearTalk.mp4", "film.vtt"]) {
  cpSync("website/" + file, ".pages/" + file);
}
