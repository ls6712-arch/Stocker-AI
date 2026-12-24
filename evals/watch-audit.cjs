// Browser walk-through of the Ingredient watch card, at phone width, on the e2e harness (real Worker, real SQLite, stand-in
// model and a stand-in product database). A pack with no Nutri-Score gets a card with a band and the points behind it, never a
// number out of 100; a pack with a Nutri-Score keeps its official score. Each check has its opposite.
//   npm run test:watch:browser
const { chromium } = require('playwright');
const PORT = 8817, URL = 'http://127.0.0.1:' + PORT + '/';
const base = { quantity: '100 g', nutriscore_grade: 'unknown', allergens_tags: [], traces_tags: [], nutriments: {} };
const P = {
  8901000009814: { ...base, code: '8901000009814', product_name: 'Masala Noodles', brands: 'Noodlo', nova_group: 4, additives_tags: ['en:e150d', 'en:e412', 'en:e451', 'en:e635', 'en:e330'], ingredients_text_en: '', categories_tags: ['en:noodles'] },
  8901000009821: { ...base, code: '8901000009821', product_name: 'Cashew Cookies', brands: 'Bakeo', nova_group: 4, additives_tags: ['en:e322', 'en:e471', 'en:e500'], ingredients_text_en: 'refined wheat flour (maida), edible vegetable oil, sugar, cashew nuts, emulsifier (e322, e471), raising agents (e500)', categories_tags: ['en:biscuits'] },
  8901000009838: { ...base, code: '8901000009838', product_name: 'Rolled Oats', brands: 'Field', nutriscore_grade: 'a', nova_group: 1, additives_tags: [], ingredients_text_en: 'whole grain rolled oats', categories_tags: ['en:cereals'], compared_to_category: 'en:cereals' },
  8901000009845: { ...base, code: '8901000009845', product_name: 'Baby Cereal', brands: 'Little', nova_group: 4, additives_tags: ['en:e322'], ingredients_text_en: 'wheat, sugar, flavouring', categories_tags: ['en:baby-foods', 'en:baby-cereals'] },
  8901000009852: { ...base, code: '8901000009852', product_name: 'Plain Rice', brands: 'Grain', additives_tags: [], ingredients_text_en: 'rice', categories_tags: ['en:rices'] },
};
const post = (path, body) => fetch('http://127.0.0.1:' + PORT + path, { method: 'POST', body: JSON.stringify(body) });
(async () => {
  await post('/__off', { products: P });
  const plan = (name) => ({ actions: [{ action: 'add', name, quantity: 1, unit: 'pcs', area: 'Kitchen', category: 'Pantry', sure: true }] });
  await post('/__script', { rules: ['Masala Noodles', 'Cashew Cookies', 'Rolled Oats', 'Baby Cereal', 'Plain Rice'].map((n) => ({ when: n.split(' ')[0], plan: plan(n) })) });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const R = [], check = (name, ok, detail) => R.push([!!ok, name, ok ? '' : String(detail ?? '')]);
  // scan, then wait until the page shows this pack's own result (its name on the Today card), not a fixed pause
  const scanCode = async (code, name) => { await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await p.evaluate(() => document.getElementById('codeDlg').showModal()); await p.fill('#codeInput', code); await p.click('#codeForm button[type=submit]'); await p.waitForSelector('.checked .btn.primary', { timeout: 9000 }).catch(() => {}); await p.locator('.checked .btn.primary', { hasText: 'Add to my home' }).click({ timeout: 3000 }).catch(() => {});
    await p.waitForFunction((n) => document.getElementById('v-today') && document.getElementById('v-today').innerText.indexOf(n) >= 0, name, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(500); };
  const noScroll = () => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const shot = (n) => p.screenshot({ path: (process.env.SHOT_DIR || '/dev/null') + (process.env.SHOT_DIR ? '/' + n + '.png' : '') }).catch(() => {});

  await p.goto(URL); await p.fill('#who', 'Sush'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await p.waitForSelector('#helloDlg[open]', { timeout: 8000 });
  await p.click('#helloSkip'); await p.waitForTimeout(450);

  // numbers only: no ingredient text on file (the Maggi case)
  await scanCode('8901000009814', 'Masala Noodles');
  // the additives-in-plain-words block shares the .score class, so the watch card is the one that names itself
  let sc = p.locator('.need .score', { hasText: 'Ingredient watch' });
  let t = await sc.innerText().catch(() => '');
  check('a pack with no Nutri-Score still gets a card', (await sc.count()) === 1, await p.locator('#v-today').innerText());
  check('it is named Ingredient watch and shows a band', /Ingredient watch: Many processing markers/.test(t), t);
  check('opposite: it shows no number out of 100', (await p.locator('.need .scorenum').count()) === 0 && !/\d+\s*of 100\b/.test(t.replace(/no score out of 100/i, '')), t);
  check('it says it is an estimate with no nutrition figures', /estimate/i.test(t) && /no nutrition figures/i.test(t), t);
  check('it says it read the additive numbers', /additive numbers on the pack/i.test(t), t);
  check('every marker shows its point (+1) and the total adds up', /Colour\s+E150D\s*·\s*\+1/.test(t) && /Thickener/.test(t) && /Flavour enhancer\s+E635\s*·\s*\+1/.test(t) && /Points: 1 \+ 1 \+ 1 \+ 1 = 4/.test(t), t);
  check('opposite: no verdict words, no calories', !/\b(healthy|unhealthy|junk|safe|unsafe|bad|calories?)\b/i.test(t), t);
  check('opposite: no "Better options" button on an estimate', (await sc.locator('button', { hasText: 'Better options' }).count()) === 0);
  check('it says the list itself is not on file', /list itself is not on file/i.test(t), t);
  check('no sideways scroll', await noScroll());
  await shot('watch-numbers');

  // a list in English with a few markers
  await scanCode('8901000009821', 'Cashew Cookies');
  sc = p.locator('.need .score', { hasText: 'Ingredient watch' }).first(); t = await sc.innerText().catch(() => '');
  check('a pack with a list reads it: three points is "Many processing markers"', /Many processing markers \(3 points\)/.test(t) || /Ingredient watch: Many processing markers/.test(t), t);
  check('refined flour first and sugar early are said, one point each', /Refined flour first/.test(t) && /Sugar in the first three/.test(t) && /Emulsifier/.test(t), t);
  check('the points add up on the card: 1 + 1 + 1 = 3', /Points: 1 \+ 1 \+ 1 = 3\./.test(t), t);
  await shot('watch-list');

  // official score unchanged
  await scanCode('8901000009838', 'Rolled Oats');
  sc = p.locator('.need .score').first(); t = await sc.innerText().catch(() => '');
  check('opposite: a pack with a Nutri-Score keeps its official score out of 100', (await p.locator('.need .scorenum').count()) === 1 && /100\s*of 100/.test(t) && !/Ingredient watch/.test(t), t);

  // not read at all: baby food
  await scanCode('8901000009845', 'Baby Cereal');
  t = await p.locator('#v-today').innerText();
  check('opposite: baby food gets no score and no Ingredient watch', !/Ingredient watch/.test(t) && (await p.locator('.need .scorenum').count()) === 0, t);

  // a single plain ingredient: a safe-to-say "few"
  await scanCode('8901000009852', 'Plain Rice');
  t = await p.locator('.need .score', { hasText: 'Ingredient watch' }).first().innerText().catch(() => '');
  check('a plain one-ingredient pack reads "Few processing markers" with 0 points', /Few processing markers/.test(t) && /Points: 0/.test(t), t);

  // scores off: nothing shown
  await p.click('#menuBtn'); await p.waitForTimeout(450); await p.click('#menuEdit'); await p.waitForSelector('#profDlg[open]', { timeout: 8000 });
  await p.evaluate(() => { document.getElementById('secType').open = true; });
  await p.locator('#profHome button').first().click();
  await p.locator('#profAll .chip', { hasText: 'Peanuts' }).first().click();
  await p.locator('#profScores .chip').click(); await p.click('#profSave'); await p.waitForTimeout(900);
  await scanCode('8901000009814', 'Masala Noodles');
  check('opposite: with scores turned off, the Ingredient watch is not shown either', !/Ingredient watch/.test(await p.locator('#v-today').innerText()) && (await p.locator('.need .scorenum').count()) === 0, await p.locator('#v-today').innerText());
  check('no script errors', errs.length === 0, errs.join(' | '));

  await b.close();
  const failed = R.filter((r) => !r[0]);
  R.forEach((r) => console.log((r[0] ? '  ok   ' : '  FAIL ') + r[1] + (r[0] ? '' : '  -> ' + r[2].slice(0, 300))));
  console.log('\nIngredient watch in the browser: ' + (R.length - failed.length) + ' of ' + R.length + ' checks pass');
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
