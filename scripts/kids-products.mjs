// Pulls the most popular packaged foods that families buy for children and the household, from Open Food Facts, into
// evals/kids/products.json: the test set for health scores (evals/kids/bench.mjs). Real label data only; nothing is made up.
// Data: Open Food Facts (https://world.openfoodfacts.org), Open Database Licence; see evals/kids/README.md.
//
//   node scripts/kids-products.mjs            (needs world.openfoodfacts.org reachable; about 60 requests, 1 every 6.5 s)
//   node scripts/kids-products.mjs --min=500
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = path.join(ROOT, 'evals/kids/products.json');
const MIN = Number((process.argv.find((a) => a.startsWith('--min=')) || '--min=500').slice(6));
const FIELDS = 'code,product_name,brands,quantity,countries_tags,categories_tags,categories_hierarchy,compared_to_category,nutriscore_grade,nutriscore_score,nova_group,additives_tags,labels_tags,allergens_tags,traces_tags,ingredients_text_en,ingredients_text,nutriments,unique_scans_n';
// what a family's basket holds for children and the household: breakfast, lunchbox, snacks, drinks, dinners, treats.
// Baby food and formula are in on purpose: Tote must not score them.
const SHELVES = [
  ['en:breakfast-cereals', 'breakfast'], ['en:cereal-bars', 'lunchbox'], ['en:biscuits', 'snacks'], ['en:crackers', 'lunchbox'],
  ['en:chips-and-fries', 'snacks'], ['en:popcorn', 'snacks'], ['en:yogurts', 'lunchbox'], ['en:cheeses', 'lunchbox'],
  ['en:fruit-juices', 'drinks'], ['en:flavoured-milks', 'drinks'], ['en:sodas', 'drinks'], ['en:plant-based-milks', 'drinks'],
  ['en:hazelnut-spreads', 'breakfast'], ['en:peanut-butters', 'breakfast'], ['en:jams', 'breakfast'], ['en:breads', 'breakfast'],
  ['en:instant-noodles', 'dinners'], ['en:pastas', 'dinners'], ['en:frozen-pizzas', 'dinners'], ['en:chicken-nuggets', 'dinners'],
  ['en:ketchup', 'dinners'], ['en:candies', 'treats'], ['en:chocolates', 'treats'], ['en:ice-creams', 'treats'],
  ['en:fruit-snacks', 'lunchbox'], ['en:compotes', 'lunchbox'], ['en:baby-foods', 'baby'], ['en:infant-formulas', 'baby'],
];
const COUNTRIES = [['en:united-states', 'US'], ['en:india', 'IN']];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = { 'user-agent': 'StockerAI/1.0 (household inventory tracker; test set for health scores)' };

const seen = new Map();
let asked = 0;
for (const [country, cc] of COUNTRIES) {
  for (const [shelf, use] of SHELVES) {
    const per = cc === 'US' ? 20 : 12; // India's catalogue is thinner; the gap is part of what the test measures
    const u = 'https://world.openfoodfacts.org/api/v2/search?categories_tags=' + encodeURIComponent(shelf) + '&countries_tags=' + encodeURIComponent(country) + '&fields=' + FIELDS + '&sort_by=unique_scans_n&page_size=' + per;
    let d = null;
    for (let i = 0; i < 3 && !d; i++) {
      try { const r = await fetch(u, { headers: UA }); asked++; if (r.ok) d = await r.json(); else await wait(15000); } catch (e) { await wait(15000); }
    }
    const got = (d && d.products) || [];
    let added = 0;
    for (const p of got) {
      if (!p.code || !p.product_name || seen.has(p.code)) continue;
      seen.set(p.code, { ...p, _shelf: shelf, _use: use, _country: cc });
      added++;
    }
    console.log(cc, shelf, got.length, 'found,', added, 'new; total', seen.size);
    await wait(6500); // Open Food Facts asks for at most 10 searches a minute
  }
}
const products = [...seen.values()];
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ source: 'Open Food Facts, https://world.openfoodfacts.org, Open Database Licence (ODbL)', pulled: new Date().toISOString(), asked, products }, null, 0));
console.log('\n' + products.length + ' products written to evals/kids/products.json (' + asked + ' requests)');
if (products.length < MIN) { console.log('fewer than ' + MIN + ': raise the per-shelf counts or add shelves'); process.exit(1); }
