import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ConnectButton, useAsentum, useWallet, useContract, usePrimaryName } from '@asentum/connect';
import LanternCanvas from './LanternCanvas.jsx';
import { view, fmtQ, toWei, ase1, short, sameAddr, timeAgo, untilNextDay } from './chain.js';
import { QLANT, LANTERN, EXPLORER, QLANT_PAD_HEX, QLANT_CREATOR_HEX, REPO, DAY_MS, RPC } from './config.js';

const POLL = 15000;

function Addr({ a, you }) {
  const full = ase1(a);
  return (
    <a className="addr" href={`${EXPLORER}/address/${full}`} target="_blank" rel="noreferrer" title={full}>
      {short(full)}{you && <span className="you"> you</span>}
    </a>
  );
}

function useHeads() {
  const [h, setH] = useState(null);
  useEffect(() => {
    let alive = true;
    const tick = () => fetch(`${RPC}/v3/heads`).then(r => r.json()).then(j => alive && setH(j)).catch(() => {});
    tick(); const id = setInterval(tick, 6000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  return h;
}

export default function App() {
  const client = useAsentum();
  const { connected, ase1Address, address, openConnect } = useWallet();
  const { display: myName } = usePrimaryName();
  const lantern = useContract(LANTERN || QLANT);
  const qlant = useContract(QLANT);
  const heads = useHeads();

  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const [lighters, setLighters] = useState([]);
  const [holders, setHolders] = useState([]);
  const [token, setToken] = useState(null);
  const [me, setMe] = useState(null);
  const [myBal, setMyBal] = useState(null);
  const [loadErr, setLoadErr] = useState(null);

  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const [flare, setFlare] = useState(0);
  const [sendTo, setSendTo] = useState('');
  const [sendAmt, setSendAmt] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => { const id = setInterval(() => setNowMs(Date.now()), 30000); return () => clearInterval(id); }, []);

  const loadToken = useCallback(async () => {
    const [name, symbol, supply, count] = await Promise.all([
      view(client, QLANT, 'name'), view(client, QLANT, 'symbol'), view(client, QLANT, 'totalSupply'), view(client, QLANT, 'holderCount'),
    ]);
    setToken({ name, symbol, supply: String(supply) });
    const n = Math.min(Number(count) || 0, 200);
    const idx = Array.from({ length: n }, (_, i) => i);
    const rows = [];
    for (let i = 0; i < idx.length; i += 10) {
      const chunk = await Promise.all(idx.slice(i, i + 10).map(async (k) => {
        const who = await view(client, QLANT, 'holderAt', [String(k)]);
        if (!who) return null;
        const bal = await view(client, QLANT, 'balanceOf', [who]);
        return { who: String(who), bal: String(bal) };
      }));
      rows.push(...chunk.filter(Boolean));
    }
    rows.sort((a, b) => (BigInt(b.bal) > BigInt(a.bal) ? 1 : BigInt(b.bal) < BigInt(a.bal) ? -1 : 0));
    setHolders(rows.filter(r => BigInt(r.bal) > 0n));
  }, [client]);

  const loadLantern = useCallback(async () => {
    if (!LANTERN) return;
    const [s, r] = await Promise.all([view(client, LANTERN, 'stats'), view(client, LANTERN, 'recent')]);
    setStats(s); setRecent(Array.isArray(r) ? r : []);
    const total = Number(s?.lighters || 0); const all = [];
    for (let i = 0; i < total && i < 1000; i += 50) {
      const page = await view(client, LANTERN, 'lighters', [String(i), '50']);
      if (Array.isArray(page)) all.push(...page);
    }
    setLighters(all);
  }, [client]);

  const loadMe = useCallback(async () => {
    if (!connected || !address) { setMe(null); setMyBal(null); return; }
    const tasks = [view(client, QLANT, 'balanceOf', [address]).then(b => setMyBal(String(b)))];
    if (LANTERN) tasks.push(view(client, LANTERN, 'lanternOf', [address]).then(setMe));
    await Promise.all(tasks);
  }, [client, connected, address]);

  const refresh = useCallback(async () => {
    try { await Promise.all([loadLantern(), loadMe()]); setLoadErr(null); }
    catch (e) { setLoadErr('The testnet RPC did not answer. Retrying shortly.'); }
  }, [loadLantern, loadMe]);

  useEffect(() => { loadToken().catch(() => setLoadErr('The testnet RPC did not answer. Retrying shortly.')); }, [loadToken]);
  useEffect(() => { refresh(); const id = setInterval(refresh, POLL); return () => clearInterval(id); }, [refresh]);
  useEffect(() => { const id = setInterval(() => loadToken().catch(() => {}), 60000); return () => clearInterval(id); }, [loadToken]);

  const today = stats ? Number(stats.today) : Math.floor(nowMs / DAY_MS);
  const litToday = useMemo(() => lighters.filter(l => Number(l.lastDay) === today), [lighters, today]);
  const brightest = useMemo(() => [...lighters].sort((a, b) => Number(b.glow) - Number(a.glow) || Number(b.streak) - Number(a.streak)).slice(0, 20), [lighters]);
  const myHex = address ? String(address).toLowerCase() : null;
  const mineKey = myHex && litToday.find(l => sameAddr(l.who, myHex))?.who;
  const supply = token ? BigInt(token.supply) : 0n;

  async function light() {
    if (!connected) return openConnect();
    setBusy('light'); setMsg(null);
    try {
      const tx = await lantern.call('light', [note.trim()], '0', { gasLimit: 600000 });
      setMsg({ kind: 'wait', text: 'Signed. Waiting for the block…', tx });
      const rc = await client.waitReceipt(tx);
      if (!rc.success) throw new Error(String(rc.error || 'The transaction reverted.'));
      setFlare(f => f + 1); setNote('');
      setMsg({ kind: 'ok', text: 'Your lantern is lit for today.', tx });
      await refresh();
    } catch (e) {
      setMsg({ kind: 'err', text: friendly(e) });
    } finally { setBusy(null); }
  }

  async function send(e) {
    e.preventDefault();
    if (!connected) return openConnect();
    const wei = toWei(sendAmt);
    if (!wei) return setMsg({ kind: 'err', text: 'Enter an amount above zero, like 25 or 0.5.', where: 'send' });
    let to = sendTo.trim();
    setBusy('send'); setMsg(null);
    try {
      if (to.startsWith('@')) to = (await client.resolveRecipient(to)).address;
      if (!/^ase1[0-9a-z]{38}$/.test(to) && !/^0x[0-9a-fA-F]{40}$/.test(to)) throw new Error('That address does not look right. Use an ase1… address or an @name.');
      if (myBal && BigInt(wei) > BigInt(myBal)) throw new Error('That is more QLANT than this wallet holds.');
      const tx = await qlant.call('transfer', [to, wei], '0', { gasLimit: 400000 });
      setMsg({ kind: 'wait', text: 'Signed. Waiting for the block…', tx, where: 'send' });
      const rc = await client.waitReceipt(tx);
      if (!rc.success) throw new Error(String(rc.error || 'The transfer reverted.'));
      setMsg({ kind: 'ok', text: `Sent ${sendAmt} QLANT.`, tx, where: 'send' });
      setSendAmt(''); setSendTo('');
      await Promise.all([loadMe(), loadToken()]);
    } catch (err) {
      setMsg({ kind: 'err', text: friendly(err), where: 'send' });
    } finally { setBusy(null); }
  }

  const head = heads ? Number(heads.tip).toLocaleString('en-US') : '…';

  return (
    <div className="page">
      <header className="top">
        <a className="mark" href="./" aria-label="Quantum Lantern home">
          <svg width="22" height="28" viewBox="0 0 22 28" aria-hidden="true"><path d="M11 2c4 5 8 9 8 15a8 8 0 0 1-16 0C3 11 7 7 11 2z" fill="#F2A541"/></svg>
          <span>Quantum Lantern</span>
        </a>
        <div className="top-right">
          <span className="net" title="Asentum testnet, chain 1423"><i className="dot" />testnet · block {head}</span>
          <ConnectButton text="Connect wallet" bg="transparent" color="#EDE6D6" border="1px solid #3A414D" radius={999} />
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="stage">
            <LanternCanvas litKeys={litToday.map(l => l.who)} mine={mineKey} flare={flare} />
            <p className="stage-cap">{litToday.length === 0 ? 'No one has lit the lantern yet today.' : `${litToday.length} keeper${litToday.length === 1 ? '' : 's'} lit the lantern today. Each glowing point is one of them.`}</p>
          </div>

          <div className="act">
            <h1>Light the lantern, once a day.</h1>
            <p className="lede">Quantum Lantern is a daily check-in for the QLANT token on the post-quantum Asentum testnet. Light it on consecutive days to build a streak. Every light earns glow, and holding QLANT makes yours burn brighter.</p>

            {!LANTERN ? (
              <div className="panel"><p>The Lantern Log contract is not deployed yet. The holder board below already reads QLANT live.</p></div>
            ) : !connected ? (
              <div className="panel">
                <p>Connect the Asentum browser extension or your Telegram wallet (@AsentumBot) to light your lantern. Reading the board needs no wallet.</p>
                <button className="primary" onClick={openConnect}>Connect to light it</button>
              </div>
            ) : me?.litToday ? (
              <div className="panel lit">
                <p className="big">Lit for today{myName ? `, ${myName}` : ''}.</p>
                <p>Streak <b>{me.streak}</b> day{me.streak === '1' ? '' : 's'} · glow <b>{me.glow}</b> · best <b>{me.best}</b></p>
                <p className="muted">You can light it again in {untilNextDay(nowMs)} (the day turns at 00:00 UTC, 07:00 WIB).</p>
              </div>
            ) : (
              <div className="panel">
                {me && Number(me.lights) > 0 && (
                  <p className="muted">{me.streakAlive ? `Your streak is ${me.currentStreak} day${me.currentStreak === '1' ? '' : 's'}. Light it today to keep it.` : 'Your last streak went out. Today starts a new one.'}</p>
                )}
                <label htmlFor="note">A few words for the night sky (optional)</label>
                <input id="note" maxLength={80} value={note} onChange={e => setNote(e.target.value)} placeholder="gm from Karawang" />
                <button className="primary" onClick={light} disabled={busy === 'light'}>{busy === 'light' ? 'Lighting…' : 'Light my lantern'}</button>
                <p className="muted small">One signature, a tiny testnet fee. Glow: 1 per light, +1 to +4 for holding QLANT, +1 per full week of streak.</p>
              </div>
            )}
            {msg && msg.where !== 'send' && <Status m={msg} />}

            <dl className="facts">
              <div><dt>Lit today</dt><dd>{LANTERN ? litToday.length : '–'}</dd></div>
              <div><dt>Keepers</dt><dd>{stats ? stats.lighters : '–'}</dd></div>
              <div><dt>All lights</dt><dd>{stats ? stats.lights : '–'}</dd></div>
              <div><dt>QLANT holders</dt><dd>{holders.length || '–'}</dd></div>
            </dl>
            {loadErr && <p className="warn">{loadErr}</p>}
          </div>
        </section>

        <section className="sky">
          <h2>Notes under the lantern</h2>
          {recent.length === 0 ? (
            <p className="empty">Nothing here yet. The first person to light the lantern writes the first line.</p>
          ) : (
            <ol className="notes">
              {recent.map((r, i) => (
                <li key={r.who + r.at + i}>
                  <span className="when">{timeAgo(r.at, nowMs)}</span>
                  <Addr a={r.who} you={sameAddr(r.who, myHex)} />
                  <span className="note-text">{r.note || <i className="muted">lit without a word</i>}</span>
                  <span className="streak" title="streak in days">{r.streak}d</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="boards">
          <div className="board">
            <h2>Brightest keepers</h2>
            <p className="muted small">Ranked by total glow from the Lantern Log contract.</p>
            {brightest.length === 0 ? <p className="empty">No keepers yet.</p> : (
              <table>
                <thead><tr><th>#</th><th>Keeper</th><th className="num">Glow</th><th className="num">Streak</th><th className="num">Best</th></tr></thead>
                <tbody>{brightest.map((l, i) => {
                  const alive = Number(l.lastDay) >= today - 1;
                  return <tr key={l.who}><td>{i + 1}</td><td><Addr a={l.who} you={sameAddr(l.who, myHex)} /></td><td className="num">{l.glow}</td><td className="num">{alive ? l.streak : 0}</td><td className="num">{l.best}</td></tr>;
                })}</tbody>
              </table>
            )}
          </div>
          <div className="board">
            <h2>QLANT holders</h2>
            <p className="muted small">Read live from the token contract{token ? ` · supply ${fmtQ(token.supply, 0)} ${token.symbol}` : ''}.</p>
            {holders.length === 0 ? <p className="empty">Loading holders…</p> : (
              <table>
                <thead><tr><th>#</th><th>Holder</th><th className="num">QLANT</th><th className="num">Share</th></tr></thead>
                <tbody>{holders.slice(0, 25).map((h, i) => {
                  const share = supply > 0n ? Number((BigInt(h.bal) * 1000000n) / supply) / 10000 : 0;
                  const tag = sameAddr(h.who, QLANT_PAD_HEX) ? 'AsePad curve' : sameAddr(h.who, QLANT_CREATOR_HEX) ? 'creator' : null;
                  return <tr key={h.who}><td>{i + 1}</td><td><Addr a={h.who} you={sameAddr(h.who, myHex)} />{tag && <span className="tag">{tag}</span>}</td><td className="num">{fmtQ(h.bal)}</td><td className="num">{share < 0.0001 ? '<0.0001' : share.toFixed(4)}%</td></tr>;
                })}</tbody>
              </table>
            )}
          </div>
        </section>

        <section className="wallet">
          <div>
            <h2>Your QLANT</h2>
            {connected ? (
              <p className="bal"><span>{myBal == null ? '…' : fmtQ(myBal, 4)}</span> QLANT in <Addr a={ase1Address} /></p>
            ) : <p className="muted">Connect a wallet to see your balance and send QLANT.</p>}
            <p className="muted small">QLANT is still on its AsePad bonding curve. Buy or sell it on <a href="https://asepad.fun" target="_blank" rel="noreferrer">AsePad</a>; transfers between wallets work right here.</p>
          </div>
          <form onSubmit={send} className="send">
            <label htmlFor="to">Send to</label>
            <input id="to" value={sendTo} onChange={e => setSendTo(e.target.value)} placeholder="ase1… or @name" spellCheck={false} autoComplete="off" />
            <label htmlFor="amt">Amount</label>
            <input id="amt" value={sendAmt} onChange={e => setSendAmt(e.target.value)} placeholder="25" inputMode="decimal" />
            <button className="secondary" type="submit" disabled={busy === 'send'}>{busy === 'send' ? 'Sending…' : connected ? 'Send QLANT' : 'Connect to send'}</button>
            {msg && msg.where === 'send' && <Status m={msg} />}
          </form>
        </section>
      </main>

      <footer>
        <p>Asentum testnet (chain 1423). Test tokens only, no real value.</p>
        <p>
          QLANT token <a href={`${EXPLORER}/address/${QLANT}`} target="_blank" rel="noreferrer">{short(QLANT)}</a>
          {LANTERN && <> · Lantern Log <a href={`${EXPLORER}/address/${LANTERN}`} target="_blank" rel="noreferrer">{short(LANTERN)}</a></>}
          {' '}· <a href={REPO} target="_blank" rel="noreferrer">source on GitHub</a>
        </p>
      </footer>
    </div>
  );
}

function Status({ m }) {
  return (
    <p className={`status ${m.kind}`} role="status">
      {m.text}{m.tx && <> <a href={`${EXPLORER}/tx/${m.tx}`} target="_blank" rel="noreferrer">View transaction</a></>}
    </p>
  );
}

function friendly(e) {
  const s = String(e?.message || e || '');
  if (/already lit today/.test(s)) return 'Your lantern is already lit today. Come back after 00:00 UTC.';
  if (/reject|denied|cancel/i.test(s)) return 'The wallet request was declined. Nothing was sent.';
  if (/insufficient/i.test(s)) return 'Not enough balance for that. Test ASE for fees comes from the airdrop.asentum.com faucet.';
  if (/session/i.test(s)) return 'Your wallet session ended. Connect again and retry.';
  return s.replace(/^contract method '[^']*' failed: /, '') || 'Something went wrong. Try again.';
}
