import { readFileSync } from 'fs';
import assert from 'assert/strict';
import { runJob } from './vm.mjs';
const src = readFileSync(new URL('../contracts/lantern.js', import.meta.url), 'utf8');
const tok = readFileSync(new URL('./mock-token.js', import.meta.url), 'utf8');
const L = '0x' + '22'.repeat(20), T = '0x' + '33'.repeat(20);
const KEEP = '0x' + 'aa'.repeat(20), ALICE = '0x' + 'a1'.repeat(20), BOB = '0x' + 'b0'.repeat(20), EVE = '0x' + 'ee'.repeat(20);
const DAY = 86400000n; const D0 = 20440n * DAY + 3600000n; // a fixed UTC day
const Q = (n) => (BigInt(n) * 10n ** 18n).toString();
let bn = 1000;
const step = (sender, method, args = [], ts = D0) => ({ kind: 'call', method, args, sender, value: '0', blockNumber: String(bn++), blockTimestamp: String(ts), gasLimit: '2000000', label: method });
async function run(steps, tokenStorage = {}) {
  const job = { source: src, contractAddress: L, chainId: '1423', storage: {}, contracts: [{ address: T, source: tok, storage: tokenStorage }],
    steps: [{ kind: 'deploy', sender: KEEP, value: '0', blockNumber: '999', blockTimestamp: String(D0), gasLimit: String(2000000n + 32000n + 200n * BigInt(src.length)), label: 'deploy' }, ...steps] };
  const r = await runJob(job);
  return r.steps.slice(1);
}
const ok = (s) => { if (!s.ok) throw new Error(s.label + ': ' + s.error?.message); return s; };
const err = (s, re) => { assert.equal(s.ok, false, s.label + ' should fail'); assert.match(s.error.message, re); };
let passed = 0; const t = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await t('init once, second init rejected, bad token rejected', async () => {
  const r = await run([step(KEEP, 'init', [T, KEEP]), step(EVE, 'init', [T, EVE])]);
  ok(r[0]); err(r[1], /already initialised/);
  const r2 = await run([step(KEEP, 'init', ['nope', KEEP])]); err(r2[0], /token must be an address/);
  const r3 = await run([step(ALICE, 'light', ['hi'])]); err(r3[0], /not initialised/);
});

await t('light once per day, streak builds on consecutive days, breaks after a gap', async () => {
  const r = await run([
    step(KEEP, 'init', [T, KEEP]),
    step(ALICE, 'light', ['first light'], D0),
    step(ALICE, 'light', ['again'], D0 + 1000n),
    step(ALICE, 'light', [''], D0 + DAY),
    step(ALICE, 'light', [''], D0 + 2n * DAY),
    step(ALICE, 'light', [''], D0 + 4n * DAY), // gap
    step(ALICE, 'lanternOf', [ALICE], D0 + 4n * DAY),
    step(ALICE, 'lanternOf', [ALICE], D0 + 6n * DAY),
  ]);
  ok(r[1]); err(r[2], /already lit today/);
  assert.equal(JSON.parse(ok(r[3]).returnValue).streak, '2');
  assert.equal(JSON.parse(ok(r[4]).returnValue).streak, '3');
  assert.equal(JSON.parse(ok(r[5]).returnValue).streak, '1');
  const me = JSON.parse(ok(r[6]).returnValue);
  assert.equal(me.best, '3'); assert.equal(me.lights, '4'); assert.equal(me.litToday, true); assert.equal(me.glow, '4');
  const later = JSON.parse(ok(r[7]).returnValue);
  assert.equal(later.streakAlive, false); assert.equal(later.currentStreak, '0');
});

await t('holder bonus from live QLANT balance; week streak bonus', async () => {
  const steps = [step(KEEP, 'init', [T, KEEP])];
  for (let d = 0n; d < 7n; d++) steps.push(step(ALICE, 'light', [''], D0 + d * DAY));
  steps.push(step(BOB, 'light', [''], D0));
  const r = await run(steps, { ['b:' + BOB]: Q(10000), ['b:' + ALICE]: '0' });
  r.forEach(ok);
  assert.equal(JSON.parse(r[7].returnValue).gained, '2'); // day 7: 1 + 0 + 1 week
  assert.equal(JSON.parse(r[8].returnValue).gained, '4'); // 1 + tier3
});

await t('notes are cleaned and capped; ring keeps newest 24, newest first', async () => {
  const steps = [step(KEEP, 'init', [T, KEEP])];
  for (let i = 0; i < 30; i++) steps.push(step('0x' + (i + 1).toString(16).padStart(40, '0'), 'light', ['n' + i + '\u202e\u0007' + 'x'.repeat(100)]));
  steps.push(step(KEEP, 'recent'), step(KEEP, 'lighters', ['0', '100']), step(KEEP, 'stats'));
  const r = await run(steps);
  r.forEach(ok);
  const rec = JSON.parse(r[31].returnValue);
  assert.equal(rec.length, 24); assert.ok(rec[0].note.startsWith('n29')); assert.equal(rec[0].note.length, 80);
  assert.ok(!/[\u202e\u0007]/.test(rec[0].note));
  assert.equal(JSON.parse(r[32].returnValue).length, 30 > 50 ? 50 : 30);
  const st = JSON.parse(r[33].returnValue); assert.equal(st.lighters, '30'); assert.equal(st.lights, '30');
});

await t('keeper-only admin; reward paid from oil, skipped when dry, capped', async () => {
  const r = await run([
    step(KEEP, 'init', [T, KEEP]),
    step(EVE, 'setReward', [Q(5)]),
    step(EVE, 'drainOil', ['1']),
    step(EVE, 'setKeeper', [EVE]),
    step(KEEP, 'setReward', [Q(1001)]),
    step(KEEP, 'setReward', [Q(5)]),
    step(ALICE, 'light', ['']),
    step(BOB, 'light', ['']), // oil now 3 < 5 -> no pay, still lit
    step(KEEP, 'drainOil', [Q(3)]),
  ], { ['b:' + L]: Q(8), ['b:' + ALICE]: Q(1), ['b:' + BOB]: Q(1) });
  err(r[1], /only the keeper/); err(r[2], /only the keeper/); err(r[3], /only the keeper/); err(r[4], /out of range/);
  ok(r[5]);
  assert.equal(JSON.parse(ok(r[6]).returnValue).paid, Q(5));
  assert.equal(JSON.parse(ok(r[7]).returnValue).paid, '0');
  ok(r[8]);
});

await t('non-holders light but get no reward', async () => {
  const r = await run([step(KEEP, 'init', [T, KEEP]), step(KEEP, 'setReward', [Q(1)]), step(EVE, 'light', [''])], { ['b:' + L]: Q(8) });
  assert.equal(JSON.parse(ok(r[2]).returnValue).paid, '0');
});

await t('gas stays modest for a light', async () => {
  const r = await run([step(KEEP, 'init', [T, KEEP]), step(ALICE, 'light', ['hello lantern'])]);
  console.log('   gas init', r[0].gasUsed, 'light', r[1].gasUsed);
  assert.ok(BigInt(r[1].gasUsed) < 400000n);
});
console.log(passed + ' tests passed');
