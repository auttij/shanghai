import type { Game, GamePlayer } from './db.ts'
import { ROUNDS, TARGETS } from './db.ts'
import { lappuLoppu } from './placing.ts'
import { finished, stayed, winners } from './stats.ts'

type Entry = {
  value: number
  playerId: number
  name: string
  game: number
  /** The last game, for records that span several games. */
  toGame?: number
  detail?: string
}

export type RecordList = { title: string; about?: string; entries: (Entry & { rank: number })[] }
export type RecordSection = { id: string; title: string; lists: RecordList[] }

const entry = (game: Game, player: GamePlayer, value: number, detail?: string): Entry => ({
  value,
  playerId: player.id,
  name: player.name,
  game: game.number,
  detail,
})

/** For example "round 4 (333)". */
const roundName = (round: number) => `round ${round} (${TARGETS[round - 1]})`
const names = (players: GamePlayer[]) => players.map((p) => p.name).join(' and ')
const zeros = (player: GamePlayer) => player.scores.filter((points) => points === 0).length
const runningTotal = (player: GamePlayer, round: number) =>
  player.scores.slice(0, round).reduce((sum, points) => sum + points, 0)

function losers(game: Game): GamePlayer[] {
  const won = winners(game)
  return stayed(game).filter((p) => !won.includes(p))
}

/** The players in second place. Empty if first place was shared, because then there is no second place. */
function runnersUp(game: Game): GamePlayer[] {
  if (winners(game).length > 1) return []
  const rest = losers(game)
  const lowest = Math.min(...rest.map((p) => p.total))
  return rest.filter((p) => p.total === lowest)
}

/** How far each winner was ahead of the next player. 0 if first place was shared. */
function margins(game: Game): Entry[] {
  const won = winners(game)
  if (won.length > 1) {
    return won.map((p) => entry(game, p, 0, `tied with ${names(won.filter((other) => other !== p))}`))
  }
  const second = runnersUp(game)
  return won.map((p) => entry(game, p, second[0]!.total - p.total, `ahead of ${names(second)}`))
}

/** The most points each winner was behind the leader, after any round. */
function comebacks(game: Game): Entry[] {
  return winners(game).flatMap((winner) => {
    let best = { gap: 0, round: 0 }
    for (let round = 1; round < ROUNDS; round++) {
      const lowest = Math.min(...stayed(game).map((p) => runningTotal(p, round)))
      const gap = runningTotal(winner, round) - lowest
      if (gap > best.gap) best = { gap, round }
    }
    return best.gap ? [entry(game, winner, best.gap, `after ${roundName(best.round)}`)] : []
  })
}

/** The biggest lead each loser had over all other players, after any round. */
function lostLeads(game: Game): Entry[] {
  return losers(game).flatMap((loser) => {
    let best = { gap: 0, round: 0 }
    for (let round = 1; round < ROUNDS; round++) {
      const next = Math.min(...stayed(game).filter((p) => p !== loser).map((p) => runningTotal(p, round)))
      const gap = next - runningTotal(loser, round)
      if (gap > best.gap) best = { gap, round }
    }
    return best.gap ? [entry(game, loser, best.gap, `after ${roundName(best.round)}`)] : []
  })
}

/** The longest run of rounds each player won in one game. */
function roundRuns(game: Game): Entry[] {
  return game.players.flatMap((player) => {
    let best = 0
    let end = 0
    let run = 0
    player.scores.forEach((points, i) => {
      run = points === 0 ? run + 1 : 0
      if (run > best) [best, end] = [run, i + 1]
    })
    return best > 1 ? [entry(game, player, best, `rounds ${end - best + 1} to ${end}`)] : []
  })
}

/** Runs of won or lost games. Games that a player missed, or left early, do not break a run. */
function gameStreaks(games: Game[], won: boolean): Entry[] {
  const open = new Map<number, Entry>()
  const all: Entry[] = []
  for (const game of games) {
    const best = winners(game)
    for (const player of stayed(game)) {
      if (best.includes(player) !== won) {
        open.delete(player.id)
        continue
      }
      let streak = open.get(player.id)
      if (!streak) {
        streak = entry(game, player, 0)
        open.set(player.id, streak)
        all.push(streak)
      }
      streak.value++
      streak.toGame = game.number
    }
  }
  for (const streak of open.values()) streak.detail = 'still going'
  return all.filter((streak) => streak.value > 1)
}

const LAPPU = 'Ended the round before anyone else placed their cards. Estimated from the scores.'

