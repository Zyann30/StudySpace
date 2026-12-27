// Renders the Study Space icon + splash sources into ./resources for @capacitor/assets.
// Design: gold open book with a ribbon bookmark and a spark above it, on forest green.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'resources');
await mkdir(OUT, { recursive: true });

const FOREST = '#24402f';
const FOREST_DARK = '#182b20';
const CREAM = '#f5f2ea';
const GOLD = '#c9a86a';
const GOLD_LIGHT = '#e6cf9f';

/* Emblem drawn in a 1024x1024 design space, centred on (512, 512). */
const emblem = (inner = '') => `
  <g>
    <defs>
      <linearGradient id="pageL" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fdfbf6"/><stop offset="1" stop-color="#ebe4d3"/>
      </linearGradient>
      <linearGradient id="pageR" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f7f3e8"/><stop offset="1" stop-color="#e2d9c4"/>
      </linearGradient>
      <linearGradient id="goldG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#e2c489"/><stop offset="1" stop-color="#b08e52"/>
      </linearGradient>
    </defs>
    <!-- halo -->
    <circle cx="512" cy="520" r="318" fill="${GOLD}" opacity="0.10"/>
    <circle cx="512" cy="520" r="318" fill="none" stroke="${GOLD}" stroke-opacity="0.35" stroke-width="7"/>
    <!-- spark above the book -->
    <path d="M512 206 C517 236 528 247 558 252 C528 257 517 268 512 298 C507 268 496 257 466 252 C496 247 507 236 512 206 Z" fill="${GOLD_LIGHT}"/>
    <!-- cover -->
    <path d="M512 752 C430 694 334 678 232 696 L232 352 C334 334 430 350 512 406 Z" fill="url(#goldG)"/>
    <path d="M512 752 C594 694 690 678 792 696 L792 352 C690 334 594 350 512 406 Z" fill="url(#goldG)"/>
    <!-- pages -->
    <path d="M512 724 C436 672 350 658 258 672 L258 374 C350 360 436 374 512 424 Z" fill="url(#pageL)"/>
    <path d="M512 724 C588 672 674 658 766 672 L766 374 C674 360 588 374 512 424 Z" fill="url(#pageR)"/>
    <!-- text lines: left page -->
    <g fill="none" stroke="${FOREST}" stroke-opacity="0.30" stroke-width="13" stroke-linecap="round">
      <path d="M300 450 L460 481"/>
      <path d="M300 508 L460 539"/>
      <path d="M300 566 L460 597"/>
      <path d="M300 624 L420 647"/>
      <!-- right page -->
      <path d="M724 450 L564 481"/>
      <path d="M724 508 L564 539"/>
      <path d="M724 566 L564 597"/>
      <path d="M724 624 L604 647"/>
    </g>
    <!-- bookmark ribbon -->
    <path d="M490 700 L534 700 L534 816 L512 792 L490 816 Z" fill="${GOLD_LIGHT}"/>
    <path d="M490 700 L534 700 L534 714 L490 714 Z" fill="${FOREST}" opacity="0.25"/>
    ${inner}
  </g>`;

/* Scales the emblem about the icon centre. 0.86 keeps every part inside Android's
   66dp adaptive-icon safe circle (radius ~313px of 1024). */
const scaled = (s) => `<g transform="translate(512 512) scale(${s}) translate(-512 -512)">${emblem()}</g>`;

const backgroundInner = `
  <defs>
    <radialGradient id="bg" cx="28%" cy="18%" r="105%">
      <stop offset="0" stop-color="#3a6350"/>
      <stop offset="0.55" stop-color="${FOREST}"/>
      <stop offset="1" stop-color="${FOREST_DARK}"/>
    </radialGradient>
    <pattern id="rule" width="1024" height="64" patternUnits="userSpaceOnUse">
      <rect width="1024" height="2" y="63" fill="${CREAM}" opacity="0.05"/>
    </pattern>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#rule)"/>
  <circle cx="512" cy="512" r="392" fill="none" stroke="${GOLD}" stroke-opacity="0.16" stroke-width="26"/>`;

const svg1024 = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${inner}</svg>`;

const backgroundSvg = svg1024(backgroundInner);
const foregroundSvg = svg1024(scaled(0.86));
const iconOnlySvg = svg1024(backgroundInner + scaled(0.86));

const splash = (bg, accent) => `
<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732">
  <defs>
    <radialGradient id="sb" cx="50%" cy="42%" r="70%">
      <stop offset="0" stop-color="${accent}"/>
      <stop offset="0.6" stop-color="${bg}"/>
      <stop offset="1" stop-color="${bg === FOREST ? FOREST_DARK : '#030504'}"/>
    </radialGradient>
  </defs>
  <rect width="2732" height="2732" fill="url(#sb)"/>
  <g transform="translate(1366 1366) scale(1.08) translate(-512 -512)">
    <circle cx="512" cy="520" r="356" fill="none" stroke="${GOLD}" stroke-opacity="0.22" stroke-width="4"/>
    ${emblem()}
  </g>
  <rect x="1246" y="1870" width="240" height="6" rx="3" fill="${GOLD}" opacity="0.75"/>
</svg>`;

const render = (name, svg, size) =>
  sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(join(OUT, name)).then(info => console.log(`${name}: ${info.width}x${info.height}, ${(info.size / 1024).toFixed(0)} KB`));

await render('icon-background.png', backgroundSvg, 1024);
await render('icon-foreground.png', foregroundSvg, 1024);
await render('icon-only.png', iconOnlySvg, 1024);
await render('splash.png', splash(FOREST, '#2f5240'), 2732);
await render('splash-dark.png', splash('#070b09', '#10201a'), 2732);
console.log('resources/ ready');
