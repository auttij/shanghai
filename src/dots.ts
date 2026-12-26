import { html } from 'hono/html'
import type { Game } from './db.ts'
import { hasPlaced, PLACED_MAX } from './placing.ts'
import { finished } from './stats.ts'

const WIDTH = 960
const LEFT = 16
const RIGHT = 944
const RADIUS = 3.5

/** Every score of one round. Each dot is one player in one game. public/chart.js adds the tooltip. */
export function scoreDots(allGames: Game[], round: number) {
  const scores = finished(allGames).flatMap((game) =>
    game.players.flatMap((p) => {
      const points = p.scores[round - 1]
      return points ? [{ points, name: p.name, game: game.number, placed: hasPlaced(p, round) }] : []
    }),
  )
  if (!scores.length) return html`<p>No scores yet.</p>`

  // One column for every two points, with the dots stacked from the bottom.
  const max = Math.ceil((Math.max(...scores.map((s) => s.points)) + 1) / 20) * 20
  const x = (points: number) => LEFT + (points / max) * (RIGHT - LEFT)
  const columns = new Map<number, number>()
  const stacked = scores
    .sort((a, b) => a.points - b.points || a.game - b.game)
    .map((s) => {
      const column = Math.floor(s.points / 2)
      const level = columns.get(column) ?? 0
      columns.set(column, level + 1)
      return { ...s, level, cx: x(column * 2 + 1) }
    })
  const size = RADIUS * 2 + 1
  const base = 40 + Math.max(...columns.values()) * size
  const under = scores.filter((s) => s.placed).length
  const cut = x(PLACED_MAX + 1)

  return html`<figure class="chart" data-dots>
    <ul class="legend">
      <li><span class="key round s1"></span>Placed their cards: ${under}</li>
      <li><span class="key round s2"></span>Could not place: ${scores.length - under}</li>
    </ul>
    <div class="scroll">
      <div class="plot">
        <svg
          viewBox="0 0 ${WIDTH} ${base + 28}"
          role="img"
          aria-label="Scores in round ${round}. ${under} players placed their cards, and ${scores.length -
          under} did not."
        >
          <line class="grid" x1="${LEFT}" x2="${RIGHT}" y1="${base}" y2="${base}" />
          ${Array.from({ length: max / 20 + 1 }, (_, i) => i * 20).map(
            (t) => html`<text x="${x(t)}" y="${base + 20}" text-anchor="middle">${t}</text>`,
          )}
          <line class="start" x1="${cut}" x2="${cut}" y1="8" y2="${base}" />
          <text x="${cut + 8}" y="18">Estimated limit: ${PLACED_MAX}</text>
          ${stacked.map(
            (s) =>
              html`<circle
                class="${s.placed ? 's1' : 's2'}"
                cx="${s.cx.toFixed(1)}"
                cy="${base - RADIUS - 1 - s.level * size}"
                r="${RADIUS}"
                data-tip="${s.points}|${s.name}|${s.game}"
              />`,
          )}
        </svg>
        <div class="tip" role="status" hidden></div>
      </div>
    </div>
    <figcaption>
      <small>Each dot is one player in one game. The round winners, with 0 points, are not shown.</small>
    </figcaption>
  </figure>`
}
