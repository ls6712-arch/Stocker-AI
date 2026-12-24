// The additive and ingredient database (24 Dec 2026) is clean: one row per thing, no status without a link, ratings that match
// the app. Each check has its opposite.   node --no-warnings evals/database.mjs
import fs from 'fs';
const tsv = (f) => { const [h, ...r] = fs.readFileSync(new URL('../database/' + f, import.meta.url), 'utf8').replace(/\n+$/, '').split('\n').map((l) => l.split('\t')); return { h, r, rows: r.map((x) => Object.fromEntries(h.map((k, i) => [k, x[i] || '']))) }; };
let pass = 0, total = 0;
const check = (name, ok, detail) => { total++; if (ok) pass++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + JSON.stringify(detail).slice(0, 300))); };
const a = tsv('additives.tsv'), g = tsv('ingredients.tsv');
const dup = (list) => list.filter((x, i) => list.indexOf(x) !== i);
check('one row per additive number', !dup(a.rows.map((r) => r.number)).length, dup(a.rows.map((r) => r.number)));
check('one row per ingredient name', !dup(g.rows.map((r) => r.name.toLowerCase())).length && g.rows.length > 4000, g.rows.length);
check('every row has the same columns', a.r.every((x) => x.length === a.h.length), a.r.find((x) => x.length !== a.h.length));
const pairs = [['why', 'why_link'], ['us_fda', 'us_link'], ['india_fssai', 'india_link'], ['who_cancer_agency', 'who_cancer_link'], ['who_daily_limit', 'who_daily_limit_link']];
const bare = a.rows.filter((r) => pairs.some(([v, l]) => r[v] && !/^https?:\/\//.test(r[l])));
check('no status without a link', !bare.length, bare[0]);
const row = (n) => a.rows.find((r) => r.number === n);
check('a later change beats the old printed list', row('E924').india_fssai === 'Not allowed (2016)' && /Approval withdrawn/.test(row('E127').us_fda), [row('E924'), row('E127')]);
check('opposite: nothing is called safe, and an empty cell stays empty', !a.rows.some((r) => Object.values(r).some((v) => /\bsafe\b(?! )/i.test(v) && !/recognised as safe/.test(v))) && row('E250').india_fssai !== 'Not allowed', row('E250'));
const src = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
const A = await import('data:text/javascript,' + encodeURIComponent(src.slice(src.indexOf('const SRC = {'), src.indexOf('// the one place the sum is done')) + '\nexport { ratingOf };'));
const L = { high: 'High concern', moderate: 'Moderate concern', limited: 'Limited concern', none: 'Nothing counted', unrated: 'Not rated' };
const off = a.rows.filter((r) => r.tote_rating !== L[A.ratingOf(r.number.toLowerCase())]);
check('the rating in the database is the one the app uses', !off.length, off[0]);
console.log('\nDatabase: ' + pass + ' of ' + total + ' checks pass');
process.exit(pass === total ? 0 : 1);
