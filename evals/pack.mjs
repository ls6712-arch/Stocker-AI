// What the pack says against what is in it (19 Dec 2026). A claim is read only from what the pack itself says (its name, its
// common name, the claim labels the database records) and set beside the pack's own ingredient list and figures and FSSAI's
// line for that claim (Advertising and Claims Regulations 2018, Schedule I, regulation 6 and Schedule V). Every check has its
// opposite: a claim the pack meets says nothing; a missing figure never passes or fails; nothing is called false or misleading.
// Also: every additive by its E or INS number, in plain words. Runs the Worker's real code; no network, no model.
//
//   node --no-warnings evals/pack.mjs
import { loadAgent } from './load.mjs';

const results = [];
const check = (name, pass, detail) => results.push([!!pass, name, pass ? '' : JSON.stringify(detail ?? '').slice(0, 400)]);
let A = {};
try { A = await loadAgent(['packCheck', 'additivesOf', 'productFrom']); } catch (e) { A = await loadAgent(['productFrom']); }
const ok = typeof A.packCheck === 'function' && typeof A.additivesOf === 'function';
if (!ok) check('there is a pack check', false, 'packCheck or additivesOf is missing');

const prod = (o = {}) => ({ name: 'Test', says: '', labels: [], ingredients: '', per100: null, drink: false, additives: [], ...o });
const pc = (o) => (ok ? A.packCheck(prod(o)) : []);
const one = (o, re) => pc(o).some((f) => re.test(f.text));
const none = (o) => pc(o).length === 0;
const RUDE = /\b(false|fake|lie|lies|lying|misleading|mislead|cheat|scam|dishonest|fraud|trick)\b/i;

// no added sugar
check('"no added sugar" with jaggery in the list: both sides and the rule', one({ says: 'healthy bites no added sugar', ingredients: 'oats, dates, jaggery, almonds' }, /no added sugar[\s\S]*jaggery[\s\S]*FSSAI/i), pc({ says: 'healthy bites no added sugar', ingredients: 'oats, dates, jaggery, almonds' }));
check('"no added sugar" with juice concentrate', one({ says: 'fruit drink no added sugar', ingredients: 'water, apple juice concentrate, citric acid', drink: true }, /juice concentrate/i));
check('"no added sugar" from the claim label the database records', one({ labels: ['en:no-added-sugar'], ingredients: 'milk, honey, cocoa' }, /honey/i));
check('opposite: "no added sugar" with whole dates and nothing added says nothing', none({ says: 'date bar no added sugar', ingredients: 'dates, almonds, cashews' }), pc({ says: 'date bar no added sugar', ingredients: 'dates, almonds, cashews' }));
check('opposite: "contains naturally occurring sugars" is not read as added sugar', none({ says: 'apple juice no added sugar contains naturally occurring sugars', ingredients: 'apple juice', drink: true }), pc({ says: 'apple juice no added sugar contains naturally occurring sugars', ingredients: 'apple juice', drink: true }));
check('opposite: "sugar alcohols" and "sugar free" inside the list are not sugar', none({ says: 'no added sugar', ingredients: 'cocoa butter, maltitol, sugar-free chocolate (sugar alcohols)' }), pc({ says: 'no added sugar', ingredients: 'cocoa butter, maltitol, sugar-free chocolate (sugar alcohols)' }));
check('opposite: no claim on the pack, no finding, however sweet', none({ says: 'choco biscuits', ingredients: 'sugar, maida, palm oil', per100: { sugar: 40, fat: 20 } }));

// thresholds
check('"sugar free" at 3 g per 100 g: the figure and the 0.5 g line', one({ says: 'sugar free cookies', per100: { sugar: 3 } }, /3 g of sugars per 100 g[\s\S]*0\.5 g/));
check('opposite: "sugar free" at 0.3 g says nothing', none({ says: 'sugar free cookies', per100: { sugar: 0.3 } }));
check('"low fat" food at 5 g', one({ says: 'low fat namkeen', per100: { fat: 5 } }, /5 g of fat per 100 g[\s\S]*3 g/));
check('opposite: "low fat" milk drink at 1.2 g per 100 ml says nothing', none({ says: 'low fat milk', drink: true, per100: { fat: 1.2 } }));
check('a drink uses the 100 ml line: "low fat" at 2 g per 100 ml', one({ says: 'low fat milk', drink: true, per100: { fat: 2 } }, /per 100 ml[\s\S]*1\.5 g/));
check('"low sodium" above 0.12 g of sodium', one({ says: 'low sodium chips', per100: { sodium: 0.4 } }, /0\.4 g of sodium[\s\S]*0\.12 g/));
check('"high fibre" below 6 g', one({ says: 'high fibre biscuits', per100: { fibre: 4 } }, /4 g of fibre[\s\S]*6 g/));
check('opposite: "high fibre" at 7 g says nothing', none({ says: 'high fibre biscuits', per100: { fibre: 7 } }));
check('opposite: a claim with no figure on file is never passed or failed', none({ says: 'low fat sugar free high fibre', per100: null }), pc({ says: 'low fat sugar free high fibre', per100: null }));

