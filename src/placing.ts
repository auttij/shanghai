import type { Game, GamePlayer } from './db.ts'
import { ROUNDS } from './db.ts'
import { finished } from './stats.ts'

/**
 * New games record if a player placed their cards. For old games, it is estimated from the points.
 *
 * Cards are worth 2 to 13 (2 to K), an ace is 21, and the joker (2 of clubs) is 21. A player who has not placed
 * holds 11, 13, 15 or 17 cards, and 2 more in round 7. A player who placed has a few cards left.
 *
 * The limit comes from real scores, not from random hands: players throw away high cards when they are at risk,
 * so a full hand can be cheap, and players who placed rarely hold aces or jokers.
 * - In the first 78 games, rounds 4 to 7 have no score from 54 to 61.
 * - In round 2, scores of 58, 65 and 69 are known to be hands that were not placed.
 */
export const PLACED_MAX = 55

export const estimatePlaced = (points: number) => points <= PLACED_MAX

/** Only for rounds that the player took part in. */
export function hasPlaced(player: GamePlayer, round: number): boolean {
  const points = player.scores[round - 1]!
  return points === 0 || (player.placed[round - 1] ?? estimatePlaced(points))
}

/**
 * What to save for one player. `choice` is undefined if the browser did not show the boxes.
 * A correction of an old round does not turn an unchanged estimate into a fact.
 */
export function markToSave(player: GamePlayer, round: number, points: number, choice?: boolean): boolean | null {
  if (points === 0) return null
  const before = player.placed[round - 1]
  if (choice === undefined) return player.scores[round - 1] === points ? (before ?? null) : null
  return before === null && choice === estimatePlaced(points) ? null : choice
}

export type LappuLoppu = { game: Game; round: number; playerId: number; name: string; othersPoints: number }

/** Rounds of one game that a player ended before anyone else placed their cards. */
export function lappuLoppu(game: Game): LappuLoppu[] {
  return Array.from({ length: ROUNDS }, (_, i) => i + 1).flatMap((round) => {
    const inRound = game.players.flatMap((p) => {
      const points = p.scores[round - 1]
      return points === undefined ? [] : [{ p, points }]
    })
    const winner = inRound.find((x) => x.points === 0)
    const others = inRound.filter((x) => x !== winner)
    if (!winner || !others.length || others.some((x) => hasPlaced(x.p, round))) return []
    const othersPoints = others.reduce((sum, x) => sum + x.points, 0)
    return [{ game, round, playerId: winner.p.id, name: winner.p.name, othersPoints }]
  })
}

export type PlacingStats = {
  id: number
  name: string
  games: number
  /** Per round: how often the player placed their cards, from 0 to 1. */
  rates: (number | null)[]
  /** Per round: how many times the player played it. */
  hands: number[]
  rate: number
  lappuLoppu: number
}

export function placingStats(allGames: Game[]): PlacingStats[] {
  const data = new Map<number, { name: string; games: number; rounds: boolean[][]; lappuLoppu: number }>()
  for (const game of finished(allGames)) {
    for (const p of game.players) {
      let entry = data.get(p.id)
      if (!entry) {
        entry = { name: p.name, games: 0, rounds: Array.from({ length: ROUNDS }, () => []), lappuLoppu: 0 }
        data.set(p.id, entry)
      }
      if (p.leftAfterRound === null) entry.games++
      p.scores.forEach((_, i) => entry.rounds[i]!.push(hasPlaced(p, i + 1)))
    }
    for (const found of lappuLoppu(game)) data.get(found.playerId)!.lappuLoppu++
  }
  const rate = (values: boolean[]) => (values.length ? values.filter(Boolean).length / values.length : null)
  return [...data].map(([id, { rounds, ...entry }]) => ({
    ...entry,
    id,
    rates: rounds.map(rate),
    hands: rounds.map((values) => values.length),
    rate: rate(rounds.flat()) ?? 0,
  }))
}

/** How often all players together placed their cards, by round. */
export function placedRates(all: PlacingStats[]): (number | null)[] {
  return Array.from({ length: ROUNDS }, (_, i) => {
    const hands = all.reduce((sum, p) => sum + p.hands[i]!, 0)
    return hands ? all.reduce((sum, p) => sum + (p.rates[i] ?? 0) * p.hands[i]!, 0) / hands : null
  })
}
