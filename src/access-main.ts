/** Panoptes access page: sign-in, access-code redemption, and guest keys. */

import './bootstrap/fonts-ubuntu.css';
import './bootstrap/abort-signal-fallbacks';
import './bootstrap/dom-fallbacks';
import {
  getClerkSessionToken,
  getCurrentClerkUser,
  initClerk,
  openSignIn,
  signOut,
  subscribeClerk,
} from '@/services/clerk';

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} missing`);
  return node as T;
}

function nextPath(): string {
  const next = new URLSearchParams(location.search).get('next') ?? '';
  return next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && !next.startsWith('/access') ? next : '/dashboard';
}

interface Status {
  allowed: boolean;
  signedIn: boolean;
  superadmin: boolean;
  guest: boolean;
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getClerkSessionToken().catch(() => null);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchStatus(): Promise<Status> {
  const response = await fetch('/api/access/status', {
    credentials: 'same-origin',
    headers: await authHeaders(),
    cache: 'no-store',
  });
  return response.json() as Promise<Status>;
}

function setMessage(id: string, text: string, kind: 'error' | 'ok' | '' = ''): void {
  const node = el(id);
  node.textContent = text;
  node.className = `msg${kind ? ` ${kind}` : ''}`;
}

async function render(): Promise<void> {
  const status = await fetchStatus().catch(() => null);
  el('loading').hidden = true;
  const user = getCurrentClerkUser();
  if (status?.allowed) {
    el('granted').hidden = false;
    el('gate').hidden = true;
    el('adminLink').hidden = !status.superadmin;
    return;
  }
  el('granted').hidden = true;
  el('gate').hidden = false;
  el('signedOut').hidden = Boolean(user);
  el('signedIn').hidden = !user;
  if (user) el('account').textContent = user.email || user.name || 'your account';
}

el('signIn').addEventListener('click', () => {
  void openSignIn();
});

for (const id of ['signOut', 'signOutGranted']) {
  el(id).addEventListener('click', () => {
    void signOut({ redirectUrl: '/access' });
  });
}

el('openDashboard').addEventListener('click', () => {
  location.assign(nextPath());
});

el('codeForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = el<HTMLButtonElement>('redeem');
  const code = el<HTMLInputElement>('code').value.trim();
  button.disabled = true;
  setMessage('codeMsg', 'Checking the access code…');
  try {
    const response = await fetch('/api/access/redeem', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ code }),
    });
    const result = await response.json().catch(() => ({})) as { ok?: boolean; reason?: string; error?: string };
    if (response.ok && result.ok) {
      setMessage('codeMsg', 'Access activated. Opening the dashboard…', 'ok');
      setTimeout(() => location.assign(nextPath()), 600);
      return;
    }
    const messages: Record<string, string> = {
      invalid: 'That access code is not valid or has been revoked.',
      expired: 'That access code has expired.',
      exhausted: 'That access code has reached its usage limit.',
    };
    setMessage('codeMsg', messages[result.reason ?? ''] ?? result.error ?? 'The access code could not be activated.', 'error');
  } catch {
    setMessage('codeMsg', 'The access service could not be reached. Try again.', 'error');
  } finally {
    button.disabled = false;
  }
});

el('guestForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = el<HTMLButtonElement>('useGuest');
  const key = el<HTMLInputElement>('guestKey').value.trim();
  button.disabled = true;
  setMessage('guestMsg', 'Checking the guest key…');
  try {
    const response = await fetch('/api/access/guest', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const result = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (response.ok && result.ok) {
      el<HTMLInputElement>('guestKey').value = '';
      setMessage('guestMsg', 'Guest key accepted. Opening the dashboard…', 'ok');
      setTimeout(() => location.assign(nextPath()), 600);
      return;
    }
    setMessage('guestMsg', result.error ?? 'The guest key was not accepted.', 'error');
  } catch {
    setMessage('guestMsg', 'The access service could not be reached. Try again.', 'error');
  } finally {
    button.disabled = false;
  }
});

async function boot(): Promise<void> {
  subscribeClerk(() => { void render(); });
  try {
    await initClerk();
  } catch {
    // Guest keys still work when sign-in is unavailable.
  }
  await render();
}

void boot();
