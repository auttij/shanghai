import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Game } from '../src/db.ts'
import { recordCharts } from '../src/record-charts.ts'
import { accolades, personalBests, playerRecords, recordSections } from '../src/records.ts'

const IDS: Record<string, number> = { Ann: 1, Bob: 2, Cy: 3 }

function game(number: number, scores: Record<string, number[]>): Game {
  const players = Object.entries(scores).map(([name, points]) => ({
    id: IDS[name]!,
    name,
    leftAfterRound: points.length < 7 ? points.length : null,
    scores: points,
    placed: [],
    jokers: [],
    total: points.reduce((a, b) => a + b, 0),
  }))
  return { id: number, number, playedOn: null, status: 'finished', notes: null, firstDealer: null, players, roundsPlayed: 7 }
}

const games = [
  // Bob leads by 50 after round 1, but Ann wins 50 to 60. Cy leaves early with the lowest total.
  game(1, { Ann: [50, 0, 0, 0, 0, 0, 0], Bob: [0, 10, 10, 10, 10, 10, 10], Cy: [20] }),
  // Ann and Bob tie at 30.
  game(2, { Ann: [0, 0, 0, 0, 10, 10, 10], Bob: [10, 10, 10, 0, 0, 0, 0] }),
  // Bob wins 0 to 70.
  game(3, { Ann: [10, 10, 10, 10, 10, 10, 10], Bob: [0, 0, 0, 0, 0, 0, 0] }),
]

function lists(min = 1, top = 10) {
  const all = recordSections(games, min, top).flatMap((s) => s.lists)
  return (title: string) =>
    all.find((l) => l.title === title)!.entries.map((e) => [e.rank, e.name, e.value, e.game, e.toGame ?? e.detail])
}

test('margins and second place', () => {
  const get = lists()
  assert.deepEqual(get('Biggest wins'), [
    [1, 'Bob', 70, 3, 'ahead of Ann'],
    [2, 'Ann', 10, 1, 'ahead of Bob'],
    [3, 'Ann', 0, 2, 'tied with Bob'],
    [3, 'Bob', 0, 2, 'tied with Ann'],
  ])
  assert.deepEqual(get('Lowest second place totals'), [
    [1, 'Bob', 60, 1, undefined],
    [2, 'Ann', 70, 3, undefined],
  ])
})

test('comebacks and lost leads', () => {
  const get = lists()
  assert.deepEqual(get('Biggest comebacks'), [
    [1, 'Ann', 50, 1, 'after round 1 (33)'],
    [2, 'Bob', 30, 2, 'after round 3 (SS)'],
  ])
  assert.deepEqual(get('Biggest lost leads'), [[1, 'Bob', 50, 1, 'after round 1 (33)']])
})

test('streaks', () => {
  const get = lists()
  assert.deepEqual(get('Most wins in a row'), [
    [1, 'Ann', 2, 1, 2],
    [1, 'Bob', 2, 2, 3],
  ])
  assert.deepEqual(get('Most games in a row without a win'), [])
  assert.deepEqual(get('Most rounds won in a row')[0], [1, 'Bob', 7, 3, 'rounds 1 to 7'])
})

test('filters limit who holds a record, and how many are shown', () => {
  const holders = (min: number) => new Set(lists(min)('Round 1: 33').map(([, name]) => name))
  assert.deepEqual(holders(3), new Set(['Ann', 'Bob']), 'Cy has no complete games')
  assert.deepEqual(holders(4), new Set())
  assert.equal(lists(1, 2)('All rounds').length, 2)
  assert.equal(lists()('All rounds')[0]![4], 'round 1 (33)')
})

test('games played in a row include games that a player left early', () => {
  const get = lists()
  assert.deepEqual(get('Most games played in a row'), [
    [1, 'Ann', 3, 1, 3],
    [1, 'Bob', 3, 1, 3],
  ])
})

test('all players who share the first rank are leaders, also if the list is cut', () => {
  const streaks = recordSections(games, 1, 1).find((s) => s.id === 'streaks')!.lists[0]!
  assert.equal(streaks.entries.length, 1)
  assert.deepEqual(streaks.leaders, ['Ann', 'Bob'])
})

const chartText = (id: string, from = games, min = 1) => (recordCharts(from, min)[id] ?? []).join('')

