/**
 * Nigerian social media posts as RSS, for the "Nigeria Social Media" news panel.
 *
 * GET /api/nigeria-social-feed?source=bluesky
 * GET /api/nigeria-social-feed?source=mastodon
 *
 * Bluesky's public search returns JSON and Mastodon's hashtag feed has items
 * without titles and links on many federated servers, so the news digest
 * cannot read either one directly. This endpoint turns both into RSS with a
 * title on every item and links on one host per source. The upstream URLs are
 * fixed; the request only selects which source to read.
 *
 * Social posts are unverified public statements. Item titles name the
 * platform and the account so reports that cite them keep that attribution.
 */

export const config = { runtime: 'edge' };

const USER_AGENT = 'Panoptes/1.0 (+https://app.panoptes.space)';
const UPSTREAM_TIMEOUT_MS = 7_000;
const MAX_ITEMS = 25;
const MAX_PER_AUTHOR = 3;
const MAX_TITLE_CHARS = 220;
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

// Automated accounts post lists such as "Today's trending topics #China #India #Nigeria".
// Those posts name Nigeria without reporting anything about it.
const LOW_VALUE_POST = /today'?s trending topics|hottest cities in our live ranking/i;
const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu;

function isCuratedPost(text: string): boolean {
  if (LOW_VALUE_POST.test(text)) return false;
  const hashtags = text.match(HASHTAG) ?? [];
  // A post made mostly of hashtags is a tag list, not a report.
  if (hashtags.length >= 4 && text.replace(HASHTAG, ' ').trim().length < 80) return false;
  return /\b(nigeria|nigerian|nigerians|nigéria|naira|lagos|abuja|kano|ibadan|port harcourt|kaduna|onitsha|enugu|maiduguri|tinubu|inec|nnpc|boko haram|iswap|efcc)\b/i.test(text);
}

const BLUESKY_SEARCH_URL = 'https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=Nigeria&limit=50&sort=latest';
const MASTODON_TAG_URL = 'https://mastodon.social/tags/nigeria.rss';

interface SocialItem {
  title: string;
  link: string;
  description: string;
  publishedAt: number;
}

function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}

function plainText(value: string): string {
  return decodeEntities(decodeEntities(value).replace(/<br\s*\/?>/gi, ' ').replace(/<\/p>/gi, ' ').replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

async function fetchUpstream(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, application/rss+xml, application/xml, */*' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  return response.text();
}

function blueskyPostUrl(uri: string, handle: string): string {
  const rkey = uri.split('/').pop() ?? '';
  return /^[A-Za-z0-9]+$/.test(rkey) && /^[A-Za-z0-9.-]+$/.test(handle)
    ? `https://bsky.app/profile/${handle}/post/${rkey}`
    : '';
}

async function blueskyItems(): Promise<SocialItem[]> {
  const data = JSON.parse(await fetchUpstream(BLUESKY_SEARCH_URL)) as {
    posts?: Array<{
      uri?: string;
      author?: { handle?: string; displayName?: string };
      record?: { text?: string; createdAt?: string };
    }>;
  };
  const perAuthor = new Map<string, number>();
  const items: SocialItem[] = [];
  for (const post of data.posts ?? []) {
    const handle = post.author?.handle ?? '';
    const text = plainText(post.record?.text ?? '');
    const link = blueskyPostUrl(post.uri ?? '', handle);
    const publishedAt = Date.parse(post.record?.createdAt ?? '');
    if (!handle || text.length < 20 || !link || !Number.isFinite(publishedAt) || !isCuratedPost(text)) continue;
    const count = perAuthor.get(handle) ?? 0;
    if (count >= MAX_PER_AUTHOR) continue;
    perAuthor.set(handle, count + 1);
    items.push({
      title: `Bluesky @${handle}: ${clip(text, MAX_TITLE_CHARS)}`,
      link,
      description: text,
      publishedAt,
    });
  }
  return items;
}

/** Mastodon links posts on other servers; route them through mastodon.social so every link shares one host. */
function mastodonLink(link: string): string {
  try {
    const url = new URL(link);
    if (url.protocol !== 'https:') return '';
    if (url.hostname === 'mastodon.social') return url.toString();
    const match = /^\/@([^/@]+)\/(\d+)$/.exec(url.pathname);
    if (!match) return '';
    return `https://mastodon.social/@${match[1]}@${url.hostname}/${match[2]}`;
  } catch {
    return '';
  }
}

function tagText(block: string, tag: string): string {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(block);
  return match?.[1] ?? '';
}

async function mastodonItems(): Promise<SocialItem[]> {
  const xml = await fetchUpstream(MASTODON_TAG_URL);
  const items: SocialItem[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = match[1] ?? '';
    const original = decodeEntities(tagText(block, 'link')).trim();
    const link = mastodonLink(original);
    const text = plainText(tagText(block, 'description'));
    const publishedAt = Date.parse(tagText(block, 'pubDate'));
    if (!link || text.length < 20 || !Number.isFinite(publishedAt) || !isCuratedPost(text)) continue;
    let account = '';
    try {
      const url = new URL(original);
      const user = /^\/@([^/@]+)/.exec(url.pathname)?.[1] ?? '';
      account = user ? `@${user}@${url.hostname}` : url.hostname;
    } catch {
      account = 'Mastodon';
    }
    items.push({
      title: `Mastodon ${account}: ${clip(text, MAX_TITLE_CHARS)}`,
      link,
      description: text,
      publishedAt,
    });
  }
  return items;
}

function toRss(source: string, items: SocialItem[]): string {
  const now = Date.now();
  const seen = new Set<string>();
  const fresh = items
    .filter((item) => item.publishedAt <= now + 5 * 60 * 1000 && now - item.publishedAt <= MAX_AGE_MS)
    .filter((item) => {
      const key = item.description.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120);
      if (seen.has(key) || seen.has(item.link)) return false;
      seen.add(key);
      seen.add(item.link);
      return true;
    })
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, MAX_ITEMS);
  const channelTitle = source === 'bluesky' ? 'Bluesky posts about Nigeria' : 'Mastodon posts tagged #nigeria';
  const body = fresh.map((item) => `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="true">${escapeXml(item.link)}</guid>
      <pubDate>${new Date(item.publishedAt).toUTCString()}</pubDate>
      <description>${escapeXml(clip(item.description, 600))}</description>
    </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(channelTitle)}</title>
    <link>https://app.panoptes.space/</link>
    <description>${escapeXml(channelTitle)}. Public social media posts, unverified.</description>
${body}
  </channel>
</rss>
`;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const source = new URL(request.url).searchParams.get('source') ?? '';
  if (source !== 'bluesky' && source !== 'mastodon') {
    return new Response('Unknown source', { status: 400 });
  }
  try {
    const items = source === 'bluesky' ? await blueskyItems() : await mastodonItems();
    return new Response(toRss(source, items), {
      status: 200,
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=1800',
      },
    });
  } catch (error) {
    console.warn(`[nigeria-social-feed] ${source} failed:`, error instanceof Error ? error.message : String(error));
    return new Response('Social media source unavailable', {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
