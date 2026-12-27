// The jobs five test households could not do, or needed the model for (26 Dec 2026). Each check has its opposite.
import { loadAgent } from './load.mjs';
const A = await loadAgent(['labelCheck', 'useFirst', 'converse', 'quickAnswer']);
const results = [];
const check = (name, pass, detail) => results.push([!!pass, name, pass ? '' : JSON.stringify(detail ?? '').slice(0, 300)]);
const env = { DB: null, MEMO: new Map(), AI: { run: async () => { throw new Error('no model'); } } };
const today = '2026-12-26';

// ---- health rules on a pack ----
const home = (rules, members = []) => ({ rules, diet: [], allergies: [], avoid: [], house: [], members, adults: 2, kids: 0 });
const soup = { name: 'Soup', brand: '', ingredients: 'water, tomatoes, salt', allergens: [], traces: [], tags: [], per100: { salt: 2.1, sugars: 3 }, drink: false, additives: [] };
let c = A.labelCheck(soup, home(['Low salt']));
check('salty soup warns a low salt home', c.status === 'warn' && /high in salt \(2\.1 g/.test(c.text), c);
c = A.labelCheck({ ...soup, per100: { salt: 0.3, sugars: 3 } }, home(['Low salt']));
check('low salt soup does not warn', (!c || c.status !== 'warn'), c);
c = A.labelCheck({ ...soup, per100: {} }, home(['Low salt']));
check('a missing salt figure is said', /could not find its salt figure/.test(c.text), c);
c = A.labelCheck({ ...soup, per100: { sugars: 30 } }, home([], [{ name: 'Ravi', diet: [], rules: ['Diabetic'], allergies: [], avoid: [], house: [] }]));
check('a diabetic member is named on a sweet pack', c.status === 'warn' && /for Ravi/.test(c.text), c);
c = A.labelCheck({ ...soup, per100: { sugars: 12 }, drink: true }, home(['Low sugar']));
check('a drink has the lower sugar line', c.status === 'warn', c);
c = A.labelCheck({ ...soup, ingredients: '', per100: { salt: 3 } }, home(['Low salt']));
check('figures alone still warn', c.status === 'warn' && /no ingredient list/.test(c.text), c);
c = A.labelCheck(soup, home([]));
check('a home without the rule hears nothing', (!c || c.status !== 'warn'), c);

// ---- use first ----
const row = (name, o = {}) => ({ name, qty: 2, unit: 'pcs', area: 'Kitchen', category: '', low: 0, frozen: 0, expiry: '2026-12-28', learned: 0, finish_days: 14, ...o });
const first = A.useFirst([row('Diapers', { area: 'Kids' }), row('Baby Wipes', { area: 'Kids' }), row('Applesauce Pouches', { area: 'Kids' })], home([]), today).map((r) => r.name);
check('nothing inedible is put forward to use', first.join() === 'Applesauce Pouches', first);

// ---- everyday phrases, with no model ----
const ROWS = [row('Toilet Paper', { qty: 12, area: 'Bathroom' }), row('Chicken Breast', { unit: 'lb' }), row('Butter', { qty: 1, unit: 'pack' }), row('Coffee', { qty: 1, unit: 'pack' }), row('Cat Food', { qty: 24, unit: 'can', area: 'Pets' }), row('Spinach', { qty: 1 }), row('Milk', { qty: 1, unit: 'L' }), row('Vitamin D', { qty: 60, area: 'Health' })];
const say = async (text, profile = home([])) => {
  const t = await A.converse(env, text, [], ROWS.map((r) => ({ ...r })), profile, today, false, false);
  return t.offline ? 'MODEL' : t.reply || t.out.actions.map((a) => a.action + ' ' + a.quantity + ' ' + a.name).join('; ');
};
for (const [text, want] of [
  ['we ran outta toilet paper', /Toilet Paper/],
  ['used half the chicken', /^use 1 Chicken Breast$/],
  ["coffee's running low", /^low 0 Coffee$/],
  ['Sam bought more coffee', /^add 1 Coffee$/],
  ['fed the cat 2 cans', /^use 2 Cat Food$/],
  ['The milk has gone off', /^use 0 Milk$/],
  ['dad took his vitamin', /^use 1 Vitamin D$/],
  ['I used some butter', /left butter as it is/],
  ['we are not out of spinach', /Nothing changed/],
  // the opposites: these must not be acted on by code
  ['used half the flour', /^MODEL$/],
  ['the car has gone off', /^MODEL$/],
  ['Costco bought more stores', /^MODEL$/],
  ['dad took his heart pill', /^(?!use)/],
  ['I did not use half the chicken', /^(?!use)/],
  ['should I have used half the chicken?', /^(?!use)/],
]) { const got = await say(text); check(text, want.test(got), got); }
// ---- cups and spoons, with no model ----
const STORE = [row('Toor Dal', { qty: 1, unit: 'kg' }), row('Basmati Rice', { qty: 2, unit: 'lb' }), row('Milk', { qty: 2, unit: 'L' }), row('Flour', { qty: 1, unit: 'pack' }), row('Olive Oil', { qty: 500, unit: 'g' }), row('Yogurt', { qty: 6 })];
const cup = async (text) => {
  const t = await A.converse(env, text, [], STORE.map((r) => ({ ...r })), home([]), today, false, false);
  return t.offline ? 'MODEL' : t.reply || t.out.actions.map((a) => a.action + ' ' + a.quantity + ' ' + a.unit + ' ' + a.name).join('; ');
};
for (const [text, want] of [
  ['used 2 cups of dal', /^use 0\.4 kg Toor Dal$/],
  ['we cooked a cup of rice for dinner', /^use 0\.40\d+ lb Basmati Rice$|^use 0\.408 lb Basmati Rice$/],
  ['used half a cup of milk', /^use 0\.119 L Milk$|^use 0\.118 L Milk$/],
  ['used 2 tbsp of dal', /^use 0\.025 kg Toor Dal$/],
  ['used 20 cups of dal', /^use 1 kg Toor Dal$/],
  ['used a cup of flour', /cannot tell how much/],
  // the opposites
  ['ate a cup of rice', /^MODEL$/],
  ['used a cup of olive oil', /^MODEL$/],
  ['used 2 cups of yogurt', /^(?!I keep)/],
  ['I did not use 2 cups of dal', /^(?!use)/],
  ['should I use 2 cups of dal?', /^(?!use)/],
  ['used 2 cups of quinoa', /^(?!use)/],
]) { const got = await cup(text); check(text, want.test(got), got); }
const have = await A.quickAnswer(env, 'What do I have?', ROWS, [], today, home([]), false);
check('"what do I have?" is answered in code', /^You have /.test(have || ''), have);

// ---- found when the five households ran again ----
const CATS = [...ROWS, row('Cat Litter', { qty: 1, area: 'Pets' }), row('Frozen Pizza', { qty: 2 })];
const fed = await A.converse(env, 'fed the cat 2 cans', [], CATS.map((r) => ({ ...r })), home([]), today, false, false);
check('feeding the cat is the cat food, with no question back', !fed.reply && fed.out.actions.map((a) => a.name).join() === 'Cat Food', fed.reply || fed.out.actions);
for (const [text, want] of [["don't add milk", /not added anything/], ['How do I delete something?', /choose Remove/], ['did I finish the pizza?', /you have 2 frozen pizza/], ['what did we buy this week?', /last seven days|nothing bought/]]) {
  const got = await A.quickAnswer(env, text, CATS, [], today, home([]), false);
  check(text, want.test(got || ''), got);
}
check('an untracked thing gone off is answered without a model', /no bread down/.test((await A.converse(env, 'the bread has gone off', [], CATS.map((r) => ({ ...r })), home([]), today, false, false)).reply), 'bread');

// a page script that does not parse leaves a blank screen, and no other offline check reads it as code
{ const fs = await import('node:fs'), vm = await import('node:vm');
  for (const f of ['app.js', 'intro.js']) { let err = ''; try { new vm.Script(fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8')); } catch (e) { err = e.message; } check(f + ' parses', !err, err); } }

const bad = results.filter((r) => !r[0]);
console.log('home jobs: ' + (results.length - bad.length) + ' of ' + results.length + ' checks pass');
for (const [, name, d] of bad) console.log('  FAIL ' + name + '  ' + d);
process.exit(bad.length ? 1 : 0);
