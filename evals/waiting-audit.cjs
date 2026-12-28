// Waiting, arriving and leaving, at phone width on the stand-in server. The rules being held to: one line that stays true while it
// shows, the photo stays up, the wait can be left without losing it, a warning stands above the score, a failure says so.
//   node --no-warnings evals/e2e/server.mjs 8827 &   then   node evals/waiting-audit.cjs
const { chromium } = require('playwright');
const BASE = process.env.E2E_URL || 'http://127.0.0.1:8827';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const R = [], check = (name, ok, detail) => R.push([!!ok, name, ok ? '' : String(detail == null ? '' : JSON.stringify(detail)).slice(0, 300)]);
  const wait = (ms) => p.waitForTimeout(ms), seen = (s) => p.locator(s).isVisible(), text = async (s) => (await p.textContent(s)) || '';
  const ctl = async (u, body) => (await fetch(BASE + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const slow = (url, ms, times = 1) => p.route(url, async (r) => { await new Promise((z) => setTimeout(z, ms)); await r.continue(); }, { times });
  const closeAll = () => p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  const pick = async () => { await p.locator('#billFile').setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: png }); await wait(500); if (await p.locator('#licDlg[open]').count()) { await p.click('#licOk'); await wait(500); } };
  const receipt = (names) => ctl('/__script', { rules: [{ when: '*', plan: { intent: 'update', store: 'Shop', actions: names.map((name) => ({ action: 'add', name, note: '', inferred: false, quantity: 1, quantityKnown: true, unit: 'pcs', area: 'Kitchen', category: 'Pantry', expiryDate: '', shelfLifeDays: 20, daysToFinish: 14, price: 2, warn: '' })) } }] });

  await p.goto(BASE); await wait(700);
  check('signed out, the passcode screen is not covered by grey shapes', (await seen('#gate')) && !(await seen('#boot')));
  await p.fill('#who', 'Sush'); await p.fill('#pin', 'test1234'); await p.click('#gateForm button'); await wait(1500); await closeAll();
  await slow('**/api/items', 1500); await p.reload(); await wait(700);
  check('a slow first answer shows grey shapes', await seen('#boot'));
  await wait(2000); check('and they go once the app is in', !(await seen('#boot'))); await closeAll();

  await receipt(['Milk', 'Eggs', 'Spinach']); await slow('**/api/scan/bill', 14000); await pick();
  const first = await text('#busyMsg');
  check('the wait names what it is doing', first === 'Reading your receipt', first);
  check('the photo just taken stays on screen', await seen('#busyPhoto'));
  await wait(8000); check('the line does not change on a timer', (await text('#busyMsg')) === first);
  await wait(2500); check('after ten seconds it says it is taking longer', /Still working/.test(await text('#busySub')), await text('#busySub'));
  await p.click('#busyAway'); await wait(400);
  check('the wait folds into a strip', (await seen('#busyStrip')) && !(await seen('#busy')));
  await p.click('[data-tab=list]'); await wait(300); check('the rest of the app can be used', await seen('#v-list'));
  await p.click('#busyStrip'); await wait(300); check('the strip opens the wait again', await seen('#busy'));
  await p.click('#busyAway'); await pick(); check('a second photo is refused in words, not silently', /Still working on the last one/.test(await text('#toastMsg')), await text('#toastMsg'));
  await wait(5000);
  check('the answer arrives and the strip goes', !(await seen('#busyStrip')) && !(await seen('#busy')));
  check('it does not pull you away from what you were doing', (await seen('#v-list')) && !(await seen('#v-today')));
  check('it offers to show you', (await text('#toastBtn')) === 'Show', await text('#toastBtn'));
  await p.click('#toastBtn'); await wait(500); check('and it is on Today', (await seen('#v-today')) && /Spinach/.test(await text('#v-today')));
  await receipt(['Bread']); await slow('**/api/scan/bill', 1500); await closeAll(); await pick(); await wait(3000);
  check('a wait left up lands on Today by itself, with Undo', (await seen('#v-today')) && /Bread/.test(await text('#v-today')) && (await text('#toastBtn')) === 'Undo', await text('#toastBtn'));

  await p.route('**/api/scan/bill', (r) => r.fulfill({ status: 500, json: { error: 'server' } }), { times: 1 }); await closeAll(); await pick(); await wait(800);
  check('a failure takes the wait away and says nothing changed', !(await seen('#busy')) && /Nothing was changed/.test(await text('#toastMsg')), await text('#toastMsg'));

  const product = (label) => ({ check: true, code: '123', name: 'Pretzel sandwich', brand: 'Sample', size: '40 g', ingredients: 'wheat flour, peanuts, salt', label, health: { score: 38, band: 'Poor', parts: [] }, facts: { list: true, per100: { salt: 1.8 } } });
  const scanWith = async (d) => { await closeAll(); await p.route('**/api/scan/barcode**', (r) => r.fulfill({ json: d }), { times: 1 }); await p.evaluate(() => { document.getElementById('capDlg').showModal(); document.getElementById('capCode').click(); }); await wait(600); await p.fill('#codeDlg input[inputmode=numeric]', '0123456789012'); await p.keyboard.press('Enter'); await wait(900); };
  await scanWith(product({ status: 'warn', text: 'Contains peanuts, for Leo.' }));
  const order = await p.evaluate(() => [...document.querySelectorAll('.checked > *')].map((e) => e.className.split(' ')[0]));
  check('a warning stands above the product and its score', order.indexOf('verdict') === 0 && order.indexOf('pk-top') === 1, order);
  check('the score has a bar of its length', (await p.getAttribute('.scorebar i', 'style')).includes('38%'));
  await scanWith(product({ status: 'ok', text: 'Nothing you avoid is listed.' }));
  const calm = await p.evaluate(() => [...document.querySelectorAll('.checked > *')].map((e) => e.className.split(' ')[0]));
  check('with no warning the product comes first', calm[0] === 'pk-top' && calm.indexOf('verdict') > 1, calm);

  await closeAll(); await p.evaluate(() => fetch('/api/extras', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'foil' }) }));
  await p.reload(); await wait(1200); await closeAll(); await p.click('[data-tab=list]'); await wait(500);
  const ticks = await p.locator('#v-list button.check').count(); check('there is a list row to tick', ticks > 0);
  await p.locator('#v-list button.check').first().click(); await wait(100);
  check('a ticked row slides out first', (await p.locator('#v-list .leaving').count()) === 1);
  await wait(1500); check('then it is gone, with Undo', !/foil/i.test(await text('#v-list')) && (await seen('#toastBtn')), await text('#v-list'));
  await p.click('#toastBtn'); await wait(1000); check('Undo brings it back', /foil/i.test(await text('#v-list')));
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.locator('#v-list button.check').first().click(); await wait(80);
  check('with less motion nothing slides', (await p.locator('.leaving').count()) === 0);

  check('no script errors', !errs.length, errs);
  for (const [ok, name, detail] of R) console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
  console.log(R.filter((r) => r[0]).length + ' of ' + R.length + ' waiting checks pass');
  await b.close(); process.exit(R.every((r) => r[0]) ? 0 : 1);
})();
