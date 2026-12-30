// Ways of saying things and shop wording, each on a fresh home with no AI. Used for fixing on 30 Dec 2026, so it guards; it is not a score.
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent } from '../load.mjs';
const W = await loadAgent([]);
const SCHEMA = fs.readFileSync(new URL('../../schema.sql', import.meta.url), 'utf8');
const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
const d1 = (db) => { const st = (q, a = []) => ({ bind: (...x) => st(q, x), run: async () => { db.prepare(q).run(...a.map(fix)); return {}; }, first: async () => db.prepare(q).get(...a.map(fix)) ?? null, all: async () => ({ results: db.prepare(q).all(...a.map(fix)) }) }); return { prepare: (q) => st(q), batch: async (l) => Promise.all(l.map((x) => x.all())) }; };
console.error = () => {};
async function home() {
  const db = new DatabaseSync(':memory:'); db.exec(SCHEMA);
  const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), AI: { run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } }, ASSETS: {} };
  let cookie = '';
  const call = async (m, p, b) => { const r = await W.default.fetch(new Request('https://t.test' + p, { method: m, headers: { cookie, 'content-type': 'application/json', origin: 'https://t.test', 'x-today': '2027-01-04' }, body: b ? JSON.stringify(b) : undefined }), env); const s = r.headers.getSetCookie(); if (s.length) cookie = s.map((c) => c.split(';')[0]).join('; '); return r.json(); };
  await call('POST', '/api/login', { pin: 'test1234' });
  await call('POST', '/api/apply', { source: 'hand', actions: ['Milk', 'Eggs', 'Bread', 'Rice', 'Yogurt', 'Butter', 'Coffee'].map((name) => ({ action: 'add', name, quantity: 3, unit: 'pcs' })) });
  const qty = (n) => db.prepare('SELECT qty, low FROM items WHERE lower(name) = ?').get(n);
  const list = () => db.prepare('SELECT lower(text) t FROM extras').all().map((x) => x.t);
  const snap = () => JSON.stringify([db.prepare('SELECT name, qty, low FROM items ORDER BY name').all(), list().sort()]);
  return { call, qty, list, snap };
}
const gone = (n) => (h) => h.qty(n)?.qty === 0;
const more = (n) => (h) => h.qty(n)?.qty > 3;
const listed = (n) => (h) => h.list().some((t) => t.includes(n)) || !!h.qty(n)?.low || h.qty(n)?.qty === 0;
const DO = [
  ['we have no milk left', gone('milk')], ["milk's all gone", gone('milk')], ["there's no more rice", gone('rice')], ['we finished off the yogurt', gone('yogurt')], ['all out of eggs', gone('eggs')], ['the bread is finished', gone('bread')], ['we just ran out of coffee', gone('coffee')], ['no butter left', gone('butter')], ['ate the last of the yogurt', gone('yogurt')], ['that was the last of the milk', gone('milk')],
  ['grabbed some eggs', more('eggs')], ['just bought bread', more('bread')], ['i picked up more coffee', more('coffee')], ['bought 2 milk and 2 eggs', (h) => more('milk')(h) && more('eggs')(h)], ['restocked the rice', more('rice')],
  ['stick bananas on the list', listed('banana')], ['we should get apples', listed('apple')], ["we're low on butter", listed('butter')], ['running short of coffee', listed('coffee')], ['add dish soap and sponges to the list', (h) => listed('dish soap')(h) && listed('sponge')(h)], ['buy more eggs', listed('eggs')], ['need more bread', listed('bread')], ['can you remind me to get onions', listed('onion')], ['out of milk and eggs', (h) => gone('milk')(h) && gone('eggs')(h)],
];
const DONT = ["don't buy eggs", "i didn't run out of milk", 'we still have plenty of rice', 'my sister is out of bread', "please don't put chips on the list", 'no need to get coffee', 'did we run out of butter', 'are we low on milk', 'if we run out of eggs tell me', 'last week we ran out of rice', 'i almost bought more bread', 'never mind the yogurt', 'should we be out of coffee by now', "we aren't out of butter yet", 'thinking about getting apples', 'my friend finished all her milk'];
let right = 0, asked = 0; const wrong = [], missed = [];
for (const [t, ok] of DO) { const h = await home(), before = h.snap(), r = await h.call('POST', '/api/chat', { text: t }); if (ok(h)) right++; else if (h.snap() === before) { asked++; missed.push(t); } else wrong.push([t, r.reply]); }
let safe = 0; const broke = [];
for (const t of DONT) { const h = await home(), before = h.snap(), r = await h.call('POST', '/api/chat', { text: t }); if (h.snap() === before) safe++; else broke.push([t, r.reply]); }
const LINES = [['ORG BANANAS', 'banana'], ['MILK WHOLE 1 GAL', 'milk'], ['BNLS SKNLS CHKN BRST', 'chicken'], ['KS PAPER TOWELS 12 RL', 'paper towel'], ['EGGS LRG 18 CT', 'egg'], ['GV SHRD CHEDDAR 8 OZ', 'cheese|cheddar'], ['STRAWBERRIES 1 LB', 'strawberr'], ['AVOCADOS 4CT', 'avocado'], ['HVY WHIP CREAM PT', 'cream'], ['APPLE JUICE 64 FL OZ', 'apple juice'], ['ALMOND MILK HALF GAL', 'almond milk'], ['BABY WIPES 72CT', 'wipes'], ['DOG FOOD 30LB', 'dog food'], ['FRZ PEAS 16OZ', 'pea'], ['SOUR CREAM', 'sour cream'], ['CILANTRO', 'cilantro'], ['LIMES 6 @ 0.33', 'lime'], ['SPARKLING WATER 12PK', 'water'], ['ICE CREAM VAN', 'ice cream'], ['ZIPLOC BAGS GAL', 'bag|ziploc'], ['CHKPEAS CAN', 'chickpea'], ['PNUT BTR CRMY', 'peanut'], ['WW BREAD', 'bread'], ['HALF & HALF QT', 'half'], ['COCONUT MILK CAN', 'coconut milk']];
let read = 0, handed = 0; const misread = [], lost = [];
for (const [line, want] of LINES) { const h = await home(), r = await h.call('POST', '/api/scan/text', { text: 'WALMART\n' + line + '  $3.00\nMILK  $1.00\nTOTAL $4.00' }); const got = (r.actions || []).map((a) => a.name.toLowerCase()).filter((n, i, a) => !(n === 'milk' && i === a.lastIndexOf('milk'))); if (got.some((n) => new RegExp(want).test(n))) read++; else if (got.length) misread.push(line + ' -> ' + got); else if ((r.unread || []).length) { handed++; } else lost.push(line); }
console.log(JSON.stringify({ do: { n: DO.length, right, leftForAI: asked, wrong: wrong.length }, dont: { n: DONT.length, safe }, receipt: { n: LINES.length, read, handedBack: handed, misread: misread.length, lost: lost.length } }));
console.log('missed', missed.join(' | ')); console.log('wrong', JSON.stringify(wrong)); console.log('changed', JSON.stringify(broke)); console.log('misread', misread.join(' | ')); console.log('lost', lost.join(' | '));
process.exit(right >= 23 && safe === DONT.length && read === LINES.length && !wrong.length ? 0 : 1);
