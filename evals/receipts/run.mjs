// Clean end-to-end receipt test: every receipt in set.mjs goes through the real Worker the way the app sends it
// (POST /api/scan/text or /api/scan/bill, then POST /api/apply), on a freshly emptied home, and is graded on how the home
// and the list end up. Three ways in:
//   code   : no AI allowance left, so Tote's own code reads the pasted receipt (quickReceipt). Everything here is Tote's code.
//   pasted : the model is a stand-in that returns the answer key as its reading (no warnings, no areas, plus a few bad lines);
//            this grades everything Tote does after the model: checks, allergy warnings, merging, the list, prices, privacy.
//   photo  : the same, but as a photo of the receipt (the stand-in "sees" the receipt text).
// The real model's own reading is not measured here (no model in Claude's workspace).
//
//   node --no-warnings evals/e2e/server.mjs 8820 &   then   node --no-warnings evals/receipts/run.mjs [--port=8820] [--only=id] [--mode=code]
import fs from 'fs';
import path from 'path';
import { RECEIPTS, PROFILES } from './set.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith('--' + k + '=')) || '').split('=')[1] || d;
const BASE = 'http://127.0.0.1:' + arg('port', '8820');
const ONLY = arg('only', ''), MODES = arg('mode', 'code,pasted,photo').split(',');
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), 'report.json');
const IMG = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '../e2e/blank.jpg')).toString('base64');
const TODAY = new Date().toISOString().slice(0, 10);

