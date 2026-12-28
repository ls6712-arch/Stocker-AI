// Every browser walk-through, one after another, each on a fresh server and database. Nothing reaches Cloudflare or a real model.
//   npm run test:browser              all of them
//   npm run test:browser -- e2e sub   only the ones named
// CHROME=/path/to/chrome picks the browser. A walk that fails is run once more: the sheet-flick timing check is the usual reason.
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { ROOT } from './load.mjs';

// walks on the stand-in server: name, script, port, extra settings
const STAND_IN = [
  ['e2e', 'evals/e2e/journey.cjs', 8811], ['cook', 'evals/cook-audit.cjs', 8826], ['waiting', 'evals/waiting-audit.cjs', 8827], ['welcome', 'evals/welcome-audit.cjs', 8813], ['signup', 'evals/signup-audit.cjs', 8812, { E2E_SIGNUP: '1', E2E_HOMES_MAX: '2' }],
  ['motion', 'evals/motion-audit.cjs', 8813, { E2E_SIGNUP: '1' }], ['scan', 'evals/scan-audit.cjs', 8814], ['pipeline', 'evals/pipeline-audit.cjs', 8815, { E2E_PIPELINE: 'owner' }],
  ['sub', 'evals/subscriber-audit.cjs', 8799], ['screens', 'evals/screens-audit.cjs', 8817], ['health', 'evals/health-audit.cjs', 8816], ['checks', 'evals/checks-audit.cjs', 8799],
  ['receipts', 'evals/receipts/audit.cjs', 8822], ['feedback', 'evals/feedback-audit.cjs', 8816], ['ingredients', 'evals/ingredients-audit.cjs', 8823], ['watch', 'evals/watch-audit.cjs', 8817], ['receipt-score', 'evals/receipt-score-audit.cjs', 8824], ['intro', 'evals/intro-audit.cjs', 8825, { E2E_SIGNUP: '1', E2E_PASSWORD: '1' }],
];
// walks on Cloudflare's local runtime (wrangler dev), each on an empty local database
const LOCAL = ['app-audit', 'uat-audit', 'finish-audit', 'compete-audit', 'less-audit', 'rules-audit', 'homes-audit', 'check-audit'];

const only = process.argv.slice(2);
const want = (n) => !only.length || only.includes(n) || only.includes(n.replace('-audit', ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const listening = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => { s.end(); ok(true); }); s.on('error', () => ok(false)); });
async function serve(cmd, args, port, env) {
  const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: 'ignore', detached: true });
  for (let i = 0; i < 90; i++) { if (await listening(port)) return p; await sleep(500); }
  throw new Error('no server on port ' + port);
}
async function stop(p, port) { try { process.kill(-p.pid); } catch {} for (let i = 0; i < 40 && (await listening(port)); i++) await sleep(250); }
function walk(script) {
  return new Promise((done) => {
    const p = spawn('node', ['--no-warnings', script], { cwd: ROOT });
    let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    const t = setTimeout(() => p.kill('SIGKILL'), 300000);
    p.on('close', (code) => { clearTimeout(t); done({ code, out }); });
  });
}
const failLines = (out) => out.split('\n').filter((l) => /^\s*(FAIL|✗)|Error:/.test(l)).slice(0, 8).join('\n');
// every check line that says FAIL counts, whatever the script's exit code says
const passed = (r) => r.code === 0 && !/^\s*FAIL/m.test(r.out);

const CONF = path.join(ROOT, 'wrangler.local.jsonc');
async function localWalk(name) {
  fs.rmSync(path.join(ROOT, '.wrangler'), { recursive: true, force: true });
  const made = spawnSync('npx', ['wrangler', 'd1', 'execute', 'pantry-keeper', '--local', '-c', CONF, '--file=schema.sql'], { cwd: ROOT, stdio: 'ignore' });
  if (made.status !== 0) throw new Error('could not make the local database');
  const p = await serve('npx', ['wrangler', 'dev', '-c', CONF, '--port', '8799', '--ip', '127.0.0.1'], 8799);
  try { return await walk('evals/' + name + '.cjs'); } finally { await stop(p, 8799); }
}
async function standInWalk([, script, port, env]) {
  const p = await serve('node', ['--no-warnings', 'evals/e2e/server.mjs', String(port)], port, env);
  try { return await walk(script); } finally { await stop(p, port); }
}

// the local runtime cannot reach the AI binding, so it runs from a copy of the settings without it
const devVars = path.join(ROOT, '.dev.vars'), hadVars = fs.existsSync(devVars);
fs.writeFileSync(CONF, fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8').replace('"ai": { "binding": "AI" },\n  "d1_databases"', '"d1_databases"').replace('"PASSWORD_SIGNIN": "on"', '"PASSWORD_SIGNIN": "off"')); // these walks come in by code; passwords have their own checks
if (!hadVars) fs.writeFileSync(devVars, 'APP_PIN=test1234\n');
const failed = [];
try {
  const jobs = STAND_IN.map((w) => [w[0], () => standInWalk(w)]).concat(LOCAL.map((n) => [n, () => localWalk(n)])).filter(([n]) => want(n));
  for (const [name, run] of jobs) {
    let r = await run(), again = '';
    if (!passed(r)) { const first = failLines(r.out); r = await run(); again = passed(r) ? ' (failed once, passed on a second run)\n' + first : ''; }
    console.log((passed(r) ? 'pass  ' : 'FAIL  ') + name + again);
    if (!passed(r)) { failed.push(name); console.log(failLines(r.out) || r.out.slice(-1500)); }
  }
  console.log(failed.length ? 'Browser walk-throughs failed: ' + failed.join(', ') : 'All ' + jobs.length + ' browser walk-throughs passed.');
} finally {
  fs.rmSync(CONF, { force: true });
  if (!hadVars) fs.rmSync(devVars, { force: true });
}
process.exit(failed.length ? 1 : 0);
