// Builds every icon and graphic from the sources in scripts/brand and
// web/public/brand. See BRAND.md.
//
//   pnpm brand:render
//
// Needs Google Chrome. The .icns file also needs iconutil, so it is rebuilt
// only on macOS.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const brand = resolve(root, 'scripts/brand');
const icons = resolve(root, 'src-tauri/icons');
const web = resolve(root, 'web/public');
const assets = resolve(root, 'web/src/assets');

// Up to this size the photographic icon blurs, so the drawn mark replaces it.
const DRAWN_UP_TO = 32;
const WINDOWS_TILES = [30, 44, 71, 89, 107, 142, 150, 284, 310];
const ICO_SIZES = [16, 24, 32, 48, 64, 256];
// macOS puts a gray plate behind any 16 or 32 pixel image in an .icns file, so
// those are left out. It scales a larger image down cleanly instead.
const ICNS = [
  ['icon_32x32@2x', 64], ['icon_128x128', 128], ['icon_128x128@2x', 256], ['icon_256x256', 256],
  ['icon_256x256@2x', 512], ['icon_512x512', 512], ['icon_512x512@2x', 1024],
];

const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });

/** Render one page of scripts/brand to a PNG buffer, or to a JPEG at a given quality. */
async function render(page, { width, height = width, query = {}, transparent = false, quality }) {
  const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const failures = [];
  tab.on('requestfailed', (request) => failures.push(request.url()));
  const url = pathToFileURL(resolve(brand, page));
  url.search = new URLSearchParams(query).toString();
  await tab.goto(url.href, { waitUntil: 'load' });
  await tab.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (image) => image.decode()));
  });
  const image = await tab.screenshot(quality ? { type: 'jpeg', quality } : { omitBackground: transparent });
  await tab.close();
  if (failures.length) throw new Error(`${page} could not load ${failures.join(', ')}`);
  return image;
}

/**
 * One icon. `mac` leaves the margin and shadow of Apple's icon grid, `tile`
 * fills the square with rounded corners, and `full` has no corners at all.
 */
function icon(size, shape) {
  const art = size <= DRAWN_UP_TO ? 'mark' : 'photo';
  return render('icon.html', { width: size, query: { shape, art }, transparent: shape !== 'full' });
}

/** An .ico file that holds PNG images, which Windows has read since Vista. */
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    header.writeUInt8(size % 256, entry);
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

/** The installer background holds two pixels per point, which Finder reads from its density. */
async function installerBackground() {
  const jpeg = await render('installer.html', { width: 1320, height: 880, quality: 90 });
  if (jpeg.toString('latin1', 6, 10) !== 'JFIF') throw new Error('The installer background has no JFIF header');
  jpeg.writeUInt8(1, 13);
  jpeg.writeUInt16BE(144, 14);
  jpeg.writeUInt16BE(144, 16);
  return jpeg;
}

/** A smaller WebP copy of an image, for the web pages. */
async function webp(contents, type, width, quality) {
  const tab = await browser.newPage();
  const source = `data:image/${type};base64,${(await contents).toString('base64')}`;
  const url = await tab.evaluate(async ([src, targetWidth, targetQuality]) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = Math.round(image.height * targetWidth / image.width);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', targetQuality);
  }, [source, width, quality]);
  await tab.close();
  return Buffer.from(url.split(',')[1], 'base64');
}

async function write(path, contents) {
  await mkdir(dirname(path), { recursive: true });
  writeFileSync(path, await contents);
  console.log(`Rendered ${path.slice(root.length + 1)}`);
}

async function writeIcns() {
  if (process.platform !== 'darwin') {
    console.warn('Skipped icon.icns: iconutil is only on macOS.');
    return;
  }
  const work = mkdtempSync(join(tmpdir(), 'graph-studio-icon-'));
  const iconset = join(work, 'icon.iconset');
  await mkdir(iconset);
  await Promise.all(ICNS.map(async ([name, size]) => writeFileSync(join(iconset, `${name}.png`), await icon(size, 'mac'))));
  execFileSync('iconutil', ['--convert', 'icns', '--output', join(work, 'icon.icns'), iconset]);
  await write(join(icons, 'icon.icns'), readFileSync(join(work, 'icon.icns')));
  rmSync(work, { recursive: true });
}

async function writeIco() {
  const images = await Promise.all(ICO_SIZES.map(async (size) => ({ size, png: await icon(size, 'tile') })));
  await write(join(icons, 'icon.ico'), ico(images));
}

try {
  await Promise.all([
    write(join(icons, 'app-icon-source.png'), icon(1024, 'mac')),
    write(join(icons, '32x32.png'), icon(32, 'tile')),
    write(join(icons, '64x64.png'), icon(64, 'tile')),
    write(join(icons, '128x128.png'), icon(128, 'tile')),
    write(join(icons, '128x128@2x.png'), icon(256, 'tile')),
    write(join(icons, 'icon.png'), icon(512, 'tile')),
    write(join(icons, 'StoreLogo.png'), icon(50, 'tile')),
    ...WINDOWS_TILES.map((size) => write(join(icons, `Square${size}x${size}Logo.png`), icon(size, 'tile'))),
    write(join(web, 'apple-touch-icon.png'), icon(180, 'full')),
    writeIcns(),
    writeIco(),
    write(join(web, 'graph-studio-og.jpg'), render('graph-studio-og.html', { width: 1200, height: 630, quality: 88 })),
    write(join(root, 'src-tauri/installer/background.jpg'), installerBackground()),
    write(join(assets, 'app-icon.webp'), webp(icon(512, 'tile'), 'png', 256, 0.9)),
    write(join(assets, 'counter.webp'), webp(readFileSync(join(brand, 'counter.webp')), 'webp', 1600, 0.82)),
    write(join(assets, 'cable-line.webp'), webp(readFileSync(join(brand, 'cable-line.webp')), 'webp', 1680, 0.82)),
  ]);
} finally {
  await browser.close();
}
