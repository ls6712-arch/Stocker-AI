// Live misses, 16 Dec 2026: the six tasks the weekly live check (run 16, 14 Dec) failed, each pinned as a check in both directions.
// Runs the Worker's real code through evalCase, the same path the live check uses. The model is a stand-in that says what the
// real model said in run 16 (or a plausible variant), so what is tested is what code does with it.
//
//   node --no-warnings evals/live-fixes.mjs
import fs from 'fs';
import path from 'path';
import { loadAgent, ROOT } from './load.mjs';

const A = await loadAgent(['evalCase', 'caseFromReal', 'guessUse', 'allSaid', 'keepTip', 'shelfFill', 'keepBrands', 'peopleFed']);
const CASES = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/evals/cases.json'), 'utf8')).cases;
const byId = (id) => CASES.find((c) => c.id === id);
const DAY = '2026-12-16';
const results = [];
const ok = (name, pass, detail) => results.push([!!pass, name, pass ? '' : JSON.stringify(detail ?? '').slice(0, 400)]);

const act = (x) => ({ action: 'use', name: '', note: '', inferred: false, quantity: 1, quantityKnown: true, unit: 'pcs', area: 'Kitchen', category: 'Other', expiryDate: '', shelfLifeDays: 0, daysToFinish: 14, price: 0, warn: '', ...x });
// a stand-in model: every call gets the same answer; calls are counted
function model(answer) {
  const m = { calls: 0 };
  m.env = { TEXT_MODEL: 'large', SMALL_MODEL: 'small', DELEGATE: 'off', UPDATE_SHAPE: 'json', AI: { run: async () => { m.calls++; if (answer === null) throw new Error('the model was not expected to be called'); return { response: JSON.stringify(answer) }; } } };
  return m;
}
const run = async (c, answer) => { const m = model(answer); const r = await A.evalCase(m.env, c, DAY); return { ...r, calls: m.calls }; };

// ---- 1. "I cooked rice for two": a guess sized for two people, never the whole 2 kg bag ----
for (const [q, u, why] of [[2, 'kg', 'the whole bag'], [2, 'cups', 'cups'], [150, 'g', 'grams'], [0, 'kg', 'no amount']]) {
  const r = await run(byId('cook-sensible-amount'), { intent: 'update', actions: [act({ name: 'Jasmine Rice', inferred: true, quantity: q, unit: u })] });
  ok('rice for two, model said ' + q + ' ' + u + ' (' + why + '): the guess is a meal for two and asked first', r.pass, r);
}
ok('rice for two: two portions of rice is 0.15 kg', A.guessUse({ quantity: 0, unit: 'kg' }, { name: 'Jasmine Rice', qty: 2, unit: 'kg' }, 'I cooked rice for two', null) === 0.15);
ok('opposite: a believable amount from the model stands (0.3 kg for two)', A.guessUse({ quantity: 0.3, unit: 'kg' }, { name: 'Jasmine Rice', qty: 2, unit: 'kg' }, 'I cooked rice for two', null) === 0.3);
ok('rice for the family of four uses four portions', A.guessUse({ quantity: 0, unit: 'kg' }, { name: 'Basmati Rice', qty: 5, unit: 'kg' }, 'made rice for the family', { adults: 2, kids: 2 }) === 0.3);
ok('pasta for 4 is 360 g of a 500 g pack', A.guessUse({ quantity: 1, unit: 'pcs' }, { name: 'Spaghetti', qty: 500, unit: 'g' }, 'made pasta for 4', null) === 360);
ok('never more than there is', A.guessUse({ quantity: 0, unit: 'kg' }, { name: 'Rice', qty: 0.1, unit: 'kg' }, 'rice for six', null) === 0.1);
ok('opposite: a thing counted in pieces keeps the model\'s count (6 of 12 taco shells)', A.guessUse({ quantity: 6, unit: 'pcs' }, { name: 'Taco Shells', qty: 12, unit: 'pcs' }, 'made tacos', null) === 6);
ok('how many ate: "for two", "for 4 people", "for the two of us", "for myself"', A.peopleFed('rice for two', null) === 2 && A.peopleFed('dal for 4 people', null) === 4 && A.peopleFed('pasta for the two of us', null) === 2 && A.peopleFed('noodles for myself', null) === 1);
ok('opposite: no number of people said is null', A.peopleFed('I cooked rice', null) === null);

