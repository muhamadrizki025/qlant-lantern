import { validateContract } from '@asentum/mcp';
import { readFileSync } from 'fs';
const src = readFileSync(new URL('../contracts/lantern.js', import.meta.url), 'utf8');
const r = await validateContract(src, { initArgs: ['0x' + '33'.repeat(20), '0x' + '11'.repeat(20)], calls: [{ method: 'light', args: ['hi'] }, { method: 'stats', args: [] }, { method: 'recent', args: [] }], skipAutoCalls: true });
console.log(JSON.stringify({ ok: r.ok, summary: r.summary, findings: r.findings }, null, 1));
