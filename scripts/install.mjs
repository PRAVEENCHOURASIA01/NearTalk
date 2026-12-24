import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import QR from "qrcode";
const dir = "public/install/";
const raw = process.argv[2] || process.env.INSTALL_URL;
if (!raw)
  throw Error("Provide your live HTTPS install page URL, ending in /install/.");
const url = new URL(raw);
if (
  url.protocol !== "https:" ||
  url.search ||
  url.hash ||
  url.username ||
  url.password ||
  !url.pathname.endsWith("/") ||
  url.href.length > 180 ||
  /(localhost|\.invalid|\.test|example\.\w+)$/.test(url.hostname)
)
  throw Error(
    "Use a live, short, public HTTPS directory URL without parameters.",
  );
mkdirSync(dir, { recursive: true });
for (const type of ["svg", "png"])
  await QR.toFile(dir + "install." + type, url.href, {
    width: 1200,
    margin: 4,
    errorCorrectionLevel: "M",
    type,
  });
const release = process.env.APK_RELEASE;
let apk = null;
if (release) {
  const { sha256, certificate } = JSON.parse(readFileSync(release, "utf8"));
  const repo = process.env.GITHUB_REPO;
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repo || "") ||
    ![sha256, certificate].every((x) => /^[a-f0-9]{64}$/i.test(x))
  )
    throw Error("Check repository and SHA-256 fingerprints");
  apk = {
    href: `https://github.com/${repo}/releases/download/v${version}/NearTalk-${version}.apk`,
    sha256,
    certificate,
    version,
  };
}
writeFileSync(
  dir + "config.js",
  "window.install=" + JSON.stringify({ url: url.href, apk }) + ";\n",
);
if (existsSync("dist"))
  console.log("Rebuild with npm run build to refresh dist/install.");
