import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game } from '../src/db.ts'
import { moves, ranking } from '../src/ranking.ts'

const IDS: Record<string, number> = { Ann: 1, Bob: 2, Cy: 3 }

function game(number: number, totals: Record<string, number>): Game {
  const players = Object.entries(totals).map(([name, total]) => ({
    id: IDS[name]!,
    name,
    leftAfterRound: null,
    scores: [total, 0, 0, 0, 0, 0, 0],
    placed: [],
    jokers: [],
    total,
  }))
  return { id: number, number, playedOn: null, status: 'finished', notes: null, firstDealer: null, players, roundsPlayed: 7 }
}

const order = (rows: ReturnType<typeof ranking>) => rows.map((p) => [p.stats.name, p.place])
/** Ann wins five games against Bob. Cy wins one game against both, with the best average. */
const games = [
  ...[1, 2, 3, 4, 5].map((n) => game(n, { Ann: 10, Bob: 50 })),
  game(6, { Ann: 90, Bob: 50, Cy: 5 }),
]

test('uncertain ratings are last and have no place', () => {
  assert.deepEqual(order(ranking(games, 'rating', 1)), [['Ann', 1], ['Bob', 2], ['Cy', null]])
  assert.deepEqual(order(ranking(games, 'rating', 5)), [['Ann', 1], ['Bob', 2]])
})

test('other orders give a place to everyone, and equal values share it', () => {
  assert.deepEqual(order(ranking(games, 'average', 1)), [['Cy', 1], ['Ann', 2], ['Bob', 3]])
  assert.deepEqual(order(ranking(games, 'games', 1)), [['Ann', 1], ['Bob', 1], ['Cy', 3]])
  assert.deepEqual(ranking([], 'rating', 1), [])
})

test('places that changed in the newest finished game', () => {
  // Before game 6, Ann had the best average. Cy is new, so there is no move for Cy.
  assert.deepEqual([...moves(games, 'average', 1)], [[1, -1], [2, -1]])
  assert.deepEqual([...moves(games, 'games', 1)], [])
  // A game in progress changes nothing.
  const open: Game = { ...game(7, { Ann: 0, Bob: 9 }), status: 'in_progress' }
  assert.deepEqual([...moves([...games, open], 'average', 1)], [[1, -1], [2, -1]])
  assert.deepEqual([...moves([], 'rating', 1)], [])
})
