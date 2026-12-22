// The gaps found by the four-household month (21 Dec 2026), each with its opposite. Real Worker code and SQL, an in-memory
// database, and a model that is always out of allowance, so every answer here comes from code.
//
//   node --no-warnings evals/gaps.mjs
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from './load.mjs';

function d1(db) {
  const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args.map(fix)); return { success: true }; },
    first: async () => db.prepare(sql).get(...args.map(fix)) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args.map(fix)) }),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
let pass = 0, fail = 0;
const ok = (name, c, detail) => { if (c) pass++; else { fail++; console.log('  FAIL ' + name + (detail === undefined ? '' : ' ' + JSON.stringify(detail).slice(0, 300))); } };
const A = await loadAgent(['cleanProfile', 'clashOf', 'labelCheck', 'getProfile', 'quickReceipt', 'quickMeals']);

async function home(profile) {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), TEXT_MODEL: 'big', DELEGATE: 'off', ASSETS: { fetch: async () => new Response('') },
    AI: { run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } } };
  let cookie = '';
  const call = async (method, p, body) => {
    const res = await A.default.fetch(new Request('https://stocker.test' + p, { method, headers: { cookie, 'content-type': 'application/json', origin: 'https://stocker.test', 'x-today': '2026-12-21' }, body: body ? JSON.stringify(body) : undefined }), env);
    return { res, data: await res.json().catch(() => ({})) };
  };
  const login = await call('POST', '/api/login', { pin: 'test1234', name: 'Sam' });
  cookie = login.res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  await call('POST', '/api/profile', profile);
  const add = (name) => call('POST', '/api/apply', { source: 'hand', actions: [{ action: 'add', name, quantity: 1, unit: 'pack', area: 'Kitchen', category: 'Pantry' }] });
  return { env, call, add, say: async (text) => (await call('POST', '/api/chat', { text })).data.reply || '' };
}
const mom = (members, o = {}) => ({ personas: ['mom'], adults: 2, members, ...o });
const prod = (ingredients) => ({ ingredients, allergens: [], traces: [], cats: [], additives: [], labels: [], per100: null });

