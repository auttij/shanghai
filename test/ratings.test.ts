import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game } from '../src/db.ts'
import { ratings } from '../src/ratings.ts'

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