function lappuEntries(games: Game[]) {
  const all = games.flatMap(lappuLoppu)
  const group = (key: (x: (typeof all)[number]) => string) => {
    const groups = new Map<string, typeof all>()
    for (const x of all) groups.set(key(x), [...(groups.get(key(x)) ?? []), x])
    return [...groups.values()]
  }
  const base = (x: (typeof all)[number]) => ({ playerId: x.playerId, name: x.name, game: x.game.number })
  return {
    career: group((x) => `${x.playerId}`).map((list) => ({ ...base(list.at(-1)!), value: list.length, detail: 'latest' })),
    inGame: group((x) => `${x.playerId}:${x.game.number}`)
      .filter((list) => list.length > 1)
      .map((list) => ({ ...base(list[0]!), value: list.length, detail: `rounds ${list.map((x) => x.round).join(', ')}` })),
    biggest: all.map((x) => ({ ...base(x), value: x.othersPoints, detail: roundName(x.round) })),
  }
}

/** `minGames` limits who can hold a record. Other players still count as opponents. */
export function recordSections(allGames: Game[], minGames: number, top: number): RecordSection[] {
  const games = finished(allGames)
  const played = new Map<number, number>()
  for (const player of games.flatMap(stayed)) played.set(player.id, (played.get(player.id) ?? 0) + 1)

  const list = (title: string, order: 'low' | 'high', entries: Entry[], about?: string): RecordList => {
    const sorted = entries
      .filter((e) => (played.get(e.playerId) ?? 0) >= minGames)
      .sort((a, b) => (order === 'low' ? a.value - b.value : b.value - a.value) || a.game - b.game)
    return {
      title,
      about,
      entries: sorted.slice(0, top).map((e) => ({ ...e, rank: sorted.findIndex((x) => x.value === e.value) + 1 })),
    }
  }
  const totals = (pick: (game: Game) => GamePlayer[]) => games.flatMap((g) => pick(g).map((p) => entry(g, p, p.total)))
  const roundWins = (pick: (game: Game) => GamePlayer[]) =>
    games.flatMap((g) => pick(g).map((p) => entry(g, p, zeros(p), `total ${p.total}`))).filter((e) => e.value > 0)
  const rounds = games.flatMap((g) =>
    g.players.flatMap((p) => p.scores.map((points, i) => ({ ...entry(g, p, points, roundName(i + 1)), round: i + 1 }))),
  )

  const lappu = lappuEntries(games)

  return [
    {
      id: 'totals',
      title: 'Totals',
      lists: [
        list('Lowest winning totals', 'low', totals(winners)),
        list('Highest winning totals', 'high', totals(winners)),
        list('Lowest second place totals', 'low', totals(runnersUp), 'Great games that still lost.'),
        list('Highest totals', 'high', totals(stayed)),
      ],
    },
    {
      id: 'margins',
      title: 'Wins and near misses',
      lists: [
        list('Biggest wins', 'high', games.flatMap(margins), 'Points between first and second place.'),
        list('Closest wins', 'low', games.flatMap(margins), 'Points between first and second place.'),
        list('Biggest comebacks', 'high', games.flatMap(comebacks), 'The most points a winner was behind the leader.'),
        list('Biggest lost leads', 'high', games.flatMap(lostLeads), 'The biggest lead of a player who did not win.'),
      ],
    },
    {
      id: 'streaks',
      title: 'Streaks',
      lists: [
        list('Most wins in a row', 'high', gameStreaks(games, true), "Counts only the player's own games."),
        list('Most games in a row without a win', 'high', gameStreaks(games, false), "Counts only the player's own games."),
        list('Most rounds won in a row', 'high', games.flatMap(roundRuns), 'In one game.'),
      ],
    },
    {
      id: 'round-wins',
      title: 'Rounds won',
      lists: [
        list('Most rounds won in a game', 'high', roundWins(stayed)),
        list('Most rounds won without winning the game', 'high', roundWins(losers)),
      ],
    },
    {
      id: 'lappu-loppu',
      title: 'Lappu & Loppu',
      lists: [
        list('Most Lappu & Loppu', 'high', lappu.career, LAPPU),
        list('Most in one game', 'high', lappu.inGame, 'At least two in the same game.'),
        list('Most expensive for the others', 'high', lappu.biggest, 'Points that the other players got in total.'),
      ],
    },
    {
      id: 'worst-rounds',
      title: 'Worst rounds',
      lists: [
        list('All rounds', 'high', rounds),
        ...Array.from({ length: ROUNDS }, (_, i) =>
          list(
            `Round ${i + 1}: ${TARGETS[i]}`,
            'high',
            rounds.filter((e) => e.round === i + 1).map((e) => ({ ...e, detail: undefined })),
          ),
        ),
      ],
    },
  ]
}
