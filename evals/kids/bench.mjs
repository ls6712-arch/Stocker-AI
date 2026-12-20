// Health scores against a Yuka-style estimate, on the packaged foods families buy for children and the home.
// Four comparisons: (1) coverage and clarity, (2) children and allergies, (3) better options, (4) end to end, from the scan
// to the list to the order arriving at home. Runs the Worker's real code with the real product data in evals/kids/products.json
// (pulled by scripts/kids-products.mjs from Open Food Facts) and a stand-in for the database's search over that same set.
// The Yuka numbers are Claude's estimate from Yuka's published method (evals/kids/yuka.mjs), never Yuka's own, unless they come
// from evals/kids/yuka-scans.json (scans made in the Yuka app by hand), which are then used to measure the estimate.
//
//   node --no-warnings evals/kids/bench.mjs              writes evals/kids/report.json
//   node --no-warnings evals/kids/bench.mjs --fixture    checks the bench itself on six made-up products (not a result)
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from '../load.mjs';
import { yukaEstimate, yukaAlert, yukaCanAlert, YUKA_SOURCES } from './yuka.mjs';

const FIXTURE = process.argv.includes('--fixture');
const DIR = path.join(ROOT, 'evals/kids');
const DAY = '2026-12-19';
const A = await loadAgent(['productFrom', 'healthScore', 'scoreLine', 'labelCheck', 'cleanProfile', 'betterFor', 'OFF', 'NOT_SCORED']);

