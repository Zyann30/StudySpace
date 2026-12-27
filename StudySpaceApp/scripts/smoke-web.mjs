// Browser smoke test for the built www/ bundle (run after `npm run build:web`).
// Serves www/ on localhost, drives it with the system Edge/Chrome via playwright-core, and checks:
//  - zero external network requests, no console/page errors
//  - self-hosted fonts + local background images load
//  - native hooks fire with the right payloads (start/pause/reset/end, view change, theme change)
//  - layout screenshots at phone and tablet sizes -> dist/screens/
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WWW = join(ROOT, 'www');
const SHOTS = join(ROOT, 'dist', 'screens');
mkdirSync(SHOTS, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (urlPath === '/favicon.ico') { res.writeHead(204); res.end(); return; } // browsers ask for this; WebView does not
  const file = normalize(join(WWW, urlPath === '/' ? 'index.html' : urlPath));
  if (!file.startsWith(WWW) || !existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await chromium.launch(existsSync(edge) ? { executablePath: edge, headless: true } : { channel: 'msedge', headless: true });

const failures = [];
const check = (cond, msg) => { if (!cond) { failures.push(msg); console.log('  FAIL ' + msg); } else console.log('  ok   ' + msg); };

const external = [];
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('request', r => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });

await page.goto(base, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);

console.log('\n[fonts & images]');
const fontInfo = await page.evaluate(async () => {
  await Promise.all([
    document.fonts.load('500 40px "Cormorant Garamond"'),
    document.fonts.load('600 24px "Cormorant Garamond"'),
    document.fonts.load('italic 500 20px "Cormorant Garamond"'),
    document.fonts.load('400 16px "DM Sans"'),
    document.fonts.load('700 16px "DM Sans"')
  ]);
  return {
  dm: document.fonts.check('400 16px "DM Sans"') && document.fonts.check('700 16px "DM Sans"'),
  cg: document.fonts.check('500 40px "Cormorant Garamond"') && document.fonts.check('600 24px "Cormorant Garamond"'),
  loaded: [...document.fonts].filter(f => f.status === 'loaded').length,
  heroBg: getComputedStyle(document.querySelector('.hero')).backgroundImage,
  keepBg: getComputedStyle(document.querySelector('.keep')).backgroundImage,
  imgs: [...document.querySelectorAll('img')].map(i => ({ src: i.src, ok: i.complete && i.naturalWidth > 0 }))
};
});
check(fontInfo.dm, 'DM Sans loaded from local files');
check(fontInfo.cg, 'Cormorant Garamond loaded from local files');
check(fontInfo.heroBg.includes('assets/img/hero.jpg'), 'hero background is local');
check(fontInfo.keepBg.includes('assets/img/keep.jpg'), 'keep-going background is local');
check(fontInfo.imgs.every(i => i.ok), 'all <img> loaded');

console.log('\n[native hooks]');
await page.evaluate(() => {
  window.__calls = { timers: [], views: [], themes: [] };
  window.StudyNative = {
    timers: s => window.__calls.timers.push(JSON.parse(JSON.stringify(s))),
    viewChanged: v => window.__calls.views.push(v),
    themeChanged: d => window.__calls.themes.push(!!d)
  };
});
const calls = () => page.evaluate(() => window.__calls);
const click = sel => page.evaluate(s => document.querySelector(s).click(), sel);

await click('#pm-go');
let c = await calls();
let last = c.timers.at(-1);
check(last && last.pomodoro === true && last.mode === 'pomo' && last.endAt > Date.now() + 24 * 60000 && last.endAt <= Date.now() + 25 * 60000, 'Pomodoro start -> pomodoro=true with 25 min endAt');

await click('#pm-go');
c = await calls();
check(c.timers.at(-1).pomodoro === false, 'Pomodoro pause -> pomodoro=false');

await click('#pm-go');
await click('#pm-reset');
c = await calls();
check(c.timers.at(-1).pomodoro === false && c.timers.at(-1).ended === false, 'Pomodoro reset -> pomodoro=false, ended=false');

await click('#sw-go');
c = await calls();
check(c.timers.at(-1).stopwatch === true && c.timers.at(-1).pomodoro === false, 'Stopwatch start -> stopwatch=true');
await click('#sw-reset');
c = await calls();
check(c.timers.at(-1).stopwatch === false, 'Stopwatch reset -> stopwatch=false');

// natural finish of a focus round
await page.evaluate(() => pmFinished());
c = await calls();
last = c.timers.at(-1);
check(last.pomodoro === false && last.ended === true && last.mode === 'pomo', 'Pomodoro finish -> ended=true (notification left to fire)');

// switching mode
await click('.seg button[data-mode="short"]');
c = await calls();
check(c.timers.at(-1).mode === 'short' && c.timers.at(-1).pomodoro === false, 'Mode switch -> short, ended=false');

// views
await page.evaluate(() => show('explore'));
await page.evaluate(() => show('home'));
c = await calls();
check(c.views.at(-2) === 'explore' && c.views.at(-1) === 'home', 'viewChanged fires on navigation');

// theme
await page.evaluate(() => { state.settings.mode = 'dark'; applyTheme(); });
await page.evaluate(() => { state.settings.mode = 'light'; applyTheme(); });
c = await calls();
check(c.themes.at(-2) === true && c.themes.at(-1) === false, 'themeChanged fires for dark and light');

console.log('\n[bible verses]');
const verseInfo = await page.evaluate(() => ({
  count: VERSES.length,
  idx: state.verseIdx,
  every: VERSE_EVERY,
  text: document.querySelector('#verse-text').textContent,
  ref: document.querySelector('#verse-ref').textContent,
  homeText: document.querySelector('#quote-text').textContent,
  homeRef: document.querySelector('#quote-ref').textContent,
  barAnim: getComputedStyle(document.querySelector('#verse-bar')).animationDuration,
  allValid: VERSES.every(v => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && v[0].length > 12 && /^\d?\s?[A-Za-z]+ \d+:\d+(-\d+)?$/.test(v[1])),
  uniqueRefs: new Set(VERSES.map(v => v[1])).size
}));
check(verseInfo.count >= 100, `at least 100 verses bundled (${verseInfo.count})`);
check(verseInfo.allValid && verseInfo.uniqueRefs === verseInfo.count, 'every verse has text + a unique reference');
check(verseInfo.every === 180000 && verseInfo.barAnim === '180s', 'auto-change is set to 3 minutes (180 s bar)');
check(verseInfo.text.startsWith('“') && verseInfo.text.endsWith('”') && verseInfo.ref.startsWith('— '), 'Explore card shows a formatted verse');
check(verseInfo.homeText === verseInfo.text && verseInfo.homeRef === verseInfo.ref, 'Home quote shows the same verse');

await click('#verse-next');
await page.waitForTimeout(750);
const afterNext = await page.evaluate(() => ({
  idx: state.verseIdx,
  text: document.querySelector('#verse-text').textContent,
  ref: document.querySelector('#verse-ref').textContent,
  homeText: document.querySelector('#quote-text').textContent,
  opacity: getComputedStyle(document.querySelector('#verse-body')).opacity
}));
check(afterNext.idx === (verseInfo.idx + 1) % verseInfo.count && afterNext.text !== verseInfo.text && afterNext.homeText === afterNext.text, '"Another verse" advances both Explore and Home');
check(Number(afterNext.opacity) === 1, 'verse is fully visible again after the slide animation');
const savedIdx = await page.evaluate(() => JSON.parse(localStorage.getItem(KEY)).verseIdx);
check(savedIdx === afterNext.idx, 'verse index is remembered in localStorage');

// auto-advance: fresh page with a controlled clock, jump 3 minutes ahead
const cpage = await ctx.newPage();
await cpage.clock.install();
await cpage.goto(base, { waitUntil: 'load' });
const autoBefore = await cpage.evaluate(() => ({ idx: state.verseIdx, text: document.querySelector('#verse-text').textContent, ref: document.querySelector('#verse-ref').textContent }));
await cpage.clock.fastForward(180800);
await cpage.clock.runFor(500); // let the 175 ms slide-swap timeout finish
const autoAfter = await cpage.evaluate(() => ({ idx: state.verseIdx, text: document.querySelector('#verse-text').textContent, ref: document.querySelector('#verse-ref').textContent, homeText: document.querySelector('#quote-text').textContent }));
check(autoAfter.idx === (autoBefore.idx + 1) % verseInfo.count && autoAfter.text !== autoBefore.text && autoAfter.ref !== autoBefore.ref, `verse auto-changes after 3 minutes (${autoBefore.ref} -> ${autoAfter.ref})`);
check(autoAfter.homeText === autoAfter.text, 'Home quote follows the auto-change too');
await cpage.close();

console.log('\n[overlay sanity at phone size]');
await page.evaluate(() => { state.settings.mode = 'light'; applyTheme(); show('home'); });
await page.screenshot({ path: join(SHOTS, 'phone-home.png'), fullPage: false });
const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
check(overflow.sw <= overflow.cw + 1, `no horizontal overflow on phone (${overflow.sw} <= ${overflow.cw})`);
await page.evaluate(() => show('explore'));
await page.screenshot({ path: join(SHOTS, 'phone-explore.png') });
await page.evaluate(() => document.querySelector('#verse-card').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(250);
await page.screenshot({ path: join(SHOTS, 'phone-verse.png') });
await page.evaluate(() => show('settings'));
await page.screenshot({ path: join(SHOTS, 'phone-settings.png') });
await page.evaluate(() => show('checklist'));
await page.screenshot({ path: join(SHOTS, 'phone-checklist.png') });

console.log('\n[tablet size]');
const tab = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1.5, hasTouch: true });
const tpage = await tab.newPage();
tpage.on('request', r => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:')) external.push(u); });
tpage.on('pageerror', e => errors.push(String(e)));
await tpage.goto(base, { waitUntil: 'load' });
await tpage.evaluate(() => document.fonts.ready);
await tpage.waitForTimeout(300);
const tabLayout = await tpage.evaluate(() => {
  const side = document.querySelector('.side').getBoundingClientRect();
  const main = document.querySelector('.main').getBoundingClientRect();
  return { sideW: side.width, sideH: side.height, mainX: main.x, cols: getComputedStyle(document.querySelector('.app')).gridTemplateColumns };
});
check(tabLayout.sideW >= 200 && tabLayout.mainX >= 200, `tablet shows sidebar layout (side ${tabLayout.sideW}px, main x ${tabLayout.mainX}px)`);
await tpage.screenshot({ path: join(SHOTS, 'tablet-home.png') });
await tpage.evaluate(() => show('analytics'));
await tpage.screenshot({ path: join(SHOTS, 'tablet-analytics.png') });

console.log('\n[offline / errors]');
check(external.length === 0, 'no external network requests' + (external.length ? ': ' + external.join(', ') : ''));
check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));

await browser.close();
server.close();
console.log(failures.length ? `\nSMOKE TEST FAILED (${failures.length})` : '\nSMOKE TEST PASSED');
process.exit(failures.length ? 1 : 0);
