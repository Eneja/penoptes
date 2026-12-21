export type Density = 'comfortable' | 'compact';

const STORAGE_KEY = 'wm-density';
const EVENT_NAME = 'wm-density-changed';

const ALLOWED: Density[] = ['comfortable', 'compact'];

export function getDensity(): Density {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && ALLOWED.includes(raw as Density)) return raw as Density;
  } catch {
    // ignore
  }
  return 'comfortable';
}

export function setDensity(density: Density): void {
  const safe = ALLOWED.includes(density) ? density : 'comfortable';
  try {
    localStorage.setItem(STORAGE_KEY, safe);
  } catch {
    // ignore
  }
  applyDensity(safe);
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { density: safe } }));
}

export function applyDensity(density?: Density): void {
  if (typeof document === 'undefined') return;
  const resolved = density ?? getDensity();
  if (resolved === 'compact') {
    document.documentElement.dataset.density = 'compact';
  } else {
    // Comfortable is the stylesheet default; drop the attribute so the
    // :root spacing applies.
    delete document.documentElement.dataset.density;
  }
}
