import { html } from 'hono/html'
import type { Role } from './auth.ts'
import { ratingChart } from './chart.ts'
import type { Game, GamePlayer } from './db.ts'
import { activePlayers, dealing, MAX_JOKERS, MAX_PLAYERS, MIN_PLAYERS, ROUNDS, TARGETS } from './db.ts'
import { scoreDots } from './dots.ts'
import { flags } from './flags.ts'
import type { Language } from './i18n.ts'
import { language, languageNames, t } from './i18n.ts'
import { jokerStats, MANY_JOKERS } from './jokers.ts'
import type { PlacingStats } from './placing.ts'
import { estimatePlaced, hasPlaced, lappuLoppu, PLACED_MAX } from './placing.ts'
import type { RankedPlayer, Sort } from './ranking.ts'
import { SORTS } from './ranking.ts'
import type { PlayerRating, RatingMoment } from './ratings.ts'
import { CERTAIN_GAMES, ratingHighlights, START } from './ratings.ts'
import { gameRace, seatSlots } from './record-charts.ts'
import type { Accolade, RecordList, RecordSection } from './records.ts'
import { runningTotal } from './records.ts'
import type { PlayerStats, Result, roundSummary } from './stats.ts'
import { finished, places, playerResults, winners, withPlayers } from './stats.ts'

type Html = ReturnType<typeof html>
const rounds = Array.from({ length: ROUNDS }, (_, i) => i + 1)

const roundHeaders = rounds.map((r) => html`<th scope="col">${r} <small class="target">${TARGETS[r - 1]}</small></th>`)

/** For example "2 × three of a kind + 1 × straight flush". */
export function targetText(round: number): string {
  const sets = [...TARGETS[round - 1]!]
  const count = (symbol: string, name: string) => {
    const amount = sets.filter((s) => s === symbol).length
    return amount ? [`${amount} × ${name}`] : []
  }
  return [...count('3', t().threes), ...count('S', t().straight)].join(' + ')
}

export const num = (value: number | null, digits = 0) => (value === null ? '-' : value.toFixed(digits).replace('.', t().decimal))
export const percent = (value: number | null) => (value === null ? '-' : `${Math.round(value * 100)}${t().percentSign}`)
const signed = (value: number) => {
  const rounded = Math.round(value * 10) / 10 || 0 // not -0
  return (rounded > 0 ? '+' : '') + num(rounded, 1)
}

/** `url` is the address of this page without a language, for the language links. */
export function layout(title: string, canEdit: boolean, body: Html | Html[], url: string) {
  const link = (code: Language) => `${url}${url.includes('?') ? '&' : '?'}lang=${code}`
  return html`<!doctype html>
    <html lang="${language()}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>${title} | Shanghai</title>
        <link rel="stylesheet" href="/style.css" />
        <script src="/chart.js" defer></script>
        <script src="/entry.js" defer></script>
        <script src="/records.js" defer></script>
      </head>
      <body>
        <header>
          <a class="brand" href="/">Shanghai</a>
          <nav>
            <a href="/">${t().players}</a>
            <a href="/ratings">${t().ratings}</a>
            <a href="/games">${t().games}</a>
            <a href="/rounds">${t().rounds}</a>
            <a href="/records">${t().records}</a>
            <a class="rules-narrow" href="/rules">${t().rules}</a>
          </nav>
          <div class="actions">
            <a class="rules-wide" href="/rules">${t().rules}</a>
            <div class="languages" role="group" aria-label="${t().language}">
              ${(Object.keys(languageNames) as Language[]).map(
                (code) =>
                  html`<a
                    href="${link(code)}"
                    lang="${code}"
                    hreflang="${code}"
                    title="${languageNames[code]}"
                    aria-label="${languageNames[code]}"
                    ${code === language() ? html`aria-current="true"` : ''}
                    >${flags[code]}</a
                  >`,
              )}
            </div>
            ${canEdit
              ? html`<a class="button" href="/games/new">${t().newGame}</a>`
              : html`<a class="login" href="/login">${t().logIn}</a>`}
          </div>
        </header>
        <main>
          <h1>${title}</h1>
          ${body}
        </main>
      </body>
    </html>`
}

/** The numbers of players that visitors can choose. The same as the limits for new games. */
export const PLAYER_COUNTS = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i)

/** `current` is the chosen number of players, or null for all games. `all` has the games of every number. */
export type CountChoice = { current: number | null; all: Game[] }

/** Adds the chosen number of players to a link that already has a query. */
const keepCount = ({ current }: CountChoice) => (current === null ? '' : `&players=${current}`)

/** The choice of games by the number of players. `query` has the other choices of the page. */
export function countFilter({ current, all }: CountChoice, path: string, query = '') {
  const games = finished(all)
  const link = (count: number | null, label: Html | string, aria: string) => {
    const search = [query, count === null ? '' : `players=${count}`].filter(Boolean).join('&')
    return html`<a
      href="${path}${search ? `?${search}` : ''}"
      aria-label="${aria}"
      ${count === current ? html`aria-current="true"` : ''}
      >${label}</a
    >`
  }
  return html`<div class="counts" role="group" aria-label="${t().playerCount}">
    <span>${t().playerCount}</span>
    <div class="segments">
      ${link(null, t().anyCount, t().anyCount)}
      ${PLAYER_COUNTS.map((n) => {
        const amount = withPlayers(games, n).length
        return link(n, html`${n} <small>(${amount})</small>`, t().countAria(n, amount))
      })}
    </div>
  </div>`
}

