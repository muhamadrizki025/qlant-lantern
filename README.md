# Quantum Lantern

A daily check-in dapp for the **QLANT** token on the **Asentum testnet** (chain 1423).

**Live:** https://muhamadrizki025.github.io/qlant-lantern/

Light the lantern once per UTC day from your Asentum wallet. Lighting on consecutive
days builds a streak. Every light earns *glow*: 1 point, plus 1 to 4 for holding QLANT
(read live from the token contract), plus 1 for every full week of streak. You can leave
a short note that shows under the lantern. The page also lists every QLANT holder,
read straight from the token, and lets you send QLANT to any `ase1…` address or `@name`.

The lantern itself is drawn as a lattice of points, a nod to the lattice cryptography
(ML-DSA-65 / Dilithium3) that signs every Asentum transaction. Each keeper who lit it
today lights one point.

## Contracts (Asentum testnet)

| What | Address |
|---|---|
| Lantern Log (this repo, `contracts/lantern.js`) | [`ase124glwkz08sfeg0py9du5d5tjvu7xshu3nlvzkl`](https://explorer.asentum.com/address/ase124glwkz08sfeg0py9du5d5tjvu7xshu3nlvzkl) |
| QLANT token (launched on AsePad) | [`ase1pfny0s084y72l2292tp00geuylq6nhrqfwfyan`](https://explorer.asentum.com/address/ase1pfny0s084y72l2292tp00geuylq6nhrqfwfyan) |

Asentum contracts are stored on chain as readable JavaScript, so the explorer shows the
exact source of both. The Lantern Log keeper is the QLANT creator wallet
`ase1tks4hk3hf02ypxjca6swhkpptgj8ecstr29rhc`.

## How it works

- **Contract** – `contracts/lantern.js`, plain JavaScript for the Asentum VM.
  - `light(note)` – once per UTC day per address; updates streak, best, lights and glow,
    keeps the last 24 lights in a ring with notes (control and bidi characters stripped,
    80 characters max). Reads the caller's QLANT balance with `E(token).balanceOf`.
  - Optional **lantern oil**: anyone can send QLANT to the contract; the keeper sets a
    per-light reward (`setReward`, hard cap 1,000 QLANT) that is paid only to holders of
    at least 1 QLANT and skipped silently when the oil runs dry. `drainOil` and
    `setKeeper` are keeper-only. Rewards are off (0) at launch.
  - Views (free): `stats`, `lanternOf(addr)`, `lighters(start, count)`, `recent`.
- **Frontend** – `app/`, React + Vite + [`@asentum/connect`](https://www.asentum.com/docs/guides/wallet-connect).
  Connects the Quantrix browser extension or the Telegram wallet (@AsentumBot, 6-digit
  pairing code). All reads go to the public RPC `https://testnet.asentum.com`, so the board
  works without a wallet. The built site is in `docs/` and served by GitHub Pages.

## Run it

```bash
npm install            # SDK + Asentum MCP (ships the real Asentum VM used by the tests)
node test/lantern.test.mjs   # contract tests on the real VM, mock token
node test/real-token.mjs     # contract against the deployed QLANT source and live storage
node test/validate.mjs       # Asentum validate_contract static + VM checks

cd app && npm install
VITE_LANTERN=ase124glwkz08sfeg0py9du5d5tjvu7xshu3nlvzkl npm run dev
```

## Security notes

Reviewed against the usual contract bug classes before deploy:

- **Init front-run** – deploy and `init` were signed together and submitted in one batch
  (consecutive nonces), so no one could initialise first. `init` refuses a second call.
- **Access control** – every state-changing admin method checks the keeper; all are covered
  by tests, including non-keeper attempts.
- **Reentrancy** – the Asentum chain rejects calls into a contract already on the call stack;
  state is written before the optional reward transfer anyway.
- **Reward drain** – rewards need at least 1 QLANT held, one light per address per day,
  a per-light hard cap, and a balance check before paying. A failed token call cannot revert
  the light.
- **Unbounded reads** – `lighters` pages are capped at 50, the notes ring at 24.
- **Note injection** – notes are stripped of control and direction-override characters on
  chain and rendered as text (never HTML) in the frontend.
- **Day boundary** – days are `floor(blockTimestamp / 86,400,000)` (UTC); a streak continues
  only when the previous light was exactly the day before.

This is a testnet project. Test ASE and QLANT have no monetary value.

## License

MIT
