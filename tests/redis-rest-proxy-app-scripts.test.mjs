// Every Lua script that Panoptes sends through EVAL must pass the self-hosted
// Redis REST proxy's command gate. Upstash runs any script, so a script that
// the proxy does not pin works in production on Upstash and fails silently on
// the self-hosted Redis: forecast, health, and rate-limit writes were lost
// that way. This test reads the EVAL call sites in the source tree, resolves
// the script each one sends, and runs it through the proxy's real gate.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as crypto from 'node:crypto';
import * as parser from '@babel/parser';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const proxySrc = readFileSync(resolve(repoRoot, 'docker/redis-rest-proxy.mjs'), 'utf8');

function extract(pattern, label) {
  const hit = proxySrc.match(pattern)?.[0];
  assert.ok(hit, `${label} not found in docker/redis-rest-proxy.mjs`);
  return hit;
}

function buildGate() {
  const scriptConsts = [...proxySrc.matchAll(/const [A-Z0-9_]+_SCRIPT = \[[\s\S]*?\]\.join\('\\n'\);/g)].map((m) => m[0]);
  // eslint-disable-next-line no-new-func
  return new Function('crypto', `
    const console = { error() {}, warn() {}, log() {} };
    ${extract(/const ALLOWED_COMMANDS = new Set\(\[[\s\S]*?\]\);/, 'ALLOWED_COMMANDS')}
    ${scriptConsts.join('\n')}
    ${extract(/const ALLOWED_EVAL_SCRIPTS = new Set\(\[[\s\S]*?\]\);/, 'ALLOWED_EVAL_SCRIPTS')}
    ${extract(/const APPLICATION_EVAL_SCRIPT_HASHES = new Set\(\[[\s\S]*?\]\);/, 'APPLICATION_EVAL_SCRIPT_HASHES')}
    ${extract(/const LEGACY_EVAL_REPLACEMENTS = new Map\(\[[\s\S]*?\]\);/, 'LEGACY_EVAL_REPLACEMENTS')}
    ${extract(/function isAllowedEval\([\s\S]*?\n\}/, 'isAllowedEval')}
    ${extract(/function assertCommandAllowed\([\s\S]*?\n\}/, 'assertCommandAllowed')}
    return { assertCommandAllowed };
  `)(crypto);
}

function accepts(gate, script) {
  try {
    gate.assertCommandAllowed(['EVAL', script, '0']);
    return true;
  } catch {
    return false;
  }
}

function walk(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, fn);
    return;
  }
  if (typeof node.type === 'string') fn(node);
  for (const key of Object.keys(node)) {
    if (['loc', 'comments', 'leadingComments', 'trailingComments', 'tokens'].includes(key)) continue;
    walk(node[key], fn);
  }
}

function parse(file) {
  return parser.parse(readFileSync(file, 'utf8'), {
    sourceType: 'unambiguous',
    plugins: ['typescript', 'jsx'],
    errorRecovery: true,
  });
}

