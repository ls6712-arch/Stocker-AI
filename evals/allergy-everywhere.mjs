// Allergies on every road Tote can suggest a food by: "use first", dinner ideas, the phone reminder, "can Leo have it?", the
// model's answers and the connector. A thing clashes by its name, by what everyday foods of that name hold (Reese's: peanut and
// milk), or by what its scanned label said. Each "should warn" has a "should not". No model, no network.
//
//   node --no-warnings evals/allergy-everywhere.mjs
import fs from 'fs';
import path from 'path';
import { loadAgent, ROOT } from './load.mjs';
const A = await loadAgent(['ALLERGENS', 'cleanProfile', 'clashOf', 'homeWarn', 'liveWarn', 'useFirst', 'quickAnswer', 'quickMeals', 'allergyAnswer', 'noClashOffer', 'digest', 'remindText', 'mcpCall']);
const DAY = '2026-12-21', TOMORROW = '2026-12-22', results = [];
const check = (name, ok, got) => results.push([!!ok, name, ok ? '' : JSON.stringify(got ?? '').slice(0, 260)]);
const home = (allergies, more = {}) => A.cleanProfile({ personas: ['couple'], adults: 2, allergies, ...more });
const leo = (allergies, more = {}) => A.cleanProfile({ personas: ['mom'], adults: 2, kids: 1, members: [{ name: 'Leo', kind: 'child', allergies, ...more }] });
const row = (name, expiry = TOMORROW, category = 'Pantry', more = {}) => ({ id: name, name, name_key: name.toLowerCase(), qty: 2, unit: 'pcs', area: 'Kitchen', category, expiry, expiry_est: 1, bought: DAY, added: DAY, finish_days: 30, frozen: 0, low: 0, warn: null, ...more });
const db = (items, p) => ({ DB: { prepare: (sql) => { const st = { bind: () => st, first: async () => (/FROM settings/.test(sql) && /profile/.test(sql) && p ? { v: JSON.stringify(p) } : null), all: async () => ({ results: /FROM items/.test(sql) ? items : [] }), run: async () => ({}) }; return st; }, batch: async (l) => l.map(() => ({ results: [] })) } });
const ask = (q, rows, p) => A.quickAnswer(db(rows, p), q, rows, [], DAY, p, false);

// ---- 1. everyday foods whose name does not say it ----
const WARN = {
  Wheat: ['Frozen Pizza', 'Chicken Nuggets', 'Fish Sticks', 'Corn Dogs', 'Eggo Waffles', 'Pancake Mix', 'Lasagna', 'Mac & Cheese', 'Donuts', 'Pop-Tarts', 'Oreos', 'Croutons', 'Teriyaki Sauce', 'Sourdough', 'Penne', 'Uncrustables', 'Granola Bars', 'Tortillas', 'Cereal'],
  Milk: ['Pepperoni Pizza', 'Alfredo Sauce', "Reese's Cups", 'Kit Kat', 'Goldfish', 'Cheez-Its', 'Go-Gurt', 'Kraft Singles', 'French Toast Sticks', 'Tiramisu', 'Doritos'],
  Eggs: ['Waffles', 'Brownie Mix', 'French Toast', 'Tartar Sauce', 'Quiche', 'Blueberry Muffins', 'Pancake Mix', 'Cookies'],
  Peanuts: ["Reese's Pieces", 'Snickers', 'Trail Mix', 'Uncrustables', 'Pad Thai', 'Butterfinger', 'Mixed Nuts', 'Granola Bars', 'M&Ms'],
  'Tree nuts': ['Trail Mix', 'Ferrero Rocher', 'Kind Bars', 'Baklava', 'Granola'], Soy: ['Teriyaki Sauce', 'Hoisin Sauce'], Fish: ['Sushi'], Shellfish: ['Paella', 'Gumbo'], Sesame: ['Everything Bagels'],
};
const QUIET = {
  Wheat: ['Corn Tortillas', 'Rice Cereal', 'Pizza Sauce', 'Pizza Cutter', 'Pancake Syrup', 'Plastic Wrap', 'Gluten Free Pizza', 'Gluten Free Waffles', 'Muffin Tin', 'Burrito Bowl', 'Chicken Breast', 'Rice', 'Potatoes', 'Goldfish Food', 'Popcorn'],
  Milk: ['Vegan Pizza', 'Dairy Free Brownies', 'Potatoes', 'Penne', 'Tortillas', 'Sorbet', 'Maple Syrup', 'Donut Pan'],
  Eggs: ['Vegan Brownies', 'Egg Free Waffles', 'English Muffins', 'Muffin Liners', 'Eggplant', 'Tortillas', 'Oatmeal'],
  Peanuts: ['Peanut Free Granola', 'Nut Free Trail Mix', 'Butternut Squash', 'Coconut', 'Pizza', 'Honey', 'Almonds'],
  'Tree nuts': ['Nutmeg', 'Donuts', 'Coconut Water', 'Nut Free Granola Bars', 'Kind Shampoo'], Soy: ['Rice', 'Chicken'], Fish: ['Swedish Candy', 'Chicken'], Shellfish: ['Pasta Shells', 'Taco Shells'], Sesame: ['Plain Bagels', 'Bread'],
};
for (const [a, l] of Object.entries(WARN)) for (const n of l) check('warns ' + a + ': ' + n, !!A.clashOf(n, home([a]), 'Kitchen'));
for (const [a, l] of Object.entries(QUIET)) for (const n of l) check('quiet ' + a + ': ' + n, !A.clashOf(n, home([a]), ''), A.clashOf(n, home([a]), ''));
check('cauliflower pizza is only a "may" for wheat', (A.clashOf('Cauliflower Pizza', home(['Wheat']), '') || {}).kind === 'maybe');
check('granola bars: "may contain", never "contains"', /^may contain peanuts, check for Leo$/.test(A.homeWarn('Granola Bars', leo(['Peanuts']))), A.homeWarn('Granola Bars', leo(['Peanuts'])));
check('celiac: frozen pizza', (A.clashOf('Frozen Pizza', leo([], { rules: ['Celiac'] }), '') || {}).kind === 'allergy');
check('no allergy, no warning', !A.homeWarn('Frozen Pizza', home([])) && !A.homeWarn("Reese's", leo([])));

