// Health scores (19 Dec 2026). A scanned food gets a score out of 100, Tote's own sum of three published inputs that are shown
// with it: the Nutri-Score letter (nutrition), the NOVA group (how processed it is) and additives that carry an official
// warning or ban somewhere. It is a reading of the label data, never a verdict on the person. Every check has its opposite:
//   - a score needs a Nutri-Score; a missing part is left out and said, never read as good or bad;
//   - baby food, formula, alcohol and supplements get no score;
//   - only additives with an official flag count, and a pack that says "no artificial colours" is not flagged;
//   - a receipt line gets a score only when it is a thing this home scanned before; nothing is guessed from a name;
//   - scores are on unless the home turns them off (one switch); the data is kept either way;
//   - better options come from the same shelf of the product database, score higher, and never clash with an allergy at home;
//   - no calories, no "healthy" or "junk", no "safe".
// Runs the Worker's real code and real SQL on an in-memory database, with stand-ins for Open Food Facts and the model.
//
//   node --no-warnings evals/health.mjs
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from './load.mjs';

const results = [];
const check = (name, pass, detail) => results.push([!!pass, name, pass ? '' : JSON.stringify(detail ?? '').slice(0, 500)]);
const tryIt = async (name, fn) => { try { await fn(); } catch (e) { check(name + ' (crashed)', false, String((e && e.stack) || e).slice(0, 500)); } };
const DAY = '2026-12-19';

let A = null;
try { A = await loadAgent(['productFrom', 'healthScore', 'scoreLine', 'basketOf', 'cleanProfile', 'scopeSql', 'WATCH', 'scoreRowFor']); }
catch (e) { A = await loadAgent(['productFrom', 'cleanProfile', 'scopeSql']); }
const has = (k) => typeof A[k] === 'function' || (A[k] && typeof A[k] === 'object');

// ---------- what the product database gives ----------
const off = (p) => ({ status: 1, product: { product_name: 'Test', brands: 'Brand', quantity: '500 g', allergens_tags: [], traces_tags: [], labels_tags: [], nutriments: {}, categories_tags: ['en:snacks'], ...p } });
await tryIt('product', async () => {
  const p = A.productFrom(off({ nutriscore_grade: 'D', nova_group: 4, additives_tags: ['en:e129', 'en:e330'], compared_to_category: 'en:breakfast-cereals', code: '8901000001115' }));
  check('the Nutri-Score letter is kept, in small letters', p && p.grade === 'd', p);
  check('the NOVA group is kept as a number', p && p.nova === 4, p);
  check('the additives are kept by their E number', p && Array.isArray(p.additives) && p.additives.includes('e129') && p.additives.includes('e330'), p);
  check('the shelf it is compared on is kept', p && p.shelf === 'en:breakfast-cereals', p);
  const u = A.productFrom(off({ nutriscore_grade: 'unknown', nova_group: '' }));
  check('opposite: "unknown" is no grade, not a grade', u && !u.grade && !u.nova, u);
  const na = A.productFrom(off({ nutriscore_grade: 'not-applicable', nova_group: 7 }));
  check('opposite: "not-applicable" and an impossible NOVA group are dropped', na && !na.grade && !na.nova, na);
  const sh = A.productFrom(off({ categories_hierarchy: ['en:snacks', 'en:salty-snacks', 'en:chips'] }));
  check('with no compared shelf, the most specific category is used', sh && sh.shelf === 'en:chips', sh);
});

