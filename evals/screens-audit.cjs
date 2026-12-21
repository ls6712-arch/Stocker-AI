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
  let id = 0;
  const put = (name, qty, days, lasts, category = 'Pantry') => sql('INSERT INTO items (id, name, name_key, qty, unit, category, bought, added, finish_days, area) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ['i' + id++, name, name.toLowerCase(), qty, 'pack', category, ago(days), ago(days), lasts, 'Kitchen']);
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
  check('what was set aside leaves Today too', !/RUNNING OUT/i.test(t), t);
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

  await sql('DELETE FROM items'); await put('Dumplings', 4, 1, 30, 'Frozen'); await put('Salsa', 1, 1, 30); await p.evaluate(() => localStorage.removeItem('stocker.nudgeOff')); await load();
  check('a home with nothing low is still in order', /in order/i.test(await today()), await today());
  check('no page errors', !errs.length, errs.join('; '));
  console.log('screens in the browser: ' + ok + ' of ' + n);
  await b.close(); process.exit(ok < n ? 1 : 0);
})();
