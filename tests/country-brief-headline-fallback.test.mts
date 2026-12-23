import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderHeadlineGroundedCountryBrief } from '../server/worldmonitor/intelligence/v1/get-country-intel-brief.ts';
import { isCountryHeadline } from '../shared/country-headline-match.ts';

describe('headline-grounded country brief', () => {
  it('repeats supplied headlines and measured facts with citations', () => {
    const rendered = renderHeadlineGroundedCountryBrief(
      [
        { title: 'Lagos assembly passes 2027 budget', source: 'Punch', url: 'https://example.com/1', publishedAt: '' },
        { title: 'Abuja airport reopens after inspection', source: 'Channels TV', url: 'https://example.com/2', publishedAt: '' },
        { title: 'Kano traders report naira pressure', source: 'Daily Trust', url: 'https://example.com/3', publishedAt: '' },
      ],
      [{ id: 'E1', kind: 'energy', factText: 'Gas share of generation is 80% (2024).', url: '' }],
      'Nigeria',
    );
    assert.ok(rendered);
    assert.match(rendered.text, /Lagos assembly passes 2027 budget \[1\]/);
    assert.match(rendered.text, /Gas share of generation is 80% \(2024\)\. \[E1\]/);
    assert.match(rendered.text, /Kano traders report naira pressure \[3\]/);
    assert.equal(rendered.evidence[0]?.id, 'E1');
  });

  it('returns null when there is no headline to cite', () => {
    assert.equal(renderHeadlineGroundedCountryBrief([], [], 'Nigeria'), null);
  });

  it('treats Nigerian demonyms and cities as Nigeria headlines', () => {
    assert.equal(isCountryHeadline('Tinubu meets governors in Abuja', 'Nigeria', 'NG'), true);
    assert.equal(isCountryHeadline('Nigerian senate delays vote', 'Nigeria', 'NG'), true);
    assert.equal(isCountryHeadline('France announces new energy policy', 'Nigeria', 'NG'), false);
  });
});