// ---------- the score ----------
const prod = (o = {}) => ({ name: 'Test', brand: '', size: '', text: 'Test', allergens: [], traces: [], labels: [], ingredients: 'oats', per100: null, drink: false, grade: 'a', nova: 1, additives: [], cats: [], shelf: '', ...o });
await tryIt('score', async () => {
  if (!has('healthScore')) return check('there is a health score', false, 'healthScore is missing');
  // 24 Dec, asked by Sushmitha: the mix is now nutrition 60, additives 30, organic 10; processing is shown and not counted
  const org = ['en:organic'];
  const top = A.healthScore(prod({ labels: org }));
  check('Nutri-Score A, no flagged additives, organic label: 100', top && top.score === 100, top);
  check('the same with no organic label: 90', A.healthScore(prod()).score === 90, A.healthScore(prod()));
  const low = A.healthScore(prod({ grade: 'e', nova: 4, additives: ['e129', 'e250', 'e951'], ingredients: 'sugar, colour (e129)' }));
  check('Nutri-Score E and three flagged additives: 0', low && low.score === 0, low);
  const mid = A.healthScore(prod({ grade: 'c', nova: 3 }));
  check('Nutri-Score C, nothing flagged, not organic: 60 (30 + 30 + 0)', mid && mid.score === 60, mid);
  check('each part is given with the score', mid && mid.parts && mid.parts.nutrition === 30 && mid.parts.additives === 30 && mid.parts.organic === 0, mid);
  check('processing changes nothing', A.healthScore(prod({ grade: 'c', nova: 4 })).score === mid.score && A.healthScore(prod({ grade: 'c', nova: 0 })).score === mid.score);
  check('bands: 75 and up, 50 and up, 25 and up, below', top.band === 'Excellent' && mid.band === 'Good' && A.healthScore(prod({ grade: 'd', additives: ['e129'] })).band === 'Fair' && low.band === 'Poor', [mid.band, low.band]);
  const mod = A.healthScore(prod({ labels: org, additives: ['e129'] }));
  check('a moderate additive takes 15 off', mod.score === 85 && mod.parts.additives === 15 && !mod.capped, mod);
  const high = A.healthScore(prod({ labels: org, additives: ['e250'] }));
  check('a high additive takes 30 off and holds the food at 49', high.score === 49 && high.capped && high.parts.additives === 0, high);
  check('opposite: a food already under 49 is not marked as held', A.healthScore(prod({ grade: 'e', additives: ['e250'] })).capped === false);
  const noIng = A.healthScore(prod({ grade: 'b', ingredients: '', additives: [] }));
  check('with no ingredient list, additives are left out, not counted as none', noIng && noIng.score === Math.round(45 / 70 * 100) && !noIng.basis.includes('additives'), noIng);
  check('opposite: no Nutri-Score, no health score', A.healthScore(prod({ grade: '' })) === null);
  for (const [c, why] of [['en:infant-formulas', 'formula'], ['en:baby-foods', 'baby food'], ['en:alcoholic-beverages', 'alcohol'], ['en:dietary-supplements', 'supplements']]) check('opposite: no score for ' + why, A.healthScore(prod({ cats: [c] })) === null, A.healthScore(prod({ cats: [c] })));
  const txt = A.healthScore(prod({ grade: 'c', nova: 4, additives: [], ingredients: 'sugar, corn syrup, red 40, yellow 5, salt' }));
  check('flagged additives are found in the ingredient list too (Red 40, Yellow 5)', txt && txt.flagged.map((f) => f.code).sort().join() === 'e102,e129', txt && txt.flagged);
  const plain = A.healthScore(prod({ grade: 'c', nova: 4, additives: ['e330', 'e322', 'e500'] }));
  check('opposite: an additive with no official flag (citric acid, lecithin, baking soda) costs nothing', plain && plain.flagged.length === 0 && plain.parts.additives === 30, plain);
  const free = A.healthScore(prod({ grade: 'c', nova: 3, ingredients: 'milk, sugar, cocoa. contains no artificial colours or preservatives.' }));
  check('opposite: "no artificial colours" on the pack is not a flagged additive', free && free.flagged.length === 0, free);
  const dup = A.healthScore(prod({ grade: 'c', nova: 3, additives: ['e129'], ingredients: 'sugar, allura red ac (e129)' }));
  check('opposite: one additive found twice counts once', dup && dup.flagged.length === 1, dup && dup.flagged);
  check('every flagged additive carries the public body behind its flag', has('WATCH') && Object.values(A.WATCH).every((w) => w.name && /\b(EU|IARC|FDA|FSSAI|UK|California)\b/.test(w.why)), A.WATCH);
});

