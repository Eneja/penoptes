import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import handler from '../api/nigeria-social-feed.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function post(handle: string, text: string, id: string) {
  return {
    uri: `at://${handle}/app.bsky.feed.post/${id}`,
    author: { handle },
    record: { text, createdAt: new Date(Date.now() - 60_000).toISOString() },
  };
}

describe('Nigerian social media feed', () => {
  it('returns Bluesky posts about Nigeria as RSS and leaves out trending-topic lists', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({
      posts: [
        post('reporter.bsky.social', 'Nigeria closes border crossings with Niger after arrivals increase', 'aaa1'),
        post('en-ng.pds.netasgard.com', "🗞️ Today's trending topics #China #Image1 #India #Nigeria #UK #Kenya", 'bbb2'),
        post('lists.bsky.social', '#China #India #Nigeria #UK #Kenya #Ghana', 'ccc3'),
        post('weather.bsky.social', 'Hottest cities in our live ranking today include several places', 'ddd4'),
      ],
    }), { status: 200 })) as typeof fetch;

    const response = await handler(new Request('https://app.panoptes.space/api/nigeria-social-feed?source=bluesky'));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /rss\+xml/);
    const xml = await response.text();
    assert.match(xml, /Nigeria closes border crossings/);
    assert.match(xml, /https:\/\/bsky\.app\/profile\/reporter\.bsky\.social\/post\/aaa1/);
    assert.doesNotMatch(xml, /trending topics/);
    assert.doesNotMatch(xml, /#China #India/);
    assert.doesNotMatch(xml, /Hottest cities/);
    assert.equal((xml.match(/<item>/g) ?? []).length, 1);
  });

  it('rejects unknown sources and unsupported methods', async () => {
    assert.equal((await handler(new Request('https://app.panoptes.space/api/nigeria-social-feed?source=other'))).status, 400);
    assert.equal((await handler(new Request('https://app.panoptes.space/api/nigeria-social-feed?source=bluesky', { method: 'POST' }))).status, 405);
  });

  it('reports an unavailable upstream source', async () => {
    globalThis.fetch = (async () => new Response('down', { status: 503 })) as typeof fetch;
    const response = await handler(new Request('https://app.panoptes.space/api/nigeria-social-feed?source=mastodon'));
    assert.equal(response.status, 502);
  });
});
