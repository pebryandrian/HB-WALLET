// Generator ikon native (Android mipmap + iOS AppIcon) dari ikon native
// 1024x1024 yang dihasilkan `npm run icons`.
// Jalankan setelah `npx cap sync` / `node scripts/generate-icons.mjs`:
//   node scripts/sync-native-icons.mjs
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const icon1024 = join(root, "public", "icons", "native-1024.png");
const fallback = join(root, "public", "icons", "maskable-512.png");
const source = existsSync(icon1024) ? icon1024 : fallback;
if (!existsSync(source)) {
  console.error("Ikon sumber tidak ditemukan. Jalankan `npm run icons` dulu.");
  process.exit(1);
}

// --- Android: mipmap-* + adaptive icon foreground (latar #FFF6E0)
const androidRes = join(root, "android", "app", "src", "main", "res");
const androidDensities = ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"];
if (existsSync(androidRes)) {
  for (const density of androidDensities) {
    const dir = join(androidRes, `mipmap-${density}`);
    mkdirSync(dir, { recursive: true });
    copyFileSync(source, join(dir, "ic_launcher.png"));
    copyFileSync(source, join(dir, "ic_launcher_round.png"));
    copyFileSync(source, join(dir, "ic_launcher_foreground.png"));
  }
  const colorsFile = join(androidRes, "values", "ic_launcher_background.xml");
  if (existsSync(colorsFile)) {
    writeFileSync(
      colorsFile,
      '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFF6E0</color>\n</resources>\n',
      "utf8",
    );
  }
  // Adaptive icon: latar warna krem + foreground PNG ikon (bukan vektor bawaan
  // template) supaya ikon HB Wallet tidak tertutup ikon Android bawaan.
  for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
    const file = join(androidRes, "mipmap-anydpi-v26", name);
    if (existsSync(file)) {
      writeFileSync(
        file,
        '<?xml version="1.0" encoding="utf-8"?>\n' +
          '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
          '    <background android:drawable="@color/ic_launcher_background"/>\n' +
          '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n' +
          '</adaptive-icon>\n',
        "utf8",
      );
    }
  }
  console.log("Ikon Android disalin ke mipmap-*.");
}

// --- iOS: AppIcon.appiconset/AppIcon-512@2x.png (1024x1024)
const iosIcon = join(root, "ios", "App", "App", "Assets.xcassets", "AppIcon.appiconset", "AppIcon-512@2x.png");
if (existsSync(dirname(iosIcon))) {
  copyFileSync(source, iosIcon);
  console.log("Ikon iOS disalin ke AppIcon.appiconset/AppIcon-512@2x.png.");
}

if (!existsSync(androidRes) && !existsSync(join(root, "ios"))) {
  console.log("Folder native (android/ios) belum ada — jalankan `npx cap add android` / `npx cap add ios` dulu.");
}
