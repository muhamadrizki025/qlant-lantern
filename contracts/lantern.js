// Lantern Log: a daily "light the lantern" check-in for Quantum Lantern (QLANT)
// on the Asentum testnet (chain 1423).
//
// Anyone can light their lantern once per UTC day. Lighting on consecutive
// days builds a streak. Each light earns "glow": 1 point, plus a bonus that
// grows with the QLANT the lighter holds (read live from the QLANT token).
// An optional short note is kept in a public ring of the latest 24 lights.
// If the contract holds QLANT ("lantern oil"), each light also pays a small,
// owner-set QLANT reward to holders of at least 1 QLANT, capped per call and
// skipped when the oil runs dry.
//
// Storage holds strings only. Addresses are lowercase 0x hex (msg.sender form).

const DAY_MS = 86400000n;
const RING = 24n;
const NOTE_MAX = 80;
const MAX_REWARD = 1000n * 10n ** 18n; // hard cap: 1,000 QLANT per light
const ONE_QLANT = 10n ** 18n;

function big(k) { return BigInt(storage.get(k) || '0'); }
function isHexAddr(a) { return typeof a === 'string' && /^0x[0-9a-f]{40}$/.test(a); }
function norm(a) { return String(a || '').toLowerCase(); }
function pad(n) { return n.toString().padStart(10, '0'); }
function owner() { return storage.get('owner') || ''; }
function onlyOwner() { assert(msg.sender === owner(), 'only the keeper can do this'); }
function token() {
  const t = storage.get('token');
  assert(t, 'lantern not initialised');
  return t;
}

// Holder bonus from the live QLANT balance (18 decimals).
function bonusFor(balance) {
  if (balance >= 100000n * ONE_QLANT) return 4n;
  if (balance >= 10000n * ONE_QLANT) return 3n;
  if (balance >= 1000n * ONE_QLANT) return 2n;
  if (balance > 0n) return 1n;
  return 0n;
}

function cleanNote(raw) {
  let s = String(raw == null ? '' : raw);
  // Drop control and bidi-override characters; keep plain text only.
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  s = s.trim();
  if (s.length > NOTE_MAX) s = s.slice(0, NOTE_MAX);
  return s;
}

function readLantern(who) {
  const raw = storage.get('l:' + who);
  if (!raw) return { lastDay: '-1', streak: '0', best: '0', lights: '0', glow: '0', first: '0' };
  return JSON.parse(raw);
}

