// The second-opinion pace (paceModel): what it should do, and what it should leave alone. No network, no model calls.
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from '../load.mjs';
const A = await loadAgent(['paceModel', 'paceFrom']);
const { paceModel, paceFrom } = A;
const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString().slice(0, 10);
const hist = (days, told = []) => days.map((d, i) => ({ bought: day(d), qty: 1, unit: 'pcs', ran_out: told.includes(i) ? day(days[i + 1] - 1) : null }));
let ok = 0, bad = 0;
const check = (name, pass, got) => { pass ? ok++ : bad++; if (!pass) console.log('FAIL ' + name + ' ' + JSON.stringify(got)); };
const run = (h, typical = 0) => paceModel(h, 1, 'pcs', typical);

const weekly = run(hist([0, 7, 14, 21, 28, 35]));
check('a steady week is read as about a week', weekly.days >= 5 && weekly.days <= 7, weekly);
const skipped = run(hist([0, 5, 10, 15, 25, 30]));
check('one missed receipt (a double gap) does not move a five-day pace', skipped.days >= 4 && skipped.days <= 5, skipped);
const many = run(hist([0, 10, 15, 25, 30, 40]));
check('half the receipts missing still finds five days', many.days <= 6, many);
check('where the median is fooled by it', paceFrom(hist([0, 10, 15, 25, 30, 40]), 1, 'pcs').days >= 9);
const slow = run(hist([0, 30, 60, 91, 120]), 30);
check('leave alone: a truly monthly thing stays monthly', slow.days >= 24 && slow.days <= 31, slow);
const told = run([0, 10, 20, 30].map((d, i) => ({ bought: day(d), qty: 1, unit: 'pcs', ran_out: i < 3 ? day(d + 10) : null })));
check('leave alone: "we\'re out" after ten days is never halved', told.days >= 8 && told.days <= 10, told);
check('nothing learned from a single purchase', run(hist([0])) === null);
check('nothing learned from two on the same day', run(hist([0, 0])) === null);
const odd = run(hist([0, 1, 400, 800]), 14);
check('wild gaps still give a number inside a year', odd.days >= 1 && odd.days <= 365, odd);
const topUp = run(hist([0, 3, 10, 17]));
check('leave alone: one early top-up does not halve a weekly pace', topUp.days >= 5 && topUp.days <= 7, topUp);
const mixed = run([{ bought: day(0), qty: 12, unit: 'pcs' }, { bought: day(7), qty: 1, unit: 'box' }, { bought: day(14), qty: 1, unit: 'box' }, { bought: day(21), qty: 1, unit: 'box' }]);
check('leave alone: a change of unit does not stretch the pace', mixed.days >= 5 && mixed.days <= 7, mixed);
const t = Date.now();
for (let i = 0; i < 40; i++) run(hist([0, 5, 11, 15, 21, 26, 30, 36, 41]), 6);
check('a forty-line receipt costs well under a second', Date.now() - t < 1000, Date.now() - t);
// ---- inside the real app: the trial counts, and changes nothing until it is switched on ----
function d1(db) {
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { db.prepare(sql).run(...args.map((v) => v ?? null)); return { success: true }; }, first: async () => db.prepare(sql).get(...args.map((v) => v ?? null)) ?? null, all: async () => ({ results: db.prepare(sql).all(...args.map((v) => v ?? null)) }) });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
const AI = { run: async () => ({ response: { intent: 'update', store: '', purchaseDate: '', currency: '', actions: [{ action: 'add', name: 'Milk', quantity: 1, unit: 'L', area: 'Kitchen', category: 'Dairy', daysToFinish: 10 }] } }) };
// days Milk is bought on: weekly, then a gap where a receipt went missing
async function live(extra, days) {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(ROOT + 'schema.sql', 'utf8'));
  const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), AI, TEXT_MODEL: 'fake', ASSETS: { fetch: async () => new Response('') }, ...extra };
  let cookie = '';
  const call = async (p, body, today) => A.default.fetch(new Request('https://stocker.test' + p, { method: 'POST', headers: { cookie, 'content-type': 'application/json', origin: 'https://stocker.test', 'x-today': today }, body: JSON.stringify(body) }), env, { waitUntil: () => {} });
  cookie = (await call('/api/login', { pin: 'test1234', name: 'Sam' }, day(0))).headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  for (const d of days) await call('/api/chat', { text: 'bought milk' }, day(d));
  const stat = (k) => db.prepare("SELECT COALESCE(SUM(CAST(v AS REAL)), 0) AS n FROM settings WHERE k LIKE ?").get('stat:' + k + ':%').n;
  return { pace: db.prepare("SELECT finish_days FROM items WHERE name_key = 'milk'").get().finish_days, rows: db.prepare('SELECT COUNT(*) AS n FROM purchases').get().n, stat };
}
const days = [0, 7, 21, 28, 42];
const off = await live({}, days), on = await live({ PACE_MODEL: 'on' }, days);
check('switched off, the app says what it always said', off.pace === paceFrom(hist(days), 1, 'pcs').days, off.pace);
check('switched on, the app uses the second opinion', on.pace < off.pace && on.pace >= 6 && on.pace <= 8, [on.pace, off.pace]);
check('repurchases after the second are counted', off.stat('trial_gap_n') === 3 && off.stat('trial_told_n') === 0, [off.stat('trial_gap_n'), off.stat('trial_told_n')]);
check('counting adds no purchases', off.rows === days.length, off.rows);
const two = await live({}, [0, 7]);
check('leave alone: nothing is counted before there is a pace to test', two.stat('trial_gap_n') === 0);
console.log('Pace model: ' + ok + ' of ' + (ok + bad) + ' checks');
process.exit(bad ? 1 : 0);
