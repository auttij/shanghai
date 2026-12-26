import { html } from 'hono/html'
import type { Game, GamePlayer } from './db.ts'
import { ROUNDS, TARGETS } from './db.ts'
import { t } from './i18n.ts'
import { lappuLoppu } from './placing.ts'
import { biggestDeficit, eligiblePlayers, margin, runningTotal, zeros } from './records.ts'
import { finished, roundSummary, stayed, winners } from './stats.ts'

/**
 * The charts of the Records page. Each chart is a card with the same three parts as a list:
 * a heading, a short text and the content. public/chart.js shows `data-tip` as a tooltip.
 */
type Html = ReturnType<typeof html>
type Slot = 0 | 1 | 2 | 3 | 4 | 5 | 6
type Legend = { slot: Slot; text: string }[]

const WIDTH = 400
const HEIGHT = 230
/** Without the second line of labels. */
const PLAIN_HEIGHT = 212
const BASE = 188
const TOP = 24
const MOST_PLAYERS = 8
const FORM_GAMES = 30
const HIGH_SCORE = 100

const rounds = Array.from({ length: ROUNDS }, (_, i) => i + 1)

export const card = (title: string, about: string, content: Html, wide = false) =>
  html`<article class="visual ${wide ? 'wide' : ''}">
    <h3>${title}</h3>
    <p><small>${about}</small></p>
    ${content}
  </article>`

const figure = (label: string, height: number, content: Html | Html[], legend: Legend = []) =>
  html`<figure class="chart" data-tips>
    ${legend.length
      ? html`<ul class="legend">
          ${legend.map((l) => html`<li><span class="key round s${l.slot}"></span>${l.text}</li>`)}
        </ul>`
      : ''}
    <div class="plot">
      <svg viewBox="0 0 ${WIDTH} ${height}" role="img" aria-label="${label}">${content}</svg>
      <div class="tip" role="status" hidden></div>
    </div>
  </figure>`

export const empty = () => html`<p class="none">${t().noResults}</p>`

/** A bar with a round top and a square bottom. */
function barPath(x: number, y: number, width: number, height: number, round = true): string {
  const r = round ? Math.min(4, height, width / 2) : 0
  return `M${x} ${y + height}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + width - r}Q${x + width} ${y} ${x + width} ${y + r}V${y + height}Z`
}

type Column = {
  label: string
  /** A second, smaller line under the label. */
  note?: string
  /** From the bottom up. */
  parts: { value: number; slot: Slot }[]
  /** A line across the column, for a second number on the same scale. */
  mark?: number
  cap: string
  tip: string
}

/** `edges` puts each label at the left edge of its column, for columns that are ranges. */
export function columnChart(columns: Column[], { edges = false, legend = [] as Legend } = {}) {
  const sum = (c: Column) => c.parts.reduce((total, part) => total + part.value, 0)
  const max = Math.max(...columns.map((c) => Math.max(sum(c), c.mark ?? 0)))
  if (!(max > 0)) return empty()
  const slot = (WIDTH - 16) / columns.length
  const width = Math.min(24, slot * 0.7)
  const scale = (value: number) => (value / max) * (BASE - TOP)

  return figure(
    columns.map((c) => c.tip).join('; '),
    columns.some((c) => c.note) ? HEIGHT : PLAIN_HEIGHT,
    html`
      <line class="grid" x1="8" x2="${WIDTH - 8}" y1="${BASE}" y2="${BASE}" />
      ${columns.map((c, i) => {
        const left = 8 + i * slot
        const middle = left + slot / 2
        const filled = c.parts.filter((p) => p.value > 0)
        let y = BASE
        // The number is above the column, and also above the line if the line would cross it.
        const line = scale(c.mark ?? 0)
        const top = line > scale(sum(c)) - 2 && line < scale(sum(c)) + 20 ? line : scale(sum(c))
        return html`
          ${filled.map((p, k) => {
            const height = scale(p.value)
            y -= height
            const last = k === filled.length - 1
            const gap = last ? 0 : Math.min(2, height / 2) // between the parts
            return html`<path class="bar s${p.slot}" d="${barPath(middle - width / 2, y + gap, width, height - gap, last)}" />`
          })}
          ${c.mark === undefined
            ? ''
            : html`<line class="mark s2" x1="${middle - width / 2 - 5}" x2="${middle + width / 2 + 5}" y1="${BASE - scale(c.mark)}" y2="${BASE - scale(c.mark)}" />`}
          <text x="${middle}" y="${BASE - top - 6}" text-anchor="middle">${c.cap}</text>
          <text x="${edges ? left : middle}" y="${BASE + 17}" text-anchor="${edges && i === 0 ? 'start' : 'middle'}">${c.label}</text>
          ${c.note ? html`<text class="note" x="${middle}" y="${BASE + 33}" text-anchor="middle">${c.note}</text>` : ''}
          <rect class="hit" x="${left}" y="0" width="${slot}" height="${HEIGHT}" data-tip="${c.tip}" />
        `
      })}
    `,
    legend,
  )
}

