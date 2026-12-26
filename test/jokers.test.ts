import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game } from '../src/db.ts'
import { jokerStats } from '../src/jokers.ts'

function game(number: number, rows: [name: string, scores: number[], jokers: (number | null)[]][]): Game {
  const players = rows.map(([name, scores, jokers], i) => ({
    id: i + 1,
    name,
    leftAfterRound: null,
    scores,
    placed: [],
    jokers,
    total: scores.reduce((a, b) => a + b, 0),
  }))
  return { id: number, number, playedOn: null, status: 'finished', notes: null, firstDealer: null, players, roundsPlayed: 7 }
}

const none = [null, null, null, null, null, null, null]
const games = [
  game(1, [['Ann', [0, 0, 0, 0, 0, 0, 0], none], ['Bob', [100, 9, 9, 9, 9, 9, 9], none]]),
  // Only round 1 is counted.
  game(2, [
    ['Ann', [0, 0, 0, 0, 0, 0, 0], [2, null, null, null, null, null, null]],
    ['Bob', [80, 9, 9, 9, 9, 9, 9], [0, null, null, null, null, null, null]],
  ]),
  // All rounds are counted.
  game(3, [
    ['Ann', [0, 0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1, 0]],
    ['Bob', [20, 10, 10, 10, 10, 10, 10], [0, 0, 0, 0, 0, 0, 0]],
  ]),
]

test('only counted rounds are in the joker statistics', () => {
  const { byRound } = jokerStats(games)
  assert.deepEqual(byRound.map((g) => [g.jokers, g.hands, g.winRate]), [[0, 9, 1 / 9], [1, 6, 1], [2, 1, 1]])
  assert.equal(byRound[0]!.average, 160 / 9)
  assert.equal(byRound[0]!.placedRate, 8 / 9)
  assert.deepEqual(jokerStats(games.slice(0, 1)), { byRound: [], byGame: [], players: [] })
})

test('a whole game counts only if all rounds are counted', () => {
  assert.deepEqual(jokerStats(games).byGame, [
    { jokers: 0, games: 1, average: 80, winRate: 0, place: 2 },
    { jokers: 5, games: 1, average: 0, winRate: 1, place: 1 },
  ])
})

test('joker luck compares with an equal share', () => {
  const [ann, bob] = jokerStats(games).players
  assert.deepEqual([ann!.name, ann!.rounds, ann!.jokers, ann!.expected], ['Ann', 8, 8, 4])
  assert.deepEqual([bob!.name, bob!.jokers, bob!.expected], ['Bob', 0, 4])
})