// ---- 2. "all the taco shells": used up, not guessed ----
const tacoHome = [{ name: 'Taco Shells', qty: 2, unit: 'pack' }, { name: 'Ground Beef', qty: 1, unit: 'lb' }, { name: 'Whole Milk', qty: 1, unit: 'L' }, { name: 'Basmati Rice', qty: 2, unit: 'kg' }, { name: 'Jasmine Rice', qty: 1, unit: 'kg' }];
const names = (t) => A.allSaid(t, tacoHome).map((r) => r.name);
ok('"all the taco shells" names the taco shells', names('Made tacos tonight with the ground beef and all the taco shells.').join() === 'Taco Shells');
ok('"the rest of the milk" names the milk', names('we finished the rest of the milk').join() === 'Whole Milk');
ok('opposite: "didn\'t use all the taco shells" names nothing', !names("didn't use all the taco shells").length);
ok('opposite: "almost all the taco shells" names nothing', !names('almost all the taco shells are gone').length);
ok('opposite: "all the kids loved it" names nothing', !names('all the kids loved it').length);
ok('opposite: "all the rice" with two rices at home names neither (Tote asks which)', !names('used all the rice').length);
ok('"all the basmati rice" names that one', names('used all the basmati rice').join() === 'Basmati Rice');
const real2 = A.caseFromReal({ id: 2, said: "Made tacos tonight with the ground beef and all the taco shells. We're out of milk. Put size 5 diapers and wipes on the list", expect: 'update', name: 'Taco Shells' });
ok('the real taco message is now a fair test: the made-up home has taco shells', real2.inventory.some((r) => r.name === 'Taco Shells'));
{
  const said = { intent: 'update', actions: [act({ name: 'Taco Shells', inferred: true, quantity: 1, unit: 'pack' }), act({ name: 'Ground Beef', quantity: 1, unit: 'lb' }), act({ name: 'Whole Milk', quantity: 0, unit: 'L' }), act({ action: 'list', name: 'Size 5 diapers', unit: 'pcs' }), act({ action: 'list', name: 'Wipes', unit: 'pcs' })] };
  const r = await run(real2, said);
  ok('the real taco message: the model guessed 1 pack, the taco shells are all used up at once', r.pass && /use 0 pack Taco Shells/.test(r.did) && !/asks: use [\d.]+ pack Taco Shells/.test(r.did), r);
  const dropped = { intent: 'update', actions: said.actions.filter((a) => a.name !== 'Taco Shells') };
  const r2 = await run(real2, dropped);
  ok('the real taco message: even when the model leaves the taco shells out, they are used up', r2.pass && /use 0 pack Taco Shells/.test(r2.did), r2);
}

// ---- 3. "any tips to keep cilantro fresh longer?": a tip from code, for free ----
{
  const r = await run(byId('lean-tip'), null);
  ok('cilantro tip: answered by code with a real tip, no model call', r.pass && r.calls === 0, r);
}
for (const t of ['how do i store bananas', 'how to keep spinach from wilting', 'best way to store ginger?', 'how can i keep curry leaves fresh'])
  ok('a keeping tip for "' + t + '"', /^My tip: /.test(A.keepTip(t) || ''), A.keepTip(t));
for (const t of ['should i keep milk on my list', 'how long will the milk keep for?', 'is the yogurt still good if i keep it out', 'how do i keep track of eggs', 'what is on my list', 'keep the bread', 'how do I store my receipts'])
  ok('opposite: no keeping tip for "' + t + '"', A.keepTip(t) === null, A.keepTip(t));

// ---- 4. a fridge photo: eggs the camera saw but the model dropped still go in, amount left open ----
{
  const r = await run(byId('photo-fridge'), { intent: 'update', actions: [act({ action: 'add', name: 'Milk', quantity: 1 }), act({ action: 'add', name: 'Butter', quantity: 2 }), act({ action: 'add', name: 'Strawberries', quantity: 1, quantityKnown: false })] });
  ok('fridge photo: eggs dropped by the model go in as one, amount open', r.pass && /add 1 pcs Eggs/.test(r.did), r);
}
{
  const out = A.shelfFill([], 'something wrapped in foil | unsure | none\njar of sauce | 1 | none\nleftovers | unsure | none', null);
  ok('opposite: a thing the camera could not name ("something wrapped in foil", "leftovers") is never added', out.length === 0, out);
  const twice = A.shelfFill([{ action: 'add', name: 'Eggs', quantity: 6 }], 'eggs | 6 | none', null);
  ok('opposite: a thing the model already read is not added twice', twice.length === 1, twice);
  const counted = A.shelfFill([], 'butter | 2 | none', null);
  ok('a counted thing keeps the count and is sure', counted.length === 1 && counted[0].quantity === 2 && counted[0].sure === true, counted);
}