/** Divides values into at most 12 ranges of equal size. */
function ranges(values: number[]) {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const count = (step: number) => Math.floor(high / step) - Math.floor(low / step) + 1
  const step = [5, 10, 20, 25, 50, 100, 200, 500].find((n) => count(n) <= 12) ?? 1000
  const first = Math.floor(low / step)
  return Array.from({ length: values.length ? count(step) : 0 }, (_, i) => {
    const from = (first + i) * step
    return { from, to: from + step - 1, has: (value: number) => value >= from && value < from + step }
  })
}

/** The totals of all players, or of one player. */
export function totalsChart(games: Game[], id?: number) {
  const all = games.flatMap((game) => {
    const won = winners(game)
    return stayed(game)
      .filter((p) => id === undefined || p.id === id)
      .map((p) => ({ total: p.total, won: won.includes(p) }))
  })
  return columnChart(
    ranges(all.map((x) => x.total)).map((range) => {
      const inside = all.filter((x) => range.has(x.total))
      const won = inside.filter((x) => x.won).length
      return {
        label: `${range.from}`,
        parts: [
          { value: won, slot: 1 },
          { value: inside.length - won, slot: 2 },
        ],
        cap: inside.length ? `${inside.length}` : '',
        tip: t().recordChart.totalsTip(range.from, range.to, won, inside.length - won),
      }
    }),
    {
      edges: true,
      legend: [
        { slot: 1, text: id === undefined ? t().winners : t().recordChart.won },
        { slot: 2, text: id === undefined ? t().others : t().recordChart.notWon },
      ],
    },
  )
}

