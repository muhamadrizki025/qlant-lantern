import { AsentumClient, AsentumWallet, AsentumContract, toHexAddress } from '@asentum/sdk';
import fs from 'fs';
const client = new AsentumClient('https://testnet.asentum.com');
const k = JSON.parse(fs.readFileSync(process.env.DEPLOYER_KEY_FILE || '.secrets/deployer.json'));
const w = AsentumWallet.fromSecretKey(client, k.secretKeyHex, k.publicKeyHex);
const src = fs.readFileSync('contracts/lantern.js', 'utf8');
const QLANT = 'ase1pfny0s084y72l2292tp00geuylq6nhrqfwfyan';
const KEEPER = 'ase1tks4hk3hf02ypxjca6swhkpptgj8ecstr29rhc';
// sign deploy + init together so nobody can init first
const d = await w.signDeploy({ source: src });
const i = await w.signCall({ to: d.contractAddress, method: 'init', args: [QLANT, KEEPER] });
const res = await w.sendBatch([d, i]);
console.log('contract', d.contractAddress, 'deployTx', d.hash, 'initTx', i.hash, JSON.stringify(res.results.map(r=>({a:r.accepted,reason:r.reason}))));
const r1 = await client.waitForReceipt(d.hash, { until: 'final', timeoutMs: 120000 });
const r2 = await client.waitForReceipt(i.hash, { until: 'final', timeoutMs: 120000 });
console.log('deploy ok', r1.success, r1.error||'', 'init ok', r2.success, r2.error||'', 'gas', r1.gasUsed, r2.gasUsed);
fs.writeFileSync('deployment.json', JSON.stringify({ network: 'asentum-testnet', chainId: 1423, lantern: d.contractAddress, deployTx: d.hash, initTx: i.hash, token: QLANT, keeper: KEEPER, deployer: w.address }, null, 2));
console.log(await client.view(d.contractAddress, 'stats', []));
