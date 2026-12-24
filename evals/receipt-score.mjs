// The health score of a receipt: what is counted, what is not, and that every number can be traced. The real Worker and app code
// with a stand-in product database. It cannot say how many real receipt lines find the right product.
//   node --no-warnings evals/receipt-score.mjs
import fs from 'fs';
import path from 'path';
import { loadAgent, ROOT } from './load.mjs';
const A = await loadAgent(['checkReceipt', 'keepPack', 'productFrom', 'healthScore']);
const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8'), at = app.indexOf('  function receiptScore(');
const receiptScore = new Function(app.slice(at, app.indexOf('  function receiptScoreBlock(')) + ';return receiptScore')();
const wa = app.indexOf('  function shareOut('), whyScore = new Function(app.slice(wa, app.indexOf('  function whyBlock(')) + ';return whyScore')();
let pass = 0, n = 0;
const ok = (name, c, got) => { n++; if (c) pass++; else console.log('  FAIL ' + name + '  ' + JSON.stringify(got ?? '').slice(0, 300)); };
const db = (scores = []) => { const m = new Map(); return { prepare: (sql) => { let a = []; const st = { bind: (...x) => (a = x, st), first: async () => (m.has(a[0]) ? { v: m.get(a[0]) } : null),
  run: async () => { if (/^INSERT/.test(sql)) m.set(a[0], sql.includes("'1'") ? String(Number(m.get(a[0]) || 0) + 1) : a[1]); },
  all: async () => ({ results: /FROM scores/.test(sql) ? scores : [...m].filter(([k]) => k.startsWith('pack:')).map(([, v]) => ({ v })) }) }; return st; } }; };
const P = (name, grade, nova, x = {}) => ({ product_name: name, brands: 'Acme', ingredients_text: 'oats, salt', nutriscore_grade: grade, nova_group: nova, code: '1' + String(name.length).padStart(7, '0'), ...x });
let shelf = {}, down = false, calls = 0;
globalThis.fetch = async (u) => { calls++; const q = new URL(u).searchParams.get('search_terms'); return down ? { ok: false } : { ok: true, json: async () => ({ products: shelf[q] || [] }) }; };
const home = (o = {}) => ({ allergies: [], rules: [], avoid: [], house: [], members: [], ...o });
const run = async (lines, p = home(), d = db()) => A.checkReceipt({ DB: d }, lines, p, 'US');
const S = (grade, nova) => A.healthScore(A.productFrom({ status: 1, product: P('x', grade, nova) })).score;

shelf = { 'acme oat bar': [P('Oat Bar', 'a', 1), P('Oat Bar Plus', 'a', 2), P('Oat Bar Max', 'b', 2)], 'acme cola drink': [P('Cola Drink', 'e', 4)], 'acme mixed snack': [P('Mixed Snack', 'a', 1), P('Mixed Snack Fried', 'e', 4)],
  'acme plain thing': [P('Plain Thing', 'unknown', 0)], 'acme pinot noir': [P('Pinot Noir', 'd', 3, { categories_tags: ['en:alcoholic-beverages'] })] };
let r = await run(['acme oat bar', 'acme cola drink', 'acme mixed snack', 'acme plain thing', 'acme pinot noir', 'acme zzz qqq', 'organic bananas', 'tide pods']);
const h = (x) => (r.items.find((i) => i.line === x) || {}).health || {};
ok('a name match is a guess: the middle product, with the lowest and highest', h('acme oat bar').kind === 'guess' && h('acme oat bar').score === S('a', 2) && h('acme oat bar').low === S('b', 2) && h('acme oat bar').high === S('a', 1) && h('acme oat bar').of === 3, h('acme oat bar'));
ok('its points come along, and add up to its score', (() => { const d = h('acme oat bar').detail; return d && Math.round((d.parts.nutrition + d.parts.additives + d.parts.organic)) === d.score; })(), h('acme oat bar'));
ok('matches far apart give no number, and say so', h('acme mixed snack').kind === 'mixed' && h('acme mixed snack').score === undefined && /too far apart/.test(h('acme mixed snack').why), h('acme mixed snack'));
ok('no grade on file is said', h('acme plain thing').kind === 'none' && /no Nutri-Score on file/.test(h('acme plain thing').why), h('acme plain thing'));
ok('no match is said', h('acme zzz qqq').why === 'no product with that name', h('acme zzz qqq'));
ok('alcohol is never scored', h('acme pinot noir').kind === 'never', h('acme pinot noir'));
ok('fresh produce is counted on its own; detergent is not food', r.fresh.length === 1 && r.other.length === 1, r);
for (const x of ['infant formula', 'acme red wine', 'acme creatine tub']) ok('never scored by name: ' + x, (await run([x])).items[0].health.kind === 'never');
for (const x of ['red wine vinegar', 'root beer cans', 'ginger beer cans']) ok('opposite, may be scored: ' + x, (await run([x])).items[0].health.kind !== 'never');

const d = db([{ code: '10000009', name: 'Choco Bar', score: 42, data: JSON.stringify({ v: 2, band: 'Fair', grade: 'd', nova: 3, parts: { nutrition: 15, processing: 15, additives: 10 }, basis: ['nutrition', 'processing', 'additives'], flagged: [] }) }]);
await A.keepPack({ DB: d }, A.productFrom({ status: 1, product: P('Choco Bar', 'a', 1, { code: '10000009' }) })); calls = 0;
r = await run(['acme choco bar'], home(), d);
ok('a scanned pack keeps the very score shown when it was scanned, with no search', h('acme choco bar').kind === 'pack' && h('acme choco bar').score === 42 && calls === 0, h('acme choco bar'));
r = await run(['acme oat bar'], home({ scores: false }));
ok('scores turned off: no health read at all, the labels are still checked', r.items.length === 1 && !('health' in r.items[0]), r.items[0]);
down = true; r = await run(['acme never seen']); down = false;
ok('database not reached is "not looked up", never "no match"', !r.items.length && r.later.length === 1, r);

// each item on its own: what it is made of, processing, additives with their source, and figures
shelf = { 'acme corn chip': [P('Corn Chips', 'd', 4, { ingredients_text: 'corn, sunflower oil, maltodextrin, aspartame', nutriments: { sugars_100g: 3, salt_100g: 1.2 } })],
  'acme red snack': [P('Red Snack', 'unknown', 0, { ingredients_text: 'sugar, colour (e129), flavouring' })],
  'acme two snack': [P('Two Snack', 'unknown', 0, { ingredients_text: 'sugar, colour (e129), flavouring, emulsifier' }), P('Two Snack Plain', 'unknown', 0, { ingredients_text: 'oats, salt' })] };
r = await run(['acme corn chips', 'acme red snack', 'acme two snack']);
let rd = h('acme corn chips').read;
ok('made of, processing markers and figures come from the scored product', rd && /maltodextrin/.test(rd.made) && rd.nova === 4 && rd.markers.some((m) => m.name === 'Sweetener') && rd.per100.sugar === 3 && rd.per100.salt === 1.2, rd);
ok('a warning named only in words is listed, with who gave it and a link', rd.adds.some((a) => a.name === 'Aspartame' && /IARC/.test(a.why) && /^https:\/\/www\.who\.int\//.test(a.src)), rd.adds);
ok('no Nutri-Score: no number, but the list is read', h('acme red snack').score === undefined && /processing markers/.test(h('acme red snack').band) && h('acme red snack').read.adds.some((a) => /Allura red/i.test(a.name) && a.src), h('acme red snack'));
ok('matches that read differently give no band', h('acme two snack').band === '', h('acme two snack'));
{ const src = fs.readFileSync(path.join(ROOT, 'src/index.js'), 'utf8'), w = src.slice(src.indexOf('const WATCH = {'), src.indexOf('\n};', src.indexOf('const WATCH = {'))), keys = [...w.matchAll(/src: '(\w+)'/g)].map((m) => m[1]), list = src.slice(src.indexOf('const SRC = {'), src.indexOf('const WATCH = {'));
  ok('every warning has a source', keys.length === (w.match(/why: /g) || []).length && keys.every((k) => new RegExp('\\n  ' + k + ": 'https://").test(list)), keys); }

// adding up
const it = (kind, score, low = score, high = score) => ({ line: 'x', health: { kind, score, low, high } }), none = { line: 'y', health: { kind: 'none', why: '' } }, never = { line: 'z', health: { kind: 'never' } };
const add = (items, more = {}) => receiptScore({ items, later: [], fresh: [], other: [], ...more });
let t = add([it('pack', 80), it('guess', 50, 40, 60), it('guess', 20, 20, 32), none]);
ok('a plain average, with its range', t.show && t.score === 50 && t.low === 47 && t.high === 57 && t.sum === 150 && t.foods === 4, t);
ok('fewer than three scored: no number', !add([it('pack', 80), it('pack', 90)]).show);
ok('under half scored: no number', !add([it('pack', 80), it('pack', 80), it('pack', 80), none, none, none, none]).show);
ok('exactly half: a number', add([it('pack', 80), it('pack', 80), it('pack', 80), none, none, none]).show);
ok('foods not looked up yet count against it', !add([it('pack', 80), it('pack', 80), it('pack', 80)], { later: ['a', 'b', 'c', 'd'] }).show);
ok('fresh food and wine change neither the number nor the share', (() => { const a = add([it('pack', 80), it('pack', 60), it('pack', 40), never], { fresh: ['a', 'b', 'c', 'd', 'e'] }); return a.show && a.score === 60 && a.foods === 3 && a.fresh === 5; })());
ok('an empty receipt does not break', add([]).show === false && add([]).score === null);

// why it is that number: the three parts always add up to exactly the score shown
{
  const food = (line, grade, nova, x = {}) => { const s = A.healthScore(A.productFrom({ status: 1, product: P(line, grade, nova, x) })); return { line, health: { kind: 'pack', score: s.score, low: s.score, high: s.score, detail: s } }; };
  const w = (l) => { const r = add(l); return { r, w: whyScore(r) }; };
  let x = w([food('cola', 'e', 4), food('chips', 'd', 4, { additives_tags: ['en:e951'] }), food('soup', 'b', 3), food('oats', 'a', 1)]);
  ok('the parts add up to the score', x.w.parts.reduce((t, p) => t + p.got, 0) === x.r.score && x.w.parts.reduce((t, p) => t + p.max, 0) === 100, x.w.parts);
  ok('what moves it most, and what it would be without', x.w.low.line === 'cola' && x.w.without === Math.round((x.r.sum - x.w.low.health.score) / 3), x.w);
  ok('ultra-processed foods and flagged additives are named', x.w.ultra.map((u) => u.line).sort().join() === 'chips,cola' && x.w.flags.length === 1 && x.w.flags[0].food === 'chips');
  let bad = 0; const G = 'abcde';
  for (let i = 0; i < 400; i++) { const l = Array.from({ length: 3 + (i % 9) }, (_, j) => food('f' + j, G[(i * 7 + j * 3) % 5], (i + j * 5) % 5, j % 4 === 3 ? { ingredients_text: '' } : {})), y = w(l);
    if (y.w.parts.reduce((t, p) => t + p.got, 0) !== y.r.score || y.w.parts.reduce((t, p) => t + p.max, 0) !== 100 || y.w.parts.some((p) => p.got > p.max || p.got < 0)) bad++; }
  ok('they add up on 400 mixed receipts, with parts missing', bad === 0, bad);
  x = w([food('one', 'a', 1, { ingredients_text: '' }), food('two', 'a', 1, { ingredients_text: '' }), food('three', 'a', 1)]); ok('a missing part is counted and said', x.w.gaps === 2, x.w.gaps);
  x = w([food('one', 'b', 3), food('two', 'b', 3), food('three', 'b', 3)]); ok('all the same: nothing is said to move it', x.w.without === null);
}
console.log('Receipt score: ' + pass + ' of ' + n);
process.exit(pass === n ? 0 : 1);