// ---------- how it is said ----------
const BAD = /\b(safe|unsafe|healthy|unhealthy|junk|bad for|good for|toxic|poison|cancer|calorie|kcal|guilt|cheat|avoid this)\b/i;
await tryIt('line', async () => {
  if (!has('scoreLine')) return check('there is a score line', false, 'scoreLine is missing');
  const s = A.healthScore(prod({ grade: 'd', nova: 4, additives: ['e129'] }));
  const line = A.scoreLine(s);
  check('the line gives the score out of 100 and its band', /\b30 of 100\b/.test(line) && /Fair/.test(line), line);
  check('the line says what it rests on: the letter, the processing, the additive by name', /Nutri-Score D/.test(line) && /ultra-processed/i.test(line) && /E129/.test(line) && /Allura red/i.test(line), line);
  check('the line says where the data comes from and that the pack can differ', /Open Food Facts/.test(line) && /pack/i.test(line), line);
  check('opposite: no verdict words, no calories, no "safe"', !BAD.test(line), line);
  check('short: under 240 characters', line.length < 240, line.length);
  const part = A.scoreLine(A.healthScore(prod({ grade: 'b', ingredients: '' })));
  check('a score with a part missing says so', /no ingredient list/i.test(part) && /scaled to 100/.test(part), part);
  const best = A.scoreLine(A.healthScore(prod()));
  check('opposite: even the top score is not called healthy', !BAD.test(best), best);
});

// ---------- the profile ----------
await tryIt('profile', async () => {
  const p = (o) => A.cleanProfile({ personas: ['couple'], adults: 2, ...o });
  check('scores are on unless the home turns them off', p({}).scores === true, p({}).scores);
  check('a home can turn them off', p({ scores: false }).scores === false);
  check('opposite: anything but false leaves them on', p({ scores: 'no' }).scores === true && p({ scores: 0 }).scores === true);
});

// ---------- the week's basket ----------
await tryIt('basket', async () => {
  if (!has('basketOf')) return check('there is a week\'s basket', false, 'basketOf is missing');
  const scores = { 'choco crunch cereal': { name: 'Choco Crunch Cereal', score: 21, code: '8901000001115' }, 'plain oats': { name: 'Plain Oats', score: 100, code: '8901000002228' }, 'honey flakes': { name: 'Honey Flakes', score: 40, code: '8901000004444' } };
  const items = { spinach: { name: 'Spinach', category: 'Produce' }, bananas: { name: 'Bananas', category: 'Produce' }, 'dish soap': { name: 'Dish soap', category: 'Cleaning' }, milk: { name: 'Milk', category: 'Dairy' } };
  const bought = [['choco crunch cereal', '2026-12-18'], ['plain oats', '2026-12-17'], ['honey flakes', '2026-12-15'], ['spinach', '2026-12-16'], ['bananas', '2026-12-19'], ['milk', '2026-12-18'], ['dish soap', '2026-12-18'], ['plain oats', '2026-12-01']].map(([name_key, b]) => ({ name_key, bought: b }));
  const b = A.basketOf(bought, scores, items, DAY);
  check('the last 7 days only', b && b.scored === 3, b);
  check('the average of what had a score', b && b.avg === Math.round((21 + 100 + 40) / 3), b);
  check('fresh fruit and vegetables are counted on their own, with no number made up for them', b && b.fresh === 2, b);
  check('food with no score is counted, not hidden', b && b.unscored === 1, b);
  check('opposite: things that are not food are left out entirely', b && b.scored + b.fresh + b.unscored === 6, b);
  check('the lower ones are listed, lowest first, only below 50', b && b.lower.map((x) => x.name).join() === 'Choco Crunch Cereal,Honey Flakes', b && b.lower);
  check('opposite: a home with nothing scored has no basket to show', A.basketOf([{ name_key: 'milk', bought: DAY }], scores, items, DAY).show === false);
  check('a basket is shown once three things count', b.show === true);
});