// ---- typed allergies: the label says it another way ----
{
  const h = await home(mom([{ name: 'Arjun', kind: 'child', allergies: ['chickpea', 'cashew'] }]));
  const p = await A.getProfile(h.env);
  for (const ing of ['gram flour, oil', 'chana flour, salt', 'besan, spices', 'chickpeas, oil']) ok('label: chickpea found in "' + ing + '"', A.labelCheck(prod(ing), p).status === 'warn', A.labelCheck(prod(ing), p));
  ok('label: kaju is cashew', A.labelCheck(prod('kaju, sugar'), p).status === 'warn');
  ok('opposite: wheat flour is not chickpea', A.labelCheck(prod('wheat flour, sugar'), p).status === 'ok');
  for (const n of ['Bhujia', 'Chole', 'Sev', 'Pakora Mix', 'Mysore Pak', 'Kaju Katli']) ok('name: ' + n + ' warns', !!A.clashOf(n, p, 'Kitchen'));
  ok('opposite: rice does not warn', !A.clashOf('Rice', p, 'Kitchen'));
}
// ---- celiac, and a baby at home ----
{
  const h = await home(mom([{ name: 'Priya', kind: 'adult', rules: ['Celiac'] }, { name: 'Anu', kind: 'baby' }]));
  const p = await A.getProfile(h.env);
  ok('soy sauce warns for celiac', A.clashOf('Soy Sauce', p, 'Kitchen')?.what === 'wheat');
  ok('broth and oats say "may"', A.clashOf('Chicken Broth', p, 'Kitchen')?.kind === 'maybe' && A.clashOf('Rolled Oats', p, 'Kitchen')?.kind === 'maybe');
  ok('opposite: gluten free oats, gluten free soy sauce, tamari, rice', !A.clashOf('Gluten Free Oats', p, 'Kitchen') && !A.clashOf('Gluten Free Soy Sauce', p, 'Kitchen') && !A.clashOf('Tamari', p, 'Kitchen')?.what?.includes('wheat') && !A.clashOf('Rice', p, 'Kitchen'));
  ok('honey warns with a baby at home', A.clashOf('Honey', p, 'Kitchen')?.kind === 'baby');
  for (const n of ['Soy Sauce', 'Honey', 'Chicken Broth']) await h.add(n);
  let r = await h.say('Can Priya have soy sauce?');
  ok('soy sauce answered by code', /celiac/i.test(r) && /^No\./.test(r), r);
  r = await h.say('Can the baby have honey?');
  ok('honey answered by code', /not for babies under 1/.test(r), r);
  r = await h.say('Is the chicken broth ok for Priya?');
  ok('broth: not a yes', /cannot say yes/i.test(r) && /may contain gluten/.test(r), r);
  r = await h.say('Can Priya have rice?');
  ok('opposite: rice is not refused', !/^No\b|cannot say yes/.test(r), r);
  const kept = (await h.call('GET', '/api/items')).data.items.find((i) => i.name === 'Honey');
  ok('the honey warning stays on the item', /under 1/.test(kept?.warn || ''), kept);
}
{
  const h = await home(mom([{ name: 'Leo', kind: 'child' }]));
  const p = await A.getProfile(h.env);
  ok('opposite: no baby, no honey warning', !A.clashOf('Honey', p, 'Kitchen'));
}
// ---- the backup bill reader ----
{
  const p = A.cleanProfile(mom([{ name: 'Priya', kind: 'adult', rules: ['Celiac'] }]));
  const out = A.quickReceipt('INSTACART\nGluten Free Bread 1 x $7.49\nChkn Nugz Dino 5LB 13.99\nMilk 3.99\nTax 1.10\nTotal 22.58', [], p);
  const names = out.actions.map((a) => a.name);
  ok('gluten free stays in the name', names.some((n) => /gluten free bread/i.test(n)), names);
  ok('and is not warned on', out.actions.every((a) => !/bread/i.test(a.name) || !a.warn), out.actions);
  ok('a line it cannot read is handed back', (out.unread || []).some((l) => /nugz/i.test(l)), out.unread);
  ok('opposite: tax and total are not handed back', !(out.unread || []).some((l) => /tax|total/i.test(l)), out.unread);
}
{
  const h = await home(mom([]));
  const r = (await h.call('POST', '/api/scan/text', { text: 'Gluten Free Bread 1 x $7.49\nBread 1 x $2.00' })).data;
  for (const a of r.actions) await h.call('POST', '/api/apply', { source: 'bill', actions: [a] });
  const items = (await h.call('GET', '/api/items')).data.items.map((i) => i.name);
  ok('saved as two different things', items.some((n) => /gluten free/i.test(n)) && items.includes('Bread'), items);
}
// ---- first run-out guess, and dinners ----
{
  const bill = 'Milk 1GAL 3.99';
  const days = (adults, kids) => A.quickReceipt(bill, [], A.cleanProfile(mom([], { adults, kids }))).actions[0].finishDays;
  ok('a home of five gets a shorter first guess than a home of one', days(2, 3) < days(1, 0), [days(2, 3), days(1, 0)]);
  const row = (name, category, i) => ({ id: i, name, category, area: 'Kitchen', qty: 1, unit: 'pack', bought: '2026-12-19', added: '2026-12-19', finish_days: 10, expiry: '2026-12-23', warn: '' });
  const meals = A.quickMeals([row('Ground Beef', 'Meat', 1), row('Bananas', 'Produce', 2), row('Rice', 'Pantry', 3)], null, '2026-12-21').meals.map((m) => m.name);
  ok('no bananas in a savory dinner', !meals.some((m) => /banana/i.test(m)), meals);
  const veg = A.quickMeals([row('Spinach', 'Produce', 2), row('Rice', 'Pantry', 3)], null, '2026-12-21').meals.map((m) => m.name);
  ok('opposite: spinach still counts', veg.some((m) => /spinach/i.test(m)), veg);
}
console.log('Gaps: ' + pass + ' of ' + (pass + fail));
process.exit(fail ? 1 : 0);
