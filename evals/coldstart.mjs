// First guess for a thing with no pace yet: does going by the home's size and its own tempo beat the one typical figure that
// every home used to get? Uses the Worker's real homeTempo(), firstGuess() and paceFrom() on the simulated homes of pace.mjs.
// Simulated: these homes go through things faster the more people live there, which is assumed here, not measured. No network.
//
//   node evals/coldstart.mjs            the score (seed 2)     --seed=1   the tuning set     --check   fail if not better
import { loadAgent } from './load.mjs';
import { ITEMS, HOMES, simulate, rng } from './pace.mjs';

const A = await loadAgent(['homeTempo', 'firstGuess', 'paceFrom']);
const seed = Number((process.argv.find((x) => x.startsWith('--seed=')) || '=2').split('=')[1]);
const iso = (d) => new Date(Date.UTC(2026, 0, 1) + d * 86400000).toISOString().slice(0, 10);
const r = rng(seed * 104729 + 7);
// the typical figure Tote holds for each thing: right for about two and a half people, and itself only roughly right
const typical = new Map(ITEMS.map((i) => [i.name, Math.max(2, Math.round((i.perPerson / Math.pow(2.5, 0.8)) * (0.8 + r() * 0.4)))]));
const blank = () => ({ n: 0, abs: 0, late: 0 });
const score = { typical: blank(), home: blank(), byKnown: {} };
const add = (m, guess, truth) => { m.n++; m.abs += Math.abs(guess - truth); if (guess - 1 > truth) m.late++; };
for (let h = 0; h < 4000; h++) {
  let x = r(), home = HOMES[0];
  for (const k of HOMES) { if (x < k.share) { home = k; break; } x -= k.share; }
  const items = ITEMS.filter((i) => !i.kids || home.kids).map((i) => [r(), i]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  const profile = { adults: home.kids ? 2 : home.people, kids: home.kids ? home.people - 2 : 0 };
  const ratios = [];
  items.forEach((item, known) => {
    const ps = simulate(r, home, item), truth = ps[0].out - ps[0].bought;
    const g = A.firstGuess(typical.get(item.name), A.homeTempo(ratios, profile));
    const b = score.byKnown[Math.min(known, 6)] || (score.byKnown[Math.min(known, 6)] = { typical: blank(), home: blank() });
    for (const [m, v] of [[score.typical, typical.get(item.name)], [score.home, g], [b.typical, typical.get(item.name)], [b.home, g]]) add(m, v, truth);
    // then this thing is learned from its own first few shops, and counts towards the home's tempo for the next one
    const hist = ps.slice(0, 4).map((p) => ({ bought: iso(p.bought), qty: p.qty, unit: item.unit, ran_out: p.told ? iso(p.out) : null }));
    const pace = A.paceFrom(hist, item.size, item.unit);
    if (pace) ratios.push(pace.days / typical.get(item.name));
  });
}
const show = (m) => ({ errorDays: Math.round((m.abs / m.n) * 100) / 100, late: Math.round((m.late / m.n) * 1000) / 10 });
const out = { seed, typical: show(score.typical), home: show(score.home) };
if (process.argv.includes('--json')) console.log(JSON.stringify(out));
else {
  console.log('First guess for a new thing, 4,000 simulated homes, seed ' + seed);
  console.log('  one figure for every home   off by ' + out.typical.errorDays + ' days, late ' + out.typical.late + '%');
  console.log('  by this home\'s tempo        off by ' + out.home.errorDays + ' days, late ' + out.home.late + '%');
  for (const [k, v] of Object.entries(score.byKnown)) console.log('    with ' + k + (k === '6' ? '+' : '') + ' things already learned: ' + show(v.typical).errorDays + ' -> ' + show(v.home).errorDays + ' days');
}
if (process.argv.includes('--check') && !(out.home.errorDays < out.typical.errorDays * 0.85)) { console.error('the home tempo no longer beats the typical figure'); process.exit(1); }
