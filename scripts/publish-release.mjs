// Publikasikan APK rilis Android agar bisa diunduh langsung dari
// https://<domain>/unduh (file disimpan di public/download/ + metadata di
// src/lib/release-info.json).
//
// Pemakaian (setelah `gradlew bundleRelease` / `assembleRelease`):
//   npm run apk:publish
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const gradlePath = join(root, "android/app/build.gradle");
const gradle = readFileSync(gradlePath, "utf8");

const versionName = /versionName\s+"([^"]+)"/.exec(gradle)?.[1] ?? "1.0.0";
const versionCode = Number(/versionCode\s+(\d+)/.exec(gradle)?.[1] ?? 1);

const apkSource = join(root, "android/app/build/outputs/apk/release/app-release.apk");
if (!existsSync(apkSource)) {
  console.error(
    "APK rilis belum ada. Jalankan dulu dari folder android:\n" +
      "  gradlew.bat assembleRelease\n" +
      "(butuh JAVA_HOME ke JDK Android Studio).",
  );
  process.exit(1);
}

const outDir = join(root, "public/download");
mkdirSync(outDir, { recursive: true });
// Hanya simpan satu APK terbaru supaya folder publik tidak membengkak.
for (const name of readdirSync(outDir)) {
  if (/\.(apk|aab)$/i.test(name)) rmSync(join(outDir, name), { force: true });
}

const fileName = `hb-wallet-${versionName}-release.apk`;
const outFile = join(outDir, fileName);
copyFileSync(apkSource, outFile);

const bytes = readFileSync(outFile);
const info = {
  versionName,
  versionCode,
  fileName,
  sizeBytes: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
  releasedAt: new Date().toISOString().slice(0, 10),
};
writeFileSync(join(root, "src/lib/release-info.json"), JSON.stringify(info, null, 2) + "\n", "utf8");

console.log(`APK dipublikasikan: public/download/${fileName} (${(bytes.length / 1024).toFixed(0)} KB)`);
console.log(`Versi: ${versionName} (versionCode ${versionCode}) - ${info.releasedAt}`);
console.log(`SHA-256: ${info.sha256}`);
console.log("Metadata: src/lib/release-info.json");
