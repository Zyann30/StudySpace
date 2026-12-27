// Builds the iOS .ipa. iOS apps can only be compiled with Xcode on macOS, so this
// script must run on a Mac (or a macOS CI runner such as GitHub Actions).
// Usage:
//   node scripts/build-ipa.mjs            unsigned .ipa (default) - re-sign on the device
//                                         with a free Apple ID via AltStore / SideStore / Sideloadly
//   node scripts/build-ipa.mjs signed     signed .ipa - needs TEAM_ID env (your 10-char
//                                         Apple Developer team ID, from developer.apple.com)
// Output: dist/StudySpace-<version>-unsigned.ipa | dist/StudySpace-<version>-signed.ipa
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mode = (process.argv[2] || 'unsigned').toLowerCase() === 'signed' ? 'signed' : 'unsigned';

function run(cmd, args, opts = {}) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
  if (res.status !== 0) {
    console.error(`\nFailed: ${cmd} exited with ${res.status}`);
    process.exit(res.status || 1);
  }
  return res;
}

if (process.platform !== 'darwin') {
  console.error(`An .ipa can only be built on macOS (Xcode is required to compile/sign iOS apps).

You are on ${process.platform}. Options:
  1. Copy this folder to a Mac, install Xcode, then run:  npm install && npm run build:ipa
  2. Push to GitHub and build on a free macOS GitHub Actions runner (no Mac needed).
  3. Open ios/App/App.xcodeproj in Xcode on a Mac and use Product > Archive.

The ios/ project and the web bundle are ready - only the compile step needs macOS.`);
  process.exit(1);
}

const xcodebuild = spawnSync('xcodebuild', ['-version'], { encoding: 'utf8' });
if (xcodebuild.status !== 0) {
  console.error('Xcode not found. Install Xcode from the App Store, then re-run.');
  process.exit(1);
}
console.log(xcodebuild.stdout.split('\n')[0]);

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const dist = join(ROOT, 'dist');
mkdirSync(dist, { recursive: true });

// 1. Fresh web bundle + native sync (creates the SPM symlinks Package.swift needs).
run('node', ['scripts/build-web.mjs']);
run('npx', ['cap', 'sync', 'ios']);

const project = join('ios', 'App', 'App.xcodeproj');
const derived = join('build', 'ios-derived');

if (mode === 'unsigned') {
  // 2a. Compile without a signing identity, then zip Payload/*.app into an .ipa.
  //     Sideload tools (AltStore/SideStore/Sideloadly) sign it with your Apple ID on install.
  rmSync(join(ROOT, derived), { recursive: true, force: true });
  run('xcodebuild', [
    '-project', project, '-scheme', 'App', '-configuration', 'Release',
    '-sdk', 'iphoneos', '-destination', 'generic/platform=iOS',
    '-derivedDataPath', derived,
    'CODE_SIGNING_ALLOWED=NO', 'build'
  ]);
  const products = join(ROOT, derived, 'Build', 'Products', 'Release-iphoneos');
  const app = (readdirSync(products, { withFileTypes: true })
    .find(e => e.isDirectory() && e.name.endsWith('.app')) || {}).name;
  if (!app) { console.error('No .app produced in ' + products); process.exit(1); }

  const stage = join(ROOT, 'build', 'ipa-stage');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(join(stage, 'Payload'), { recursive: true });
  run('cp', ['-R', join(products, app), join(stage, 'Payload')]);
  const outName = `StudySpace-${pkg.version}-unsigned.ipa`;
  run('zip', ['-qry', join(dist, outName), 'Payload'], { cwd: stage });
  const mb = (statSync(join(dist, outName)).size / (1024 * 1024)).toFixed(1);
  console.log(`\nUnsigned IPA ready: ${join(dist, outName)} (${mb} MB)`);
  console.log('Install it with AltStore, SideStore or Sideloadly (signs with your free Apple ID; re-sign weekly).');
} else {
  // 2b. Archive + export with your Apple Developer team.
  const teamId = process.env.TEAM_ID || process.env.APPLE_TEAM_ID;
  if (!teamId) {
    console.error('Signed build needs your Apple team ID:  TEAM_ID=XXXXXXXXXX npm run build:ipa signed');
    console.error('(Find it at developer.apple.com -> Membership. Paid Apple Developer Program recommended for distribution.)');
    process.exit(1);
  }
  const archivePath = join(ROOT, 'build', 'StudySpace.xcarchive');
  rmSync(archivePath, { recursive: true, force: true });
  run('xcodebuild', [
    '-project', project, '-scheme', 'App', '-configuration', 'Release',
    '-sdk', 'iphoneos', '-destination', 'generic/platform=iOS',
    '-archivePath', archivePath, `DEVELOPMENT_TEAM=${teamId}`, 'archive'
  ]);
  const exportDir = join(ROOT, 'build', 'ipa-export');
  rmSync(exportDir, { recursive: true, force: true });
  const plist = join(ROOT, 'build', 'ExportOptions.plist');
  writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>development</string>
	<key>teamID</key>
	<string>${teamId}</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>stripSwiftSymbols</key>
	<true/>
</dict>
</plist>
`);
  run('xcodebuild', ['-exportArchive', '-archivePath', archivePath, '-exportPath', exportDir, '-exportOptionsPlist', plist]);
  const ipa = readdirSync(exportDir).find(f => f.endsWith('.ipa'));
  if (!ipa) { console.error('No .ipa in export folder ' + exportDir); process.exit(1); }
  const outName = `StudySpace-${pkg.version}-signed.ipa`;
  copyFileSync(join(exportDir, ipa), join(dist, outName));
  copyFileSync(join(dist, outName), join(ROOT, '..', outName));
  const mb = (statSync(join(dist, outName)).size / (1024 * 1024)).toFixed(1);
  console.log(`\nSigned IPA ready: ${join(dist, outName)} (${mb} MB)`);
  console.log('Install via Xcode Devices window, TestFlight, or Apple Configurator (method=development needs registered devices).');
}
