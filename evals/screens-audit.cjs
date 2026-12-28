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
  // three dated things that do need someone; what may be running low is only a guess and stays out of the bell (Sushmitha, 23 Dec)
  const inDays = (d) => new Date(Date.now() + d * 864e5).toLocaleDateString('en-CA');
  for (const x of ['Yogurt', 'Spinach', 'Ham']) { await put(x, 1, 1, 30, 'Produce'); await sql('UPDATE items SET expiry = ? WHERE name = ?', [inDays(2), x]); }
  const load = async () => { await p.reload(); await wait(1500); };
  const today = () => p.innerText('#v-today'), bell = () => p.getAttribute('#bell', 'aria-label');

  await load();
  check('the bell counts what Today shows', /3 things need you/.test(await bell()) && /Three things need you/.test(await today()), await today());
  await p.click('#bell', { timeout: 5000 }); await wait(500);
  while (await p.locator('#nudgeList button', { hasText: 'Later' }).count()) { await p.locator('#nudgeList button', { hasText: 'Later' }).first().click(); await wait(200); }
  check('after Later the bell sheet says they are set aside', /set 3 things aside/.test(await p.innerText('#nudgeSub')), await p.innerText('#nudgeSub'));
  await p.keyboard.press('Escape'); await wait(500);
  const t = await today();
  // the check-in on old guesses stays on Today (the later screens have it); nothing about them rings the bell
  check('what may be running low has no alarm card on Today', !/RUNNING OUT/.test(t), t);
  check('what was set aside leaves Today too', !/USE FIRST/i.test(t), t);
  check('Today says where the set-aside things are', /set 3 things aside/.test(t), t);
  check('the bell label says the same', /set 3 things aside/.test(await bell()), await bell());
  await p.click('[data-tab=pantry]'); await wait(400);
  const home = await p.innerText('#v-pantry');
  check('At home says what is in stock and what to buy', /7 in stock, 1 to buy/.test(home) && !/to check/.test(home), home);
  await p.click('[data-tab=list]'); await wait(400);
  check('a thing bought once is not suggested: not everything is bought every time', !/diapers|coffee/i.test(await p.innerText('#v-list')), await p.innerText('#v-list'));
  await sql("UPDATE items SET learned = 1 WHERE name = 'Diapers'"); await load(); await p.click('[data-tab=list]'); await wait(400);
  check('a thing this home keeps buying is, on the List', /Still have diapers\?/i.test(await p.innerText('#v-list')) && !/coffee/i.test(await p.innerText('#v-list')), await p.innerText('#v-list'));
  await sql("DELETE FROM items WHERE name IN ('Yogurt', 'Spinach', 'Ham')"); await p.evaluate(() => localStorage.removeItem('stocker.nudgeOff')); await load();

  await p.click('[data-tab=today]'); await wait(300);
  // Today used to offer a "See ideas" button; it now says what dinner is, worked out with no model
  await wait(900); check('Today names a dinner with no model', (await p.locator('#tonight .dish').count()) === 1 && (await p.innerText('#tonight .dish')).length > 3, await p.innerText('#v-today'));
  await sql("DELETE FROM items WHERE name IN ('Taco Shells', 'Dumplings')"); await put('Milk', 1, 1, 7, 'Dairy'); await load(); await wait(900);
  const sheet = await p.innerText('#tonight').catch(() => '');
  check('with nothing to cook, it still names one and says what to buy', /You need /.test(sheet), sheet);

  // old guesses, the check-in, counts and the order of the List tab
  await sql('DELETE FROM items'); await put('Diapers', 1, 35, 10); await put('Coffee', 1, 60, 30); await put('Eggs', 6, 9, 10); await put('Cilantro', 0, 38, 6, 'Produce');
  await p.evaluate(() => localStorage.removeItem('stocker.nudgeOff')); await load();
  let now = await today();
  check('a guess weeks old is said as old, and asked about', /STILL HAVE THESE/i.test(now) && /Probably ran out by/.test(now), now);
  check('old guesses do not ring the bell', /Nothing needs you/.test(await bell()), await bell());
  await p.getByRole('button', { name: 'I still have both' }).click(); await wait(1200);
  check('one tap answers the check-in, and it goes', !/STILL HAVE THESE/i.test(await today()), await today());
  await p.click('[data-tab=pantry]'); await wait(400);
  let t2 = await p.innerText('#v-pantry');
  check('things at home counts only what is there', /3 in stock, 1 to buy/.test(t2), t2);
  check('At home leaves out what ran out', !/Cilantro/.test(t2), t2);
  await p.click('#ranOut'); await wait(300);
  await p.locator('#pantryList .ihead', { hasText: 'Cilantro' }).count();
  check('an item that is out says so once', (await p.locator('#pantryList .ihead', { hasText: 'Cilantro' }).innerText()).match(/\bOut\b/g).length === 1);
  await p.click('[data-tab=list]'); await wait(400);
  t2 = await p.innerText('#v-list');
  check('a suggestion asks one question, with no claim against it', !/probably ran out|You have .* at home/i.test(t2), t2);
  check('your list comes before the suggestions', t2.indexOf('Cilantro') >= 0 && (t2.indexOf('Might need these too') < 0 || t2.indexOf('Cilantro') < t2.indexOf('Might need these too')), t2);
  check('starters and checklists are folded away', (await p.locator('#moreIdeas[aria-expanded=false]').count()) === 1);
  await p.evaluate(() => window.scrollTo(0, 9999)); await p.click('[data-tab=today]'); await p.click('[data-tab=list]'); await wait(300);
  check('a tap on a tab starts at the top', (await p.evaluate(() => window.scrollY)) === 0);

  await sql('DELETE FROM items'); await put('Dumplings', 4, 1, 30, 'Frozen'); await put('Salsa', 1, 1, 30); await p.evaluate(() => localStorage.removeItem('stocker.nudgeOff')); await load();
  check('opposite: with nothing to buy, Today shows no next shop', (await p.locator('#nextShop').count()) === 0);
  await sql("INSERT INTO extras (id, text, who, added) VALUES ('x1', 'Candles', 'Sush', '2026-12-01')"); await load();
  check('Today shows the next shop when the list is not empty', /1 thing to buy[\s\S]*Candles/.test(await p.innerText('#nextShop')), await today());
  check('Scan is named and on the bar', /Scan/.test(await p.innerText('#tellSnap')));
  check('the bar has Today, At home, Scan, List and Cook', (await p.locator('#tabbar .tab, #tabbar .scanb').count()) === 5 && !(await p.locator('[data-tab=log]').count()));
  await p.click('#menuBtn'); await wait(400); await p.click('#menuEdit'); await wait(500);
  const order = await p.evaluate(() => ['secPeople', 'secAll', 'secType'].map((i) => document.getElementById(i).offsetTop));
  check('setup asks who is home, then allergies, then the kinds of home', order[0] < order[1] && order[1] < order[2], order);
  await p.evaluate(() => { document.getElementById('secType').open = true; });
  await p.click('#profPeople [aria-label="More children"]'); await wait(200);
  const tiles = await p.locator('#profHome .tile, #profStyle .tile').allInnerTexts();
  check('with a child at home, Couple and Living solo are not offered; Family of four and College student are', !tiles.some((x) => /^(Couple|Living solo)/.test(x)) && tiles.some((x) => /^Family of four/.test(x)) && tiles.some((x) => /^College student/.test(x)), tiles);
  await p.keyboard.press('Escape'); await wait(500);
  await sql('DELETE FROM extras'); await load();
  check('a home with nothing low is still in order', /in order/i.test(await today()), await today());
  // 22 Dec: food someone here is allergic to is never under "use first": it sits under Check these, with its date
  await sql('DELETE FROM items'); await sql('DELETE FROM extras');
  const soonDay = (d) => new Date(Date.now() + d * 864e5).toLocaleDateString('en-CA');
  const due = async (name, d, warn = null) => { await put(name, 1, 0, 30, 'Pantry'); await sql('UPDATE items SET expiry = ?, warn = ? WHERE name = ?', [soonDay(d), warn, name]); };
  await due('Peanut Butter', 1); await due('Oat Crunch', 1, 'contains peanuts, for Leo'); await due('Carrots', 2);
  const setHome = (allergies) => p.evaluate((a) => fetch('/api/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ persona: 'mom', personas: ['mom'], adults: 2, kids: 1, members: [{ name: 'Leo', kind: 'child', allergies: a }] }) }), allergies);
  await setHome(['Peanuts']); await load();
  const card = async (title) => { const c = p.locator('#v-today .need', { hasText: title }); return (await c.count()) ? c.first().innerText() : ''; };
  let first = await card('goes first') || await card('go first') || await card('next few days'), chk = await card('Read the label');
  check('an allergen is not under use first, by its name or its scanned label', /Carrots/.test(first) && !/Peanut|Oat Crunch/.test(first), first);
  check('it is under Check these, with why and its date', /Peanut Butter/.test(chk) && /Oat Crunch/.test(chk) && /Leo/.test(chk) && /Best by/.test(chk), chk);
  const bubble = await p.locator('#v-today .says').innerText();
  check('Tote\'s own line does not put it forward either', /carrots want using/.test(bubble) && !/peanut|oat crunch/i.test(bubble), bubble);
  check('"The carrots go first"', /The carrots go first/.test(first), first);
  await p.click('#bell'); await wait(500);
  const sheetText = await p.innerText('#nudgeList');
  check('the bell has one line for Leo, naming every food, not one alert each', /2 foods to check for Leo/.test(sheetText) && /Oat Crunch/.test(sheetText) && /Peanut Butter/.test(sheetText) && !/Check the label on/.test(sheetText) && !/Peanut Butter: /.test(sheetText), sheetText);
  await p.locator('#nudgeList .nudge', { hasText: 'to check for Leo' }).getByRole('button', { name: 'Show me' }).click(); await wait(600);
  check('Show me goes to the list of them on Today', (await p.locator('#checkThese').count()) === 1 && !(await p.locator('#nudgeDlg[open]').count()));
  await p.click('#bell'); await wait(400); await p.locator('#nudgeList .nudge', { hasText: 'to check for Leo' }).locator('button', { hasText: 'Later' }).click(); await wait(300); await p.keyboard.press('Escape'); await wait(400);
  check('Later sets the one line aside, on Today too', !(await card('Read the label')), await today());
  await due('Peanut Bars', 9); await load(); await p.click('#bell'); await wait(400);
  check('another food for Leo brings the line back at once, with all three', /3 foods to check for Leo/.test(await p.innerText('#nudgeList')), await p.innerText('#nudgeList'));
  await p.keyboard.press('Escape'); await wait(300); await sql("DELETE FROM items WHERE name = 'Peanut Bars'"); await p.evaluate(() => localStorage.removeItem('stocker.nudgeOff')); await load(); await p.click('#bell'); await wait(400);
  await p.keyboard.press('Escape'); await wait(500);
  // more warnings than fit: an allergy at home is never folded away
  for (const x of ['Peanut Brittle', 'Peanut Sauce', 'Peanut Cookies']) await due(x, 20);
  await load(); chk = await card('Read the label');
  check('every allergy warning is on Today, the nearest date first', ['Peanut Butter', 'Oat Crunch', 'Peanut Brittle', 'Peanut Sauce', 'Peanut Cookies'].every((x) => chk.includes(x)) && chk.indexOf('Oat Crunch') < chk.indexOf('Peanut Sauce'), chk);
  await sql("DELETE FROM items WHERE name IN ('Peanut Brittle', 'Peanut Sauce', 'Peanut Cookies')"); await load();
  if (process.env.SHOT) { await p.click('[data-tab=today]'); await wait(500); await p.screenshot({ path: process.env.SHOT }); }
  await setHome([]); await load();
  first = await card('goes first') || await card('go first') || await card('next few days');
  check('with no allergy it is an ordinary thing to use first', /Peanut Butter/.test(first), first);
  // 23 Dec: medicine near its date is not something to use up; once past it, it is said
  await sql('DELETE FROM items'); await due('Carrots', 1); await due('Ibuprofen', 1); await due('Aspirin', -2);
  await sql("UPDATE items SET area = 'Health', category = 'Medicine' WHERE name IN ('Ibuprofen', 'Aspirin')"); await load();
  const med = await today(); check('Today does not say to use the ibuprofen, and does say the aspirin is past its date', !/ibuprofen/i.test(med) && /Aspirin[^]*Past date/i.test(med), med);
  check('opposite: the carrots still go first', /Carrots/.test(med), med);
  // 23 Dec: Undo on a receipt with one thing on two lines puts the thing back exactly as it was
  await sql('DELETE FROM items'); await due('Milk', 2); await sql("UPDATE items SET unit = 'pcs' WHERE name = 'Milk'"); await load();
  const was = JSON.stringify(await sql("SELECT qty, expiry, bought FROM items WHERE name = 'Milk'"));
  await sql("INSERT OR REPLACE INTO settings (k, v) VALUES ('aiq', ?)", [new Date().toISOString().slice(0, 10)]);
  await fetch(BASE + '/__script', { method: 'POST', body: JSON.stringify({ rules: [{ when: '*', fail: 'quota' }] }) });
  await p.click('#tellSnap'); await wait(300); await p.click('#capType'); await wait(300);
  await p.fill('#typeText', 'SHOP\nMILK 2.00\nMILK 2.00\nEGGS 4.00\nTOTAL 8.00'); await p.click('#typeForm button[type=submit]'); await wait(1800);
  const mid = await sql("SELECT qty FROM items WHERE name = 'Milk'"); check('the receipt adds both', mid[0] && mid[0].qty === 3, JSON.stringify(mid));
  await p.locator('#toast button', { hasText: 'Undo' }).first().click(); await wait(1500);
  const undone = JSON.stringify(await sql("SELECT qty, expiry, bought FROM items WHERE name = 'Milk'")); check('Undo: one milk, with its own date and day', undone === was, was + ' then ' + undone);
  check('no page errors', !errs.length, errs.join('; '));
  console.log('screens in the browser: ' + ok + ' of ' + n);
  await b.close(); process.exit(ok < n ? 1 : 0);
})();
