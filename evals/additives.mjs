// Additive ratings (24 Dec 2026). Every additive on the list has an answer: high, moderate or limited concern (each with who
// said it and a link), nothing counted against it, or not rated. Checks the written rule; each has its opposite.
//   node --no-warnings evals/additives.mjs
import fs from 'fs';
const src = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
const part = src.slice(src.indexOf('const SRC = {'), src.indexOf('// the one place the sum is done'));
const A = await import('data:text/javascript,' + encodeURIComponent(part + '\nexport { SRC, WATCH, ALL_ADDITIVES, REVIEWED, ratingOf, baseOf };'));
let pass = 0, total = 0;
const check = (name, ok, detail) => { total++; if (ok) pass++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + JSON.stringify(detail))); };
const rows = Object.entries(A.WATCH);
const bad = rows.filter(([, w]) => !['high', 'moderate', 'limited'].includes(w.level) || !/^https:\/\//.test(A.SRC[w.src] || '') || !w.why);
check('every rating has a level, a reason and a link', !bad.length, bad.map((r) => r[0]));
check('every additive number resolves to one answer', [...A.ALL_ADDITIVES.keys()].every((e) => ['high', 'moderate', 'limited', 'none', 'unrated'].includes(A.ratingOf(e))) && A.ALL_ADDITIVES.size > 500, A.ALL_ADDITIVES.size);
check('sodium nitrite high, sulphites moderate, sodium benzoate limited', A.ratingOf('e250') === 'high' && A.ratingOf('e223') === 'moderate' && A.ratingOf('e211') === 'limited');
check('a form of an additive takes its rating (e450i)', A.ratingOf('e450i') === 'moderate', A.ratingOf('e450i'));
check('opposite: e150a does not take the rating of e150d', A.ratingOf('e150a') !== 'moderate' && A.ratingOf('e150d') === 'moderate', A.ratingOf('e150a'));
check('opposite: sorbates, raised limit in 2019, are not counted', !['high', 'moderate', 'limited'].includes(A.ratingOf('e202')), A.ratingOf('e202'));
check('opposite: an additive nobody was checked for is "unrated", never "none"', A.ratingOf('e9999') === 'unrated');
const hit = (text) => rows.filter(([, w]) => w.rx.test(text)).map(([e]) => e).sort().join();
check('a US label written in words is read', hit('water, sodium benzoate (preservative), phosphoric acid, caramel color iv') === 'e150d,e211,e338', hit('water, sodium benzoate (preservative), phosphoric acid, caramel color iv'));
check('opposite: plain foods match nothing', hit('wheat flour, sugar, salt, sunflower oil, citric acid, ascorbic acid, amaranth seeds, baking soda') === '', hit('wheat flour, sugar, salt, sunflower oil, citric acid, ascorbic acid, amaranth seeds, baking soda'));
console.log('\nAdditive ratings: ' + pass + ' of ' + total + ' checks pass');
process.exit(pass === total ? 0 : 1);
