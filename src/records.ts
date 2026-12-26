import type { Game, GamePlayer } from './db.ts'
import { ROUNDS, TARGETS } from './db.ts'
import { t } from './i18n.ts'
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
  /** The run has not ended. */
  open?: boolean
  /** Only for the player who set the record first: the number of games played since then. */
  stood?: number
}

/** A record is old when it has stood for at least two thirds of all games. With few games, no record is old. */
const OLD_SHARE = 2 / 3
const OLD_MIN_GAMES = 20

export type RecordList = {
  title: string
  /** The full name, if the title is not clear outside of its section. */
  name?: string
  /** Counts over all games. */
  career: boolean
  about?: string
  entries: (Entry & { rank: number })[]
  /** Names of all players who share the first rank. */
  leaders: string[]
  /** The record has stood for a long time. */
  old: boolean
}
export type RecordSection = {
  id: string
  title: string
  lists: RecordList[]
}

const entry = (game: Game, player: GamePlayer, value: number, detail?: string): Entry => ({
  value,
  playerId: player.id,
  name: player.name,
  game: game.number,
  detail,
})

/** For example "round 4 (333)". */
const roundName = (round: number) => t().inRound(round, TARGETS[round - 1]!)
const names = (players: GamePlayer[]) => players.map((p) => p.name).join(` ${t().and} `)
export const zeros = (player: GamePlayer) => player.scores.filter((points) => points === 0).length
export const runningTotal = (player: GamePlayer, round: number) =>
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

/** Points between first and second place. 0 if first place was shared. */
export const margin = (game: Game) => (winners(game).length > 1 ? 0 : runnersUp(game)[0]!.total - winners(game)[0]!.total)

/** How far each winner was ahead of the next player. 0 if first place was shared. */
function margins(game: Game): Entry[] {
  const won = winners(game)
  if (won.length > 1) {
    return won.map((p) => entry(game, p, 0, t().tiedWith(names(won.filter((other) => other !== p)))))
  }
  const second = runnersUp(game)
  return won.map((p) => entry(game, p, margin(game), t().aheadOf(names(second))))
}

/** The most points a player was behind the leader, after any round. */
export function biggestDeficit(game: Game, player: GamePlayer): { gap: number; round: number } {
  let best = { gap: 0, round: 0 }
  for (let round = 1; round < ROUNDS; round++) {
    const lowest = Math.min(...stayed(game).map((p) => runningTotal(p, round)))
    const gap = runningTotal(player, round) - lowest
    if (gap > best.gap) best = { gap, round }
  }
  return best
}

