// Browser walk-through of health scores, at phone width, on the e2e harness (real Worker, real SQLite, stand-in model and a
// stand-in product database). Each check has its opposite.
//   npm run test:health:browser
const { chromium } = require('playwright');
const PORT = 8816, URL = 'http://127.0.0.1:' + PORT + '/';
const P = {
  8901000001115: { code: '8901000001115', product_name: 'Choco Crunch Cereal', brands: 'Crunchy', quantity: '375 g', nutriscore_grade: 'd', nova_group: 4, additives_tags: ['en:e129'], ingredients_text_en: 'sugar, wheat flour, cocoa, colour (allura red e129)', allergens_tags: ['en:gluten'], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals' },
  8901000002228: { code: '8901000002228', product_name: 'Plain Oats', brands: 'Field', quantity: '1 kg', nutriscore_grade: 'a', nova_group: 1, additives_tags: [], ingredients_text_en: 'whole grain oats', allergens_tags: [], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals' },
  8901000007773: { code: '8901000007773', product_name: 'Multigrain Crunch Biscuits', brands: 'Bake', quantity: '200 g', nutriscore_grade: 'd', nova_group: 4, additives_tags: [], ingredients_text_en: 'refined wheat flour (maida), sugar, oats, ragi, preservative (ins 211)', allergens_tags: ['en:gluten'], categories_tags: ['en:biscuits'], compared_to_category: 'en:biscuits' },
  8901000003331: { code: '8901000003331', product_name: 'Peanut Oat Clusters', brands: 'Field', quantity: '400 g', nutriscore_grade: 'a', nova_group: 3, additives_tags: [], ingredients_text_en: 'oats, peanuts, honey', allergens_tags: ['en:peanuts'], categories_tags: ['en:breakfast-cereals'], compared_to_category: 'en:breakfast-cereals' },
};
const post = (path, body) => fetch('http://127.0.0.1:' + PORT + path, { method: 'POST', body: JSON.stringify(body) });
(async () => {
  await post('/__off', { products: P });
  const plan = (name) => ({ actions: [{ action: 'add', name, quantity: 1, unit: 'pcs', area: 'Kitchen', category: 'Pantry', sure: true }] });
  await post('/__script', { rules: [{ when: 'Choco', plan: plan('Choco Crunch Cereal') }, { when: 'Plain Oats', plan: plan('Plain Oats') }, { when: 'Multigrain', plan: plan('Multigrain Crunch Biscuits') }] });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: 390, height: 844 } });
  await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  const step = (t) => process.env.STEP && console.log('.. ' + t);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const R = [], check = (name, ok, detail) => R.push([!!ok, name, ok ? '' : String(detail ?? '')]);
  const scanCode = async (code) => { await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await p.evaluate(() => document.getElementById('codeDlg').showModal()); await p.fill('#codeInput', code); await p.click('#codeForm button[type=submit]'); await p.waitForSelector('.checked .btn.primary', { timeout: 9000 }).catch(() => {}); await p.locator('.checked .btn.primary', { hasText: 'Add to my home' }).click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(1200); };
  const noScroll = () => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  await p.goto(URL); await p.fill('#who', 'Sush'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await p.waitForSelector('#helloDlg[open]', { timeout: 8000 });
  await p.click('#helloSkip'); await p.waitForTimeout(450);

  // on by default: the first scan already shows its score, with no setup
  await scanCode('8901000001115');
  check('a scan works on a brand-new home', await p.locator('.need h3').count() > 0, await p.locator('#v-today').innerText());
  check('scores are on by default: the first scan shows its score', (await p.locator('.need .scorenum').count()) === 1 && /21\s*of 100/.test(await p.locator('.need .scorenum').innerText()), await p.locator('#v-today').innerText());
  check('the additives are named in plain words', (await p.locator('.need .score summary', { hasText: 'in plain words' }).count()) === 1);

  await scanCode('8901000007773');
  const said = await p.locator('.need .score', { hasText: 'What the pack says' }).innerText().catch(() => '');
  check('a "multigrain" pack with maida first shows both sides', /multigrain/i.test(said) && /maida/i.test(said) && /most to least/i.test(said), said);
  check('opposite: no word that accuses', !/\b(false|fake|misleading|lie)\b/i.test(said), said);
  await p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/pack-claims.png' : '/dev/null' }).catch(() => {});

  // one switch turns them off
  await p.click('#menuBtn'); await p.waitForTimeout(450); await p.click('#menuEdit'); await p.waitForSelector('#profDlg[open]', { timeout: 8000 });
  const chip = p.locator('#profScores .chip');
  check('the household sheet shows health scores as on', (await chip.count()) === 1 && (await chip.getAttribute('aria-pressed')) === 'true', await chip.count());
  await p.evaluate(() => { document.getElementById('secType').open = true; });
  await p.locator('#profHome button').first().click();
  await p.locator('#profAll .chip', { hasText: 'Peanuts' }).first().click();
  await chip.click();
  check('one tap turns them off', (await chip.getAttribute('aria-pressed')) === 'false');
  await p.click('#profSave'); await p.waitForTimeout(900); await p.reload(); await p.waitForTimeout(1200);
  const prof = await p.evaluate(async () => (await (await fetch('/api/items', { credentials: 'same-origin' })).json()).profile);
  check('kept after a reload', prof && prof.scores === false, JSON.stringify(prof && prof.scores));
  await scanCode('8901000002228');
  check('opposite: turned off, a scan shows no score', (await p.locator('.need .scorenum').count()) === 0);

  // the Food tab says they are off and turns them back on in one tap
  await p.evaluate(() => { location.hash = 'log'; }); await p.waitForTimeout(700);
  check('the Food tab says scores are off', /Scores are off/.test(await p.locator('#v-log').innerText()), await p.locator('#v-log').innerText());
  await p.locator('#v-log button', { hasText: 'Turn on health scores' }).click(); await p.waitForTimeout(1200);
  const prof2 = await p.evaluate(async () => (await (await fetch('/api/items', { credentials: 'same-origin' })).json()).profile);
  check('one tap there turns them on again', prof2 && prof2.scores === true, JSON.stringify(prof2 && prof2.scores));
  check('and the Food tab lists what was scanned, lowest first', /Scanned at home/.test(await p.locator('#v-log').innerText()) && (await p.locator('#v-log .scorepill').first().innerText()) === '21', await p.locator('#v-log').innerText());
  await p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/food-tab.png' : '/dev/null' }).catch(() => {});
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(500);

  // a scan now shows the score with its parts
  await scanCode('8901000002228');
  const sc = p.locator('.need .score');
  check('a scan shows the score out of 100', (await sc.count()) === 1 && /100\s*of 100/.test(await sc.innerText()), await p.locator('#v-today').innerText());
  check('with what it rests on', /Nutri-Score A/.test(await sc.innerText()) && /NOVA 1/.test(await sc.innerText()) && /Open Food Facts/.test(await sc.innerText()), await sc.innerText());
  check('opposite: a top score offers no better options', (await sc.locator('button', { hasText: 'Better options' }).count()) === 0);
  check('no sideways scroll on the result', await noScroll());
  await p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/health-scan.png' : '/dev/null' }).catch(() => {});

  // At home: the earlier scan carries its score, with flagged additives explained
  await p.evaluate(() => { location.hash = 'pantry'; }); await p.waitForTimeout(700);
  const choco = p.locator('.it', { hasText: 'Choco Crunch Cereal' });
  await choco.locator('.ihead').click(); await p.waitForTimeout(900);
  const panel = p.locator('#itemDlg .score').first();
  check('a thing at home shows its score on its page', /21\s*of 100/.test(await panel.innerText()), await panel.innerText());
  check('its page shows when it was bought and what is in it', /Bought /.test(await p.locator('#itemDlg').innerText()) && /From the pack with this barcode/.test(await p.locator('#itemDlg').innerText()), await p.locator('#itemDlg').innerText());
  check('opened, it shows the flagged additive and the body behind the flag', /E129 Allura red/.test(await panel.innerText()) && /\bEU\b/.test(await panel.innerText()), await panel.innerText());
  check('opposite: no verdict words', !/\b(unhealthy|junk|safe|bad for|toxic|calorie)\b/i.test(await panel.innerText()), await panel.innerText());
  await p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/health-item.png' : '/dev/null' }).catch(() => {});

  // better options
  await panel.locator('button', { hasText: 'Better options' }).click();
  await p.waitForSelector('#betterDlg[open]'); await p.waitForTimeout(900);
  const better = await p.locator('#betterDlg').innerText();
  check('better options show a higher-scored product from the same shelf', /Plain Oats/.test(better) && /100 of 100/.test(better), better);
  check('opposite: an option with an allergy at home is not shown', !/Peanut Oat Clusters/.test(better), better);
  check('an allergy home is told to check the label', /check the label/i.test(better), better);
  await p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/health-better.png' : '/dev/null' }).catch(() => {});
  await p.locator('#betterList button', { hasText: 'Add to list' }).first().click(); await p.waitForTimeout(900);
  check('one tap puts it on the list', /On your list/.test(await p.locator('#betterList').innerText()));
  const ex = await p.evaluate(async () => (await (await fetch('/api/items', { credentials: 'same-origin' })).json()).extras.map((x) => x.text));
  check('and it is really on the list', ex.some((t) => /plain oats/i.test(t)), JSON.stringify(ex));
  await p.click('#betterDlg [data-close]'); await p.waitForTimeout(400);
  await p.click('#itemDlg [data-close]'); await p.waitForTimeout(400);

  // the week's basket on Today, once three things count
  await post('/__sql', { sql: "INSERT INTO items (id, name, name_key, qty, unit, category, area, added) VALUES ('s1', 'Spinach', 'spinach', 1, 'pcs', 'Produce', 'Kitchen', '2026-12-18')" });
  await post('/__sql', { sql: "INSERT INTO purchases (name_key, bought, qty, unit) VALUES ('spinach', date('now', '-1 day'), 1, 'pcs')" });
  await p.evaluate(() => { location.hash = 'today'; }); await p.reload(); await p.waitForTimeout(1200);
  const card = p.locator('.card', { hasText: 'Your last 7 days of food' });
  check('Today shows the last 7 days once three things count', (await card.count()) === 1 && /average health score of \d+ of 100/.test(await card.innerText()) && /1 fresh fruit/.test(await card.innerText()), await card.innerText());
  check('the lower ones are listed with better options', /Choco Crunch Cereal/.test(await card.innerText()) && (await card.locator('button', { hasText: 'Better options' }).count()) >= 1, await card.innerText());
  check('no sideways scroll on Today', await noScroll());

  // turned off again: everything goes quiet
  await p.click('#menuBtn'); await p.waitForTimeout(450); await p.click('#menuEdit'); await p.waitForSelector('#profDlg[open]');
  await p.locator('#profScores .chip').click(); await p.click('#profSave'); await p.waitForTimeout(900);
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(500);
  check('opposite: turned off, the week card is gone', (await p.locator('.card', { hasText: 'Your last 7 days of food' }).count()) === 0);
  await p.evaluate(() => { location.hash = 'pantry'; }); await p.waitForTimeout(600);
  check('opposite: turned off, nothing at home shows a score', !/Score \d+/.test(await p.locator('#v-pantry').innerText()), await p.locator('#v-pantry').innerText());

  check('no script errors', errs.length === 0, errs.join(' | '));
  await b.close();
  const failed = R.filter((r) => !r[0]);
  for (const [ok, n, d] of R) console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? '  ' + d.slice(0, 300) : ''));
  console.log('\nHealth scores in the browser: ' + (R.length - failed.length) + ' of ' + R.length + ' checks pass');
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
