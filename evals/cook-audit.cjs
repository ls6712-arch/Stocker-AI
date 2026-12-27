// The Cook loop on a phone-sized screen, on the stand-in server:
//   node --no-warnings evals/e2e/server.mjs 8826 &  node evals/cook-audit.cjs [folder for screenshots]
const { chromium } = require('playwright');
const base = process.env.E2E_URL || 'http://127.0.0.1:8826', shots = process.argv[2];
const results = [], check = (n, ok, d) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ->  ' + JSON.stringify(d ?? '').slice(0, 300))); };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'America/New_York' }), p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-12-28T17:10:00-05:00') });
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  const wait = async (ms) => { await p.clock.runFor(ms); await p.waitForTimeout(Math.min(ms, 700)); };
  const shot = (n) => (shots ? p.screenshot({ path: shots + '/' + n + '.png' }) : null);
  const btnIn = (sel, name) => p.locator(sel).getByRole('button', { name, exact: true });
  if (process.env.COV) await p.coverage.startJSCoverage({ resetOnNavigation: false });
  const cov = [], lap = async (more) => { if (!process.env.COV) return; cov.push(...(await p.coverage.stopJSCoverage())); if (more) await p.coverage.startJSCoverage({ resetOnNavigation: false }); };
  await p.goto(base);
  await p.evaluate(async () => {
    const post = (u, body) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-today': '2026-12-28' }, body: JSON.stringify(body) });
    await post('/api/login', { pin: 'test1234', name: 'Sush' });
    await post('/api/profile', { personas: ['mom'], adults: 2, kids: 0 });
    const s = '2026-12-30';
    await post('/api/apply', { source: 'hand', bought: '2026-12-28', actions: [['Baby Spinach', s, 'Produce'], ['Paneer', s, 'Dairy'], ['Onion', '', 'Produce'], ['Tomatoes', '2027-01-03', 'Produce'], ['Rice', '', 'Pantry'], ['Yogurt', '2027-01-02', 'Dairy'], ['Banana', '2026-12-31', 'Produce'], ['Eggs', '', 'Dairy'], ['Bread', '', 'Bakery'], ['Tortillas', '', 'Bakery'], ['Garlic', '', 'Produce'], ['Pasta', '', 'Pantry']].map(([name, expiry, category]) => ({ action: 'add', name, quantity: 2, unit: 'pcs', area: 'Kitchen', category, expiry, warn: '', shelfLifeDays: 0, finishDays: 10 })) });
  });
  await p.reload(); await wait(1500); await wait(700);
  while (await p.locator('dialog[open] [data-close]').first().isVisible().catch(() => false)) { await p.locator('dialog[open] [data-close]').first().click(); await wait(500); }
  await p.waitForSelector('#tonight', { timeout: 8000 }).catch(() => {});
  check('Today opens with dinner decided', /Tonight/i.test(await p.innerText('#tonight').catch(() => '')), await p.innerText('#v-today'));
  await p.click('.tab[data-tab="cook"]'); await wait(700);
  await p.locator('#cookTabs').getByText('My book').click(); await wait(200);
  await p.setInputFiles('#cookPdf', [{ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1') }, { name: 'b.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-2') }]); await wait(1200);
  check('two books are read together, each recipe once', /Found 2 recipes/.test(await p.innerText('#cookBody')), await p.innerText('#cookBody'));
  await shot('found'); await p.getByRole('button', { name: /^Save all 2/ }).last().click(); await wait(900);
  check('after saving, it says how many dishes can be made now', /2 saved\. You can make \d+ dishes/.test(await p.innerText('#toastMsg')), await p.innerText('#toastMsg'));
  const today = await p.innerText('#cookBody');
  check('the household\'s own dinner is tonight\'s', /TONIGHT\s+Palak Paneer/i.test(today) && /You need cream/.test(today) && /Uses baby spinach/.test(today), today);
  check('it names what is worth buying', /WORTH BUYING/i.test(today), today);
  await wait(6000); await shot('cook'); 
  await p.locator('.tab[data-tab="today"]').click(); await wait(500); await p.locator('#tonight').scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollTo(0, document.getElementById('tonight').getBoundingClientRect().top + scrollY - 90)); await shot('today');
  await btnIn('#tonight', 'Recipe').click(); await wait(900);
  const dish = await p.innerText('#dishDlg');
  check('the recipe shows what is at home, what is not, and the steps', /Need/.test(dish) && /At home/.test(dish) && /Stir in the cream/.test(dish), dish);
  await shot('recipe');
  await p.locator('.steps button').first().click(); check('a step can be ticked off', (await p.locator('.steps button').first().getAttribute('aria-pressed')) === 'true');
  await btnIn('#dishDlg', 'Cooked it').click(); await wait(1000);
  check('cooked: the recipe closes and it says what it took', !(await p.locator('#dishDlg[open]').count()) && /Palak Paneer noted\. I took 3 things/.test(await p.innerText('#toastMsg')), await p.innerText('#toastMsg'));
  await p.evaluate(() => window.scrollTo(0, document.getElementById('askLeft').getBoundingClientRect().top + scrollY - 90)); await wait(200); await shot('leftovers');
  await btnIn('#askLeft', 'Yes, plan it').click(); await wait(800);
  const lunch = await p.evaluate(async () => (await (await fetch('/api/cook', { headers: { 'x-today': '2026-12-28' } })).json()).days[1].meals.lunch);
  check('leftovers are tomorrow\'s lunch', lunch.leftover === true && lunch.need.length === 0, lunch);
  await p.click('.tab[data-tab="cook"]'); await wait(600); await p.locator('#cookTabs').getByText('Plan').click(); await wait(6000); await shot('plan');
  check('the plan shows it, and the week line counts the dinner', /Leftover palak paneer/i.test(await p.innerText('#cookBody')));
  await p.locator('#cookTabs').getByText('Today').click(); await wait(300); check('the week is counted without a streak or a scolding', /In the last 7 days: 1 meal cooked at home/.test(await p.innerText('#cookBody')) && !/streak/i.test(await p.innerText('#cookBody')), await p.innerText('#cookBody'));
  const swapWas = await p.locator('#cookBody .meal.small .dish').first().innerText(); await p.locator('#cookBody .meal.small').first().getByRole('button', { name: 'Swap' }).click(); await wait(700);
  check('Swap changes the meal', (await p.locator('#cookBody .meal.small .dish').first().innerText()) !== swapWas, swapWas);
  await p.locator('#cookBody .meal.small').first().getByRole('button', { name: 'Cooked it' }).click(); await wait(900);
  const q = () => p.evaluate(async () => JSON.stringify((await (await fetch('/api/items', { headers: { 'x-today': '2026-12-28' } })).json()).items.map((i) => [i.name, i.qty])));
  const after = await q(); await p.click('#toastBtn'); await wait(1200);
  check('Undo puts the food back and forgets the meal', (await q()) !== after && /Undone/.test(await p.innerText('#toastMsg')) && /: 1 meal cooked/.test(await p.innerText('#cookBody')), await p.innerText('#toastMsg'));
  check('nothing runs off the side of a phone', (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await p.emulateMedia({ colorScheme: 'dark' }); await wait(300); await shot('dark');
  // ---- every other button ----
  const D = '2026-12-28', api = (u, m, body) => p.evaluate(async ([u, m, body]) => (await fetch(u, { method: m || 'GET', headers: { 'content-type': 'application/json', 'x-today': '2026-12-28' }, body: body ? JSON.stringify(body) : undefined })).json(), [u, m, body]);
  const body = () => p.innerText('#cookBody'), toast = () => p.innerText('#toastMsg').catch(() => ''), tab = async (t) => { await p.locator('#cookTabs').getByText(t, { exact: true }).click(); await wait(400); }, reopen = async () => { await p.click('.tab[data-tab="today"]'); await wait(200); await p.click('.tab[data-tab="cook"]'); await wait(700); };
  const extras = async () => (await api('/api/items')).extras.map((e) => e.text.toLowerCase());
  await tab('Today'); const un = (await p.locator('#unlock').count()) ? (await p.locator('#unlock b').first().innerText()).toLowerCase() : '';
  if (un) { await p.locator('#unlock').getByRole('button', { name: 'Add' }).first().click(); await wait(800); check('Worth buying: Add puts that one thing on the list', (await extras()).includes(un), [un, await extras()]); }
  await p.locator('#cookBody .chip').nth(1).click(); await wait(700); const name = await p.innerText('#dishH');
  const have = p.locator('#dishDlg').getByRole('button', { name: /^Have this/ }); check('it offers to have it', (await have.count()) === 1, name); if (await have.count()) { await have.click(); await wait(700); check('a dish from "You can make now" can be chosen', (await body()).includes(name) && /it is\./.test(await toast()), await toast()); } else await p.locator('#dishDlg [data-close]').click();
  await tab('Plan'); await p.getByRole('button', { name: '7 days' }).click(); await wait(800); check('seven days', (await p.locator('#cookBody .planday').count()) === 7);
  await p.locator('.planday').nth(1).locator('.rowbtn').last().click(); await wait(600); check('a dish opens from another day, with no Cooked button', (await p.locator('#dishDlg[open]').count()) === 1 && !(await p.locator('#dishDlg').getByRole('button', { name: 'Cooked it' }).count())); await p.locator('#dishDlg [data-close]').click(); await wait(500);
  const was = await p.locator('.planday').nth(2).locator('b').first().innerText(); await p.locator('.planday').nth(2).getByRole('button', { name: 'Swap' }).first().click(); await wait(700); check('Swap in the plan', (await p.locator('.planday').nth(2).locator('b').first().innerText()) !== was);
  await p.getByRole('button', { name: 'Add all to my list' }).click(); await wait(2500); const need = (await api('/api/cook?days=7')).need, list = await extras(); check('Add all puts everything the plan needs on the list', need.length > 0 && need.every((n) => list.some((x) => x.includes(n))), [need, list]); await p.getByRole('button', { name: 'Add all to my list' }).click(); await wait(2500); check('a second tap says it is already there', /Already on your list/.test(await toast()), await toast());
  await tab('My book'); const type = async (t) => { await p.fill('#cookText', t); await p.getByRole('button', { name: 'Add what I typed' }).click(); await wait(900); };
  await type('https://example.com/dal'); check('a link is explained, not mangled', /cannot open links/.test(await toast()), await toast());
  await type('We ate so well that summer, and I still think about it whenever the rain comes. '.repeat(6)); check('prose with no recipe in it says so', /found no recipes/.test(await toast()), await toast());
  await type('Mystery stew'); check('one recipe says "Save it"', (await p.getByRole('button', { name: 'Save it to my book' }).count()) === 1); await p.locator('#cookBody').getByRole('button', { name: 'Remove' }).click(); await wait(300); check('removing the last one goes back to the book', /ADD YOUR RECIPES/i.test(await body()));
  await type('Mystery stew'); await p.getByRole('button', { name: 'Cancel' }).click(); await wait(200); check('Cancel saves nothing', !(await api('/api/cook')).book.some((b) => b.title === 'Mystery stew'));
  await type('Mystery stew\n' + 'abcdefgh'.split('').map((c) => 'Dish ' + c + ': rice, onion').join('\n')); await p.locator('#cookBody select').first().selectOption('lunch'); await p.getByRole('button', { name: /^Save all 9/ }).first().click(); await wait(1200);
  check('the meal picked before saving is kept', (await api('/api/cook')).book.find((b) => b.title === 'Mystery stew')?.slot === 'lunch'); await wait(6000);
  await tab('My book'); await p.fill('#cookBody input[type=search]', 'mystery'); await wait(200); check('a bigger book can be searched', (await p.locator('#cookBody .planday .rowbtn').count()) === 1, await body());
  await p.locator('#cookBody .planday .rowbtn').click(); await wait(700); await p.fill('#dishBody textarea', '1 cup rice\n2 onions'); await p.getByRole('button', { name: 'Save ingredients' }).click(); await wait(1200); check('ingredients added later show what is at home', /1 cup rice/i.test(await p.innerText('#dishBody')) && /At home/.test(await p.innerText('#dishBody')), await p.innerText('#dishBody'));
  await btnIn('#dishDlg', 'We love this').click(); await wait(600); check('We love this', (await btnIn('#dishDlg', 'We love this').getAttribute('aria-pressed')) === 'true' && (await api('/api/cook')).book.find((b) => b.title === 'Mystery stew').love === 1); await btnIn('#dishDlg', 'We love this').click(); await wait(600); await btnIn('#dishDlg', 'Do not suggest it').click(); await wait(600); check('Do not suggest it', (await api('/api/cook')).book.find((b) => b.title === 'Mystery stew').love === -1);
  await p.locator('#dishBody summary').click(); await p.locator('#dishBody select').selectOption('snack'); await wait(700); check('moved to another meal', (await api('/api/cook')).book.find((b) => b.title === 'Mystery stew').slot === 'snack');
  await p.getByRole('button', { name: 'Remove recipe' }).click(); await wait(900); check('removed from the book', !(await p.locator('#dishDlg[open]').count()) && !(await api('/api/cook')).book.some((b) => b.title === 'Mystery stew'));
  await p.setInputFiles('#cookPdf', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(6000001) }); await wait(700); check('a file that is too big says so', /over 6 MB/.test(await toast()), await toast());
  await fetch(base + '/__script', { method: 'POST', body: JSON.stringify({ rules: [{ when: '*', see: 'Lemon Dal\nIngredients\n1 cup dal\n1 lemon\nMethod\nSimmer.' }] }) });
  const jpg = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); return c.toDataURL('image/jpeg').split(',')[1]; }); const page = { name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') };
  await p.setInputFiles('#cookPhoto', [page, { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nope') }]); await wait(2500); check('photos of pages are read; one that fails does not lose the other', /Lemon Dal/.test(await body()) && /The rest was read/.test(await toast()), [await body(), await toast()]); await p.getByRole('button', { name: 'Cancel' }).click();
  // leftovers eaten, and last night
  await api('/api/cook/choose', 'POST', { day: D, slot: 'dinner', id: 's:tomato-pasta' }); await api('/api/cook/cooked', 'DELETE', { entry: D + ':dinner' }); await api('/api/cook/choose', 'POST', { day: D, slot: 'dinner', id: 's:tomato-pasta', leftover: true }); await reopen(); await tab('Today');
  check('leftovers for dinner say so', /Leftover tomato pasta/.test(await body()) && /Ready to heat/.test(await body()), await body()); await p.locator('#cookBody').getByRole('button', { name: 'We ate it' }).click(); await wait(900); check('We ate it', /Leftover tomato pasta noted\./.test(await toast()), await toast());
  for (const ans of ['No', 'Yes, we did']) { await api('/api/cook/choose', 'POST', { day: '2026-12-27', slot: 'dinner', id: 's:tomato-pasta' }); await reopen(); const q = await p.locator('#askLast').first().innerText().catch(() => ''); await btnIn('#cookBody #askLast', ans).click(); await wait(1000); check('last night: "' + ans + '" ends the question', /Did you make tomato pasta/.test(q) && !(await p.locator('#cookBody #askLast').count()), q); }
  await api('/api/cook/cooked', 'DELETE', { entry: D + ':dinner' }); await api('/api/cook/choose', 'POST', { day: D, slot: 'dinner', id: 's:tomato-pasta' }); await reopen(); await p.locator('#cookBody .meal').first().getByRole('button', { name: 'Cooked it' }).click(); await wait(1000); await btnIn('#cookBody #askLeft', 'All gone').click(); await wait(300); check('"All gone" ends the leftovers question', !(await p.locator('#cookBody #askLeft').count()));
  // a home with an allergy
  await api('/api/profile', 'POST', { personas: ['mom'], adults: 2, members: [{ name: 'Leo', kind: 'child', allergies: ['Milk'] }, { name: 'Asha', kind: 'adult', diet: ['Vegan'] }] }); await api('/api/cook/cooked', 'DELETE', { entry: D + ':dinner' }); await lap(true); await p.reload(); await wait(1500); await wait(700); await p.click('.tab[data-tab="cook"]'); await wait(900);
  check('an allergy home is told to check the labels on the card', /Check the labels before anyone eats it/.test(await body()), await body()); await tab('My book'); await p.locator('.planday .rowbtn', { hasText: 'Palak Paneer' }).click(); await wait(700);
  const pal = await p.innerText('#dishDlg'); check('a dish that clashes says why and cannot be chosen or cooked', /Not for this home/.test(pal) && !/Have this|Cooked it/.test(pal), pal); await p.locator('#dishDlg [data-close]').click(); await wait(400);
  await api('/api/profile', 'POST', { personas: ['mom'], adults: 2, members: [{ name: 'Asha', kind: 'adult', diet: ['Vegan'] }] }); await reopen(); await tab('My book'); await p.locator('.planday .rowbtn', { hasText: 'Palak Paneer' }).click(); await wait(700); check('a dish that does not suit one person says who', /Not for Asha/.test(await p.innerText('#dishDlg')), await p.innerText('#dishDlg')); await btnIn('#dishDlg', /^Have this/).count(); await p.locator('#dishDlg').getByRole('button', { name: /^Have this/ }).click(); await wait(700); await tab('Today'); await p.click('.tab[data-tab="today"]'); await wait(500); check('and so does tonight\'s card', /Not for Asha/.test(await p.innerText('#tonight')), await p.innerText('#tonight'));
  await p.locator('#tonight').getByRole('button', { name: /^You can make/ }).click().catch(() => {}); await wait(500);
  // morning, midday and mid-afternoon each lead with their own meal
  for (const [t, w] of [['08:00', 'BREAKFAST'], ['12:00', 'LUNCH'], ['15:00', 'SNACK']]) { await p.clock.setSystemTime(new Date('2026-12-28T' + t + ':00-05:00')); await reopen(); await tab('Today'); check('at ' + t + ' Cook leads with ' + w.toLowerCase(), (await p.locator('#cookBody .meal .kicker').first().innerText()).toUpperCase() === w, await p.locator('#cookBody .meal .kicker').first().innerText()); }
  await p.locator('#cookBody .meal').first().getByRole('button', { name: 'Cooked it' }).click(); await wait(900); check('once cooked, the next meal leads', (await p.locator('#cookBody .meal .kicker').first().innerText()).toUpperCase() === 'TONIGHT');
  // server trouble on every tap says so and changes nothing
  await p.route('**/api/cook/**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server"}' })); await p.locator('#cookBody .meal .dish').first().click(); await wait(900); check('a recipe that will not open closes again and says so', !(await p.locator('#dishDlg[open]').count()) && /Could not open that recipe/.test(await toast()), await toast()); await p.locator('#cookBody .meal').first().getByRole('button', { name: 'Cooked it' }).click(); await wait(600); check('a meal that could not be saved is not claimed', /Could not save that/.test(await toast()), await toast()); await p.unroute('**/api/cook/**');
  // offline
  await ctx.setOffline(true); await tab('Today'); await p.locator('#cookBody').getByRole('button', { name: /Something else|Swap/ }).first().click(); await wait(500); check('offline says so', /offline/i.test(await toast()), await toast()); await ctx.setOffline(false);
  await lap(false); if (process.env.COV) { const e = cov.filter((x) => /\/app\.js/.test(x.url)); const src = e[0].source, a = src.indexOf('/* ---- Cook: what is for dinner'), z = src.indexOf('/* after a scan: a card on Today and a message'); const hit = new Uint8Array(z - a);
    for (const x of e) { const c = new Int8Array(z - a); for (const r of x.functions.flatMap((f) => f.ranges).sort((m, n) => m.startOffset - n.startOffset || n.endOffset - m.endOffset)) for (let i = Math.max(a, r.startOffset); i < Math.min(z, r.endOffset); i++) c[i - a] = r.count ? 1 : 0; for (let i = 0; i < c.length; i++) hit[i] |= c[i]; }
    let run = '', miss = []; for (let i = 0; i < hit.length; i++) { if (!hit[i]) run += src[a + i]; else { if (run.trim().length > 2) miss.push(run.trim()); run = ''; } } console.log('screen code run: ' + (100 * hit.reduce((t, v) => t + v, 0) / hit.length).toFixed(1) + '%'); miss.forEach((m) => console.log('  not run: ' + m.slice(0, 170))); }
  check('no errors on the page', !errors.length, errors);
  { // a big book on a new phone, with nothing at home yet
    const q = await (await b.newContext({ viewport: { width: 360, height: 700 } })).newPage(); const bad = []; q.on('pageerror', (e) => bad.push(e.message)); await q.goto(base);
    await q.evaluate(async () => { const post = (u, b, m) => fetch(u, { method: m || 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); await post('/api/login', { pin: 'test1234', name: 'New' }); await post('/api/cook/save', { recipes: Array.from({ length: 70 }, (_, i) => ({ title: 'Stew ' + i, slot: 'dinner', ingredients: i ? ['rice'] : [] })) }); });
    await fetch(base + '/__sql', { method: 'POST', body: JSON.stringify({ sql: 'DELETE FROM items', args: [] }) }); await q.reload(); await q.waitForTimeout(1800); while (await q.locator('dialog[open] [data-close]').first().isVisible().catch(() => false)) { await q.locator('dialog[open] [data-close]').first().click(); await q.waitForTimeout(400); }
    check('with nothing at home, Today does not name a dinner', !(await q.locator('#tonight').count())); await q.click('.tab[data-tab="cook"]'); await q.waitForTimeout(700); await q.locator('#cookTabs').getByText('My book').click(); await q.waitForTimeout(400); const t = await q.innerText('#cookBody'); check('a long book shows sixty and says how to find the rest; one with no ingredients asks for them', /And \d+ more\. Search to find them/.test(t) && /Tap to add its ingredients/.test(t), t.slice(0, 200)); check('it fits a small phone', (await q.evaluate(() => document.documentElement.scrollWidth)) <= 360 && !bad.length, bad);
  }
  await b.close(); console.log(results.filter(Boolean).length + ' of ' + results.length + ' cook screen checks pass'); process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error('Error: ' + e.message); process.exit(1); });
