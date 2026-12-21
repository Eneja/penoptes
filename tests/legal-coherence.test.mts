/**
 * The legal documents describe one operator and one kind of service.
 *
 * Panoptes is private, invitation-only, and free of charge, run by Parker
 * Alliance under Nigerian law. The upstream documents described a Dubai
 * company selling self-serve plans; this keeps every published legal page on
 * the same facts and stops paid-plan terms from drifting back in with a merge.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const visible = (rel: string) =>
  readFileSync(join(ROOT, rel), 'utf8')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const DOCUMENTS = ['terms', 'eula', 'privacy', 'dpa'].flatMap((name) => [
  [`${name} (en)`, `docs/${name}.mdx`],
  [`${name} (zh)`, `docs/zh/${name}.mdx`],
]) as Array<[string, string]>;

const OPERATOR = /Parker Alliance, a business name used by its proprietor in Nigeria and not a registered company/;

describe('every legal document names the same operator', () => {
  for (const [label, path] of DOCUMENTS) {
    it(`${label} names Parker Alliance`, () => {
      assert.match(visible(path), OPERATOR);
    });

    it(`${label} carries no upstream entity or payment processor`, () => {
      const text = visible(path);
      for (const stale of [/FZ LLC/, /Dubai/, /United Arab Emirates/, /Dodo Payments/, /merchant of record/i]) {
        assert.doesNotMatch(text, stale, `${path} still mentions ${stale}`);
      }
    });

    it(`${label} gives the legal contact`, () => {
      assert.match(visible(path), /legal@panoptes\.space/);
    });
  }
});

describe('the service is described as private and free', () => {
  const terms = visible('docs/terms.mdx');
  const eula = visible('docs/eula.mdx');

  it('the Terms state invitation-only access with no charge', () => {
    assert.match(terms, /The Service is private\./);
    assert.match(terms, /There are no paid plans and we charge nothing for access/);
  });

  it('the Terms and EULA forbid sharing access', () => {
    assert.match(terms, /Do not share your account, access code, or access key/);
    assert.match(eula, /share your account, access code, or access key/);
  });

  it('no paid-plan machinery survives in the Terms or EULA', () => {
    for (const text of [terms, eula]) {
      for (const stale of [/billing period/i, /refund/i, /subscription/i, /Pro Business/, /API Starter/, /order form/i]) {
        assert.doesNotMatch(text, stale);
      }
    }
  });

  it('the Terms say the fork is independent of upstream', () => {
    assert.match(terms, /not affiliated with or endorsed by World Monitor/);
  });
});

describe('the Terms and EULA agree with each other', () => {
  const terms = visible('docs/terms.mdx');
  const eula = visible('docs/eula.mdx');

  it('both carve compliance, research and journalism out of the restrictions', () => {
    const carveOut = /Sanctions screening, regulatory compliance checks, due diligence, research, and journalism/;
    assert.match(terms, carveOut);
    assert.match(eula, carveOut);
  });

  it('both decline to own facts', () => {
    const facts = /Individual facts are not protected by copyright, and we do not claim to own them/;
    assert.match(terms, facts);
    assert.match(eula, facts);
  });

  it('the section numbers the Terms cite exist in the EULA', () => {
    for (const [, section] of terms.matchAll(/\[EULA §(\d+(?:\.\d+)?)\]/g)) {
      assert.match(eula, new RegExp(`^#{2,3} ${section.replace('.', '\\.')}\\.? `, 'm'), `EULA has no §${section}`);
    }
  });

  it('Nigerian law governs, and the EULA defers to the Terms for it', () => {
    assert.match(terms, /## Governing law\n\nThese Terms are governed by the laws of the Federal Republic of Nigeria/);
    assert.match(eula, /governing law in the \[Terms of Service\]\(\/terms\) apply to this Agreement/);
  });

  it('the liability cap is stated once, in the Terms', () => {
    assert.match(terms, /Our total liability for all claims in aggregate will not exceed USD 100/);
  });
});

describe('the Privacy Policy follows Nigerian data protection law', () => {
  const privacy = visible('docs/privacy.mdx');

  it('names the Act and the regulator', () => {
    assert.match(privacy, /Nigeria Data Protection Act 2023/);
    assert.match(privacy, /Nigeria Data Protection Commission/);
  });

  it('marks optional collectors as off unless enabled', () => {
    const table = privacy.slice(privacy.indexOf('| Provider |'));
    for (const provider of ['Umami (self-hosted)', 'DebugBear', 'Mintlify']) {
      const row = table.split('\n').find((line) => line.startsWith(`| ${provider} `));
      assert.ok(row, `the provider table has no ${provider} row`);
      assert.match(row, /\| Off unless enabled \|$/);
    }
  });
});
