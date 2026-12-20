// Receipts in a phone-sized browser, through the screen, on an empty home (20 Dec 2026). Each step checks what the person sees
// AND how the home ends up.
//   node --no-warnings evals/e2e/server.mjs 8822 &   then   E2E_URL=http://127.0.0.1:8822 node evals/receipts/audit.cjs
const { chromium } = require('playwright');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8822';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const R = [], check = (name, ok, detail) => { R.push(!!ok); console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(detail).slice(0, 300))); };
  const wait = (ms) => p.waitForTimeout(ms);
  const ctl = async (u, body) => (await fetch(BASE + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
  const sql = (q, a) => ctl('/__sql', { sql: q, args: a });
  const api = (m, u, bd) => p.evaluate(async ([m, u, bd]) => { const r = await fetch(u, { method: m, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: bd ? JSON.stringify(bd) : undefined }); return r.json().catch(() => ({})); }, [m, u, bd]);
  const closeAll = async () => { for (let i = 0; i < 4 && (await p.locator('dialog[open]').count()); i++) { await p.keyboard.press('Escape'); await wait(200); } };
  const paste = async (text) => {
    await closeAll(); await p.click('#tellSnap'); await wait(300); await p.click('#capType'); await wait(300);
    await p.fill('#typeText', text); await p.click('#typeForm button[type=submit]'); await wait(1800);
    if (await p.locator('#licDlg[open]').count()) { await p.click('#licOk'); await wait(1800); }
  };
  const pill = async (name) => { await closeAll(); await p.click('[data-tab=pantry]'); await wait(400); const h = p.locator('.ihead', { hasText: name }).first(); return (await h.count()) ? ((await h.locator('.pill.bad').allTextContents()).join(' ') || '(no warning)') : '(not at home)'; };

  await p.goto(BASE); await wait(800);
  await p.fill('#who', 'Asha'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await wait(1200);
  if (await p.locator('#helloDlg[open]').count()) { await p.click('#helloSkip'); await wait(400); }
  await closeAll();
  await api('POST', '/api/profile', { personas: ['family4'], adults: 2, kids: 1, members: [{ name: 'Aarav', kind: 'child', allergies: ['Peanuts'] }] });

  console.log('1. A kirana bill typed in, with no AI allowance left');
  await sql("INSERT OR REPLACE INTO settings (k, v) VALUES ('aiq', ?)", [new Date().toISOString().slice(0, 10)]);
  await ctl('/__script', { rules: [{ when: '*', fail: 'quota' }] });
  await paste('Sri Balaji Kirana & General Stores\nAtta 10kg - Rs 420\nGroundnut oil 5L - Rs 950\nJaggery 1kg - Rs 60\nTotal Rs 1430\nThank you visit again');
  const toast = (await p.locator('#toast, .toast').first().textContent().catch(() => '')) || '';
  check('The toast says what was put away', /added 3 things/i.test(toast), toast);
  const items = await sql('SELECT name, qty, unit, warn FROM items ORDER BY name');
  check('At home: atta 10 kg, cooking oil 5 L, jaggery 1 kg, and nothing from the total or the thank-you line', items.length === 3 && items.some((x) => /atta/i.test(x.name) && x.qty === 10) && items.some((x) => /oil/i.test(x.name) && x.qty === 5 && x.unit === 'L'), items);
  let w = await pill('Cooking Oil');
  check('On At home, the groundnut oil (shown as Cooking Oil) carries a peanut warning for Aarav', /peanut/i.test(w), w);
  w = await pill('Atta');
  check('...and the atta carries none', w === '(no warning)', w);
  await p.screenshot({ path: '/tmp/receipts-audit-1.png' });

  console.log('2. Undo takes the whole bill back');
  await closeAll(); await p.click('[data-tab=today]'); await wait(300);
  await paste('Sri Balaji Kirana\nJaggery 1kg - Rs 60\nTotal Rs 60');
  const undo = p.locator('#toast button, .toast button', { hasText: 'Undo' }).first();
  if (await undo.count()) { await undo.click(); await wait(1200); }
  const jag = await sql("SELECT qty FROM items WHERE name LIKE 'Jaggery%'");
  check('Undo on the toast puts the jaggery back to 1 kg', jag.length === 1 && jag[0].qty === 1, jag);

  console.log('3. A pasted Instacart order, read by the (stand-in) model');
  await sql("DELETE FROM settings WHERE k = 'aiq'");
  await api('POST', '/api/extras', { text: 'Eggs', whole: true });
  const A = (name, quantity, unit, price) => ({ action: 'add', name, note: '', inferred: false, quantity, quantityKnown: true, unit, area: 'Kitchen', category: 'Other', expiryDate: '', shelfLifeDays: 0, daysToFinish: 14, price, warn: '' });
  await ctl('/__script', { rules: [{ when: '*', plan: { intent: 'update', store: 'Instacart', purchaseDate: '', currency: 'USD', actions: [A('Eggs', 24, 'pcs', 7.98), A("Reese's Peanut Butter Cups", 6, 'pcs', 6.49), A('Spaghetti', 16, 'oz', 1.99)] } }] });
  await paste("Instacart\nYour order from Safeway\nLucerne Large Eggs\n12 ct · Qty 2\n$7.98\nReese's Peanut Butter Cups\n1.5 oz x 6\n$6.49\nBarilla Spaghetti\n16 oz\n$1.99\nService fee $3.49\nDriver tip $5.00\nDeliver to 12 Oak St Apt 4B, Jersey City NJ 07302\nPhone: (732) 555-0177");
  const seen = await ctl('/__seen');
  check('The address and the phone number never reached the model', seen.length >= 1 && !seen.some((s) => /12 Oak|07302|555-0177/.test(s.said + s.sys)), seen.map((s) => s.said.slice(-160)));
  w = await pill('Peanut Butter Cups');
  check("Reese's Peanut Butter Cups carry a peanut warning", /peanut/i.test(w), w);
  const list = (await sql('SELECT text FROM extras')).map((x) => x.text);
  check('Eggs came off the shopping list once bought', !list.some((t) => /eggs/i.test(t)), list);
  const names = (await sql('SELECT name FROM items')).map((x) => x.name);
  check('No fee, tip or address landed at home', !names.some((n) => /fee|tip|oak|deliver/i.test(n)), names);
  await p.screenshot({ path: '/tmp/receipts-audit-2.png' });

  check('No errors on the page', !errs.length, errs);
  await b.close();
  const ok = R.filter(Boolean).length;
  console.log('\nReceipts in the browser: ' + ok + ' of ' + R.length + ' checks pass');
  process.exit(ok === R.length ? 0 : 1);
})();
