import type { Game } from './db.ts'
import { MAX_JOKERS, ROUNDS } from './db.ts'
import { hasPlaced } from './placing.ts'
import { finished, places, stayed } from './stats.ts'

/** Only rounds where somebody counted the jokers. Old games have none. */
export type JokerStats = {
  /** Rounds, by the number of jokers that a player got in the round. */
  byRound: { jokers: number; hands: number; average: number; winRate: number; placedRate: number }[]
  /** Complete games, by the number of jokers that a player got in the whole game. The last group has that many or more. */
  byGame: { jokers: number; games: number; average: number; winRate: number; place: number }[]
  /** `expected` is the number of jokers if every round had shared its jokers equally. */
  players: { id: number; name: string; rounds: number; jokers: number; expected: number }[]
}

export const MANY_JOKERS = 5

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
const share = <T>(list: T[], test: (x: T) => boolean) => list.filter(test).length / list.length

export function jokerStats(allGames: Game[]): JokerStats {
  const games = finished(allGames)
  const hands: { id: number; name: string; jokers: number; expected: number; points: number; placed: boolean }[] = []
  for (const game of games) {
    for (let round = 1; round <= ROUNDS; round++) {
      const known = game.players.flatMap((p) => {
        const jokers = p.jokers[round - 1] ?? null
        return jokers === null ? [] : [{ p, jokers }]
      })
      const expected = known.reduce((sum, x) => sum + x.jokers, 0) / known.length
      for (const { p, jokers } of known) {
        hands.push({ id: p.id, name: p.name, jokers, expected, points: p.scores[round - 1]!, placed: hasPlaced(p, round) })
      }
    }
  }

  const whole = games.flatMap((game) => {
    const place = places(game)
    return stayed(game).flatMap((p) => {
      const known = p.jokers.filter((n) => n !== null)
      if (known.length < ROUNDS) return []
      return [{ jokers: known.reduce((a, b) => a + b, 0), total: p.total, place: place.get(p.id)! }]
    })
  })

  const players = new Map<number, JokerStats['players'][number]>()
  for (const hand of hands) {
    const entry = players.get(hand.id) ?? { id: hand.id, name: hand.name, rounds: 0, jokers: 0, expected: 0 }
    entry.rounds++
    entry.jokers += hand.jokers
    entry.expected += hand.expected
    players.set(hand.id, entry)
  }

  return {
    byRound: Array.from({ length: MAX_JOKERS + 1 }, (_, jokers) => jokers).flatMap((jokers) => {
      const same = hands.filter((h) => h.jokers === jokers)
      if (!same.length) return []
      return [
        {
          jokers,
          hands: same.length,
          average: mean(same.map((h) => h.points)),
          winRate: share(same, (h) => h.points === 0),
          placedRate: share(same, (h) => h.placed),
        },
      ]
    }),
    byGame: Array.from({ length: MANY_JOKERS + 1 }, (_, jokers) => jokers).flatMap((jokers) => {
      const same = whole.filter((g) => Math.min(g.jokers, MANY_JOKERS) === jokers)
      if (!same.length) return []
      return [
        {
          jokers,
          games: same.length,
          average: mean(same.map((g) => g.total)),
          winRate: share(same, (g) => g.place === 1),
          place: mean(same.map((g) => g.place)),
        },
      ]
    }),
    players: [...players.values()].sort((a, b) => b.jokers / b.rounds - a.jokers / a.rounds || b.rounds - a.rounds),
  }
}