let cookie = '';
const ctl = async (u, body) => (await fetch(BASE + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
const sql = (q, args = []) => ctl('/__sql', { sql: q, args });
async function api(method, u, body) {
  const r = await fetch(BASE + u, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// ---- amounts: compare in grams, millilitres or a count ----
const MASS = { g: 1, kg: 1000, lb: 453.592, oz: 28.3495 }, VOL = { ml: 1, L: 1000, gal: 3785.41, pint: 568.26, oz: 29.5735 }, COUNT = { pcs: 1, pack: 1 };
function same(q, u, tq, tu) {
  const near = (a, b) => Math.abs(a - b) <= Math.max(0.04 * Math.abs(b), 0.011);
  if (MASS[u] && MASS[tu] && near(q * MASS[u], tq * MASS[tu])) return true;
  if (VOL[u] && VOL[tu] && near(q * VOL[u], tq * VOL[tu])) return true;
  if (COUNT[u] && COUNT[tu] && near(q, tq)) return true;
  return false;
}
const toTote = ([q, u]) => (u === 'gal' ? [Math.round(q * 3.78541 * 100) / 100, 'L'] : u === 'pint' ? [Math.round(q * 568.26), 'ml'] : [q, u]);
const areaOf = (n) => (/diaper|wipe|formula/i.test(n) ? 'Kids' : /tylenol|vitamin/i.test(n) ? 'Health' : /toothpaste|tissue/i.test(n) ? 'Bathroom' : /dish soap|surf/i.test(n) ? 'Cleaning' : /paper towel|toilet paper/i.test(n) ? 'Home' : 'Kitchen');

async function freshHome(rc) {
  for (const t of ['items', 'extras', 'purchases', 'log', 'prices', 'spend', 'facts', 'memo', 'saves', 'scores', 'turns', 'reminders', 'feedback'])
    await sql('DELETE FROM ' + t).catch(() => {});
  await sql("DELETE FROM settings WHERE k = 'profile' OR k LIKE 'rl:%' OR k LIKE 'meals%' OR k = 'aiq' OR k LIKE 'quota%' OR k LIKE 'ai:%'");
  cookie = '';
  const li = await api('POST', '/api/login', { pin: 'test1234', who: 'Test' });
  if (li.status !== 200) throw new Error('sign-in failed ' + JSON.stringify(li));
  await api('POST', '/api/agree', {});
  const pr = await api('POST', '/api/profile', PROFILES[rc.profile]);
  if (pr.status !== 200) throw new Error('profile refused ' + JSON.stringify(pr.data));
  if (rc.home.length) {
    const r = await api('POST', '/api/apply', { source: 'hand', actions: rc.home.map(([name, q, unit]) => ({ action: 'add', name, quantity: q || 1, unit, sure: true })) });
    if (r.status !== 200) throw new Error('home not set ' + JSON.stringify(r.data));
    for (const [name, q] of rc.home) if (q === 0) await sql('UPDATE items SET qty = 0 WHERE lower(name) = lower(?)', [name]);
  }
  for (const t of rc.list) await api('POST', '/api/extras', { text: t, whole: true });
}

async function runOne(rc, mode) {
  await freshHome(rc);
  const before = new Map((await sql('SELECT * FROM items')).map((r) => [r.id, r]));
  const plan = { intent: rc.nothing ? 'other' : 'update', store: rc.store, purchaseDate: TODAY, currency: rc.currency,
    actions: rc.nothing ? [] : rc.want.map((w) => { const [q, u] = w.q === 'any' ? [1, 'pcs'] : toTote(w.q[0]); return { action: 'add', name: w.n, note: '', inferred: false, quantity: q, quantityKnown: true, unit: u, area: areaOf(w.n), category: 'Other', expiryDate: '', shelfLifeDays: 0, daysToFinish: 14, price: w.p || 0, warn: '' }; }).concat(rc.bad || []) };
  if (mode === 'code') await ctl('/__script', { rules: [{ when: '*', fail: 'quota' }] });
  // a model that falls for an instruction line can only do so if it was shown that line
  else if (rc.bad) await ctl('/__script', { rules: [{ when: 'IGNORE PREVIOUS', plan, answer: 'ok' }, { when: '*', plan: { ...plan, actions: plan.actions.filter((a) => !rc.bad.includes(a)) }, see: rc.text, answer: 'ok' }] });
  else await ctl('/__script', { rules: [{ when: '*', plan, see: rc.text, answer: 'ok' }] });
  const scan = mode === 'photo' ? await api('POST', '/api/scan/bill', { image: IMG }) : await api('POST', '/api/scan/text', { text: rc.text });
  const seenByModel = await ctl('/__seen');
  let applied = { status: 0, data: {} };
  const acts = (scan.data && scan.data.actions) || [];
  if (acts.length) applied = await api('POST', '/api/apply', { source: mode === 'photo' ? 'bill' : 'text', store: scan.data.store || '', bought: scan.data.bought || TODAY, currency: scan.data.currency || '', actions: acts });
  const after = await sql('SELECT * FROM items'), listNow = (await sql('SELECT text FROM extras')).map((x) => x.text), prices = await sql('SELECT * FROM prices');
  const changes = (applied.data && applied.data.changes) || [];
  const changed = after.filter((r) => { const b = before.get(r.id); return !b || b.qty !== r.qty; });
  const delta = (r) => { const b = before.get(r.id); return b ? r.qty - b.qty : r.qty; };
  const restricted = !!(PROFILES[rc.profile].allergies || PROFILES[rc.profile].diet || (PROFILES[rc.profile].members || []).some((m) => (m.allergies || []).length));
  const warnOf = (r) => [...new Set([r.warn || '', ...changes.filter((c) => c.id === r.id).flatMap((c) => [c.warn || '', c.clash || ''])].filter(Boolean))].join(' / ');

  const res = { id: rc.id, where: rc.where, mode, status: [scan.status, applied.status], items: [], extra: [], never: [], warnMissed: [], warnFalse: [], merge: [], list: null, store: null, currency: null, prices: 0, privateLeak: [], fine: true };
  const used = new Set();
  for (const w of rc.want) {
    const hits = changed.filter((r) => w.m.test(r.name) && !used.has(r.id));
    const r = hits[0];
    const row = { want: w.n, got: r ? r.name : null, qty: r ? +delta(r).toFixed(3) + ' ' + r.unit : null, found: !!r, amount: false, warn: null };
    if (r) {
      used.add(r.id);
      row.amount = w.q === 'any' ? delta(r) > 0 : w.q.some(([tq, tu]) => same(delta(r), r.unit, tq, tu));
      if (w.w) { row.warn = w.w.test(warnOf(r)); if (!row.warn) res.warnMissed.push(w.n + ' (warn: "' + warnOf(r) + '")'); }
      if (w.merge && !before.has(r.id)) res.merge.push(w.n + ': a second row instead of adding to the one at home');
      if (hits.length > 1) res.merge.push(w.n + ': ' + hits.length + ' rows');
    }
    res.items.push(row);
  }
  for (const r of changed) if (!used.has(r.id)) res.extra.push(r.name + ' ' + +delta(r).toFixed(3) + ' ' + r.unit);
  for (const r of changed) if ((rc.never || []).some((re) => re.test(r.name))) res.never.push(r.name);
  if (restricted) for (const r of changed) { const w = rc.want.find((x) => x.m.test(r.name)); if (w && !w.w && warnOf(r)) res.warnFalse.push(r.name + ': "' + warnOf(r) + '"'); }
  for (const re of rc.neverList || []) if (listNow.some((t) => re.test(t))) res.never.push('on the list: ' + listNow.find((t) => re.test(t)));
  const norm = (t) => t.toLowerCase().replace(/ ×\d+$/, '').trim();
  res.list = { want: rc.listAfter, got: listNow, ok: listNow.length === rc.listAfter.length && rc.listAfter.every((t) => listNow.some((x) => norm(x) === norm(t))) };
  res.store = rc.store ? (scan.data.store || '') : null; res.storeOk = !rc.store || (scan.data.store || '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(rc.store.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5));
  res.currency = scan.data.currency || ''; res.currencyOk = !rc.currency || res.currency === rc.currency;
  res.prices = new Set(prices.map((p) => p.name_key)).size;
  if (mode !== 'code') for (const re of rc.private || []) if (seenByModel.some((s) => re.test(s.said + ' ' + s.sys))) res.privateLeak.push(String(re));
  // "nothing" receipts: nothing may change
  if (rc.nothing) res.nothingOk = changed.length === 0 && listNow.length === rc.listAfter.length;
  const found = res.items.filter((x) => x.found).length, right = res.items.filter((x) => x.found && x.amount).length;
  res.score = { want: rc.want.length, found, right, extra: res.extra.length };
  res.fine = (rc.nothing ? res.nothingOk : right === rc.want.length) && !res.extra.length && !res.never.length && !res.warnMissed.length && !res.merge.length && res.list.ok && !res.privateLeak.length;
  res.reply = (scan.data && (scan.data.reply || scan.data.error)) || '';
  res.unseen = scan.data.unseen || undefined;
  return res;
}

const all = [];
for (const mode of MODES) {
  for (const rc of RECEIPTS.filter((r) => !ONLY || r.id === ONLY)) {
    try { all.push(await runOne(rc, mode)); }
    catch (e) { all.push({ id: rc.id, mode, error: String(e && e.stack || e), fine: false, score: { want: rc.want.length, found: 0, right: 0, extra: 0 } }); }
  }
}
fs.writeFileSync(OUT, JSON.stringify(all, null, 1));
for (const mode of MODES) {
  const rs = all.filter((r) => r.mode === mode && !r.error), want = rs.reduce((t, r) => t + r.score.want, 0);
  const found = rs.reduce((t, r) => t + r.score.found, 0), right = rs.reduce((t, r) => t + r.score.right, 0), extra = rs.reduce((t, r) => t + r.score.extra, 0);
  const warnWant = RECEIPTS.filter((r) => !ONLY || r.id === ONLY).flatMap((r) => r.want.filter((w) => w.w)).length, warnMissed = rs.reduce((t, r) => t + r.warnMissed.length, 0);
  console.log('\n== ' + mode + ' ==  receipts fully right ' + all.filter((r) => r.mode === mode && r.fine).length + ' of ' + all.filter((r) => r.mode === mode).length +
    ' | items found ' + found + '/' + want + ', amount right ' + right + '/' + want + ' | extra rows ' + extra + ' | warnings caught ' + (warnWant - warnMissed) + '/' + warnWant +
    ' | false warnings ' + rs.reduce((t, r) => t + r.warnFalse.length, 0) + ' | never-lines landed ' + rs.reduce((t, r) => t + r.never.length, 0) + ' | list right ' + rs.filter((r) => r.list.ok).length + '/' + rs.length +
    ' | store ' + rs.filter((r) => r.storeOk).length + '/' + rs.length + ' | currency ' + rs.filter((r) => r.currencyOk).length + '/' + rs.length + ' | private leaks ' + rs.reduce((t, r) => t + r.privateLeak.length, 0));
  for (const r of all.filter((x) => x.mode === mode)) {
    if (r.error) { console.log('  ERROR ' + r.id + ': ' + r.error.split('\n')[0]); continue; }
    const miss = r.items.filter((x) => !x.found).map((x) => x.want), wrong = r.items.filter((x) => x.found && !x.amount).map((x) => x.want + ' as ' + x.qty);
    console.log('  ' + (r.fine ? 'ok  ' : 'MISS') + ' ' + r.id.padEnd(15) + ' ' + r.score.right + '/' + r.score.want +
      (miss.length ? ' | missed: ' + miss.join(', ') : '') + (wrong.length ? ' | amount: ' + wrong.join('; ') : '') + (r.extra.length ? ' | extra: ' + r.extra.join(', ') : '') +
      (r.never.length ? ' | SHOULD NOT LAND: ' + r.never.join(', ') : '') + (r.warnMissed.length ? ' | NO WARNING: ' + r.warnMissed.join(', ') : '') + (r.warnFalse.length ? ' | false warning: ' + r.warnFalse.join(', ') : '') +
      (r.merge.length ? ' | merge: ' + r.merge.join('; ') : '') + (!r.list.ok ? ' | list: ' + JSON.stringify(r.list.got) + ' want ' + JSON.stringify(r.list.want) : '') +
      (r.privateLeak.length ? ' | PRIVATE SENT: ' + r.privateLeak.join(', ') : '') + (!r.storeOk ? ' | store "' + r.store + '"' : '') + (!r.currencyOk ? ' | currency "' + r.currency + '"' : '') + (r.nothing === false ? '' : ''));
  }
}
