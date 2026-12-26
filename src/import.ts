import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { openDb, ROUNDS, transaction } from './db.ts'

/** Known errors in the sheet. Rows are sheet row numbers. */
const CORRECTIONS = [{ row: 664, player: 'Juhana', from: 10, to: 0 }]

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const input = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') cell += char
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}

type SheetGame = { row: number; players: { name: string; scores: number[] }[] }

/**
 * Games start every 10 rows: a row of names, a row of totals ("Yht."), then 7 rounds.
 * Players are in columns B to G.
 */
export function readGames(rows: string[][]): SheetGame[] {
  const games: SheetGame[] = []
  for (let top = 0; top + ROUNDS + 1 < rows.length; top += 10) {
    const sheetRow = top + 1
    const players: SheetGame['players'] = []
    for (let col = 1; col <= 6; col++) {
      const name = rows[top]![col]?.trim()
      if (!name) continue
      const scores: number[] = []
      for (let round = 1; round <= ROUNDS; round++) {
        const cell = rows[top + 1 + round]![col]!.trim()
        if (cell === '-') continue // the player had left
        if (!/^\d+$/.test(cell)) throw new Error(`Row ${sheetRow + 1 + round}, ${name}: bad score "${cell}"`)
        if (scores.length !== round - 1) throw new Error(`Row ${sheetRow + 1 + round}, ${name}: score after a gap`)
        scores.push(Number(cell))
      }
      const total = Number(rows[top + 1]![col])
      const sum = scores.reduce((a, b) => a + b, 0)
      if (total !== sum) throw new Error(`Row ${sheetRow + 1}, ${name}: total is ${total}, but the rounds add to ${sum}`)
      players.push({ name, scores })
    }
    if (players.length) games.push({ row: sheetRow, players })
  }

  for (const fix of CORRECTIONS) {
    const game = games.find((g) => fix.row > g.row && fix.row < g.row + 10)
    const player = game?.players.find((p) => p.name === fix.player)
    const index = game ? fix.row - game.row - 2 : -1
    if (!player || player.scores[index] === fix.to) continue
    if (player.scores[index] !== fix.from) throw new Error(`Row ${fix.row}: correction does not match the sheet`)
    player.scores[index] = fix.to
  }

  for (const game of games) {
    for (let i = 0; i < ROUNDS; i++) {
      const zeros = game.players.filter((p) => p.scores[i] === 0).length
      if (zeros !== 1) throw new Error(`Row ${game.row + 2 + i}: ${zeros} players have 0, expected 1`)
    }
  }
  return games
}

export function importGames(db: DatabaseSync, games: SheetGame[]): void {
  transaction(db, () => {
    const { count } = db.prepare('SELECT count(*) AS count FROM games').get() as { count: number }
    if (count) throw new Error(`The database already has ${count} games. Nothing was imported.`)
    games.forEach((game, index) => {
      const gameId = db
        .prepare(`INSERT INTO games (game_number, status) VALUES (?, 'finished')`)
        .run(index + 1).lastInsertRowid
      game.players.forEach(({ name, scores }, position) => {
        db.prepare('INSERT INTO players (name) VALUES (?) ON CONFLICT DO NOTHING').run(name)
        const { id } = db.prepare('SELECT id FROM players WHERE name = ?').get(name) as { id: number }
        const left = scores.length < ROUNDS ? scores.length : null
        db.prepare(
          'INSERT INTO game_players (game_id, player_id, position, left_after_round) VALUES (?, ?, ?, ?)',
        ).run(gameId, id, position, left)
        scores.forEach((points, i) => {
          db.prepare('INSERT INTO scores (game_id, player_id, round, points) VALUES (?, ?, ?, ?)').run(
            gameId,
            id,
            i + 1,
            points,
          )
        })
      })
    })
  })
}

if (import.meta.main) {
  const file = process.argv[2]
  if (!file) {
    console.error('Usage: npm run import -- <file.csv>')
    process.exit(1)
  }
  const games = readGames(parseCsv(readFileSync(file, 'utf8')))
  const path = process.env.DB_PATH ?? 'data/shanghai.db'
  importGames(openDb(path), games)
  console.log(`Imported ${games.length} games into ${path}`)
}
