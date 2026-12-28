// Generator ikon native (Android mipmap + splash + iOS AppIcon + ikon PWA)
// dari logo aplikasi `public/Logo/logo (1).png` (dompet "HB" 2048x2048).
//
// Langkah: potong margin transparan logo (trim), lalu tempatkan di atas latar
// krem brand (#FFF6E0) dengan ukuran yang aman untuk mask Android (lingkaran /
// squircle) dan iOS.
//
// Pemakaian: npm run native:icons  (atau otomatis lewat `npm run cap:sync`)
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const res = join(root, "android", "app", "src", "main", "res");
const iosIcon = join(root, "ios", "App", "App", "Assets.xcassets", "AppIcon.appiconset", "AppIcon-512@2x.png");

const BRAND_BG = "#FFF6E0";
const candidates = [
  join(root, "public", "Logo", "logo (1).png"),
  join(root, "public", "Logo", "LOGO-HBWALLET.png"),
  join(root, "public", "Logo", "Logo-Fix.png"),
  join(root, "public", "logo.png"),
];
const source = candidates.find((p) => existsSync(p));
if (!source) {
  console.error("Logo sumber tidak ditemukan (public/Logo/logo (1).png).");
  process.exit(1);
}

/** Logo yang sudah dipangkas margin transparannya (buffer PNG). */
const trimmedLogo = await sharp(source).trim({ threshold: 10 }).png().toBuffer();
const logoMeta = await sharp(trimmedLogo).metadata();
const logoW = logoMeta.width ?? 1024;
const logoH = logoMeta.height ?? 1024;
const aspect = logoW / logoH;

/** Tempatkan logo (sudah di-trim) di tengah kanvas persegi `size` berlatar krem. */
async function composeSquare(size, contentWidthRatio) {
  const ratio = Math.min(1, contentWidthRatio);
  // contentWidthRatio = lebar logo relatif terhadap sisi kanvas.
  const targetW = Math.round(size * ratio);
  const targetH = Math.round(targetW / aspect);
  const logo = await sharp(trimmedLogo).resize(targetW, targetH, { fit: "fill" }).png().toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background: BRAND_BG },
  })
    .composite([{ input: logo, gravity: "centre" }])
    .flatten({ background: BRAND_BG })
    .png()
    .toBuffer();
}

/**
 * Foreground adaptive icon Android: kanvas 108dp transparan. Area aman untuk
 * mask lingkaran adalah lingkaran 66dp, jadi diagonal logo dibatasi ≤ 66dp.
 */
async function composeAdaptiveForeground(canvasPx) {
  const safeCircle = 66 / 108; // porsi kanvas
  const diagRatio = Math.sqrt(1 + 1 / (aspect * aspect)); // diagonal / lebar
  const widthRatio = safeCircle / diagRatio;
  const targetW = Math.round(canvasPx * widthRatio);
  const targetH = Math.round(targetW / aspect);
  const logo = await sharp(trimmedLogo).resize(targetW, targetH, { fit: "fill" }).png().toBuffer();
  return sharp({
    create: { width: canvasPx, height: canvasPx, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: logo, gravity: "centre" }])
    .png()
    .toBuffer();
}