function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  return [
    base, `${base}.ts`, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.mts`,
    base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.mjs'), join(base, 'index.ts'),
  ].find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

const modules = new Map();
function loadModule(file) {
  if (modules.has(file)) return modules.get(file);
  const mod = { file, decls: new Map(), imports: new Map(), ast: null };
  modules.set(file, mod);
  mod.ast = parse(file);
  walk(mod.ast, (node) => {
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init) {
      if (!mod.decls.has(node.id.name)) mod.decls.set(node.id.name, node.init);
    }
    if (node.type === 'VariableDeclarator' && node.id.type === 'ObjectPattern'
      && node.init?.type === 'CallExpression' && ['require', 'requireShared'].includes(node.init.callee.name)) {
      const spec = node.init.arguments[0]?.value ?? '';
      const target = node.init.callee.name === 'requireShared'
        ? [join(repoRoot, 'shared', spec), join(repoRoot, 'scripts/shared', spec)].find((c) => existsSync(c)) ?? null
        : resolveImport(file, spec);
      for (const prop of node.id.properties) {
        if (prop.key?.name && prop.value?.name) mod.imports.set(prop.value.name, { target, name: prop.key.name });
      }
    }
    if (node.type === 'ImportDeclaration') {
      const target = resolveImport(file, node.source.value);
      for (const spec of node.specifiers) {
        if (spec.type === 'ImportSpecifier') {
          mod.imports.set(spec.local.name, { target, name: spec.imported.name ?? spec.imported.value });
        }
      }
    }
  });
  return mod;
}

function evaluate(node, mod, seen = new Set()) {
  if (!node) return undefined;
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
      return node.value;
    case 'TemplateLiteral': {
      let out = '';
      for (let i = 0; i < node.quasis.length; i++) {
        out += node.quasis[i].value.cooked;
        if (i < node.expressions.length) {
          let value = evaluate(node.expressions[i], mod, seen);
          if (Array.isArray(value) && value.every((v) => typeof v === 'string' || typeof v === 'number')) value = value.join(',');
          if (typeof value !== 'string' && typeof value !== 'number') return undefined;
          out += value;
        }
      }
      return out;
    }
    case 'ArrayExpression': {
      const out = [];
      for (const element of node.elements) {
        const value = evaluate(element, mod, seen);
        if (typeof value !== 'string' && typeof value !== 'number' && value === undefined && element?.type !== 'StringLiteral') {
          // Arrays of non-strings are only used for their length.
          out.push(null);
          continue;
        }
        out.push(value);
      }
      return out;
    }
    case 'BinaryExpression': {
      const left = evaluate(node.left, mod, seen);
      const right = evaluate(node.right, mod, seen);
      if (node.operator === '+' && typeof left === 'string' && typeof right === 'string') return left + right;
      if (typeof left === 'number' && typeof right === 'number') {
        if (node.operator === '*') return left * right;
        if (node.operator === '/') return left / right;
        if (node.operator === '+') return left + right;
      }
      return undefined;
    }
    case 'MemberExpression':
      if (node.property.name === 'length') {
        const target = evaluate(node.object, mod, seen);
        return Array.isArray(target) || typeof target === 'string' ? target.length : undefined;
      }
      return undefined;
    case 'CallExpression':
      if (node.callee.type === 'MemberExpression' && node.callee.object.name === 'Math' && node.callee.property.name === 'floor') {
        const value = evaluate(node.arguments[0], mod, seen);
        return typeof value === 'number' ? Math.floor(value) : undefined;
      }
      return evaluateCall(node, mod, seen);
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'ParenthesizedExpression':
      return evaluate(node.expression, mod, seen);
    case 'Identifier': {
      const key = `${mod.file}#${node.name}`;
      if (seen.has(key)) return undefined;
      seen.add(key);
      if (mod.decls.has(node.name)) {
        const init = mod.decls.get(node.name);
        // A script chosen at run time between two constants: check both.
        if (init.type === 'ConditionalExpression') {
          const a = evaluate(init.consequent, mod, new Set(seen));
          const b = evaluate(init.alternate, mod, new Set(seen));
          if (typeof a === 'string' && typeof b === 'string') return [a, b];
        }
        return evaluate(init, mod, seen);
      }
      const imported = mod.imports.get(node.name);
      if (imported?.target) return evaluateExport(imported.target, imported.name, seen);
      return undefined;
    }
    default:
      return undefined;
  }
}

function evaluateCall(node, mod, seen) {
  if (node.callee.type !== 'MemberExpression') return undefined;
  const target = evaluate(node.callee.object, mod, seen);
  if (node.callee.property.name === 'join' && Array.isArray(target)) {
    return target.join(node.arguments.length ? evaluate(node.arguments[0], mod, seen) : ',');
  }
  if (node.callee.property.name === 'trim' && typeof target === 'string') return target.trim();
  if (node.callee.property.name === 'replaceAll' && typeof target === 'string') {
    const from = evaluate(node.arguments[0], mod, seen);
    const to = evaluate(node.arguments[1], mod, seen);
    return typeof from === 'string' && typeof to === 'string' ? target.replaceAll(from, to) : undefined;
  }
  return undefined;
}

function evaluateExport(file, name, seen) {
  const mod = loadModule(file);
  if (mod.decls.has(name)) return evaluate(mod.decls.get(name), mod, seen);
  // `module.exports = require('./other')` forwards every export.
  let forwarded;
  walk(mod.ast, (node) => {
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression'
      && node.left.object.name === 'module' && node.left.property.name === 'exports'
      && node.right.type === 'CallExpression' && node.right.callee.name === 'require') {
      forwarded = resolveImport(file, node.right.arguments[0]?.value ?? '');
    }
  });
  return forwarded ? evaluateExport(forwarded, name, seen) : undefined;
}

function sourceFiles() {
  const files = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '_generated', 'dist', '__tests__'].includes(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (/\.(ts|js|mjs|cjs|mts)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) files.push(full);
    }
  };
  for (const dir of ['api', 'server', 'scripts', 'src', 'shared', 'convex']) visit(join(repoRoot, dir));
  files.push(join(repoRoot, 'middleware.ts'));
  return files;
}

