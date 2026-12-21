#!/usr/bin/env node
// Rebrands user-visible World Monitor text, domains and links to Panoptes.
//
//   node scripts/panoptes/rebrand.mjs            # apply
//   node scripts/panoptes/rebrand.mjs --dry-run  # report counts only
//
// Domain mapping: the upstream app host (www.) becomes APP_HOST; the apex and
// every other subdomain (api., tech., clerk., mail., ...) keep their label
// under APEX. The apex itself is reserved for the separate marketing site.
//
// Internal identifiers (X-WorldMonitor-* headers, WORLDMONITOR_* env vars,
// worldmonitor-* storage keys, the server/worldmonitor/ tree, proto packages)
// are deliberately left alone: renaming them breaks stored client state and
// the API contract without changing anything a user sees.
//
// Text between <!-- keep-upstream --> and <!-- /keep-upstream --> is never
// rewritten; AGPL attribution lives there.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const APEX = 'panoptes.space';
const APP_HOST = `app.${APEX}`;
// Hosts already rewritten by earlier runs of this script.
const SOURCE_DOMAINS = ['worldmonitor.app', 'panoptes.example'];

const dryRun = process.argv.includes('--dry-run');

const INCLUDE = ['.'];
const EXCLUDE_GLOBS = [
  '!.git/**', '!**/node_modules/**', '!**/dist/**', '!**/target/**', '!**/*.lock',
  '!**/package-lock.json', '!scripts/panoptes/**', '!LICENSE', '!TRADEMARK.md',
  '!PANOPTES_PLAN.md', '!**/*.{png,jpg,jpeg,gif,webp,ico,icns,woff,woff2,ttf,pmtiles,pbf,gz,br,zip,wasm,pdf}',
];

const LOCALE_PATH = /(^|\/)locales\//;
const ESC = '((?:\\\\)*)';
const withEsc = (host, esc) => host.replace(/\./g, `${esc}.`);
const translateForm = (host) => host.replace(/-/g, '--').replace(/\./g, '-');

function domainRules(source) {
  const [label, tld] = source.split('.');
  return [
    [new RegExp(`www${ESC}\\.${label}${ESC}\\.${tld}`, 'g'), (_m, e1, e2) => withEsc(APP_HOST, e1 || e2 || '')],
    [new RegExp(`${label}${ESC}\\.${tld}`, 'g'), (_m, esc) => withEsc(APEX, esc)],
    [new RegExp(`www-${label}-${tld}(?=${ESC}\\.translate)`, 'g'), translateForm(APP_HOST)],
    [new RegExp(`${label}-${tld}(?=${ESC}\\.translate)`, 'g'), translateForm(APEX)],
  ];
}

const brandRules = [
  ...SOURCE_DOMAINS.flatMap(domainRules),
  [/WWW\.WORLDMONITOR\.APP/g, APP_HOST.toUpperCase()],
  [/WORLDMONITOR\.APP/g, APEX.toUpperCase()],
  [/(raw\.githubusercontent\.com|github\.com)\/koala73\/worldmonitor/g, '$1/Eneja/panoptes'],
  [/github\\\.com\\\/koala73\\\/worldmonitor/g, 'github\\.com\\/Eneja\\/panoptes'],
  // Brand matchers written as regex source.
  [/world\\s\*monitor/g, 'panoptes'],
  [/wm\\s\+analyst/g, 'panoptes\\s+analyst'],
  [/World \?Monitor/g, 'Panoptes'],
  [/(?<=[/^])WorldMonitor(?= )/g, 'Panoptes'],
  [/ghcr\.io\/koala73\/worldmonitor-/g, 'ghcr.io/eneja/panoptes-'],
  [/WORLD MONITOR/g, 'PANOPTES'],
  [/World Monitor/g, 'Panoptes'],
  [/World monitor/g, 'Panoptes'],
  [/\bworld monitor\b/g, 'panoptes'],
  [/\bWM (Analyst|Analist|Analytiker|Analytik|Brief|Enterprise)\b/g, 'Panoptes $1'],
  [/\b(Tech|Finance|Commodity) ?Monitor\b/g, 'Panoptes $1'],
  [/\bHappy ?Monitor\b/g, 'Panoptes Good News'],
  [/\bEnergy ?Atlas\b/g, 'Panoptes Energy'],
  // Prose use of the run-together name; identifiers never follow a space.
  [/(?<=[\s(>"“‘`])WorldMonitor(?=[\s,;:!?)<"”’]|'s|’s|\.(?=\s|$|["<]))/g, 'Panoptes'],
  [/(?<=')WorldMonitor(?= )/g, 'Panoptes'],
  [/\bPanoptess\b/g, "Panoptes'"],
  // Host regex groups such as (?:www\.)?<domain> or (?:www|tech)\.<domain>:
  // upstream's www host is the app host here.
  [/\((\?:)?([^()]*\bwww\b[^()]*)\)(?=(?:(?:\\)*\.\))?\??(?:\\)*\.?panoptes(?:\\)*\.space)/g, (_m, nc = '', inner) => {
    const tokens = inner.split('|');
    const mapped = tokens.map((t) => t.replace(/^www\b/, 'app'));
    const deduped = mapped.filter((t, i) => mapped.indexOf(t) === i);
    return `(${nc}${deduped.join('|')})`;
  }],
];
const localeRules = [[/(?<![A-Za-z0-9_\-./])WorldMonitor(?![A-Za-z0-9_\-/])/g, 'Panoptes']];

function listFiles() {
  const out = execFileSync('rg', ['--files', '--hidden', ...EXCLUDE_GLOBS.flatMap((g) => ['-g', g]), ...INCLUDE], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
  });
  return out.split('\n').filter(Boolean);
}

let changedFiles = 0;
let replacements = 0;
for (const rel of listFiles()) {
  const abs = resolve(ROOT, rel);
  let text;
  try { text = readFileSync(abs, 'utf8'); } catch { continue; }
  if (text.includes('\u0000')) continue;
  const rules = [...brandRules, ...(LOCALE_PATH.test(rel) ? localeRules : [])];
  const parts = text.split(/(<!-- keep-upstream -->[\s\S]*?<!-- \/keep-upstream -->)/);
  const next = parts.map((part, i) => {
    if (i % 2 === 1) return part;
    let out = part;
    for (const [re, rep] of rules) {
      replacements += (out.match(re) ?? []).length;
      out = out.replace(re, rep);
    }
    return out;
  }).join('');
  if (next !== text) {
    changedFiles++;
    if (!dryRun) writeFileSync(abs, next);
  }
}
console.log(`${dryRun ? '[dry-run] ' : ''}${replacements} replacements in ${changedFiles} files`);
