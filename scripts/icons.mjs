import { Resvg } from "@resvg/resvg-js";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const svg = readFileSync("public/mark.svg", "utf8");
function png(path, width, inset = 0) {
  const img = inset
    ? svg.replace(
        'viewBox="0 0 128 128"',
        `viewBox="-${inset} -${inset} ${128 + 2 * inset} ${128 + 2 * inset}"`,
      )
    : svg;
  const render = new Resvg(img, {
    fitTo: { mode: "width", value: width },
    background: "#123d34",
  });
  writeFileSync(path, render.render().asPng());
}
for (const n of [192, 512]) png("public/icon-" + n + ".png", n);
const ios = "ios/App/App/Assets.xcassets/";
png(ios + "AppIcon.appiconset/AppIcon-512@2x.png", 1024);
for (const f of readdirSync(ios + "Splash.imageset"))
  if (f.endsWith(".png")) png(ios + "Splash.imageset/" + f, 2732, 430);
const res = "android/app/src/main/res/";
for (const [dpi, w] of Object.entries({
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
})) {
  const path = res + "mipmap-" + dpi + "/ic_launcher";
  png(path + ".png", w);
  png(path + "_round.png", w);
  png(path + "_foreground.png", w * 2.25, 52);
}
for (const f of readdirSync(res))
  if (f.startsWith("drawable") && !f.endsWith("v24"))
    png(res + f + "/splash.png", 768, 300);