function comebacks(game: Game): Entry[] {
  return winners(game).flatMap((winner) => {
    const best = biggestDeficit(game, winner)
    return best.gap ? [entry(game, winner, best.gap, t().afterRound(best.round, TARGETS[best.round - 1]!))] : []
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
    return best.gap ? [entry(game, loser, best.gap, t().afterRound(best.round, TARGETS[best.round - 1]!))] : []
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
    return best > 1 ? [entry(game, player, best, t().roundRange(end - best + 1, end))] : []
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
  for (const streak of open.values()) Object.assign(streak, { detail: t().stillGoing, open: true })
  return all.filter((streak) => streak.value > 1)
}

/** Runs of games in a row that a player took part in, also if they left early. */
function attendance(games: Game[]): Entry[] {
  let open = new Map<number, Entry>()
  const all: Entry[] = []
  for (const game of games) {
    const next = new Map<number, Entry>()
    for (const player of game.players) {
      const streak = open.get(player.id) ?? entry(game, player, 0)
      if (!streak.value) all.push(streak)
      streak.value++
      streak.toGame = game.number
      next.set(player.id, streak)
    }
    open = next
  }
  for (const streak of open.values()) Object.assign(streak, { detail: t().stillGoing, open: true })
  return all.filter((streak) => streak.value > 1)
}

function lappuEntries(games: Game[]) {
  const all = games.flatMap(lappuLoppu)
  const group = (key: (x: (typeof all)[number]) => string) => {
    const groups = new Map<string, typeof all>()
    for (const x of all) groups.set(key(x), [...(groups.get(key(x)) ?? []), x])
    return [...groups.values()]
  }
  const base = (x: (typeof all)[number]) => ({ playerId: x.playerId, name: x.name, game: x.game.number })
  return {
    career: group((x) => `${x.playerId}`).map((list) => ({ ...base(list.at(-1)!), value: list.length, detail: t().latest })),
    inGame: group((x) => `${x.playerId}:${x.game.number}`)
      .filter((list) => list.length > 1)
      .map((list) => ({ ...base(list[0]!), value: list.length, detail: t().roundList(list.map((x) => x.round).join(', ')) })),
    biggest: all.map((x) => ({ ...base(x), value: x.othersPoints, detail: roundName(x.round) })),
  }
}

/** Players with at least this many complete games. */
export function eligiblePlayers(allGames: Game[], minGames: number): Set<number> {
  const played = new Map<number, number>()
  for (const { id } of finished(allGames).flatMap(stayed)) played.set(id, (played.get(id) ?? 0) + 1)
  return new Set([...played].filter(([, games]) => games >= minGames).map(([id]) => id))
}

/** `minGames` limits who can hold a record. Other players still count as opponents. */
export function recordSections(allGames: Game[], minGames: number, top: number): RecordSection[] {
  const games = finished(allGames)
  const eligible = eligiblePlayers(games, minGames)

  /** The first entry that reached the best result. None if that run is still going, because the record still grows. */
  const holder = (best: Entry[]) => {
    const end = (e: Entry) => e.toGame ?? e.game
    const first = best.reduce<Entry | undefined>((a, b) => (a && end(a) <= end(b) ? a : b), undefined)
    return first?.open ? undefined : first
  }

  /** `career` is for counts over all games. They grow bit by bit, so nobody set them in one game. */
  const list = (title: string, order: 'low' | 'high', entries: Entry[], about?: string, career = false): RecordList => {
    const sorted = entries
      .filter((e) => eligible.has(e.playerId))
      .sort((a, b) => (order === 'low' ? a.value - b.value : b.value - a.value) || a.game - b.game)
    const best = sorted.filter((e) => e.value === sorted[0]!.value)
    const first = career ? undefined : holder(best)
    const stood = first && games.filter((g) => g.number > (first.toGame ?? first.game)).length
    return {
      title,
      about,
      career,
      leaders: [...new Set(best.map((e) => e.name))],
      old: stood !== undefined && stood >= Math.max(OLD_MIN_GAMES, games.length * OLD_SHARE),
      entries: sorted.slice(0, top).map((e) => ({
        ...e,
        rank: sorted.findIndex((x) => x.value === e.value) + 1,
        stood: e === first ? stood : undefined,
      })),
    }
  }
  const totals = (pick: (game: Game) => GamePlayer[]) => games.flatMap((g) => pick(g).map((p) => entry(g, p, p.total)))
  const roundWins = (pick: (game: Game) => GamePlayer[]) =>
    games.flatMap((g) => pick(g).map((p) => entry(g, p, zeros(p), t().totalPoints(p.total)))).filter((e) => e.value > 0)
  const rounds = games.flatMap((g) =>
    g.players.flatMap((p) => p.scores.map((points, i) => ({ ...entry(g, p, points, roundName(i + 1)), round: i + 1 }))),
  )

  const lappu = lappuEntries(games)

  return [
    {
      id: 'totals',
      title: t().record.totals,
      lists: [
        list(t().record.lowestWins, 'low', totals(winners)),
        list(t().record.highestWins, 'high', totals(winners)),
        list(t().record.lowestSecond, 'low', totals(runnersUp), t().record.lowestSecondAbout),
        list(t().record.highestTotals, 'high', totals(stayed)),
      ],
    },
    {
      id: 'margins',
      title: t().record.margins,
      lists: [
        list(t().record.biggestWins, 'high', games.flatMap(margins), t().record.marginAbout),
        list(t().record.closestWins, 'low', games.flatMap(margins), t().record.marginAbout),
        list(t().record.comebacks, 'high', games.flatMap(comebacks), t().record.comebacksAbout),
        list(t().record.lostLeads, 'high', games.flatMap(lostLeads), t().record.lostLeadsAbout),
      ],
    },
    {
      id: 'streaks',
      title: t().record.streaks,
      lists: [
        list(t().record.winStreak, 'high', gameStreaks(games, true), t().record.streakAbout),
        list(t().record.loseStreak, 'high', gameStreaks(games, false), t().record.streakAbout),
        list(t().record.roundStreak, 'high', games.flatMap(roundRuns), t().record.inOneGame),
        list(t().record.attendance, 'high', attendance(games), t().record.attendanceAbout),
      ],
    },
    {
      id: 'round-wins',
      title: t().record.roundsWon,
      lists: [
        list(t().record.mostRounds, 'high', roundWins(stayed)),
        list(t().record.mostRoundsLost, 'high', roundWins(losers)),
      ],
    },
    {
      id: 'lappu-loppu',
      title: t().lappuLoppu,
      lists: [
        list(t().record.mostLappu, 'high', lappu.career, t().record.lappuAbout, true),
        { ...list(t().record.lappuInGame, 'high', lappu.inGame, t().record.lappuInGameAbout), name: t().record.lappuInGameName },
        { ...list(t().record.lappuCost, 'high', lappu.biggest, t().record.lappuCostAbout), name: t().record.lappuCostName },
      ],
    },
    {
      id: 'worst-rounds',
      title: t().record.worstRounds,
      lists: [
        { ...list(t().record.allRounds, 'high', rounds), name: t().record.worstRound },
        ...Array.from({ length: ROUNDS }, (_, i) => ({
          ...list(
            `${t().roundNumber(i + 1)}: ${TARGETS[i]}`,
            'high',
            rounds.filter((e) => e.round === i + 1).map((e) => ({ ...e, detail: undefined })),
          ),
          name: t().record.worstInRound(i + 1, TARGETS[i]!),
        })),
      ],
    },
  ]
}

export type Accolade = { section: string; name: string; entry: Entry & { rank: number } }

/** The places on the lists of records that come from one game, the best first. A run of games belongs to its last game. */
export function accolades(allGames: Game[], game: number, top: number): Accolade[] {
  return recordSections(allGames, 1, Infinity)
    .flatMap((section) =>
      section.lists
        .filter((list) => !list.career)
        .flatMap((list) =>
          list.entries
            .filter((e) => e.rank <= top && (e.toGame ?? e.game) === game)
            .map((entry) => ({ section: section.id, name: list.name ?? list.title, entry })),
        ),
    )
    .sort((a, b) => a.entry.rank - b.entry.rank)
}

/** The best place of one player on each list of records, the best first. */
export function playerRecords(allGames: Game[], id: number, top: number): Accolade[] {
  return recordSections(allGames, 1, Infinity)
    .flatMap((section) =>
      section.lists.flatMap((list) => {
        const entry = list.entries.find((e) => e.playerId === id)
        return entry && entry.rank <= top ? [{ section: section.id, name: list.name ?? list.title, entry }] : []
      }),
    )
    .sort((a, b) => a.entry.rank - b.entry.rank)
}

const BEST_MIN_GAMES = 5

/** Players whose lowest total of all games is from this game. Only players with enough games to compare. */
export function personalBests(allGames: Game[], game: number): GamePlayer[] {
  const games = finished(allGames)
  const eligible = eligiblePlayers(games, BEST_MIN_GAMES)
  const own = games.find((g) => g.number === game)
  return (own ? stayed(own) : []).filter(
    (p) =>
      eligible.has(p.id) && games.flatMap(stayed).every((other) => other.id !== p.id || other.total >= p.total),
  )
}
