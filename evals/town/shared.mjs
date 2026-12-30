// Town, second half: homes with sign-in. Sign up, invite family, keep homes apart, reminders, barcodes and health scores, recipe upload.
//   node --no-warnings evals/town/shared.mjs [--homes=150] [--seed=1] [--show=3]
import fs from 'fs';
import path from 'path';
import { webcrypto } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from '../load.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith('--' + k + '=')) || '').split('=')[1] || d;
const HOMES = +arg('homes', 150), SEED = +arg('seed', 1), SHOW = +arg('show', 3);
let s = SEED * 2654435761 >>> 0;
const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)], chance = (p) => rnd() < p, int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const W = await loadAgent(['digest', 'remindText', 'tick', 'tickHome', 'forHome']);
const SCHEMA = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v instanceof ArrayBuffer ? new Uint8Array(v) : v);
const d1 = (db) => {
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { db.prepare(sql).run(...args.map(fix)); return { success: true }; }, first: async () => db.prepare(sql).get(...args.map(fix)) ?? null, all: async () => ({ results: db.prepare(sql).all(...args.map(fix)) }) });
  return { prepare: (sql) => stmt(sql), batch: async (l) => Promise.all(l.map((x) => x.all())) };
};
const PRODUCTS = {
  '3017620422003': { product_name: 'Hazelnut Spread', brands: 'Nutella', quantity: '400 g', allergens_tags: ['en:milk', 'en:nuts', 'en:soybeans'], ingredients_text_en: 'sugar, palm oil, hazelnuts, skimmed milk powder, cocoa, lecithin (soya)', nutriments: { sugars_100g: 56, fat_100g: 31, 'saturated-fat_100g': 11, salt_100g: 0.1 }, nutriscore_grade: 'e', nova_group: 4 },
  '0737628064502': { product_name: 'Peanut Noodle Kit', brands: 'Thai Kitchen', quantity: '155 g', allergens_tags: ['en:peanuts', 'en:gluten'], ingredients_text_en: 'rice noodles, peanut sauce (peanuts, sugar, salt)', nutriments: { sugars_100g: 12, salt_100g: 2.4 }, nutriscore_grade: 'd' },
  '5000159407236': { product_name: 'Plain Oats', brands: 'Quaker', quantity: '1 kg', allergens_tags: [], ingredients_text_en: 'whole grain oats', nutriments: { sugars_100g: 1, fibre_100g: 10, salt_100g: 0 }, nutriscore_grade: 'a', nova_group: 1 },
};
globalThis.fetch = async (input) => {
  const u = String(typeof input === 'string' ? input : input.url), m = u.match(/openfoodfacts\.org\/api\/v2\/product\/(\d+)\.json/);
  if (m) return PRODUCTS[m[1]] ? new Response(JSON.stringify({ status: 1, product: PRODUCTS[m[1]] })) : new Response('{"status":0}', { status: 404 });
  if (/fcm\.googleapis/.test(u)) { pushes.push(u); return new Response('', { status: 201 }); }
  return new Response('{}', { status: 404 });
};
let pushes = [];
const errors = [];
console.error = (...a) => errors.push(a.map(String).join(' ').slice(0, 300));
const fails = new Map();
let checks = 0, requests = 0, H = 0;
function check(feature, rule, ok, detail) {
  checks++;
  const k = feature + ' | ' + rule, f = fails.get(k) || { n: 0, bad: 0, ex: [] };
  f.n++; if (!ok) { f.bad++; if (f.ex.length < SHOW) f.ex.push('home ' + H + ' ' + JSON.stringify(detail ?? '').slice(0, 420)); }
  fails.set(k, f);
}

