// Research harness: candidate ways to learn a pace, scored on the same simulated lives, with what pace.mjs leaves out:
// receipts that never reach Tote (capture), and "still have it" answers to a reminder that came too early.
// Offline, no model calls. All behaviour is assumed, not measured.  node evals/predict/lab.mjs [--seed=1] [--export=file.csv]
import fs from 'fs';
import { pathToFileURL } from 'url';
import { loadAgent } from '../load.mjs';
const DAYS = 180;
export const iso = (d) => new Date(Date.UTC(2026, 0, 1) + d * 86400000).toISOString().slice(0, 10);
const num = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 86400000) - 20454;
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; }; }
const ITEMS = [['milk', 4, 9], ['eggs', 12, 14], ['bread', 1, 8], ['coffee', 1, 24], ['bananas', 6, 9], ['diapers', 40, 6, 1], ['dish soap', 1, 40], ['toilet paper', 1, 30], ['yogurt', 6, 7], ['rice', 2, 45]];
const HOMES = [{ people: 5, kids: 1, share: 0.3, wobble: 0.25 }, { people: 1, share: 0.2, wobble: 0.35 }, { people: 1, share: 0.2, wobble: 0.2 }, { people: 2, share: 0.3, wobble: 0.2 }];

// every home's lives, made once, so each method sees exactly the same ones
export function lives(seed, households, capture) {
  const r = rng(seed * 7919 + 13), r2 = rng(seed * 104729 + 5), out = [];
  for (let h = 0; h < households; h++) {
    let x = r(), home = HOMES[0];
    for (const k of HOMES) { if (x < k.share) { home = k; break; } x -= k.share; }
    for (const [name, size, perPerson, kids] of ITEMS.filter((i) => !i[3] || home.kids).filter(() => r() < 0.6)) {
      const base = Math.max(1.5, (perPerson / Math.pow(home.people, 0.8)) * (0.7 + r() * 0.6)), periods = [];
      let day = Math.floor(r() * 5);
      while (day < DAYS) {
        const bulk = r() < 0.12 ? 2 : 1;
        let lasts = base * bulk * (1 + (r() * 2 - 1) * home.wobble);
        if (r() < 0.05) lasts += 5 + Math.floor(r() * 7);
        const end = day + Math.max(1, Math.round(lasts)), told = r() < 0.35, u = r(), next = end + (u < 0.2 ? -1 : u < 0.55 ? 0 : u < 0.85 ? 1 : 2 + Math.floor(r() * 3));
        periods.push({ bought: day, qty: size * bulk, out: end, told: told && next > end, captured: r2() < capture, answers: r2() < 0.3 });
        day = Math.max(day + 1, next);
      }
      // the app's "typical number of days" for a new thing: a table for three people, up to 25% off
      out.push({ h, name, periods, people: home.people, typical: Math.max(4, Math.round((perPerson / Math.pow(3, 0.8)) * (0.75 + r2() * 0.5))) });
    }
  }
  return out;
}

// method(history, qty, unit, context) -> { days, lead } | null. lead = how many days before `days` to remind (1 today).
export function score(method, data, rows) {
  const m = { periods: 0, n: 0, abs: 0, onTime: 0, early: 0, late: 0 };
  const seenShare = new Set();
  for (const life of data) {
    const hist = [];
    life.periods.forEach((p, i) => {
      const prev = life.periods[i - 1];
      // "we're out" closes the latest purchase Tote knows about, as noteOut does
      if (i > 0 && prev.told && hist.length) { const h = hist[hist.length - 1]; if (!h.ran_out && iso(prev.out) > h.bought) h.ran_out = iso(prev.out); }
      if (!p.captured) return;
      hist.push({ bought: iso(p.bought), qty: p.qty, unit: 'u', ran_out: null, still: null });
      if (i === life.periods.length - 1 && p.out >= DAYS) return;
      const got = method(hist, p.qty, 'u', { typical: life.typical, people: life.people });
      m.periods++;
      if (!got) return;
      if (rows) rows.push({ h: life.h, life, hist, p, got });
      m.n++;
      const predicted = p.bought + got.days, remind = Math.max(p.bought + 2, predicted - (got.lead ?? 1));
      m.abs += Math.abs(predicted - p.out);
      if (remind > p.out) m.late++; else if (remind < p.out - 2) { m.early++; if (p.answers) hist[hist.length - 1].still = iso(remind); } else m.onTime++;
    });
  }
  const pct = (a) => Math.round((a / Math.max(1, m.n)) * 1000) / 10;
  return { covered: Math.round((m.n / Math.max(1, m.periods)) * 1000) / 10, errorDays: Math.round((m.abs / Math.max(1, m.n)) * 100) / 100, onTime: pct(m.onTime), early: pct(m.early), late: pct(m.late) };
}