// ---- 2. "what should I use first?" ----
const FRESH = [row('Chicken Breast', '2026-12-24', 'Meat'), row('Baby Spinach', '2026-12-26', 'Produce')];
const pairs = [['Peanuts', 'Peanut Butter'], ['Avocado', 'Avocados'], ['Milk', 'Yogurt'], ['Eggs', 'Eggs'], ['Wheat', 'Naan'], ['Peanuts', "Reese's Cups"], ['Shellfish', 'Shrimp'], ['Sesame', 'Hummus']];
for (const [a, food] of pairs) for (const [who, p] of [['home', home([a])], ['Leo', leo([a])]]) {
  const r = await ask('what should I use first?', [row(food), ...FRESH], p);
  check('use first, ' + who + ' no ' + a + ': ' + food + ' is not offered, and is said', /^Use chicken breast first/.test(r) && /I left out: .*marked no/.test(r) && /Check the label/.test(r), r);
}
const chick = home(['Chickpea']); chick.hidden = { chickpea: ['besan', 'gram flour', 'hummus'] };
check('use first: hummus in a chickpea home', !A.useFirst([row('Hummus')], chick, DAY).length);
check('use first: bread for a celiac', !A.useFirst([row('Bread')], leo([], { rules: ['Celiac'] }), DAY).length);
{ const r = await ask('what should I use first?', [row('Yogurt')], home(['Milk'])); check('only a clash is due: not "nothing has a date"', /Nothing else at home/.test(r) && /Yogurt/.test(r) && /Check the label/.test(r), r); }
{ const r = await ask('what should I use first?', [row('Avocados'), ...FRESH], home([])); check('no allergy: avocados first, no warning', /^Use avocados first/.test(r) && !/label|marked/i.test(r), r); }
{ const r = await ask('what should I use first?', [row('Peanut Butter', '2027-06-01'), ...FRESH], leo(['Peanuts'])); check('a clash months away is not brought up', !/peanut/i.test(r), r); }
{ const r = await ask('what should I use first?', [row('Tortillas'), ...FRESH], home(['Wheat'])); check('a "may" stays, with the label', /tortillas/i.test(r) && /Check the label on the tortillas/.test(r), r); }

