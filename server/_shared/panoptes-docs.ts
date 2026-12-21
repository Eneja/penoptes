/**
 * Documentation origin for Panoptes.
 *
 * `/docs` is served by a separate Panoptes Mintlify project when
 * PANOPTES_DOCS_ORIGIN names it, for example `https://panoptes.mintlify.app`.
 * The upstream World Monitor documentation is never used. Until the Panoptes
 * project is configured, the app serves its own legal documents instead.
 */

const UPSTREAM_DOCS_HOST = 'worldmonitor.mintlify.dev';

export function panoptesDocsOrigin(): string | null {
  const raw = (process.env.PANOPTES_DOCS_ORIGIN ?? '').trim().replace(/\/+$/, '');
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return null;
    if (url.hostname === UPSTREAM_DOCS_HOST || url.hostname.endsWith(`.${UPSTREAM_DOCS_HOST}`)) return null;
    return url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, ''));
  } catch {
    return null;
  }
}

const LEGAL_DOCUMENTS: Record<string, string> = {
  privacy: '/legal/privacy.pdf',
  terms: '/legal/terms.pdf',
  eula: '/legal/eula.pdf',
  dpa: '/legal/dpa.pdf',
};

export function legalDocumentForDocsPath(pathname: string): string | null {
  const match = /^\/docs\/(?:zh\/)?(privacy|terms|eula|dpa)(?:\.md|\.mdx|\/)?$/.exec(pathname);
  return match?.[1] ? LEGAL_DOCUMENTS[match[1]] ?? null : null;
}

export function localDocsPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Documentation — Panoptes</title>
<style>
body{font-family:ui-monospace,'SF Mono',Menlo,monospace;background:#0a0a0a;color:#e8e8e8;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem}
main{max-width:560px;background:#111;border:1px solid #242424;padding:2rem}
h1{font-size:1.1rem}
p,li{font-size:.85rem;line-height:1.6;color:#b5b5b5}
a{color:#4fb393}
</style>
</head>
<body>
<main>
<h1>Panoptes documentation</h1>
<p>The Panoptes documentation site is not connected to this deployment yet. These documents are available now:</p>
<ul>
<li><a href="/legal/terms.pdf">Terms of Service</a></li>
<li><a href="/legal/eula.pdf">End User License Agreement</a></li>
<li><a href="/legal/privacy.pdf">Privacy Policy</a></li>
<li><a href="/legal/dpa.pdf">Data Processing Agreement</a></li>
<li><a href="https://github.com/Eneja/panoptes">Source code on GitHub</a></li>
</ul>
<p><a href="/dashboard">Open the dashboard</a></p>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
