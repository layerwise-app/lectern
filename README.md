<a href="https://layerwise.app"><img src="https://layerwise.app/powered-by.png" alt="Powered by Layerwise" width="320" /></a>

# Lectern

Write the outline. The slides set themselves.

Lectern turns an outline into slides that are already well set, and presents them from the same tab with notes, a clock, and a phone as the remote. It works without an account and without a connection. An account adds 2 things: your decks on every device, and a link to share each one.

## Commands

```bash
pnpm install
pnpm db:migrate     # local database
pnpm dev
pnpm check-types
pnpm lint
pnpm test
pnpm build
```

## Replace the sample decks

The 3 sample decks are plain text files in `src/samples/`:

| File | Deck |
| --- | --- |
| `slower-trains.md` | The case for slower trains. Open on the landing page |
| `harbor-library.md` | Harbor Street Library: year 1 |
| `knots.md` | Knots worth knowing |

1. Open a file and change any words, such as the `# Heading` of a slide or the `title:` at the top.
2. Save it. The landing page, the filmstrip, the shelf, search, the talk, and every export read this 1 file.

If you add or remove slides, change the slide counts in `tests/data/outline.test.ts` too.

A browser where you already edited that sample keeps its own copy. Use a private window, or delete the deck from the shelf's trash, to see the new text.

To add or remove a sample, change the list in `src/lib/samples.ts`. To use another picture, put `name.webp` (about 2,000 px wide) and `name-800.webp` in `public/photos/`, add its size and its 16 × 16 grid of tones to `src/samples/pictures.json` (`luminanceGrid` in `src/lib/treat.ts` makes the grid), and write `![what it shows](pic:name){focus 50% 40%}` in the deck.

## The outline

An outline is Markdown with a few additions:

| You write | You get |
| --- | --- |
| `---` on its own line | A new slide |
| `Notes` on its own line | Everything after it, up to the next slide, is only for the speaker |
| `42% of riders` | A large number with its label. Write `420 lb: Tomatoes` for a number with a unit |
| `- 1911: Doors open` | A timeline, when every point starts with a date |
| `1. Step` | Steps |
| A table with numbers | A chart. `[chart: bar]`, `line`, `share`, or `dots` above it picks one, `[table]` keeps the table |
| `### Left` and `### Right` | A comparison |
| `> words`, then `— name` | A quote with its source |
| ```` ```js {2,4-5} ```` | Code with those lines marked |
| `![alt](pic:name "caption"){focus 40% 60%}` | A picture that keeps that point in view |
| `[layout: rail columns]` | A pinned setting |
| `[time: 1:30]` | The planned time for the slide |

The first lines of the file hold the title, theme, slide shape, planned minutes, 2 colors, and 2 fonts.

## Where things are

| Path | What it does |
| --- | --- |
| `src/engine/` | Reads outlines and sets slides: it measures the words, tries several settings, scores them, and keeps the best. No browser needed |
| `src/engine/themes/` | 1 typed file per theme: fonts, grid, colors, preferred layouts, charts, and motion. Add a file and list it in `index.ts` |
| `src/player/player.js` | Draws slides and moves between them, in the app, on shared links, and in exported HTML |
| `src/components/bench/` | The writing side |
| `src/components/talk/` | The room, the lectern, and the talk they share |
| `src/lib/export/`, `src/workers/` | PDF, PowerPoint, PNG, and HTML, made in the browser |
| `src/lib/limits.ts` | Every limit: 100 decks, 150 slides in a deck, 10 MB for a picture, 200 MB for an account, 30 days in the trash |
| `src/lib/sync.ts`, `src/server/` | Decks in the account, share links, and the phone remote |
| `scripts/` | Rebuild the fonts, the knot drawings, and the icons |
| `design/logo.svg` | The logo. `node scripts/build-icons.mjs` makes every icon from it |

## Data

- Decks live in the browser's IndexedDB. With an account they are also in D1, and pictures are in Storage under the account's ID.
- When 2 devices change the same deck, both versions stay on the shelf. The second one says which device it came from and when.
- A share link has a random 128-bit address. Its page gets a copy of the outline without notes and times. Openings are counted without cookies or addresses.
- Trash is emptied when a shelf is read. There are no scheduled tasks.

## Fonts

All fonts are under the SIL Open Font License 1.1 and are served from this project. The license texts are in `public/fonts/licenses/`. The files are subsets with fixed weights, made by `scripts/build-fonts.py`.

| Font | Used for |
| --- | --- |
| Instrument Sans | The app, Cutout |
| DM Mono | Labels and the outline, code |
| Archivo | Timetable |
| EB Garamond | Almanac |
| Martian Mono | Observatory |
| League Gothic, Zilla Slab | Broadside |
| Bodoni Moda, Jost | Atelier |
| Bricolage Grotesque | Cutout |

PDF and HTML exports carry their fonts with them. A PowerPoint file cannot, so it names a font of the same kind that Mac and Windows computers have, with the type fitted to that font's widths: Arial for sans, Impact for League Gothic, Georgia for EB Garamond and Zilla Slab, Times New Roman for Bodoni Moda, and Courier New for mono. `src/lib/export/standins.ts` holds the list, and `scripts/measure-standins.py` measures the fonts.

## Photos

All photos come from [Burst](https://www.shopify.com/stock-photos). They are cropped and saved as WebP. "Shopify" is the [Shopify Some Rights Reserved license](https://www.shopify.com/stock-photos/licenses/shopify-some-rights-reserved), which allows free use, changes, and sharing inside a project, but not selling the photos on their own. "CC0" is Burst's [Creative Commons license](https://www.shopify.com/stock-photos/licenses/creative-commons).

| File | Source | Photographer | License |
| --- | --- | --- | --- |
| `fog-curve` | [Train turning through fog](https://www.shopify.com/stock-photos/photos/train-turning-through-fog) | Matthew Henry | Shopify |
| `river-line` | [US national park train tracks by water](https://www.shopify.com/stock-photos/photos/us-national-park-train-tracks-by-water) | Ryan Bruce | Shopify |
| `window-seat` | [Daydreaming on the train](https://www.shopify.com/stock-photos/photos/daydreaming-on-the-train) | Antoine Rault | Shopify |
| `forest-track` | [Empty rail track surrounded by trees](https://www.shopify.com/stock-photos/photos/empty-rail-track-surrounded-by-trees) | Markus Winkler | Shopify |
| `passing-train` | [Man standing by train](https://www.shopify.com/stock-photos/photos/man-standing-by-train) | Brodie | CC0 |
| `autumn-bend` | [Railway tracks run through autumn landscape](https://www.shopify.com/stock-photos/photos/railway-tracks-run-through-autumn-landscape) | Matthew Henry | Shopify |
| `reading-room` | [Large window with books and tables inside](https://www.shopify.com/stock-photos/photos/large-window-with-books-and-tables-inside) | Tomáš Hustoles | Shopify |
| `the-stacks` | [Library books](https://www.shopify.com/stock-photos/photos/library-books) | Matthew Henry | CC0 |
| `reader` | [Relaxing with book](https://www.shopify.com/stock-photos/photos/relaxing-with-book) | Matthew Henry | Shopify |

The knot drawings in `public/drawings/` were drawn for this project by `scripts/draw-knots.mjs`.
