// A month of dinners in simulated homes: does deciding dinner Tote's way use more fresh food in time, and repeat less?
// Homes made by code, not people. Every rule about what they buy and eat is an assumption, listed here. It shows what the
// ranking does mechanically; it says nothing about whether people come back.
//   - shop every 5 to 8 days: 6 to 10 fresh things (keep 4 to 9 days) and 5 to 8 that keep; staples never run out
//   - cook dinner on 5 days of 7, from Tote's own dinners; a cooked dish uses one of each fresh thing it needs
//   - everything fresh not used by its date is thrown away
// Policies: "any" picks a dinner at random among those needing the fewest things to buy; "tote" is the planner as shipped.
import { loadAgent } from './load.mjs';
const A = await loadAgent(['planMeals', 'matchDishes', 'STARTERS']);
const HOMES = Number((process.argv.find((a) => a.startsWith('--homes=')) || '=300').split('=')[1]), DAYS = 28, D0 = '2026-12-01';
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const FRESH = [['Spinach', 5], ['Tomatoes', 7], ['Chicken Breast', 3], ['Paneer', 8], ['Broccoli', 6], ['Mushrooms', 6], ['Cauliflower', 7], ['Bell Pepper', 8], ['Cucumber', 7], ['Green Beans', 6], ['Cream', 8], ['Ground Beef', 3], ['Salmon', 2], ['Carrots', 9], ['Lemon', 9]];
const KEEPS = ['Pasta', 'Rice', 'Onion', 'Garlic', 'Tortillas', 'Canned Beans', 'Chickpeas', 'Potatoes', 'Peas', 'Cheese', 'Eggs'];
const rng = (seed) => () => ((seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) | 0), ((seed ^ (seed >>> 13)) >>> 0) / 4294967296);
const dinners = A.STARTERS.filter((d) => d.slot === 'dinner');
function month(seed, policy) {
  const shopR = rng(seed * 7 + 1), pickR = rng(seed * 13 + 5), cookR = rng(seed * 17 + 3);
  let stock = [], next = 0, plan = {}, bought = 0, wasted = 0, need = 0, meals = 0; const cooked = [];
  const every = 5 + Math.floor(shopR() * 4);
  for (let n = 0; n < DAYS; n++) {
    const day = add(D0, n);
    const gone = stock.filter((r) => r.expiry && r.expiry < day); wasted += gone.length; stock = stock.filter((r) => !gone.includes(r));
    if (n === next) {
      next += every;
      const some = (list, k) => list.map((x) => [shopR(), x]).sort((a, b) => a[0] - b[0]).slice(0, k).map((x) => x[1]);
      for (const [name, keep] of some(FRESH, 6 + Math.floor(shopR() * 5))) { bought++; stock.push({ name, qty: 1, unit: 'pcs', expiry: add(day, keep) }); }
      stock = stock.filter((r) => r.expiry); for (const name of some(KEEPS, 8)) stock.push({ name, qty: 9, unit: 'pcs', expiry: null });
    }
    if (cookR() > 5 / 7) continue;
    const dishes = A.matchDishes(dinners, stock.slice().sort((a, b) => ((a.expiry || '9') < (b.expiry || '9') ? -1 : 1)), null);
    const lacks = (d) => d.wants.filter((w) => !w.basic && !w.rows.length).length;
    let d;
    if (policy === 'any') { const min = Math.min(...dishes.map(lacks)), ok = dishes.filter((x) => lacks(x) === min); d = ok[Math.floor(pickR() * ok.length)]; }
    else { plan = A.planMeals({ dishes, today: day, days: 3, before: plan, cooked, usable: () => true }).plan; d = dishes.find((x) => x.id === plan[day + ':dinner']); }
    meals++; need += lacks(d);
    for (const w of d.wants) if (w.rows[0] && w.rows[0].expiry) stock = stock.filter((r) => r !== w.rows[0]);
    cooked.push({ day, slot: 'dinner', recipe: d.id });
  }
  let repeats = 0; cooked.forEach((c, i) => { if (cooked.slice(0, i).some((p) => p.recipe === c.recipe && Date.parse(c.day) - Date.parse(p.day) <= 5 * 864e5)) repeats++; });
  return { waste: wasted / bought, repeats: repeats / meals, need: need / meals, kinds: new Set(cooked.map((c) => c.recipe)).size };
}
const out = {};
for (const p of ['any', 'tote']) { const r = Array.from({ length: HOMES }, (_, i) => month(i + 1, p)), avg = (k) => r.reduce((t, x) => t + x[k], 0) / r.length; out[p] = { 'fresh food thrown away %': +(avg('waste') * 100).toFixed(1), 'dinners repeated within 5 days %': +(avg('repeats') * 100).toFixed(1), 'things to buy per dinner': +avg('need').toFixed(2), 'different dinners a month': +avg('kinds').toFixed(1) }; }
console.log(HOMES + ' simulated homes, ' + DAYS + ' days'); console.table(out);
