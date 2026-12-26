import { html } from 'hono/html'
import { ratingChart } from './chart.ts'
import type { Game } from './db.ts'
import { activePlayers, ROUNDS, TARGETS } from './db.ts'
import { scoreDots } from './dots.ts'
import type { PlacingStats } from './placing.ts'
import { estimatePlaced, hasPlaced, lappuLoppu, PLACED_MAX } from './placing.ts'
import type { PlayerRating } from './ratings.ts'
import { CERTAIN_GAMES, START } from './ratings.ts'
import type { RecordSection } from './records.ts'
import type { headToHead, PlayerStats, roundSummary } from './stats.ts'
import { winners } from './stats.ts'

type Html = ReturnType<typeof html>
const rounds = Array.from({ length: ROUNDS }, (_, i) => i + 1)

const roundHeaders = rounds.map((r) => html`<th scope="col">${r} <small class="target">${TARGETS[r - 1]}</small></th>`)

/** For example "2 × three of a kind + 1 × straight". */
function targetText(round: number): string {
  const sets = [...TARGETS[round - 1]!]
  const count = (symbol: string, name: string) => {
    const amount = sets.filter((s) => s === symbol).length
    return amount ? [`${amount} × ${name}`] : []
  }
  return [...count('3', 'three of a kind'), ...count('S', 'straight')].join(' + ')
}

const num = (value: number | null, digits = 0) => (value === null ? '-' : value.toFixed(digits))
const percent = (value: number | null) => (value === null ? '-' : `${Math.round(value * 100)}%`)
const signed = (value: number) => (value > 0 ? '+' : '') + value.toFixed(1)
const statusText = { in_progress: 'In progress', finished: 'Finished', abandoned: 'Abandoned' }

