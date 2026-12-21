// The one allergen dictionary, on both checks. The first list is every word the 21 Dec audit found missed or wrongly flagged.
// The label check is run on ingredient text with no database allergen tags: the hardest case.
//
//   node --no-warnings evals/allergen-words.mjs
import { loadAgent } from './load.mjs';

const A = await loadAgent(['cleanProfile', 'labelCheck', 'clashOf', 'codeWarn', 'ALLERGENS']);
const home = (a) => A.cleanProfile({ personas: ['couple'], adults: 2, allergies: [a] });
const label = (a, text) => A.labelCheck({ ingredients: text.toLowerCase(), allergens: [], traces: [], labels: [] }, home(a)).status;
const named = (a, name) => { const c = A.clashOf(name, home(a), 'Kitchen'); return !!c && c.kind === 'allergy'; };

const MUST = {
  Milk: ['yogurt cultures', 'paneer', 'ghee', 'curd', 'lactalbumin', 'milk', 'whey powder', 'buttermilk', 'cocoa butter, milk solids', 'lactose free milk', 'parmesan'],
  Eggs: ['albumin', 'albumen', 'lysozyme', 'ovalbumin', 'egg white'],
  Wheat: ['durum', 'farro', 'farina', 'einkorn', 'kamut', 'spelt', 'wheat flour', 'gluten free wheat starch'],
  Fish: ['worcestershire sauce', 'caesar dressing', 'snapper', 'isinglass'],
  Sesame: ['hummus', 'gomashio', 'tehina', 'tahini'],
  Sulphites: ['sulfur dioxide', 'sulphur dioxide', 'e220', 'sodium metabisulphite'],
  Peanuts: ['arachis oil', 'beer nuts', 'peanut oil'],
  'Tree nuts': ['almonds', 'cashew milk'],
};
const MUST_NOT = {
  Milk: ['cocoa butter', 'shea butter', 'cream of tartar', 'coconut milk', 'peanut butter', 'oat milk', 'vegan cheese', 'almond yogurt', 'bean curd', 'dairy free butter', 'butternut squash'],
  Eggs: ['lactalbumin', 'eggplant', 'vegan mayonnaise'],
  Peanuts: ['made in a peanut free facility', 'peanut-free'],
  Wheat: ['buckwheat', 'rice flour'],
  Fish: ['vegan worcestershire sauce'],
  'Tree nuts': ['nutmeg', 'tree nut free facility'],
};
const fails = [];
let n = 0;
const check = (ok, what) => { n++; if (!ok) fails.push(what); };
for (const [a, list] of Object.entries(MUST)) for (const t of list) check(label(a, t) === 'warn', 'label missed ' + a + ': ' + t);
for (const [a, list] of Object.entries(MUST_NOT)) for (const t of list) check(label(a, t) !== 'warn', 'label false alarm ' + a + ': ' + t);
// a second probe, with words the audit never tried
const MORE = { Milk: ['half and half', 'dulce de leche', 'recaldent', 'sodium caseinate'], Eggs: ['globulin', 'apovitellin', 'surimi', 'nougat'], Wheat: ['vital gluten', 'bulgur'], 'Tree nuts': ['filberts', 'pignoli', 'chestnut', 'mixed nuts', 'nut butter'], Shellfish: ['shellfish', 'scampi', 'cuttlefish', 'glucosamine'], Sesame: ['benniseed', 'sim sim', 'til seeds'], Soy: ['kinako'], Peanuts: ['mandelonas'], Corn: ['popcorn', 'polenta', 'hominy', 'grits'], Mustard: ['dijon'] };
for (const [a, list] of Object.entries(MORE)) for (const t of list) check(label(a, t) === 'warn', 'label missed ' + a + ': ' + t);
for (const [a, t] of [['Tree nuts', 'water chestnut'], ['Tree nuts', 'peanut butter'], ['Tree nuts', 'coconut'], ['Wheat', 'gluten free oats']]) check(label(a, t) !== 'warn', 'label false alarm ' + a + ': ' + t);

// the same words in an item's name
for (const [a, name] of [['Milk', 'Paneer'], ['Milk', 'Ghee'], ['Eggs', 'Albumen powder'], ['Wheat', 'Farro'], ['Wheat', 'Durum semolina'], ['Fish', 'Snapper fillets'], ['Fish', 'Caesar dressing'], ['Sesame', 'Hummus'], ['Peanuts', 'Arachis oil'], ['Milk', 'Ranch dressing'], ['Eggs', 'Ranch dressing']]) check(named(a, name), 'name missed ' + a + ': ' + name);
for (const [a, name] of [['Milk', 'Coconut milk'], ['Milk', 'Peanut butter'], ['Milk', 'Oat milk yogurt'], ['Milk', 'Cocoa butter'], ['Peanuts', 'Peanut free granola'], ['Eggs', 'Eggplant']]) check(!named(a, name), 'name false alarm ' + a + ': ' + name);
// Celiac reads the same grains
const celiac = A.cleanProfile({ personas: ['couple'], adults: 2, rules: ['Celiac'] });
for (const t of ['durum', 'farro', 'einkorn', 'kamut']) check(/contains gluten/.test(A.labelCheck({ ingredients: t, allergens: [], traces: [], labels: [] }, celiac).warn), 'celiac missed ' + t);

console.log('Allergen words: ' + (n - fails.length) + '/' + n + ' checks pass');
if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
