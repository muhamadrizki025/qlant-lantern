// Runs contracts on the real Asentum VM (vendored in @asentum/mcp's vm-worker).
import { Worker } from 'worker_threads';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const WORKER = require.resolve('@asentum/mcp/package.json').replace('package.json', 'dist/vm-worker.js');
export function runJob(job, timeoutMs = 20000) {
  return new Promise((res, rej) => {
    const w = new Worker(WORKER, { workerData: { job }, stdout: true, stderr: true });
    const t = setTimeout(() => { w.terminate(); rej(new Error('timeout')); }, timeoutMs);
    w.once('message', (m) => { clearTimeout(t); w.terminate(); m.type === 'result' ? res(m.result) : rej(new Error(m.error.message)); });
    w.once('error', (e) => { clearTimeout(t); rej(e); });
  });
}
