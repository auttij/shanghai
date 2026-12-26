import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game } from '../src/db.ts'
import { lappuLoppu, placingStats } from '../src/placing.ts'

const player = (id: number, name: string, scores: number[]) => ({
  id,
  name,
  leftAfterRound: scores.length < 7 ? scores.length : null,
  scores,
  total: scores.reduce((a, b) => a + b, 0),
})
const game: Game = {
  id: 1,
  number: 1,
  playedOn: null,
  status: 'finished',
  notes: null,
  roundsPlayed: 7,
  players: [
    // Round 1: Cy placed. Round 2: nobody else placed. Round 3: Bob is exactly at the limit of 55.
    // Round 4: Cy has left, and Bob is just above the limit.
    player(1, 'Ann', [0, 0, 0, 0, 5, 5, 5]),
    player(2, 'Bob', [90, 90, 55, 56, 0, 0, 0]),
    player(3, 'Cy', [10, 80, 90]),
  ],
}

test('Lappu & Loppu needs all other players of the round to be above the limit', () => {
  assert.deepEqual(
    lappuLoppu(game).map((x) => [x.name, x.round, x.othersPoints]),
    [
      ['Ann', 2, 170],
      ['Ann', 4, 56],
    ],
  )
})

test('placing rates', () => {
  const [ann, bob, cy] = placingStats([game])
  assert.deepEqual([ann!.rate, ann!.lappuLoppu], [1, 2])
  assert.equal(bob!.rate, 4 / 7)
  assert.deepEqual(cy!.rates, [1, 0, 0, null, null, null, null])
  assert.equal(cy!.games, 0)
})