export function layout(title: string, canEdit: boolean, body: Html | Html[]) {
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>${title} | Shanghai</title>
        <link rel="stylesheet" href="/style.css" />
        <script src="/chart.js" defer></script>
        <script src="/entry.js" defer></script>
      </head>
      <body>
        <header>
          <a class="brand" href="/">Shanghai</a>
          <nav>
            <a href="/">Players</a>
            <a href="/ratings">Ratings</a>
            <a href="/games">Games</a>
            <a href="/rounds">Rounds</a>
            <a href="/records">Records</a>
            ${canEdit ? html`<a class="button" href="/games/new">New game</a>` : html`<a href="/login">Log in</a>`}
          </nav>
        </header>
        <main>
          <h1>${title}</h1>
          ${body}
        </main>
      </body>
    </html>`
}

export const SORTS = {
  games: { label: 'Games', value: (s: PlayerStats) => -s.games },
  wins: { label: 'Wins', value: (s: PlayerStats) => -s.wins },
  winRate: { label: 'Win %', value: (s: PlayerStats) => -(s.winRate ?? -1) },
  average: { label: 'Average', value: (s: PlayerStats) => s.average ?? Infinity },
  deviation: { label: 'Std. dev.', value: (s: PlayerStats) => s.deviation ?? Infinity },
  best: { label: 'Best', value: (s: PlayerStats) => s.best ?? Infinity },
  worst: { label: 'Worst', value: (s: PlayerStats) => -(s.worst ?? -1) },
  roundWins: { label: 'Round wins', value: (s: PlayerStats) => -s.roundWins },
  roundWinRate: { label: 'Round win %', value: (s: PlayerStats) => -s.roundWinRate },
  worstRound: { label: 'Worst round', value: (s: PlayerStats) => -s.worstRound },
}
export type Sort = keyof typeof SORTS

export function playersPage(stats: PlayerStats[], sort: Sort, min: number, totalGames: number) {
  return html`
    <p>${totalGames} finished games. The lowest total wins.</p>
    <p class="filters">
      Show players with at least
      ${[1, 3, 5, 10].map(
        (n) => html`<a href="/?sort=${sort}&min=${n}" ${n === min ? html`aria-current="true"` : ''}>${n}</a> `,
      )}
      games
    </p>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Player</th>
            ${(Object.keys(SORTS) as Sort[]).map(
              (key) =>
                html`<th scope="col" ${key === sort ? html`aria-sort="other"` : ''}>
                  <a href="/?sort=${key}&min=${min}">${SORTS[key].label}</a>
                </th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${stats.map(
            (s) =>
              html`<tr>
                <th scope="row"><a href="/players/${s.id}">${s.name}</a></th>
                <td>${s.games}</td>
                <td>${s.wins}</td>
                <td>${percent(s.winRate)}</td>
                <td>${num(s.average)}</td>
                <td>${num(s.deviation)}</td>
                <td>${num(s.best)}</td>
                <td>${num(s.worst)}</td>
                <td>${s.roundWins}</td>
                <td>${percent(s.roundWinRate)}</td>
                <td>${s.worstRound}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
  `
}

const ratingText = (p: PlayerRating) => `${Math.round(p.rating)}${p.games < CERTAIN_GAMES ? '?' : ''}`
const timesChance = (p: PlayerRating) => `${(p.wins / p.expectedWins).toFixed(2)}×`

export function ratingsPage(all: PlayerRating[], shown: PlayerRating[]) {
  const certain = all.filter((p) => p.games >= CERTAIN_GAMES)
  const uncertain = all.filter((p) => p.games < CERTAIN_GAMES)
  const byName = [...all].sort((a, b) => a.name.localeCompare(b.name))
  return html`
    <form class="compare" method="get" action="/ratings">
      ${[0, 1, 2].map(
        (i) =>
          html`<label
            >Player ${i + 1}
            <select name="p">
              <option value="">None</option>
              ${byName.map((p) => html`<option value="${p.id}" ${shown[i] === p ? 'selected' : ''}>${p.name}</option>`)}
            </select></label
          >`,
      )}
      <button>Compare</button>
    </form>
    ${ratingChart(
      all,
      shown,
      certain.filter((p) => !shown.includes(p)),
    )}
    <h2>Ranking</h2>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Rating</th>
            <th scope="col">Last change</th>
            <th scope="col">Highest</th>
            <th scope="col">Games</th>
            <th scope="col">Wins</th>
            <th scope="col">Expected wins</th>
            <th scope="col">Fair win rate</th>
          </tr>
        </thead>
        <tbody>
          ${[...certain, ...uncertain].map(
            (p, i) =>
              html`<tr>
                <th scope="row">
                  ${p.games >= CERTAIN_GAMES ? `${i + 1}. ` : ''}<a href="/players/${p.id}">${p.name}</a>
                </th>
                <td>${ratingText(p)}</td>
                <td>${signed(p.history.at(-1)!.change)}</td>
                <td>${Math.round(p.highest)}</td>
                <td>${p.games}</td>
                <td>${p.wins}</td>
                <td>${p.expectedWins.toFixed(1)}</td>
                <td>${timesChance(p)}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
    <h2>How it works</h2>
    <p>
      <strong>Rating:</strong> everyone starts at ${START}. Each game counts as a match against every opponent in it. You
      gain more when you beat a player with a higher rating. Only the order matters, not the points. A question mark means
      fewer than ${CERTAIN_GAMES} games, so the rating is uncertain and has no rank.
    </p>
    <p>
      <strong>Fair win rate:</strong> your wins divided by the wins you would get if every player had an equal chance. 1.00×
      is average. 1.50× means 50% more wins than chance.
    </p>
  `
}

export function playerPage(
  stats: PlayerStats,
  rating: PlayerRating | undefined,
  allRatings: PlayerRating[],
  placing: PlacingStats,
  opponents: ReturnType<typeof headToHead>,
  summary: ReturnType<typeof roundSummary>,
  games: Game[],
) {
  const tiles: [string, string | number][] = [
    ['Games', stats.games],
    ['Wins', stats.wins],
    ['Win %', percent(stats.winRate)],
    ['Average', num(stats.average)],
    ...(rating
      ? ([
          ['Rating', ratingText(rating)],
          ['Fair win rate', timesChance(rating)],
        ] as [string, string][])
      : []),
    ['Best game', num(stats.best)],
    ['Worst game', num(stats.worst)],
    ['Cards placed', percent(placing.rate)],
    ['Lappu & Loppu', placing.lappuLoppu],
  ]
  return html`
    <dl class="tiles">
      ${tiles.map(
        ([label, value]) =>
          html`<div>
            <dt>${label}</dt>
            <dd>${value}</dd>
          </div>`,
      )}
    </dl>
    ${rating ? html`<h2>Rating</h2>
          ${ratingChart(allRatings, [rating])}` : ''}
    <h2>Average by round</h2>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Round</th>
            ${roundHeaders}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">${stats.name}</th>
            ${stats.roundAverages.map((v) => html`<td>${num(v, 1)}</td>`)}
          </tr>
          <tr>
            <th scope="row">Everyone</th>
            ${summary.map((r) => html`<td>${num(r.average, 1)}</td>`)}
          </tr>
          <tr>
            <th scope="row">Cards placed</th>
            ${placing.rates.map((v) => html`<td>${percent(v)}</td>`)}
          </tr>
        </tbody>
      </table>
    </div>
    <h2>Against each opponent</h2>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Opponent</th>
            <th scope="col">Games</th>
            <th scope="col">Ahead</th>
            <th scope="col">Tied</th>
            <th scope="col">Behind</th>
          </tr>
        </thead>
        <tbody>
          ${opponents.map(
            (o) =>
              html`<tr>
                <th scope="row">${o.name}</th>
                <td>${o.games}</td>
                <td>${o.ahead}</td>
                <td>${o.tied}</td>
                <td>${o.behind}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
    <h2>Games</h2>
    ${gamesTable(games)}
  `
}

export function gamesTable(games: Game[]) {
  return html`<div class="scroll">
    <table class="games">
      <thead>
        <tr>
          <th scope="col">Game</th>
          <th scope="col">Date</th>
          <th scope="col">Results</th>
        </tr>
      </thead>
      <tbody>
        ${games.map((game) => {
          const won = new Set(winners(game).map((p) => p.id))
          const order = [...game.players].sort(
            (a, b) => Number(a.leftAfterRound !== null) - Number(b.leftAfterRound !== null) || a.total - b.total,
          )
          return html`<tr>
            <th scope="row"><a href="/games/${game.number}">#${game.number}</a></th>
            <td>${game.playedOn ?? '-'}</td>
            <td>
              ${game.status === 'finished' ? '' : html`<em>${statusText[game.status]}</em> `}
              ${order.map(
                (p) =>
                  html`<span class="result ${won.has(p.id) ? 'winner' : ''}"
                    >${p.name} ${p.total}${p.leftAfterRound !== null ? ' (left)' : ''}</span
                  > `,
              )}
            </td>
          </tr>`
        })}
      </tbody>
    </table>
  </div>`
}

export function gamePage(game: Game, canEdit: boolean, editRound: number | null, error?: string, entered?: Map<number, string>, choices?: Map<number, boolean>) {
  const won = new Set(winners(game).map((p) => p.id))
  const formRound = editRound ?? (game.status === 'in_progress' ? game.roundsPlayed + 1 : null)
  const special = lappuLoppu(game)
  const editable = canEdit && game.status !== 'abandoned'
  return html`
    <p>
      ${statusText[game.status]}${game.playedOn ? `, ${game.playedOn}` : ''}.
      ${won.size
        ? html`<strong
            >${won.size > 1 ? 'Winners' : 'Winner'}:
            ${game.players
              .filter((p) => won.has(p.id))
              .map((p) => p.name)
              .join(' and ')}</strong
          >`
        : ''}
    </p>
    ${error ? html`<p class="error" role="alert">${error}</p>` : ''}
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Round</th>
            ${game.players.map((p) => html`<th scope="col"><a href="/players/${p.id}">${p.name}</a></th>`)}
          </tr>
        </thead>
        <tbody>
          ${rounds.slice(0, game.roundsPlayed).map(
            (r) =>
              html`<tr class="${special.some((x) => x.round === r) ? 'lappu' : ''}">
                <th scope="row">
                  ${editable ? html`<a href="/games/${game.number}?edit=${r}" aria-label="Edit round ${r}">${r}</a>` : r}
                  <small class="target">${TARGETS[r - 1]}</small>
                </th>
                ${game.players.map((p) => {
                  const points = p.scores[r - 1]
                  // Say it only when it is not what the points suggest.
                  const surprise = points !== undefined && hasPlaced(p, r) !== estimatePlaced(points)
                  return html`<td class="${points === 0 ? 'zero' : ''}">
                    ${surprise ? html`<small>${hasPlaced(p, r) ? 'placed' : 'not placed'}</small> ` : ''}${points ?? '-'}
                  </td>`
                })}
              </tr>`,
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            ${game.players.map((p) => html`<td class="${won.has(p.id) ? 'winner' : ''}">${p.total}</td>`)}
          </tr>
        </tfoot>
      </table>
    </div>
    ${special.map((x) => html`<p><strong>Lappu & Loppu:</strong> ${x.name}, round ${x.round} (${TARGETS[x.round - 1]})</p>`)}
    ${game.players
      .filter((p) => p.leftAfterRound !== null)
      .map((p) => html`<p>${p.name} left after round ${p.leftAfterRound}.</p>`)}
    ${editable && formRound
      ? html`<form method="post" action="/games/${game.number}/rounds/${formRound}" class="card" data-placed-limit="${PLACED_MAX}">
          <h2>${editRound ? `Correct round ${formRound}` : `Round ${formRound}`}</h2>
          <p class="goal">${targetText(formRound)}</p>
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
                  aria-label="${p.name} placed their cards"
                  data-chosen="${String(chosen)}"
                  ${mark ? 'checked' : ''}
                />
                Placed</label
              >
            </div>`
          })}
          <p class="placed"><small>“Placed” is suggested from the points. Change it if it is wrong.</small></p>
          <button>Save round</button>
          ${editRound ? html`<a href="/games/${game.number}">Cancel</a>` : ''}
        </form>`
      : ''}
    ${canEdit
      ? html`<details>
          <summary>Game settings</summary>
          <form method="post" action="/games/${game.number}/date">
            <label>Date <input type="date" name="date" value="${game.playedOn ?? ''}" /></label>
            <button>Save date</button>
          </form>
          ${game.status === 'in_progress'
            ? html`
                ${game.players
                  .filter((p) => p.leftAfterRound === null || p.leftAfterRound === game.roundsPlayed)
                  .map(
                    (p) =>
                      html`<form method="post" action="/games/${game.number}/left">
                        <button name="player" value="${p.id}">
                          ${p.leftAfterRound === null ? `${p.name} left early` : `${p.name} is back`}
                        </button>
                      </form>`,
                  )}
                <form method="post" action="/games/${game.number}/abandon">
                  <label><input type="checkbox" required /> Stop this game. It will not count in statistics.</label>
                  <button>Abandon game</button>
                </form>
              `
            : ''}
        </details>`
      : ''}
  `
}

export function newGamePage(
  players: { id: number; name: string }[],
  date: string,
  error?: string,
  chosen: string[] = [],
  added = '',
) {
  return html`
    ${error ? html`<p class="error" role="alert">${error}</p>` : ''}
    <form method="post" action="/games">
      <fieldset>
        <legend>Players</legend>
        <div class="choices">
          ${players.map(
            (p) =>
              html`<label
                ><input type="checkbox" name="player" value="${p.name}" ${chosen.includes(p.name) ? 'checked' : ''} />
                ${p.name}</label
              >`,
          )}
        </div>
      </fieldset>
      <label>New players, separated by commas <input name="added" value="${added}" autocomplete="off" /></label>
      <label>Date <input type="date" name="date" value="${date}" required /></label>
      <button>Start game</button>
    </form>
  `
}

export function roundsPage(
  summary: ReturnType<typeof roundSummary>,
  stats: PlayerStats[],
  games: Game[],
  placing: PlacingStats[],
  round: number,
) {
  const special = games.flatMap((g) => (g.status === 'finished' ? lappuLoppu(g) : []))
  const head = html`<thead>
    <tr>
      <th scope="col">Round</th>
      ${roundHeaders}
    </tr>
  </thead>`
  return html`
    <div class="scroll">
      <table>
        ${head}
        <tbody>
          <tr><th scope="row">Average</th>${summary.map((r) => html`<td>${num(r.average, 1)}</td>`)}</tr>
          <tr><th scope="row">Highest</th>${summary.map((r) => html`<td>${r.highest}</td>`)}</tr>
          <tr>
            <th scope="row">Lappu & Loppu</th>
            ${rounds.map((r) => html`<td>${special.filter((x) => x.round === r).length}</td>`)}
          </tr>
        </tbody>
      </table>
    </div>
    <h2 id="scores">All scores in round ${round}: ${TARGETS[round - 1]}</h2>
    <p class="filters">
      Round
      ${rounds.map(
        (r) =>
          html`<a href="/rounds?round=${r}#scores" ${r === round ? html`aria-current="true"` : ''}>${r}</a> `,
      )}
    </p>
    ${scoreDots(games, round)}
    <h2>Cards placed</h2>
    <p>
      How often each player placed their cards. If nobody recorded it, it is estimated from the score: ${PLACED_MAX}
      points or less counts as placed. In rounds 1 to 3, the estimate is less certain, because the gap in the scores is less clear. Lappu & Loppu means that the player
      ended the round before anyone else placed their cards.
    </p>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Round</th>
            ${roundHeaders}
            <th scope="col">All</th>
            <th scope="col">Lappu & Loppu</th>
          </tr>
        </thead>
        <tbody>
          ${placing.map(
            (p) =>
              html`<tr>
                <th scope="row"><a href="/players/${p.id}">${p.name}</a></th>
                ${p.rates.map((v) => html`<td>${percent(v)}</td>`)}
                <td>${percent(p.rate)}</td>
                <td>${p.lappuLoppu}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
    <h2>Player averages</h2>
    <p>The small number is the difference from everyone's average. Players with at least 5 games.</p>
    <div class="scroll">
      <table>
        ${head}
        <tbody>
          ${stats.map(
            (s) =>
              html`<tr>
                <th scope="row"><a href="/players/${s.id}">${s.name}</a></th>
                ${s.roundAverages.map((v, i) => {
                  if (v === null) return html`<td>-</td>`
                  const diff = v - summary[i]!.average!
                  return html`<td>${num(v, 1)} <small class="${diff < 0 ? 'good' : ''}">${signed(diff)}</small></td>`
                })}
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
  `
}

export const RECORD_MINS = [1, 3, 5, 10, 20]
export const RECORD_TOPS = [10, 25, 50]

export function recordsPage(sections: RecordSection[], min: number, top: number) {
  const choices = (values: number[], current: number, link: (n: number) => string) =>
    values.map((n) => html`<a href="${link(n)}" ${n === current ? html`aria-current="true"` : ''}>${n}</a> `)
  return html`
    <p class="filters">
      Players with at least ${choices(RECORD_MINS, min, (n) => `/records?min=${n}&top=${top}`)} games. Show top
      ${choices(RECORD_TOPS, top, (n) => `/records?min=${min}&top=${n}`)}
    </p>
    <p class="filters">Go to: ${sections.map((s) => html`<a href="#${s.id}">${s.title}</a> `)}</p>
    <p><small>Equal results share a rank. The earlier game is listed first.<br />Round targets: 3 is three of a kind, S is a straight.</small></p>
    ${sections.map(
      (section) =>
        html`<section id="${section.id}">
          <h2>${section.title}</h2>
          <div class="records">
            ${section.lists.map(
              (list) =>
                html`<article>
                  <h3>${list.title}</h3>
                  ${list.about ? html`<p><small>${list.about}</small></p>` : ''}
                  ${list.entries.length
                    ? html`<ol>
                        ${list.entries.map(
                          (e) =>
                            html`<li>
                              <span class="rank">${e.rank}.</span>
                              <strong>${e.value}</strong>
                              <span
                                ><a href="/players/${e.playerId}">${e.name}</a>
                                <small>${e.detail ? `${e.detail}, ` : ''}<a href="/games/${e.game}">#${e.game}</a>${
                                  e.toGame ? html` to <a href="/games/${e.toGame}">#${e.toGame}</a>` : ''
                                }</small></span
                              >
                            </li>`,
                        )}
                      </ol>`
                    : html`<p>No results.</p>`}
                </article>`,
            )}
          </div>
        </section>`,
    )}
  `
}

export function loginPage(enabled: boolean, error?: string) {
  if (!enabled) return html`<p>Editing is off. Set <code>SHANGHAI_PASSCODE</code> on the server to turn it on.</p>`
  return html`
    ${error ? html`<p class="error" role="alert">${error}</p>` : ''}
    <form method="post" action="/login">
      <label>Passcode <input type="password" name="passcode" autocomplete="current-password" required autofocus /></label>
      <button>Log in</button>
    </form>
  `
}
