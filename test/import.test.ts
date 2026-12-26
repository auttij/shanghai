import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadGames, openDb } from '../src/db.ts'
import { importGames, parseCsv, readGames } from '../src/import.ts'
import { lappuLoppu } from '../src/placing.ts'
import { playerStats, winners } from '../src/stats.ts'

const file = new URL('../data/sheet.csv', import.meta.url)
const skip = existsSync(file) ? false : 'data/ is not in the repository'

/** data/expected.json has real names, so it is not in the repository. */
type Expected = {
  /** The only results that may differ from the sheet: [games, wins, round wins]. */
  differences: Record<string, { result: [number, number, number]; why: string }>
  ties: string[][]
  /** Lappu & Loppu rounds that the players remember: [game, round, name]. */
  lappuLoppu: [number, number, string][]
}
const expectedFile = new URL('../data/expected.json', import.meta.url)

test('statistics match the sheet, except for known errors', { skip }, () => {
  const { differences, ties: expectedTies, lappuLoppu: remembered } = JSON.parse(readFileSync(expectedFile, 'utf8')) as Expected
  const rows = parseCsv(readFileSync(file, 'utf8'))
  const db = openDb(':memory:')
  importGames(db, readGames(rows))
  const games = loadGames(db)
  assert.equal(games.length, 78)

  const stats = new Map(playerStats(games).map((s) => [s.name, s]))
  assert.equal(stats.size, 26)
  const sheet = rows.slice(1, 24).filter((row) => row[8])
  assert.equal(sheet.length, 23)
  for (const row of sheet) {
    const name = row[8]!
    const actual = stats.get(name)!
    const expected = differences[name]?.result ?? [Number(row[9]), Number(row[10]), Number(row[11])]
    assert.deepEqual([actual.games, actual.wins, actual.roundWins], expected, name)
    if (!differences[name] && row[12]) {
      assert.equal(Math.round(actual.average!), Number(row[12]), `${name} average`)
      assert.equal(Math.round(actual.deviation!), Number(row[13]), `${name} deviation`)
    }
  }

  const ties = games.filter((g) => winners(g).length > 1)
  assert.deepEqual(ties.map((g) => winners(g).map((p) => p.name)), expectedTies)
  const found = games.flatMap(lappuLoppu).map((x) => `${x.game.number}, ${x.round}, ${x.name}`)
  for (const known of remembered) assert.ok(found.includes(known.join(', ')), `Lappu & Loppu ${known.join(', ')}`)

  assert.throws(() => importGames(db, readGames(rows)), /already has 78 games/)
})
