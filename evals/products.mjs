// The shared product table and tying a receipt line to a scanned barcode. The real Worker on a local database with a stand-in
// product database.
//   node --no-warnings evals/products.mjs
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from './load.mjs';
let pass = 0, n = 0;
const ok = (name, c, got) => { n++; if (c) pass++; else console.log('  FAIL ' + name + '  ' + JSON.stringify(got ?? '').slice(0, 300)); };
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const d1 = () => { const stmt = (sql, a = []) => ({ bind: (...x) => stmt(sql, x), run: async () => (db.prepare(sql).run(...a), { success: true }), first: async () => db.prepare(sql).get(...a) ?? null, all: async () => ({ results: db.prepare(sql).all(...a) }) }); return { prepare: (s) => stmt(s), batch: async (l) => Promise.all(l.map((s) => s.all())) }; };
let calls = 0, down = false;
globalThis.fetch = async (u) => {
  const one = String(u).match(/product\/(\d+)\.json/);
  if (!one) return new Response(JSON.stringify({ products: [] }), { status: 200 });
  calls++;
  if (down) return new Response('', { status: 503 });
  return one[1] === '8901000002228' ? new Response(JSON.stringify({ status: 1, product: { code: one[1], product_name: 'Plain Oats', brands: 'Field', nutriscore_grade: 'a', nova_group: 1, ingredients_text_en: 'whole grain oats', labels_tags: ['en:organic'] } })) : new Response('{"status":0}');
};
const A = await loadAgent(['findProduct', 'linkLine', 'checkReceipt', 'scopeSql']);
const env = { DB: d1() }, home = { allergies: [], rules: [], avoid: [], house: [], members: [] };
const friend = { DB: { prepare: (s) => env.DB.prepare(A.scopeSql(s, 'abc123')) }, ROOT: env.DB, HOME: 'abc123' };
db.exec('CREATE TABLE h_abc123_settings (k TEXT PRIMARY KEY, v TEXT NOT NULL); CREATE TABLE h_abc123_scores (name_key TEXT PRIMARY KEY, name TEXT, code TEXT, score INTEGER, data TEXT, shelf TEXT, at TEXT)');
const rows = () => db.prepare('SELECT * FROM products').all();

let p = await A.findProduct(env, '8901000002228');
ok('a new barcode is looked up and kept', p && p.name === 'Plain Oats' && calls === 1 && rows().length === 1, rows());
p = await A.findProduct(friend, '8901000002228');
ok('another home reads it from the table, with no lookup', p && p.name === 'Plain Oats' && calls === 1, calls);
ok('the table says nothing about who scanned', Object.keys(rows()[0]).join() === 'code,data,at', Object.keys(rows()[0]));
ok('an unknown barcode is not kept', (await A.findProduct(env, '8901000009999')) === null && rows().length === 1, rows());
db.prepare("UPDATE products SET at = '2026-01-01T00:00:00Z'").run(); down = true;
ok('an old row is still used when the database cannot be reached', (await A.findProduct(env, '8901000002228'))?.name === 'Plain Oats');
down = false;

let r = await A.checkReceipt(env, ['FLD OATS WHL'], home, 'US');
ok('before: a shop line the database cannot match has no score', r.items[0]?.health?.score === undefined, r.items[0]);
let t = await A.linkLine(env, 'FLD OATS WHL', '8901000002228', home);
ok('after scanning its barcode the line has the exact score', t.item?.health?.kind === 'pack' && t.item.health.score === 100, t);
db.prepare("DELETE FROM settings WHERE k LIKE 'pack:%'").run();
r = await A.checkReceipt(env, ['FLD OATS WHL'], home, 'US');
ok('and the next receipt knows it', r.items[0]?.health?.score === 100 && r.items[0].health.kind === 'pack', r.items[0]);
r = await A.checkReceipt(friend, ['FLD OATS WHL'], home, 'US');
ok('opposite: another home is not given this home\'s line', r.items[0]?.health?.score === undefined, r.items[0]);
ok('opposite: an unknown barcode ties nothing', (await A.linkLine(env, 'ZZ THING', '8901000009999', home)).error === 'unknown_product' && !db.prepare("SELECT 1 FROM settings WHERE k = 'line:zz thing'").get());
console.log('Products and receipt links: ' + pass + ' of ' + n);
process.exit(pass === n ? 0 : 1);
