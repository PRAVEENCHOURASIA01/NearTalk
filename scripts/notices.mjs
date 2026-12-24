import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
const licenses = new Map();
for (const [path, meta] of Object.entries(packages)) {
  if (!path || meta.dev || !meta.version) continue;
  const name = path.split("node_modules/").at(-1);
  const file = readdirSync(path).find((f) =>
    /^licen[cs]e(-MIT)?(\.(md|txt))?$/i.test(f),
  );
  const text = file
    ? readFileSync(path + "/" + file, "utf8").trim()
    : meta.license +
      " · https://www.npmjs.com/package/" +
      name +
      "/v/" +
      meta.version;
  if (!file) console.log("No license file in package", name, meta.license);
  licenses.set(text, [
    ...(licenses.get(text) || []),
    name + " " + meta.version,
  ]);
}
const intro =
  "NearTalk third-party notices\n\nOriginal NearTalk code is MIT licensed. These dependencies retain their own licenses. Inventory includes production npm dependencies even when tree-shaken or used only by native builds. The Android build also uses AndroidX and Cordova (Apache License 2.0), Gradle (Apache License 2.0) and the iOS secure storage plugin uses KeychainSwift (MIT). See package-lock.json and platform manifests for versions.\n";
writeFileSync(
  "public/NOTICES.txt",
  intro +
    [...licenses.entries()]
      .map(([text, names]) => "\n\n--- " + names.join(", ") + " ---\n\n" + text)
      .join("") +
    "\n",
);