({
  // Call once right after deploy. tokenAddr: QLANT contract; keeper: owner wallet.
  init(tokenAddr, keeper) {
    assert(!storage.has('owner'), 'already initialised');
    const t = norm(tokenAddr);
    const k = norm(keeper) || msg.sender;
    assert(isHexAddr(t), 'token must be an address');
    assert(isHexAddr(k), 'keeper must be an address');
    storage.set('owner', k);
    storage.set('token', t);
    storage.set('reward', '0');
    storage.set('lighters', '0');
    storage.set('lights', '0');
    storage.set('glow', '0');
    emit('LanternReady', { token: t, keeper: k });
  },

  light(note) {
    const t = token();
    const who = msg.sender;
    const day = chain.blockTimestamp / DAY_MS;
    const me = readLantern(who);
    const last = BigInt(me.lastDay);
    assert(last !== day, 'your lantern is already lit today');

    const isNew = me.lights === '0';
    const streak = last === day - 1n ? BigInt(me.streak) + 1n : 1n;
    const best = streak > BigInt(me.best) ? streak : BigInt(me.best);

    let bal = 0n;
    try { bal = BigInt(E(t).balanceOf(who) || '0'); } catch (e) { bal = 0n; }
    const bonus = bonusFor(bal);
    // Streak bonus: +1 glow per full week of streak, capped at +4.
    const weeks = streak / 7n > 4n ? 4n : streak / 7n;
    const gained = 1n + bonus + weeks;

    const next = {
      lastDay: day.toString(),
      streak: streak.toString(),
      best: best.toString(),
      lights: (BigInt(me.lights) + 1n).toString(),
      glow: (BigInt(me.glow) + gained).toString(),
      first: isNew ? chain.blockTimestamp.toString() : me.first,
    };
    storage.set('l:' + who, JSON.stringify(next));

    if (isNew) {
      const n = big('lighters');
      storage.set('who:' + pad(n), who);
      storage.set('lighters', (n + 1n).toString());
    }
    const total = big('lights');
    storage.set('lights', (total + 1n).toString());
    storage.set('glow', (big('glow') + gained).toString());

    const text = cleanNote(note);
    storage.set('ring:' + (total % RING).toString(), JSON.stringify({
      who, at: chain.blockTimestamp.toString(), block: chain.blockNumber.toString(),
      streak: streak.toString(), gained: gained.toString(), note: text,
    }));

    // Optional QLANT reward from the lantern's own balance.
    let paid = '0';
    const reward = big('reward');
    // Rewards go to QLANT holders only (>= 1 QLANT), which keeps fresh
    // throwaway addresses from draining the oil.
    if (reward > 0n && bal >= ONE_QLANT) {
      try {
        const oil = BigInt(E(t).balanceOf(msg.contractAddress) || '0');
        if (oil >= reward) {
          const ok = E(t).transfer(who, reward.toString());
          if (ok) paid = reward.toString();
        }
      } catch (e) { paid = '0'; }
    }

    emit('Lit', { who, day: day.toString(), streak: streak.toString(), gained: gained.toString(), paid, note: text });
    return JSON.stringify({ streak: next.streak, glow: next.glow, gained: gained.toString(), paid });
  },

  // Keeper: set the per-light QLANT reward (base units). 0 turns rewards off.
  setReward(amount) {
    onlyOwner();
    const a = BigInt(amount);
    assert(a >= 0n && a <= MAX_REWARD, 'reward out of range');
    storage.set('reward', a.toString());
    emit('RewardSet', { amount: a.toString() });
  },

  // Keeper: return unused oil (QLANT) to the keeper.
  drainOil(amount) {
    onlyOwner();
    const a = BigInt(amount);
    assert(a > 0n, 'amount must be positive');
    const ok = E(token()).transfer(owner(), a.toString());
    assert(ok, 'transfer failed');
    emit('OilDrained', { to: owner(), amount: a.toString() });
  },

  // Keeper: hand the keeper role to another address.
  setKeeper(next) {
    onlyOwner();
    const k = norm(next);
    assert(isHexAddr(k), 'keeper must be an address');
    storage.set('owner', k);
    emit('KeeperChanged', { keeper: k });
  },

  // ---- views (free) ----
  stats() {
    const t = storage.get('token') || '';
    let oil = '0';
    if (t) { try { oil = String(E(t).balanceOf(msg.contractAddress) || '0'); } catch (e) { oil = '0'; } }
    return JSON.stringify({
      token: t, keeper: owner(), reward: storage.get('reward') || '0', oil,
      lighters: storage.get('lighters') || '0', lights: storage.get('lights') || '0',
      glow: storage.get('glow') || '0', today: (chain.blockTimestamp / DAY_MS).toString(),
      now: chain.blockTimestamp.toString(),
    });
  },
  lanternOf(addr) {
    const me = readLantern(norm(addr));
    const today = chain.blockTimestamp / DAY_MS;
    const last = BigInt(me.lastDay);
    const alive = last === today || last === today - 1n;
    return JSON.stringify(Object.assign({}, me, {
      litToday: last === today, streakAlive: alive, currentStreak: alive ? me.streak : '0',
    }));
  },
  lighterCount() { return storage.get('lighters') || '0'; },
  // Page of lighters with their lantern records: start index, up to 50.
  lighters(start, count) {
    const total = big('lighters');
    let i = BigInt(start || 0);
    let c = BigInt(count || 25);
    if (c > 50n) c = 50n;
    const out = [];
    while (i < total && c > 0n) {
      const who = storage.get('who:' + pad(i));
      out.push(Object.assign({ who }, readLantern(who)));
      i += 1n; c -= 1n;
    }
    return JSON.stringify(out);
  },
  // Latest lights, newest first.
  recent() {
    const total = big('lights');
    const n = total < RING ? total : RING;
    const out = [];
    for (let k = 1n; k <= n; k += 1n) {
      const raw = storage.get('ring:' + ((total - k) % RING).toString());
      if (raw) out.push(JSON.parse(raw));
    }
    return JSON.stringify(out);
  },
  keeper() { return owner(); },
  token() { return storage.get('token') || ''; },
  reward() { return storage.get('reward') || '0'; },
})
