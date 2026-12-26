# Shanghai

A website for the scores and statistics of a card game that a group of friends plays. `README.md` tells how to run and install it. The rules of the card game are in `src/rules.ts`.

## Commands

- `npm run dev`: start the site on http://localhost:3000. It reloads when `src/` or `public/` changes. The user often has it running already.
- `npm test`: run all tests. For one file: `node --test test/app.test.ts`
- `npm run typecheck`: check the types. Node does not check them when it runs the code.

Run the tests and the type check before each commit.

## Private data

The GitHub repository is public.

- Never commit names of real players, scores, the sheet or passcodes. Use invented names, such as Ann, Bob and Cy, in tests and examples.
- `data/` and `.env` are ignored by git. Keep it that way.
- `data/shanghai.db` is the real data, not test data. Do not try things out in it. Use `:memory:` in tests, or a copy with another `DB_PATH` and `PORT`.
- Back it up before you change it: `npm run backup`
- Do not import the sheet again. The database has games and corrections that are not in the sheet.
- When the dev server is running, a schema change in `src/db.ts` reaches the real database as soon as you save the file.

## Code

- Node runs the TypeScript directly, without a build step. Use only syntax that Node can strip: no enums, namespaces or parameter properties. Imports need the `.ts` ending.
- Pages are rendered on the server with `hono/html`. `public/` has small plain JavaScript files. Pages must also work without them.
- The Content-Security-Policy blocks inline scripts and styles. Use files in `public/`.
- `html` escapes values. Do not use `raw()` for anything that a user can type.
- Avoid new dependencies. Hono and its Node server are the only ones at runtime.

| File | Content |
|---|---|
| `src/app.ts` | Routes, language choice, login check, protection of POST requests |
| `src/db.ts` | All reads and writes, input checks, column migrations |
| `src/views.ts` | Pages. Larger parts are in `player.ts`, `records.ts`, `record-charts.ts`, `rules.ts`, `chart.ts` and `dots.ts` |
| `src/stats.ts`, `ratings.ts`, `ranking.ts`, `placing.ts`, `jokers.ts` | Calculations from the raw scores |
| `src/i18n.ts` | Text in both languages |

## Things that are easy to break

- The database stores only raw facts. Calculate totals, wins and ratings from them, and do not store them.
- A new column needs a change in two places: `src/schema.sql` for new databases, and `addColumn` in `openDb` for existing ones.
- Throw `InputError` with a text from `t().errors` for mistakes in the user's input.
- Imported games can break today's limits. One of them has six players. The limit of 3 to 5 players is only for new games.
- `scores.placed` is NULL when nobody recorded it. Then `src/placing.ts` estimates it from the points. A recorded value always wins.
- `scores.jokers` is NULL when nobody counted, which is not the same as 0. A round has the count for all of its players or for none.
- Do not change the limit in `placing.ts` to a calculated one. The user has confirmed it against rounds that they remember, and the tests contain those rounds.
- Keep `referrerPolicy: 'same-origin'`. With `no-referrer`, browsers send `Origin: null` and the login fails.

## Text and languages

- All text that visitors see must be in English and Finnish. A test looks for English text on the Finnish pages, so add new pages to its list.
- Finnish words of the game: placing cards is "pöydätä", three of a kind is "kolmoset", a straight flush is "värisuora", a penalty is "sakko".
- "Lappu & Loppu" is the group's own name, and is the same in both languages. It means that a player places their cards and ends the round before anyone else has placed.
- Write short, simple sentences.