/** The winning total of every game. The line is the record at that time. */
function progressChart(games: Game[], eligible: Set<number>) {
  let record = Infinity
  const wins = games.flatMap((game, index) => {
    const player = winners(game).find((p) => eligible.has(p.id))
    if (!player) return []
    const isRecord = player.total < record
    record = Math.min(record, player.total)
    return [{ index, game: game.number, value: player.total, name: player.name, isRecord }]
  })
  if (!wins.length) return empty()
  const records = wins.filter((w) => w.isRecord)
  const max = Math.max(1, ...wins.map((w) => w.value))
  const x = (index: number) => 24 + (index / Math.max(1, games.length - 1)) * (WIDTH - 48)
  const y = (value: number) => BASE - 8 - (value / max) * (BASE - TOP - 8)
  const line = records.map((r, i) => (i ? `H${x(r.index)}V${y(r.value)}` : `M${x(r.index)} ${y(r.value)}`)).join('')
  const tip = (w: (typeof wins)[number]) => t().recordChart.scoreTip(w.value, w.name, w.game)
  const last = records.at(-1)!
  return figure(
    records.map(tip).join('; '),
    PLAIN_HEIGHT,
    html`
      <line class="grid" x1="8" x2="${WIDTH - 8}" y1="${BASE}" y2="${BASE}" />
      <path class="line s1" d="${line}H${x(games.length - 1)}" />
      ${[...wins.filter((w) => !w.isRecord), ...records].map(
        (w) => html`<circle class="dot ${w.isRecord ? 's1' : 's0'}" cx="${x(w.index)}" cy="${y(w.value)}" r="${w.isRecord ? 5 : 4}" />`,
      )}
      <text class="name" x="${x(last.index)}" y="${y(last.value) - 10}" text-anchor="middle">${last.value}</text>
      <text x="24" y="${BASE + 17}" text-anchor="middle">#${games[0]!.number}</text>
      ${games.length > 1
        ? html`<text x="${WIDTH - 24}" y="${BASE + 17}" text-anchor="middle">#${games.at(-1)!.number}</text>`
        : ''}
      ${wins.map((w) => {
        const width = Math.min(24, x(1) - x(0))
        return html`<rect class="hit" x="${x(w.index) - width / 2}" y="0" width="${width}" height="${BASE}" data-tip="${tip(w)}" />`
      })}
    `,
    [
      { slot: 1, text: t().recordChart.newRecord },
      { slot: 0, text: t().recordChart.otherWins },
    ],
  )
}

function marginsChart(games: Game[]) {
  const all = games.map(margin)
  return columnChart(
    ranges(all).map((range) => {
      const count = all.filter(range.has).length
      return {
        label: `${range.from}`,
        parts: [{ value: count, slot: 1 }],
        cap: count ? `${count}` : '',
        tip: t().recordChart.marginTip(range.from, range.to, count),
      }
    }),
    { edges: true },
  )
}

/** The running totals of one game. `mark` shows how far a player was behind the leader after a round. */
function raceChart(game: Game, slots: Map<number, Slot>, winner?: GamePlayer, mark?: { gap: number; round: number }, legend: Legend = []) {
  const right = WIDTH - 104
  const players = [...game.players.filter((p) => p !== winner), ...(winner ? [winner] : [])] // the winner is drawn on top
  const max = Math.max(1, ...players.map((p) => p.total))
  const slot = (p: GamePlayer) => `s${slots.get(p.id) ?? 0}`
  const x = (r: number) => 12 + (r / ROUNDS) * (right - 12)
  const y = (points: number) => BASE - (points / max) * (BASE - TOP)
  const path = (p: GamePlayer) =>
    [0, ...p.scores.map((_, i) => i + 1)].map((r) => `${r ? 'L' : 'M'}${x(r)} ${y(runningTotal(p, r))}`).join('')

  // Name a line at its end only if there is space. The tooltip always names it.
  const named: number[] = []
  const ends = players.toReversed().map((p) => {
    const at = y(p.total)
    const free = p.leftAfterRound === null && named.every((other) => Math.abs(other - at) >= 14)
    if (free) named.push(at)
    return { p, at, free }
  })
  const played = rounds.slice(0, game.roundsPlayed)
  const tip = (r: number) => {
    const order = players
      .filter((p) => p.scores.length >= r)
      .map((p) => ({ name: p.name, total: runningTotal(p, r) }))
      .sort((a, b) => a.total - b.total)
    return `${t().roundNumber(r)}: ${order.map((o) => `${o.name} ${o.total}`).join(', ')}`
  }
  const lowest = mark && Math.min(...stayed(game).map((p) => runningTotal(p, mark.round)))

  return figure(
    played.map(tip).join('; '),
    PLAIN_HEIGHT,
    html`
      <line class="grid" x1="8" x2="${right}" y1="${BASE}" y2="${BASE}" />
      ${played.map((r) => html`<line class="cross" data-round="${r}" x1="${x(r)}" x2="${x(r)}" y1="${TOP - 12}" y2="${BASE}" visibility="hidden" />`)}
      ${players.map((p) => html`<path class="line ${slot(p)} ${p === winner ? 'first' : ''}" d="${path(p)}" />`)}
      ${mark && lowest !== undefined
        ? html`<line class="start" x1="${x(mark.round)}" x2="${x(mark.round)}" y1="${y(lowest)}" y2="${y(lowest + mark.gap)}" />`
        : ''}
      ${ends.toReversed().map(
        (e) => html`
          <circle class="dot ${slot(e.p)}" cx="${x(e.p.scores.length)}" cy="${e.at}" r="4" />
          ${e.free
            ? html`<text class="${e.p === winner ? 'name' : ''}" x="${x(e.p.scores.length) + 9}" y="${e.at + 4}">${short(e.p.name, 8)} ${e.p.total}</text>`
            : ''}
        `,
      )}
      ${rounds.map((r) => html`<text x="${x(r)}" y="${BASE + 17}" text-anchor="middle">${r}</text>`)}
      ${played.map(
        (r) =>
          html`<rect class="hit" x="${x(r - 0.5)}" y="0" width="${x(1) - x(0)}" height="${HEIGHT}" data-tip="${tip(r)}" />`,
      )}
    `,
    legend,
  )
}

/** The winner who was furthest behind the leader. If players share the win, one of them. */
function furthestBehind(game: Game, choose: (p: GamePlayer) => boolean = () => true) {
  return winners(game)
    .filter(choose)
    .map((winner) => ({ game, winner, ...biggestDeficit(game, winner) }))
    .reduce<{ game: Game; winner: GamePlayer; gap: number; round: number } | undefined>(
      (a, b) => (a && a.gap >= b.gap ? a : b),
      undefined,
    )
}

/** The game with the biggest comeback. */
function comebackCard(games: Game[], eligible: Set<number>) {
  let best: ReturnType<typeof furthestBehind>
  for (const game of games) {
    const found = furthestBehind(game, (p) => eligible.has(p.id))
    if (found && found.gap > (best?.gap ?? 0)) best = found
  }
  const title = t().recordChart.comeback
  if (!best) return card(title, '', empty())
  return card(
    title,
    t().recordChart.comebackAbout(best.game.number, best.winner.name, best.gap, best.round),
    raceChart(best.game, new Map([[best.winner.id, 1]]), best.winner, best),
  )
}

/** The color of each player in one game, by seat. */
export const seatSlots = (game: Game) => new Map(game.players.map((p, i): [number, Slot] => [p.id, ((i % 6) + 1) as Slot]))

/** How one game went, for the page of the game. */
export function gameRace(game: Game): Html {
  const slots = seatSlots(game)
  const found = furthestBehind(game)
  const about = !found
    ? t().gameRace.about
    : found.gap
      ? t().gameRace.behind(found.winner.name, found.gap, found.round)
      : t().gameRace.ahead(found.winner.name)
  const legend = game.players.map((p) => ({ slot: slots.get(p.id)!, text: p.name }))
  return card(t().gameRace.title, about, raceChart(game, slots, found?.winner, found?.gap ? found : undefined, legend))
}

/** The latest games of the players with the most games, one square for each game. */
function formChart(games: Game[], eligible: Set<number>) {
  const own = new Map<number, { name: string; results: { game: number; won: boolean }[] }>()
  for (const game of games) {
    const won = winners(game)
    for (const p of stayed(game).filter((x) => eligible.has(x.id))) {
      const entry = own.get(p.id) ?? { name: p.name, results: [] }
      entry.results.push({ game: game.number, won: won.includes(p) })
      own.set(p.id, entry)
    }
  }
  const rows = [...own.values()].sort((a, b) => b.results.length - a.results.length).slice(0, MOST_PLAYERS)
  if (!rows.length) return empty()
  return html`<figure class="chart" data-tips>
    <ul class="legend">
      <li><span class="key round s1"></span>${t().recordChart.won}</li>
      <li><span class="key round s0"></span>${t().recordChart.notWon}</li>
    </ul>
    <div class="plot">
      <ul class="form">
        ${rows.map(({ name, results }) => {
          const latest = results.slice(-FORM_GAMES)
          const wins = latest.filter((r) => r.won).length
          return html`<li>
            <span class="who">${name}</span>
            <span class="cells" role="img" aria-label="${t().recordChart.formAria(name, wins, latest.length)}">
              ${Array.from({ length: FORM_GAMES - latest.length }, () => html`<i></i>`)}${latest.map(
                (r) =>
                  html`<i
                    class="${r.won ? 's1' : 's0'}"
                    data-tip="${t().gameNumber(r.game)}: ${name}, ${(r.won ? t().recordChart.won : t().recordChart.notWon).toLowerCase()}"
                  ></i>`,
              )}
            </span>
            <span class="count" aria-hidden="true">${wins}/${latest.length}</span>
          </li>`
        })}
      </ul>
      <div class="tip" role="status" hidden></div>
    </div>
  </figure>`
}

/** How often a player won the game, by the number of rounds they won in it. */
function winChanceChart(games: Game[]) {
  const all = games.flatMap((game) => stayed(game).map((p) => ({ rounds: zeros(p), won: winners(game).includes(p) })))
  const most = Math.max(0, ...all.map((x) => x.rounds))
  return columnChart(
    Array.from({ length: most + 1 }, (_, count) => {
      const same = all.filter((x) => x.rounds === count)
      const won = same.filter((x) => x.won).length
      const share = same.length ? won / same.length : 0
      const percent = `${Math.round(share * 100)}${t().percentSign}`
      return {
        label: `${count}`,
        parts: [{ value: share, slot: 1 }],
        cap: same.length ? percent : '-',
        tip: t().recordChart.winChanceTip(count, won, same.length),
      }
    }),
  )
}

const short = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1)}…` : name)

