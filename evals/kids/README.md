# Health scores on what families buy

The test set for health scores: the most popular packaged foods that families buy for children and the home (breakfast,
lunchbox, snacks, drinks, dinners, treats, and baby food and formula, which must not be scored), in the US and India.

- `scripts/kids-products.mjs` pulls them from Open Food Facts into `products.json`. It needs world.openfoodfacts.org to be
  reachable. Amazon is not used: its terms forbid copying its pages, and it has no public ingredient or Nutri-Score data.
- `bench.mjs` runs Tote's real code over them, beside a Yuka-style estimate, on four comparisons: coverage and clarity,
  children and allergies, better options, and end to end (scan, better option, list, order screen, at home with its score).
  `--fixture` checks the bench itself on six made-up products; that is never a result.
- `yuka.mjs` is the Yuka-style estimate. It is Claude's, from Yuka's published method, not Yuka's score. Real Yuka scores made
  by hand go in `yuka-scans.json` as `[{ "code": "...", "yuka": 42 }]`, and the bench then measures the estimate against them.

Product data: Open Food Facts (https://world.openfoodfacts.org), made available under the Open Database Licence (ODbL).
