import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { t } from './i18n.ts'

/** The target of each round. 3 is three of a kind, S is a straight flush of at least 4 cards. */
export const TARGETS = ['33', '3S', 'SS', '333', '33S', '3SS', 'SSS'] as const
export const ROUNDS = TARGETS.length

/** Two decks have two jokers. */
export const MAX_JOKERS = 2

export const MIN_PLAYERS = 3
export const MAX_PLAYERS = 5

export type Status = 'in_progress' | 'finished' | 'abandoned'

export type GamePlayer = {
  id: number
  name: string
  leftAfterRound: number | null
  /** Points by round. Index 0 is round 1. */
  scores: number[]
  /** By round: true or false if somebody recorded it, null if it must be estimated. See placing.ts. */
  placed: (boolean | null)[]
  /** By round: how many jokers the player got, or null if nobody counted. */
  jokers: (number | null)[]
  total: number
}

export type Game = {
  id: number
  number: number
  playedOn: string | null
  status: Status
  notes: string | null
  /** The id of the player who deals round 1, or null for the player in the first seat. */
  firstDealer: number | null
  players: GamePlayer[]
  roundsPlayed: number
}

/** A mistake in the user's input. The message is shown to the user. */
export class InputError extends Error {}

export function openDb(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  // Older databases do not have these columns.
  const addColumn = (table: string, name: string, type: string) => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all()
    if (!columns.some((column) => column.name === name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
  }
  addColumn('scores', 'placed', 'INTEGER CHECK (placed IN (0, 1))')
  addColumn('scores', 'jokers', 'INTEGER CHECK (jokers BETWEEN 0 AND 2)')
  addColumn('games', 'first_dealer', 'INTEGER REFERENCES players(id)')
  return db
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/** Most games first. Abandoned games do not count. */
export function listPlayers(db: DatabaseSync): { id: number; name: string; games: number }[] {
  return db
    .prepare(
      `SELECT p.id, p.name, count(g.id) AS games
       FROM players p
       LEFT JOIN game_players gp ON gp.player_id = p.id
       LEFT JOIN games g ON g.id = gp.game_id AND g.status <> 'abandoned'
       GROUP BY p.id ORDER BY games DESC, p.name`,
    )
    .all() as unknown as { id: number; name: string; games: number }[]
}

/** All games, oldest first. The data is small, so statistics use this list. */
export function loadGames(db: DatabaseSync): Game[] {
  const games = new Map<number, Game>()
  const gameRows = db
    .prepare('SELECT id, game_number, played_on, status, notes, first_dealer FROM games ORDER BY game_number')
    .all() as unknown as {
    id: number
    game_number: number
    played_on: string | null
    status: Status
    notes: string | null
    first_dealer: number | null
  }[]
  for (const row of gameRows) {
    games.set(row.id, {
      id: row.id,
      number: row.game_number,
      playedOn: row.played_on,
      status: row.status,
      notes: row.notes,
      firstDealer: row.first_dealer,
      players: [],
      roundsPlayed: 0,
    })
  }

  const playerRows = db
    .prepare(
      `SELECT gp.game_id, p.id, p.name, gp.left_after_round
       FROM game_players gp JOIN players p ON p.id = gp.player_id
       ORDER BY gp.game_id, gp.position`,
    )
    .all() as unknown as { game_id: number; id: number; name: string; left_after_round: number | null }[]
  const byKey = new Map<string, GamePlayer>()
  for (const row of playerRows) {
    const player: GamePlayer = {
      id: row.id,
      name: row.name,
      leftAfterRound: row.left_after_round,
      scores: [],
      placed: [],
      jokers: [],
      total: 0,
    }
    games.get(row.game_id)!.players.push(player)
    byKey.set(`${row.game_id}:${row.id}`, player)
  }

  const scoreRows = db
    .prepare('SELECT game_id, player_id, round, points, placed, jokers FROM scores ORDER BY round')
    .all() as unknown as {
    game_id: number
    player_id: number
    round: number
    points: number
    placed: number | null
    jokers: number | null
  }[]
  for (const row of scoreRows) {
    const player = byKey.get(`${row.game_id}:${row.player_id}`)!
    player.scores[row.round - 1] = row.points
    player.placed[row.round - 1] = row.placed === null ? null : row.placed === 1
    player.jokers[row.round - 1] = row.jokers
    player.total += row.points
    const game = games.get(row.game_id)!
    game.roundsPlayed = Math.max(game.roundsPlayed, row.round)
  }
  return [...games.values()]
}

export function getGame(db: DatabaseSync, number: number): Game | undefined {
  return loadGames(db).find((game) => game.number === number)
}

/** `names` is in seat order. Names that do not exist yet become new players. Empty names are ignored. */
export function createGame(db: DatabaseSync, names: string[], playedOn: string | null): number {
  const clean = names.map((name) => name.trim()).filter(Boolean)
  if (new Set(clean.map((name) => name.toLowerCase())).size !== clean.length) {
    throw new InputError(t().errors.twice)
  }
  if (clean.length < MIN_PLAYERS) throw new InputError(t().errors.tooFew(MIN_PLAYERS))
  if (clean.length > MAX_PLAYERS) throw new InputError(t().errors.tooMany(MAX_PLAYERS))
  if (clean.some((name) => name.length > 40)) throw new InputError(t().errors.longName)
  checkDate(playedOn)

  return transaction(db, () => {
    const { next } = db.prepare('SELECT coalesce(max(game_number), 0) + 1 AS next FROM games').get() as {
      next: number
    }
    const gameId = db
      .prepare('INSERT INTO games (game_number, played_on) VALUES (?, ?)')
      .run(next, playedOn).lastInsertRowid
    clean.forEach((name, position) => {
      db.prepare('INSERT INTO players (name) VALUES (?) ON CONFLICT DO NOTHING').run(name)
      const { id } = db.prepare('SELECT id FROM players WHERE name = ?').get(name) as { id: number }
      db.prepare('INSERT INTO game_players (game_id, player_id, position) VALUES (?, ?, ?)').run(gameId, id, position)
    })
    return next
  })
}

/** The players who took part in a round. */
export function activePlayers(game: Game, round: number): GamePlayer[] {
  return game.players.filter((p) => p.leftAfterRound === null || p.leftAfterRound >= round)
}

/** Who deals a round, and who starts it. The deal moves one seat each round and skips players who have left. */
export function dealing(game: Game, round: number): { dealer: GamePlayer; starter: GamePlayer } | null {
  const seats = game.players
  const next = (from: number, inRound: number) => {
    const active = new Set(activePlayers(game, inRound))
    for (let step = 0; step < seats.length; step++) {
      const seat = (from + step) % seats.length
      if (active.has(seats[seat]!)) return seat
    }
    return -1
  }
  let dealer = next(Math.max(0, seats.findIndex((p) => p.id === game.firstDealer)), 1)
  for (let r = 2; r <= round && dealer >= 0; r++) dealer = next(dealer + 1, r)
  if (dealer < 0) return null
  return { dealer: seats[dealer]!, starter: seats[next(dealer + 1, round)]! }
}

export function setFirstDealer(db: DatabaseSync, game: Game, playerId: number): void {
  if (game.status !== 'in_progress') throw new InputError(t().errors.notInProgress)
  if (!game.players.some((p) => p.id === playerId)) throw new InputError(t().errors.notInGame)
  db.prepare('UPDATE games SET first_dealer = ? WHERE id = ?').run(playerId, game.id)
}

/**
 * Adds the next round, or corrects an earlier one.
 * `jokers` has the counted numbers. If it has at least one player, the other players got none.
 */
export function saveRound(
  db: DatabaseSync,
  game: Game,
  round: number,
  points: Map<number, number>,
  placed = new Map<number, boolean | null>(),
  jokers = new Map<number, number>(),
): void {
  if (game.status === 'abandoned') throw new InputError(t().errors.abandoned)
  if (!Number.isInteger(round) || round < 1 || round > ROUNDS || round > game.roundsPlayed + 1) {
    throw new InputError(t().errors.order)
  }
  const active = activePlayers(game, round)
  const values = active.map((p) => points.get(p.id))
  if (values.some((v) => v === undefined || !Number.isInteger(v) || v < 0 || v > 1000)) {
    throw new InputError(t().errors.points)
  }
  if (values.filter((v) => v === 0).length !== 1) {
    throw new InputError(t().errors.oneZero)
  }
  if ([...jokers.values()].some((n) => !Number.isInteger(n) || n < 0 || n > MAX_JOKERS)) {
    throw new InputError(t().errors.jokers(MAX_JOKERS))
  }
  const counted = active.some((p) => jokers.has(p.id))
  transaction(db, () => {
    const save = db.prepare(
      `INSERT INTO scores (game_id, player_id, round, points, placed, jokers) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (game_id, player_id, round)
       DO UPDATE SET points = excluded.points, placed = excluded.placed, jokers = excluded.jokers`,
    )
    for (const player of active) {
      const mark = placed.get(player.id) ?? null
      const amount = counted ? (jokers.get(player.id) ?? 0) : null
      save.run(game.id, player.id, round, points.get(player.id)!, mark === null ? null : Number(mark), amount)
    }
    if (round === ROUNDS) db.prepare(`UPDATE games SET status = 'finished' WHERE id = ?`).run(game.id)
  })
}

/** Marks a player as gone after the current round, or brings them back if no round was played since. */
export function toggleLeft(db: DatabaseSync, game: Game, playerId: number): void {
  if (game.status !== 'in_progress') throw new InputError(t().errors.notInProgress)
  const player = game.players.find((p) => p.id === playerId)
  if (!player) throw new InputError(t().errors.notInGame)
  let value: number | null = null
  if (player.leftAfterRound === null) {
    if (activePlayers(game, game.roundsPlayed + 1).length <= 2) {
      throw new InputError(t().errors.twoMustStay)
    }
    value = game.roundsPlayed
  } else if (player.leftAfterRound !== game.roundsPlayed) {
    throw new InputError(t().errors.cannotReturn)
  }
  db.prepare('UPDATE game_players SET left_after_round = ? WHERE game_id = ? AND player_id = ?').run(
    value,
    game.id,
    playerId,
  )
}

export function abandonGame(db: DatabaseSync, game: Game): void {
  if (game.status !== 'in_progress') throw new InputError(t().errors.notInProgress)
  db.prepare(`UPDATE games SET status = 'abandoned' WHERE id = ?`).run(game.id)
}

/** Deletes a game with its scores, and players who have no other games. The other games keep their numbers. */
export function deleteGame(db: DatabaseSync, game: Game): void {
  transaction(db, () => {
    for (const table of ['scores', 'game_players']) db.prepare(`DELETE FROM ${table} WHERE game_id = ?`).run(game.id)
    db.prepare('DELETE FROM games WHERE id = ?').run(game.id)
    const remove = db.prepare('DELETE FROM players WHERE id = ? AND id NOT IN (SELECT player_id FROM game_players)')
    for (const player of game.players) remove.run(player.id)
  })
}

export function setDate(db: DatabaseSync, game: Game, playedOn: string | null): void {
  checkDate(playedOn)
  db.prepare('UPDATE games SET played_on = ? WHERE id = ?').run(playedOn, game.id)
}

function checkDate(date: string | null): void {
  if (date === null) return
  const parsed = new Date(`${date}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== date) {
    throw new InputError(t().errors.date)
  }
}