/** One bar for each player, the highest first. Counts something in every game of the player. */
function playerBars(games: Game[], eligible: Set<number>, count: (player: GamePlayer) => number) {
  const totals = new Map<number, { name: string; value: number }>()
  for (const p of games.flatMap((g) => g.players).filter((x) => eligible.has(x.id))) {
    totals.set(p.id, { name: p.name, value: (totals.get(p.id)?.value ?? 0) + count(p) })
  }
  const rows = [...totals.values()]
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .slice(0, MOST_PLAYERS)
  if (!rows.length) return empty()
  const left = 104
  const step = 28
  const tip = (r: (typeof rows)[number]) => `${r.name}: ${r.value}`
  return figure(
    rows.map(tip).join('; '),
    rows.length * step,
    rows.map((r, i) => {
      const width = (r.value / rows[0]!.value) * (WIDTH - left - 44)
      const radius = Math.min(4, width)
      const y = i * step + 6
      const bar = `M${left} ${y}H${left + width - radius}q${radius} 0 ${radius} 4v8q0 4 ${-radius} 4H${left}Z`
      return html`
        <text class="name" x="${left - 8}" y="${y + 13}" text-anchor="end">${short(r.name, 12)}</text>
        <path class="bar s1" d="${bar}" />
        <text x="${left + width + 7}" y="${y + 13}">${r.value}</text>
        <rect class="hit" x="0" y="${i * step}" width="${WIDTH}" height="${step}" data-tip="${tip(r)}" />
      `
    }),
  )
}

