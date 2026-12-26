import { html } from 'hono/html'
import { ratingChart } from './chart.ts'
import type { Game } from './db.ts'
import { ROUNDS, TARGETS } from './db.ts'
import { t } from './i18n.ts'
import { placingStats } from './placing.ts'
import { ratings } from './ratings.ts'
import { card, columnChart, empty, totalsChart } from './record-charts.ts'
import { playerRecords } from './records.ts'
import { finished, headToHead, places, playerStats, roundSummary, stayed, winners, withPlayers } from './stats.ts'
import type { CountChoice } from './views.ts'
import { ACCOLADE_TOP, countFilter, gamesTable, num, percent, PLAYER_COUNTS, ratingText, timesChance } from './views.ts'

type Html = ReturnType<typeof html>
const LATEST_GAMES = 30
const rounds = Array.from({ length: ROUNDS }, (_, i) => i + 1)

/** `games` are the chosen games of all players. `count.all` has every game of this player. */
export function playerPage(id: number, games: Game[], count: CountChoice) {
  const own = games.filter((g) => g.players.some((p) => p.id === id))
  const stats = playerStats(games).find((s) => s.id === id)
  const filter = countFilter(count, `/players/${id}`)
  if (!stats) return html`${filter} <p>${t().noResults}</p>`

  const rated = ratings(games)
  const rating = rated.find((p) => p.id === id)
  const placing = placingStats(games).find((p) => p.id === id)!
  const results = finished(own).flatMap((game) => {
    const place = places(game).get(id)
    return place ? [{ game: game.number, place, total: game.players.find((p) => p.id === id)!.total }] : []
  })
  const placeCount = (place: number) => results.filter((r) => r.place === place).length
  /** A total, with a link to the first game that had it. */
  const total = (value: number | null) => {
    const found = results.find((r) => r.total === value)
    return found ? html`${value} <a href="/games/${found.game}">#${found.game}</a>` : '-'
  }
  const tiles: [label: string, value: Html | string | number, medal?: number][] = [
    [t().games, stats.games],
    [t().wins, stats.wins, 1],
    [t().profile.secondPlaces, placeCount(2), 2],
    [t().profile.thirdPlaces, placeCount(3), 3],
    [t().winRate, percent(stats.winRate)],
    [t().fairWinRate, rating ? timesChance(rating) : '-'],
    [t().rating, rating ? ratingText(rating) : '-'],
    [t().average, num(stats.average)],
    [t().bestGame, total(stats.best)],
    [t().worstGame, total(stats.worst)],
    [t().cardsPlaced, percent(placing.rate)],
    [t().lappuLoppu, placing.lappuLoppu],
  ]
  return html`
    ${filter}
    <dl class="tiles profile">
      ${tiles.map(
        ([label, value, medal]) =>
          html`<div class="${medal ? `medal-${medal}` : ''}">
            <dt>${label}</dt>
            <dd>${value}</dd>
          </div>`,
      )}
    </dl>
    ${results.length ? latestGames(results.slice(-LATEST_GAMES)) : ''}
    ${rating
      ? html`<h2>${t().rating}</h2>
          ${count.current === null ? '' : html`<p>${t().ratingCount(count.current)}</p>`} ${ratingChart(rated, [rating])}`
      : ''}
    <div class="records plain">
      ${recordCard(id, games, count)} ${versusCard(id, games, count)} ${averageCard(stats.roundAverages, games)}
      ${placedCard(placing.rates, games)}
      ${card(t().profile.totals, t().profile.totalsAbout, totalsChart(finished(own), id))} ${countCard(id, count.all)}
    </div>
    <h2>${t().games}</h2>
    ${gamesTable(own.toReversed())}
  `
}

/** The place in each of the latest games. Each one is a link to the game. */
const latestGames = (results: { game: number; place: number; total: number }[]) =>
  html`<h2>${t().profile.latest}</h2>
    <p><small>${t().profile.latestAbout(LATEST_GAMES)}</small></p>
    <figure class="chart" data-tips>
      <div class="plot latest">
        ${results.map((r) => {
          const text = t().profile.gameTip(r.game, r.place, r.total)
          return html`<a
            href="/games/${r.game}"
            class="${r.place <= 3 ? `medal-${r.place}` : ''}"
            aria-label="${text}"
            data-tip="${text}"
            >${r.place}</a
          >`
        })}
        <div class="tip" role="status" hidden></div>
      </div>
    </figure>`

