# Ingredient and additive database (24 Dec 2026)

| File | What |
|---|---|
| additives.tsv | One row per additive (E / INS number), one column per authority, a link for every filled status |
| ingredients.tsv | Ingredient names with their family, vegan / vegetarian and other English names |
| sources/ | The lists as read, each with its address |
| build.mjs | `node database/build.mjs` rebuilds additives.tsv |

An empty cell means "not found in the lists read", never "not allowed" and never "safe".
Gaps: WHO's expert committee (JECFA) daily limits are filled for 2 additives only; India is the 2011 additive tables plus a
partial reading of Chapter 3, not the current amendments; the US column does not include the full FDA inventory.
Ingredient names and EU review links: Open Food Facts, ODbL (openfoodfacts.org). Keep it apart from other product data.
