// Today, the bell, At home and the dinner button agree. Run: npm run test:screens:browser
const { chromium } = require('playwright');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8817';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let ok = 0, n = 0;
  const check = (name, pass, got) => { n++; if (pass) ok++; else console.log('  FAIL ' + name + (got === undefined ? '' : ': ' + String(got).replace(/\n+/g, ' | ').slice(0, 300))); };
  const wait = (ms) => p.waitForTimeout(ms);
  const sql = (q, args) => fetch(BASE + '/__sql', { method: 'POST', body: JSON.stringify({ sql: q, args }) }).then((r) => r.json());
  await p.goto(BASE); await wait(600);
  await p.evaluate(() => fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: 'test1234', name: 'Asha' }) }));
  await p.evaluate(() => fetch('/api/items'));
  await p.evaluate(() => fetch('/api/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ persona: 'couple', personas: ['couple'], adults: 2, kids: 0 }) }));
  await p.evaluate(() => localStorage.setItem('stocker.tour', '1'));
  const ago = (d) => new Date(Date.now() - d * 864e5).toLocaleDateString('en-CA');
  const uid = () => crypto.randomUUID();
  const put = (name, qty, days, lasts, category = 'Pantry') => sql('INSERT INTO items (id, name, name_key, qty, unit, category, bought, added, finish_days, area) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [uid(), name, name.toLowerCase(), qty, 'pack', category, ago(days), ago(days), lasts, 'Kitchen']);
  await put('Diapers', 1, 35, 10); await put('Coffee', 1, 38, 30); await put('Taco Shells', 2, 38, 30); await put('Dumplings', 4, 5, 30, 'Frozen'); await put('Cilantro', 0, 38, 6, 'Produce');
  const load = async () => { await p.reload(); await wait(1500); };
  const today = () => p.innerText('#v-today'), bell = () => p.getAttribute('#bell', 'aria-label');

  await load();
  check('the bell counts what Today shows', /3 things need you/.test(await bell()) && /Three things need you/.test(await today()), await today());
  await p.click('#bell', { timeout: 5000 }); await wait(500);
  while (await p.locator('#nudgeList button', { hasText: 'Later' }).count()) { await p.locator('#nudgeList button', { hasText: 'Later' }).first().click(); await wait(200); }
  check('after Later the bell sheet says they are set aside', /set 3 things aside/.test(await p.innerText('#nudgeSub')), await p.innerText('#nudgeSub'));
  await p.keyboard.press('Escape'); await wait(500);
  const t = await today();
  check('Today does not call everything in order while things run low', !/in order/i.test(t), t);
  check('what was set aside leaves Today too', !/RUNNING OUT|STILL HAVE THESE/i.test(t), t);
  check('Today says where the set-aside things are', /set 3 things aside/.test(t), t);
  check('the bell label says the same', /set 3 things aside/.test(await bell()), await bell());
  await p.click('[data-tab=pantry]'); await wait(400);
  const home = await p.innerText('#v-pantry');
  check('At home calls them out or low, not to check', /1 out or low/.test(home) && !/to check/.test(home), home);
  await p.click('[data-tab=list]'); await wait(400);
  check('the List tab still offers them', /Diapers/.test(await p.innerText('#v-list')));

  await p.click('[data-tab=today]'); await wait(300);
  await p.getByRole('button', { name: 'See ideas' }).click(); await wait(1200);
  check('See ideas opens ideas when the model returns none', (await p.locator('#mealDlg[open] #mealList li.card').count()) > 0);
  await p.keyboard.press('Escape'); await wait(500);
  await sql("DELETE FROM items WHERE name IN ('Taco Shells', 'Dumplings')"); await put('Milk', 1, 1, 7, 'Dairy'); await load();
  await p.getByRole('button', { name: 'See ideas' }).click(); await wait(1200);
  const sheet = (await p.locator('#mealDlg[open]').count()) ? await p.innerText('#mealDlg') : '';
  check('with nothing to cook, a sheet says so instead of nothing happening', /could not find a dinner/i.test(sheet), sheet);

  // old guesses, the check-in, counts and the order of the List tab
  await sql('DELETE FROM items'); await put('Diapers', 1, 35, 10); await put('Coffee', 1, 60, 30); await put('Eggs', 6, 9, 10); await put('Cilantro', 0, 38, 6, 'Produce');
  await p.evaluate(() => localStorage.removeItem('stocker.nudgeOff')); await load();
  let now = await today();
  check('a guess weeks old is said as old, and asked about', /STILL HAVE THESE/i.test(now) && /Probably ran out by/.test(now), now);
  check('a fresh guess stays in Running out', /RUNNING OUT[\s\S]*Eggs/i.test(now), now);
  await p.getByRole('button', { name: 'I still have both' }).click(); await wait(1200);
  check('one tap answers the check-in, and it goes', !/STILL HAVE THESE/i.test(await today()), await today());
  await p.click('[data-tab=pantry]'); await wait(400);
  let t2 = await p.innerText('#v-pantry');
  check('things at home counts only what is there', /3 things at home, 1 out/.test(t2), t2);
  await p.locator('#pantryList .ihead', { hasText: 'Cilantro' }).count();
  check('an item that is out says so once', (await p.locator('#pantryList .ihead', { hasText: 'Cilantro' }).innerText()).match(/\bOut\b/g).length === 1);
  await p.click('[data-tab=list]'); await wait(400);
  t2 = await p.innerText('#v-list');
  check('your list comes before the suggestions', t2.indexOf('Cilantro') >= 0 && (t2.indexOf('Might be running low') < 0 || t2.indexOf('Cilantro') < t2.indexOf('Might be running low')), t2);
  check('starters and checklists are folded away', (await p.locator('#moreIdeas[aria-expanded=false]').count()) === 1);
  await p.evaluate(() => window.scrollTo(0, 9999)); await p.click('[data-tab=today]'); await p.click('[data-tab=list]'); await wait(300);
  check('a tap on a tab starts at the top', (await p.evaluate(() => window.scrollY)) === 0);

  await sql('DELETE FROM items'); await put('Dumplings', 4, 1, 30, 'Frozen'); await put('Salsa', 1, 1, 30); await p.evaluate(() => localStorage.removeItem('stocker.nudgeOff')); await load();
  check('a home with nothing low is still in order', /in order/i.test(await today()), await today());
  check('no page errors', !errs.length, errs.join('; '));
  console.log('screens in the browser: ' + ok + ' of ' + n);
  await b.close(); process.exit(ok < n ? 1 : 0);
})();
