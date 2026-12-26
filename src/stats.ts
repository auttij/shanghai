import type { Game, GamePlayer } from './db.ts'
import { ROUNDS } from './db.ts'

/**
 * Rules:
 * - Only finished games count.
 * - The lowest total wins. If players tie, each of them gets a win.
 * - A player who left early cannot win, and the game does not count in their game
 *   statistics. The rounds they played still count in the round statistics.
 */

export type PlayerStats = {
  id: number
  name: string
  games: number
  wins: number
  winRate: number | null
  average: number | null
  deviation: number | null
  best: number | null
  worst: number | null
  roundsPlayed: number
  roundWins: number
  roundWinRate: number
  worstRound: number
  roundAverages: (number | null)[]
}

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null

/** Sample standard deviation, the same as STDEV in Google Sheets. */
function deviation(values: number[]): number | null {
  if (values.length < 2) return null
  const average = mean(values)!
  return Math.sqrt(values.reduce((sum, v) => sum + (v - average) ** 2, 0) / (values.length - 1))
}

export const finished = (games: Game[]) => games.filter((g) => g.status === 'finished')
/** Games that started with this many players, or all games. */
export const withPlayers = (games: Game[], count: number | null) =>
  count === null ? games : games.filter((g) => g.players.length === count)
export const stayed = (game: Game) => game.players.filter((p) => p.leftAfterRound === null)

export function winners(game: Game): GamePlayer[] {
  if (game.status !== 'finished') return []
  const players = stayed(game)
  const lowest = Math.min(...players.map((p) => p.total))
  return players.filter((p) => p.total === lowest)
}

/** The place of each player in a finished game, by id. Equal totals share a place. Players who left have none. */
export function places(game: Game): Map<number, number> {
  if (game.status !== 'finished') return new Map()
  const players = stayed(game)
  return new Map(players.map((p) => [p.id, players.filter((other) => other.total < p.total).length + 1]))
}

export type Result = { game: number; place: number; total: number }

/** The place and total of one player in each finished game that they completed. */
export const playerResults = (games: Game[], id: number): Result[] =>
  finished(games).flatMap((game) => {
    const place = places(game).get(id)
    return place ? [{ game: game.number, place, total: game.players.find((p) => p.id === id)!.total }] : []
  })

export function playerStats(allGames: Game[]): PlayerStats[] {
  const data = new Map<number, { name: string; totals: number[]; wins: number; rounds: number[][] }>()
  for (const game of finished(allGames)) {
    const won = new Set(winners(game).map((p) => p.id))
    for (const player of game.players) {
      let entry = data.get(player.id)
      if (!entry) {
        entry = { name: player.name, totals: [], wins: 0, rounds: Array.from({ length: ROUNDS }, () => []) }
        data.set(player.id, entry)
      }
      player.scores.forEach((points, i) => entry.rounds[i]!.push(points))
      if (player.leftAfterRound !== null) continue
      entry.totals.push(player.total)
      if (won.has(player.id)) entry.wins++
    }
  }
  return [...data].map(([id, { name, totals, wins, rounds }]) => {
    const points = rounds.flat()
    const roundWins = points.filter((p) => p === 0).length
    return {
      id,
      name,
      games: totals.length,
      wins,
      winRate: totals.length ? wins / totals.length : null,
      average: mean(totals),
      deviation: deviation(totals),
      best: totals.length ? Math.min(...totals) : null,
      worst: totals.length ? Math.max(...totals) : null,
      roundsPlayed: points.length,
      roundWins,
      roundWinRate: points.length ? roundWins / points.length : 0,
      worstRound: Math.max(0, ...points),
      roundAverages: rounds.map(mean),
    }
  })
}

export function roundSummary(allGames: Game[]) {
  const games = finished(allGames)
  return Array.from({ length: ROUNDS }, (_, i) => {
    const points = games.flatMap((g) => g.players.flatMap((p) => p.scores[i] ?? []))
    return {
      round: i + 1,
      average: mean(points),
      highest: Math.max(0, ...points),
    }
  })
}

/** How one player did against each opponent, in games that both players completed. */
export function headToHead(allGames: Game[], playerId: number) {
  const opponents = new Map<number, { id: number; name: string; games: number; ahead: number; tied: number; behind: number }>()
  for (const game of finished(allGames)) {
    const players = stayed(game)
    const me = players.find((p) => p.id === playerId)
    if (!me) continue
    for (const other of players) {
      if (other === me) continue
      const entry = opponents.get(other.id) ?? { id: other.id, name: other.name, games: 0, ahead: 0, tied: 0, behind: 0 }
      entry.games++
      if (me.total < other.total) entry.ahead++
      else if (me.total === other.total) entry.tied++
      else entry.behind++
      opponents.set(other.id, entry)
    }
  }
  return [...opponents.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
}
