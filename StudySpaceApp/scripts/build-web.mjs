// Builds the offline web bundle in ./www from the source ../index.html.
//  - strips the site-builder's injected SDK/telemetry scripts
//  - swaps remote Google Fonts + Pexels images for the local copies in ./assets
//  - injects the native bridge scripts (Capacitor core + assets/native.js)
//  - fails if any http(s) reference survives, so the APK stays 100% offline
import { mkdir, readFile, writeFile, cp, rm, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, '..', 'index.html');
const WWW = join(ROOT, 'www');

const fail = msg => { console.error('build-web: ' + msg); process.exit(1); };

let html = await readFile(SRC, 'utf8');
const originalLength = html.length;

// 1. Builder-injected SDK: __codeletBootstrap__ blob, /_sdk/*.js scripts (data/editing/resizing/telemetry).
html = html.replace(/<script>window\["__codeletBootstrap__"\][\s\S]*?<\/script>/g, '');
html = html.replace(/[ \t]*<script[^>]*\bsrc="\/_sdk\/[^"]*"[^>]*>\s*<\/script>\r?\n?/g, '');

// 2. Fonts: local stylesheet instead of Google Fonts.
html = html.replace(/[ \t]*<link[^>]*href="https:\/\/fonts\.googleapis\.com[^"]*"[^>]*>\r?\n?/g, '');
html = html.replace(/[ \t]*<link[^>]*rel="preconnect"[^>]*>\r?\n?/g, '');
const fontLink = '<link href="assets/fonts/fonts.css" rel="stylesheet">\n';
if (!html.includes('</head>')) fail('no </head> in source');
html = html.replace(/<\/head>/, `  ${fontLink}</head>`);

// 3. Background photos: local copies.
const IMAGE_SWAPS = [
  ['https://images.pexels.com/photos/16026769/pexels-photo-16026769.jpeg', 'assets/img/hero.jpg'],
  ['https://images.pexels.com/photos/20903223/pexels-photo-20903223.jpeg', 'assets/img/keep.jpg']
];
for (const [remote, local] of IMAGE_SWAPS) {
  if (!html.includes(remote)) fail('expected image URL not found in source: ' + remote);
  html = html.split(remote).join(local);
}

// 4. Native bridge: Capacitor core runtime + our bridge, loaded before the app script.
const nativeTags = '  <script src="assets/capacitor.js"></script>\n  <script src="assets/native.js"></script>\n';
const appScript = html.lastIndexOf('<script>');
if (appScript < 0) fail('could not find the inline app <script>');
html = html.slice(0, appScript) + nativeTags + html.slice(appScript);

// 5. Offline guarantee: nothing may point at the network any more.
const leftover = [...html.matchAll(/https?:\/\/[^\s"'`)<>]+/g)].map(m => m[0]).filter(u => !u.startsWith('http://www.w3.org/'));
if (leftover.length) fail('external URLs still present:\n  ' + [...new Set(leftover)].join('\n  '));

// 6. Write www/
await rm(WWW, { recursive: true, force: true });
await mkdir(join(WWW, 'assets'), { recursive: true });
await writeFile(join(WWW, 'index.html'), html);
await cp(join(ROOT, 'assets', 'fonts'), join(WWW, 'assets', 'fonts'), { recursive: true });
await cp(join(ROOT, 'assets', 'img'), join(WWW, 'assets', 'img'), { recursive: true });
await cp(join(ROOT, 'assets', 'native.js'), join(WWW, 'assets', 'native.js'));
await cp(join(ROOT, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js'), join(WWW, 'assets', 'capacitor.js'));

// 7. Sanity checks
for (const f of ['assets/native.js', 'assets/capacitor.js', 'assets/fonts/fonts.css', 'assets/img/hero.jpg', 'assets/img/keep.jpg']) {
  try { await access(join(WWW, f)); } catch { fail('missing output file: ' + f); }
}
const removed = originalLength - (await readFile(SRC, 'utf8')).length;
console.log(`build-web: www/index.html written (${(html.length / 1024).toFixed(1)} KB, stripped builder SDK), assets copied, 0 external URLs`);
