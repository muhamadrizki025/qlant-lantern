// Lantern against the real deployed QLANT source, with its live storage for one holder.
import { readFileSync } from 'fs';
import { AsentumClient } from '@asentum/sdk';
import { runJob } from './vm.mjs';
const c = new AsentumClient('https://testnet.asentum.com');
const QL = 'ase1pfny0s084y72l2292tp00geuylq6nhrqfwfyan';
const qsrc = await c.getContractSource(QL);
const holder = await c.view(QL, 'holderAt', ['4']);
const keys = (qsrc.match(/const [A-Z_]+_KEY = '[^']+'|const [A-Z_]+_PREFIX = '[^']+'/g) || []);
console.log(keys.join('\n'));
const h = String(holder).toLowerCase();
const ks = ['genesis:done','curve:pad','balance:'+h];
const tokStore = {};
for (const k of ks) { const v = await c.getStorageAt(QL, k); if (v != null) tokStore[k] = String(v); }
console.log('loaded', Object.keys(tokStore));
const src = readFileSync(new URL('../contracts/lantern.js', import.meta.url), 'utf8');
const L = '0x' + '22'.repeat(20); const T = (await import('@asentum/sdk')).toHexAddress(QL);
const now = Date.now();
const st = (sender, method, args) => ({ kind: 'call', method, args, sender, value: '0', blockNumber: '2700000', blockTimestamp: String(now), gasLimit: '2000000', label: method });
const r = await runJob({ source: src, contractAddress: L, chainId: '1423', storage: {}, contracts: [{ address: T, source: qsrc, storage: tokStore }],
  steps: [{ kind: 'deploy', sender: h, value: '0', blockNumber: '2700000', blockTimestamp: String(now), gasLimit: '9000000', label: 'deploy' },
    st(h, 'init', [T, h]), st(h, 'light', ['lit with real QLANT']), st('0x' + '99'.repeat(20), 'light', ['no bag']), st(h, 'stats', [])] });
for (const s of r.steps) console.log(s.label, s.ok, s.ok ? String(s.returnValue).slice(0, 200) : s.error.message, s.gasUsed);
