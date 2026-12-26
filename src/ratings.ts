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
