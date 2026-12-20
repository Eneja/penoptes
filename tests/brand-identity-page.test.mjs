// Published-document check by design (#8690, section 2): this suite pins
// the brand page, its discovery links, and Organization JSON-LD identity data.
// Runtime application tests do not check the document bytes crawlers read.
//
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const BRAND_PAGE = 'public/world-monitor.md';
// One host, not two: /world-monitor.md is not on the Cloudflare apex-exemption
// list, so the api-catalog and the sitemap must both name www or a crawler
// following the catalog pays for a 301 the sitemap does not (#7660).
const BRAND_URL = 'https://app.penoptes.space/world-monitor.md';

function organizationBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]))
    .filter((block) => block['@type'] === 'Organization');
}

describe('Penoptes brand-identity page', () => {
  it('opens with the brand-named H1 and a NAP table crawlers can quote', () => {
    const body = read(BRAND_PAGE);
    assert.match(body, /^---\n[\s\S]*?\n---\n+# Penoptes\n/, 'world-monitor.md must retain its brand H1 after metadata');
    assert.match(body, /## Official identity \(NAP\)/);
    assert.match(body, /\|\s*Name\s*\|\s*Penoptes\s*\|/);
    assert.match(body, /https:\/\/app\.penoptes\.space/);
    assert.match(body, /\|\s*Apex domain\s*\|\s*https:\/\/penoptes\.space\s*\|/);
    assert.match(body, /\|\s*Operator\s*\|\s*Parker Alliance\s*\|/);
    assert.match(body, /\|\s*Based on\s*\|\s*\[World Monitor\]\(https:\/\/github\.com\/koala73\/worldmonitor\)/);
    assert.match(body, /support@penoptes\.space/);
    assert.match(body, /legal@penoptes\.space/);
    assert.match(body, /\|\s*Country\s*\|\s*NG \(Nigeria\)\s*\|/);
    assert.doesNotMatch(body, /wikidata\.org|Dubai|x\.com\/eliehabib|x\.com\/worldmonitor/i);
    assert.match(body, /does not publish a street address or telephone number/i);
    // The digest email footer linked x.com/worldmonitorapp, an unregistered handle,
    // while every sameAs list names x.com/worldmonitorai.
    // The digest HTML template lives in scripts/lib/digest-email-html.mjs.
    const digest = read('scripts/seed-digest-notifications.mjs') + read('scripts/lib/digest-email-html.mjs');
    assert.doesNotMatch(digest, /x\.com\/worldmonitorapp\b/, 'digest footer must not link the unregistered X handle');
    assert.doesNotMatch(digest, /x\.com\/worldmonitor/i, 'digest footer must not link the upstream X account');
    assert.doesNotMatch(body, /streetAddress|tel:|\bfaxNumber\b|\+\d{8,}/);
    assert.doesNotMatch(body, /\|\s*Telephone\s*\|/i);
    assert.doesNotMatch(body, /\|\s*Street\s*\|/i);
  });

  it('credits World Monitor as the upstream project', () => {
    const body = read(BRAND_PAGE);
    assert.match(body, /https:\/\/github\.com\/koala73\/worldmonitor/);
    assert.doesNotMatch(body, /wired\.com|entrepreneur\.com|siliconcanals\.com|lorientlejour\.com|founder/i);
    assert.match(read('public/llms.txt'), /^The canonical site is https:\/\/app\.penoptes\.space; the MCP server and OAuth run on the apex, penoptes\.space\. The maintained source is https:\/\/github\.com\/Eneja\/penoptes\.$/m);
  });

  it('is advertised on catalog, llms, agents, and IndexNow discovery surfaces', () => {
    const catalog = JSON.parse(read('public/.well-known/api-catalog'));
    const hrefs = catalog.linkset.flatMap((ctx) =>
      Object.values(ctx).flatMap((value) => (Array.isArray(value) ? value.map((entry) => entry.href) : [])),
    );
    assert.ok(hrefs.includes(BRAND_URL), 'api-catalog must advertise world-monitor.md');

    for (const path of ['public/llms.txt', 'public/llms-full.txt', 'public/agents.md', 'public/home.md']) {
      assert.ok(read(path).includes('/world-monitor.md'), `${path} must link world-monitor.md`);
    }

    // A file, not a page: it left the sitemap (#8608) and is announced through
    // IndexNow and llms.txt instead, still on the www host.
    const sitemap = read('public/sitemap-main.xml');
    assert.ok(!sitemap.includes(`<loc>${BRAND_URL}</loc>`), 'sitemap-main.xml must not declare the brand markdown');
    assert.match(read('scripts/build-sitemap.mjs'), /`\$\{SITE_ORIGIN\}\/world-monitor\.md`/);
  });
});

describe('Organization JSON-LD NAP alignment', () => {
  it('keeps index.html linked to the canonical Organization without redeclaring it', () => {
    const orgs = organizationBlocks(read('index.html'));
    assert.equal(orgs.length, 0, 'the dashboard must not redeclare Organization');
    const html = read('index.html');
    assert.match(html, /"publisher": \{\s*"@id": "https:\/\/app\.penoptes\.space\/#organization"\s*\}/);
  });

  it('keeps the canonical welcome Organization NAP aligned', () => {
    const welcome = organizationBlocks(read('pro-test/welcome.html'));
    assert.equal(welcome.length, 1, 'welcome.html must declare one Organization');
    for (const org of welcome) {
      assert.equal(org.address?.addressLocality, undefined);
      assert.equal(org.address?.addressCountry, 'NG');
      assert.equal(org.address?.streetAddress, undefined);
      assert.equal(org.telephone, undefined);
      assert.equal(org.founder, undefined);
      assert.equal(org.legalName, 'Parker Alliance');
      assert.ok(org.sameAs.includes('https://github.com/Eneja/penoptes'));
      assert.ok(!org.sameAs.some((url) => /worldmonitor|world-monitor|eliehabib|wikidata/i.test(url)));
    }
    assert.match(
      read('pro-test/welcome.html'),
      /rel="alternate" type="text\/markdown" href="\/world-monitor\.md"/,
    );
    assert.doesNotMatch(read('pro-test/prerender.mjs'), /Organization JSON-LD|ORGANIZATION_JSONLD/);
  });

  it('links the Penoptes repository and never upstream identities', () => {
    const [org] = organizationBlocks(read('pro-test/welcome.html'));
    assert.ok(org.sameAs.includes('https://github.com/Eneja/penoptes'));
    assert.ok(org.sameAs.includes('https://pkg.go.dev/github.com/Eneja/penoptes/sdk/go'));
    const upstream = /worldmonitor|world-monitor|wikidata\.org|trustpilot|eliehabib|x\.com\//i;
    assert.ok(!org.sameAs.some((url) => upstream.test(url)));
    for (const file of ['pro-test/welcome.html', 'public/world-monitor.md', 'public/llms.txt']) {
      assert.ok(!read(file).includes('youtube.com/@WorldMonitorai'), `${file} must not link the upstream YouTube channel`);
    }
    for (const file of ['index.html', 'pro-test/index.html', 'pro-test/welcome.html']) {
      const apps = [...read(file).matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
        .map((match) => JSON.parse(match[1]))
        .filter((block) => block['@type'] === 'SoftwareApplication');
      assert.equal(apps.length, 1, `${file} must declare one SoftwareApplication node`);
      assert.ok(apps[0].sameAs.includes('https://github.com/Eneja/penoptes'), `${file} must list the Penoptes repository`);
      assert.ok(!apps[0].sameAs.some((url) => upstream.test(url)), `${file} must not list upstream identities`);
    }
    for (const path of ['docs/mcp-quickstart.mdx', 'docs/zh/mcp-quickstart.mdx', 'docs/mcp-overview.mdx', 'docs/zh/mcp-overview.mdx']) {
      assert.doesNotMatch(read(path), /claude\.ai\/directory\/world-monitor/, `${path} must not link the upstream directory listing`);
    }
    const blocks = [...read('pro-test/welcome.html').matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
      .map((match) => JSON.parse(match[1]));
    for (const block of blocks) assert.doesNotMatch(JSON.stringify(block), /Q141437464|Q141237754/);
  });

  it('keeps star counts out of the source template for build-time injection', () => {
    const source = read('pro-test/welcome.html');
    assert.doesNotMatch(source, /"userInteractionCount":\s*\d+/, 'star counts must not be hardcoded in the source template');
    assert.doesNotMatch(source, /GITHUB_STARS/, 'the source template must not carry injection tokens');
  });
});
