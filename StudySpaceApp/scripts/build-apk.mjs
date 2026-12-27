// Builds the Android APK with the portable JDK + Android SDK in %LOCALAPPDATA%\Android.
// Usage: node scripts/build-apk.mjs [release|debug]
// Output: dist/StudySpace-<version>-<variant>.apk and a copy in the project parent folder.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID = join(ROOT, 'android');
const variant = (process.argv[2] || 'release').toLowerCase() === 'debug' ? 'debug' : 'release';
const cap = variant === 'debug' ? 'Debug' : 'Release';

function firstDir(p) {
  if (!existsSync(p)) return null;
  const d = readdirSync(p, { withFileTypes: true }).find(e => e.isDirectory());
  return d ? join(p, d.name) : null;
}

const jdk = process.env.JAVA_HOME || firstDir(join(process.env.LOCALAPPDATA, 'Android', 'jdk'));
const sdk = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA, 'Android', 'Sdk');
if (!jdk || !existsSync(join(jdk, 'bin', 'java.exe'))) {
  console.error('JDK not found. Run scripts/setup-toolchain.ps1 or set JAVA_HOME.');
  process.exit(1);
}
if (!existsSync(join(sdk, 'platforms'))) {
  console.error('Android SDK not found at ' + sdk + '. Set ANDROID_HOME.');
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME: jdk,
  ANDROID_HOME: sdk,
  ANDROID_SDK_ROOT: sdk,
  PATH: `${join(jdk, 'bin')};${join(sdk, 'platform-tools')};${process.env.PATH}`
};

const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const task = variant === 'debug' ? 'assembleDebug' : 'assembleRelease';
console.log(`Building ${variant} APK with JDK ${jdk} ...`);
const res = spawnSync(gradlew, [task, '--console=plain'], { cwd: ANDROID, env, stdio: 'inherit', shell: process.platform === 'win32' });
if (res.status !== 0) {
  console.error(`Gradle ${task} failed (exit ${res.status})`);
  process.exit(res.status || 1);
}

const apkDir = join(ANDROID, 'app', 'build', 'outputs', 'apk', variant);
const apks = existsSync(apkDir) ? readdirSync(apkDir).filter(f => f.endsWith('.apk')) : [];
const apkName = apks.find(f => f === `app-${variant}.apk`) || apks.find(f => !f.includes('unsigned'));
if (!apkName) {
  console.error('No APK found in ' + apkDir + ' (found: ' + apks.join(', ') + ')');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const outDir = join(ROOT, 'dist');
mkdirSync(outDir, { recursive: true });
const outName = `StudySpace-${pkg.version}-${variant}.apk`;
const outFile = join(outDir, outName);
copyFileSync(join(apkDir, apkName), outFile);
copyFileSync(outFile, join(ROOT, '..', outName));
const mb = (statSync(outFile).size / (1024 * 1024)).toFixed(1);
console.log(`\nAPK ready: ${outFile} (${mb} MB)`);
console.log(`Copy for your phone: ${join(ROOT, '..', outName)}`);
