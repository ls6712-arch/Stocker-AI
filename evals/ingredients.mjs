// Receipt ingredients, offline: the real Worker code with a stand-in product database. It cannot say how many real receipt
// lines find a real product; that needs real receipts against the live database.
import { loadAgent } from './load.mjs';
const A = await loadAgent(['receiptLines', 'checkReceipt', 'keepPack', 'productFrom', 'scopeSql']);
let pass = 0, fail = 0;
const ok = (name, c) => { c ? pass++ : fail++; if (!c) console.log('  FAIL ' + name); };
const db = () => { const m = new Map(); return { m, prepare: (sql) => { let a = []; const st = { bind: (...x) => (a = x, st),
  first: async () => (m.has(a[0]) ? { v: m.get(a[0]) } : null),
  run: async () => { if (/^INSERT/.test(sql)) { if (sql.includes("'1'")) m.set(a[0], String(Number(m.get(a[0]) || 0) + 1)); else m.set(a[0], a[1]); } },
  all: async () => ({ results: [...m].filter(([k]) => k.startsWith('pack:')).map(([, v]) => ({ v })) }) }; return st; } }; };
const P = (name, brand, ingredients, extra = {}) => ({ product_name: name, brands: brand, ingredients_text: ingredients, allergens_tags: [], ...extra });
const SHELF = {
  'nature valley granola bar': [P('Granola Bar', 'Nature Valley', 'oats, peanuts, sugar'), P('Oats and Honey Granola Bar', 'Nature Valley', 'oats, sugar, honey')],
  'goldfish cracker': [P('Goldfish Crackers', 'Pepperidge Farm', 'wheat flour, cheddar cheese, salt')],
  'kirkland hummu': [P('Hummus', 'Kirkland Signature', 'chickpeas, tahini, oil')],
  'plain rice cake': [P('Plain Rice Cakes', 'Lundberg', 'brown rice')],
  'mystery snack mix': [P('Trail Mix', 'Other', 'peanuts')],
};
let calls = [], down = false;
globalThis.fetch = async (u) => { const q = new URL(u).searchParams.get('search_terms'); calls.push(q); if (down) return { ok: false }; return { ok: true, json: async () => ({ products: SHELF[q] || [] }) }; };
const home = (o = {}) => ({ allergies: ['Peanuts'], rules: [], avoid: [], house: [], members: [], ...o });
const env = () => ({ DB: db() });
const receipt = "TARGET\n07/12/2026\nNATURE VALLEY GRANOLA BAR 6CT | 1 | $3.99\nGOLDFISH CRACKERS | 1 | $2.50\nBananas | 2 lb | $1.20\nTIDE PODS | 1 | $12.00\nTax | | $1.10\nTotal | | $20.79";
const lines = A.receiptLines(receipt);
ok('product lines only', lines.length === 4 && !lines.some((l) => /target|tax|total|\$|\d/.test(l)));
ok('a phone number never becomes a line', !A.receiptLines('CALL 201-555-0199\ngoldfish crackers').some((l) => /\d/.test(l)));
let r = await A.checkReceipt(env(), lines, home(), 'US');
const by = (s) => r.items.find((x) => x.line.includes(s));
ok('peanut found, and in how many', by('granola').status === 'warn' && by('granola').findings[0].in === 1 && by('granola').findings[0].of === 2);
ok('opposite: no peanut warning on crackers', by('goldfish').status === 'none');
ok('produce and detergent are not searched', !calls.some((q) => /banana|tide/.test(q)));
ok('warnings first', r.items[0].line.includes('granola'));
ok('only product words are sent', calls.every((q) => !/\$|\d|target/.test(q)));
r = await A.checkReceipt(env(), ['KS HUMMUS'], home({ allergies: ['Sesame'] }), 'US');
ok('store shorthand and hidden sesame', r.items[0] && r.items[0].status === 'warn');
r = await A.checkReceipt(env(), ['GOLDFISH CRACKERS'], home({ members: [{ name: 'Leo', allergies: ['Milk'], rules: [], avoid: [], house: [] }] }), 'US');
ok('a family member is named', /milk, for Leo/.test(r.items[0].findings.map((f) => f.what).join()));
r = await A.checkReceipt(env(), ['mystery snack mix', 'acme zorb puffs', 'crackers'], home(), 'US');
ok('a product whose name does not match is not used', r.items.every((x) => x.status === 'unchecked'));
down = true; r = await A.checkReceipt(env(), ['plain rice cakes'], home(), 'US');
ok('database not reached is not checked, never clear', !r.items.length && r.later.length === 1); down = false;
calls = []; r = await A.checkReceipt(env(), Array.from({ length: 12 }, (_, i) => 'brand thing ' + 'abcdefghijkl'[i] + 'zz'), home(), 'US');
ok('at most 8 searches, the rest offered', calls.length === 8 && r.later.length === 4);
const e = env();
await A.keepPack(e, A.productFrom({ status: 1, product: { code: '0001111222', ...P('Choco Cookies', 'Acme', 'flour, peanut oil') } }));
calls = []; r = await A.checkReceipt(e, ['ACME CHOCO COOKIES'], home(), 'US');
ok('a scanned pack is used exactly, with no search', r.items[0].exact && r.items[0].status === 'warn' && !calls.length);
console.log(`Receipt ingredients: ${pass} of ${pass + fail} checks pass`);
process.exit(fail ? 1 : 0);
