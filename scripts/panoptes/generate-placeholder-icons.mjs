#!/usr/bin/env node
// Writes neutral "P" monogram icons over every favicon/PWA/OG asset path the
// app references. File names are kept so no reference needs to change.
//   node scripts/panoptes/generate-placeholder-icons.mjs

import { readdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FAVICO = join(ROOT, 'public/favico');

const ACCENTS = {
  '': '#14b8a6',
  tech: '#0891b2',
  finance: '#059669',
  commodity: '#b45309',
  happy: '#f59e0b',
  energy: '#eab308',
};

function iconSvg(size, accent, { maskable = false } = {}) {
  const radius = maskable ? 0 : Math.round(size * 0.18);
  const fontSize = Math.round(size * (maskable ? 0.5 : 0.62));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="#0a0f0a"/>
  <rect x="${size * 0.06}" y="${size * 0.06}" width="${size * 0.88}" height="${size * 0.88}" rx="${Math.max(0, radius - size * 0.04)}" fill="none" stroke="${accent}" stroke-width="${Math.max(1, size * 0.035)}"/>
  <text x="50%" y="50%" dy="0.35em" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${fontSize}" fill="${accent}">P</text>
</svg>`;
}

function ogSvg(accent, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#0a0f0a"/>
  <rect x="40" y="40" width="1120" height="550" rx="24" fill="none" stroke="${accent}" stroke-width="4"/>
  <text x="600" y="330" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="120" letter-spacing="12" fill="${accent}">PANOPTES</text>
  <text x="600" y="410" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="36" fill="#9ca3af">${label}</text>
</svg>`;
}

const png = (svg) => sharp(Buffer.from(svg)).png().toBuffer();

// ICO container holding PNG frames (supported by every current browser).
function ico(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  const entries = [];
  let offset = 6 + frames.length * 16;
  for (const { size, data } of frames) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...frames.map((f) => f.data)]);
}

function sizeFor(name) {
  if (name === 'apple-touch-icon.png') return 180;
  const m = name.match(/(\d+)(?:x\d+)?\.png$/);
  return m ? Number(m[1]) : null;
}

let written = 0;
for (const [variant, accent] of Object.entries(ACCENTS)) {
  const dir = variant ? join(FAVICO, variant) : FAVICO;
  if (!existsSync(dir)) continue;
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (name === 'og-image.png') {
      writeFileSync(file, await png(ogSvg(accent, variant ? `${variant[0].toUpperCase()}${variant.slice(1)} edition` : 'Global intelligence dashboard')));
    } else if (name === 'favicon.ico') {
      const frames = [];
      for (const size of [16, 32, 48]) frames.push({ size, data: await png(iconSvg(size, accent)) });
      writeFileSync(file, ico(frames));
    } else if (name.endsWith('.png')) {
      const size = sizeFor(name);
      if (!size) continue;
      writeFileSync(file, await png(iconSvg(size, accent, { maskable: name.includes('maskable') })));
    } else {
      continue;
    }
    written++;
  }
}
const rootIco = join(ROOT, 'public/favicon.ico');
if (existsSync(rootIco)) {
  const frames = [];
  for (const size of [16, 32, 48]) frames.push({ size, data: await png(iconSvg(size, ACCENTS[''])) });
  writeFileSync(rootIco, ico(frames));
  written++;
}
console.log(`wrote ${written} placeholder icons`);
