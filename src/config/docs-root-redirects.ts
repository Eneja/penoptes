// Vercel runs Routing Middleware on Node.js as native ESM, which requires
// the import attribute to load a JSON module and includes that file.
import docsConfigJson from '../../docs/docs.json' with { type: 'json' };
import { stripTrailingSlashes } from '../../shared/strip-trailing-slashes.js';
// Upstream documentation lived on www.; on Penoptes the app host serves it.
const DOCS_ORIGIN = 'https://app.penoptes.space';

type DocsConfigLike = {
  navigation?: unknown;
  redirects?: Array<{ source: string; destination: string }>;
};

const VERCEL_OWNED_DOC_PATHS = new Set([
  '/about',
  '/api',
  '/changelog',
  '/contact',
  '/country-instability-index',
  '/dpa',
  '/eula',
  '/pricing',
  '/privacy',
  '/sandbox',
  '/support',
  '/terms',
]);

function normalizePath(path: string): string {
  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`;
  return stripTrailingSlashes(withLeadingSlash);
}

function addNavigationPages(node: unknown, routes: Map<string, string>): void {
  if (Array.isArray(node)) {
    for (const entry of node) addNavigationPages(entry, routes);
    return;
  }
  if (!node || typeof node !== 'object') return;

  for (const [key, value] of Object.entries(node)) {
    if (key === 'pages' && Array.isArray(value)) {
      for (const page of value) {
        if (typeof page === 'string') {
          const path = normalizePath(page);
          routes.set(path, `${DOCS_ORIGIN}/docs${path}`);
        } else {
          addNavigationPages(page, routes);
        }
      }
      continue;
    }
    addNavigationPages(value, routes);
  }
}

export function buildRootlessDocsRedirects(config: DocsConfigLike): Map<string, string> {
  const routes = new Map<string, string>();
  addNavigationPages(config.navigation, routes);

  for (const redirect of config.redirects ?? []) {
    const source = normalizePath(redirect.source);
    const destination = normalizePath(redirect.destination);
    routes.set(source, `${DOCS_ORIGIN}/docs${destination}`);
  }

  return routes;
}

export const ROOTLESS_DOC_REDIRECTS = buildRootlessDocsRedirects(
  docsConfigJson as DocsConfigLike
);

export function getRootlessDocsDestination(pathname: string): string | null {
  const path = normalizePath(pathname);
  if (VERCEL_OWNED_DOC_PATHS.has(path)) return null;
  return ROOTLESS_DOC_REDIRECTS.get(path) ?? null;
}