// ---------- a longer name on an order screen ----------
await tryIt('names', async () => {
  if (!has('scoreRowFor')) return check('a longer name finds its product by the strict name rule', false, 'scoreRowFor is missing');
  const rows = [{ name_key: 'plain oats', score: 100 }, { name_key: 'nutella', score: 10 }, { name_key: 'milk', score: 60 }, { name_key: 'choco crunch cereal', score: 21 }];
  const by = Object.fromEntries(rows.map((r) => [r.name_key, r]));
  const m = (k) => (A.scoreRowFor(k, by, rows) || {}).name_key || '';
  check('an order line with the brand and size in front and behind finds its product', m('field plain oats 1 kg') === 'plain oats', m('field plain oats 1 kg'));
  check('a one-word product name finds its line ("Ferrero Nutella 750 g")', m('ferrero nutella 750 g') === 'nutella', m('ferrero nutella 750 g'));
  check('opposite: a different thing that starts with the name is not it ("Plain Oats Cookies")', m('plain oats cookies') === '', m('plain oats cookies'));
  check('opposite: "Nutella Biscuits" is not Nutella', m('nutella biscuits') === '');
  check('opposite: an everyday one-word name never lends its score ("Whole Milk")', m('whole milk') === '', m('whole milk'));
  check('opposite: a shorter name never takes a longer product\'s score ("Oats", "Cereal")', m('oats') === '' && m('cereal') === '');
  check('opposite: "Choco Crunch Cereal Bars" is not the cereal', m('choco crunch cereal bars') === '');
});