// ---- 3. what the scanned label said, when the name shows nothing ----
const BAR = row('Oat Crunch Noodles', TOMORROW, 'Pantry', { warn: 'contains peanuts, for Leo' }), PN = leo(['Peanuts']);
check('label: not in use first', !A.useFirst([BAR], PN, DAY).length);
check('label: not in a dinner', !JSON.stringify(A.quickMeals([BAR, row('Carrots', TOMORROW, 'Produce'), row('Rice')], PN, DAY)).includes('Oat Crunch'));
{ const r = A.allergyAnswer('can leo have the oat crunch noodles?', [BAR], PN); check('label: "can Leo have it?" is no', /^No\./.test(r) && /on the label/.test(r), r); }
{ const r = A.noClashOffer('You could make Oat Crunch Noodles tonight. Carrots would be good too.', [BAR], PN, 'what can I cook?'); check('label: the model cannot offer it', !/make Oat Crunch/i.test(r) && /Leo is marked no peanuts/.test(r) && /Carrots/.test(r), r); }
check('label: a warning about sugar is not an allergy', A.useFirst([row('Juice', TOMORROW, 'Drinks', { warn: 'has sugar' })], leo(['Peanuts'], { rules: ['Low sugar'] }), DAY).length === 1);
check('label: a warning for someone no longer allergic is dropped', A.useFirst([BAR], leo(['Milk']), DAY).length === 1);
{
  const home = A.cleanProfile({ persona: 'mom', allergies: ['Peanuts', 'Milk', 'Wheat', 'Fish'], members: [] });
  const warn = (name, w) => A.liveWarn(row(name, TOMORROW, 'Snacks', { warn: w }), home);
  check('label: a stated allergen is not softened to "usually"', /^contains peanuts/.test(warn('Peanut Cookies', 'contains peanuts')), warn('Peanut Cookies', 'contains peanuts'));
  check('label: a saved name guess stays a guess', /usually contains milk/.test(warn('Butter', 'usually contains milk')), warn('Butter', 'usually contains milk'));
  check('label: buckwheat is not read as wheat', !/(^|; )contains wheat/.test(warn('Wheat Crackers', 'contains buckwheat')), warn('Wheat Crackers', 'contains buckwheat'));
  check('label: shellfish is not read as fish', !/(^|; )contains fish/.test(warn('Fish Sauce', 'contains shellfish')), warn('Fish Sauce', 'contains shellfish'));
  check('label: "may contain peanuts" after a comma does not firm up the name guess', !/(^|; )contains peanuts/.test(warn('Peanut Cookies', 'contains milk, may contain peanuts')), warn('Peanut Cookies', 'contains milk, may contain peanuts'));
}
check('label: "contains peanuts" is not softened to "may" by the name', /^contains peanuts/.test(A.liveWarn(row('Granola Bars', TOMORROW, 'Snacks', { warn: 'contains peanuts, for Leo' }), PN)));
check('label: no ingredient list is not a clash', A.useFirst([row('Rice', TOMORROW, 'Pantry', { warn: 'no ingredient list on file' })], PN, DAY).length === 1);

// ---- 4. the phone reminder ----
const push = async (items, p) => A.remindText(await A.digest(db(items, p), DAY, false), DAY);
{ const r = await push([row('Peanut Butter')], PN); check('reminder: a clash is "check the label", never "use it"', r && /Check the label/.test(r.body) && !/\buse\b|freeze/i.test(r.body), r); check('reminder: no allergy named on a locked phone', r && !/allerg|Leo|marked/i.test(r.title + r.body), r); }
{ const r = await push([row('Peanut Butter'), row('Spinach', TOMORROW, 'Produce')], PN); check('reminder: the rest is still said, without it', r && /Spinach/.test(r.title) && !/Peanut/.test(r.title + r.body), r); }
{ const r = await push([row('Peanut Butter')], leo([])); check('reminder: no allergy, as before', r && /Use it by tomorrow/.test(r.body), r); }
{ const r = await push([row('Avocados', TOMORROW, 'Produce')], leo([])); check('reminder: "Avocados are", "Use them"', r && /^Avocados are best/.test(r.title) && /^Use them/.test(r.body), r); }
{ const r = await push([row('Hummus', TOMORROW, 'Produce')], leo([])); check('reminder: "Hummus is"', r && /^Hummus is best/.test(r.title), r); }

// ---- 5. the connector ----
{ const r = await A.mcpCall(db([row('Peanut Butter'), row('Spinach')], PN), 'get_use_soon', {}, DAY); check('connector: use soon carries the warning', /Peanut Butter.*check the label/.test(r) && !/Spinach.*check/.test(r), r); }

// ---- 6. the app's starter lists and kits keep to the same rule ----
{
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8'), cut = (a, b) => { const i = app.indexOf(a); return app.slice(i, app.indexOf(b, i)); };
  const F = new Function('profile', cut('  var STARTER=', '  var CUISINES=') + cut('  var DIETS=', '  var RULES=') + cut('  var PLANT=', '  var ALIAS=') + cut('  var KITS=', '  function words(') + ';return {fits,foods:[...new Set([].concat(...Object.values(STARTER),...KITS.map(function(k){return k.i})))]}');
  for (const a of A.ALLERGENS.concat(['Chickpea', 'Avocado'])) {
    const p = home([a]); if (a === 'Chickpea') p.hidden = { chickpea: ['hummus', 'besan'] };
    const { fits, foods } = F(p), leak = foods.filter((f) => fits(f) && (A.clashOf(f, p, '') || {}).kind === 'allergy');
    check('starter lists and kits, no ' + a, foods.length > 60 && !leak.length, leak);
  }
}

const bad = results.filter((r) => !r[0]);
bad.forEach((r) => console.log('FAIL ' + r[1] + '  ' + r[2]));
console.log('Allergy everywhere: ' + (results.length - bad.length) + ' of ' + results.length);
process.exit(bad.length ? 1 : 0);