// ---- 5. a receipt: the brand on the line is kept ----
{
  const said = { intent: 'update', actions: [act({ action: 'add', name: 'Toothpaste', area: 'Bathroom', category: 'Other' }), act({ action: 'add', name: 'Laundry detergent', unit: 'pack', area: 'Cleaning' }), act({ action: 'add', name: 'Diapers', unit: 'pack', area: 'Kids' }), act({ action: 'add', name: 'Cat food', unit: 'pack', area: 'Pets' }), act({ action: 'add', name: 'Advil', quantity: 100, area: 'Health' })] };
  const r = await run(byId('receipt-whole-home'), said);
  ok('Target receipt: "TIDE PODS" stays Tide Pods in Cleaning', r.pass && /Tide Pods/.test(r.did), r);
}
ok('opposite: two detergent brands on one receipt: the plain name stays (no guessing which)', A.keepBrands([{ action: 'add', name: 'Laundry detergent' }], 'TIDE PODS 42CT 13.99\nGAIN FLINGS 12.99')[0].name === 'Laundry detergent');
ok('opposite: a name already on the receipt is left alone', A.keepBrands([{ action: 'add', name: 'Whole Milk' }], 'WHOLE MILK 3.99')[0].name === 'Whole Milk');

// ---- 6. "take everything off my list except cheese": a fair test now has a list ----
{
  const real1 = A.caseFromReal({ id: 1, said: 'take everything off my shopping list except cheese', expect: 'list', name: null });
  ok('the real list message is now a fair test: the made-up list has cheese and other things', real1.list && real1.list.includes('Cheese') && real1.list.length >= 3, real1);
  const r = await run(real1, null);
  ok('take everything off my list except cheese: done by code, cheese stays, the rest goes', r.pass && /unlist/.test(r.did) && !/unlist [\d.]+ \w+ Cheese/.test(r.did) && r.calls === 0, r);
  const plain = A.caseFromReal({ id: 9, said: 'put eggs on the list', expect: 'list', name: 'Eggs' });
  ok('opposite: a real "put it on the list" test keeps an empty list and asks for a list action', !plain.list && plain.checks[0].has.action === 'list', plain);
}

// ---- 22 Dec: the misses of live runs 21 and 22 ----
{
  const milk = { action: 'add', name: 'Milk', quantity: 1, unit: 'L', category: 'Dairy' };
  const said = (turns, checks, more = {}) => ({ kind: 'chat', inventory: [{ name: 'Whole Milk', qty: 1, unit: 'L', category: 'Dairy' }, { name: 'Eggs', qty: 12, unit: 'pcs', category: 'Dairy' }], turns, checks, ...more });
  let r = await run(byId('cap-followup-amount'), { intent: 'update', actions: [act(milk)] });
  ok('"I bought a carton of milk", "actually I bought two": two in all, and the follow-up needs no model', r.pass && r.calls === 1, r);
  r = await run(said(['bought a jar of salsa', 'make that three'], [{ stateQty: ['salsa', 3, 3] }]), null);
  ok('"make that three" after one is three', r.pass, r);
  r = await run(said(['I bought 3 lemons', 'actually I bought two'], [{ stateQty: ['lemon', 3, 3] }]), { intent: 'other', actions: [] });
  ok('opposite: after "3 lemons", "actually two" is not added on top', r.pass && r.calls > 0, r);
  r = await run(said(['I bought milk and bread', 'actually I bought two'], [{ stateQty: ['bread', 1, 1] }]), { intent: 'other', actions: [] });
  ok('opposite: after two things, which one is not guessed', r.pass, r);
  r = await run(said(['add eggs to the list', 'actually I bought two'], [{ stateQty: ['egg', 12, 12] }]), { intent: 'other', actions: [] });
  ok('opposite: after a list change nothing is added by this rule', r.pass, r);
  // the model turned 1.82 lb into 0.82 kg: the print wins, in the live test as in the app
  r = await run(byId('receipt-kroger-weighed'), { actions: [act({ action: 'add', name: 'Red Onion', quantity: 0.82, unit: 'kg' }), act({ action: 'add', name: 'Bananas', quantity: 1.09, unit: 'kg' }), act({ ...milk, quantity: 1.9 }), act({ action: 'add', name: 'Greek Yogurt', quantity: 32, unit: 'oz' })] });
  ok('a weight printed under the name is the amount', r.pass, r);
}

for (const [pass, name, detail] of results) console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? '\n     ' + detail : ''));
const passed = results.filter((r) => r[0]).length;
console.log('\nLive fixes: ' + passed + ' of ' + results.length + ' checks pass');
if (passed !== results.length) process.exit(1);
