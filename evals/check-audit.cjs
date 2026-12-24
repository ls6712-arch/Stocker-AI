// "Check ingredients" (23 Dec 2026): a barcode reads the pack back and saves nothing until "Add to my home".
//   node evals/check-audit.cjs   (starts its own stand-in server)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const PORT = 8841, BASE = 'http://127.0.0.1:' + PORT + '/';
const results = [];
const check = (name, pass, detail) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass ? '' : '  ' + String(detail ?? '').slice(0, 300))); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const srv = spawn('node', ['--no-warnings', path.join(__dirname, 'e2e/server.mjs'), String(PORT)], { stdio: 'ignore' });
  let b;
  try {
    await wait(2500);
    await fetch(BASE + '__products', { method: 'POST', body: JSON.stringify({ '8901063012349': { product_name: 'Peanut Cookies', brands: 'Acme', quantity: '200 g', ingredients_text: 'wheat flour, sugar, peanuts, butter', allergens_tags: ['en:peanuts', 'en:gluten'] } }) });
    b = await chromium.launch();
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(BASE); await p.fill('#who', 'Sush'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await p.waitForSelector('#helloDlg[open]', { timeout: 8000 });
    await p.click('#helloSkip'); await wait(600);
    const state = () => p.evaluate(async () => (await fetch('/api/items')).json());
    await p.evaluate(async () => fetch('/api/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ persona: 'mom', allergies: ['Peanuts'], rules: [], avoid: [], members: [] }) }));
    await p.reload(); await wait(1200); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    const type = async (code) => { await ((await p.locator('.checked').count()) ? p.locator('.checked button', { hasText: /Scan (another|again)/ }) : p.locator('#v-today .checkit')).click(); await p.waitForSelector('#codeDlg[open]'); await p.fill('#codeInput', code); await p.click('#codeForm button[type=submit]'); await wait(1500); };

    // two quick taps must not open and shut the scanner
    await p.locator('#v-today .checkit').evaluate((e) => e.scrollIntoView({ block: 'center' })); const box = await p.locator('#v-today .checkit').boundingBox();
    await p.touchscreen.tap(box.x + 40, box.y + 20); await wait(90); await p.touchscreen.tap(box.x + 40, box.y + 20); await wait(500);
    check('a double tap leaves the scanner open', await p.evaluate(() => !!document.querySelector('dialog[open]')));
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await wait(300);

    await type('8901063012349');
    const card = async () => (await p.locator('.checked').count()) ? p.locator('.checked').innerText() : '';
    let t = await card();
    check('the warning names the peanuts', /Warning for your home/.test(t) && /peanuts/i.test(t), t);
    check('the ingredient list is shown', /Wheat flour, sugar, peanuts, butter/.test(t), t);
    check('it says where it came from', /From Open Food Facts/.test(t), t);
    check('nothing is saved by a check', (await state()).items.length === 0, JSON.stringify((await state()).items));
    const top = await p.locator('.checked .verdict').boundingBox();
    check('the warning is on the first screen', top && top.y + top.height < 844 - 170, JSON.stringify(top));

    await type('1234567890128');
    t = await card();
    check('an unknown pack says Not checked, and the earlier result is gone', /Not checked/.test(t) && !/Peanut Cookies/.test(t), t);

    await type('8901063012349');
    await p.locator('.checked button', { hasText: 'Add to my home' }).click(); await wait(1800);
    const items = (await state()).items;
    check('"Add to my home" saves it, with its warning', items.length === 1 && /peanut/i.test(items[0].warn || ''), JSON.stringify(items));
    check('and the check card gives way to the added card', !(await p.locator('.checked').count()) && /I added 1 thing/.test(await p.locator('#v-today').innerText()));
    for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 700 });
      const spill = await p.evaluate(() => [...document.querySelectorAll('.tabbar .tab')].filter((x) => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > innerWidth + 1).map((x) => x.textContent));
      check('the bar words fit at ' + w, !spill.length, spill.join()); }
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(async () => { const P = (b) => fetch('/api/apply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
      await P({ source: 'hand', actions: ['Milk', 'Eggs', 'Bread', 'Rice', 'Pasta', 'Butter'].map((n) => ({ action: 'add', name: n, category: 'Pantry', area: 'Kitchen', quantity: 1, unit: 'pcs', expiry: '', shelfLifeDays: 0, finishDays: 14 })) }); });
    await p.reload(); await wait(1200); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    const cookie = (await state()).items.find((i) => /cookie/i.test(i.name));
    check('a saved label warning is not softened to "usually"', /contains peanuts/.test(cookie.warn) && !/usually/.test(cookie.warn), cookie.warn);
    await p.click('.tab[data-tab=pantry]'); await wait(700);
    const third = p.locator('#pantryList .ihead').nth(2), was = await third.evaluate((e) => e.getBoundingClientRect().y + window.scrollY);
    await third.click(); await wait(900);
    const page = await p.locator('#itemDlg').innerText();
    check('a tapped item opens its page: when bought, ingredients, score', (await p.locator('#itemDlg[open]').count()) === 1 && /When you bought it/.test(page) && /Ingredients/.test(page) && /Health score/.test(page), page);
    await p.locator('#itemDlg [data-close]').click(); await wait(600);
    const now = await third.evaluate((e) => e.getBoundingClientRect().y + window.scrollY);
    check('closing it leaves At home where it was', Math.abs(now - was) < 4, [was, now]);
    const row = await p.locator('#pantryList .car').first().evaluate((e) => ({ over: e.scrollWidth - e.clientWidth, page: document.documentElement.scrollWidth - innerWidth }));
    check('a full row slides sideways and the page does not', row.over > 20 && row.page <= 1, row);
    await p.locator('#pantryList button', { hasText: 'See all' }).first().click(); await wait(500);
    check('"See all" shows that place in full, with a way back', (await p.locator('#pantryList .car').count()) === 0 && (await p.locator('#pantryList .shelf').count()) === 1 && (await p.locator('#pantryList .back').count()) === 1);
    await p.locator('#pantryList .back').click(); await wait(500);
    check('the way back returns to the rows', (await p.locator('#pantryList .car').count()) >= 1);
    await p.click('.tab[data-tab=today]'); await wait(500);
    await type('8901063012349');
    
    await p.click('#menuBtn'); await wait(400); await p.click('#lockBtn'); await wait(1200);
    await p.fill('#who', 'Other'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await wait(1500); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    check('after Lock the next person does not see the last check', !(await p.locator('.checked').count()));
    check('no page errors', !errors.length, errors.join());
  } finally { if (b) await b.close(); srv.kill(); }
  const pass = results.filter(Boolean).length;
  console.log('\ncheck walk: ' + pass + ' / ' + results.length);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
