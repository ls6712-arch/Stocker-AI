// Builds database/additives.tsv: one row per additive, one column per authority. Every filled status cell has its own link.
// An empty cell means "not found in the lists read", never "not allowed".   node database/build.mjs
import fs from 'fs';
const here = new URL('.', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, here), 'utf8');
const rows = (f) => { const t = read(f).split('\n'); return { url: (t.find((l) => l.startsWith('# http')) || '').slice(2), lines: t.filter((l) => l && !l.startsWith('#')) }; };
const src = read('../src/index.js');
const A = await import('data:text/javascript,' + encodeURIComponent(src.slice(src.indexOf('const SRC = {'), src.indexOf('// the one place the sum is done')) + '\nexport { SRC, WATCH, ratingOf };'));

// names are compared without brackets, hyphens, spelling (sulph/sulf) or plurals
const norm = (s) => String(s).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/sulph/g, 'sulf').replace(/[^a-z0-9]+/g, ' ').replace(/\b(?:fcf|e\d{3,4}[a-z]?)\b/g, ' ').replace(/s\b/g, '').replace(/\s+/g, ' ').trim();
const list = new Map();
for (const l of rows('sources/off-additives.tsv').lines) { const [code, name, job, year, link, other] = l.split('\t'); if (!list.has(code)) list.set(code, { code, name, job, year, link, names: [name, ...(other ? other.split('; ') : [])] }); }
for (const [code, w] of Object.entries(A.WATCH)) if (!list.has(code)) list.set(code, { code, name: w.name, job: '', year: '', link: '', names: [w.name] });
const byName = new Map();
for (const r of list.values()) for (const n of r.names) { const k = norm(n); if (k.length > 2 && !byName.has(k)) byName.set(k, r.code); }

// names these lists use for an additive that the open list calls something else
for (const [code, names] of Object.entries({"e120": ["cochineal extract; carmine"], "e160c": ["paprika", "paprika oleoresin"], "e160d": ["tomato lycopene extract; tomato lycopene concentrate"], "e141": ["sodium copper chlorophyllin"], "e163": ["grape skin extract (enocianina)", "grape color extract"], "e172": ["synthetic iron oxide"], "e162": ["dehydrated beets (beet powder)"], "e473": ["sucrose fatty acid esters"], "e500": ["sodium bicarbonate", "sodium hydrogen carbonate", "sodium carbonate"], "e503": ["ammonium bicarbonate", "ammonium carbonate", "ammonia carbonate"], "e627": ["disodium 5'-guanylate"], "e631": ["disodium 5'-inosinate"], "e319": ["tbhq", "tertiary butyl hydroquinone"], "e320": ["bha", "butylated hydroxy anisole", "butylated hydroxyanisole"], "e321": ["bht", "butylated hydroxytoluene"], "e304": ["ascorbyl palmitate", "ascorbyl stearate"], "e452": ["sodium hexametaphosphate", "sodium polyphosphate", "potassium polyphosphate", "calcium polyphosphate", "sodium/potassium polyphosphate"], "e341": ["mono calcium phosphate", "acid calcium phosphate", "calcium phosphate"], "e339": ["sodium phosphate"], "e450": ["acid sodium pyrophosphate", "sodium acid pyrophosphate"], "e451": ["sodium tripolyphosphate"], "e262": ["sodium diacetate"], "e160a": ["beta carotene", "beta-carotene"], "e160e": ["beta-apo-8 carotenal"], "e140": ["chlorophyll"], "e100": ["turmeric", "curcumin"], "e1404": ["oxidized starch"], "e1420": ["starch acetate"], "e1440": ["starch hydroxypropyl"], "e470a": ["calcium stearate", "sodium stearate"], "e470b": ["magnesium stearate"], "e471": ["glycerol monostearate", "glyceryl monostearate", "mono- and diglycerides"], "e235": ["pimaricin (natamycin)", "natamycin (pimaricin)"], "e466": ["sodium carboxymethyl cellulose", "sodium carboxymethylcellulose"], "e461": ["methylcellulose"], "e950": ["acesulfame potassium", "acesulphame k"], "e954": ["saccharin sodium"], "e955": ["sucralose"], "e385": ["calcium disodium edta", "disodium edta"], "e927a": ["azodicarbonamide"], "e150a": ["caramel colours (plain)"], "e160b": ["annatto extract", "annatto extracts (bixin/norbixin)"], "e620": ["glutamic acid"], "e624": ["monoammonium glutamate"], "e622": ["monopotassium glutamate"], "e1400": ["dextrin"], "e472e": ["diacetyl tartaric acid esters of mono and diglycerides", "diacetyl tartaric acid esters of mono- and diglycerides"], "e920": ["l-cysteine monohydrochloride", "l-cysteine"], "e422": ["glycerin", "glycerine"], "e433": ["polysorbate 80"], "e435": ["polysorbate 60"], "e436": ["polysorbate 65"], "e491": ["sorbitan monostearate"]})) for (const n of names) if (list.has(code)) byName.set(norm(n), code);
const us = new Map(), india = new Map(), put = (m, code, status, ref, url) => { if (code && !m.has(code)) m.set(code, { status, ref, url }); };
// what changed after the printed lists comes first
put(us, 'e443', 'Not allowed (2024)', 'BVO', A.SRC.bvo);
put(us, 'e127', 'Approval withdrawn; out of food by 2027', 'Red No. 3', A.SRC.red3);
put(us, 'e123', 'Not allowed (1976)', 'Red No. 2', A.SRC.amaranth);
put(us, 'e952', 'Not allowed', '21 CFR 189.135', A.SRC.cyclamate);
for (const [code, k] of [['e132', 'Blue 2'], ['e133', 'Blue 1'], ['e143', 'Green 3'], ['e129', 'Red 40'], ['e102', 'Yellow 5'], ['e110', 'Yellow 6'], ['e121', 'Citrus Red 2']]) put(us, code, 'Listed; FDA asked for it to be phased out (2025)', k, A.SRC.fdadyes);
put(india, 'e924', 'Not allowed (2016)', 'potassium bromate', A.SRC.bromate);
const missed = { us: [], india: [] };
for (const f of ['189', '74', '73', '172b', '172e', '172g', '172i', '182b', '182d', '184']) {
  const t = rows('sources/fda-' + f + '.tsv');
  for (const l of t.lines) { const [sec, name] = l.split('\t'); const code = byName.get(norm(name)); if (!code) { missed.us.push(name); continue; }
    put(us, code, f === '189' ? 'Not allowed' : f === '184' || f.startsWith('182') ? 'Listed as generally recognised as safe' : 'Listed as allowed', '21 CFR ' + sec, t.url); }
}
const s11 = rows('sources/fssai-2011.tsv');
for (const n of s11.lines) { const code = byName.get(norm(n)); if (!code) { missed.india.push(n); continue; } put(india, code, 'Listed for some foods (2011 rules)', 'Appendix A', s11.url); }
const c3 = rows('sources/fssai-ch3.tsv');
for (const n of c3.lines) put(india, 'e' + n, 'Named in the standards', 'Chapter 3', c3.url);

