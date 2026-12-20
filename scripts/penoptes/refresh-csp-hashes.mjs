#!/usr/bin/env node
// Replaces CSP script-src hashes of inline scripts that changed since a git
// revision (default: the commit before the Penoptes rebrand) with their new
// hashes, in vercel.json and every docker/nginx*.conf.
//   node scripts/penoptes/refresh-csp-hashes.mjs [base-rev]

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = process.argv[2] ?? 'f725ce687';
const FILES = [
  'index.html', 'settings.html', 'live-channels.html', 'mcp-grant.html',
  'desktop-sign-in.html', 'verify.html', 'public/offline.html',
];

const TRUSTED_NONCE = /\bnonce=["']wm-static-bootstrap["']/;
const inlineHashes = (html) => [...html.matchAll(/<script\b(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter((m) => !TRUSTED_NONCE.test(m[1]))
  .map((m) => m[2])
  .filter((body) => body.trim().length > 0)
  .map((body) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`);

const swaps = new Map();
for (const file of FILES) {
  if (!existsSync(join(ROOT, file))) continue;
  let before;
  try { before = execFileSync('git', ['show', `${BASE}:${file}`], { cwd: ROOT, encoding: 'utf8' }); } catch { continue; }
  const oldHashes = inlineHashes(before);
  const newHashes = inlineHashes(readFileSync(join(ROOT, file), 'utf8'));
  if (oldHashes.length !== newHashes.length) {
    console.warn(`${file}: inline script count changed (${oldHashes.length} -> ${newHashes.length}); review by hand`);
    continue;
  }
  oldHashes.forEach((h, i) => { if (h !== newHashes[i]) swaps.set(h, newHashes[i]); });
}

const targets = ['vercel.json', ...readdirSync(join(ROOT, 'docker')).filter((f) => /^nginx.*\.conf$/.test(f)).map((f) => `docker/${f}`)];
let edits = 0;
for (const rel of targets) {
  const abs = join(ROOT, rel);
  let text = readFileSync(abs, 'utf8');
  const original = text;
  for (const [from, to] of swaps) text = text.split(from).join(to);
  if (text !== original) { writeFileSync(abs, text); edits++; }
}
console.log(`${swaps.size} changed inline-script hash(es); updated ${edits} file(s)`);
