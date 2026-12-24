// The health score of a receipt in a phone-sized browser, with a stand-in product database.
//   node --no-warnings evals/e2e/server.mjs 8824 &   then   node evals/receipt-score-audit.cjs
const { chromium } = require('playwright');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8824';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let n = 0, f = 0; const check = (name, ok) => { n++; if (!ok) f++; console.log((ok ? '  ok   ' : '  FAIL ') + name); };
  const wait = (ms) => p.waitForTimeout(ms);
  const api = (u, body) => p.evaluate(async ([u, body]) => (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), [u, body]);
  const P = (name, g, nova, more = {}) => ({ product_name: name, brands: 'Acme', ingredients_text: 'oats, salt', allergens_tags: [], nutriscore_grade: g, nova_group: nova, ...more });
  let shelf = {};
  const off = (list) => fetch(BASE + '/__off', { method: 'POST', body: JSON.stringify({ products: (shelf = Object.fromEntries(list.map((x, i) => [i + 1, { code: String(20000000 + i), ...x }]))) }) });
  await off([P('Oat Bar', 'a', 1), P('Oat Bar Plus', 'a', 2), P('Oat Bar Max', 'b', 2), P('Cola Drink', 'e', 4), P('Corn Chips', 'd', 4, { additives_tags: ['en:e951'] }), P('Bean Soup', 'b', 3), P('Mixed Snack', 'a', 1), P('Mixed Snack Fried', 'e', 4), P('Pinot Noir', 'd', 3, { categories_tags: ['en:alcoholic-beverages'] })]);
  await fetch(BASE + '/__script', { method: 'POST', body: JSON.stringify({ rules: [{ when: '*', plan: { actions: [{ action: 'add', name: 'Oat bars', quantity: 1, unit: 'pcs', sure: true }] } }] }) });
  await p.goto(BASE); await wait(800);
  await p.fill('#who', 'Asha'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await wait(1200);
  if (await p.locator('#helloDlg[open]').count()) { await p.click('#helloSkip'); await wait(400); }
  await api('/api/profile', { personas: ['family4'], adults: 2, kids: 1, members: [{ name: 'Aarav', kind: 'child', allergies: ['Peanuts'] }] });
  await p.reload(); await wait(1200);
  const scan = async (text) => { await p.click('#tellSnap'); await wait(300); await p.click('#capType'); await wait(300); await p.fill('#typeText', text); await p.click('#typeForm button[type=submit]'); await wait(3500); };
  await scan('Instacart\nAcme Oat Bar $3.99\nAcme Cola Drink $2.50\nAcme Corn Chips $4.00\nAcme Bean Soup $4.00\nAcme Mixed Snack $3.00\nAcme Zorb Puffs $3.00\nAcme Pinot Noir $9.00\nBananas $1.20\nTide Pods $12.00\nTotal $42.69');
  const box = p.locator('#rcScore');
  check('the receipt has a health score', await box.count() === 1);
  let t = await box.innerText();
  check('the number says how much it rests on', /About \d+ of 100\s+From 4 of 6 packaged foods/.test(t));
  check('guesses are called guesses, with the range', /All 4 are my guess, matched by name/.test(t) && /It could be \d+ to \d+/.test(t));
  const sum = t.match(/(\d+) \+ (\d+) \+ (\d+) = (\d+) of 100/);
  check('"Why" is on the card without a tap, and its parts add up to the number', /Why \d+\?/.test(t) && sum && Number(sum[1]) + Number(sum[2]) + Number(sum[3]) === Number(sum[4]) && t.includes('About ' + sum[4] + ' of 100'));
  check('it names what did it', /2 of 4 foods are ultra-processed/.test(t) && /Aspartame in acme corn chips/i.test(t) && /Acme corn chips pulls it down most/.test(t));
  const rows = await box.locator('.items > li').allInnerTexts();
  check('every food line is listed on its own, without a tap', rows.length === 8 && /Every item/.test(t));
  check('each row has its own score or says why not, lowest first', /Acme (corn chips|cola drink)[\s\S]*about 30/i.test(rows[0]) && rows.some((x) => /zorb puffs[\s\S]*no score/i.test(x)) && rows.some((x) => /pinot noir[\s\S]*not scored/i.test(x)) && rows.some((x) => /bananas[\s\S]*fresh/i.test(x)));
  const chips = box.locator('.items > li').filter({ hasText: /corn chips/i });
  await chips.locator('summary').click(); await wait(200); const c = await chips.innerText();
  check('one item shows what it is made of, its processing and its additive with the source', /Made of\s+oats, salt/i.test(c) && /NOVA group 4 of 4: ultra-processed/.test(c) && /Aspartame · has an official warning or ban/.test(c) && /daily limit unchanged/.test(c) && (await chips.locator('a[href*="who.int"]').count()) === 1);
  check('a better option can be looked for from the item', /Better options/.test(c));
  await chips.locator('summary').click();
  check('fresh food is said, and not in the number', /Plus 1 fresh fruit or vegetable/.test(t));
  const hide = process.env.SHOT && await p.addStyleTag({ content: '#toast,.toast,#tabbar,.tellbar,header{visibility:hidden!important}' });
  if (process.env.SHOT) await box.screenshot({ path: process.env.SHOT });
  await box.locator('summary', { hasText: 'How the number adds up' }).click(); await wait(200); t = await box.innerText();
  const m = t.match(/((?:\d+ \+ )+\d+) = (\d+)\. Divided by (\d+), that (?:is|rounds to) (\d+)/), nums = m ? m[1].split(' + ').map(Number) : [];
  check('the sum on the card adds up, and is the number shown', m && nums.length === 4 && nums.reduce((a, b) => a + b, 0) === Number(m[2]) && Math.round(m[2] / m[3]) === Number(m[4]) && t.includes('About ' + m[4] + ' of 100'));
  await box.locator('.items summary').evaluateAll((l) => l.forEach((s) => (s.parentNode.open = true))); await wait(200); t = await box.innerText();
  check('what is not counted is listed with its reason', /too far apart to guess/.test(t) && /No product with that name/.test(t));
  check('wine is never scored, detergent is not food', /I do not score baby food, formula, alcohol or supplements/.test(t) && /Not food, so left out: tide pods/.test(t));
  check('one food opens to its own points', /Nutri-Score E/.test(await box.innerText()) && /Points: /.test(await box.innerText()));
  check('no word that judges or clears a food', !/\b(?:unhealthy|junk|bad for|is safe|guilt)\b/i.test(t));
  check('no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SHOT) await box.screenshot({ path: process.env.SHOT.replace('.png', '-open.png') });
  check('each food links to its source', (await box.locator('a[href^="https://world.openfoodfacts.org/product/"]').count()) >= 4);
  await box.locator('summary', { hasText: 'Learn how scoring works' }).click(); await wait(800);
  // wait for the words themselves: a fixed pause was sometimes too short
  await p.waitForFunction(() => /It is not an official rule/.test(document.getElementById('rcScore').innerText), null, { timeout: 5000 }).catch(() => {});
  check('Learn says the mix is our own choice', /my own, with a source for each\. It is not an official rule/.test(await box.innerText()));
  if (process.env.SHOT) await box.screenshot({ path: process.env.SHOT.replace('.png', '-learn.png') });
  if (hide) await hide.evaluate((e) => e.remove());
  // a line the database could not match: scan its barcode (typed here), and the line takes that pack's score
  // the pack behind the barcode is named differently from the receipt line, so only the barcode can tie them
  await fetch(BASE + '/__off', { method: 'POST', body: JSON.stringify({ products: { ...shelf, 96385074: { code: '96385074', ...P('Puffed Corn', 'c', 3) } } }) });
  const zorb = box.locator('.items > li').filter({ hasText: /zorb puffs/i });
  await zorb.locator('details').first().evaluate((d) => (d.open = true)); await zorb.locator('button', { hasText: 'Scan barcode' }).click(); await wait(600);
  await p.fill('#codeInput', '96385074'); await p.click('#codeForm button[type=submit]'); await wait(1500);
  const after = (await box.locator('.items > li').filter({ hasText: /zorb puffs/i }).innerText());
  check('scanning its barcode gives that receipt line the pack\'s score', /your pack/i.test(after) && /\d+/.test(after) && !/no score/i.test(after));
  if (process.env.SHOT) await box.screenshot({ path: process.env.SHOT.replace('.png', '-linked.png') });
  await scan('Instacart\nAcme Oat Bar $3.99\nAcme Wump Puffs $3.00\nAcme Blip Things $3.00\nTotal $9.99'); t = await box.innerText();
  check('too little to go on: no number, and why', /Not enough to score yet/.test(t) && /1 of 3 packaged foods/.test(t) && !/About \d+ of 100/.test(t));
  if (process.env.SHOT) await box.screenshot({ path: process.env.SHOT.replace('.png', '-few.png') });
  await api('/api/profile', { personas: ['family4'], adults: 2, kids: 1, scores: false }); await p.reload(); await wait(1200);
  await scan('Instacart\nAcme Oat Bar $3.99\nAcme Cola Drink $2.50\nAcme Bean Soup $4.00\nAcme Pretzel Bag $1.00\nTotal $11.49');
  check('scores turned off: no receipt score, ingredients still there', await box.count() === 0 && await p.locator('#ingBox').count() === 1);
  check('no page errors ' + errs.join(), !errs.length);
  console.log(`Receipt score walk: ${n - f} of ${n}`); await b.close(); process.exit(f ? 1 : 0);
})();
