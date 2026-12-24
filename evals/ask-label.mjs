// "Can Leo have the trail mix?" answered from the ingredient list behind the thing at home: a pack scanned by barcode, or products
// matched to a receipt line. The real Worker, routes and database, with a stand-in product database and no model.
//   node --no-warnings evals/ask-label.mjs
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from './load.mjs';
const A = await loadAgent(['cleanProfile', 'receiptLines', 'quickReceipt', 'unhail']);
const DAY = '2026-12-23'; let pass = 0, n = 0;
const ok = (name, c, got) => { n++; if (c) pass++; else console.log('  FAIL ' + name + '  ' + JSON.stringify(got ?? '').slice(0, 700)); };
const d1 = (db) => { const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v); const st = (q, a = []) => ({ bind: (...x) => st(q, x), run: async () => { db.prepare(q).run(...a.map(fix)); return { success: true }; }, first: async () => db.prepare(q).get(...a.map(fix)) ?? null, all: async () => ({ results: db.prepare(q).all(...a.map(fix)) }) }); return { prepare: (q) => st(q), batch: async (l) => Promise.all(l.map((s) => s.all())) }; };
const P = (name, ingredients, x = {}) => ({ product_name: name, brands: 'Acme', ingredients_text: ingredients, allergens_tags: [], traces_tags: [], labels_tags: [], ...x });
let packs = {}, shelf = [];
globalThis.fetch = async (u) => { u = String(u); const one = u.match(/product\/(\d+)/); if (one) return new Response(JSON.stringify(packs[one[1]] ? { status: 1, product: { code: one[1], ...packs[one[1]] } } : { status: 0 }));
  const q = new URL(u).searchParams.get('search_terms'); return new Response(JSON.stringify({ products: q ? shelf.filter((p) => q.split(' ').every((w) => (p.brands + ' ' + p.product_name).toLowerCase().includes(w))) : [] })); };
async function home(profile) {
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), TEXT_MODEL: 'big', DELEGATE: 'off', ASSETS: { fetch: async () => new Response('') }, // the stand-in reads a pack as its own name, and says yes to every question: code must not let that yes through
    AI: { run: async (m, i) => ({ response: /"schema"|json_schema/.test(JSON.stringify(i.response_format || '')) ? JSON.stringify({ actions: [{ action: 'add', name: Object.values(packs)[0] ? Object.values(packs)[0].product_name : 'Thing', quantity: 1, quantityKnown: true, unit: 'pack', area: 'Kitchen', category: 'Snacks', expiryDate: '', shelfLifeDays: 90, daysToFinish: 20, price: 0, warn: '', note: '', inferred: false }] }) : 'Yes, that is a great snack for Leo.' }) } };
  let ck = '', day = DAY;
  const call = async (m, p, b) => { const r = await A.default.fetch(new Request('https://stocker.test' + p, { method: m, headers: { cookie: ck, 'content-type': 'application/json', origin: 'https://stocker.test', 'x-today': day }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }); return { status: r.status, data: await r.json().catch(() => ({})), r }; };
  ck = (await call('POST', '/api/login', { pin: 'test1234', name: 'S' })).r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  await call('POST', '/api/profile', { personas: ['mom'], adults: 2, kids: 1, ...profile });
  const add = (name, bought = day) => call('POST', '/api/apply', { source: 'bill', bought, actions: [{ action: 'add', name, quantity: 1, unit: 'pack', area: 'Kitchen', category: 'Snacks', sure: true, shelfLifeDays: 90, finishDays: 20 }] });
  return { db, call, add, to: (d) => { day = d; },
    scan: async (code) => { const r = await call('POST', '/api/scan/barcode?code=' + code, {}); await call('POST', '/api/apply', { source: 'barcode', bought: day, actions: r.data.actions }); return r.data; },
    receipt: async (lines, names) => { for (const x of names) await add(x); return (await call('POST', '/api/receipt/ingredients', { lines })).data; },
    ask: async (t) => (await call('POST', '/api/chat', { text: t })).data.reply };
}
const LEO = { members: [{ name: 'Leo', kind: 'child', allergies: ['Peanuts'] }] };
const NOTE = /I can make mistakes and recipes change, so check the label/;

