// Screenshots of the health score card for a few real products, as a person sees it after scanning, and the card's text.
//   node --no-warnings evals/e2e/server.mjs 8831 &   then   node evals/health/cards.cjs <out-prefix>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8831';
const OUT = process.argv[2] || '/tmp/health-card';
const RAW = JSON.parse(fs.readFileSync(path.join(__dirname, 'real-products.json')));
const PICK = [/Quaker/, /Cheerios/, /Diet Coke/, /Haldiram/, /Maggi Masala Noodles/];
(async () => {
  const ctl = async (u, body) => (await fetch(BASE + u, { method: 'POST', body: JSON.stringify(body) })).json();
  const off = {};
  for (const x of RAW) off[x.code] = { code: x.code, product_name: x.product_name, brands: x.brands, quantity: x.quantity, nutriscore_grade: x.nutriscore_grade, nova_group: x.nova_group == null ? '' : x.nova_group, additives_tags: x.additives_tags || [], ingredients_text_en: x.ingredients_text || '', categories_tags: x.categories_tags || [], categories_hierarchy: x.categories_tags || [], allergens_tags: [], traces_tags: [], labels_tags: [], nutriments: {} };
  await ctl('/__off', { products: off });
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await ctl('/__script', { rules: RAW.map((x) => ({ when: esc(x.product_name.slice(0, 40)), plan: { intent: 'update', actions: [{ action: 'add', name: x.product_name.slice(0, 60), quantity: 1, quantityKnown: true, unit: 'pcs', area: 'Kitchen', category: 'Pantry' }] } })) });
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  await p.goto(BASE); await p.waitForTimeout(700);
  await p.fill('#who', 'Asha'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await p.waitForTimeout(1200);
  if (await p.locator('#helloDlg[open]').count()) { await p.click('#helloSkip'); await p.waitForTimeout(400); }
  const texts = {};
  for (const re of PICK) {
    const x = RAW.find((r) => re.test(r.label));
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await p.evaluate(() => document.getElementById('codeDlg').showModal());
    await p.fill('#codeInput', x.code); await p.click('#codeForm button[type=submit]'); await p.waitForTimeout(1500);
    const card = p.locator('.need .score').first();
    const name = x.label.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '');
    if (await card.count()) { await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: OUT + '-' + name + '.png' }); texts[x.label] = (await card.innerText()).replace(/\n+/g, ' | '); }
    else texts[x.label] = '(no score card)';
    const done = p.locator('.need button', { hasText: 'Done' }).first(); if (await done.count()) await done.click();
  }
  fs.writeFileSync(OUT + '.json', JSON.stringify(texts, null, 1));
  console.log(JSON.stringify(texts, null, 1));
  await b.close();
})();
