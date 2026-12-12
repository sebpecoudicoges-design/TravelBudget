import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const forms = new Map([
  ['whats-left-waitlist', 'waitlist'],
  ['travelbudget-alpha', 'alpha'],
]);
const cutoffMs = 90 * 24 * 60 * 60 * 1000;
const keyPattern = /^(alpha|waitlist)\/([0-9]{13})-[a-zA-Z0-9_-]{1,100}$/;
const select = (value, allowed) => allowed.includes(value) ? value : null;
export const pageSize = 30;

export async function openEnrollmentArchive() {
  // Configure this secret for Functions and Production only. Preview tests use an isolated store.
  const value = globalThis.Netlify?.env?.get('WL_SUPPORT_INTAKE_ENCRYPTION_KEY');
  if (!/^[0-9a-f]{64}$/i.test(value || '')) return null;
  const { getStore } = await import('@netlify/blobs');
  return { store: getStore({ name:'whats-left-support-enrollment-v1', consistency:'strong' }), secret: Buffer.from(value, 'hex') };
}

function envelope(record, key, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  cipher.setAAD(Buffer.from(key));
  const data = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

function unpack(value, key, secret) {
  const packed = Buffer.from(value, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', secret, packed.subarray(0, 12));
  decipher.setAAD(Buffer.from(key));
  decipher.setAuthTag(packed.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString('utf8'));
}

export function normalizeEnrollment(payload, now) {
  // Netlify's signature-verified event supplies the form name, not a user-defined field.
  const list = forms.get(payload?.form_name);
  const id = payload?.id, data = payload?.data;
  const received = typeof payload?.created_at === 'string' ? Date.parse(payload.created_at) : NaN;
  if (!list || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id) ||
      !Number.isFinite(received) || received > now + 300000 || received < now - cutoffMs || received < 1000000000000) return null;
  const email = typeof data?.email === 'string' ? data.email.trim() : '';
  if (data?.['bot-field'] || !email || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return null;
  const entry = { email, receivedAt: new Date(received).toISOString() };
  if (list === 'waitlist') {
    entry.preference = select(data.preference, ['beta','launch','both']);
    entry.source = select(data.source, ['instagram','tiktok','direct']);
  } else entry.language = select(data.language, ['fr','en','es']);
  return { key: `${list}/${received}-${id}`, entry };
}

export async function storeEnrollment({ store, secret }, { key, entry }) {
  await store.set(key, envelope(entry, key, secret), { onlyIfNew:true });
}

function matches(key, now, expired) {
  const match = keyPattern.exec(key);
  return Boolean(match && ((Number(match[2]) < now - cutoffMs) === expired));
}

export async function readEnrollmentPage({ store, secret }, list, offset, now = Date.now()) {
  const { blobs } = await store.list({ prefix:`${list}/` });
  const keys = blobs.map(({ key }) => key).filter(key => matches(key, now, false)).sort().reverse();
  const batch = keys.slice(offset, offset + pageSize + 1);
  return (await Promise.all(batch.map(async key => {
    const value = await store.get(key);
    return value === null ? null : unpack(value, key, secret);
  }))).filter(Boolean);
}

export async function expireEnrollment({ store }, now = Date.now()) {
  for (const list of forms.values()) {
    for await (const { blobs } of store.list({ prefix:`${list}/`, paginate:true })) {
      for (const { key } of blobs) if (matches(key, now, true)) await store.delete(key);
    }
  }
}
