import type { Game } from './db.ts'
import { finished, stayed, winners } from './stats.ts'

/**
 * Elo rating for games with several players.
 * - Everyone starts at 1000.
 * - A game counts as one match against each opponent: 1 for finishing ahead, 0.5 for a tie, 0 for behind.
 *   The result is divided by the number of opponents, so a big game does not count more than a small one.
 * - Only the order matters, not the point difference.
 * - A player who left early is ignored in that game.
 */
export const START = 1000
const K = 32
/** Ratings of players with fewer games are uncertain. */
export const CERTAIN_GAMES = 5

export type RatingPoint = { game: number; rating: number; change: number }

export type PlayerRating = {
  id: number
  name: string
  rating: number
  highest: number
  games: number
  wins: number
  /** The number of wins if every player had an equal chance in each game. */
  expectedWins: number
  history: RatingPoint[]
}

/** The chance that a player finishes ahead of an opponent. */
const chance = (rating: number, opponent: number) => 1 / (1 + 10 ** ((opponent - rating) / 400))

/** All rated players, best first. */
export function ratings(allGames: Game[]): PlayerRating[] {
  const table = new Map<number, PlayerRating>()
  for (const game of finished(allGames)) {
    const players = stayed(game)
    const won = winners(game)
    for (const { id, name } of players) {
      if (table.has(id)) continue
      table.set(id, { id, name, rating: START, highest: START, games: 0, wins: 0, expectedWins: 0, history: [] })
    }
    // Calculate all changes first, so that every player is compared with the ratings before the game.
    const changes = players.map((player) => {
      const own = table.get(player.id)!.rating
      let sum = 0
      for (const other of players) {
        if (other === player) continue
        const result = player.total < other.total ? 1 : player.total === other.total ? 0.5 : 0
        sum += result - chance(own, table.get(other.id)!.rating)
      }
      return (K * sum) / (players.length - 1)
    })
    players.forEach((player, i) => {
      const entry = table.get(player.id)!
      entry.rating += changes[i]!
      entry.highest = Math.max(entry.highest, entry.rating)
      entry.games++
      if (won.includes(player)) entry.wins++
      entry.expectedWins += 1 / players.length
      entry.history.push({ game: game.number, rating: entry.rating, change: changes[i]! })
    })
  }
  return [...table.values()].sort((a, b) => b.rating - a.rating)
}

/** One player and one of their games. */
export type RatingMoment = { player: PlayerRating; point: RatingPoint }

export type RatingHighlights = {
  highest: RatingMoment
  rise: RatingMoment
  drop: RatingMoment
  /** The player who was first after the most games. Null if no rating has been certain yet. */
  mostLed: { player: PlayerRating; games: number } | null
}

/** The highlights of all ratings, or null without games. Only certain ratings can be the highest or the first. */
export function ratingHighlights(all: PlayerRating[]): RatingHighlights | null {
  const moments = all.flatMap((player) =>
    player.history.map((point, i) => ({ player, point, certain: i + 1 >= CERTAIN_GAMES })),
  )
  if (!moments.length) return null
  // The oldest one wins a tie.
  moments.sort((a, b) => a.point.game - b.point.game)
  const most = (list: typeof moments, value: (m: RatingMoment) => number) =>
    list.reduce((best, m) => (value(m) > value(best) ? m : best))
  const certain = moments.filter((m) => m.certain)

  const now = new Map<PlayerRating, number>()
  const led = new Map<PlayerRating, number>()
  for (const game of new Set(moments.map((m) => m.point.game))) {
    for (const m of certain) if (m.point.game === game) now.set(m.player, m.point.rating)
    const first = [...now].sort((a, b) => b[1] - a[1])[0]
    if (first) led.set(first[0], (led.get(first[0]) ?? 0) + 1)
  }
  const leader = [...led].sort((a, b) => b[1] - a[1])[0]

  return {
    highest: most(certain.length ? certain : moments, (m) => m.point.rating),
    rise: most(moments, (m) => m.point.change),
    drop: most(moments, (m) => -m.point.change),
    mostLed: leader ? { player: leader[0], games: leader[1] } : null,
  }
}
