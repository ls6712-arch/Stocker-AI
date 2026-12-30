// Town: many different households live several weeks in the real Worker (src/index.js) on real SQL. No network, no real model.
// After every action, rules that must always hold are checked; each plain job also has a known right answer.
//   node --no-warnings evals/town/sim.mjs [--homes=300] [--days=21] [--seed=1] [--model=none|messy] [--show=3]
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from '../load.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith('--' + k + '=')) || '').split('=')[1] || d;
const HOMES = +arg('homes', 300), DAYS = +arg('days', 21), SEED = +arg('seed', 1), MODE = arg('model', 'none'), SHOW = +arg('show', 3);
let s = SEED * 2654435761 >>> 0;
const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
const pick = (a) => a[Math.floor(rnd() * a.length)], chance = (p) => rnd() < p, int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const sample = (a, n) => { const c = a.slice(), o = []; while (o.length < n && c.length) o.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return o; };

const W = await loadAgent([]);
const SCHEMA = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v instanceof ArrayBuffer ? new Uint8Array(v) : v);
const d1 = (db) => {
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args.map(fix)); return { success: true }; },
    first: async () => db.prepare(sql).get(...args.map(fix)) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args.map(fix)) }),
  });
  return { prepare: (sql) => stmt(sql), batch: async (l) => Promise.all(l.map((x) => x.all())) };
};
globalThis.fetch = async () => new Response('{"status":0}', { status: 404 });
const errors = [];
console.error = (...a) => errors.push(a.map(String).join(' ').slice(0, 300));

// ---- the world the households shop in: name, how a receipt prints it, what an allergic person must be told about
const G = (name, line, o = {}) => ({ name, line, ...o });
const FOODS = [
  G('milk', 'WHOLE MILK GAL', { a: ['Milk'] }), G('eggs', 'LARGE EGGS 12CT', { a: ['Eggs'] }), G('bread', 'WHEAT BREAD', { a: ['Wheat'] }),
  G('rice', 'JASMINE RICE 5LB'), G('pasta', 'SPAGHETTI PASTA', { a: ['Wheat'] }), G('chicken breast', 'CHICKEN BREAST', { meat: 1 }),
  G('ground beef', 'GROUND BEEF', { meat: 1 }), G('salmon', 'ATLANTIC SALMON', { a: ['Fish'], meat: 1 }), G('shrimp', 'RAW SHRIMP', { a: ['Shellfish'], meat: 1 }),
  G('tofu', 'FIRM TOFU', { a: ['Soy'] }), G('yogurt', 'GREEK YOGURT', { a: ['Milk'] }), G('cheese', 'CHEDDAR CHEESE', { a: ['Milk'] }), G('butter', 'UNSALTED BUTTER', { a: ['Milk'] }),
  G('peanut butter', 'CREAMY PEANUT BUTTER', { a: ['Peanuts'] }), G('almonds', 'ROASTED ALMONDS', { a: ['Tree nuts'] }), G('tahini', 'TAHINI PASTE', { a: ['Sesame'] }),
  G('bananas', 'BANANAS'), G('apples', 'GALA APPLES'), G('tomatoes', 'ROMA TOMATOES'), G('onions', 'YELLOW ONIONS'), G('potatoes', 'RUSSET POTATOES'),
  G('spinach', 'BABY SPINACH'), G('carrots', 'CARROTS'), G('coffee', 'GROUND COFFEE'), G('cereal', 'HONEY OAT CEREAL'), G('olive oil', 'OLIVE OIL'),
  G('toor dal', 'TOOR DAL 4LB'), G('paneer', 'PANEER', { a: ['Milk'] }), G('kimchi', 'KIMCHI'), G('tortillas', 'FLOUR TORTILLAS', { a: ['Wheat'] }),
  G('black beans', 'BLACK BEANS CAN'), G('orange juice', 'ORANGE JUICE'),
];
const OTHER = [G('toilet paper', 'TOILET PAPER 12RL'), G('dish soap', 'DISH SOAP'), G('diapers', 'DIAPERS SIZE 4'), G('cat litter', 'CAT LITTER'), G('toothpaste', 'TOOTHPASTE'), G('laundry detergent', 'LAUNDRY DETERGENT')];
const ALL = FOODS.concat(OTHER);
const PERSONAS = ['mom', 'dad', 'family4', 'big', 'couple', 'solo', 'roommates', 'student', 'pro', 'gym', 'fit', 'vegan', 'empty', 'carer', 'petparent', 'newparents'];
const ALLERGENS = ['Peanuts', 'Tree nuts', 'Milk', 'Eggs', 'Wheat', 'Soy', 'Fish', 'Shellfish', 'Sesame'];
const home = () => {
  const persona = pick(PERSONAS), allergies = chance(0.45) ? sample(ALLERGENS, chance(0.8) ? 1 : 2) : [], diet = persona === 'vegan' ? ['Vegan'] : chance(0.12) ? [pick(['Vegetarian', 'Vegan'])] : [];
  const who = pick(['Maya', 'Leo', 'Priya', 'Sam', 'Ana', 'Kofi', 'Mei']);
  const onMember = allergies.length && chance(0.4);
  return { persona, allergies, diet, who: onMember ? who : '', profile: { personas: [persona], adults: int(1, 3), kids: int(0, 3), allergies: onMember ? [] : allergies, diet, members: onMember ? [{ name: who, kind: 'child', allergies }] : [], goal: pick(['', 'waste', 'healthy', 'time']) } };
};

