/**
 * Nigeria focus for the AI insights brief.
 *
 * Panoptes leads with Nigeria. The insights selection keeps the normal
 * importance ranking, then makes sure most of the top stories are about
 * Nigeria, including Nigerian news and Nigerian social media posts, while a
 * few slots stay open for major events elsewhere.
 */

export const NIGERIA_SOURCE_NAMES = new Set([
  'Premium Times',
  'Vanguard Nigeria',
  'Channels TV',
  'Daily Trust',
  'ThisDay',
  'Punch Newspapers',
  'Sahara Reporters',
  'Nairametrics',
  'BusinessDay Nigeria',
  'Nigerian Tribune',
  'Leadership Nigeria',
  'Legit.ng',
  'Ripples Nigeria',
  'ICIR Nigeria',
  'Google News Nigeria',
  'Channels Television (YouTube)',
  'Bluesky Nigeria',
  'Mastodon #nigeria',
]);

export const NIGERIA_SOCIAL_SOURCE_NAMES = new Set([
  'Channels Television (YouTube)',
  'Bluesky Nigeria',
  'Mastodon #nigeria',
]);

const NIGERIA_TEXT = /\b(nigeria|nigerian|nigerians|naira|lagos|abuja|kano|ibadan|port harcourt|kaduna|benin city|enugu|maiduguri|jos|ilorin|onitsha|owerri|calabar|uyo|warri|sokoto|borno|zamfara|katsina|niger delta|tinubu|inec|nnpc|cbn|boko haram|iswap|efcc|asuu|apc|pdp)\b/i;

/** True when a story is about Nigeria or comes from a Nigerian source. */
export function isNigeriaStory(story) {
  if (!story || typeof story !== 'object') return false;
  const sources = [story.primarySource, story.source, ...(Array.isArray(story.sources) ? story.sources : [])]
    .filter((source) => typeof source === 'string' && source);
  const text = [
    story.primaryTitle,
    story.title,
    story.snippet,
    ...(Array.isArray(story.memberTitles) ? story.memberTitles : []),
  ].filter((value) => typeof value === 'string').join(' ');
  // The Channels Television YouTube channel also posts about other countries,
  // so a story that rests only on it must name Nigeria or a Nigerian place.
  const onlyYouTube = sources.length > 0 && sources.every((source) => source === 'Channels Television (YouTube)');
  if (!onlyYouTube && sources.some((source) => NIGERIA_SOURCE_NAMES.has(source))) return true;
  return NIGERIA_TEXT.test(text);
}

/** True when a story comes only from Nigerian social media sources. */
export function isNigeriaSocialStory(story) {
  const sources = [story?.primarySource, ...(Array.isArray(story?.sources) ? story.sources : [])]
    .filter((source) => typeof source === 'string' && source);
  return sources.length > 0 && sources.every((source) => NIGERIA_SOCIAL_SOURCE_NAMES.has(source));
}

/**
 * Reorders and refills a ranked story list so Nigerian stories lead it.
 *
 * @param ranked stories chosen by the normal ranking, best first
 * @param pool a larger ranked list from the same ranking, used to find
 *   Nigerian stories that the short list left out
 * @param maxCount size of the returned list
 * @param nigeriaShare share of the list reserved for Nigerian stories
 */
export function focusStoriesOnNigeria(ranked, pool, maxCount = 8, nigeriaShare = 0.75) {
  const target = Math.min(maxCount, Math.ceil(maxCount * nigeriaShare));
  const seen = new Set();
  const candidates = [];
  for (const story of [...(ranked ?? []), ...(pool ?? [])]) {
    const key = story?.primaryTitle ?? story?.title ?? '';
    if (!key || seen.has(key)) continue;
    seen.add(key);
    candidates.push(story);
  }
  const nigerian = candidates.filter(isNigeriaStory);
  const others = (ranked ?? []).filter((story) => !isNigeriaStory(story));
  const chosenNigeria = nigerian.slice(0, target);
  // Keep at least one social media story when one exists, so social reports
  // reach the brief alongside news coverage.
  const social = nigerian.find(isNigeriaSocialStory);
  if (social && chosenNigeria.length > 0 && !chosenNigeria.some(isNigeriaSocialStory)) {
    chosenNigeria[chosenNigeria.length - 1] = social;
  }
  const result = [...chosenNigeria, ...others];
  for (const story of candidates) {
    if (result.length >= maxCount) break;
    if (!result.includes(story)) result.push(story);
  }
  return result.slice(0, maxCount);
}
