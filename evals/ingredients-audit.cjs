// The receipt ingredient card in a phone-sized browser, with a stand-in product database.
//   node --no-warnings evals/e2e/server.mjs 8823 &   then   node evals/ingredients-audit.cjs
const { chromium } = require('playwright');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8823';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let n = 0, f = 0; const check = (name, ok) => { n++; if (!ok) f++; console.log((ok ? '  ok   ' : '  FAIL ') + name); };
  const wait = (ms) => p.waitForTimeout(ms);
  const api = (u, body) => p.evaluate(async ([u, body]) => (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), [u, body]);
  await fetch(BASE + '/__off', { method: 'POST', body: JSON.stringify({ products: {
    1: { product_name: 'Granola Bar', brands: 'Nature Valley', ingredients_text: 'oats, peanuts, sugar, soy lecithin', allergens_tags: ['en:peanuts'] },
    2: { product_name: 'Goldfish Crackers', brands: 'Pepperidge Farm', ingredients_text: 'wheat flour, cheddar cheese, salt', allergens_tags: [] } } }) });
  await fetch(BASE + '/__script', { method: 'POST', body: JSON.stringify({ rules: [{ when: '*', plan: { actions: [{ action: 'add', name: 'Granola bars', quantity: 1, unit: 'pcs', sure: true }, { action: 'add', name: 'Crackers', quantity: 1, unit: 'pcs', sure: true }] } }] }) });
  await p.goto(BASE); await wait(800);
  await p.fill('#who', 'Asha'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await wait(1200);
  if (await p.locator('#helloDlg[open]').count()) { await p.click('#helloSkip'); await wait(400); }
  await api('/api/profile', { personas: ['family4'], adults: 2, kids: 1, members: [{ name: 'Aarav', kind: 'child', allergies: ['Peanuts'] }] });
  await p.reload(); await wait(1200);
  await p.click('#tellSnap'); await wait(300); await p.click('#capType'); await wait(300);
  await p.fill('#typeText', 'Instacart\nNature Valley Granola Bar $3.99\nGoldfish Crackers $2.50\nAcme Zorb Puffs $4.00\nTotal $10.49');
  await p.click('#typeForm button[type=submit]'); await wait(3000);
  const box = p.locator('#ingBox');
  check('the card has an ingredients section', await box.count() === 1);
  const t = (await box.count()) ? await box.innerText() : '';
  check('the peanut bar is flagged for the child', /contains peanuts, for Aarav/.test(t));
  check('it says the match is by name', /Matched by name/.test(t));
  check('the unknown product is not checked', /Not checked \(1\)/.test(t));
  check('nothing is called safe', !/\bis safe\b/i.test(t.replace('nothing here means a food is safe', '')));
  check('no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  check('no page errors ' + errs.join(), !errs.length);
  if (await box.count()) await box.screenshot({ path: process.env.SHOT || '/tmp/ing.png' });
  console.log(`Receipt ingredients walk: ${n - f} of ${n}`); await b.close(); process.exit(f ? 1 : 0);
})();
