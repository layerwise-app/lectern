// Makes every icon from design/logo.svg: node scripts/build-icons.mjs [--png-only]
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import sharp from 'sharp';

const svg = readFileSync(new URL('../design/logo.svg', import.meta.url));
const at = (p) => new URL(`../${p}`, import.meta.url).pathname;
const png = (size) => sharp(svg, { density: 72 * (size / 64) * 2 }).resize(size, size).png().toBuffer();

writeFileSync(at('design/logo.png'), await png(1024));
if (process.argv.includes('--png-only')) process.exit();
copyFileSync(at('design/logo.svg'), at('public/logo.svg'));
copyFileSync(at('design/logo.png'), at('public/logo.png'));
for (const [name, size] of [['android-chrome-512x512', 512], ['android-chrome-192x192', 192], ['apple-touch-icon', 180], ['favicon-32x32', 32], ['favicon', 32], ['favicon-16x16', 16]]) writeFileSync(at(`public/${name}.png`), await png(size));

// An .ico file is a small index followed by PNG files.
const sizes = [16, 32, 48];
const files = await Promise.all(sizes.map(png));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
files.forEach((f, i) => {
  const e = 6 + 16 * i;
  head[e] = head[e + 1] = sizes[i];
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(f.length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += f.length;
});
writeFileSync(at('public/favicon.ico'), Buffer.concat([head, ...files]));
