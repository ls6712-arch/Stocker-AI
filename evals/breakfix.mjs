// The break-and-fix round of 23 Dec 2026: every defect found by attacking the app, pinned both ways. The real Worker, its real
// routes and a real SQLite database, with a stand-in model; no network. Each "should" has an "opposite".
//
//   node --no-warnings evals/breakfix.mjs
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from './load.mjs';
const A = await loadAgent(['cleanProfile', 'clashOf', 'homeWarn', 'labelCheck', 'noClashOffer', 'lookupBarcode']);
const DAY = '2026-12-23', results = [];
const check = (name, ok, got) => results.push([!!ok, name, ok ? '' : JSON.stringify(got ?? '').slice(0, 300)]);
const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v instanceof ArrayBuffer ? new Uint8Array(v) : v);
async function home(profile, plan = null, answer = '') {
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { db.prepare(sql).run(...args.map(fix)); return {}; }, first: async () => db.prepare(sql).get(...args.map(fix)) ?? null, all: async () => ({ results: db.prepare(sql).all(...args.map(fix)) }) });
  const AI = { run: async (m, i) => {
    const sys = JSON.stringify(i.messages || '');
    if (!plan && !answer) throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
    if (/You keep an inventory/.test(sys)) return { response: JSON.stringify({ intent: plan ? 'update' : 'question', store: '', purchaseDate: '', currency: '', actions: plan || [] }) };
    return { response: answer || 'I am not sure.' };
  } };
  const env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: { prepare: (q) => stmt(q), batch: async (l) => Promise.all(l.map((x) => x.all())) }, AI, TEXT_MODEL: 'big', SMALL_MODEL: 'small', DELEGATE: 'on' };
  let cookie = ''; const hist = [], h = { db };
  h.api = async (p, body, method) => {
    const r = await A.default.fetch(new Request('http://x' + p, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { 'content-type': 'application/json', 'x-today': DAY, cookie }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
    const set = r.headers.getSetCookie(); if (set.length && !cookie) cookie = set.map((c) => c.split(';')[0]).join('; ');
    return { ...(await r.json()), status: r.status };
  };
  h.chat = async (text) => { const r = await h.api('/api/chat', { text, history: hist.slice(-4) }); hist.push({ role: 'user', text }, { role: 'assistant', text: r.reply || '' }); return r; };
  h.add = (list, more = {}) => h.api('/api/apply', { source: 'hand', ...more, actions: list.map((a) => ({ action: 'add', sure: true, unit: 'pcs', quantity: 1, area: 'Kitchen', category: 'Pantry', finishDays: 14, ...a })) });
  h.items = async () => (await h.api('/api/items')).items;
  h.item = async (name) => (await h.items()).find((i) => i.name === name);
  h.list = async () => (await h.api('/api/items')).extras.map((x) => x.text);
  await h.api('/api/login', { pin: 'test1234', name: 'Sam' });
  if (profile) await h.api('/api/profile', { personas: ['mom'], adults: 2, ...profile });
  return h;
}
const P = (x) => A.cleanProfile({ personas: ['couple'], adults: 2, ...x });
const kid = (name, allergies, more = {}) => ({ name, kind: 'child', allergies, ...more });
const leo = (allergies, more = {}) => ({ kids: 1, members: [kid('Leo', allergies, more)] });
const act = (action, name, quantity, unit = 'pcs', more = {}) => ({ action, name, quantity, unit, note: '', inferred: false, quantityKnown: true, area: 'Kitchen', category: 'Other', expiryDate: '', shelfLifeDays: 0, daysToFinish: 14, price: 0, warn: '', ...more });

// ---- 1. an allergy typed under another name is the listed one ----
for (const [typed, food] of [['Peanut', "Reese's Cups"], ['Peanut', 'Satay Sauce'], ['Egg', 'Mayonnaise'], ['Dairy', 'Whole Milk'], ['Dairy', 'Cheddar Cheese'], ['Gluten', 'Bread'], ['Nuts', 'Almonds'], ['Nuts', 'Peanut Butter'], ['Tree nut', 'Cashews'], ['Soya', 'Tofu'], ['Seafood', 'Salmon'], ['Seafood', 'Shrimp'], ['Milk allergy', 'Yogurt']])
  check('typed allergy "' + typed + '" warns on ' + food, (A.clashOf(food, P({ allergies: [typed] }), 'Kitchen') || {}).kind === 'allergy', A.cleanProfile({ personas: ['couple'], allergies: [typed] }));
for (const [typed, food] of [['Peanut', 'Whole Milk'], ['Dairy', 'Oat Milk'], ['Egg', 'Eggplant'], ['Gluten', 'Gluten Free Bread'], ['Strawberries', 'Whole Milk']])
  check('opposite: typed allergy "' + typed + '" is quiet on ' + food, !A.clashOf(food, P({ allergies: [typed] }), 'Kitchen'), A.clashOf(food, P({ allergies: [typed] }), 'Kitchen'));
check('an allergy that is a food of its own stays as typed', P({ allergies: ['Strawberries', 'Garlic'] }).allergies.join() === 'Strawberries,Garlic', P({ allergies: ['Strawberries', 'Garlic'] }).allergies);
check('a person with more than ten allergies keeps them all', P(leo(['Peanuts', 'Tree nuts', 'Milk', 'Eggs', 'Wheat', 'Soy', 'Fish', 'Shellfish', 'Sesame', 'Mustard', 'Celery', 'Lupin'])).members[0].allergies.length === 12);

// ---- 2. the packing, the claim or the other half of a name does not hide the allergen ----
for (const [a, food] of [['Peanuts', 'Salted Peanuts Bag'], ['Peanuts', 'Bag of Peanuts'], ['Peanuts', 'Party Size Bag Peanut M&Ms'], ['Milk', 'Whole Milk Bags'], ['Shellfish', 'Rice Paper Shrimp Rolls'], ['Milk', 'Lactose Free Milk'], ['Milk', 'Peanut Butter Ice Cream'], ['Milk', 'Almond Butter Chocolate Cups'], ['Milk', 'Peanut Butter Cheesecake'], ['Tree nuts', 'Nuts'], ['Peanuts', 'Nuts'], ['Wheat', 'Turkey Sandwich'], ['Wheat', 'Butter Cookie Box'], ['Wheat', 'Butter Cookie Tin']])
  check('no ' + a + ': ' + food + ' is flagged', !!A.clashOf(food, P({ allergies: [a] }), 'Kitchen'));
check('celiac: "wheat free" rye bread is not gluten free', !!A.clashOf('Wheat Free Rye Bread', P(leo([], { rules: ['Celiac'] })), 'Kitchen'));
for (const [a, food] of [['Peanuts', 'Sandwich Bags'], ['Wheat', 'Sandwich Bags'], ['Wheat', 'Bread Bags'], ['Tree nuts', 'Nut Milk Bag'], ['Milk', 'Peanut Butter'], ['Milk', 'Chocolate Oat Milk'], ['Milk', 'Macadamia Milk'], ['Milk', 'Dairy Free Ice Cream'], ['Milk', 'Butter Lettuce'], ['Peanuts', 'Pine Nuts'], ['Tree nuts', 'Donuts'], ['Wheat', 'Beef Patties'], ['Wheat', 'Turkey Burger Patties'], ['Fish', 'Swedish Fish'], ['Eggs', 'Donut Peaches'], ['Wheat', 'Bread Box'], ['Wheat', 'Cookie Sheet'], ['Wheat', 'Spring Roll Rice Paper'], ['Wheat', 'Gluten Free Sandwich']])
  check('opposite: no ' + a + ': ' + food + ' is quiet', !A.clashOf(food, P({ allergies: [a] }), 'Kitchen'), A.clashOf(food, P({ allergies: [a] }), 'Kitchen'));
check('rice pasta for a wheat allergy is worth a look, not "contains"', (A.clashOf('Rice Pasta', P({ allergies: ['Wheat'] }), 'Kitchen') || {}).kind === 'maybe');
check('opposite: Jamaican beef patties are pastry', (A.clashOf('Jamaican Beef Patties', P({ allergies: ['Wheat'] }), 'Kitchen') || {}).kind === 'allergy');

// ---- 3. what a scanned label said stays with the thing ----
{
  const BAR = { name: 'Oat Crunch', warn: 'contains peanuts, for Leo', expiry: '2026-12-25' };
  let h = await home(leo(['Peanuts'])); await h.add([BAR], { source: 'barcode' }); await h.chat('bought oat crunch');
  let i = await h.item('Oat Crunch'); check('label warning kept when more is bought by chat', i.qty === 2 && i.off && /contains peanuts/.test(i.warn || ''), i);
  await h.add([{ name: 'Oat Crunch', warn: '' }], { source: 'barcode' }); i = await h.item('Oat Crunch');
  check('opposite: a new scan with nothing found replaces it', i.qty === 3 && !i.warn, i);
  h = await home(leo(['Peanuts'])); await h.add([BAR], { source: 'barcode' }); i = await h.item('Oat Crunch');
  await h.api('/api/items/' + i.id, { area: 'Kitchen', category: 'Snacks' }, 'PATCH'); check('label warning kept when moved to another shelf', /contains peanuts/.test((await h.item('Oat Crunch')).warn || ''));
  i = await h.item('Oat Crunch'); await h.api('/api/items/' + i.id, undefined, 'DELETE'); await h.api('/api/items/restore', { item: i });
  i = await h.item('Oat Crunch'); check('label warning back after Remove and Undo', i.off && /contains peanuts/.test(i.warn || ''), i);
  h = await home(leo(['Peanuts'])); await h.add([{ name: 'Rice Cakes' }]); i = await h.item('Rice Cakes'); await h.api('/api/items/' + i.id, undefined, 'DELETE'); await h.api('/api/items/restore', { item: i });
  check('opposite: a thing with no label warning comes back with none', !(await h.item('Rice Cakes')).warn);
}
{
  const prod = { ingredients: 'milk, eggs, wheat flour, soy lecithin, peanuts', allergens: [], traces: [], labels: [] };
  const c = A.labelCheck(prod, P({ kids: 2, members: [kid('Leo', ['Milk', 'Eggs', 'Wheat', 'Soy']), kid('Mia', ['Peanuts'])] }));
  check('a fourth finding on a label is not dropped from what is kept', /peanuts, for Mia/.test(c.whole || c.warn), c);
}

// ---- 4. everyone it is not for ----
{
  const two = { kids: 2, members: [kid('Leo', ['Peanuts']), kid('Mia', ['Milk'])] }, h = await home(two);
  const r = await h.chat("bought reese's cups"); check("chat: Reese's names Leo and Mia", /Leo is marked no peanuts/.test(r.reply) && /Also not for Mia \(no milk\)/.test(r.reply) && /Check the label/.test(r.reply), r.reply);
  check("name keeps its small s: Reese's", !!(await h.item("Reese's Cups")), (await h.items()).map((i) => i.name));
  await h.add([{ name: 'Yogurt', warn: 'contains peanuts, for Leo' }]); const y = await h.item('Yogurt');
  check('flag: the name (milk, Mia) does not hide the label (peanuts, Leo)', /milk, not for Mia/.test(y.warn) && /peanuts, for Leo/.test(y.warn), y.warn);
  await h.add([{ name: 'Almonds' }]); check('opposite: almonds are nobody\'s here', !(await h.item('Almonds')).warn);
  const v = await home({ ...leo(['Peanuts']), diet: ['Vegetarian'] }); await v.add([{ name: 'Chicken Curry', warn: 'contains peanuts, for Leo' }]);
  check('flag: a diet does not hide a labelled allergy', /contains peanuts/.test((await v.item('Chicken Curry')).warn), (await v.item('Chicken Curry')).warn);
}

// ---- 5. questions about more than one thing ----
{
  const h = await home(leo(['Peanuts'])); await h.add([{ name: 'Crackers' }, { name: 'Oat Bars', warn: 'contains peanuts, for Leo' }, { name: 'Granola' }, { name: 'Yogurt' }]);
  let r = (await h.chat('can Leo have the crackers and oat bars?')).reply; check('two things asked: the labelled one is a no', /^No\./.test(r) && /oat bars list peanuts/.test(r), r);
  r = (await h.chat('can Leo have granola and peanut brittle?')).reply; check('a "may" does not hide an outright clash beside it', /^No\./.test(r), r);
  r = (await h.chat('can Leo have the crackers and yogurt?')).reply; check('opposite: neither clashes, both are named, never "yes"', /^Nothing in the name of (?:crackers or yogurt|yogurt or crackers)/.test(r) && /check the label/i.test(r), r);
  r = (await h.chat('does the yogurt have peanuts?')).reply; check('"does the yogurt have peanuts?" does not say the yogurt has peanut in its name', !/has peanut in the name/.test(r), r);
}

// ---- 6. what the model offers ----
{
  const row = (name) => ({ name, area: 'Kitchen', qty: 1 });
  let r = A.noClashOffer('You could make an almond milk smoothie with yogurt and bananas.', [row('Yogurt'), row('Bananas')], P(leo(['Milk'])), 'what can I make?'); check('almond milk does not wave the yogurt through', !/with yogurt/.test(r) && /Leo is marked no milk/.test(r), r);
  r = A.noClashOffer('Try peanut butter ice cream.', [], P(leo(['Milk'])), 'what can I make?'); check('peanut butter ice cream is not offered with no milk', !/Try/.test(r), r);
  r = A.noClashOffer('Try gluten free pasta, or some regular bread.', [], P(leo(['Wheat'])), 'what can I make?'); check('"gluten free" covers its own half of the sentence only', /gluten free pasta/.test(r) && !/regular bread/.test(r), r);
  r = A.noClashOffer('Use the gluten free bread for toast.', [row('Bread'), row('Gluten Free Bread')], P(leo(['Wheat'])), 'what can I make?'); check('opposite: gluten free bread is offered though Bread is at home too', r === 'Use the gluten free bread for toast.', r);
  r = A.noClashOffer('Try yogurt with honey for Zoe.', [], P({ kids: 1, members: [{ name: 'Zoe', kind: 'baby' }] }), 'what can I make?'); check('honey is not offered to a baby', !/with honey/.test(r) && /under 1/.test(r), r);
  r = A.noClashOffer('Try yogurt with honey for yourself.', [], P({ kids: 1, members: [{ name: 'Zoe', kind: 'baby' }] }), 'what can I make?'); check('opposite: honey for a grown-up stays', /with honey/.test(r), r);
}
{
  const h = await home(leo([], { rules: ['Celiac'] })); await h.add([{ name: 'Gluten Free Bread', expiry: '2026-12-24' }, { name: 'Bananas', expiry: '2026-12-25' }]);
  const r = (await h.chat('what should I use first?')).reply; check('gluten free bread is not left out in silence for a celiac', /^Use gluten free bread first/.test(r), r);
}

// ---- 7. medicine and food past its date are not "use first" ----
{
  const h = await home(); await h.add([{ name: 'Ibuprofen', area: 'Health', category: 'Medicine', expiry: '2026-12-24' }]);
  let p = (await h.api('/api/remind')).preview; check('reminder: medicine is never "use it" or "freeze it"', p && /Ibuprofen is best by tomorrow/.test(p.title) && !/\buse\b|freeze/i.test(p.body), p);
  await h.add([{ name: 'Milk', expiry: '2026-12-22' }, { name: 'Bread', expiry: '2026-12-24' }]);
  let r = (await h.chat('what should I use first?')).reply; check('use first: not medicine, and not the milk that is past its date', /^Use bread first/.test(r) && !/ibuprofen/i.test(r) && /Milk \(yesterday\) is past its date/.test(r), r);
  p = (await h.api('/api/remind')).preview; check('opposite: food is still "use it"', p && /Bread/.test(p.title) && /Use it/.test(p.body), p);
  r = (await h.chat('is the milk expired?')).reply; check('"is the milk expired?" is about the milk', /^Milk was best by yesterday/.test(r) && !/Use/.test(r), r);
  r = (await h.chat('when does the bread expire?')).reply; check('"when does the bread expire?" is its date', /^Bread is best by tomorrow/.test(r), r);
  const c = await home(); await c.add([{ name: 'Chicken Breast', category: 'Meat', expiry: '2026-12-10' }, { name: 'Rice', quantity: 1, unit: 'kg' }, { name: 'Spinach', category: 'Produce', expiry: '2026-12-26' }]);
  const m = JSON.stringify(await c.api('/api/meals', {})); check('dinner by code leaves out chicken 13 days past its date, and keeps the spinach', !/Chicken/.test(m) && /Spinach/.test(m), m);
}

// ---- 8. the right thing, in the right amount ----
{
  let h = await home(); await h.add([{ name: 'Peanut Butter', quantity: 2 }, { name: 'Green Beans', category: 'Produce' }, { name: 'Oat Milk', unit: 'L', category: 'Dairy' }]);
  await h.chat('bought butter'); check('"bought butter" is not peanut butter', (await h.item('Peanut Butter')).qty === 2 && (await h.item('Butter') || {}).qty === 1, await h.items());
  await h.chat('bought milk'); check('"bought milk" is not more oat milk', (await h.item('Oat Milk')).qty === 1 && (await h.item('Milk') || {}).qty === 1);
  h = await home(); await h.add([{ name: 'Peanut Butter', quantity: 2 }, { name: 'Oat Milk', unit: 'L', category: 'Dairy' }, { name: 'Greek Yogurt', category: 'Dairy' }]);
  let r = (await h.chat('do we have butter?')).reply; check('"do we have butter?" is not answered with peanut butter', /^Butter is not tracked/.test(r), r);
  await h.chat("we're out of butter"); check('"out of butter" does not use up the peanut butter', (await h.item('Peanut Butter')).qty === 2 && (await h.list()).join() === 'Butter', await h.list());
  r = (await h.chat('do we have milk?')).reply; check('opposite: the oat milk is still said, by its name', /1 L of oat milk/.test(r), r);
  await h.chat('finished the yogurt'); check('opposite: "yogurt" is still the Greek Yogurt', (await h.item('Greek Yogurt')).qty === 0);
  h = await home(); await h.add([{ name: 'Eggs', quantity: 12 }]);
  await h.chat('bought twenty eggs'); check('"twenty eggs" is twenty', (await h.item('Eggs')).qty === 32, await h.item('Eggs'));
  await h.chat('used 0 eggs'); await h.chat('bought 0 eggs'); check('"0 eggs" uses none and buys none', (await h.item('Eggs')).qty === 32);
  await h.chat('bought twenty four eggs'); check('a number half read changes nothing', (await h.item('Eggs')).qty === 32);
  await h.chat('used two eggs'); check('opposite: "two eggs" is two', (await h.item('Eggs')).qty === 30);
  for (const t of ['I have a cold', 'I have 2 kids', 'there are 3 people coming']) await h.chat(t);
  check('a cold, two kids and three people are not things at home', (await h.items()).length === 1, (await h.items()).map((i) => i.name));
  await h.chat('we have 3 mangoes'); check('opposite: "we have 3 mangoes" is', (await h.items()).some((i) => /mango/i.test(i.name) && i.qty === 3));
  r = (await h.chat('do we have eggs, milk and cheese?')).reply; check('three things asked with a comma are three things', /You have 30 eggs/.test(r) && /Milk is not tracked/.test(r) && !/Eggs milk/.test(r), r);
  r = (await h.chat("do we have eggs, I'm baking?")).reply; check('opposite: a remark after the comma is not a thing', /You have 30 eggs/.test(r) && !/baking/i.test(r), r);
  r = (await h.chat('do we have eggs, dragonfruit and milk?')).reply; check('a thing I do not know in the middle is not skipped in silence', /dragonfruit is not tracked/i.test(r) && /Milk is not tracked/.test(r), r);
  r = (await h.chat('what did we buy yesterday?')).reply; check('"yesterday" is not a thing to buy', !/purchase of yesterday/.test(r), r);
  r = (await h.chat('grab batteries')).reply; check('"grab batteries" goes on the list', (await h.list()).includes('Batteries') && !/Grab batteries is not/.test(r), r);
  check('"thanks" gets a thank-you', (await h.chat('thanks')).reply === 'Happy to help.');
}
for (const [name, stock, text, plan, item, want] of [
  ['200 g of rice kept in kg is 0.2 kg, not all of it', { name: 'Rice', quantity: 2, unit: 'kg' }, 'we went through 200 g of the rice at the weekend', act('use', 'Rice', 200, 'g'), 'Rice', 1.8],
  ['500 g on the scale is 0.5 kg, not 500 kg', { name: 'Rice', quantity: 2, unit: 'kg' }, 'I weighed it, there are about 500 grams of rice in the jar', act('set', 'Rice', 500, 'g'), 'Rice', 0.5],
  ['a cup of milk kept in litres is asked about, not guessed', { name: 'Milk', quantity: 2, unit: 'L' }, 'the kids drank 1 cup of milk each', act('use', 'Milk', 2, 'pcs'), 'Milk', 2],
  ['"egg" from the model is not the eggplant', { name: 'Eggplant', quantity: 3 }, 'cracked an egg into the pan', act('use', 'Egg', 1), 'Eggplant', 3],
  ['"butter" from the model is not the peanut butter', { name: 'Peanut Butter', quantity: 2 }, 'the butter got left out so I chucked it all', act('use', 'Butter', 0), 'Peanut Butter', 2],
  ['opposite: the same unit is taken as said', { name: 'Rice', quantity: 2, unit: 'kg' }, 'we went through half a kilo of the rice at the weekend', act('use', 'Rice', 0.5, 'kg'), 'Rice', 1.5],
  ['opposite: quantity 0 is still all of it', { name: 'Milk', quantity: 2, unit: 'L' }, 'the milk went sour so i tossed it', act('use', 'Milk', 0, 'L'), 'Milk', 0],
]) {
  const h = await home(null, [plan]); await h.add([stock]); const r = await h.chat(text), i = await h.item(item);
  check(name, i.qty === want, [r.reply, i.qty]);
  if (/asked about/.test(name)) check('...and the reply claims no change', /left it as it is/.test(r.reply) && !(r.changes || []).length, r.reply);
}
{
  const h = await home(null, [act('use', 'Chicken', 0)]); await h.add([{ name: 'Ground Chicken', category: 'Meat' }, { name: 'Chicken Thighs', category: 'Meat' }]);
  let r = await h.chat('used the chicken'); check('"used the chicken" with two kinds asks which, when a model read it', /Which one/.test(r.reply) && !(r.changes || []).length, r.reply);
  r = await h.chat('do we have chicken?'); check('"do we have chicken?" names both', /ground chicken/.test(r.reply) && /thigh/.test(r.reply), r.reply);
  const e = await home(); await e.add([{ name: 'Eggs', quantity: 2 }]); await e.chat('used 2 eggs'); r = await e.chat('used 2 eggs');
  check('using what is already out does not claim a change', /nothing changed/.test(r.reply) && !/took off/.test(r.reply), r.reply);
  const l = await home(); await l.chat('add eggplant to the list'); await l.chat('take egg off the list'); check('"take egg off the list" leaves the eggplant', (await l.list()).join() === 'Eggplant', await l.list());
  await l.chat('take eggplant off the list'); check('opposite: "take eggplant off the list" takes it', !(await l.list()).length);
}

// ---- 9. Undo puts back what the purchase changed, and nothing else ----
{
  const undo = (h, c) => h.api('/api/items/' + c.id, c.action === 'add' ? { qty: c.prevQty, by: -c.added, unit: c.unit, undo: true, prev: c.prev } : { qty: c.prevQty, by: c.prevQty - c.qty, unit: c.unit, takeBack: true }, 'PATCH');
  const start = async () => { const h = await home(); await h.add([{ name: 'Milk', quantity: 1, unit: 'L', category: 'Dairy', shelfLifeDays: 7, price: 3.5 }], { source: 'bill', bought: '2026-12-18', currency: 'USD' }); return h; };
  let h = await start(), r = await h.chat('bought milk'); await undo(h, r.changes[0]);
  let i = await h.item('Milk'), s = await h.api('/api/items');
  check('undo: the old carton has its old date back', i.qty === 1 && i.expiry === '2026-12-25' && i.bought === '2026-12-18', i);
  check('undo: last week\'s spending is still there', s.spend.total === 3.5, s.spend);
  const lines = [1, 2].map(() => ({ name: 'Milk', quantity: 1, unit: 'L', price: 2 }));
  r = await h.add(lines, { source: 'bill', bought: '2026-12-22' }); for (const c of r.changes) await undo(h, c); // in either order
  i = await h.item('Milk'); check('undo: the same thing on two lines goes back to where it began', i.qty === 1, i);
  check('undo: a receipt dated yesterday teaches no pace once undone', h.db.prepare("SELECT COUNT(*) n FROM purchases WHERE bought = '2026-12-22'").get().n === 0);
  await h.add([{ name: 'Bananas', quantity: 4 }]); r = await h.chat('bought 6 bananas'); await h.chat('ate 2 bananas'); await undo(h, r.changes[0]);
  check('undo: what was used since still counts (4 + 6 - 2 - 6)', (await h.item('Bananas')).qty === 2);
  r = await h.chat('ate 1 banana'); await undo(h, r.changes[0]); check('opposite: undoing a use gives it back', (await h.item('Bananas')).qty === 2);
}

// ---- 10. receipts ----
{
  const read = async (text, plan, profile) => (await home(profile || { allergies: ['Peanuts'] }, plan)).api('/api/scan/text', { text });
  const names = (r) => r.actions.map((a) => a.name).join();
  let r = await read('SHOP\nSALTED PEANUTS BAG 3.99\nMILK 3.49\nRICE 5KG BAG 12.99\nTOTAL 20.47');
  check('code: PEANUTS BAG is read, and flagged', r.actions.some((a) => /peanut|nuts/i.test(a.name) && /peanut/.test(a.warn)), r.actions);
  check('code: RICE 5KG BAG is 5 kg of rice', r.actions.some((a) => a.name === 'Rice' && a.quantity === 5 && a.unit === 'kg'), r.actions);
  r = await read('SHOP\nSALTED PEANUTS BAG 3.99\nMILK 3.49\nTOTAL 7.48', [act('add', 'Snack Mix', 1, 'pack', { price: 3.99 }), act('add', 'Milk', 1, 'L', { price: 3.49 })]);
  check('model: the printed PEANUTS BAG flags the item it was read as', /peanut/.test(r.actions[0].warn), r.actions);
  r = await read('SHOP\nMILK 3.49\nBAG FEE 0.10\nREUSABLE BAG 0.99\nTOTAL 4.58'); check('opposite: a bag fee and a carrier bag are not bought', names(r) === 'Milk' && !(r.unread || []).length, r);
  const VOID = 'WALMART\nMILK 3.48\nBREAD 2.00\nVOID BREAD 2.00-\nEGGS 4.00\nRETURN MILK -3.48\nBANANAS 1.00\nTOTAL 5.00';
  r = await read(VOID); check('code: voided bread and returned milk are not at home', names(r) === 'Eggs,Bananas', names(r));
  r = await read(VOID, [act('add', 'Milk', 1), act('add', 'Bread', 1), act('add', 'Eggs', 1), act('add', 'Bananas', 1)]); check('model: voided bread and returned milk are asked about, not added', names(r) === 'Eggs,Bananas' && (r.doubts || []).length === 2, r);
  r = await read('SHOP\nBREAD 2.00\nBREAD COUPON 0.50-\nEGGS 4.00\nTOTAL 5.50'); check('opposite: a coupon does not take the bread off', names(r) === 'Bread,Eggs', names(r));
  r = await read('KROGER\nBANANAS\n1.82 lb @ 0.59 /lb 1.07\nMILK 1GAL 3.49\nTOTAL 4.56'); check('code: a weight under the name is the amount', r.actions.some((a) => a.name === 'Bananas' && a.quantity === 1.82 && a.unit === 'lb'), r.actions);
  r = await read('TESCO\nBUTTER 250G 1.99\n3 @ 1.25 APPLES 3.75\nTOTAL 5.74', [act('add', 'Butter', 250, 'g', { price: 1.99 }), act('add', 'Apples', 3, 'pcs', { price: 3.75 })]); check('model: "3 @ 1.25 APPLES" is its own line', names(r) === 'Butter,Apples' && !(r.doubts || []).length, r);
}

// ---- 11. bad input changes nothing ----
{
  const h = await home(); await h.add([{ name: 'Bananas', quantity: 4 }]); const i = await h.item('Bananas');
  for (const b of ['null', { qty: null }, { qty: 'abc' }, { qty: '' }]) { const r = await h.api('/api/items/' + i.id, b, 'PATCH'); check('PATCH ' + JSON.stringify(b) + ' leaves the count', r.status === 200 && (await h.item('Bananas')).qty === 4, r); }
  const r = await h.api('/api/apply', { actions: [null, 1, { action: 'add', name: 'Milk' }] }); check('an empty action is skipped, the rest is saved', r.status === 200 && r.added === 1, r);
  await h.api('/api/items/' + i.id, { qty: 0 }, 'PATCH'); check('opposite: 0 is 0', (await h.item('Bananas')).qty === 0);
}

const bad = results.filter((r) => !r[0]);
bad.forEach((r) => console.log('FAIL ' + r[1] + '  ' + r[2]));
console.log('Break and fix: ' + (results.length - bad.length) + ' of ' + results.length);
process.exit(bad.length ? 1 : 0);