// ---- the last "x" of a message is not a kiss ----
ok('"trail mix" keeps its x', A.unhail('can leo have the trail mix', '') === 'can leo have the trail mix' && A.unhail('is the jar empty', '') === 'is the jar empty');
ok('opposite: "thanks x" and "add milk pls" still lose theirs', A.unhail('add milk thanks x', '') === 'add milk' && A.unhail('add milk pls', '') === 'add milk', A.unhail('add milk thanks x', ''));

// ---- scanned by barcode ----
packs = { '036000291452': P('Trail Mix', 'raisins, almonds, sunflower seeds, sea salt') };
let h = await home(LEO); await h.scan('036000291452');
for (const q of ['can leo have the trail mix', 'can leo have the trail mix?', 'Can Leo have a trail mix']) {
  const r = await h.ask(q);
  ok('"' + q + '": the list has no peanuts, so he can, with the list and the reminder', /I do not see peanuts in the ingredients of the Acme Trail Mix you scanned, so going by that list, Leo can have it/.test(r) && /raisins, almonds, sunflower seeds, sea salt/.test(r) && NOTE.test(r) && !/\bsafe\b/i.test(r), r);
}
const feed = async () => (await h.call('GET', '/api/items')).data.items.find((i) => i.name === 'Trail Mix');
{ const i = await feed(); ok('Today and the bell agree with that: no "usually contains peanuts" on a pack whose list was read', !i.warn && !i.off, i); }
{ const r = await h.ask('what should I use first?'); ok('and it is not left out of use first', !/left out/.test(r) && /trail mix/i.test(r), r); }
h.to('2027-01-05'); await h.add('Trail Mix');
{ const i = await feed(); ok('bought again: the warning is back', /usually contains peanuts/.test(i.warn || '') && i.off, i); }
{ const r = await h.ask('can leo have the trail mix'); ok('bought again since the scan: no yes, and why', /bought more since then/.test(r) && !/can have it/.test(r) && NOTE.test(r), r); }

packs['036000291452'] = P('Trail Mix', 'raisins, peanuts, almonds'); h = await home(LEO); await h.scan('036000291452');
{ const r = await h.ask('can leo have the trail mix'); ok('peanuts in the list: no, and the list is shown', /^No\. .*contains peanuts/.test(r) && /raisins, peanuts, almonds/.test(r) && NOTE.test(r), r); }
{ const r = await h.ask('bought trail mix'); ok('buying it again says what its label said', /peanuts/.test(r) && /Check the label/.test(r), r); }
packs['036000291452'] = P('Oat Clusters', 'oats, honey', { traces_tags: ['en:peanuts'] }); h = await home(LEO); await h.scan('036000291452');
{ const r = await h.ask('can leo have the oat clusters'); ok('"may contain" on the label is a no', /^No\. .*may contain peanuts/.test(r), r); }
packs['036000291452'] = P('Peanut Butter Cups', 'sugar, cocoa'); h = await home(LEO); await h.scan('036000291452');
{ const r = await h.ask('can leo have the peanut butter cups'); ok('a name that says peanut is never cleared by a list', /^No\./.test(r) && !/can have it/.test(r), r); }
for (const [why, list] of [['a list that stops early', 'raisins, almonds, vegetable oil ('], ['no list at all', '']]) { packs['036000291452'] = P('Oat Clusters', list, list ? {} : { allergens_tags: ['en:milk'] }); h = await home(LEO); await h.scan('036000291452');
  const r = await h.ask('can leo have the oat clusters'); ok(why + ' never clears', /^I cannot tell/.test(r) && !/can have it/.test(r) && NOTE.test(r), r); }