function recordCard(id: number, games: Game[], count: CountChoice) {
  const found = playerRecords(games, id, ACCOLADE_TOP)
  const records = count.current === null ? '/records' : `/records?players=${count.current}`
  return card(
    t().profile.records,
    t().profile.recordsAbout(ACCOLADE_TOP),
    found.length
      ? html`<ol>
          ${found.map(
            ({ section, name, entry }) =>
              html`<li class="${entry.rank <= 3 ? `medal-${entry.rank}` : ''}">
                <span class="rank">${entry.rank}.</span>
                <strong>${entry.value}</strong>
                <span
                  ><a href="${records}#${section}">${name}</a>
                  <small
                    >${entry.detail ? `${entry.detail}, ` : ''}<a href="/games/${entry.game}">#${entry.game}</a>${
                      entry.toGame ? html` ${t().to} <a href="/games/${entry.toGame}">#${entry.toGame}</a>` : ''
                    }</small
                  ></span
                >
              </li>`,
          )}
        </ol>`
      : html`<p class="none">${t().accolades.none}</p>`,
  )
}

/** A bar for each opponent: the share of games ahead, tied and behind. */
function versusCard(id: number, games: Game[], count: CountChoice) {
  const opponents = headToHead(games, id)
  const query = count.current === null ? '' : `?players=${count.current}`
  const bar = (o: (typeof opponents)[number]) => {
    let x = 0
    return [
      { value: o.ahead, slot: 1 },
      { value: o.tied, slot: 0 },
      { value: o.behind, slot: 2 },
    ]
      .filter((part) => part.value)
      .map((part) => {
        const width = (part.value / o.games) * 100
        const at = x
        x += width
        return html`<rect class="bar s${part.slot}" x="${at}" y="0" width="${width}" height="10" />`
      })
  }
  return card(
    t().againstOpponents,
    t().profile.versusAbout,
    opponents.length
      ? html`<div class="versus">
          <ul class="legend">
            <li><span class="key round s1"></span>${t().ahead}</li>
            <li><span class="key round s0"></span>${t().tied}</li>
            <li><span class="key round s2"></span>${t().behind}</li>
          </ul>
          <ol>
            ${opponents.map(
              (o) =>
                html`<li>
                  <a class="who" href="/players/${o.id}${query}">${o.name}</a>
                  <span class="ahead">${o.ahead}</span>
                  <svg
                    viewBox="0 0 100 10"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label="${t().profile.versusAria(o.ahead, o.tied, o.behind)}"
                  >
                    ${bar(o)}
                  </svg>
                  <span>${o.behind}</span>
                </li>`,
            )}
          </ol>
        </div>`
      : empty(),
  )
}

const againstEveryone = (): { slot: 1 | 2; text: string }[] => [
  { slot: 1, text: t().player },
  { slot: 2, text: t().everyone },
]

function averageCard(averages: (number | null)[], games: Game[]) {
  const summary = roundSummary(games)
  return card(
    t().averageByRound,
    t().profile.averageAbout,
    columnChart(
      rounds.map((round, i) => ({
        label: `${round}`,
        note: TARGETS[i]!,
        parts: [{ value: averages[i] ?? 0, slot: 1 }],
        mark: summary[i]!.average ?? 0,
        cap: num(averages[i] ?? null),
        tip: t().profile.roundTip(round, num(averages[i] ?? null, 1), num(summary[i]!.average, 1)),
      })),
      { legend: againstEveryone() },
    ),
  )
}

function placedCard(rates: (number | null)[], games: Game[]) {
  const all = placingStats(games)
  // Every player counts by the number of rounds, so this is the share of all hands and not the mean of the players.
  const everyone = rounds.map((_, i) => {
    const hands = all.map((p) => ({ rate: p.rates[i] ?? 0, amount: p.hands[i]! }))
    const amount = hands.reduce((sum, h) => sum + h.amount, 0)
    return amount ? hands.reduce((sum, h) => sum + h.rate * h.amount, 0) / amount : 0
  })
  return card(
    t().cardsPlaced,
    t().profile.placedAbout,
    columnChart(
      rounds.map((round, i) => ({
        label: `${round}`,
        note: TARGETS[i]!,
        parts: [{ value: rates[i] ?? 0, slot: 1 }],
        mark: everyone[i]!,
        cap: percent(rates[i] ?? null),
        tip: t().profile.roundTip(round, percent(rates[i] ?? null), percent(everyone[i]!)),
      })),
      { legend: againstEveryone() },
    ),
  )
}

/** How often the player wins in games with 3, 4 and 5 players. Always from all games. */
function countCard(id: number, all: Game[]) {
  return card(
    t().profile.byCount,
    t().profile.byCountAbout,
    columnChart(
      PLAYER_COUNTS.map((n) => {
        const played = withPlayers(finished(all), n).filter((g) => stayed(g).some((p) => p.id === id))
        const won = played.filter((g) => winners(g).some((p) => p.id === id)).length
        const share = played.length ? won / played.length : null
        return {
          label: t().accolades.sameCount(n),
          note: t().profile.gameCount(played.length),
          parts: [{ value: share ?? 0, slot: 1 as const }],
          mark: 1 / n,
          cap: percent(share),
          tip: t().profile.byCountTip(n, won, played.length),
        }
      }),
      {
        legend: [
          { slot: 1, text: t().winRate },
          { slot: 2, text: t().profile.equalChance },
        ],
      },
    ),
  )
}
