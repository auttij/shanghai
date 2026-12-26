# Plan: joker statistics

Question: how does getting a joker, or two, change a player's result?

## Done

- `scores.jokers` stores how many jokers (0 to 2) a player got in a round. NULL means that nobody counted.
- The score form has the choices – 0 1 2 for each player. A round has the count for all of its players or for none.
- The game table shows 🃏 beside the points.
- The Rounds page has a Jokers section, calculated in `src/jokers.ts`:
  - Jokers in one round: average points, round win %, cards placed.
  - Jokers in a whole game: average total, win %, average place. Only games where every round was counted.
  - Joker luck: the player's jokers compared with an equal share of the jokers in the same rounds.

## Rules for the numbers

- Count every joker that the player got in the round: in the first hand, from the draw deck, from the discard pile and as a penalty card.
- Never treat "not counted" as 0. The games from before the counting have no data, and we do not estimate it.
- Show the number of hands or games beside each result, so that readers can see when there is little data.
- Follow the player-count selector. With fewer players, each player gets more of the jokers.

## Next steps

Do these when there is data. The numbers of games are guesses, not calculated limits.

1. **After about 5 counted games: player page**
   - Tiles for jokers per round and joker luck.
   - Average points with and without a joker, compared with everyone.
2. **After about 10 counted games: Records page**
   - Most jokers in a game, and fewest jokers in a won game.
   - Highest score in a round with two jokers.
   - Won a round against a player with two jokers.
3. **After about 20 counted games: deeper questions**
   - The effect of a joker in each round. Is it worth more in the rounds with straight flushes?
   - Lappu & Loppu with and without a joker.
   - Results adjusted for luck: the average that a player would have with an equal share of jokers.
   - A chart in place of the first table on the Rounds page.

## Open questions

- Is one joker in the first hand worth more than one drawn later? We do not record when the player got it. Recording it would make score entry slower.
- A long round gives more chances to draw a joker, but also more time to place cards. The tables show a connection, not a cause.
- Should the skill rating take jokers into account? Suggestion: no. Luck evens out over many games, and the old games have no counts.