const IARC = { e249: ['2A, probably causes cancer (where nitrosamines form)', 'nitrite'], e250: ['2A, probably causes cancer (where nitrosamines form)', 'nitrite'], e251: ['2A, probably causes cancer (where nitrosamines form)', 'nitrite'], e252: ['2A, probably causes cancer (where nitrosamines form)', 'nitrite'], e320: ['2B, possibly causes cancer', 'bha'], e951: ['2B, possibly causes cancer (2023)', 'aspartame'], e553b: ['2A, probably causes cancer (2024, mostly non-food exposure)', 'talc'], e150c: ['Contains 4-MEI: 2B, possibly causes cancer', 'mei'], e150d: ['Contains 4-MEI: 2B, possibly causes cancer', 'mei'] };
const JECFA = { e951: ['0-40 mg per kg body weight a day', A.SRC.aspartame], e472e: ['0-50 mg per kg body weight a day (2003)', 'https://apps.who.int/food-additives-contaminants-jecfa-database/Home/Chemical/1126'] };
const head = ['number', 'name', 'job', 'tote_rating', 'why', 'why_link', 'eu_review_year', 'eu_review_link', 'us_fda', 'us_ref', 'us_link', 'india_fssai', 'india_ref', 'india_link', 'who_cancer_agency', 'who_cancer_link', 'who_daily_limit', 'who_daily_limit_link'];
const LABEL = { high: 'High concern', moderate: 'Moderate concern', limited: 'Limited concern', none: 'Nothing counted', unrated: 'Not rated' };
const order = (c) => [parseInt(c.slice(1), 10), c];
const out = [...list.values()].sort((a, b) => order(a.code)[0] - order(b.code)[0] || a.code.localeCompare(b.code)).map((r) => {
  const w = A.WATCH[r.code], u = us.get(r.code), i = india.get(r.code), c = IARC[r.code], j = JECFA[r.code];
  return [r.code.toUpperCase(), r.name, r.job.replace(/,/g, '; '), LABEL[A.ratingOf(r.code)], w ? w.why : '', w ? A.SRC[w.src] : '', r.year, r.link, u?.status, u?.ref, u?.url, i?.status, i?.ref, i?.url, c?.[0], c ? A.SRC[c[1]] : '', j?.[0], j?.[1]].map((v) => String(v || '').replace(/[\t\n]/g, ' '));
});
fs.writeFileSync(new URL('additives.tsv', here), [head, ...out].map((r) => r.join('\t')).join('\n') + '\n');
const n = (k) => out.filter((r) => r[head.indexOf(k)]).length;
console.log('rows', out.length, 'eu', n('eu_review_year'), 'us', n('us_fda'), 'india', n('india_fssai'), 'iarc', n('who_cancer_agency'), 'jecfa', n('who_daily_limit'));
if (process.argv.includes('--missed')) console.log('US: ' + missed.us.join(' | ') + '\nIndia: ' + missed.india.length);
