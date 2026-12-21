// Health scores on real products (20 Dec 2026). 28 products read from their Open Food Facts pages on 20 Dec (evals/health/
// real-products.json; the URL of each page is kept with it). Three parts:
//   A. Tote's own code (productFrom, healthScore, scoreLine) against a second scorer written from the published method,
//      and what the person is told: every part named, every gap said, the source named, no verdict words.
//   B. End to end on the real Worker (stand-in product database): scan each barcode, then read the `scores` table and the
//      At home data back, so what is stored is exactly what was shown, and nothing is stored that should not be.
//   C. Can a person rebuild the number from what the card shows? (transparency)
//   node --no-warnings evals/health/real.mjs          (B needs: node --no-warnings evals/e2e/server.mjs 8830 &)
import fs from 'fs';
import { loadAgent } from '../load.mjs';

const W = await loadAgent(['productFrom', 'healthScore', 'scoreLine', 'NUTRI_PTS', 'NOVA_PTS', 'WATCH', 'NOT_SCORED']);
const RAW = JSON.parse(fs.readFileSync(new URL('./real-products.json', import.meta.url)));
const BASE = 'http://127.0.0.1:' + ((process.argv.find((a) => a.startsWith('--port=')) || '').split('=')[1] || '8830');
const R = [], FIND = [];
const check = (part, name, ok, got) => { R.push({ part, ok: !!ok }); console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  -> ' + String(JSON.stringify(got)).slice(0, 260))); };

// the product as the database's API gives it (the fields Tote asks for)
const api = (x) => ({ status: 1, product: { code: x.code, product_name: x.product_name, brands: x.brands, quantity: x.quantity, nutriscore_grade: x.nutriscore_grade, nova_group: x.nova_group == null ? '' : x.nova_group, additives_tags: x.additives_tags || [], ingredients_text_en: x.ingredients_text || '', categories_tags: x.categories_tags || [], categories_hierarchy: x.categories_tags || [], allergens_tags: x.allergens_tags || [], traces_tags: x.traces_tags || [], labels_tags: [], nutriments: {} } });

// ---- a second scorer, from the method as published in docs/AGENT.md and the 19 Dec project note ----
const NUTRI = { a: 60, b: 45, c: 30, d: 15, e: 0 }, NOVA = { 1: 30, 2: 20, 3: 15, 4: 0 };
// additives with an official warning or ban: the EU's six "may have an effect on activity and attention in children" colours,
// erythrosine (FDA, 2027), titanium dioxide (EU, 2022), the nitrites (IARC 2A), BHA (IARC 2B), BVO (FDA, 2024),
// potassium bromate (EU, UK, FSSAI), aspartame (IARC 2B, 2023)
const FLAG = ['e102', 'e104', 'e110', 'e122', 'e124', 'e129', 'e127', 'e171', 'e249', 'e250', 'e320', 'e443', 'e924', 'e951'];
const NEVER = /^[a-z]{2}:(?:baby|infant|follow-on|toddler|alcoholic-beverages$|beers?$|dietary-supplements$|food-supplements$|vitamins$)/;
function mine(x) {
  const g = String(x.nutriscore_grade || '').toLowerCase();
  if (!(g in NUTRI)) return null;
  if ((x.categories_tags || []).some((c) => NEVER.test(c))) return null;
  const nova = [1, 2, 3, 4].includes(Number(x.nova_group)) ? Number(x.nova_group) : 0;
  const tags = (x.additives_tags || []).map((t) => t.replace(/^en:/, ''));
  const known = tags.length > 0 || !!(x.ingredients_text || '').trim();
  const flagged = FLAG.filter((e) => tags.includes(e) || (x.ingredients_text && new RegExp('\\b' + e + '\\b', 'i').test(x.ingredients_text)));
  const got = NUTRI[g] + (nova ? NOVA[nova] : 0) + (known ? Math.max(0, 10 - 4 * flagged.length) : 0);
  const max = 60 + (nova ? 30 : 0) + (known ? 10 : 0);
  return { score: Math.round((got / max) * 100), flagged, nova, known, got, max };
}

console.log('A. Tote\'s scoring on ' + RAW.length + ' real products, against a second scorer');
const rows = [];
for (const x of RAW) {
  const p = W.productFrom(api(x)), s = p ? W.healthScore(p) : null, m = mine(x), line = W.scoreLine(s);
  rows.push({ x, p, s, m, line });
  const tag = x.label;
  if (!m) { check('A', tag + ': no score (' + (x.nutriscore_grade || 'no grade') + ')', !s, s && s.score); continue; }
  check('A', tag + ': ' + m.score + ' of 100 both ways', s && s.score === m.score, s && { tote: s.score, mine: m.score });
  check('A', tag + ': the same additives flagged (' + (m.flagged.join(', ') || 'none') + ')', s && JSON.stringify(s.flagged.map((f) => f.code)) === JSON.stringify([...m.flagged].sort()), s && s.flagged.map((f) => f.code));
}
console.log('\nWhat the person is told (the line under every score)');
for (const { x, s, m, line } of rows) {
  const bad = line.match(/\b(healthy|unhealthy|junk|safe|bad for|good for|calorie|toxic|poison)\w*/i);
  if (!s || !m) { check('A', x.label + ': says why there is no score', /no health score/i.test(line), line); continue; }
  check('A', x.label + ': names the Nutri-Score, the source, and that the pack can differ', /Nutri-Score [A-E]/.test(line) && /Open Food Facts/.test(line) && /pack can differ/.test(line), line);
  check('A', x.label + ': says what is missing (' + [m.nova ? '' : 'NOVA', m.known ? '' : 'ingredients'].filter(Boolean).join(', ') + ')', (m.nova || /no NOVA group on file/.test(line)) && (m.known || /no ingredient list on file/.test(line)), line);
  check('A', x.label + ': no verdict words', !bad, bad && bad[0]);
  for (const f of s.flagged) check('A', x.label + ': ' + f.code.toUpperCase() + ' carries who says so (' + f.why.split(':')[0] + ')', /^(EU|FDA|IARC|EU, UK and FSSAI)\b/.test(f.why), f.why);
}

// ---- B. end to end ----
let up = false;
try { up = (await fetch(BASE + '/__seen')).ok; } catch (e) {}
if (up) {
  console.log('\nB. Scanned on the real Worker: what is shown, what is stored');
  let cookie = '';
  const call = async (m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: { 'content-type': 'application/json', cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.getSetCookie(); if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; '); return { status: r.status, data: await r.json().catch(() => ({})) }; };
  const sql = async (q, a = []) => (await fetch(BASE + '/__sql', { method: 'POST', body: JSON.stringify({ sql: q, args: a }) })).json();
  for (const t of ['items', 'scores', 'purchases', 'log', 'extras', 'prices', 'spend']) await sql('DELETE FROM ' + t);
  await sql("DELETE FROM settings WHERE k = 'profile' OR k LIKE 'rl:%' OR k = 'aiq'");
  await call('POST', '/api/login', { pin: 'test1234', who: 'Test' });
  await call('POST', '/api/profile', { personas: ['family4'], adults: 2, kids: 1 });
  const off = {}; for (const x of RAW) off[x.code] = api(x).product;
  await fetch(BASE + '/__off', { method: 'POST', body: JSON.stringify({ products: off }) });
  // the stand-in model reads "Bought one of: <brand> <name>" as one of that product, as the real model would
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const buy = (x) => ({ when: esc(x.product_name.slice(0, 40)), plan: { intent: 'update', actions: [{ action: 'add', name: x.product_name.slice(0, 60), quantity: 1, quantityKnown: true, unit: 'pcs', area: 'Kitchen', category: 'Pantry', price: 0, warn: '' }] } });
  const script = (list) => fetch(BASE + '/__script', { method: 'POST', body: JSON.stringify({ rules: list.map(buy) }) });
  await script(RAW);
  const shown = {};
  for (const r of rows) {
    const sc = await call('GET', '/api/scan/barcode?code=' + r.x.code);
    if (sc.status !== 200) { check('B', r.x.label + ': scan answered', false, sc); continue; }
    shown[r.x.code] = sc.data;
    if ((sc.data.actions || []).length) await call('POST', '/api/apply', { source: 'barcode', actions: sc.data.actions, bought: new Date().toISOString().slice(0, 10) });
    const h = sc.data.health;
    if (r.s) check('B', r.x.label + ': the scan shows ' + r.s.score, h && h.score === r.s.score && h.line === r.line, h);
    // Ingredient watch (20 Dec): no Nutri-Score still means no number out of 100. With an ingredient list or additive numbers the card is
    // an estimate that says so; with neither, the old "no health score" line.
    else check('B', r.x.label + ': the scan shows no number' + (h ? ' and says why' : ''), !h || (typeof h.score !== 'number' && (/no health score/i.test(h.line || '') || (h.level === 'ingredients' && /estimate/i.test(h.line || '') && /no score out of 100/i.test(h.line || '')))), h);
  }
  const stored = await sql('SELECT * FROM scores');
  console.log('  (' + stored.length + ' rows in the scores table after ' + rows.length + ' scans)');
  const cols = Object.keys(stored[0] || {});
  check('B', 'The scores table holds only product data: ' + cols.join(', '), JSON.stringify(cols) === JSON.stringify(['name_key', 'name', 'code', 'score', 'data', 'shelf', 'at']), cols);
  for (const r of rows) {
    const row = stored.find((x) => x.code === r.x.code);
    if (!r.s) { check('B', r.x.label + ': nothing stored for a product with no score', !row, row && row.score); continue; }
    const d = row ? JSON.parse(row.data) : null;
    check('B', r.x.label + ': stored score, parts and flags are the ones shown', !!row && row.score === r.s.score && JSON.stringify(d.parts) === JSON.stringify(r.s.parts) && JSON.stringify(d.flagged) === JSON.stringify(r.s.flagged) && JSON.stringify(d.basis) === JSON.stringify(r.s.basis), row && { score: row.score, parts: d.parts });
    const keys = Object.keys(d || {});
    check('B', r.x.label + ': stored data names its inputs (grade, NOVA, parts, what it rests on, flags)', ['grade', 'nova', 'parts', 'basis', 'flagged'].every((k) => keys.includes(k)), keys);
  }
  // what At home shows for each thing, read back from the stored rows
  const items = (await call('GET', '/api/items')).data.items || [];
  for (const r of rows.filter((r) => r.s)) {
    const it = items.find((i) => i.health && i.health.code === r.x.code);
    check('B', r.x.label + ': At home carries the same score from the stored row', it && it.health.score === r.s.score, it ? it.health.score : 'no item with this score');
  }
  // two different products with the same name
  const twin = { ...api(RAW.find((x) => /Chobani/.test(x.label))).product, code: '0000000000017', brands: 'Store Brand', nutriscore_grade: 'c', nova_group: 3 };
  const first = RAW.find((x) => /Chobani/.test(x.label));
  await fetch(BASE + '/__off', { method: 'POST', body: JSON.stringify({ products: { ...off, [twin.code]: twin } }) });
  await script([twin]);
  await call('GET', '/api/scan/barcode?code=' + twin.code);
  const same = await sql('SELECT code, score, name FROM scores WHERE name = ?', [first.product_name]);
  FIND.push('Same name, two products: after scanning a second "' + first.product_name + '" (another brand), the scores table holds ' + same.length + ' row(s): ' + JSON.stringify(same));
  check('B', 'Two brands with the same product name keep their own scores', same.length === 2, same);
  // turned off
  await call('POST', '/api/profile', { personas: ['family4'], adults: 2, kids: 1, scores: false });
  const offScan = await call('GET', '/api/scan/barcode?code=' + RAW[0].code);
  const offItems = (await call('GET', '/api/items')).data.items || [];
  check('B', 'With scores turned off, a scan shows no score', !offScan.data.health, offScan.data.health);
  check('B', '...and At home shows none', !offItems.some((i) => i.health), offItems.filter((i) => i.health).length);
  const kept = await sql('SELECT COUNT(*) n FROM scores WHERE code = ?', [RAW[0].code]);
  FIND.push('With scores turned off, the score is still worked out and stored (rows for that product: ' + kept[0].n + '), as designed ("kept for every scan either way").');
} else console.log('\nB skipped: start  node --no-warnings evals/e2e/server.mjs 8830  first');

// ---- C. transparency: can the number be rebuilt from what the person is told? ----
console.log('\nC. Can a person rebuild the number from what Tote says?');
// Each part's points are on the card; when a part is missing, the line and the card must say how many points were counted out
// of how many, and that this was scaled to 100, so the number adds up.
for (const r of rows.filter((r) => r.s)) {
  const { s, m, line } = r;
  const said = line.match(/(\d+) of (\d+) points were counted and scaled to 100/);
  const ok = m.max === 100 ? s.score === m.got && !said : !!said && Number(said[1]) === m.got && Number(said[2]) === m.max && Math.round((m.got / m.max) * 100) === s.score;
  check('C', r.x.label + ': ' + s.score + (m.max === 100 ? ' = ' + m.got + ' points' : ' = ' + m.got + ' of ' + m.max + ' points, scaled'), ok, line);
  check('C', r.x.label + ': the line stays short (' + line.length + ' characters)', line.length < 240, line.length);
}
const total = (p) => R.filter((x) => x.part === p);
console.log('\nA (scoring and wording): ' + total('A').filter((x) => x.ok).length + ' of ' + total('A').length);
if (up) console.log('B (end to end and storage): ' + total('B').filter((x) => x.ok).length + ' of ' + total('B').length);
console.log('C (number rebuilt from what Tote says): ' + total('C').filter((x) => x.ok).length + ' of ' + total('C').length);
for (const f of FIND) console.log('NOTE ' + f);
const scored = rows.filter((r) => r.s);
console.log('\nScored ' + scored.length + ' of ' + rows.length + ': ' + scored.map((r) => r.x.label.replace(/ \(.*/, '') + ' ' + r.s.score).join(', '));
console.log('No score: ' + rows.filter((r) => !r.s).map((r) => r.x.label.replace(/ \(.*| —.*/, '') + ' (' + r.x.nutriscore_grade + ')').join(', '));