/** A square with the place in each game. Each one is a link to the game. `title` is for places without the tooltip of public/chart.js. */
export const placeSquares = (results: Result[], title = false) =>
  results.map((r) => {
    const text = t().profile.gameTip(r.game, r.place, r.total)
    return html`<a
      href="/games/${r.game}"
      class="${r.place <= 3 ? `medal-${r.place}` : ''}"
      aria-label="${text}"
      ${title ? html`title="${text}"` : html`data-tip="${text}"`}
      >${r.place}</a
    >`
  })

export const PLAYER_MINS = [1, 3, 5, 10]
const DEFAULT_MIN = 5

/** The highest limit up to DEFAULT_MIN that leaves at least three players, or else the lowest limit. */
export const defaultMin = (games: number[]) =>
  PLAYER_MINS.findLast((min) => min <= DEFAULT_MIN && games.filter((n) => n >= min).length >= 3) ?? PLAYER_MINS[0]!
const LATEST_PLACES = 5

/** The newest game, with its results. */
function newestGame(games: Game[]) {
  const game = games.findLast((g) => g.status !== 'abandoned')
  if (!game) return ''
  return html`<div class="card newest">
    <strong>${game.status === 'in_progress' ? t().gameNow : t().newestGame}: <a href="/games/${game.number}">#${game.number}</a></strong>
    <span>${results(game)}</span>
  </div>`
}

/** An arrow for a player who moved up or down in the newest game. */
function moveArrow(places: number | undefined) {
  if (!places) return ''
  const text = places > 0 ? t().movedUp(places) : t().movedDown(-places)
  return html`<span class="move ${places > 0 ? 'up' : 'down'}" role="img" aria-label="${text}" title="${text}"
    >${places > 0 ? '▲' : '▼'}${Math.abs(places)}</span
  >`
}

/** `games` are the chosen games. `moved` has the places that players moved in the newest game. `minChosen` is true if the visitor chose `min`. */
export function playersPage(
  players: RankedPlayer[],
  moved: Map<number, number>,
  sort: Sort,
  min: number,
  minChosen: boolean,
  games: Game[],
  count: CountChoice,
) {
  const cells: Record<Sort, (p: RankedPlayer) => string | number> = {
    rating: (p) => ratingText(p.rating),
    games: (p) => p.stats.games,
    wins: (p) => p.stats.wins,
    winRate: (p) => percent(p.stats.winRate),
    fairWinRate: (p) => timesChance(p.rating),
    average: (p) => num(p.stats.average),
    best: (p) => num(p.stats.best),
    roundWinRate: (p) => percent(p.stats.roundWinRate),
    placed: (p) => percent(p.placing.rate),
    lappuLoppu: (p) => p.placing.lappuLoppu,
  }
  const columns = Object.keys(SORTS) as Sort[]
  // The best number of each column is highlighted, unless all are the same. Many games are not a good result.
  const best = new Map<Sort, number>(
    columns
      .filter((key) => key !== 'games' && new Set(players.map(SORTS[key])).size > 1)
      .map((key) => [key, Math.min(...players.map(SORTS[key]))]),
  )
  // Only a limit that the visitor chose stays in the links.
  const keepMin = minChosen ? `&min=${min}` : ''
  const query = count.current === null ? '' : `?players=${count.current}`
  return html`
    ${countFilter(count, '/', `sort=${sort}${keepMin}`)}
    ${newestGame(games)}
    <p>${t().finishedGames(finished(games).length)}</p>
    <p class="filters">
      ${t().minGamesBefore}
      ${PLAYER_MINS.map(
        (n) =>
          html`<a href="/?sort=${sort}&min=${n}${keepCount(count)}" ${n === min ? html`aria-current="true"` : ''}>${n}</a> `,
      )}
      ${t().minGamesAfter}
    </p>
    ${players.length ? '' : html`<p>${t().noPlayersWithGames}</p>`}
    <div class="scroll" ${players.length ? '' : 'hidden'}>
      <table class="ranking">
        <thead>
          <tr>
            <th scope="col">${t().player}</th>
            <th scope="col">${t().latestPlaces}</th>
            ${columns.map(
              (key) =>
                html`<th scope="col" ${key === sort ? html`aria-sort="other"` : ''}>
                  <a href="/?sort=${key}${keepMin}${keepCount(count)}">${t().sorts[key]}</a>
                </th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${players.map((p) => {
            const { id, name } = p.stats
            const medal = p.place && p.place <= 3 ? `medal-${p.place}` : ''
            return html`<tr>
              <th scope="row" class="${medal}">
                <span class="place">${p.place ? `${p.place}.` : ''}</span> <a href="/players/${id}${query}">${name}</a>
                ${moveArrow(moved.get(id))}
              </th>
              <td><span class="latest">${placeSquares(playerResults(games, id).slice(-LATEST_PLACES), true)}</span></td>
              ${columns.map((key) => {
                const value = SORTS[key](p)
                const leads = Number.isFinite(value) && best.get(key) === value
                return html`<td class="${key === sort ? medal : ''}">
                  <span class="${leads ? 'leads' : ''}">${cells[key](p)}</span>
                </td>`
              })}
            </tr>`
          })}
        </tbody>
      </table>
    </div>
    <p>
      <small>${t().rankingHelp(LATEST_PLACES, CERTAIN_GAMES)} <a href="/ratings#how">${t().rankingMore}</a></small>
    </p>
  `
}

export const ratingText = (p: PlayerRating) => `${Math.round(p.rating)}${p.games < CERTAIN_GAMES ? '?' : ''}`
export const timesChance = (p: PlayerRating) => `${num(p.wins / p.expectedWins, 2)}×`

const TREND_GAMES = 10

/** The rating before and after each of the player's latest games. */
function latestRatings(p: PlayerRating): number[] {
  const points = p.history.slice(-TREND_GAMES)
  return [points[0]!.rating - points[0]!.change, ...points.map((x) => x.rating)]
}

const spread = (values: number[]) => Math.max(...values) - Math.min(...values)

/** The latest ratings of a player as a small line. `range` is the number of points from the bottom to the top. */
function trend(p: PlayerRating, range: number) {
  const values = latestRatings(p)
  const middle = Math.min(...values) + spread(values) / 2
  const y = (value: number) => (14 - ((value - middle) / range) * 24).toFixed(1)
  const path = values.map((value, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(1)},${y(value)}`).join('')
  return html`<svg class="trend" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" /></svg>`
}

