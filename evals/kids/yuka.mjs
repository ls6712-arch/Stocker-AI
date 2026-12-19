// A Yuka-style estimate, written by Claude from Yuka's published method. It is NOT Yuka's score: Yuka publishes no scores, no
// API, no Nutri-Score correspondence table and no list of how it rates each additive. Its accuracy against the real app is
// measured with scans made in Yuka by hand (evals/kids/yuka-scans.json), and every report says so.
//
// What Yuka publishes (help.yuka.io, "How are food products rated?", read 19 Dec 2026):
//   - nutrition 60%, based on the Nutri-Score; additives 30%, each rated risk-free, limited, moderate or high risk;
//     organic 10%, for an official organic label;
//   - with an additive Yuka considers high risk, the score is at most 49 of 100.
// What Yuka's Premium alerts cover (help.yuka.io, "Food preferences" and "Premium"): gluten, lactose, sulfites, soy and palm oil,
// and vegetarian, vegan and pork-free; traces ("may contain") are not taken into account. Nothing is said about more than one
// person in a home.
//
// Claude's choices, to be checked against real Yuka scans: the Nutri-Score letter gives 60/45/30/15/0 (Yuka's own table is not
// published); the additive tiers below come from public evaluations (EU warnings and bans, IARC, EFSA re-evaluations) and are
// a guess at Yuka's; each high-risk additive takes 15 of the 30, moderate 8, limited 3.
export const YUKA_SOURCES = [
  ['How are food products rated? (Yuka help)', 'https://help.yuka.io/l/en/article/ijzgfvi1jq'],
  ['Does the app take food preferences into account? (Yuka help)', 'https://help.yuka.io/l/en/article/qzr8gkygvp-food-preferences'],
  ['Premium features (Yuka help)', 'https://help.yuka.io/l/en/article/dop80j54bb'],
];
const HIGH = ['e102', 'e104', 'e110', 'e122', 'e124', 'e129', 'e127', 'e171', 'e249', 'e250', 'e251', 'e252', 'e320', 'e321', 'e951', 'e924', 'e443', 'e173', 'e1201', 'e425'];
const MODERATE = ['e150c', 'e150d', 'e407', 'e407a', 'e338', 'e339', 'e340', 'e341', 'e343', 'e450', 'e451', 'e452', 'e210', 'e211', 'e212', 'e213', 'e220', 'e221', 'e222', 'e223', 'e224', 'e226', 'e227', 'e228', 'e621', 'e950', 'e952', 'e954', 'e955', 'e962', 'e466', 'e433', 'e319', 'e310', 'e535', 'e536', 'e133', 'e132', 'e142', 'e151', 'e155', 'e131', 'e123'];
const LIMITED = ['e471', 'e472e', 'e481', 'e482', 'e415', 'e412', 'e440', 'e202', 'e200', 'e282', 'e281', 'e270', 'e1422', 'e1442', 'e1414', 'e160b', 'e150a', 'e150b', 'e965', 'e967', 'e968', 'e420', 'e422', 'e960'];
export const YUKA_TIERS = { high: HIGH, moderate: MODERATE, limited: LIMITED };
const NUT = { a: 60, b: 45, c: 30, d: 15, e: 0 };
const ORGANIC = /^en:(organic|eu-organic|usda-organic|india-organic|organic-farming|ab-agriculture-biologique|bio)$/;

export function yukaEstimate(p) {
  const grade = String(p.nutriscore_grade || '').toLowerCase();
  if (!(grade in NUT)) return null; // Yuka needs nutrition figures; with none this estimate gives no score
  const adds = (p.additives_tags || []).map((t) => String(t).replace(/^[a-z]{2}:/, '').toLowerCase());
  const tier = (e) => (HIGH.includes(e) ? 'high' : MODERATE.includes(e) ? 'moderate' : LIMITED.includes(e) ? 'limited' : 'none');
  const tiers = adds.map(tier);
  const additives = Math.max(0, 30 - 15 * tiers.filter((t) => t === 'high').length - 8 * tiers.filter((t) => t === 'moderate').length - 3 * tiers.filter((t) => t === 'limited').length);
  const organic = (p.labels_tags || []).some((l) => ORGANIC.test(String(l))) ? 10 : 0;
  let score = NUT[grade] + additives + organic;
  const capped = tiers.includes('high') && score > 49;
  if (capped) score = 49;
  return { score, band: score >= 75 ? 'Excellent' : score >= 50 ? 'Good' : score >= 25 ? 'Poor' : 'Bad', parts: { nutrition: NUT[grade], additives, organic }, capped, high: adds.filter((e) => tier(e) === 'high') };
}
// What Yuka's Premium alerts could say for a home, as documented: one profile, gluten, lactose, sulfites and soy, no traces.
const YUKA_ALERTS = { Wheat: 'en:gluten', Milk: 'en:milk', Soy: 'en:soybeans', Sulphites: 'en:sulphur-dioxide-and-sulphites' };
export function yukaAlert(p, home) {
  const tags = (p.allergens_tags || []).map(String);
  const want = new Set();
  for (const w of [home].concat(home.members || [])) {
    for (const a of w.allergies || []) if (YUKA_ALERTS[a]) want.add(YUKA_ALERTS[a]);
    if ((w.rules || []).includes('Celiac')) want.add('en:gluten');
  }
  return [...want].some((t) => tags.includes(t));
}
export const yukaCanAlert = (allergen) => !!YUKA_ALERTS[allergen] || allergen === 'Celiac';