const db = new DatabaseSync(':memory:');
db.exec(SCHEMA);
const env = { APP_PIN: 'test1234', TEST_DATES: 'on', PASSWORD_SIGNIN: 'on', HOMES_MAX: '100000', DB: d1(db), AI: { toMarkdown: async () => ({ data: '' }), run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } }, TEXT_MODEL: 'none', ASSETS: { fetch: async () => new Response('') } };
let ips = 0;
const today = new Date().toISOString().slice(0, 10);
const day = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const phone = () => {
  const p = { cookie: '', ip: '10.' + ((ips >> 16) & 255) + '.' + ((ips >> 8) & 255) + '.' + (ips++ & 255), today };
  p.call = async (method, url, body) => {
    requests++;
    const r = await W.default.fetch(new Request('https://tote.test' + url, { method, headers: { cookie: p.cookie, 'content-type': 'application/json', origin: 'https://tote.test', 'x-today': p.today, 'cf-connecting-ip': p.ip }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: () => {} });
    const data = await r.json().catch(() => ({}));
    check('server', 'no crash (500) on any request', r.status !== 500, { method, url, body, errors: errors.slice(-2) });
    const set = r.headers.getSetCookie();
    if (set.length) p.cookie = set.map((c) => c.split(';')[0]).join('; ');
    return { status: r.status, data };
  };
  return p;
};
const names = async (p) => ((await p.call('GET', '/api/items')).data.items || []).map((i) => i.name);
const receipt = async (p, lines) => { const r = await p.call('POST', '/api/scan/text', { text: 'WALMART\n' + lines.map((l) => l + '  $3.00').join('\n') + '\nTOTAL $9.00' }); if (r.data.actions) await p.call('POST', '/api/apply', { source: 'bill', store: r.data.store, actions: r.data.actions }); return r; };
const LINES = ['BANANAS', 'WHOLE MILK GAL', 'LARGE EGGS 12CT', 'JASMINE RICE 5LB', 'BABY SPINACH', 'GALA APPLES', 'CARROTS', 'DISH SOAP', 'TOILET PAPER 12RL', 'DIAPERS SIZE 4', 'ORANGE JUICE', 'ROASTED PEANUTS', 'GREEK YOGURT', 'WHEAT BREAD'];
const some = (n) => [...new Set(Array.from({ length: n }, () => pick(LINES)))];
const homes = [];

for (H = 0; H < HOMES; H++) {
  db.exec("DELETE FROM settings WHERE k LIKE 'rl:%'");
  const a = phone(), email = 'house' + H + '@example.com', password = 'correct horse ' + H;
  const up = await a.call('POST', '/api/signin/password', { email, password, create: true, name: 'Home ' + H });
  check('sign-up', 'a new home is made with email and password', up.status === 200, up);
  if (up.status !== 200) continue;
  const fresh = await names(a);
  check('privacy', 'a new home starts empty', fresh.length === 0, fresh);

  // sign back in, on another phone
  const b = phone();
  const wrong = await b.call('POST', '/api/signin/password', { email, password: 'not it at all' });
  check('sign-in', 'a wrong password opens nothing', wrong.status === 401 && (await b.call('GET', '/api/items')).status === 401, wrong);
  const again = await b.call('POST', '/api/signin/password', { email, password });
  check('sign-in', 'the right password opens the same home', again.status === 200, again);
  const taken = await phone().call('POST', '/api/signin/password', { email, password: 'someone elses 99', create: true });
  check('sign-up', 'an email already used cannot be taken', taken.status === 409 || taken.status === 401, taken);

  // health profile and barcode
  const allergy = chance(0.5) ? pick(['Peanuts', 'Milk', 'Tree nuts']) : '';
  await a.call('POST', '/api/profile', { personas: [pick(['mom', 'couple', 'student', 'solo'])], adults: int(1, 2), kids: int(0, 2), allergies: allergy ? [allergy] : [] });
  await receipt(a, some(int(3, 7)));
  const code = pick(Object.keys(PRODUCTS));
  const sc = await a.call('GET', '/api/scan/barcode?code=' + code);
  check('barcode', 'a known pack is read', sc.status === 200 && (sc.data.actions || []).length === 1, sc);
  const has = { '3017620422003': ['Milk', 'Tree nuts'], '0737628064502': ['Peanuts'], '5000159407236': [] }[code];
  if (allergy) check('barcode', 'a pack warns exactly when it holds the home allergen', has.includes(allergy) ? !!sc.data.label && sc.data.label.status !== 'ok' : !(sc.data.label && /not safe|contains/i.test(sc.data.label.text) && !has.includes(allergy)), { code, allergy, label: sc.data.label });
  check('health score', 'a score or a reason is given', !!sc.data.health && (!!sc.data.health.line), sc.data.health);
  if (sc.data.health && sc.data.health.score !== undefined) check('health score', 'a score is between 0 and 100', sc.data.health.score >= 0 && sc.data.health.score <= 100, sc.data.health);
  await a.call('POST', '/api/apply', { source: 'barcode', actions: sc.data.actions });
  const chk = await a.call('GET', '/api/scan/barcode?code=' + code + '&check=1');
  check('barcode', '"Check food" saves nothing', chk.data.check === true && chk.data.actions.length === 0, chk);
  const unk = await a.call('GET', '/api/scan/barcode?code=4006381333931');
  check('barcode', 'an unknown pack says so', unk.status === 404, unk);
  const empty = await a.call('GET', '/api/scan/barcode?code=' + code + '&empty=1');
  check('barcode', 'an empty pack goes toward the list', empty.status === 200 && ['use', 'list'].includes(empty.data.actions?.[0]?.action), empty);
  await a.call('POST', '/api/apply', { source: 'barcode', actions: empty.data.actions });
  const better = await a.call('GET', '/api/health/better?code=' + code);
  check('health score', '"Better options" answers', [200, 404, 502].includes(better.status), better);

  // recipes
  const save = await a.call('POST', '/api/cook/read', { text: 'DINNER\nPalak Paneer\nIngredients\n1 bunch spinach\n1 paneer\n1 onion\nMethod\n1. Blend the spinach.\n2. Fry the onion, add paneer.\n' });
  check('recipes', 'a typed recipe is read with no AI', save.status === 200 && (save.data.found || []).length === 1, save);
  if (save.data.found) { const k = await a.call('POST', '/api/cook/save', { recipes: save.data.found, source: 'typed' }); check('recipes', 'and saved', k.data.saved === 1, k); }

  // reminders: a phone subscribes; what is said must be about this home, name no allergy, and hold no allergen as "use it"
  const keys = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const sub = await a.call('POST', '/api/push', { endpoint: 'https://fcm.googleapis.com/x/' + H, keys: { p256dh: Buffer.from(await webcrypto.subtle.exportKey('raw', keys.publicKey)).toString('base64url'), auth: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64url') }, tz: 'America/New_York' });
  check('reminders', 'a phone can turn reminders on', sub.status === 200 && sub.data.hello === true, sub);
  for (const n of [1, 3, 7, 14, 30]) {
    a.today = day(n);
    const r = await a.call('GET', '/api/remind');
    check('reminders', 'the preview loads on later days', r.status === 200, r);
    const t = r.data.preview;
    if (t) { check('reminders', 'no allergy is named on a lock screen', !/allerg|peanut allergy|milk allergy/i.test(t.title + t.body), t); check('reminders', 'short and complete wording', !/undefined|NaN|null|\[object/.test(t.title + ' ' + t.body), t); }
  }
  a.today = today;

  // family
  const inv = await a.call('POST', '/api/home/invite', {});
  check('family', 'the founder can make an invite link', inv.status === 200 && /#join=/.test(inv.data.link), inv);
  if (inv.data.link) {
    const kid = phone(), code2 = inv.data.link.split('#join=')[1];
    const j = await kid.call('POST', '/api/signin/password', { email: 'kid' + H + '@example.com', password: 'kid password ' + H, create: true, invite: code2 });
    check('family', 'an invited person joins', j.status === 200 && j.data.joined, j);
    const [x, y] = [await names(a), await names(kid)];
    check('family', 'and sees the same home', JSON.stringify(x) === JSON.stringify(y), { x, y });
    const before = (await a.call('GET', '/api/stamp')).data.stamp;
    await kid.call('POST', '/api/chat', { text: 'add birthday candles to the list' });
    const after = (await a.call('GET', '/api/stamp')).data.stamp;
    check('family', 'one phone notices the other change', before !== after && ((await a.call('GET', '/api/items')).data.extras || []).some((e) => /candles/i.test(e.text)), { before, after });
    check('family', 'a member cannot invite, remove or delete', (await kid.call('POST', '/api/home/invite', {})).status === 403 && (await kid.call('POST', '/api/home/delete', { confirm: 'delete' })).status === 403, null);
    const mem = await a.call('GET', '/api/home/members');
    check('family', 'both are listed', (mem.data.members || []).length === 2, mem);
    const other = (mem.data.members || []).find((m) => !m.founder);
    if (other && chance(0.5)) { await a.call('POST', '/api/home/members/remove', { id: other.id }); const r = await kid.call('GET', '/api/items'); check('family', 'a removed person is locked out at once', r.status === 401, r.status); }
    else if (other) { await kid.call('POST', '/api/home/leave', {}); const m2 = await a.call('GET', '/api/home/members'); check('family', 'a person can leave', (m2.data.members || []).length === 1, m2); }
  }

  // privacy: a thing only this home has, seen by no other
  const secret = 'Zzhome ' + H + ' candle';
  await a.call('POST', '/api/extras', { text: secret, whole: true });
  homes.push({ a, secret, email });
  if (homes.length > 1) {
    const other = pick(homes.slice(0, -1));
    const seen = JSON.stringify((await a.call('GET', '/api/items')).data) + JSON.stringify((await a.call('POST', '/api/chat', { text: "what's on my list?" })).data);
    check('privacy', 'no home sees another home', !seen.includes(other.secret), other.secret);
    const theirs = (await other.a.call('GET', '/api/items')).data;
    if (theirs.items?.length) { const it = theirs.items[0]; await a.call('DELETE', '/api/items/' + it.id); check('privacy', "no home can change another's things", ((await other.a.call('GET', '/api/items')).data.items || []).some((i) => i.id === it.id), it.name); }
  }
  check('privacy', "owner-only pages stay closed to other homes", (await a.call('GET', '/api/scorecard')).status === 403 && (await a.call('GET', '/api/review')).status === 403 && (await a.call('GET', '/api/homes')).status === 403, null);

  if (chance(0.1)) {
    const d = await a.call('POST', '/api/home/delete', { confirm: 'delete' });
    check('delete home', 'deleting a home works and locks it', d.status === 200 && (await a.call('GET', '/api/items')).status === 401, d);
    const re = await phone().call('POST', '/api/signin/password', { email, password });
    check('delete home', 'its sign-in no longer opens', re.status === 401, re);
    homes.pop();
  }
}
// the hourly job, at five in the afternoon New York time, over every home with a phone
db.exec("DELETE FROM settings WHERE k LIKE 'rl:%'");
let sent = 0;
for (let m = 1; m < 60; m++) sent += (await W.tickHome(env, new Date(day(3) + 'T22:' + String(m).padStart(2, '0') + ':00Z'))).sent;
let more = 0;
for (let m = 1; m < 60; m++) more += (await W.tickHome(env, new Date(day(3) + 'T23:' + String(m).padStart(2, '0') + ':00Z'))).sent;
check('reminders', 'the hourly job sends, and at most once a day to each phone', sent > 0 && more === 0, { sent, more, errors: errors.filter((e) => /remind/.test(e)).slice(0, 3) });

const list = [...fails].map(([k, f]) => ({ k, ...f })), bad = list.filter((f) => f.bad);
console.log('homes ' + HOMES + ', seed ' + SEED + ': ' + requests + ' requests, ' + checks + ' checks, ' + list.length + ' rules, ' + bad.length + ' broken, ' + sent + ' reminders sent');
for (const f of bad) { console.log('\nFAIL ' + f.k + '  ' + f.bad + '/' + f.n); for (const e of f.ex) console.log('     ' + e); }
if (process.argv.includes('--table')) for (const f of list) console.log((f.bad ? 'x ' : '  ') + f.k + ' ' + (f.n - f.bad) + '/' + f.n);
process.exit(bad.length ? 1 : 0);