// listed against "no ..."
check('"no preservatives" with INS 211 in the list', one({ says: 'mango drink no preservatives', ingredients: 'water, mango pulp, sugar, preservative (ins 211)' }, /no preservatives[\s\S]*211/i));
check('"no artificial colours" with tartrazine', one({ says: 'jelly no artificial colours', ingredients: 'sugar, gelatin, tartrazine' }, /tartrazine/i));
check('opposite: "no preservatives" with none listed says nothing', none({ says: 'mango drink no preservatives', ingredients: 'water, mango pulp, sugar, citric acid' }));
check('opposite: the claim printed inside the ingredient text is not an ingredient', none({ says: 'no artificial colours', ingredients: 'milk, sugar, cocoa. contains no artificial colours or preservatives.' }));

// grains and descriptor words
check('"multigrain" with maida first: the first ingredient and why it matters', one({ says: 'multigrain biscuits', ingredients: 'refined wheat flour (maida), sugar, oats, ragi' }, /multigrain[\s\S]*refined wheat flour[\s\S]*most to least/i), pc({ says: 'multigrain biscuits', ingredients: 'refined wheat flour (maida), sugar, oats, ragi' }));
check('"atta" noodles with maida first', one({ says: 'atta noodles', ingredients: 'maida, whole wheat flour, palm oil' }, /atta[\s\S]*maida/i));
check('opposite: "whole wheat" bread with whole wheat flour first says nothing', none({ says: 'whole wheat bread', ingredients: 'whole wheat flour, water, yeast, salt' }));
check('opposite: "wheat flour (atta)" first is not refined flour', none({ says: 'atta cookies', ingredients: 'wheat flour (atta), sugar, ghee' }));
check('"natural" on a mix of ingredients: FSSAI keeps it for a single food', one({ says: 'natural peanut butter', ingredients: 'roasted peanuts, salt, sugar' }, /single food/i));
check('opposite: "natural" on a single food says nothing', none({ says: 'natural peanut butter', ingredients: 'roasted peanuts' }));
check('opposite: "natural flavours" is not a "natural" claim', none({ says: 'orange drink with natural flavours', ingredients: 'water, sugar, orange juice' }));

// wording
const all = [
  pc({ says: 'multigrain no added sugar low fat no preservatives', ingredients: 'maida, jaggery, preservative (ins 202)', per100: { fat: 9 } }),
  pc({ says: 'natural sugar free', ingredients: 'peanuts, salt', per100: { sugar: 4 } }),
].flat();
check('at most four findings, each with both sides and the rule', all.length >= 4 && all.every((f) => /^The pack says /.test(f.text) && f.found && f.rule), all);
check('opposite: never false, fake, misleading or any word that accuses', all.every((f) => !RUDE.test(f.text)), all.map((f) => f.text));
check('short: each under 260 characters', all.every((f) => f.text.length < 260), all.map((f) => f.text.length));

// additives in plain words
if (ok) {
  const a = A.additivesOf(prod({ additives: ['e330'], ingredients: 'water, sugar, preservative (ins 211), colour (e102), stabiliser (412)' }));
  const by = Object.fromEntries(a.map((x) => [x.code, x]));
  check('INS 211 is sodium benzoate, a preservative', by.e211 && by.e211.name === 'sodium benzoate' && by.e211.role === 'preservative', a);
  check('E330 from the database is citric acid', by.e330 && /citric acid/.test(by.e330.name), a);
  check('a flagged one is marked (E102)', by.e102 && by.e102.watch === true && by.e211.watch === false, a);
  check('both spellings, E and INS, are given', by.e211 && by.e211.ins === 'INS 211');
  const odd = A.additivesOf(prod({ additives: ['e9999'] }));
  check('opposite: an additive Tote does not know keeps its number and gets no made-up name', odd.length === 1 && odd[0].name === '' && odd[0].role === '', odd);
  check('opposite: a bare number that is not an E or INS number is not read as one', A.additivesOf(prod({ ingredients: 'oats 412 g, salt' })).length === 0, A.additivesOf(prod({ ingredients: 'oats 412 g, salt' })));
  // the product database's fields reach the check
  const p = A.productFrom({ status: 1, product: { product_name: 'Atta Noodles', generic_name: 'Instant noodles, no added MSG', labels_tags: ['en:no-added-msg'], ingredients_text_en: 'maida, palm oil, salt, flavour enhancer (627, 631)', nutriments: { fiber_100g: 2, sodium_100g: 1.1 } } });
  check('the pack\'s name and common name are read as what it says', p && /atta noodles/.test(p.says) && /no added msg/.test(p.says), p && p.says);
  check('fibre and sodium figures are kept', p && p.per100 && p.per100.fibre === 2 && p.per100.sodium === 1.1, p && p.per100);
  const f = A.packCheck(p);
  check('the whole way: "atta" with maida first is found; "no added MSG" with only 627 and 631 is not', f.some((x) => /maida/.test(x.text)) && !f.some((x) => /MSG/.test(x.says)), f);
}

const failed = results.filter((r) => !r[0]);
if (process.argv.includes('--json')) { console.log(JSON.stringify({ pass: results.length - failed.length, total: results.length })); process.exit(failed.length ? 1 : 0); }
for (const [p, n, d] of results) console.log((p ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d : ''));
console.log('\nPack claims: ' + (results.length - failed.length) + ' of ' + results.length + ' checks pass');
process.exit(failed.length ? 1 : 0);
