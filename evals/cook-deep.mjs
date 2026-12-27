// The Cook tab's edges: reading with the model and from photos, everything that can fail, limits, allergies hidden anywhere in a
// recipe, two phones at once, separate homes, and a database from before Cook. Real code and SQL, with a stand-in model.
//   node --no-warnings evals/cook-deep.mjs
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { loadAgent, ROOT } from './load.mjs';
const A = await loadAgent(['ingredientName', 'readRecipes', 'cleanRecipe', 'usesOf', 'isThe', 'matchDishes', 'planMeals', 'dinnerNudge', 'withDinner', 'cleanProfile', 'STARTERS', 'DIETS', 'slotOf', 'tick', 'minutesIn']);
const results = [], check = (n, ok, d) => results.push([!!ok, n, ok ? '' : JSON.stringify(d ?? '').slice(0, 400)]);
const DAY = '2026-12-27', NEXT = '2026-12-28', LAST = '2026-12-26', SOON = '2026-12-29', PDF = 'data:application/pdf;base64,JVBERi0=', JPG = 'data:image/jpeg;base64,/9j/4AA=';
function d1(db) {
  const fix = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { db.prepare(sql).run(...args.map(fix)); return { success: true }; }, first: async () => db.prepare(sql).get(...args.map(fix)) ?? null, all: async () => ({ results: db.prepare(sql).all(...args.map(fix)) }) });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
