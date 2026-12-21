/** Panoptes superadmin page: invitations, access codes, and guest keys. */

import './bootstrap/fonts-ubuntu.css';
import './bootstrap/abort-signal-fallbacks';
import './bootstrap/dom-fallbacks';
import { getClerkSessionToken, initClerk } from '@/services/clerk';

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} missing`);
  return node as T;
}

const PLANS: Array<[string, string]> = [
  ['enterprise', 'All features (Enterprise)'],
  ['pro_business_monthly', 'Pro Business'],
  ['pro_monthly', 'Pro'],
  ['api_business', 'API Business'],
  ['api_starter', 'API Starter'],
];

interface Redemption { userId: string; redeemedAt: number; revokedAt: number | null }
interface CodeRow {
  id: string; label: string; prefix: string; planKey: string; expiresAt: number | null;
  maxUses: number; useCount: number; revokedAt: number | null; redemptions: Redemption[];
}
interface KeyRow {
  id: string; label: string; prefix: string; planKey: string; expiresAt: number | null;
  lastUsedAt: number | null; revokedAt: number | null;
}

async function call(body: Record<string, unknown>): Promise<{ status: number; data: any }> {
  const token = await getClerkSessionToken().catch(() => null);
  const response = await fetch('/api/access/admin', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

function message(id: string, text: string, kind: '' | 'ok' | 'error' = ''): void {
  const node = el(id);
  node.textContent = text;
  node.className = `msg${kind ? ` ${kind}` : ''}`;
}

function date(value: number | null): string {
  return value ? new Date(value).toLocaleDateString('en-US') : '—';
}

function expiryValue(id: string): number | undefined {
  const value = el<HTMLInputElement>(id).value;
  if (!value) return undefined;
  const time = new Date(`${value}T23:59:59`).getTime();
  return Number.isFinite(time) ? time : undefined;
}

function planName(planKey: string): string {
  return PLANS.find(([key]) => key === planKey)?.[1] ?? planKey;
}

function cell(row: HTMLTableRowElement, content: string | Node, className = ''): HTMLTableCellElement {
  const td = document.createElement('td');
  if (typeof content === 'string') td.textContent = content;
  else td.append(content);
  if (className) td.className = className;
  row.append(td);
  return td;
}

function actionButton(label: string, onClick: () => Promise<void>, danger = false): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `small${danger ? ' danger' : ''}`;
  button.textContent = label;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await onClick(); } finally { button.disabled = false; }
  });
  return button;
}

function showSecret(id: string, label: string, value: string): void {
  const node = el(id);
  node.replaceChildren();
  const note = document.createElement('div');
  note.className = 'muted';
  note.textContent = `${label} — copy it now. It is shown only once.`;
  const code = document.createElement('strong');
  code.textContent = value;
  const copy = actionButton('Copy', async () => {
    try { await navigator.clipboard.writeText(value); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy'; }
  });
  node.append(note, code, document.createElement('br'), copy);
  node.hidden = false;
}

async function refresh(): Promise<void> {
  const { status, data } = await call({ op: 'list' });
  if (status !== 200) {
    message('listMsg', data?.error ? `Could not load access records: ${data.error}` : 'Could not load access records.', 'error');
    return;
  }
  const codeRows = el('codeRows');
  codeRows.replaceChildren();
  for (const code of (data.codes ?? []) as CodeRow[]) {
    const row = document.createElement('tr');
    if (code.revokedAt) row.className = 'revoked';
    cell(row, code.label);
    cell(row, `${code.prefix}…`);
    cell(row, planName(code.planKey));
    cell(row, `${code.useCount} / ${code.maxUses}`);
    cell(row, date(code.expiresAt));
    const users = document.createElement('div');
    if (!code.redemptions.length) users.textContent = '—';
    for (const redemption of code.redemptions) {
      const line = document.createElement('div');
      line.textContent = `${redemption.userId}${redemption.revokedAt ? ' (revoked)' : ''}`;
      users.append(line);
    }
    cell(row, users);
    cell(row, code.revokedAt ? 'Revoked' : code.expiresAt && code.expiresAt <= Date.now() ? 'Expired' : 'Active');
    cell(row, code.revokedAt ? '' : actionButton('Revoke', async () => {
      if (!confirm(`Revoke "${code.label}"? Everyone who redeemed it loses the access it granted.`)) return;
      const result = await call({ op: 'revoke-code', id: code.id });
      if (result.status !== 200) message('listMsg', `Revoke failed: ${result.data?.error ?? result.status}`, 'error');
      await refresh();
    }, true));
    codeRows.append(row);
  }
  if (!(data.codes ?? []).length) {
    const row = document.createElement('tr');
    cell(row, 'No access codes yet.', 'muted').colSpan = 8;
    codeRows.append(row);
  }

  const keyRows = el('keyRows');
  keyRows.replaceChildren();
  for (const key of (data.keys ?? []) as KeyRow[]) {
    const row = document.createElement('tr');
    if (key.revokedAt) row.className = 'revoked';
    cell(row, key.label);
    cell(row, `${key.prefix}…`);
    cell(row, planName(key.planKey));
    cell(row, date(key.expiresAt));
    cell(row, date(key.lastUsedAt));
    cell(row, key.revokedAt ? 'Revoked' : key.expiresAt && key.expiresAt <= Date.now() ? 'Expired' : 'Active');
    cell(row, key.revokedAt ? '' : actionButton('Revoke', async () => {
      if (!confirm(`Revoke guest key "${key.label}"?`)) return;
      const result = await call({ op: 'revoke-key', id: key.id });
      if (result.status !== 200) message('listMsg', `Revoke failed: ${result.data?.error ?? result.status}`, 'error');
      await refresh();
    }, true));
    keyRows.append(row);
  }
  if (!(data.keys ?? []).length) {
    const row = document.createElement('tr');
    cell(row, 'No guest keys yet.', 'muted').colSpan = 7;
    keyRows.append(row);
  }
}

for (const id of ['codePlan', 'keyPlan']) {
  const select = el<HTMLSelectElement>(id);
  for (const [value, label] of PLANS) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
}

el('inviteForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = el<HTMLInputElement>('inviteEmail').value.trim();
  message('inviteMsg', 'Sending invitation…');
  const { data } = await call({ op: 'invite', email });
  if (data?.ok) {
    message('inviteMsg', `Invitation sent to ${email}.`, 'ok');
    el<HTMLInputElement>('inviteEmail').value = '';
  } else {
    message('inviteMsg', data?.error ?? 'The invitation could not be sent.', 'error');
  }
});

el('codeForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { status, data } = await call({
    op: 'create-code',
    label: el<HTMLInputElement>('codeLabel').value,
    planKey: el<HTMLSelectElement>('codePlan').value,
    maxUses: Number(el<HTMLInputElement>('codeUses').value || 1),
    expiresAt: expiryValue('codeExpiry'),
  });
  if (status === 200 && data?.code) {
    showSecret('codeSecret', 'Access code', data.code);
    el<HTMLFormElement>('codeForm').reset();
    await refresh();
  } else {
    showSecret('codeSecret', 'Could not create the access code', String(data?.error ?? status));
  }
});

el('keyForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { status, data } = await call({
    op: 'create-key',
    label: el<HTMLInputElement>('keyLabel').value,
    planKey: el<HTMLSelectElement>('keyPlan').value,
    expiresAt: expiryValue('keyExpiry'),
  });
  if (status === 200 && data?.key) {
    showSecret('keySecret', 'Guest key', data.key);
    el<HTMLFormElement>('keyForm').reset();
    await refresh();
  } else {
    showSecret('keySecret', 'Could not create the guest key', String(data?.error ?? status));
  }
});

el('userForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const targetUserId = el<HTMLInputElement>('targetUser').value.trim();
  if (!confirm(`Remove access-code access from ${targetUserId}?`)) return;
  const { status, data } = await call({ op: 'revoke-user', targetUserId });
  if (status === 200) {
    message('userMsg', `Removed ${data?.redemptions ?? 0} access-code grant(s) from ${targetUserId}.`, 'ok');
    await refresh();
  } else {
    message('userMsg', `Could not revoke access: ${data?.error ?? status}`, 'error');
  }
});

async function boot(): Promise<void> {
  try { await initClerk(); } catch { /* handled as denied below */ }
  const token = await getClerkSessionToken().catch(() => null);
  const response = await fetch('/api/access/status', {
    credentials: 'same-origin',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  }).catch(() => null);
  const status = response ? await response.json().catch(() => null) : null;
  el('loading').hidden = true;
  if (!status?.superadmin) {
    el('denied').hidden = false;
    return;
  }
  el('panel').hidden = false;
  await refresh();
}

void boot();