function evalCallSites() {
  const sites = [];
  for (const file of sourceFiles()) {
    if (!readFileSync(file, 'utf8').includes('EVAL')) continue;
    const mod = loadModule(file);
    walk(mod.ast, (node) => {
      if (node.type !== 'ArrayExpression' || node.elements.length < 2) return;
      const [command, script] = node.elements;
      if (command?.type !== 'StringLiteral' || command.value.toUpperCase() !== 'EVAL') return;
      const value = evaluate(script, mod);
      sites.push({
        where: `${relative(repoRoot, file)}:${node.loc.start.line}`,
        scripts: value === undefined ? [] : [value].flat(),
      });
    });
  }
  return sites;
}

// Scripts passed to EVAL through a helper parameter, which the call-site scan
// cannot resolve by name, plus the rate limiter's own scripts.
function namedScripts() {
  const wanted = [
    ['scripts/ais-relay.cjs', ['JEV_SHADOW_PUSH_SCRIPT']],
    ['scripts/lib/occurrence-events.cjs', ['API_FANOUT_TEE_SCRIPT']],
    ['scripts/lib/webhook-delivery-quota.cjs', ['RESERVE_WEBHOOK_DAILY_SLOT_SCRIPT']],
    ['scripts/notification-relay.cjs', ['RELEASE_WEBHOOK_DAILY_SLOT_SCRIPT']],
    ['scripts/_opensky-account-cooldown.cjs', ['OPENSKY_MAX_DEADLINE_SET_LUA', 'OPENSKY_COMPARE_AND_DEL_LUA']],
    ['scripts/lib/france-jev-shadow.mjs', ['CLAIM', 'SAVE', 'SAVE_FIRST']],
    ['convex/readouts/dispatch.ts', ['CONDITIONAL_ERROR_HEALTH_LUA', 'CONDITIONAL_OK_HEALTH_LUA']],
    ['node_modules/@upstash/ratelimit/dist/index.mjs', [
      'fixedWindowLimitScript', 'slidingWindowLimitScript', 'slidingWindowRemainingTokensScript',
      'tokenBucketLimitScript', 'slidingWindowLimitScript2', 'checkDenyListScript',
    ]],
  ];
  const out = [];
  for (const [file, names] of wanted) {
    const mod = loadModule(join(repoRoot, file));
    for (const name of names) {
      const value = mod.decls.has(name) ? evaluate(mod.decls.get(name), mod) : undefined;
      out.push({ where: `${file}:${name}`, scripts: typeof value === 'string' ? [value] : [] });
    }
  }
  out.push({ where: 'scripts/ais-relay.cjs:activation marker', scripts: ["return redis.call('SET', KEYS[1], ARGV[1])"] });
  return out;
}

// Call sites whose script is a function parameter; their scripts are covered
// by namedScripts() or by the text pins.
const PARAMETER_SITES = new Set([
  'scripts/lib/_upstash-pipeline.mjs',
  'scripts/notification-relay.cjs',
  // Its scripts embed a computed source count; "accepts only the exact report
  // retention scripts" in redis-rest-proxy-command-parity.test.mjs checks them.
  'scripts/shared/report-retention.mjs',
]);

describe('Redis REST proxy accepts every EVAL script Panoptes sends', () => {
  it('accepts the script at every EVAL call site', () => {
    const gate = buildGate();
    const sites = evalCallSites();
    assert.ok(sites.length > 50, `expected to find the EVAL call sites, found ${sites.length}`);
    const unresolved = sites
      .filter((site) => site.scripts.length === 0 && !PARAMETER_SITES.has(site.where.split(':')[0]))
      .map((site) => site.where);
    assert.deepEqual(unresolved, [], 'could not resolve the script sent by these EVAL call sites');
    const rejected = sites
      .filter((site) => site.scripts.some((script) => !accepts(gate, script)))
      .map((site) => site.where);
    assert.deepEqual(rejected, [], 'the proxy rejects these EVAL scripts; pin their exact text or SHA-256');
  });

  it('accepts scripts passed through helpers and the rate limiter scripts', () => {
    const gate = buildGate();
    const scripts = namedScripts();
    assert.deepEqual(scripts.filter((s) => s.scripts.length === 0).map((s) => s.where), []);
    assert.deepEqual(
      scripts.filter((s) => s.scripts.some((script) => !accepts(gate, script))).map((s) => s.where),
      [],
    );
  });

  it('still rejects scripts that are not pinned', () => {
    const gate = buildGate();
    assert.equal(accepts(gate, "return redis.call('FLUSHALL')"), false);
    const forecast = evalCallSites().find((site) => site.where.startsWith('scripts/seed-forecasts.mjs'));
    assert.ok(forecast?.scripts.length, 'forecast script call site missing');
    assert.equal(accepts(gate, `${forecast.scripts[0]}\n-- edited`), false);
  });
});
