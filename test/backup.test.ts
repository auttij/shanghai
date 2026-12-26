import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { backUp } from '../src/backup.ts'
import { createGame, loadGames, openDb } from '../src/db.ts'

test('one backup per day, the newest 60 are kept, and a backup can be opened', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'shanghai-'))
  try {
    const db = openDb(':memory:')
    createGame(db, ['Ann', 'Bob', 'Cy'], null)
    const day = (n: number) => new Date(Date.UTC(2026, 0, n, 12))
    for (let n = 1; n <= 62; n++) assert.ok(await backUp(db, dir, day(n)))
    assert.equal(await backUp(db, dir, day(62)), null)
    const files = readdirSync(dir).sort()
    assert.equal(files.length, 60)
    assert.equal(files[0], 'shanghai-2026-01-03.db')
    const copy = openDb(join(dir, files.at(-1)!))
    assert.equal(loadGames(copy)[0]!.players[1]!.name, 'Bob')
    copy.close()
  } finally {
    rmSync(dir, { recursive: true })
  }
})