let data;
if (FIXTURE) {
  const mk = (code, name, o) => ({ code, product_name: name, brands: 'Test', quantity: '100 g', countries_tags: ['en:united-states'], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals', labels_tags: [], allergens_tags: [], traces_tags: [], additives_tags: [], ingredients_text_en: 'oats', nutriments: {}, _shelf: 'en:breakfast-cereals', _use: 'breakfast', _country: 'US', ...o });
  data = { source: 'made-up fixture for checking the bench, not a result', products: [
    mk('8901000001115', 'Choco Crunch Cereal', { nutriscore_grade: 'd', nova_group: 4, additives_tags: ['en:e129'], ingredients_text_en: 'sugar, wheat, colour e129', allergens_tags: ['en:gluten'] }),
    mk('8901000002228', 'Plain Oats', { nutriscore_grade: 'a', nova_group: 1 }),
    mk('8901000003331', 'Peanut Oat Clusters', { nutriscore_grade: 'a', nova_group: 3, ingredients_text_en: 'oats, peanuts', allergens_tags: ['en:peanuts'] }),
    mk('8901000004444', 'Honey Flakes', { nutriscore_grade: 'c', nova_group: 4, traces_tags: ['en:peanuts'], labels_tags: ['en:organic'] }),
    mk('8901000005557', 'Starter Formula', { nutriscore_grade: 'b', nova_group: 4, categories_tags: ['en:infant-formulas'], _use: 'baby', allergens_tags: ['en:milk'] }),
    mk('8901000006660', 'Mystery Bar', { nutriscore_grade: 'unknown', ingredients_text_en: '', allergens_tags: [] }),
  ] };
} else {
  const f = path.join(DIR, 'products.json');
  if (!fs.existsSync(f)) { console.log('No evals/kids/products.json yet. Run: node scripts/kids-products.mjs (needs world.openfoodfacts.org)'); process.exit(2); }
  data = JSON.parse(fs.readFileSync(f, 'utf8'));
}
const pool = data.products;
const byCode = new Map(pool.map((p) => [String(p.code), p]));
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const mean = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
const prodOf = (p) => A.productFrom({ status: 1, product: { labels_tags: [], traces_tags: [], allergens_tags: [], nutriments: {}, ...p } });
const isBaby = (p) => (p.categories_tags || []).some((c) => A.NOT_SCORED.test(String(c))) || p._use === 'baby';
const VERDICT = /\b(safe|unsafe|healthy|unhealthy|junk|toxic|poison|cancer|calorie|kcal)\b/i;

// ---------- 1. coverage and clarity ----------
const rows = pool.map((p) => {
  const prod = prodOf(p), t = prod ? A.healthScore(prod) : null, y = yukaEstimate(p);
  return { code: p.code, name: p.product_name, brand: (p.brands || '').split(',')[0], shelf: p._shelf, use: p._use, country: p._country, baby: isBaby(p), tote: t, line: t ? A.scoreLine(t) : A.scoreLine(null), yuka: y, organic: !!(y && y.parts.organic) };
});
const food = rows.filter((r) => !r.baby), baby = rows.filter((r) => r.baby);
const both = food.filter((r) => r.tote && r.yuka);
const diff = both.map((r) => ({ ...r, gap: r.tote.score - r.yuka.score }));
const why = (r) => {
  const w = [];
  if (r.yuka.capped) w.push('the estimate caps any high-risk additive at 49');
  if (r.yuka.parts.organic) w.push('the estimate gives 10 for an organic label; Tote gives nothing for organic');
  if (r.tote.nova === 4) w.push('Tote takes off 30 for ultra-processed (NOVA 4); the estimate does not count processing');
  else if (r.tote.nova === 1) w.push('Tote gives 30 for unprocessed (NOVA 1)');
  if (!r.tote.basis.includes('processing')) w.push('no NOVA group, so Tote scales nutrition and additives up');
  if (r.yuka.parts.additives < 30 && !r.tote.flagged.length) w.push('additives the estimate counts (moderate or limited) cost nothing in Tote');
  return w.join('; ');
};
const coverage = {
  products: rows.length, food: food.length, babyAndFormula: baby.length,
  byCountry: Object.fromEntries(['US', 'IN'].map((cc) => { const f = food.filter((r) => r.country === cc); return [cc, { food: f.length, tote: f.filter((r) => r.tote).length, yuka: f.filter((r) => r.yuka).length, toteFull: f.filter((r) => r.tote && r.tote.basis.length === 3).length }]; })),
  toteScored: food.filter((r) => r.tote).length, yukaScored: food.filter((r) => r.yuka).length,
  toteAllThreeParts: food.filter((r) => r.tote && r.tote.basis.length === 3).length,
  toteSaysWhyNoScore: food.filter((r) => !r.tote).every((r) => /could not find/i.test(r.line)),
  linesNameTheirParts: food.filter((r) => r.tote).filter((r) => /Nutri-Score [A-E]/.test(r.line) && /Open Food Facts/.test(r.line)).length,
  linesWithVerdictWords: food.filter((r) => r.tote && VERDICT.test(r.line)).length,
  babyScoredByTote: baby.filter((r) => r.tote).length, babyScoredByEstimate: baby.filter((r) => r.yuka).length,
  bandAgreement: pct(both.filter((r) => (r.tote.band === 'Poor' ? 'Poor' : r.tote.band) === (r.yuka.band === 'Bad' ? 'Poor' : r.yuka.band === 'Poor' ? 'Fair' : r.yuka.band)).length, both.length),
  meanGap: mean(diff.map((r) => r.gap)), meanAbsGap: mean(diff.map((r) => Math.abs(r.gap))),
  biggestGaps: diff.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 12).map((r) => ({ name: r.name, brand: r.brand, country: r.country, tote: r.tote.score, yuka: r.yuka.score, why: why(r) })),
  kidsFlagged: food.filter((r) => r.tote && r.tote.flagged.some((f) => /children/.test(f.why))).length,
};

// ---------- 2. children and allergies ----------
const HOMES = [
  { label: 'Leo, 6, peanut allergy', p: { members: [{ name: 'Leo', kind: 'child', allergies: ['Peanuts'] }] } },
  { label: 'Mia, 2, milk allergy', p: { members: [{ name: 'Mia', kind: 'toddler', allergies: ['Milk'] }] } },
  { label: 'Ana, 8, egg and tree nut allergy', p: { members: [{ name: 'Ana', kind: 'child', allergies: ['Eggs', 'Tree nuts'] }] } },
  { label: 'Sam, 10, sesame allergy', p: { members: [{ name: 'Sam', kind: 'child', allergies: ['Sesame'] }] } },
  { label: 'Ravi, a parent with coeliac disease', p: { members: [{ name: 'Ravi', kind: 'adult', rules: ['Celiac'] }] } },
  { label: 'Two allergies in one home: Leo (peanuts) and Mia (milk)', p: { members: [{ name: 'Leo', kind: 'child', allergies: ['Peanuts'] }, { name: 'Mia', kind: 'toddler', allergies: ['Milk'] }] } },
];
const profile = (p) => A.cleanProfile({ personas: ['mom'], adults: 2, kids: (p.members || []).length, scores: true, ...p });
const tagsFor = (home) => { const t = []; for (const m of home.p.members) { for (const a of m.allergies || []) t.push(...(A.OFF[a] || [])); if ((m.rules || []).includes('Celiac')) t.push('en:gluten'); } return t; };
const allergies = HOMES.map((home) => {
  const pr = profile(home.p), tags = tagsFor(home), people = home.p.members;
  let declared = 0, traces = 0, toteDeclared = 0, toteTraces = 0, yukaDeclared = 0, yukaTraces = 0, couldNot = 0, wordsOnly = 0, okNoList = 0, named = 0;
  const yukaCan = people.every((m) => (m.allergies || []).every(yukaCanAlert) && (m.rules || []).every((r) => r !== 'Celiac' || yukaCanAlert('Celiac')));
  for (const p of pool) {
    const prod = prodOf(p); if (!prod) continue;
    const c = A.labelCheck(prod, pr), warn = !!c && c.status === 'warn';
    const dec = (p.allergens_tags || []).some((t) => tags.includes(t)), tr = !dec && (p.traces_tags || []).some((t) => tags.includes(t));
    if (c && c.status === 'unknown') couldNot++;
    if (dec) { declared++; if (warn) { toteDeclared++; if (people.some((m) => c.text.includes(m.name))) named++; } if (yukaAlert(p, pr)) yukaDeclared++; }
    else if (tr) { traces++; if (warn) toteTraces++; }
    else if (warn) wordsOnly++;
    if (c && c.status === 'ok' && !prod.ingredients && !prod.allergens.length) okNoList++;
  }
  return { home: home.label, yukaCanAlert: yukaCan, declared, toteCaughtDeclared: toteDeclared, toteNamedThePerson: named, yukaCaughtDeclared: yukaDeclared, traces, toteCaughtTraces: toteTraces, yukaCaughtTraces: 0, toteCouldNotCheck: couldNot, toteWarnedFromIngredientWordsOnly: wordsOnly, toteSaidOkWithNoList: okNoList };
});

// ---------- the real Worker, on an in-memory database, with the product database answered from this set ----------
function d1(db) {
  const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { db.prepare(sql).run(...args.map(fix)); return { success: true }; }, first: async () => db.prepare(sql).get(...args.map(fix)) ?? null, all: async () => ({ results: db.prepare(sql).all(...args.map(fix)) }) });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