// ---------- the whole way through, on the real Worker ----------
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
const P = {
  '8901000001115': { code: '8901000001115', product_name: 'Choco Crunch Cereal', brands: 'Crunchy', quantity: '375 g', nutriscore_grade: 'd', nova_group: 4, additives_tags: ['en:e129'], ingredients_text_en: 'sugar, wheat flour, cocoa, colour (allura red e129)', allergens_tags: ['en:gluten'], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals' },
  '8901000002228': { code: '8901000002228', product_name: 'Plain Oats', brands: 'Field', quantity: '1 kg', nutriscore_grade: 'a', nova_group: 1, additives_tags: [], ingredients_text_en: 'whole grain oats', allergens_tags: [], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals' },
  '8901000003331': { code: '8901000003331', product_name: 'Peanut Oat Clusters', brands: 'Field', quantity: '400 g', nutriscore_grade: 'a', nova_group: 3, additives_tags: [], ingredients_text_en: 'oats, peanuts, honey', allergens_tags: ['en:peanuts'], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals' },
  '8901000004444': { code: '8901000004444', product_name: 'Honey Flakes', brands: 'Sun', quantity: '500 g', nutriscore_grade: 'c', nova_group: 4, additives_tags: ['en:e129'], ingredients_text_en: 'corn, sugar, honey', allergens_tags: [], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals' },
  '8901000005557': { code: '8901000005557', product_name: 'Starter Formula', brands: 'Tiny', quantity: '800 g', nutriscore_grade: 'b', nova_group: 4, additives_tags: [], ingredients_text_en: 'milk, lactose', allergens_tags: ['en:milk'], categories_tags: ['en:infant-formulas'] },
  '8901000006677': { code: '8901000006677', product_name: 'Blank Box', brands: 'Odd', quantity: '50 g', nutriscore_grade: 'unknown', ingredients_text_en: '', allergens_tags: [], categories_tags: ['en:snacks'] },
  '8901000006660': { code: '8901000006660', product_name: 'Mystery Bar', brands: 'Odd', quantity: '50 g', nutriscore_grade: 'unknown', ingredients_text_en: 'dates, nuts', allergens_tags: ['en:nuts'], categories_tags: ['en:snacks'] },
};
const calls = { model: 0, search: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  const s = String(u);
  const one = s.match(/product\/(\d+)\.json/);
  if (one) { const p = P[one[1]]; return new Response(JSON.stringify(p ? { status: 1, product: { labels_tags: [], traces_tags: [], nutriments: {}, ...p } } : { status: 0 }), { status: 200 }); }
  if (/\/search\?/.test(s)) { calls.search.push(s); return new Response(JSON.stringify({ products: [P['8901000001115'], P['8901000002228'], P['8901000003331'], P['8901000004444']].map((p) => ({ labels_tags: [], traces_tags: [], nutriments: {}, ...p })) }), { status: 200 }); }
  return new Response('{}', { status: 404 });
};
const W = await loadAgent(['evalVersion']);
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const plan = (name) => JSON.stringify({ intent: 'update', store: '', purchaseDate: '', currency: '', actions: [{ action: 'add', name, quantity: 1, unit: 'pcs', area: 'Kitchen', category: 'Pantry', sure: true }] });
const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), TEXT_MODEL: 'm', SMALL_MODEL: 'm', DELEGATE: 'off', ASSETS: { fetch: async () => new Response('') },
  AI: { run: async (model, input) => { calls.model++; const said = JSON.stringify(input.messages || input.prompt || ''); const m = said.match(/Bought one of: ([^,"\\]+)/); return { response: plan(m ? m[1].replace(/^\S+ /, '') : 'Thing') }; } } };
let cookie = '';
const call = async (method, pth, body, hdr = {}) => {
  const res = await W.default.fetch(new Request('https://stocker.test' + pth, { method, headers: { cookie, 'content-type': 'application/json', origin: 'https://stocker.test', 'x-today': DAY, 'cf-connecting-ip': '10.0.0.1', 'cf-ipcountry': 'IN', ...hdr }, body: body ? JSON.stringify(body) : undefined }), env);
  return { status: res.status, data: await res.json().catch(() => ({})), res };
};
const scanApply = async (code) => { const s = await call('GET', '/api/scan/barcode?code=' + code); const a = s.status === 200 ? await call('POST', '/api/apply', { source: 'barcode', auto: true, actions: s.data.actions }) : null; return { scan: s, apply: a }; };
const setProfile = (o) => call('POST', '/api/profile', { personas: ['couple'], adults: 2, kids: 0, ...o });

await tryIt('worker', async () => {
  const login = await call('POST', '/api/login', { pin: 'test1234', name: 'Sush' });
  cookie = login.res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

  // a new home with no profile yet: scores are on
  const fresh = await call('GET', '/api/items');
  check('a new home starts with no profile, which counts as scores on (the browser walk scans one)', fresh.status === 200 && fresh.data.profile === null, fresh.data.profile);
  // scores turned off
  await setProfile({ allergies: ['Peanuts'], scores: false });
  const offScan = await scanApply('8901000001115');
  check('a scan still works with scores off', offScan.scan.status === 200 && offScan.apply && offScan.apply.status === 200, offScan.scan.data);
  check('opposite: with scores off, the scan says nothing about a score', !offScan.scan.data.health, offScan.scan.data.health);
  check('every scan names its additives in plain words, scores on or off', offScan.scan.data.pack && offScan.scan.data.pack.additives.some((a) => a.code === 'e129' && a.name === 'allura red'), offScan.scan.data.pack);
  const kept = db.prepare('SELECT * FROM scores').all();
  check('the label data is kept either way, so turning scores on later shows what was scanned', kept.length >= 1 && kept.some((r) => r.score === 30 && r.code === '8901000001115'), kept);
  const offItems = await call('GET', '/api/items');
  check('opposite: with scores off, nothing at home carries a score', offItems.data.items.every((i) => !i.health) && !offItems.data.basket, offItems.data.items.map((i) => i.health));

  // scores on
  await setProfile({ allergies: ['Peanuts'], scores: true });
  const on = await scanApply('8901000002228');
  check('with scores on, a scan gives the score and its parts', on.scan.data.health && on.scan.data.health.score === 90 && on.scan.data.health.parts, on.scan.data.health);
  check('and the line Tote says', on.scan.data.health && /90 of 100/.test(on.scan.data.health.line) && /Open Food Facts/.test(on.scan.data.health.line), on.scan.data.health);
  const baby = await scanApply('8901000005557');
  check('opposite: formula is added but gets no score', baby.scan.status === 200 && !baby.scan.data.health, baby.scan.data.health);
  const myst = await scanApply('8901000006660');
  // Changed 20 Dec (Ingredient watch): a pack with no Nutri-Score is still never given a number out of 100; if it has an ingredient list
  // or additive numbers it is read as an estimate, and only a pack with neither gets "could not find".
  check('opposite: no Nutri-Score still means no score out of 100', myst.scan.status === 200 && myst.scan.data.health && !('score' in myst.scan.data.health) && myst.scan.data.health.level === 'ingredients', myst.scan.data.health);
  check('it is read from its list as an estimate, and says so', myst.scan.data.health && /Ingredient watch/.test(myst.scan.data.health.line) && /no score out of 100/i.test(myst.scan.data.health.line) && !/could not find/i.test(myst.scan.data.health.line), myst.scan.data.health);
  const blank = await scanApply('8901000006677');
  check('opposite: no Nutri-Score, no ingredient list and no additive numbers: no score, and Tote says it could not find one', blank.scan.status === 200 && blank.scan.data.health && !('score' in blank.scan.data.health) && /could not find/i.test(blank.scan.data.health.line), blank.scan.data.health);

  const items = (await call('GET', '/api/items')).data;
  const choco = items.items.find((i) => /choco/i.test(i.name)), oats = items.items.find((i) => /oats/i.test(i.name));
  check('things at home carry their score once scores are on, from scans made before', choco && choco.health && choco.health.score === 30, choco);
  check('each score says which product it is from', oats && oats.health && /Plain Oats/.test(oats.health.from), oats && oats.health);
  check('opposite: formula at home carries no score', !items.items.find((i) => /formula/i.test(i.name)).health);

  // a receipt later: only what this home scanned before gets a score
  const rc = await call('POST', '/api/apply', { source: 'bill', auto: true, actions: [{ action: 'add', name: 'Choco Crunch Cereal', quantity: 1, unit: 'pcs', sure: true }, { action: 'add', name: 'Spinach', quantity: 1, unit: 'pcs', sure: true }, { action: 'add', name: 'Bananas', quantity: 6, unit: 'pcs', sure: true }, { action: 'add', name: 'Crunchy Cereal Bars', quantity: 1, unit: 'pcs', sure: true }] });
  check('a receipt goes in as before', rc.status === 200 && rc.data.changes && rc.data.changes.length === 4, rc.data);
  const after = (await call('GET', '/api/items')).data;
  const bars = after.items.find((i) => /bars/i.test(i.name));
  check('opposite: a receipt line that was never scanned gets no score, even with a scanned brand in its name', bars && !bars.health, bars && bars.health);
  check('the week\'s basket comes with the items', after.basket && after.basket.scored === 2 && after.basket.fresh === 2, after.basket);
  check('the basket lists the lower ones with their barcode, for better options', after.basket && after.basket.lower.length === 1 && after.basket.lower[0].code === '8901000001115', after.basket && after.basket.lower);

  // better options
  const m0 = calls.model;
  const better = await call('GET', '/api/health/better?code=8901000001115');
  check('better options come from the same shelf in the person\'s country', better.status === 200 && calls.search.length === 1 && /breakfast-cereals/.test(calls.search[0]) && /india/.test(calls.search[0]), calls.search);
  const names = (better.data.options || []).map((o) => o.name);
  check('better options score higher than the product', names.includes('Plain Oats') && (better.data.options || []).every((o) => o.score > 21), better.data);
  check('opposite: an option that clashes with an allergy at home is never offered', !names.includes('Peanut Oat Clusters'), names);
  check('opposite: a slightly better option below 50 is not offered as better', !names.includes('Honey Flakes'), names);
  check('opposite: the product itself is not its own better option', !names.includes('Choco Crunch Cereal'), names);
  check('an allergy home is told to check the label on any option', /check the label/i.test(better.data.note || ''), better.data);
  check('no model call for scores, the basket or better options', calls.model === m0, calls.model - m0);
  const again = await call('GET', '/api/health/better?code=8901000001115');
  check('the same shelf is not asked for twice in a day', again.status === 200 && calls.search.length === 1, calls.search.length);
  await setProfile({ scores: true });
  db.prepare("DELETE FROM settings WHERE k LIKE 'better:%'").run();
  const noAllergy = await call('GET', '/api/health/better?code=8901000001115');
  check('opposite: with no allergy at home, the peanut option is offered', (noAllergy.data.options || []).some((o) => o.name === 'Peanut Oat Clusters'), noAllergy.data);
  check('opposite: no allergy, no allergy note', !/allerg/i.test(noAllergy.data.note || ''), noAllergy.data.note);
  // a better option chosen, then bought: it arrives with its score
  const pick = await call('POST', '/api/health/pick', { code: '8901000003331' });
  const ex = db.prepare('SELECT text FROM extras').all().map((r) => r.text);
  check('choosing a better option puts it on the list with its brand and size', pick.status === 200 && ex.some((t) => /peanut oat clusters/i.test(t) && /field/i.test(t) && /400/.test(t)), [pick.status, ex]);
  check('and keeps its score under that name', db.prepare("SELECT score FROM scores WHERE name_key = 'peanut oat clusters'").get()?.score === 90, db.prepare('SELECT name_key, score FROM scores').all());
  await call('POST', '/api/apply', { source: 'bill', auto: true, actions: [{ action: 'add', name: 'Field Peanut Oat Clusters 400 g', quantity: 1, unit: 'pcs', sure: true }, { action: 'add', name: 'Peanut Oat Clusters Bar', quantity: 1, unit: 'pcs', sure: true }] });
  const home2 = (await call('GET', '/api/items')).data.items;
  const arrived = home2.find((i) => /^field peanut oat clusters/i.test(i.name)), bar = home2.find((i) => /clusters bar/i.test(i.name));
  check('when it arrives on an order screen under a longer name, it carries its score', arrived && arrived.health && arrived.health.score > 50, arrived);
  check('opposite: a different product with the same start does not', bar && !bar.health, bar && bar.health);
  check('opposite: choosing needs scores on and a real code', (await call('POST', '/api/health/pick', { code: 'x' })).status === 400);
  await setProfile({ scores: false });
  check('opposite: with scores off nothing can be chosen this way', (await call('POST', '/api/health/pick', { code: '8901000002228' })).status === 403);
  check('opposite: with scores off there are no better options', (await call('GET', '/api/health/better?code=8901000001115')).status === 403);
  const saved = cookie; cookie = ''; check('opposite: nobody signed in cannot ask for better options', (await call('GET', '/api/health/better?code=8901000001115')).status === 401); cookie = saved;
  check('opposite: a made-up code is refused', (await call('GET', '/api/health/better?code=abc')).status === 400);
});

await tryIt('homes', async () => {
  let ok = true; try { A.scopeSql('SELECT * FROM scores', 'abc123'); } catch (e) { ok = false; }
  check('each home keeps its own scores (the table is scoped per home)', ok && /h_abc123_scores/.test(A.scopeSql('SELECT * FROM scores', 'abc123')));
});
globalThis.fetch = realFetch;

const failed = results.filter((r) => !r[0]);
if (process.argv.includes('--json')) { console.log(JSON.stringify({ pass: results.length - failed.length, total: results.length })); process.exit(failed.length ? 1 : 0); }
for (const [p, n, d] of results) console.log((p ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : ''));
console.log('\nHealth scores: ' + (results.length - failed.length) + ' of ' + results.length + ' checks pass');
process.exit(failed.length ? 1 : 0);
