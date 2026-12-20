import { toAse1, shortAse1 } from '@asentum/connect';

export function parseMaybe(v) {
  // Only decode JSON objects/arrays. Big integer strings (balances, supply)
  // must stay strings so BigInt() keeps every digit.
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (typeof v !== 'string') return v;
  const t = v.trim();
  if (!(t.startsWith('{') || t.startsWith('['))) return v;
  try { return JSON.parse(t); } catch { return v; }
}

export async function view(client, addr, method, args = []) {
  return parseMaybe(await client.view(addr, method, args));
}

const ONE = 10n ** 18n;
export function fmtQ(wei, digits = 2) {
  let v;
  try { v = BigInt(wei || '0'); } catch { return '0'; }
  const whole = v / ONE;
  const frac = v % ONE;
  const w = whole.toLocaleString('en-US');
  if (digits === 0 || (whole >= 1000000n)) return w;
  const f = (frac * 10n ** BigInt(digits) / ONE).toString().padStart(digits, '0').replace(/0+$/, '');
  return f ? `${w}.${f}` : w;
}

export function toWei(input) {
  const s = String(input || '').trim();
  if (!/^\d+(\.\d{0,18})?$/.test(s)) return null;
  const [i, f = ''] = s.split('.');
  const wei = BigInt(i) * ONE + BigInt((f + '0'.repeat(18)).slice(0, 18));
  return wei > 0n ? wei.toString() : null;
}

export function ase1(addr) {
  try { return toAse1(addr); } catch { return String(addr || ''); }
}
export function short(addr) {
  try { return shortAse1(ase1(addr)); } catch { return String(addr || '').slice(0, 12) + '…'; }
}

export function sameAddr(a, b) {
  if (!a || !b) return false;
  return ase1(a).toLowerCase() === ase1(b).toLowerCase();
}

// Stable 32-bit hash of an address, used to place its point on the lattice.
export function hash32(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function timeAgo(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Number(ms)) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return `${d} d ago`;
}

export function untilNextDay(nowMs, dayMs = 86400000) {
  const left = dayMs - (nowMs % dayMs);
  const h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000);
  return `${h} h ${m} min`;
}