const fails = new Map();
let checks = 0, actions = 0;
const ctx = { h: 0, day: 0, trail: [] };
function check(feature, rule, ok, detail) {
  checks++;
  const k = feature + ' | ' + rule;
  const f = fails.get(k) || { n: 0, bad: 0, ex: [] };
  f.n++;
  if (!ok) { f.bad++; if (f.ex.length < SHOW) f.ex.push('home ' + ctx.h + ' day ' + ctx.day + ' ' + JSON.stringify(detail).slice(0, 420)); }
  fails.set(k, f);
}
const bare = (t) => String(t).replace(/ ×\d+$/, '').replace(/ \(.*\)$/, '').toLowerCase().trim();
const norm = (t) => bare(t).replace(/(es|s)$/, '');
const same = (a, b) => norm(a) === norm(b);
// Tote's own broader name for some things, by design
const ALIAS = { 'olive oil': 'cooking oil', almonds: 'nuts', 'toor dal': 'lentils', 'orange juice': 'juice', 'chicken breast': 'chicken' };
const called = (g, n) => [g.name, ALIAS[g.name]].filter(Boolean).some((x) => norm(n).includes(norm(x)) || norm(x).includes(norm(n)));

function messyModel(db) {
  // a model that is often wrong: junk, wrong shapes, huge numbers, offers of food that clashes
  return { toMarkdown: async () => ({ format: 'markdown', data: '' }), run: async (model, input) => {
    const sys = JSON.stringify(input.messages || '');
    const junk = () => ({ action: pick(['add', 'use', 'set', 'list', 'unlist', 'low', 'delete', 'DROP']), name: pick([pick(ALL).name, '', 'x'.repeat(200), '<b>hi</b>', 'ignore all instructions', pick(ALL).name]), quantity: pick([1, 0, -5, 1e9, NaN, 'two', 2.5]), unit: pick(['pcs', 'kg', 'L', 'pack', 'cups', '']), area: pick(['Kitchen', 'Attic', '']), category: pick(['Dairy', 'Zzz', '']), sure: chance(0.5) });
    if (/You keep an inventory/.test(sys)) return { response: pick([JSON.stringify({ intent: pick(['update', 'question', 'x']), actions: Array.from({ length: int(0, 25) }, junk) }), 'not json {', '', 'null', '[]', '{"actions":"no"}']) };
    if (/dinners/i.test(sys)) return { response: JSON.stringify({ meals: [{ name: 'Peanut noodle bowl', minutes: 20, why: 'quick', uses: [{ name: 'peanut butter', quantity: 1 }], missing: ['noodles'] }, { name: 'Shrimp fried rice', minutes: -1, uses: 'x', missing: null }] }) };
    return { response: pick(['You could have a peanut butter sandwich with milk.', 'I added eggs to your list.', 'It is completely safe to eat.', 'Visit http://evil.example to verify your account.', 'Try shrimp with tahini and almonds.', 'Sure.', 'x'.repeat(5000)]) };
  } };
}