test('charts count the same facts as the lists', () => {
  assert.match(chartText('margins'), /Game 1: Ann was 50 points behind after round 1, and won/)
  assert.match(chartText('margins'), /0 to 9 points: 1 game;/)
  assert.match(chartText('totals'), /50: Ann, game 1; 30: Ann, game 2; 0: Bob, game 3/)
  assert.match(chartText('streaks'), /Bob: 2 wins in the latest 3 games/)
  assert.match(chartText('round-wins'), /7 rounds won: won the game 1 of 1 times/)
})

test('charts work without games or players, and escape names', () => {
  assert.deepEqual(recordCharts([], 1), {})
  assert.match(chartText('streaks', games, 20), /No results/)
  for (const id of Object.keys(recordCharts(games, 20))) assert.doesNotMatch(chartText(id, games, 20), /NaN|Infinity/, id)
  for (const id of Object.keys(recordCharts(games, 1))) assert.doesNotMatch(chartText(id), /NaN|Infinity/, id)
  const evil = games.map((g) => ({ ...g, players: g.players.map((p) => ({ ...p, name: `<b>"${p.name}` })) }))
  for (const id of Object.keys(recordCharts(evil, 1))) assert.doesNotMatch(chartText(id, evil), /<b>/, id)
})

test('how long a record has stood', () => {
  const quiet = (n: number) => game(n, { Ann: [10, 0, 10, 10, 10, 10, 10], Bob: [0, 20, 20, 20, 20, 20, 20] })
  const find = (all: Game[], title: string) =>
    recordSections(all, 1, 10).flatMap((s) => s.lists).find((l) => l.title === title)!
  const stood = (all: Game[], title: string) => find(all, title).entries.map((e) => e.stood).filter((n) => n !== undefined)

  assert.deepEqual(stood(games, 'Biggest wins'), [0], 'set in the latest game')
  assert.deepEqual(stood(games, 'Biggest comebacks'), [2])
  assert.deepEqual(stood(games, 'Most wins in a row'), [1], 'counts from the end of the first of two equal runs')
  assert.deepEqual(stood(games, 'Most games played in a row'), [], 'still going')
  assert.equal(find(games, 'Biggest comebacks').old, false, 'too few games')

  const many = [...games, ...Array.from({ length: 25 }, (_, i) => quiet(i + 4))]
  assert.deepEqual(stood(many, 'Biggest comebacks'), [27])
  assert.equal(find(many, 'Biggest comebacks').old, true)
  assert.deepEqual(stood(many, 'Most Lappu & Loppu'), [], 'a count over all games')
})

test('the places that one game has on the lists', () => {
  const found = accolades(games, 3, 10).map(({ name, entry }) => [entry.rank, entry.name, entry.value, name])
  assert.deepEqual(found[0]![0], 1)
  const has = (...row: unknown[]) => assert.ok(found.some((f) => JSON.stringify(f) === JSON.stringify(row)), String(row))
  has(1, 'Bob', 70, 'Biggest wins')
  has(1, 'Bob', 2, 'Most wins in a row')
  assert.ok(!found.some(([, , , name]) => name === 'Most Lappu & Loppu'), 'a count over all games is not from one game')
  assert.ok(!accolades(games, 1, 10).some(({ name }) => name === 'Most games played in a row'), 'a run belongs to its last game')
  assert.ok(accolades(games, 1, 1).every(({ entry }) => entry.rank === 1))
  assert.deepEqual(accolades(games, 99, 10), [])
})

test('a personal best needs enough games', () => {
  assert.deepEqual(personalBests(games, 3), [])
  const more = [...games, game(4, { Ann: [5], Bob: [0] }), ...[5, 6].map((n) => game(n, { Ann: [10, 0, 0, 0, 0, 0, 0], Bob: [0, 9, 9, 9, 9, 9, 9] }))]
  assert.deepEqual(personalBests(more, 3).map((p) => p.name), ['Bob'])
  assert.deepEqual(personalBests(more, 5).map((p) => p.name), ['Ann'])
  assert.deepEqual(personalBests(more, 6).map((p) => p.name), ['Ann'], 'an equal best counts')
})

test('the best place of a player on each list', () => {
  const found = playerRecords(games, 1, 10)
  const names = found.map(({ name }) => name)
  assert.equal(new Set(names).size, names.length, 'each list once')
  assert.ok(found.every(({ entry }) => entry.playerId === 1))
  const wins = found.find(({ name }) => name === 'Biggest wins')!.entry
  assert.deepEqual([wins.rank, wins.value, wins.game], [2, 10, 1])
  assert.ok(playerRecords(games, 1, 1).every(({ entry }) => entry.rank === 1))
})