/** Render siluet putih logo (hanya piksel gelap: garis dompet + huruf HB + titik kancing). */
async function renderWhiteSilhouette(bufferSize) {
  const inner = bufferSize - 16;
  const { data, info } = await sharp(trimmedLogo)
    .resize(inner, inner, { fit: "inside", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(bufferSize * bufferSize * 4);
  const ox = Math.round((bufferSize - info.width) / 2);
  const oy = Math.round((bufferSize - info.height) / 2);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      if (data[i + 3] < 150) continue;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum >= 110) continue;
      const o = ((y + oy) * bufferSize + (x + ox)) * 4;
      out[o] = 255;
      out[o + 1] = 255;
      out[o + 2] = 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

async function writePushIcons() {
  const master = 96;
  const silhouette = await renderWhiteSilhouette(master);
  const toPng = (size) =>
    sharp(silhouette, { raw: { width: master, height: master, channels: 4 } })
      .resize(size, size)
      .png()
      .toBuffer();

  for (const [density, px] of [["mdpi", 24], ["hdpi", 36], ["xhdpi", 48], ["xxhdpi", 72], ["xxxhdpi", 96]]) {
    const dir = join(res, `drawable-${density}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "ic_stat_hb.png"), await toPng(px));
  }
  writeFileSync(join(res, "drawable", "ic_stat_hb.png"), await toPng(master));

  const publicIcons = join(root, "public", "icons");
  if (existsSync(publicIcons)) {
    writeFileSync(join(publicIcons, "badge-96.png"), await toPng(96));
    const colored = await sharp({ create: { width: 192, height: 192, channels: 4, background: BRAND_BG } })
      .composite([{ input: await sharp(trimmedLogo).resize(156, 156, { fit: "inside" }).png().toBuffer(), gravity: "centre" }])
      .flatten({ background: BRAND_BG })
      .png()
      .toBuffer();
    writeFileSync(join(publicIcons, "notification-192.png"), colored);
  }
}

async function main() {
  console.log(`Sumber ikon: ${source.replace(root + "\\", "")}`);
  console.log(`Logo dipangkas: ${logoW}x${logoH}`);

  // --- Android: mipmap per densitas (legacy + adaptive foreground)
  const densities = [
    ["mdpi", 48],
    ["hdpi", 72],
    ["xhdpi", 96],
    ["xxhdpi", 144],
    ["xxxhdpi", 192],
  ];
  for (const [density, px] of densities) {
    const dir = join(res, `mipmap-${density}`);
    const legacy = await composeSquare(px, 0.74);
    const foreground = await composeAdaptiveForeground(Math.round((px * 108) / 48));
    writeFileSync(join(dir, "ic_launcher.png"), legacy);
    writeFileSync(join(dir, "ic_launcher_round.png"), legacy);
    writeFileSync(join(dir, "ic_launcher_foreground.png"), foreground);
  }
  const colorFile = join(res, "values", "ic_launcher_background.xml");
  if (existsSync(colorFile)) {
    writeFileSync(
      colorFile,
      '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFF6E0</color>\n</resources>\n',
      "utf8",
    );
  }

  // --- Splash screen: latar krem + logo di tengah (semua orientasi/densitas)
  const splashSizes = {
    drawable: [480, 320],
    "drawable-land-mdpi": [480, 320],
    "drawable-land-hdpi": [800, 480],
    "drawable-land-xhdpi": [1280, 720],
    "drawable-land-xxhdpi": [1600, 960],
    "drawable-land-xxxhdpi": [1920, 1280],
    "drawable-port-mdpi": [320, 480],
    "drawable-port-hdpi": [480, 800],
    "drawable-port-xhdpi": [720, 1280],
    "drawable-port-xxhdpi": [960, 1600],
    "drawable-port-xxxhdpi": [1280, 1920],
  };
  for (const [dir, [w, h]] of Object.entries(splashSizes)) {
    const targetW = Math.round(Math.min(w, h) * 0.36);
    const targetH = Math.round(targetW / aspect);
    const logo = await sharp(trimmedLogo).resize(targetW, targetH, { fit: "fill" }).png().toBuffer();
    const buffer = await sharp({ create: { width: w, height: h, channels: 4, background: BRAND_BG } })
      .composite([{ input: logo, gravity: "centre" }])
      .flatten({ background: BRAND_BG })
      .png()
      .toBuffer();
    writeFileSync(join(res, dir, "splash.png"), buffer);
  }

  // --- iOS: AppIcon 1024x1024 (opaque, tanpa alpha — syarat App Store)
  if (existsSync(dirname(iosIcon))) {
    writeFileSync(iosIcon, await composeSquare(1024, 0.68));
  }

  // --- PWA ikon
  const publicIcons = join(root, "public", "icons");
  if (existsSync(publicIcons)) {
    writeFileSync(join(publicIcons, "icon-192.png"), await composeSquare(192, 0.74));
    writeFileSync(join(publicIcons, "icon-512.png"), await composeSquare(512, 0.74));
    writeFileSync(join(publicIcons, "maskable-512.png"), await composeSquare(512, 0.62));
    writeFileSync(join(root, "public", "apple-icon.png"), await composeSquare(180, 0.74));
    writeFileSync(join(publicIcons, "native-1024.png"), await composeSquare(1024, 0.68));
  }

  // --- Ikon notifikasi push dari logo:
  // - Android small icon (drawable-*dpi/ic_stat_hb.png): siluet PUTIH dari garis gelap
  //   logo (Android memaksa small icon monokrom; tanpa ini muncul kotak hitam/putih).
  // - PWA: badge-96.png (siluet putih) + notification-192.png (logo berwarna di atas krem).
  await writePushIcons();

  console.log("Ikon native (mipmap-*, splash, AppIcon iOS, ikon PWA) dibuat dari logo aplikasi.");
}

await main();