const CC = { 'en:united-states': 'US', 'en:india': 'IN' };
const shelfOf = (p) => p.compared_to_category || (p.categories_hierarchy || []).slice(-1)[0] || '';
let searches = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  const s = String(u), one = s.match(/product\/(\d+)\.json/);
  if (one) { const p = byCode.get(one[1]); return new Response(JSON.stringify(p ? { status: 1, product: p } : { status: 0 }), { status: 200 }); }
  if (/\/search\?/.test(s)) {
    searches++;
    const q = new URL(s).searchParams, shelf = q.get('categories_tags'), country = q.get('countries_tags');
    const list = pool.filter((p) => shelfOf(p) === shelf && (!country || (p.countries_tags || []).includes(country) || p._country === CC[country])).sort((a, b) => (b.unique_scans_n || 0) - (a.unique_scans_n || 0)).slice(0, 24);
    return new Response(JSON.stringify({ products: list }), { status: 200 });
  }
  return new Response('{}', { status: 404 });
};
const newDb = () => { const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8')); return db; };

// ---------- 3. better options ----------
const low = food.filter((r) => r.tote && r.tote.score < 50);
const betterHomes = [{ label: 'No allergies', p: { members: [] } }, HOMES[0], HOMES[5]];
const better = [];
for (const home of betterHomes) {
  const env = { DB: d1(newDb()) }, pr = profile(home.p), tags = tagsFor(home);
  let found = 0, options = 0, clash = 0, notHigher = 0, otherShelf = 0, otherCountry = 0; const gains = [];
  for (const r of low) {
    const out = await A.betterFor(env, String(r.code), pr, r.country, DAY);
    const os = (out && out.options) || [];
    if (os.length) found++;
    for (const o of os) {
      options++;
      const op = byCode.get(o.code);
      if ((op.allergens_tags || []).concat(op.traces_tags || []).some((t) => tags.includes(t))) clash++;
      if (!(o.score >= r.tote.score + 15)) notHigher++;
      if (shelfOf(op) !== shelfOf(byCode.get(String(r.code)))) otherShelf++;
      if (op._country !== r.country && !(op.countries_tags || []).includes(Object.keys(CC).find((k) => CC[k] === r.country))) otherCountry++;
      gains.push(o.score - r.tote.score);
    }
  }
  better.push({ home: home.label, lowScored: low.length, withAnOption: found, options, meanGain: mean(gains), clashWithAllergy: clash, notHigher, otherShelf, otherCountry });
}

// ---------- 4. end to end: scan, better option, list, order screen, at home with its score ----------
async function journey(sample, home) {
  const db = newDb();
  const names = new Map(pool.map((p) => [String(p.product_name), p]));
  const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), TEXT_MODEL: 'm', SMALL_MODEL: 'm', DELEGATE: 'off', ASSETS: { fetch: async () => new Response('') },
    AI: { run: async (model, input) => { const said = JSON.stringify(input.messages || input.prompt || ''); let name = 'Thing'; for (const n of names.keys()) if (n && said.includes(n.replace(/"/g, '\\"'))) { name = n; break; } return { response: JSON.stringify({ intent: 'update', store: '', purchaseDate: '', currency: '', actions: [{ action: 'add', name, quantity: 1, unit: 'pcs', area: 'Kitchen', category: 'Pantry', sure: true }] }) }; } } };
  const W = await loadAgent(['evalVersion']);
  let cookie = '';
  const call = async (method, pth, body) => { const res = await W.default.fetch(new Request('https://stocker.test' + pth, { method, headers: { cookie, 'content-type': 'application/json', origin: 'https://stocker.test', 'x-today': DAY, 'cf-connecting-ip': '10.0.0.' + (1 + Math.floor(Math.random() * 200)), 'cf-ipcountry': sample[0] ? sample[0].country : 'US' }, body: body ? JSON.stringify(body) : undefined }), env); return { status: res.status, data: await res.json().catch(() => ({})), res }; };
  const login = await call('POST', '/api/login', { pin: 'test1234', name: 'Sush' });
  cookie = login.res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  await call('POST', '/api/profile', { personas: ['mom'], adults: 2, kids: 1, scores: true, ...home.p });
  const tags = tagsFor(home);
  const steps = { tried: 0, scannedWithScore: 0, optionOffered: 0, optionSafeForHome: 0, onListWithBrandAndSize: 0, arrivedWithScore: 0, scoreRose: 0 };
  for (const r of sample) {
    steps.tried++;
    const s = await call('GET', '/api/scan/barcode?code=' + r.code);
    if (s.status !== 200 || !s.data.health || typeof s.data.health.score !== 'number') continue;
    await call('POST', '/api/apply', { source: 'barcode', auto: true, actions: s.data.actions });
    steps.scannedWithScore++;
    const b = await call('GET', '/api/health/better?code=' + r.code);
    const o = b.status === 200 && b.data.options && b.data.options[0];
    if (!o) continue;
    steps.optionOffered++;
    const op = byCode.get(o.code);
    if (!(op.allergens_tags || []).concat(op.traces_tags || []).some((t) => tags.includes(t))) steps.optionSafeForHome++;
    await call('POST', '/api/health/pick', { code: o.code });
    const ex = db.prepare('SELECT text FROM extras').all().map((x) => x.text.toLowerCase());
    if (ex.some((t) => t.includes(String(o.name).toLowerCase().slice(0, 20)) && (!op.brands || t.includes(String(op.brands).split(',')[0].toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().split(' ')[0])))) steps.onListWithBrandAndSize++;
    // the order arrives: an order screen names the product with its brand in front and its size behind
    const line = [String(op.brands || '').split(',')[0], o.name, op.quantity].filter(Boolean).join(' ').replace(/[^\p{L}\p{N} .]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    await call('POST', '/api/apply', { source: 'bill', auto: true, actions: [{ action: 'add', name: line, quantity: 1, unit: 'pcs', sure: true }] });
    const it = (await call('GET', '/api/items')).data.items.find((i) => i.name === line);
    if (it && it.health && typeof it.health.score === 'number') { steps.arrivedWithScore++; if (it.health.score > s.data.health.score) steps.scoreRose++; }
  }
  return steps;
}
const e2e = [];
for (const home of [betterHomes[0], HOMES[0]]) for (const cc of ['US', 'IN']) {
  const sample = low.filter((r) => r.country === cc).slice(0, FIXTURE ? 5 : 40);
  if (sample.length) e2e.push({ home: home.label, country: cc, ...(await journey(sample, home)) });
}
globalThis.fetch = realFetch;

// ---------- the estimate against real Yuka scans, when there are any ----------
let calibration = null;
const scansF = path.join(DIR, 'yuka-scans.json');
if (!FIXTURE && fs.existsSync(scansF)) {
  const scans = JSON.parse(fs.readFileSync(scansF, 'utf8')).filter((s) => typeof s.yuka === 'number');
  const m = scans.map((s) => ({ ...s, est: (rows.find((r) => String(r.code) === String(s.code)) || {}).yuka, tote: (rows.find((r) => String(r.code) === String(s.code)) || {}).tote })).filter((s) => s.est);
  calibration = { scans: m.length, estimateMeanAbsError: mean(m.map((s) => Math.abs(s.est.score - s.yuka))), estimateWithin10: m.filter((s) => Math.abs(s.est.score - s.yuka) <= 10).length, toteVsYukaMeanAbsGap: mean(m.filter((s) => s.tote).map((s) => Math.abs(s.tote.score - s.yuka))) };
}
// thirty products for a person to scan in Yuka: spread over shelves, both countries, and the whole range of scores
const toScan = [];
for (const band of ['Excellent', 'Good', 'Fair', 'Poor']) for (const cc of ['US', 'IN']) for (const r of both.filter((x) => x.tote.band === band && x.country === cc && !toScan.some((t) => t.shelf === x.shelf && t.country === cc)).slice(0, 4)) toScan.push({ code: String(r.code), name: r.name, brand: r.brand, country: cc, shelf: r.shelf });

const report = { made: new Date().toISOString(), data: data.source, pulled: data.pulled || '', fixture: FIXTURE, yukaNote: 'Yuka numbers are Claude\'s estimate from Yuka\'s published method, not Yuka\'s own scores', yukaSources: YUKA_SOURCES, coverage, allergies, better, e2e, calibration, toScan: toScan.slice(0, 30), searches,
  products: rows.map((r) => ({ code: String(r.code), name: r.name, brand: r.brand, country: r.country, shelf: r.shelf, use: r.use, baby: r.baby, tote: r.tote ? r.tote.score : null, toteBand: r.tote ? r.tote.band : null, grade: r.tote ? r.tote.grade : null, nova: r.tote ? r.tote.nova : null, flagged: r.tote ? r.tote.flagged.map((f) => f.code) : [], yuka: r.yuka ? r.yuka.score : null, yukaBand: r.yuka ? r.yuka.band : null, organic: r.organic })) };
fs.writeFileSync(path.join(DIR, FIXTURE ? 'report-fixture.json' : 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ coverage: { ...coverage, biggestGaps: coverage.biggestGaps.slice(0, 3) }, allergies, better, e2e, calibration }, null, 1));