const med = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
export function durations(history, qty) {
  const seen = [];
  history.forEach((h, i) => {
    const next = history[i + 1], told = h.ran_out && h.ran_out > h.bought && (!next || h.ran_out <= next.bought), end = told ? h.ran_out : next ? next.bought : '';
    const scale = h.qty > 0 && qty > 0 ? Math.min(2, Math.max(0.5, qty / h.qty)) : 1;
    if (end && num(end) - num(h.bought) >= 1) seen.push({ d: (num(end) - num(h.bought)) * scale - (told ? 0 : 0.5), told, atLeast: false });
    // no end yet, but they said they still had it: it lasts at least this long
    else if (!end && h.still && h.still > h.bought) seen.push({ d: (num(h.still) - num(h.bought)) * scale + 1, atLeast: true });
  });
  return seen;
}
// the parts, each switchable so what each one is worth can be read off
export function make({ prior = 0, missed = false, still = false, lead = null } = {}) {
  return (history, qty, unit, ctx) => {
    let seen = durations(history, qty);
    const floor = still ? seen.filter((s) => s.atLeast) : [];
    let ds = seen.filter((s) => !s.atLeast).slice(-8).map((s) => s.d);
    if (!ds.length && !prior && !floor.length) return null;
    if (missed && ds.length >= 3) { const m0 = med(ds); ds = ds.map((d) => { const k = Math.round(d / m0); return k >= 2 && Math.abs(d / k - m0) <= 0.3 * m0 ? d / k : d; }); }
    let days = ds.length ? med(ds) : ctx.typical;
    if (prior) days = (days * ds.length + ctx.typical * prior) / (ds.length + prior);
    for (const f of floor) days = Math.max(days, f.d);
    days = Math.max(1, Math.round(days));
    let l = 1;
    if (lead === 'spread' && ds.length >= 3) { const m = med(ds), mad = med(ds.map((d) => Math.abs(d - m))); l = Math.min(3, Math.max(1, Math.round(mad))); }
    else if (typeof lead === 'number') l = lead;
    return { days, lead: l };
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { paceFrom, paceModel } = await loadAgent(['paceFrom', 'paceModel']);
  const seed = Number((process.argv.find((a) => a.startsWith('--seed=')) || '--seed=1').split('=')[1]);
  const current = (h, q, u) => paceFrom(h.map((x) => ({ ...x })), q, u);
  const real = (h, q, u, ctx) => paceModel(h.map((x) => ({ ...x })), q, u, ctx.typical);
  const methods = { 'today (live paceFrom)': current, 'paceModel (on trial)': real, 'as it runs live (3+ gaps)': (h, q, u, ctx) => { const m = real(h, q, u, ctx); return m && m.seen >= 3 ? m : current(h, q, u); }, 'paceModel, no typical': (h, q, u) => paceModel(h, q, u, 0),
    '+ typical-days prior 1': make({ prior: 1 }), '+ missed receipts rule': make({ missed: true }), '+ lead by spread': make({ lead: 'spread' }), 'remind 2 days ahead': make({ lead: 2 }) };
  const HOMES_N = 250; // paceModel takes under a millisecond a call, but this is a lot of calls
  for (const capture of [1, 0.8, 0.6, 0.4]) {
    const data = lives(seed, HOMES_N, capture);
    console.log('\nseed ' + seed + ', receipts reaching Tote ' + capture * 100 + '%\n' + ''.padEnd(26) + ['covered', 'errorDays', 'onTime', 'early', 'late'].map((c) => c.padStart(10)).join(''));
    for (const [n, f] of Object.entries(methods)) { const s = score(f, data); console.log(n.padEnd(26) + Object.values(s).map((v) => String(v).padStart(10)).join('')); }
  }
}