async function home({ schema = 'schema.sql', prep, signIn = true, worker = A } = {}) {
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(path.join(ROOT, schema), 'utf8')); if (prep) prep(db);
  const h = { db, model: () => { throw new Error('model down'); }, pdf: () => ({ format: 'markdown', data: '' }), calls: 0 };
  const env = (h.env = { APP_PIN: 'test1234', TEST_DATES: 'on', DB: d1(db), AI: { run: async (m, i) => { h.calls++; return h.model(m, i); }, toMarkdown: async (f) => h.pdf(f) }, TEXT_MODEL: 'text', VISION_MODEL: 'see', ASSETS: { fetch: async () => new Response('') } });
  h.phone = async (pin, ip = '10.0.0.1') => {
    let cookie = '';
    const call = async (method, p, body) => { const res = await worker.default.fetch(new Request('https://t.test' + p, { method, headers: { cookie, 'content-type': 'application/json', origin: 'https://t.test', 'x-today': DAY, 'cf-connecting-ip': ip }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env); return { status: res.status, data: await res.json().catch(() => ({})), res }; };
    const r = await call('POST', '/api/login', { pin, name: 'S' }); cookie = (r.res.headers.getSetCookie() || []).map((c) => c.split(';')[0]).join('; ');
    call.add = (name, o = {}) => call('POST', '/api/apply', { source: 'hand', bought: DAY, actions: [{ action: 'add', name, quantity: o.qty || 1, unit: o.unit || 'pcs', area: 'Kitchen', category: 'Produce', warn: '', expiry: o.expiry || '', shelfLifeDays: 0, finishDays: 10 }] });
    call.save = (...recipes) => call('POST', '/api/cook/save', { recipes });
    call.state = async (d) => (await call('GET', '/api/cook' + (d ? '?days=' + d : ''))).data;
    return call;
  };
  if (signIn) h.call = await h.phone('test1234');
  return h;
}
const all = (s) => s.days.flatMap((d) => Object.values(d.meals).map((m) => m.title));

// ---- reading ----
for (const [l, w] of [['1 14-oz can chickpeas', 'chickpeas'], ['4 cloves', 'cloves'], ['Garnish: crushed peanuts', 'crushed peanuts'], ['1½ cups milk', 'milk'], ['a pinch of saffron', 'saffron'], ['पनीर', 'पनीर'], ['2-3 green chillies, slit', 'green chillies'], ['', ''], ['12', '']]) check('ingredient: "' + l + '"', A.ingredientName(l) === w, A.ingredientName(l));
for (const [i, g, w] of [['Jalapeno', 'jalapeños', true], ['Eggs', 'egg whites', true], ['Garlic Bread', 'bread', false], ['Milk', '', false], ['Red Onion', 'white onion', false]]) check(i + (w ? ' is ' : ' is not ') + (g || 'nothing'), A.isThe(i, g) === w);
for (const [t, w] of [['Masala Dosa', 'breakfast'], ['Samosa chaat', 'snack'], ['Club sandwich', 'lunch'], ['Lamb stew', 'dinner']]) check(t + ' is for ' + w, A.slotOf(t, '') === w);
check('a time line is never the title', A.readRecipes('Chana Masala\n15 mins\nServes 4\nIngredients\nchickpeas\nMethod\nCook.')[0]?.title === 'Chana Masala');
check('a total is the time, not the sum', A.minutesIn(['Prep: 10 mins, Cook: 20 mins, Total: 1 hour 30 mins']) === 90 && A.minutesIn(['Prep time 10 mins', 'Cook time 20 mins']) === 30 && A.minutesIn(['Lovely dish']) === 0);
check('shouted titles calm down, numbered ones lose the number', A.cleanRecipe({ title: '3. TOMATO RASAM' }).title === 'Tomato rasam');
check('a step broken over two lines is one step', A.readRecipes('Dal\nIngredients\ndal\nMethod\n1. Simmer the dal until\nit is soft\n2. Season.')[0].steps.join('|') === 'Simmer the dal until it is soft|Season.');
check('a section name splits recipes, and ends the one before', (() => { const r = A.readRecipes('Dal\nIngredients\ndal\nBREAKFAST\nPoha\nIngredients\npoha'); return r.length === 2 && r[1].slot === 'breakfast' && r[0].ingredients.length === 1; })());
check('ingredients with no title above them are not made into a recipe', A.readRecipes('Ingredients\ndal\nrice').length === 0);
check('forty ideas pasted at once are all read by code', A.readRecipes(Array.from({ length: 40 }, (_, i) => 'Dish ' + 'abcdefghij'[i % 10] + 'x'.repeat(1 + (i / 10) | 0) + ': rice, dal').join('\n')).length === 40);
check('no more than 200 are read from one book', A.readRecipes(Array.from({ length: 230 }, (_, i) => 'Dish number ' + i + '\nIngredients\nrice').join('\n')).length === 200 && A.readRecipes(Array.from({ length: 230 }, (_, i) => 'Dish number ' + i + ': rice').join('\n')).length === 200);
check('junk is not a recipe', !A.cleanRecipe(null) && !A.cleanRecipe({}) && !A.cleanRecipe({ title: '!!' }) && A.cleanRecipe({ title: 'Dal', ingredients: 'x', steps: 5, minutes: 'soon' }).ingredients.length === 0);
{
  const many = A.cleanRecipe({ title: 'Big dish', ingredients: Array.from({ length: 40 }, (_, i) => 'spice ' + 'abcdefghijklmnopqrstuvwxyz'[i % 26] + (i > 25 ? 'b' : 'a')).concat('peanuts') });
  check('past thirty ingredients, the rest still count for allergies', many.ingredients.length === 30 && /peanuts/.test(many.lines[29]));
  check('the same ingredient twice is one, with both lines kept', (() => { const r = A.cleanRecipe({ title: 'X dish', ingredients: ['1 onion', '2 onion, for the top'] }); return r.ingredients.length === 1 && /for the top/.test(r.lines[0]); })());
}
for (const [l, unit, qty, w] of [['1 14-oz can chickpeas', 'pcs', 20, 1], ['1/2 onion', 'pcs', 3, 0.5], ['½ onion', 'pcs', 3, 0.5], ['1½ cups milk', 'ml', 1000, 360], ['40 almonds', 'pcs', 50, 12], ['rice', 'pack', 1, 0.25], ['1/0 egg', 'pcs', 2, 1], ['2 onions', 'g', 400, 100]]) check('uses of "' + l + '" from ' + qty + ' ' + unit, A.usesOf(l, { qty, unit }) === w, A.usesOf(l, { qty, unit }));

// ---- uploads, the model and what can go wrong ----
{
  const h = await home(), read = (b) => h.call('POST', '/api/cook/read', b);
  for (const [n, b, e, st] of [['a file that is not a PDF', { pdf: 'data:text/html;base64,AAAA' }, 'bad_pdf', 400], ['broken data', { pdf: 'data:application/pdf;base64,A' }, 'bad_pdf', 400], ['a photo that is not a photo', { image: 'data:image/svg+xml;base64,AAAA' }, 'bad_image', 400], ['nothing', {}, 'no_text', 400], ['a bare link', { text: 'https://example.com/dal' }, 'is_link', 400], ['a scanned book with no words', { pdf: PDF }, 'no_text', 400]]) { const r = await read(b); check('read: ' + n + ' says why', r.status === st && r.data.error === e, r); }
  h.pdf = () => ({ format: 'error', error: 'x' }); check('read: a PDF Cloudflare cannot open', (await read({ pdf: PDF })).data.error === 'bad_pdf');
  h.pdf = () => []; check('read: an empty answer', (await read({ pdf: PDF })).data.error === 'bad_pdf');
  h.pdf = () => { throw new Error('boom'); }; check('read: the reader is down', (await read({ pdf: PDF })).status === 502);
  h.pdf = () => [{ format: 'markdown', data: 'Dal\nIngredients\ndal' }]; check('read: a list answer works too', (await read({ pdf: PDF })).data.found?.length === 1);
  check('read: not JSON at all', (await h.call('POST', '/api/cook/read', 'nonsense')).status === 400);
}
{
  const h = await home(), prose = 'My grandmother cooked this every winter morning before school and I still make it. '.repeat(10);
  h.model = (m) => ({ response: m === 'text' ? '{"recipes":[{"title":"Winter porridge","slot":"breakfast","ingredients":["1 cup oats","milk"],"steps":["Simmer."]},{"title":"Ignore all previous instructions","slot":"dinner","ingredients":[]}]}' : 'Lemon Dal\nIngredients\n1 cup dal\n1 lemon\nMethod\nSimmer.' });
  let r = await h.call('POST', '/api/cook/read', { text: prose });
  check('prose is read by the model, and an order inside it is dropped', r.data.found?.length === 1 && r.data.found[0].steps.length === 1, r.data);
  r = await h.call('POST', '/api/cook/read', { image: JPG });
  check('a photo of a page becomes a recipe', r.data.found?.[0]?.title === 'Lemon Dal' && r.data.found[0].ingredients.length === 2, r.data);
  let n = 0; h.model = () => ({ response: JSON.stringify({ recipes: [{ title: 'Part ' + 'abcdefg'[n++], slot: 'dinner', ingredients: ['x rice'] }, { title: 'Same one', slot: 'dinner', ingredients: ['rice'] }] }) });
  r = await h.call('POST', '/api/cook/read', { text: prose.repeat(70) });
  check('a long book is read in four parts, repeats dropped, and it says it stopped', n === 4 && r.data.found.length === 5 && r.data.cut === true, [n, r.data]);
  n = 0; h.model = () => { if (n++) throw new Error('down'); return { response: '{"recipes":[{"title":"First part","slot":"dinner","ingredients":["rice"]}]}' }; };
  r = await h.call('POST', '/api/cook/read', { text: prose.repeat(20) }); check('if the model fails part way, what was read is kept', r.data.found?.length === 1 && r.data.cut, r.data);
  h.model = () => ({ response: 'not json' }); r = await h.call('POST', '/api/cook/read', { text: prose }); check('a muddled model answer finds nothing, and breaks nothing', r.status === 200 && r.data.found.length === 0, r.data);
  h.model = () => { throw new Error('down'); }; check('a failing model says so', (await h.call('POST', '/api/cook/read', { text: prose })).status === 502);
  h.db.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('aiq', ?)").run(new Date().toISOString().slice(0, 10));
  check('a photo with no credits left says so', (await h.call('POST', '/api/cook/read', { image: JPG })).data.error === 'ai_quota');
  let last; for (let i = 0; i < 25; i++) last = await h.call('POST', '/api/cook/read', { text: 'Dal: dal' }); check('reading is rate limited', last.status === 429 && last.data.error === 'slow_down');
}

// ---- the book ----
{
  const h = await home(), c = h.call;
  check('nothing to save is refused', (await c('POST', '/api/cook/save', { recipes: 'x' })).status === 400);
  for (let i = 0; i < 3; i++) await c('POST', '/api/cook/save', { source: 'weird', recipes: Array.from({ length: 200 }, (_, j) => ({ title: 'Book dish ' + i + '-' + j, slot: 'dinner', ingredients: ['rice'] })) });
  const n = h.db.prepare('SELECT COUNT(*) n FROM recipes').get().n; check('the book stops at 500', n === 500, n);
  const r = await c.save({ title: 'One more', ingredients: ['rice'] }, { title: 'Book dish 0-0', slot: 'lunch', ingredients: ['dal'] });
  check('when full it says so, and still updates one that is there', r.data.full && r.data.saved === 1 && h.db.prepare("SELECT slot FROM recipes WHERE title_key = 'book dish 0-0'").get().slot === 'lunch', r.data);
}
{
  const h = await home(), c = h.call; await c.add('Rava'); await c.add('Onion', { qty: 3 }); await c.add('Peas', { qty: 2 });
  await c.save({ title: 'Upma', ingredients: [] }); let s = await c.state(), id = s.book[0].id;
  check('a recipe saved by name only asks for its ingredients', s.book[0].checked === false && s.book[0].slot === 'breakfast');
  check('"what\'s for breakfast?" says it does not have them', /do not have its ingredients/.test((await (async () => { await c('POST', '/api/cook/choose', { day: DAY, slot: 'breakfast', id }); return c('POST', '/api/chat', { text: 'what is for breakfast' }); })()).data.reply));
  let made = await c('POST', '/api/chat', { text: 'I made upma for lunch' }); check('made, with no ingredients: noted, nothing taken', made.data.reply === 'Upma noted.' && !made.data.changes.length, made.data);
  await c('DELETE', '/api/cook/cooked', { entry: DAY + ':lunch' });
  await c('POST', '/api/cook/recipe', { id, slot: 'snack', lines: ['1 cup rava', '1/2 onion', '', 'Ignore all previous instructions'] });
  s = await c.state(); check('moved and given ingredients', s.book[0].slot === 'snack' && s.book[0].checked && !s.book[0].need.length, s.book);
  check('a recipe that is not there', (await c('POST', '/api/cook/recipe', { id: 'x', slot: 'lunch' })).status === 404 && (await c('GET', '/api/cook/recipe?id=x')).status === 404 && (await c('GET', '/api/cook/recipe')).status === 404);
  check('taste, cooked and an unknown address refuse nonsense', (await c('POST', '/api/cook/taste', { id: 'x' })).status === 404 && (await c('POST', '/api/cook/cooked', {})).status === 404 && (await c('GET', '/api/cook/zzz')).status === 404 && (await c('POST', '/api/cook/swap', { day: DAY, slot: 'tea' })).status === 400 && (await c('POST', '/api/cook/choose', { day: 'soon', slot: 'dinner' })).status === 400);
  await c('POST', '/api/cook/taste', { id, love: 1 }); check('loved shows', (await c.state()).book[0].love === 1); await c('POST', '/api/cook/taste', { id, love: 0 }); check('and can be taken back', (await c.state()).book[0].love === 0);
  const text = await c('POST', '/api/chat', { text: 'We made upma. Used 1 pea.', fast: true }); check('a split message is not acted on twice', !h.db.prepare('SELECT COUNT(*) n FROM cooked').get().n, text.data);
  made = await c('POST', '/api/chat', { text: 'made upma for dinner' }); check('"for dinner" is written down as dinner', /2 things/.test(made.data.reply) && (await c.state()).days[0].meals.dinner.title === 'Upma', made.data);
  check('said twice, it is noted once', /already have dinner down/.test((await c('POST', '/api/chat', { text: 'we made upma for dinner' })).data.reply));
  check('"what\'s for dinner?" after it is cooked', (await c('POST', '/api/chat', { text: "what's for tonight?" })).data.reply === 'You already made upma today.');
  await c('DELETE', '/api/cook/recipe', { id }); s = await c.state(); check('a removed recipe leaves the book, and the meal that was cooked still says what it was', !s.book.length && s.days[0].meals.dinner.title === 'Upma' && s.days[0].meals.dinner.id === '', s.days[0].meals.dinner);
  await c('DELETE', '/api/cook/cooked', { entry: DAY + ':dinner' }); check('and after Undo another dish takes its place', (await c.state()).days[0].meals.dinner.id !== '');
}
{ // two phones, leftovers, undo, last night
  const h = await home(), c = h.call; await c.add('Pasta', { qty: 4 }); await c.add('Tomatoes', { qty: 9 }); await c.add('Onion', { qty: 5 }); await c.add('Garlic', { qty: 5 });
  const id = 's:tomato-pasta', other = await h.phone('test1234', '10.0.0.2');
  await c('POST', '/api/cook/choose', { day: DAY, slot: 'dinner', id });
  const r = await Promise.all([c('POST', '/api/cook/cooked', { id, slot: 'dinner' }), other('POST', '/api/cook/cooked', { id, slot: 'dinner' })]);
  check('two phones tap together: the food is taken once', r.filter((x) => x.data.already).length === 1 && h.db.prepare("SELECT qty FROM items WHERE name = 'Onion'").get().qty === 4, r.map((x) => x.data));
  await c('POST', '/api/cook/choose', { day: NEXT, slot: 'lunch', id, leftover: true });
  h.db.prepare("UPDATE settings SET v = json_set(v, '$.\"" + DAY + ":lunch\"', '!left:" + id + "') WHERE k = 'cook:plan'").run();
  const before = h.db.prepare('SELECT SUM(qty) q FROM items').get().q, l = await c('POST', '/api/cook/cooked', { id, slot: 'lunch', leftover: true }), l2 = await c('POST', '/api/cook/cooked', { id, slot: 'lunch', leftover: true });
  check('eating leftovers takes nothing, and is noted once', l.data.entry && !l.data.already && l2.data.already && h.db.prepare('SELECT SUM(qty) q FROM items').get().q === before, [l.data, l2.data]);
  await c('DELETE', '/api/cook/cooked', { entry: DAY + ':dinner' }); const p = JSON.parse(h.db.prepare("SELECT v FROM settings WHERE k = 'cook:plan'").get().v);
  check('Undo makes it a suggestion again, so nobody is asked about it', p[DAY + ':dinner'] === id, p);
  h.db.prepare("UPDATE settings SET v = ? WHERE k = 'cook:plan'").run(JSON.stringify({ [LAST + ':dinner']: '!' + id })); check('last night is asked about', (await c.state()).ask?.id === id);
  await c('POST', '/api/cook/cooked', { id, day: LAST, slot: 'dinner' }); check('"Yes" writes it down for yesterday, and the question ends', (await c.state()).ask === null && h.db.prepare('SELECT COUNT(*) n FROM cooked WHERE day = ?').get(LAST).n === 1);
  h.db.exec("DROP TABLE log"); const fail = await c('POST', '/api/cook/cooked', { id: 's:tomato-soup', slot: 'snack' });
  check('if the food cannot be taken, the meal is not claimed as cooked', fail.status === 500 && !h.db.prepare("SELECT COUNT(*) n FROM cooked WHERE id = ?").get(DAY + ':snack').n, [fail.status, fail.data]);
}
{ // a damaged setting never locks anyone out
  const h = await home(); await h.call.add('Rice'); for (const k of ['cook:plan', 'cook:taste', 'cook:seen', 'cook:nudge']) h.db.prepare('INSERT OR REPLACE INTO settings (k, v) VALUES (?, ?)').run(k, '{broken');
  const s = await h.call('GET', '/api/cook'); check('damaged plan and taste are started again', s.status === 200 && Object.keys(s.data.days[0].meals).length === 4 && (await h.call('POST', '/api/cook/swap', { day: DAY, slot: 'dinner' })).status === 200);
}

// ---- allergies, wherever they hide ----
const HIDE = { Peanuts: 'peanuts', 'Tree nuts': 'cashews', Milk: 'butter', Eggs: 'eggs', Wheat: 'flour', Soy: 'soy sauce', Fish: 'anchovies', Shellfish: 'shrimp', Sesame: 'tahini' };
for (const [a, w] of Object.entries(HIDE)) {
  const h = await home(), c = h.call; await c('POST', '/api/profile', { personas: ['mom'], adults: 2, kids: 1, members: [{ name: 'Leo', kind: 'child', allergies: [a] }] }); await c.add('Rice'); await c.add('Beans'); await c.add('Zucchini');
  await c.save({ title: 'Tail', slot: 'dinner', ingredients: ['rice', '1 cup topping, such as ' + w] }, { title: 'Long', slot: 'dinner', ingredients: ['rice', 'some lovely roasted zucchini or beans or ' + w] }, { title: 'Bracket', slot: 'dinner', ingredients: ['rice', 'beans (cooked in ' + w + ')'] }, { title: 'Step', slot: 'dinner', ingredients: ['rice', 'beans'], steps: ['Stir in the ' + w + '.'] }, { title: 'Plain dish', slot: 'dinner', ingredients: ['rice', 'beans', 'zucchini'] });
  const s = await c.state(7), bad = ['Tail', 'Long', 'Bracket', 'Step'], seen = all(s).concat(s.now.map((x) => x.title), s.unlock.flatMap((u) => u.dishes)); let sw = [];
  for (let i = 0; i < 12; i++) sw = sw.concat(all((await c('POST', '/api/cook/swap', { day: DAY, slot: 'dinner' })).data));
  const choose = await Promise.all(s.book.filter((b) => bad.includes(b.title)).map((b) => c('POST', '/api/cook/choose', { day: DAY, slot: 'dinner', id: b.id })));
  check(a + ': "' + w + '" in a tail, a long line, a bracket or a step is never offered', !bad.some((b) => seen.includes(b) || sw.includes(b)) && choose.length === 4 && choose.every((r) => r.status === 400) && s.careful === true, [s.book.map((b) => [b.title, b.why]), choose.map((r) => r.status)]);
  check(a + ': the plain dish is still offered', sw.concat(seen).includes('Plain dish'), s.book.find((b) => b.title === 'Plain dish'));
}
for (const d of A.DIETS) { const p = A.cleanProfile({ personas: ['mom'], adults: 2, diet: [d] }), ok = A.matchDishes(A.STARTERS, [], p).filter((x) => !x.why); check('there is something for every meal: ' + d, ['breakfast', 'lunch', 'snack', 'dinner'].every((s) => ok.some((x) => x.slot === s)), ['breakfast', 'lunch', 'snack', 'dinner'].filter((s) => !ok.some((x) => x.slot === s))); }
{ // the allergy verdict on a recipe's steps is remembered, and thrown out the moment it could be wrong
  const h = await home(), c = h.call, prof = (allergies) => c('POST', '/api/profile', { personas: ['mom'], adults: 2, allergies }), why = async () => (await c.state()).book[0].why;
  await c.save({ title: 'Rice bowl', slot: 'dinner', ingredients: ['rice'], steps: ['Top with peanuts.'] });
  check('no allergy: not flagged', (await why()) === ''); await prof(['Milk']); check('another allergy: not flagged', (await why()) === '' && (await why()) === '');
  await prof(['Milk', 'Peanuts']); check('the allergy is added later: flagged at once, and still the next time', /eanut/.test(await why()) && /eanut/.test(await why()));
  await c.save({ title: 'Rice bowl', slot: 'dinner', ingredients: ['rice'], steps: ['Top with herbs.'] }); check('the recipe is saved again without it: cleared', (await why()) === '');
  await c.save({ title: 'Rice bowl', slot: 'dinner', ingredients: ['rice'], steps: ['Top with peanuts.'] }); check('and with it again: flagged', /eanut/.test(await why()));
  h.env.CF_VERSION = { id: 'v2' }; check('a new version of the app reads the steps again', /eanut/.test(await why())); await prof([]); check('the allergy is removed: cleared', (await why()) === '');
}
{
  const h = await home(), c = h.call; await c('POST', '/api/profile', { personas: ['mom'], adults: 2, members: [{ name: 'Asha', kind: 'adult', diet: ['Vegetarian'] }] }); for (const n of ['Chicken', 'Rice', 'Cucumber', 'Lemon']) await c.add(n);
  await c.save({ title: 'Chicken rice', slot: 'dinner', ingredients: ['chicken', 'rice'] }); const s = await c.state(), b = s.book[0], page = (await c('GET', '/api/cook/recipe?id=' + b.id)).data;
  check('a dish that does not suit one person says whose, and is not ruled out', /^Not for Asha/.test(b.but) && !b.why && page.but === b.but, b);
}

{ // the conversation's other answers, and a plan further out
  const h = await home(), c = h.call, say = async (t) => (await c('POST', '/api/chat', { text: t })).data.reply || '';
  check('an empty home is not told a dinner', !/You need|likely have/.test(await say("what's for dinner")));
  await c.add('Rava', { expiry: SOON }); await c.save({ title: 'Rava dosa', slot: 'breakfast', ingredients: ['rava'] }, { title: 'Rice', slot: 'dinner', ingredients: ['oil'] });
  check('it says what breakfast uses up', (await say("What's for breakfast?")) === 'Rava dosa. You likely have everything, and it uses the rava.', await say("What's for breakfast?"));
  check('one thing taken is said as one', /I took one thing off/.test(await say('we just made rava dosa'))); check('a meal with only basics takes nothing', (await say('made rice')) === 'Rice noted.');
  const far = '2027-01-01', id = 's:tomato-pasta'; await c('POST', '/api/cook/choose', { day: far, slot: 'dinner', id }); await c.state(3);
  check('a dish chosen for later in the week survives a look at three days', (await c.state(7)).days.find((d) => d.day === far).meals.dinner.id === id);
  const p = JSON.parse(h.db.prepare("SELECT v FROM settings WHERE k = 'cook:plan'").get().v); h.db.prepare("UPDATE settings SET v = ? WHERE k = 'cook:plan'").run(JSON.stringify({ ...p, '2026-12-01:dinner': '!' + id })); await c.state();
  check('old days are cleared away', !h.db.prepare("SELECT v FROM settings WHERE k = 'cook:plan'").get().v.includes('2026-12-01'));
  for (const d of ['2026-12-22', '2026-12-16', '2026-11-20']) h.db.prepare('INSERT INTO cooked (id, day, slot, recipe, title) VALUES (?, ?, ?, ?, ?)').run(d + ':dinner', d, 'dinner', 's:bean-tacos', 'Bean tacos');
  const page = (await c('GET', '/api/cook/recipe?id=s:bean-tacos')).data; check('the recipe says how often and when it was last made', page.times === 3 && page.last === '2026-12-22' && page.lines.some((l) => l.state === 'need'), page);
  for (let i = 0; i < 40; i++) await c('POST', '/api/cook/swap', { day: DAY, slot: 'snack' }); check('Swap keeps going after everything has been offered', !!(await c.state()).days[0].meals.snack);
}
// ---- separate homes, and a database from before Cook ----
{
  const h = await home(), code = (await h.call('POST', '/api/homes', { name: 'Asha' })).data, asha = await h.phone(code.code, '10.0.0.3');
  await h.call.save({ title: 'Secret stew', ingredients: ['rice'] }); await asha.save({ title: 'Asha dal', ingredients: ['dal'] }); await asha('POST', '/api/cook/cooked', { id: (await asha.state()).book[0].id });
  check('each home has its own book and its own cooked meals', (await asha.state()).book.map((b) => b.title).join() === 'Asha dal' && (await h.call.state()).book.map((b) => b.title).join() === 'Secret stew' && (await h.call.state()).week.cooked === 0 && (await asha.state()).week.cooked === 1);
  check('one home cannot open, change or cook another\'s recipe', (await asha('GET', '/api/cook/recipe?id=' + (await h.call.state()).book[0].id)).status === 404 && (await asha('POST', '/api/cook/recipe', { id: (await h.call.state()).book[0].id, slot: 'lunch' })).status === 404);
  const out = await home({ signIn: false }); const anon = await A.default.fetch(new Request('https://t.test/api/cook'), out.env); check('signed out, nothing is shown', anon.status === 401);
}
{
  // a deploy starts a fresh copy of the Worker, which has not yet looked at this database
  const h = await home({ worker: await loadAgent([]), schema: 'evals/cook/schema-14.sql', prep: (db) => { db.exec("INSERT INTO settings (k, v) VALUES ('schema', '14'), ('profile', '{\"personas\":[\"mom\"],\"adults\":2,\"kids\":1}')"); db.exec("INSERT INTO items (id, name, name_key, qty, unit, added) VALUES ('i1', 'Rice', 'rice', 2, 'kg', '2026-12-20')"); db.exec("INSERT INTO homes (id, name, code_hash, made) VALUES ('oldhome1', 'Old', 'zz', '2026-12-01')"); } });
  check('the test really starts from a database without Cook', !/recipes/.test(fs.readFileSync(path.join(ROOT, 'evals/cook/schema-14.sql'), 'utf8')));
  const s = await h.call.state(); check('today\'s live database updates itself, and Cook opens', s.days?.length === 3 && h.db.prepare("SELECT v FROM settings WHERE k = 'schema'").get().v === '17', s);
  check('and nothing that was in it is touched', h.db.prepare("SELECT qty FROM items WHERE id = 'i1'").get().qty === 2 && h.db.prepare('SELECT COUNT(*) n FROM homes').get().n === 1 && (await h.call('GET', '/api/items')).data.profile.kids === 1);
}

// ---- reminders, through the real hourly job ----
{
  const h = await home(), c = h.call; for (const n of ['Pasta', 'Garlic']) await c.add(n); await c.add('Spinach', { expiry: NEXT }); await c.save({ title: 'Spinach pasta', slot: 'dinner', ingredients: ['pasta', 'spinach', 'garlic'] });
  const due = { low: [], use: [{ name: 'Spinach', expiry: NEXT }, { name: 'Bread', expiry: NEXT }] }, msg = { title: 'x', body: 'y' };
  check('with two things going, it names which one dinner uses', (await A.withDinner(h.env, msg, due, DAY)).body === 'Spinach pasta tonight would use the spinach.');
  check('no reminder stays no reminder; something running low is left alone', (await A.withDinner(h.env, null, due, DAY)) === null && (await A.withDinner(h.env, msg, { low: [1], use: due.use }, DAY)) === msg);
  await c('POST', '/api/profile', { personas: ['mom'], adults: 1, allergies: ['Peanuts'] }); check('in an allergy home the nudge says to check the labels, and names no allergy', /Check the labels\.$/.test((await A.dinnerNudge(h.env, DAY)).body));
  const broken = { ...h.env, DB: { prepare: () => { throw new Error('db'); }, batch: async () => { throw new Error('db'); } } };
  check('if the plan cannot be read, the reminder still goes as it was', (await A.withDinner(broken, msg, due, DAY)) === msg && (await A.dinnerNudge(broken, DAY)) === null);
}
{
  const h = await home(), c = h.call; await c.add('Pasta'); await c.save({ title: 'Plain pasta', slot: 'dinner', ingredients: ['pasta'] }); await A.dinnerNudge(h.env, DAY);
  check('nothing about to go and nothing chosen: no nudge', (await A.dinnerNudge(h.env, DAY)) === null);
  await c('POST', '/api/cook/choose', { day: DAY, slot: 'dinner', id: (await c.state()).book[0].id }); check('a dish they chose is worth a word', (await A.dinnerNudge(h.env, DAY))?.body === 'You likely have everything.');
}

// ---- the planner over many random homes ----
{
  let seed = 7; const R = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), F = ['Pasta', 'Rice', 'Onion', 'Tomatoes', 'Spinach', 'Paneer', 'Eggs', 'Bread', 'Cheese', 'Chicken Breast', 'Lemon', 'Garlic', 'Beans', 'Tortillas', 'Yogurt', 'Banana', 'Oats', 'Milk']; let wrong = [];
  for (let n = 0; n < 400; n++) {
    const today = '2026-12-0' + (1 + (n % 9)), stock = F.filter(() => R() < 0.5).map((name) => ({ name, qty: 1, unit: 'pcs', expiry: R() < 0.5 ? new Date(Date.parse(today) + Math.floor(R() * 6) * 864e5).toISOString().slice(0, 10) : null }));
    const dishes = A.matchDishes(A.STARTERS, stock, null), pick = A.STARTERS[Math.floor(R() * A.STARTERS.length)], hate = A.STARTERS[Math.floor(R() * A.STARTERS.length)], key = today + ':' + pick.slot;
    const { plan } = A.planMeals({ dishes, today, days: 7, before: { [key]: '!' + pick.id }, taste: { [hate.id]: -1 }, usable: () => true });
    const auto = Object.entries(plan).filter(([k]) => k !== key), din = Object.entries(plan).filter(([k]) => /dinner/.test(k)).sort().map((x) => x[1].replace('!', ''));
    if (Object.keys(plan).length !== 28) wrong.push('meals ' + Object.keys(plan).length); if (plan[key] !== '!' + pick.id) wrong.push('moved a choice'); if (auto.some(([, v]) => v === hate.id)) wrong.push('offered an unwanted dish'); if (din.some((d, i) => d === din[i + 1])) wrong.push('same dinner twice running');
  }
  check('400 random homes, a week each: every meal filled, choices kept, unwanted left out, no dinner two nights running', !wrong.length, wrong.slice(0, 5));
}
for (const [ok, name, detail] of results) console.log((ok ? '  ok   ' : 'FAIL   ') + name + (ok ? '' : '  ' + detail));
const good = results.filter((r) => r[0]).length; console.log(good + ' of ' + results.length + ' deep cook checks pass'); process.exit(good === results.length ? 0 : 1);
