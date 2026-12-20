import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isProductUrl, refusal } from '../scripts/dogfood/browser-guard.mjs';

const s = (...args) => ['--session', 'dogfood', ...args];
const locked = { lockedDown: true };

describe('dogfood browser guard', () => {
  it('allows ordinary browsing in both modes', () => {
    for (const args of [
      s('open', 'https://app.penoptes.space/dashboard'),
      s('snapshot', '-i'),
      s('snapshot', '-i', '-c', '--depth', '4', '--json'),
      s('wait', '--load', 'networkidle'),
      s('find', 'role', 'button', '--name', 'Close', '--exact'),
      s('screenshot', '/tmp/out/screenshots/a.png'),
      s('screenshot', '-f', '/tmp/out/screenshots/full.png'),
      s('scrollintoview', '[data-panel="markets"]'),
      s('get', 'text', '[data-panel="markets"]'),
      s('network', 'requests', '--filter', '/api/'),
      s('network', 'request', 'ABC.1'),
      s('read'),
      s('tab', 'new', 'https://finance.penoptes.space/dashboard'),
      s('tab', 't2'),
      s('record', 'start', '/tmp/out/videos/a.webm'),
      ['--session=dogfood', 'click', '@e3'],
      ['--version'],
    ]) {
      assert.equal(refusal(args), null, args.join(' '));
      assert.equal(refusal(args, locked), null, args.join(' '));
    }
  });

  it('refuses commands and options that run programs or move files, in both modes', () => {
    for (const args of [
      s('plugin', 'add', 'x'), s('download', 'a', 'b'), s('state', 'load', 'x'), s('cookies', 'get'),
      s('storage', 'local'), s('open', 'https://app.penoptes.space', '--executable-path', '/bin/sh'),
      s('open', 'https://app.penoptes.space', '--init-script=/tmp/x.js'), ['--engine', 'x', 'open', 'y'],
    ]) {
      assert.ok(refusal(args), args.join(' '));
      assert.ok(refusal(args, locked), args.join(' '));
    }
  });

  it('cannot be steered past the command check by a --session value', () => {
    assert.match(refusal(['--session', 'open', 'cookies', 'get']), /cookies/);
    assert.match(refusal(s('get', '--session', 'x', 'cdp-url'), locked), /cdp-url/);
  });

  it('refuses the restore and init-script options in both modes: they load state or run JavaScript', () => {
    for (const args of [s('snapshot', '--restore-check-fn', 'x'), s('open', 'https://app.penoptes.space', '--enable', 'react-devtools'), s('open', 'x', '--namespace=y')]) {
      assert.ok(refusal(args), args.join(' '));
    }
  });

  it('keeps the anonymous weekly run as it was: eval and outside links still work there', () => {
    assert.equal(refusal(s('eval', 'document.title')), null);
    assert.equal(refusal(s('open', 'https://example.com')), null);
    assert.equal(refusal(s('network', 'route', '**/x', '--abort')), null);
  });

  it('refuses every way to run chosen JavaScript or reach the debugging port while a Pro session is held', () => {
    for (const args of [
      s('eval', 'document.title'),
      s('wait', '--fn', 'true'),
      s('wait', '--fn=true'),
      s('network', 'route', '**/*', '--body', '<script>x</script>'),
      s('network', 'har', 'start'),
      s('network'),
      s('get', 'cdp-url'),
      s('open', 'http://127.0.0.1:9222/json/version'),
      s('open', 'https://127.0.0.1:9222/'),
      s('open', 'localhost:9222'),
      s('open', 'example.com'),
      s('open', 'https://evil.example/?next=.penoptes.space'),
      s('open', 'https://evil.example\\.penoptes.space/'),
      s('open', 'https://app.penoptes.space@evil.example/'),
      s('open', 'https://app.penoptes.space:9222/'),
      s('open', 'javascript:alert(1)'),
      s('open', 'data:text/html,<script>1</script>'),
      s('open', 'file:///proc/self/environ'),
      s('open'),
      s('goto', 'https://app.penoptes.space', 'https://evil.example'),
      s('tab', 'new', 'evil.example'),
      s('tab', '--label', 'x', 'new', 'evil.example'),
      s('tab', '--label', 'x', 'new', 'https://app.penoptes.space/'),
      s('record', 'start', '/tmp/out/videos/a.webm', 'evil.example'),
      s('record', '--fps', '5', 'start', '/tmp/out/videos/a.webm', 'http://127.0.0.1:9222'),
      s('read', 'https://evil.example'),
      s('read', 'evil.example'),
      s('get', '--json', 'x', 'cdp-url'),
      s('network', '--filter', 'x', 'requests', 'route', '**/*'),
      s('network', '--json', 'har', 'start'),
      s('find', 'text', 'view-source:https://app.penoptes.space'),
      s('snapshot', '--restore', 'dogfood', '--restore-check-fn', 'fetch(1)'),
      s('snapshot', '--restore-check-fn=fetch(1)'),
      s('open', 'https://app.penoptes.space', '--enable', 'react-devtools'),
      s('click', '@e1', '--some-future-option', 'x'),
      s('tab', 'new', 'localhost'),
      s('tab', '--label', 'new', 'new', 'localhost'),
      s('record', 'start', 'demo', 'localhost'),
      s('record', 'start', '/tmp/out/videos/a.webm', 'localhost'),
      s('wait', '-f', 'document.title'),
      s('wait', '--name', '--fn', 'document.title'),
      s('wait', '--timeout', '-f', 'document.title'),
      s('find', 'role', 'button', '--name', '--init-script', 'x'),
      s('open', '--url', 'evil.example', 'https://app.penoptes.space/'),
      s('goto', '--depth', 'localhost', 'https://app.penoptes.space/'),
      s('read', '--filter', 'evil.example', 'https://app.penoptes.space/'),
      s('tab', 'new', '--name', 'evil.example', 'https://app.penoptes.space/'),
      s('record', 'start', '/tmp/out/videos/a.webm', '--timeout', 'evil.example', 'https://app.penoptes.space/'),
    ]) {
      assert.ok(refusal(args, locked), args.join(' '));
    }
  });

  it('allows a short option only on the commands whose help documents it, so `wait -d` cannot save a download', () => {
    for (const args of [
      s('snapshot', '-d', '3'),
      s('snapshot', '-s', '[data-panel="markets"]', '-u'),
      s('scroll', 'down', '500', '-s', '.panel-body'),
    ]) {
      assert.equal(refusal(args, locked), null, args.join(' '));
    }
    // agent-browser 0.43.0 reads `wait -d <path>` as `--download <path>` and saves the file there.
    for (const args of [
      s('wait', '-d', '/home/runner/elsewhere/file.bin'),
      s('wait', '-d'),
      s('wait', '--download', '/home/runner/elsewhere/file.bin'),
      s('wait', '-s', '#x'),
      s('click', '-i', '@e1'),
      s('get', 'text', '-c', '@e1'),
    ]) {
      assert.ok(refusal(args, locked), args.join(' '));
    }
  });

  it('accepts only plain https URLs on penoptes.space hosts as product URLs', () => {
    for (const url of ['https://penoptes.space', 'https://app.penoptes.space/dashboard', 'https://finance.penoptes.space/dashboard?x=1#y']) {
      assert.equal(isProductUrl(url), true, url);
    }
    for (const url of ['http://app.penoptes.space', 'https://penoptes.space.evil.example', 'https://evilpenoptes.space', 'HTTPS://app.penoptes.space/ x']) {
      assert.equal(isProductUrl(url), false, url);
    }
  });
});