function lappuChart(games: Game[]) {
  const all = games.flatMap(lappuLoppu)
  return columnChart(
    rounds.map((round) => {
      const count = all.filter((x) => x.round === round).length
      return {
        label: `${round}`,
        note: TARGETS[round - 1]!,
        parts: [{ value: count, slot: 1 }],
        cap: `${count}`,
        tip: `${t().roundNumber(round)}: ${count}`,
      }
    }),
  )
}

function highestChart(games: Game[], eligible: Set<number>) {
  const averages = roundSummary(games)
  const legend: Legend = [
    { slot: 1, text: t().highest },
    { slot: 2, text: t().average },
  ]
  return columnChart(
    rounds.map((round, i) => {
      const points = games.flatMap((g) => g.players.filter((p) => eligible.has(p.id)).flatMap((p) => p.scores[i] ?? []))
      const highest = Math.max(0, ...points)
      const average = Math.round(averages[i]!.average ?? 0)
      return {
        label: `${round}`,
        note: TARGETS[i]!,
        parts: [{ value: highest, slot: 1 }],
        mark: average,
        cap: `${highest}`,
        tip: t().recordChart.highestTip(round, highest, average),
      }
    }),
    { legend },
  )
}

/** The charts for each section of the page, by the id of the section. */
export function recordCharts(allGames: Game[], minGames: number): Record<string, Html[]> {
  const games = finished(allGames)
  if (!games.length) return {}
  const eligible = eligiblePlayers(games, minGames)
  const text = t().recordChart
  const highScores = (p: GamePlayer) => p.scores.filter((points) => points >= HIGH_SCORE).length
  return {
    totals: [
      card(text.totals, text.totalsAbout, totalsChart(games)),
      card(text.progress, text.progressAbout, progressChart(games, eligible)),
    ],
    margins: [card(text.margins, text.marginsAbout, marginsChart(games)), comebackCard(games, eligible)],
    streaks: [card(text.form, text.formAbout(FORM_GAMES, MOST_PLAYERS), formChart(games, eligible), true)],
    'round-wins': [
      card(text.winChance, text.winChanceAbout, winChanceChart(games)),
      card(text.careerRounds, text.topPlayers(MOST_PLAYERS), playerBars(games, eligible, zeros)),
    ],
    'lappu-loppu': [card(text.lappu, text.lappuAbout, lappuChart(games))],
    'worst-rounds': [
      card(text.highest, text.highestAbout, highestChart(games, eligible)),
      card(text.highScores(HIGH_SCORE), text.topPlayers(MOST_PLAYERS), playerBars(games, eligible, highScores)),
    ],
  }
}
