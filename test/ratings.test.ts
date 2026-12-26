import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game } from '../src/db.ts'
import { ratingHighlights, ratings } from '../src/ratings.ts'

/** Totals by player id. A negative total means that the player left early. */
function game(number: number, totals: Record<number, number>): Game {
  const players = Object.entries(totals).map(([id, total]) => ({
    id: Number(id),
    name: `P${id}`,
    leftAfterRound: total < 0 ? 1 : null,
    scores: [],
    placed: [],
    jokers: [],
    total: Math.abs(total),
  }))
  return { id: number, number, playedOn: null, status: 'finished', notes: null, firstDealer: null, players, roundsPlayed: 7 }
}
const get = (games: Game[], id: number) => ratings(games).find((p) => p.id === id)

test('equal players gain or lose by their place', () => {
  const games = [game(1, { 1: 10, 2: 20, 3: 30 })]
  assert.deepEqual([1, 2, 3].map((id) => get(games, id)!.rating), [1016, 1000, 984])
})

test('a win against a stronger player is worth more, and a tie moves ratings together', () => {
  const first = game(1, { 1: 10, 2: 20 })
  const upset = get([first, game(2, { 1: 20, 2: 10 })], 2)!
  assert.ok(upset.history[1]!.change > 16)
  const tie = [first, game(2, { 1: 10, 2: 10 })]
  assert.ok(get(tie, 1)!.history[1]!.change < 0)
  assert.equal(get(tie, 1)!.wins, 2)
})

test('the total rating never changes, and early leavers are ignored', () => {
  const games = [game(1, { 1: 5, 2: 50, 3: 70, 4: -1 }), game(2, { 1: 90, 2: 3, 3: 3 }), game(3, { 2: 8, 3: 1 })]
  const all = ratings(games)
  assert.equal(get(games, 4), undefined)
  assert.ok(Math.abs(all.reduce((sum, p) => sum + p.rating, 0) - 3000) < 1e-9)
})

test('expected wins depend on the number of players', () => {
  const player = get([game(1, { 1: 1, 2: 2 }), game(2, { 1: 1, 2: 2, 3: 3, 4: 4 })], 1)!
  assert.equal(player.expectedWins, 0.75)
  assert.equal(player.wins, 2)
})

test('rating highlights', () => {
  assert.equal(ratingHighlights([]), null)
  // P1 wins the first five games, and then P2 wins two.
  const games = [1, 2, 3, 4, 5, 6, 7].map((n) => game(n, n <= 5 ? { 1: 10, 2: 20 } : { 1: 20, 2: 10 }))
  const early = ratingHighlights(ratings(games.slice(0, 4)))!
  assert.equal(early.mostLed, null, 'nobody has a certain rating after four games')

  const { highest, rise, drop, mostLed } = ratingHighlights(ratings(games))!
  assert.deepEqual([highest.player.id, highest.point.game], [1, 5])
  // P1 had the higher rating when P2 won game 6, so that game changed the ratings most.
  assert.deepEqual([rise.player.id, rise.point.game], [2, 6])
  assert.deepEqual([drop.player.id, drop.point.game], [1, 6])
  assert.deepEqual([mostLed!.player.id, mostLed!.games], [1, 3], 'games 5, 6 and 7')
})