/** The color for a fair win rate. 1 is what an average player has. */
function fairShade(p: PlayerRating) {
  const rate = p.wins / p.expectedWins
  if (rate >= 1.1) return rate >= 1.4 ? 'more-4' : 'more-2'
  if (rate <= 0.9) return rate <= 0.6 ? 'worse-3' : 'worse-2'
  return ''
}

function ratingTable(players: PlayerRating[], places: boolean, moved: Map<number, number>, query: string) {
  // All lines have the same scale, so a steeper line is a bigger change.
  const range = Math.max(1, ...players.map((p) => spread(latestRatings(p))))
  return html`<div class="scroll">
    <table class="ranking">
      <thead>
        <tr>
          <th scope="col">${t().player}</th>
          <th scope="col">${t().trend(TREND_GAMES)}</th>
          <th scope="col">${t().rating}</th>
          <th scope="col">${t().lastChange}</th>
          <th scope="col">${t().highest}</th>
          <th scope="col">${t().games}</th>
          <th scope="col">${t().wins}</th>
          <th scope="col">${t().expectedWins}</th>
          <th scope="col">${t().fairWinRate}</th>
        </tr>
      </thead>
      <tbody>
        ${players.map((p, i) => {
          const medal = places && i < 3 ? `medal-${i + 1}` : ''
          const change = Math.round(p.history.at(-1)!.change * 10) / 10
          return html`<tr>
            <th scope="row" class="${medal}">
              ${places ? html`<span class="place">${i + 1}.</span> ` : ''}<a href="/players/${p.id}${query}">${p.name}</a>
              ${places ? moveArrow(moved.get(p.id)) : ''}
            </th>
            <td>${trend(p, range)}</td>
            <td class="${medal}"><strong>${ratingText(p)}</strong></td>
            <td><span class="change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}">${signed(change)}</span></td>
            <td>${Math.round(p.highest)}</td>
            <td>${p.games}</td>
            <td>${p.wins}</td>
            <td>${num(p.expectedWins, 1)}</td>
            <td class="${places ? fairShade(p) : ''}">${timesChance(p)}</td>
          </tr>`
        })}
      </tbody>
    </table>
  </div>`
}

function ratingCards(all: PlayerRating[], first: PlayerRating | undefined, query: string) {
  const best = ratingHighlights(all)
  if (!best) return ''
  const text = t().ratingCards
  const card = (link: string, title: string, value: string | number, note: string) =>
    html`<a href="${link}"><span>${title}</span><strong>${value}</strong><small>${note}</small></a>`
  const moment = (title: string, { player, point }: RatingMoment, value: string | number) =>
    card(`/games/${point.game}`, title, value, text.inGame(player.name, point.game))
  return html`<div class="highlights">
    ${first ? card(`/players/${first.id}${query}`, text.first, Math.round(first.rating), first.name) : ''}
    ${best.mostLed
      ? card(
          `/players/${best.mostLed.player.id}${query}`,
          text.mostLed,
          text.games(best.mostLed.games),
          best.mostLed.player.name,
        )
      : ''}
    ${moment(text.highest, best.highest, Math.round(best.highest.point.rating))}
    ${moment(text.rise, best.rise, signed(best.rise.point.change))}
    ${moment(text.drop, best.drop, signed(best.drop.point.change))}
  </div>`
}

