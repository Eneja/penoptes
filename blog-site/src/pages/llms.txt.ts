import { getCollection } from 'astro:content';

export async function GET() {
  const guides = await getCollection('guides');
  const posts = (await getCollection('blog')).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
  );

  const lines = [
    '# Penoptes Blog',
    '',
    '> Analysis, practical guides, and methodology for real-time global intelligence, OSINT, geopolitics, markets, supply chains, and AI agents.',
    '',
    'Canonical blog index: https://app.penoptes.space/blog/',
    'RSS feed: https://app.penoptes.space/blog/rss.xml',
    'Author: https://app.penoptes.space/blog/authors/elie-habib/',
    '',
    '## Articles',
    '',
    ...posts.flatMap((post) => [
      `- [${post.data.title}](https://app.penoptes.space/blog/posts/${post.id}/): ${post.data.description}`,
      `  Published: ${post.data.pubDate.toISOString().slice(0, 10)}${post.data.modifiedDate ? `; updated: ${post.data.modifiedDate.toISOString().slice(0, 10)}` : ''}`,
    ]),
    '',
    '## Comparisons and buying guides',
    '',
    '- [Head-to-head and alternatives comparisons](https://app.penoptes.space/compare/)',
    '- [All audience buying guides](https://app.penoptes.space/blog/guides/)',
    ...guides.map(guide => `- [${guide.data.title}](https://app.penoptes.space/blog/${guide.id}/): ${guide.data.description}`),
    '',
    '## Related machine-readable resources',
    '',
    '- [Penoptes overview](https://app.penoptes.space/llms.txt)',
    '- [Extended platform reference](https://app.penoptes.space/llms-full.txt)',
    '- [Developer and API reference](https://app.penoptes.space/api/llms.txt)',
    '- [Global intelligence glossary](https://app.penoptes.space/blog/glossary/)',
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
