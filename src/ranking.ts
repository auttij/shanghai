import type { Game } from './db.ts'
import type { PlacingStats } from './placing.ts'
import { placingStats } from './placing.ts'
import type { PlayerRating } from './ratings.ts'
import { CERTAIN_GAMES, ratings } from './ratings.ts'
import type { PlayerStats } from './stats.ts'
import { finished, playerStats } from './stats.ts'

/** Everything that the table of players shows about one player. */
export type PlayerRow = { stats: PlayerStats; rating: PlayerRating; placing: PlacingStats }

/** The columns of the table. The lowest value is first. Infinity means that the player has no place in this order. */
export const SORTS = {
  // An uncertain rating has no place, the same as on the page of ratings.
  rating: (p: PlayerRow) => (p.rating.games < CERTAIN_GAMES ? Infinity : -p.rating.rating),
  games: (p: PlayerRow) => -p.stats.games,
  wins: (p: PlayerRow) => -p.stats.wins,
  winRate: (p: PlayerRow) => -p.stats.winRate!,
  fairWinRate: (p: PlayerRow) => -p.rating.wins / p.rating.expectedWins,
  average: (p: PlayerRow) => p.stats.average!,
  best: (p: PlayerRow) => p.stats.best!,
  roundWinRate: (p: PlayerRow) => -p.stats.roundWinRate,
  placed: (p: PlayerRow) => -p.placing.rate,
  lappuLoppu: (p: PlayerRow) => -p.placing.lappuLoppu,
}
export type Sort = keyof typeof SORTS

export type RankedPlayer = PlayerRow & { place: number | null }

/** Players with at least `min` complete games, in order. Equal values share a place. */
export function ranking(games: Game[], sort: Sort, min: number): RankedPlayer[] {
  const rated = new Map(ratings(games).map((p) => [p.id, p]))
  const placed = new Map(placingStats(games).map((p) => [p.id, p]))
  const rows = playerStats(games)
    .filter((s) => s.games >= Math.max(1, min))
    .map((stats) => ({ stats, rating: rated.get(stats.id)!, placing: placed.get(stats.id)! }))
  const value = SORTS[sort]
  return rows
    .map((row) => ({
      ...row,
      place: Number.isFinite(value(row)) ? rows.filter((other) => value(other) < value(row)).length + 1 : null,
    }))
    .sort(
      (a, b) =>
        (a.place ?? Infinity) - (b.place ?? Infinity) ||
        b.stats.games - a.stats.games ||
        a.stats.name.localeCompare(b.stats.name),
    )
}

/** How many places each player moved up (or down, if negative) in the newest finished game. Only players who moved. */
export function moves(games: Game[], sort: Sort, min: number): Map<number, number> {
  const before = new Map(ranking(finished(games).slice(0, -1), sort, min).map((p) => [p.stats.id, p.place]))
  return new Map(
    ranking(games, sort, min).flatMap((p) => {
      const old = before.get(p.stats.id)
      return old && p.place && old !== p.place ? [[p.stats.id, old - p.place] as const] : []
    }),
  )
}