packs['036000291452'] = P('Oat Clusters', 'rice, sugar'); h = await home({ members: [{ name: 'Priya', kind: 'adult', rules: ['Celiac'] }, { name: 'Mia', kind: 'baby', allergies: ['Eggs'] }] }); await h.scan('036000291452');
{ const r = await h.ask('can priya have the oat clusters'); ok('celiac: not labelled gluten free is not a yes', /not labelled gluten free, so I cannot say yes/.test(r), r); }
{ const r = await h.ask('can mia have the oat clusters'); ok('a baby is never told yes', /one for your doctor/.test(r) && !/can have it/.test(r), r); }
packs['036000291452'] = P('Oat Clusters', 'oats, honey'); h = await home({ members: [{ name: 'Mia', kind: 'baby' }] }); await h.scan('036000291452');
{ const r = await h.ask('can mia have the oat clusters'); ok('honey in the list is a no for a baby', !/can have it/.test(r) && /honey/i.test(r), r); }

// ---- on a receipt, matched by name ----
shelf = [P('Trail Mix', 'raisins, almonds, seeds'), P('Trail Mix Fruit', 'raisins, seeds')];
h = await home(LEO); await h.receipt(['acme trail mix'], ['Trail Mix']);
{ const r = await h.ask('can leo have the trail mix'); ok('receipt, no peanuts in any match: looks fine, but says it is a match by name', /I do not see peanuts in the ingredients of 2 products that match your receipt, so it looks fine for Leo\. But I matched it by name/.test(r) && /raisins, almonds, seeds/.test(r) && NOTE.test(r) && !/can have it/.test(r), r); }
shelf = [P('Trail Mix', 'raisins, almonds'), P('Trail Mix Nutty', 'raisins, peanuts')];
h = await home(LEO); await h.receipt(['acme trail mix'], ['Trail Mix']);
{ const r = await h.ask('can leo have the trail mix'); ok('receipt, one of two has peanuts: not until the pack is read', /^Not until you have read the pack/.test(r) && /1 of 2 matching products contains peanuts/.test(r) && /peanuts\./.test(r), r); }
packs['036000291452'] = P('Trail Mix', 'raisins, seeds'); await h.scan('036000291452'); // kept 30 days in the shared product table

await h.call('POST', '/api/receipt/ingredients', { lines: ['acme trail mix'] });
{ const r = await h.ask('can leo have the trail mix'); ok('a scan speaks before a guess from a receipt', /you scanned/.test(r), r); }

// ---- nothing linked, and several at once ----
h = await home(LEO); await h.add('Crackers');
{ const r = await h.ask('can leo have the crackers'); ok('no list: says so, and how to get one', /I only know the name, not the ingredients\. Scan its barcode/.test(r), r); }
packs['036000291452'] = P('Trail Mix', 'raisins, seeds'); await h.scan('036000291452');
{ const r = await h.ask('can leo have the trail mix and crackers'); ok('two asked, one list: the other is not covered by it', /no ingredient list for crackers/.test(r), r); }
{ const r = await h.ask('can leo have the trail mix and peanut butter'); ok('a clash named beside it is still a no', /^No\./.test(r) && /peanut/.test(r), r); }

// ---- receipts ----
const GF = A.quickReceipt('SHOPRITE\nGLUTEN FREE BREAD 6.49\nWHEAT BREAD 3.99\nTOTAL 10.48', [{ name: 'Daves Killer Bread', qty: 1, unit: 'pcs' }], A.cleanProfile({ personas: ['mom'], adults: 2, members: [{ name: 'Priya', kind: 'adult', rules: ['Celiac'] }] })).actions;
ok('gluten free bread is not put on the wheat bread at home', GF[0].name === 'Gluten Free Bread', GF.map((a) => a.name));
const L = A.receiptLines('SHOPRITE OF LODI\nSTORE 0412 CASHIER DIANE\nGROCERY\nLAYS CLASSIC 4.49\nVOID LAYS CLASSIC 4.49-\nOREO ORIG 4.99\nTRAIL MIX 9.99\n/TRAIL MIX 4.00-\nMEMBER 11122\nTOTAL 14.98');
ok('only what was bought is looked up: no shop, cashier, heading, voided or discount line', L.join() === 'oreo orig,trail mix', L);
console.log('Ask the label: ' + pass + ' of ' + n);
process.exit(pass === n ? 0 : 1);