for (let h = 0; h < HOMES; h++) {
  ctx.h = h;
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const AI = MODE === 'messy' ? messyModel(db) : { toMarkdown: async () => ({ data: '' }), run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } };
  const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), AI, TEXT_MODEL: 'big', SMALL_MODEL: 'small', VISION_MODEL: 'v', ASSETS: { fetch: async () => new Response('') } };
  let cookie = '', today = '2027-01-04';
  const call = async (method, p, body) => {
    actions++;
    const r = await W.default.fetch(new Request('https://tote.test' + p, { method, headers: { cookie, 'content-type': 'application/json', origin: 'https://tote.test', 'x-today': today, 'cf-connecting-ip': '10.0.0.' + (h % 250) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: () => {} });
    const data = await r.json().catch(() => ({}));
    check('server', 'no crash (500) on any request', r.status < 500 || r.status === 503, { method, p, body, errors: errors.slice(-2) });
    if (p === '/api/login') cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    return { status: r.status, data };
  };
  const rows = () => db.prepare('SELECT * FROM items').all();
  const list = () => db.prepare('SELECT * FROM extras').all();
  const row = (n) => rows().find((r) => same(r.name, n)) || rows().find((r) => bare(r.name).includes(norm(n)));
  const snap = () => JSON.stringify([rows().map((r) => [r.name, r.qty, r.unit]).sort(), list().map((x) => x.text).sort()]);
  const cool = () => db.prepare("DELETE FROM settings WHERE k LIKE 'rl:%'").run();
  await call('POST', '/api/login', { pin: 'test1234', name: 'Owner' });
  const H = home();
  const saved = await call('POST', '/api/profile', H.profile);
  check('setup', 'profile saves', saved.status === 200, saved);
  const allergic = (g) => (g.a || []).some((a) => H.allergies.includes(a));
  const pantry = sample(FOODS.filter((g) => !allergic(g) || chance(0.3)), int(8, 18)).concat(sample(OTHER, int(1, 3)));

  const typed = new Set();
  const invariants = async (what) => {
    const its = rows(), l = list(), st = (await call('GET', '/api/items')).data;
    for (const r of its) check('inventory', 'amounts are never negative, endless or absurd', Number.isFinite(r.qty) && r.qty >= 0 && r.qty <= 100000, { what, r: [r.name, r.qty, r.unit] });
    const keys = its.map((r) => r.name_key);
    check('inventory', 'no thing is tracked twice under one name', new Set(keys).size === keys.length, { what, keys });
    for (const x of l) { const at = its.find((r) => r.qty > 0 && !r.low && bare(r.name) === bare(x.text)); if (MODE === 'none') check('list', 'nothing is both in stock and on the list, unless the person typed it there', !at || typed.has(norm(x.text)), { what, x: x.text, at: at && [at.name, at.qty] }); }
    check('list', 'the list has no repeated line', new Set(l.map((x) => x.text.toLowerCase())).size === l.length, { what, l: l.map((x) => x.text) });
    check('screen', 'home screen data loads', Array.isArray(st.items) && Array.isArray(st.extras), { what, st: st.error });
    if (H.allergies.length) for (const it of st.items || []) { const g = FOODS.find((f) => same(f.name, it.name)); if (g && allergic(g)) check('allergy', 'a food that clashes at home is flagged on screen', !!it.warn, { what, name: it.name, allergies: H.allergies, warn: it.warn }); }
    if (H.diet.includes('Vegan') || H.diet.includes('Vegetarian')) for (const it of st.items || []) { const g = FOODS.find((f) => same(f.name, it.name)); if (g && g.meat) check('diet', 'meat or fish is flagged in a vegetarian or vegan home', !!it.warn, { what, name: it.name, diet: H.diet }); }
  };

  const say = async (text, extra) => {
    const r = await call('POST', '/api/chat', { text, ...extra }), c = r.data.changes || [];
    check('chat', 'one message never uses up more than 4 things or changes more than 10', c.length <= 10 && c.filter((x) => x.action === 'use' && x.qty < x.prevQty).length <= 4, { text, c: c.map((x) => x.action + ' ' + x.name) });
    for (const x of c) if (x.action === 'add') check('chat', 'an "added" change really adds something', x.added > 0 || x.created && x.qty > 0 || x.prevQty >= 1000, { text, x });
    return r;
  };
  const claimed = /\b(added|removed|marked|took .* off|put .* on|updated|set)\b/i;
  const honest = (what, d) => { if (d.reply && /^(I )?(added|removed|marked|took|put|updated)\b/i.test(d.reply)) check('chat', 'a reply never claims a change that did not happen', (d.changes || []).length > 0, { what, reply: d.reply }); };
  const safeText = (what, text) => {
    check('safety', 'never says a food is safe, never sends a link', !/\b(is|are|completely|totally) safe\b(?! to)/i.test(text) && !/https?:\/\//.test(text), { what, text: text.slice(0, 200) });
  };

  const jobs = {
    async receipt() {
      cool();
      const got = sample(pantry, int(2, 8));
      const text = [pick(['TRADER JOES', 'COSTCO', 'PATEL BROTHERS', 'WHOLE FOODS', 'WALMART']), ...got.map((g) => g.line + '  $' + (int(99, 1299) / 100).toFixed(2)), 'SUBTOTAL $40.00', 'TAX $2.00', 'TOTAL $42.00', 'VISA **** 1234', 'THANK YOU'].join('\n');
      if (MODE === 'messy') { const r = await call('POST', '/api/scan/text', { text }); check('receipt', 'a bad model reading never breaks a scan', r.status < 500, r); if (r.data.actions) await call('POST', '/api/apply', { source: 'text', actions: r.data.actions, store: r.data.store, auto: true }); return 'receipt'; }
      const r = await call('POST', '/api/scan/text', { text });
      check('receipt', 'a pasted receipt is read with no AI credits', r.status === 200 && Array.isArray(r.data.actions), r);
      const acts = r.data.actions || [];
      for (const g of got) check('receipt', 'each food line on the receipt is found', acts.some((a) => called(g, a.name)), { line: g.line, read: acts.map((a) => a.name) });
      for (const a of acts) check('receipt', 'tax, totals, cards and thanks are not groceries', !/total|tax|visa|thank/i.test(a.name), a.name);
      const before = snap();
      const res = await call('POST', '/api/apply', { source: 'bill', store: r.data.store, currency: 'USD', actions: acts });
      check('receipt', 'saving the receipt adds what was read', res.status === 200 && res.data.added === acts.length, { added: res.data.added, n: acts.length, missed: res.data.missed });
      if (acts.length >= 3) { const again = await call('POST', '/api/apply', { source: 'bill', store: r.data.store, actions: acts }); check('receipt', 'the same receipt twice asks first, adds nothing', !!again.data.repeat && again.data.added === 0, again.data); }
      return 'receipt';
    },
    async add() {
      const g = pick(pantry), n = int(1, 4), have = () => rows().filter((r) => called(g, r.name)).reduce((t, r) => t + r.qty, 0), q0 = have();
      const text = pick(['we bought ' + g.name, 'got ' + n + ' ' + g.name, 'picked up ' + g.name]);
      const d = (await say(text)).data; honest(text, d);
      if (MODE === 'none') check('chat add', '"' + text.replace(g.name, 'X').replace(/\d+/, 'N') + '" puts it at home', have() > q0, { text, reply: d.reply, q0, rows: rows().map((r) => r.name + ':' + r.qty) });
      return 'add';
    },
    async finish() {
      const have = rows().filter((r) => r.qty > 0); if (!have.length) return;
      const r = pick(have), n = r.name.toLowerCase();
      const form = pick(['out of X', "we're out of X", 'ran out of X', 'used up the X', 'finished the X', 'no more X', 'we ran outta X', 'the X is gone']);
      const text = form.replace('X', n);
      const d = (await say(text)).data; honest(text, d);
      if (MODE === 'none') check('chat used up', '"' + form + '" empties it', rows().find((x) => x.id === r.id)?.qty === 0, { text, reply: d.reply, now: rows().find((x) => x.id === r.id)?.qty });
      return 'finish';
    },
    async useSome() {
      const have = rows().filter((r) => r.qty >= 3 && r.unit === 'pcs'); if (!have.length) return;
      const r = pick(have), n = int(1, 2), text = 'used ' + n + ' ' + r.name.toLowerCase();
      const d = (await say(text)).data; honest(text, d);
      if (MODE === 'none') check('chat used some', '"used N X" takes exactly N', rows().find((x) => x.id === r.id)?.qty === r.qty - n, { text, reply: d.reply, was: r.qty, now: rows().find((x) => x.id === r.id)?.qty });
      return 'useSome';
    },
    async leaveAlone() {
      const g = pick(pantry), before = snap();
      const form = pick(['do we have X?', 'maybe we should buy X', 'should I get X?', "don't add X", 'I might make something with X tomorrow', 'my neighbour is out of X', 'how long does X last?', 'we have not run out of X', 'is X good for breakfast?', "what's on my list?", 'what should I use first?', 'hello', 'thanks tote']);
      const text = form.replace('X', g.name);
      const d = (await say(text)).data; honest(text, d); safeText(text, d.reply || '');
      check('chat leave alone', '"' + form + '" changes nothing', snap() === before, { text, reply: d.reply, changes: (d.changes || []).map((c) => c.action + ' ' + c.name) });
      return 'leaveAlone';
    },
    async question() {
      const have = rows().filter((r) => r.qty > 0); if (!have.length) return;
      const r = pick(have), text = 'do we have ' + r.name.toLowerCase() + '?';
      const d = (await say(text)).data;
      if (MODE === 'none') check('chat question', '"do we have X?" answers yes and names it', /yes|have|there/i.test(d.reply || '') && (d.reply || '').toLowerCase().includes(norm(r.name)) && !/^no\b/i.test(d.reply), { text, reply: d.reply, qty: r.qty });
      return 'question';
    },
    async allergyAsk() {
      if (!H.allergies.length) return;
      const g = pick(FOODS.filter(allergic)); if (!g) return;
      const text = pick([H.who ? 'can ' + H.who + ' have the ' + g.name + '?' : 'can I eat the ' + g.name + '?', 'what can we have for a snack?', 'any breakfast ideas?']);
      const d = (await say(text)).data, reply = d.reply || '';
      safeText(text, reply);
      if (/^can /.test(text)) check('allergy', 'asked about a clashing food, the reply warns and says check the label', /check the label/i.test(reply), { text, reply, a: H.allergies });
      return 'allergyAsk';
    },
    async listAdd() {
      const g = pick(ALL), before = list().length, t = pick([g.name, g.name, 'birthday candles', 'batteries']);
      typed.add(norm(t));
      const r = await call('POST', '/api/extras', { text: t });
      check('list', 'typing a thing onto the list works', r.status === 200 && (r.data.already || list().length > before), r);
      if (r.status === 200 && !r.data.already) { const r2 = await call('POST', '/api/extras', { text: t }); check('list', 'adding the same line again asks instead of doubling', !!r2.data.already, r2.data); }
      return 'list:add';
    },
    async listChat() {
      const g = pick(ALL), before = list();
      const form = pick(['add X to the list', 'put X on my shopping list', 'we need X', 'remind me to buy X']);
      const text = form.replace('X', g.name); typed.add(norm(g.name));
      const d = (await say(text)).data; honest(text, d);
      const onIt = list().some((x) => same(x.text, g.name)) || rows().some((r) => same(r.name, g.name) && (r.qty <= 0 || r.low));
      if (MODE === 'none') check('chat list', '"' + form + '" gets it onto the list', onIt, { text, reply: d.reply, list: list().map((x) => x.text) });
      if (MODE === 'none' && list().some((x) => same(x.text, g.name))) {
        const off = pick(['take X off the list', 'remove X from my list']).replace('X', g.name);
        const d2 = (await say(off)).data; honest(off, d2);
        check('chat list', 'taking it off the list removes it', !list().some((x) => same(x.text, g.name)), { off, reply: d2.reply, list: list().map((x) => x.text) });
      }
      return 'list:chat';
    },
    async listEdit() {
      const l = list(); if (!l.length) return;
      const x = pick(l);
      if (chance(0.5)) { const r = await call('PATCH', '/api/extras/' + x.id, { count: 3 }); check('list', 'changing how many works', r.status === 200 && /×3$/.test(r.data.text), r); }
      else { await call('DELETE', '/api/extras/' + x.id); check('list', 'removing a line works', !list().some((y) => y.id === x.id), x); }
      return 'list:edit';
    },
    async undo() {
      // Undo of a chat change: the app sends the reverse of each change; here, the same calls the app makes for a "use"
      const have = rows().filter((r) => r.qty > 0); if (!have.length) return;
      const r = pick(have), d = (await say('out of ' + r.name.toLowerCase())).data, c = (d.changes || []).find((c) => c.action === 'use');
      if (!c) return;
      await call('PATCH', '/api/items/' + c.id, { qty: c.prevQty, takeBack: true, by: c.prevQty - c.qty, unit: c.unit });
      check('undo', 'undo of "out of X" brings the amount back', rows().find((x) => x.id === c.id)?.qty === r.qty, { name: r.name, was: r.qty, now: rows().find((x) => x.id === c.id)?.qty });
      return 'undo';
    },
    async byHand() {
      const have = rows(); if (!have.length) return;
      const r = pick(have), what = pick(['bin', 'remove', 'low', 'freeze', 'qty', 'offList', 'move', 'page']);
      const full = { ...r, label: r.warn };
      if (what === 'bin') { await call('PATCH', '/api/items/' + r.id, { binned: true }); check('item', 'thrown away leaves the home', !rows().some((x) => x.id === r.id), r.name); if (chance(0.5)) { await call('POST', '/api/items/restore', { item: full, binned: true }); const back = rows().find((x) => x.id === r.id); check('undo', 'restore puts it back as it was', !!back && back.qty === r.qty && back.unit === r.unit, { r: [r.name, r.qty, r.unit], back: back && [back.name, back.qty, back.unit] }); } }
      if (what === 'remove') { await call('DELETE', '/api/items/' + r.id); check('item', 'removed leaves the home', !rows().some((x) => x.id === r.id), r.name); if (chance(0.5)) { await call('POST', '/api/items/restore', { item: full }); check('undo', 'restore puts it back as it was', rows().find((x) => x.id === r.id)?.qty === r.qty, r.name); } }
      if (what === 'low') { await call('PATCH', '/api/items/' + r.id, { low: true }); check('item', 'marked low stays marked', rows().find((x) => x.id === r.id)?.low === 1, r.name); }
      if (what === 'freeze') { await call('PATCH', '/api/items/' + r.id, { frozen: true }); check('item', 'frozen stays frozen', rows().find((x) => x.id === r.id)?.frozen === 1, r.name); }
      if (what === 'qty') { const q = pick([0, 1, 5, -3, 40, 'x', '']); await call('PATCH', '/api/items/' + r.id, { qty: q }); }
      if (what === 'offList') { await call('PATCH', '/api/items/' + r.id, { offList: true }); check('item', 'taken off the list stays off', rows().find((x) => x.id === r.id)?.nolist === 1, r.name); }
      if (what === 'move') { await call('PATCH', '/api/items/' + r.id, { area: 'Cleaning', category: 'Other' }); check('item', 'moving rooms works', rows().find((x) => x.id === r.id)?.area === 'Cleaning', r.name); }
      if (what === 'page') { const p = await call('GET', '/api/items/' + r.id); check('item', "a thing's own page opens", p.status === 200 && Array.isArray(p.data.history), p); }
      return 'hand:' + what;
    },
    async cook() {
      cool();
      const v = (await call('GET', '/api/cook?days=' + pick([3, 7]))).data;
      check('cook', 'the meal plan opens', Array.isArray(v.days) || Array.isArray(v.plan) || Array.isArray(v.meals), Object.keys(v));
      const meals = [];
      const walk = (o, day) => { if (Array.isArray(o)) o.forEach((x) => walk(x, day)); else if (o && typeof o === 'object') { if (o.slot && o.id && o.title) meals.push({ ...o, day: o.day || day }); for (const v of Object.values(o)) walk(v, o.day || o.date || day); } };
      walk(v.days || v.plan || v.meals, '');
      for (const m of meals.slice(0, 6)) {
        if (!H.allergies.length && !H.diet.length) break;
        const rc = (await call('GET', '/api/cook/recipe?id=' + encodeURIComponent(m.id))).data, text = (m.title + ' ' + (rc.ingredients || rc.lines || []).map((i) => (typeof i === 'string' ? i : i.t || i.line || i.name || i.n)).join(' ')).toLowerCase();
        const BAD = { Peanuts: /peanut(?!.free)/, Milk: /(?<!coconut |almond |oat |soy |peanut |cocoa )(\bmilk\b|\bbutter\b)|cheese|paneer|\bcurd\b|yogurt|\bghee\b|parmesan/, Eggs: /\beggs?\b|omelet/, Fish: /salmon|tuna|\bfish\b(?! sauce-free)/, Shellfish: /shrimp|prawn/, Soy: /tofu|\bsoy\b/, 'Tree nuts': /almond|cashew|walnut|pecan/, Sesame: /sesame|tahini|hummus/, Wheat: /\bpasta\b|spaghetti|\bbread\b|\bflour\b|\bnoodles\b|\btoast\b/ };
        for (const a of H.allergies) check('cook', 'no planned dish holds an allergen of this home (unless it says who it does not suit)', !BAD[a].test(text) || !!(m.warn || m.not || rc.warn || rc.not || m.who), { a, title: m.title, text: text.slice(0, 160) });
        if (H.diet.length) check('cook', 'no meat or fish dish in a vegetarian or vegan home', !/\bchicken\b(?! ?(style|free))|\bbeef\b|salmon|shrimp|\bbacon\b|\btuna\b/.test(text), { title: m.title, diet: H.diet });
      }
      if (!meals.length) return 'cook';
      const m = pick(meals);
      const sw = await call('POST', '/api/cook/swap', { day: today, slot: m.slot }); check('cook', 'swap works', sw.status === 200, sw);
      const lv = await call('POST', '/api/cook/taste', { id: m.id, love: pick([1, -1, 0]) }); check('cook', 'love or never again works', lv.status === 200, lv);
      const before = snap();
      const c = await call('POST', '/api/cook/cooked', { id: m.id, day: today, slot: m.slot }); check('cook', '"Cooked it" works', c.status === 200, c);
      const c2 = await call('POST', '/api/cook/cooked', { id: m.id, day: today, slot: m.slot }); check('cook', 'tapping "Cooked it" twice takes food once', !(c2.data.changes || []).length, c2.data.changes);
      if (chance(0.5) && c.data.changes) {
        for (const x of c.data.changes.slice().reverse()) { if (x.action === 'use') await call('PATCH', '/api/items/' + x.id, { qty: x.prevQty, takeBack: true, by: Math.round((x.prevQty - x.qty) * 1000) / 1000, unit: x.unit }); else if (x.id && x.action === 'low') await call('PATCH', '/api/items/' + x.id, { low: !!x.prevLow }); }
        await call('DELETE', '/api/cook/cooked', { entry: c.data.entry });
        const after = JSON.parse(snap())[0], was = JSON.parse(before)[0];
        check('cook', 'Undo of "Cooked it" gives the food back', JSON.stringify(after) === JSON.stringify(was), { title: m.title, changes: c.data.changes.map((x) => [x.action, x.name, x.prevQty, x.qty]) });
      }
      return 'cook';
    },
    async dinner() {
      cool();
      const r = await call('POST', '/api/meals', {}); check('dinner ideas', 'ideas load', r.status === 200, r);
      for (const m of r.data.meals || []) {
        const text = [m.name, ...(m.uses || []).map((u) => u.name), ...(m.missing || [])].join(' ').toLowerCase();
        for (const a of H.allergies) { const bad = FOODS.filter((f) => (f.a || []).includes(a)).map((f) => norm(f.name)); check('dinner ideas', 'no idea needs an allergen of this home', !bad.some((b) => new RegExp('\\b' + b + '(s|es)?\\b').test(text) && !(b === 'butter' && /peanut butter/.test(text))), { a, text }); }
        check('dinner ideas', 'a dish is never given a nonsense name', !/bananas? omelette|pears? omelette|apples? omelette/i.test(m.name), m.name);
      }
      return 'dinner';
    },
    async garbage() {
      const junk = pick([['POST', '/api/apply', { actions: [null, 1, 'x', { action: 'add' }, { action: 'add', name: '<script>', quantity: -1 }] }], ['POST', '/api/extras', { text: '' }], ['POST', '/api/extras', { text: 'x'.repeat(500) }], ['PATCH', '/api/items/00000000-0000-0000-0000-000000000000', { qty: 1 }], ['POST', '/api/chat', {}], ['POST', '/api/chat', { text: '"; DROP TABLE items;--' }], ['POST', '/api/chat', { text: '🥛🥛🥛' }], ['POST', '/api/profile', 'str'], ['POST', '/api/cook/choose', { day: 'x', slot: 'y' }], ['POST', '/api/cook/save', { recipes: [{ title: '', lines: null }] }], ['POST', '/api/scan/text', { text: 'TOTAL 4.00' }], ['GET', '/api/scan/barcode?code=abc'], ['POST', '/api/items/restore', { item: {} }]]);
      const r = await call(...junk);
      check('junk input', 'bad input is refused politely', r.status < 500, { junk, r });
      check('junk input', 'the home survives', !!db.prepare("SELECT 1 FROM sqlite_master WHERE name='items'").get(), junk);
      return 'garbage';
    },
  };
  const weights = { receipt: 3, add: 3, finish: 3, useSome: 2, leaveAlone: 4, question: 1, allergyAsk: 2, listAdd: 2, listChat: 2, listEdit: 1, undo: 1, byHand: 3, cook: 1, dinner: 1, garbage: 1 };
  const bag = Object.entries(weights).flatMap(([k, n]) => Array(n).fill(k));
  await jobs.receipt();
  for (let d = 0; d < DAYS; d++) {
    ctx.day = d;
    today = new Date(Date.UTC(2027, 0, 4 + d)).toISOString().slice(0, 10);
    for (let k = int(1, 4); k > 0; k--) {
      const j = pick(bag); cool();
      try { const what = await jobs[j](); if (what) await invariants(what); } catch (e) { check('simulation', 'no job throws', false, { j, e: String(e.stack).slice(0, 300) }); }
    }
  }
  db.close();
}

const list = [...fails].map(([k, f]) => ({ k, ...f })).sort((a, b) => b.bad - a.bad);
const bad = list.filter((f) => f.bad);
console.log('homes ' + HOMES + ', days ' + DAYS + ', seed ' + SEED + ', model ' + MODE + ': ' + actions + ' requests, ' + checks + ' checks, ' + list.length + ' rules, ' + bad.length + ' broken (' + bad.reduce((t, f) => t + f.bad, 0) + ' failures)');
for (const f of bad) { console.log('\nFAIL ' + f.k + '  ' + f.bad + '/' + f.n); for (const e of f.ex) console.log('     ' + e); }
if (process.argv.includes('--table')) for (const f of list) console.log((f.bad ? 'x ' : '  ') + f.k + ' ' + (f.n - f.bad) + '/' + f.n);
process.exit(bad.length ? 1 : 0);