/** `moved` has the places that players moved in the newest game. */
export function ratingsPage(all: PlayerRating[], shown: PlayerRating[], moved: Map<number, number>, count: CountChoice) {
  const certain = all.filter((p) => p.games >= CERTAIN_GAMES)
  const uncertain = all.filter((p) => p.games < CERTAIN_GAMES)
  const byName = [...all].sort((a, b) => a.name.localeCompare(b.name))
  const query = count.current === null ? '' : `?players=${count.current}`
  return html`
    ${countFilter(count, '/ratings', shown.map((p) => `p=${p.id}`).join('&'))}
    ${count.current === null ? '' : html`<p>${t().ratingCount(count.current)}</p>`}
    ${ratingCards(all, certain[0], query)}
    <section class="panel" id="ranking">
      <header><h2>${t().ranking}</h2></header>
      <div class="body">
        ${certain.length ? ratingTable(certain, true, moved, query) : ''}
        ${uncertain.length
          ? html`<details ${certain.length < 3 ? 'open' : ''}>
              <summary>${t().uncertainRatings(uncertain.length, CERTAIN_GAMES)}</summary>
              ${ratingTable(uncertain, false, moved, query)}
            </details>`
          : ''}
        ${all.length ? html`<p><small>${t().ratingTableHelp}</small></p>` : html`<p>${t().noRatings}</p>`}
      </div>
    </section>
    <section class="panel" id="history">
      <header><h2>${t().ratingHistory}</h2></header>
      <div class="body">
        <form class="compare" method="get" action="/ratings#history">
          ${count.current === null ? '' : html`<input type="hidden" name="players" value="${count.current}" />`}
          ${[0, 1, 2].map(
            (i) =>
              html`<label
                >${t().player} ${i + 1}
                <select name="p">
                  <option value="">${t().none}</option>
                  ${byName.map((p) => html`<option value="${p.id}" ${shown[i] === p ? 'selected' : ''}>${p.name}</option>`)}
                </select></label
              >`,
          )}
          <button>${t().compare}</button>
        </form>
        ${ratingChart(
          all,
          shown,
          certain.filter((p) => !shown.includes(p)),
        )}
      </div>
    </section>
    <section class="panel" id="how">
      <header><h2>${t().howItWorks}</h2></header>
      <div class="body how">
        <div>
          <h3>${t().rating}</h3>
          <p>${capital(t().ratingHelp(START, CERTAIN_GAMES))}</p>
        </div>
        <div>
          <h3>${t().fairWinRate}</h3>
          <p>${capital(t().fairHelp)}</p>
        </div>
      </div>
    </section>
  `
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The page of all games. */
export const gamesPage = (games: Game[], count: CountChoice) => html`${countFilter(count, '/games')} ${gamesTable(games)}`

/** The players of a game with their totals, the best first. */
function results(game: Game) {
  const place = places(game)
  const order = [...game.players].sort(
    (a, b) => Number(a.leftAfterRound !== null) - Number(b.leftAfterRound !== null) || a.total - b.total,
  )
  return order.map((p) => {
    const n = place.get(p.id)
    return html`<span class="result ${n === 1 ? 'winner' : ''} ${n && n <= 3 ? `medal-${n}` : ''}"
        >${p.name} ${p.total}${p.leftAfterRound !== null ? ` (${t().left})` : ''}</span
      > `
  })
}

export function gamesTable(games: Game[]) {
  return html`<div class="scroll">
    <table class="games">
      <thead>
        <tr>
          <th scope="col">${t().game}</th>
          <th scope="col">${t().date}</th>
          <th scope="col">${t().results}</th>
        </tr>
      </thead>
      <tbody>
        ${games.map((game) => {
          return html`<tr>
            <th scope="row"><a href="/games/${game.number}">#${game.number}</a></th>
            <td>${game.playedOn ?? '-'}</td>
            <td>
              ${game.status === 'finished' ? '' : html`<em>${t().status[game.status]}</em> `}
              ${results(game)}
            </td>
          </tr>`
        })}
      </tbody>
    </table>
  </div>`
}

/** The lowest rank on a list of records that the page of a game shows. */
export const ACCOLADE_TOP = 10
/** The same for games with one number of players. There are fewer of them, so more results are near the top. */
export const ACCOLADE_TOP_SAME = 3

/** The choice of 0, 1 or 2 jokers for one player. The first choice means that nobody counted them. */
function jokerChoice(player: GamePlayer, chosen: number | null | undefined) {
  const option = (value: string, label: string, aria: string) =>
    html`<label
      ><input type="radio" name="j${player.id}" value="${value}" aria-label="${aria}" ${
        value === String(chosen ?? '') ? 'checked' : ''
      } /><span>${label}</span></label
    >`
  return html`<div class="jokers" role="radiogroup" aria-label="${t().jokersAria(player.name)}">
    <small aria-hidden="true">${t().jokers}</small>
    ${option('', '–', t().notCounted)}
    ${Array.from({ length: MAX_JOKERS + 1 }, (_, n) => option(String(n), String(n), String(n)))}
  </div>`
}

/** What the page of a game shows from other games. */
export type GameInfo = {
  previous?: number
  next?: number
  /** Rating changes in this game, by player. Empty if the game is not finished. */
  ratingChanges: Map<number, number>
  accolades: Accolade[]
  personalBests: GamePlayer[]
  /** The accolades come only from games with this many players, or from all games if null. */
  compared: number | null
}

/** The results of this game that are on the lists of records. */
function accoladeCard(game: Game, { accolades, personalBests, compared }: GameInfo) {
  const count = game.players.length
  const link = (same: boolean, label: string) =>
    html`<a
      href="/games/${game.number}${same ? `?players=${count}` : ''}#places"
      ${same === (compared !== null) ? html`aria-current="true"` : ''}
      >${label}</a
    >`
  const records = compared === null ? '/records' : `/records?players=${compared}`
  return html`<article id="places">
    <h3>${t().accolades.title}</h3>
    <p><small>${compared === null ? t().accolades.about(ACCOLADE_TOP) : t().accolades.aboutCount(ACCOLADE_TOP_SAME, compared)}</small></p>
    <div class="places">
      ${PLAYER_COUNTS.includes(count)
        ? html`<div class="segments">${link(false, t().accolades.allGames)} ${link(true, t().accolades.sameCount(count))}</div>`
        : ''}
      ${accolades.length || personalBests.length
        ? html`<ol>
            ${accolades.map(
              ({ section, name, entry }) =>
                html`<li class="${entry.rank <= 3 ? `medal-${entry.rank}` : ''}">
                  <span class="rank">${entry.rank}.</span>
                  <strong>${entry.value}</strong>
                  <span
                    ><a href="/players/${entry.playerId}">${entry.name}</a>
                    <small
                      ><a href="${records}#${section}">${name}</a>${entry.detail ? `, ${entry.detail}` : ''}</small
                    ></span
                  >
                </li>`,
            )}
            ${personalBests.map(
              (p) =>
                html`<li>
                  <span class="rank">★</span>
                  <strong>${p.total}</strong>
                  <span><a href="/players/${p.id}">${p.name}</a> <small>${t().accolades.personalBest}</small></span>
                </li>`,
            )}
          </ol>`
        : html`<p class="none">${t().accolades.none}</p>`}
    </div>
  </article>`
}

export function gamePage(
  game: Game,
  info: GameInfo,
  role: Role | null,
  editRound: number | null,
  error?: string,
  entered?: Map<number, string>,
  choices?: Map<number, boolean>,
  jokerChoices?: Map<number, number>,
) {
  const canEdit = role !== null
  const won = new Set(winners(game).map((p) => p.id))
  const place = places(game)
  const slots = seatSlots(game)
  const formRound = editRound ?? (game.status === 'in_progress' ? game.roundsPlayed + 1 : null)
  const special = lappuLoppu(game)
  const editable = canEdit && game.status !== 'abandoned'
  const deal = game.status === 'in_progress' ? dealing(game, game.roundsPlayed + 1) : null
  const dealLine =
    deal && !editRound
      ? html`<p class="deal">
          ${t().dealer}: <strong>${deal.dealer.name}</strong> · ${t().starts}: <strong>${deal.starter.name}</strong>
        </p>`
      : ''
  const dealerForm = html`<form method="post" action="/games/${game.number}/dealer">
    <label
      >${t().firstDealer}
      <select name="player">
        ${game.players.map(
          (p, i) =>
            html`<option value="${p.id}" ${(game.firstDealer === null ? i === 0 : p.id === game.firstDealer) ? 'selected' : ''}>
              ${p.name}
            </option>`,
        )}
      </select></label
    >
    <button>${t().save}</button>
  </form>`
  return html`
    <nav class="around">
      ${info.previous ? html`<a href="/games/${info.previous}" rel="prev" aria-label="${t().previousGame}">← #${info.previous}</a>` : ''}
      ${info.next ? html`<a href="/games/${info.next}" rel="next" aria-label="${t().nextGame}">#${info.next} →</a>` : ''}
    </nav>
    <p>
      ${t().status[game.status]}${game.playedOn ? `, ${game.playedOn}` : ''}.
      ${won.size
        ? html`<strong
            >${won.size > 1 ? t().winners : t().winner}:
            ${game.players
              .filter((p) => won.has(p.id))
              .map((p) => p.name)
              .join(` ${t().and} `)}</strong
          >`
        : ''}
    </p>
    ${error ? html`<p class="error" role="alert">${error}</p>` : ''}
    <div class="scroll">
      <table class="game" data-totals>
        <thead>
          <tr>
            <th scope="col">${t().round}</th>
            ${game.players.map((p) => {
              const n = place.get(p.id)
              return html`<th scope="col" class="${n && n <= 3 ? `medal-${n}` : ''}">
                <span class="place">${n ? `${n}. ` : ''}<span class="key round s${slots.get(p.id)!}"></span></span>
                <a href="/players/${p.id}">${p.name}</a>
              </th>`
            })}
          </tr>
        </thead>
        <tbody>
          ${rounds.slice(0, game.roundsPlayed).map(
            (r) =>
              html`<tr
                class="${special.some((x) => x.round === r) ? 'lappu' : ''}"
                data-round="${r}"
                data-label="${t().totalAfter(r)}"
                data-sums="${JSON.stringify(game.players.map((p) => (p.scores.length >= r ? runningTotal(p, r) : null)))}"
              >
                <th scope="row">
                  ${editable ? html`<a href="/games/${game.number}?edit=${r}" aria-label="${t().editRound(r)}">${r}</a>` : r}
                  <small class="target">${TARGETS[r - 1]}</small>
                </th>
                ${game.players.map((p) => {
                  const points = p.scores[r - 1]
                  // Say it only when it is not what the points suggest.
                  const surprise = points !== undefined && hasPlaced(p, r) !== estimatePlaced(points)
                  const jokers = p.jokers[r - 1] ?? 0
                  return html`<td class="${points === 0 ? 'zero' : ''}">
                    ${jokers
                      ? html`<span class="joker" role="img" aria-label="${t().jokerCount(jokers)}" title="${t().jokerCount(jokers)}"
                          >${'🃏'.repeat(jokers)}</span
                        > `
                      : ''}
                    ${surprise ? html`<small>${hasPlaced(p, r) ? t().placed : t().notPlaced}</small> ` : ''}<span class="points">${points ?? '-'}</span>
                  </td>`
                })}
              </tr>`,
          )}
        </tbody>
        <tfoot>
          <tr class="sums">
            <th scope="row">${t().total}</th>
            ${game.players.map((p) => html`<td class="${won.has(p.id) ? 'winner' : ''}">${p.total}</td>`)}
          </tr>
          ${info.ratingChanges.size
            ? html`<tr class="change">
                <th scope="row">${t().rating}</th>
                ${game.players.map((p) => {
                  const change = info.ratingChanges.get(p.id)
                  return html`<td class="${change && change > 0 ? 'good' : ''}">${change === undefined ? '-' : signed(change)}</td>`
                })}
              </tr>`
            : ''}
        </tfoot>
      </table>
    </div>
    ${game.roundsPlayed ? html`<p class="hint" hidden><small>${t().totalsHint}</small></p>` : ''}
    ${special.map((x) => html`<p><strong>${t().lappuLoppu}:</strong> ${x.name}, ${t().inRound(x.round, TARGETS[x.round - 1]!)}</p>`)}
    ${game.players
      .filter((p) => p.leftAfterRound !== null)
      .map((p) => html`<p>${t().leftAfter(p.name, p.leftAfterRound!)}</p>`)}
    ${editable ? '' : dealLine}
    ${editable && formRound
      ? html`<form method="post" action="/games/${game.number}/rounds/${formRound}" class="card" data-placed-limit="${PLACED_MAX}">
          <h2>${editRound ? t().correctRound(formRound) : t().roundNumber(formRound)}</h2>
          <p class="goal">${targetText(formRound)}</p>
          ${dealLine}
          <input type="hidden" name="marked" value="" />
          ${activePlayers(game, formRound).map((p) => {
            const mark = choices ? choices.get(p.id) : editRound ? p.placed[formRound - 1] : null
            const points = entered?.get(p.id) ?? (editRound ? (p.scores[formRound - 1] ?? '') : '')
            // The box follows the points, unless somebody chose something else than the estimate.
            const chosen = typeof mark === 'boolean' && Number(points) > 0 && mark !== estimatePlaced(Number(points))
            return html`<div class="score">
              <label for="p${p.id}">${p.name}</label>
              <input
                type="text"
                inputmode="numeric"
                pattern="[0-9]+"
                autocomplete="off"
                required
                id="p${p.id}"
                name="p${p.id}"
                value="${points}"
              />
              <label class="placed"
                ><input
                  type="checkbox"
                  name="placed"
                  value="${p.id}"
                  aria-label="${t().placedAria(p.name)}"
                  data-chosen="${String(chosen)}"
                  ${mark ? 'checked' : ''}
                />
                ${t().placedBox}</label
              >
              ${jokerChoice(p, entered ? jokerChoices?.get(p.id) : editRound ? p.jokers[formRound - 1] : null)}
            </div>`
          })}
          <p class="placed"><small>${t().placedHelp}</small></p>
          <p class="help"><small>${t().jokersHelp}</small></p>
          <button>${t().saveRound}</button>
          ${editRound ? html`<a href="/games/${game.number}">${t().cancel}</a>` : ''}
        </form>`
      : ''}
    ${game.roundsPlayed ? html`<div class="records plain">
          ${gameRace(game)} ${game.status === 'finished' ? accoladeCard(game, info) : ''}
        </div>` : ''}
    ${canEdit
      ? html`<details>
          <summary>${t().gameSettings}</summary>
          <form method="post" action="/games/${game.number}/date">
            <label>${t().date} <input type="date" name="date" value="${game.playedOn ?? ''}" /></label>
            <button>${t().saveDate}</button>
          </form>
          ${game.status === 'in_progress'
            ? html`
                ${dealerForm}
                ${game.players
                  .filter((p) => p.leftAfterRound === null || p.leftAfterRound === game.roundsPlayed)
                  .map(
                    (p) =>
                      html`<form method="post" action="/games/${game.number}/left">
                        <button name="player" value="${p.id}">
                          ${p.leftAfterRound === null ? t().leftEarly(p.name) : t().isBack(p.name)}
                        </button>
                      </form>`,
                  )}
                <form method="post" action="/games/${game.number}/abandon">
                  <label><input type="checkbox" required /> ${t().confirmAbandon}</label>
                  <button>${t().abandon}</button>
                </form>
              `
            : ''}
          ${role === 'admin'
            ? html`<form method="post" action="/games/${game.number}/delete">
                <label
                  ><input type="checkbox" name="confirm" value="yes" required /> ${t().confirmDelete(game.number)}</label
                >
                <button class="danger">${t().deleteGame}</button>
              </form>`
            : ''}
        </details>`
      : ''}
  `
}

/** What was entered for one seat: an existing player, or the name of a new one. */
export type Seat = { player: string; name: string }

/** `players` must be sorted by games played. public/entry.js hides players who already have a seat. */
export function newGamePage(players: { name: string }[], date: string, error?: string, seats: Seat[] = []) {
  return html`
    ${error ? html`<p class="error" role="alert">${error}</p>` : ''}
    <form method="post" action="/games" data-min-seats="${MIN_PLAYERS}">
      <p>${t().seatsHelp(MIN_PLAYERS, MAX_PLAYERS)}</p>
      <ol class="seats">
        ${Array.from({ length: MAX_PLAYERS }, (_, i) => {
          const { player = '', name = '' } = seats[i] ?? {}
          return html`<li>
            <label for="seat${i}">${t().seat(i + 1)}</label>
            <select id="seat${i}" name="seat">
              <option value="">${t().newPlayer}</option>
              ${players.map(
                (p) => html`<option value="${p.name}" ${p.name === player ? 'selected' : ''}>${p.name}</option>`,
              )}
            </select>
            <input
              name="name"
              value="${name}"
              placeholder="${t().name}"
              aria-label="${t().newPlayerName(i + 1)}"
              maxlength="40"
              autocomplete="off"
            />
          </li>`
        })}
      </ol>
      <label>${t().date} <input type="date" name="date" value="${date}" required /></label>
      <button>${t().startGame}</button>
    </form>
  `
}

/** How dark a cell is, from 0 to 5, for how often cards were placed. */
const placedShade = (rate: number) => (rate >= 1 ? 5 : [0.4, 0.55, 0.7, 0.85].filter((limit) => rate >= limit).length)

/** How dark a cell is, from 0 to 3, for a difference in points. */
const pointsShade = (diff: number) => [2, 8, 18].filter((limit) => Math.abs(diff) >= limit).length

export type RoundsPage = {
  summary: ReturnType<typeof roundSummary>
  /** How often all players together placed their cards, by round. */
  placedRates: (number | null)[]
  /** Players with at least `min` games. */
  stats: PlayerStats[]
  placing: PlacingStats[]
  games: Game[]
  round: number
  min: number
  /** True if the visitor chose `min`. Then the links keep it. */
  minChosen: boolean
  count: CountChoice
}

export function roundsPage({ summary, placedRates, stats, placing, games, round, min, minChosen, count }: RoundsPage) {
  const special = games.flatMap((g) => (g.status === 'finished' ? lappuLoppu(g) : []))
  const keepMin = minChosen ? `&min=${min}` : ''
  const query = count.current === null ? '' : `?players=${count.current}`
  const playerCell = (id: number, name: string, amount: number) =>
    html`<th scope="row"><a href="/players/${id}${query}">${name}</a> <small title="${t().games}">(${amount})</small></th>`
  const card = (r: number) => {
    const { average, highest } = summary[r - 1]!
    const rate = placedRates[r - 1] ?? null
    return html`<a href="/rounds?round=${r}${keepMin}${keepCount(count)}#scores" ${r === round ? html`aria-current="true"` : ''}>
      <span class="round-name"><b>${r}</b> <small class="target">${TARGETS[r - 1]}</small></span>
      <strong>${num(average, 1)}</strong>
      <small>${t().average}</small>
      ${rate === null
        ? ''
        : html`<svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
            <rect class="bar s2" width="100" height="6" />
            <rect class="bar s1" width="${(rate * 100).toFixed(1)}" height="6" />
          </svg>`}
      <span class="facts">
        <small>${t().sorts.placed}</small> <span>${percent(rate)}</span>
        <small>${t().highest}</small> <span>${highest}</span>
        <small>${t().lappuLoppu}</small> <span>${special.filter((x) => x.round === r).length}</span>
      </span>
    </a>`
  }
  return html`
    ${countFilter(count, '/rounds', `round=${round}${keepMin}`)}
    <p>${t().chooseRound}</p>
    <div class="round-cards">${rounds.map(card)}</div>
    <section class="panel" id="scores">
      <header><h2>${t().allScores(round, TARGETS[round - 1]!)}</h2></header>
      <div class="body">${scoreDots(games, round)}</div>
    </section>
    <section class="panel" id="players">
      <header><h2>${t().players}</h2></header>
      <div class="body">
        <p class="filters">
          ${t().minGamesBefore}
          ${PLAYER_MINS.map(
            (n) =>
              html`<a href="/rounds?round=${round}&min=${n}${keepCount(count)}#players" ${n === min ? html`aria-current="true"` : ''}
                >${n}</a
              > `,
          )}
          ${t().minGamesAfter}
        </p>
        ${stats.length
          ? html`<h3>${t().cardsPlaced}</h3>
              <p>${t().placedShades}</p>
              <div class="scroll">
                <table class="heat">
                  <thead>
                    <tr>
                      <th scope="col">${t().player}</th>
                      ${roundHeaders}
                      <th scope="col">${t().all}</th>
                      <th scope="col">${t().lappuLoppu}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${placing.map(
                      (p) =>
                        html`<tr>
                          ${playerCell(p.id, p.name, p.games)}
                          ${[...p.rates, p.rate].map(
                            (v) => html`<td class="${v === null ? '' : `more-${placedShade(v)}`}">${percent(v)}</td>`,
                          )}
                          <td>${p.lappuLoppu}</td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>
              <p><small>${t().placingHelp(PLACED_MAX)}</small></p>
              <h3>${t().playerAverages}</h3>
              <p>${t().averagesHelp}</p>
              <div class="scroll">
                <table class="heat">
                  <thead>
                    <tr>
                      <th scope="col">${t().player}</th>
                      ${roundHeaders}
                    </tr>
                  </thead>
                  <tbody>
                    ${stats.map(
                      (s) =>
                        html`<tr>
                          ${playerCell(s.id, s.name, s.games)}
                          ${s.roundAverages.map((v, i) => {
                            if (v === null) return html`<td>-</td>`
                            const diff = v - summary[i]!.average!
                            return html`<td class="${diff < 0 ? 'more' : 'worse'}-${pointsShade(diff)}">
                              ${num(v, 1)} <small>${signed(diff)}</small>
                            </td>`
                          })}
                        </tr>`,
                    )}
                  </tbody>
                  <tfoot>
                    <tr><th scope="row">${t().everyone}</th>${summary.map((r) => html`<td>${num(r.average, 1)}</td>`)}</tr>
                  </tfoot>
                </table>
              </div>`
          : html`<p>${t().noPlayersWithGames}</p>`}
      </div>
    </section>
    <section class="panel" id="jokers">
      <header><h2>${t().jokers}</h2></header>
      <div class="body">${jokerSection(games)}</div>
    </section>
  `
}

/** How jokers change the results. Empty until somebody has counted jokers in a finished game. */
function jokerSection(games: Game[]) {
  const { byRound, byGame, players } = jokerStats(games)
  const table = (heads: string[], rows: (string | number | Html)[][]) => html`<div class="scroll">
    <table>
      <thead>
        <tr>${heads.map((head) => html`<th scope="col">${head}</th>`)}</tr>
      </thead>
      <tbody>
        ${rows.map(
          ([first, ...cells]) =>
            html`<tr><th scope="row">${first}</th>${cells.map((cell) => html`<td>${cell}</td>`)}</tr>`,
        )}
      </tbody>
    </table>
  </div>`
  if (!byRound.length) return html`<p>${t().jokerStats.empty}</p>`
  const text = t().jokerStats
  // The difference from the group without jokers.
  const none = byRound.find((g) => g.jokers === 0)
  const compared = (value: number, base: number | undefined, isBase: boolean) =>
    html`${num(value, 1)}${base === undefined || isBase ? '' : html` <small class="${value < base ? 'good' : ''}">${signed(value - base)}</small>`}`
  return html`
    <p>${text.help}</p>
    <h3>${text.inRound}</h3>
    ${table(
      [t().jokers, text.hands, t().average, t().sorts.roundWinRate, t().cardsPlaced],
      byRound.map((g) => [
        '🃏'.repeat(g.jokers) || '0',
        g.hands,
        compared(g.average, none?.average, g === none),
        percent(g.winRate),
        percent(g.placedRate),
      ]),
    )}
    ${byGame.length
      ? html`<h3>${text.inGame}</h3>
          ${table(
            [t().jokers, t().games, t().average, t().winRate, text.averagePlace],
            byGame.map((g) => [
              g.jokers === MANY_JOKERS ? `${g.jokers}+` : g.jokers,
              g.games,
              num(g.average, 1),
              percent(g.winRate),
              num(g.place, 1),
            ]),
          )}`
      : ''}
    <h3>${text.luck}</h3>
    <p><small>${text.luckHelp}</small></p>
    ${table(
      [t().player, t().rounds, t().jokers, text.perRound, text.luck],
      players.map((p) => [
        html`<a href="/players/${p.id}">${p.name}</a>`,
        p.rounds,
        p.jokers,
        num(p.jokers / p.rounds, 2),
        p.expected ? `${num(p.jokers / p.expected, 2)}×` : '-',
      ]),
    )}
  `
}

export const RECORD_MINS = [1, 3, 5, 10, 20]
export const RECORD_TOPS = [10, 25, 50]

/** The best result of a section, with a link to the section. The first list of a section is its main record. */
function highlight(section: RecordSection) {
  const [list] = section.lists
  const best = list?.entries[0]
  if (!list || !best) return ''
  const more = list.leaders.length - 2
  return html`<a href="#${section.id}">
    <span>${list.name ?? list.title}</span>
    <strong>${best.value}</strong>
    <small>${list.leaders.slice(0, 2).join(', ')}${more > 0 ? ` +${more}` : ''}</small>
  </a>`
}

const recordList = (list: RecordList) =>
  html`<article>
    <h3>${list.title}</h3>
    ${list.about ? html`<p><small>${list.about}</small></p>` : ''}
    ${list.entries.length
      ? html`<ol>
          ${list.entries.map(
            (e) =>
              html`<li class="${e.rank <= 3 ? `medal-${e.rank}` : ''}">
                <span class="rank">${e.rank}.</span>
                <strong>${e.value}</strong>
                <span
                  ><a href="/players/${e.playerId}">${e.name}</a>
                  <small>${e.detail ? `${e.detail}, ` : ''}<a href="/games/${e.game}">#${e.game}</a>${
                    e.toGame ? html` ${t().to} <a href="/games/${e.toGame}">#${e.toGame}</a>` : ''
                  }</small>${
                    e.stood === undefined
                      ? ''
                      : html`<small class="stood ${list.old ? 'old' : ''}">${list.old ? '★ ' : ''}${t().stood(e.stood)}</small>`
                  }</span
                >
              </li>`,
          )}
        </ol>`
      : html`<p class="none">${t().noResults}</p>`}
  </article>`

export function recordsPage(
  sections: RecordSection[],
  charts: Record<string, Html[]>,
  min: number,
  top: number,
  count: CountChoice,
) {
  const choices = (values: number[], current: number, link: (n: number) => string) =>
    values.map((n) => html`<a href="${link(n)}" ${n === current ? html`aria-current="true"` : ''}>${n}</a> `)
  /** The arrows to the section before and after. Only narrow screens show them. */
  const step = (to: RecordSection | undefined, label: string, arrow: string) =>
    to
      ? html`<a href="#${to.id}" aria-label="${label}: ${to.title}">${arrow}</a>`
      : html`<span aria-hidden="true">${arrow}</span>`
  return html`
    ${countFilter(count, '/records', `min=${min}&top=${top}`)}
    <p class="filters">
      ${t().recordsMinBefore} ${choices(RECORD_MINS, min, (n) => `/records?min=${n}&top=${top}${keepCount(count)}`)} ${t().recordsMinAfter}
      ${choices(RECORD_TOPS, top, (n) => `/records?min=${min}&top=${n}${keepCount(count)}`)}
    </p>
    <p><small>${t().recordsHelp}<br />${t().stoodHelp}<br />${t().targetsHelp}</small></p>
    <div class="highlights">${sections.map(highlight)}</div>
    <div class="with-sections">
      <nav class="sections" aria-label="${t().sections}">
        ${sections.map((s) => html`<a href="#${s.id}">${s.title}</a>`)}
      </nav>
      <div>
        ${sections.map(
          (section, i) =>
            html`<section class="panel" id="${section.id}">
              <header>
                <h2>${section.title}</h2>
                <div class="steps">
                  ${step(sections[i - 1], t().previousSection, '↑')} ${step(sections[i + 1], t().nextSection, '↓')}
                </div>
              </header>
              <div class="records">${charts[section.id] ?? ''} ${section.lists.map(recordList)}</div>
            </section>`,
        )}
      </div>
    </div>
  `
}

export function loginPage(enabled: boolean, error?: string) {
  if (!enabled) return html`<p>${t().editingOff} <code>SHANGHAI_PASSCODE</code></p>`
  return html`
    ${error ? html`<p class="error" role="alert">${error}</p>` : ''}
    <form method="post" action="/login">
      <label>${t().passcode} <input type="password" name="passcode" autocomplete="current-password" required autofocus /></label>
      <button>${t().logIn}</button>
    </form>
  `
}
