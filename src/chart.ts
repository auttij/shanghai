import { html } from 'hono/html'
import type { PlayerRating } from './ratings.ts'
import { START } from './ratings.ts'

const WIDTH = 960
const HEIGHT = 380
const BOX = { left: 48, right: 860, top: 16, bottom: 344 }

/** The rating before the first game, then after each game. Empty until the player's first game. */
function values(player: PlayerRating, games: number[]): (number | null)[] {
  const byGame = new Map(player.history.map((p) => [p.game, p.rating]))
  let current: number | null = null
  const result = games.map((game, i) => {
    current = byGame.get(game) ?? current
    return current ?? (byGame.has(games[i + 1]!) ? START : null)
  })
  return [byGame.has(games[0]!) ? START : null, ...result]
}

/**
 * Ratings over time. `shown` players get a color, `others` are gray context lines.
 * public/chart.js adds the tooltip.
 */
export function ratingChart(all: PlayerRating[], shown: PlayerRating[], others: PlayerRating[] = []) {
  const games = [...new Set(all.flatMap((p) => p.history.map((h) => h.game)))].sort((a, b) => a - b)
  if (!games.length || !shown.length) return html`<p>No rated games yet.</p>`

  const lines = [...others.map((p) => ({ p, slot: 0 })), ...shown.map((p, i) => ({ p, slot: i + 1 }))].map((line) => ({
    ...line,
    values: values(line.p, games),
  }))
  const drawn = lines.flatMap((l) => l.values.filter((v) => v !== null))
  const step = 50
  const low = Math.floor(Math.min(START, ...drawn) / step) * step
  const high = Math.max(low + step, Math.ceil(Math.max(START, ...drawn) / step) * step)
  const x = (i: number) => BOX.left + (i / games.length) * (BOX.right - BOX.left)
  const y = (v: number) => BOX.bottom - ((v - low) / (high - low)) * (BOX.bottom - BOX.top)
  const path = (list: (number | null)[]) =>
    list
      .flatMap((v, i) => (v === null ? [] : [`${x(i).toFixed(1)},${y(v).toFixed(1)}`]))
      .map((point, i) => (i ? 'L' : 'M') + point)
      .join('')

  const ticks = Array.from({ length: (high - low) / step + 1 }, (_, i) => low + i * step)
  const every = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((n) => games.length / n <= 10) ?? 1000
  const xTicks = games.flatMap((game, i) => ((i + 1) % every === 0 ? [{ game, at: x(i + 1) }] : []))

  // Name a line at its end only if there is space. The legend always names it.
  const named: number[] = []
  const ends = lines
    .filter((l) => l.slot)
    .map((l) => {
      const at = y(l.values.at(-1)!)
      const free = named.every((other) => Math.abs(other - at) >= 16)
      if (free) named.push(at)
      return { ...l, at, free }
    })

  const data = {
    left: BOX.left / WIDTH,
    right: BOX.right / WIDTH,
    shown: shown.map((p) => p.name),
    games: games.map((game, i) => ({
      game,
      rows: [
        ...lines.filter((l) => l.slot).map((l) => ({ p: l.p, slot: l.slot, value: l.values[i + 1] ?? null })),
        ...all.filter((p) => !shown.includes(p)).map((p) => ({ p, slot: 0, value: null })),
      ].flatMap(({ p, slot, value }) => {
        const played = p.history.find((h) => h.game === game)
        const rating = played?.rating ?? value
        if (rating === null) return []
        return [{ name: p.name, slot, rating: Math.round(rating), change: played ? Math.round(played.change) : null }]
      }),
    })),
  }

  return html`<figure class="chart" data-chart="${JSON.stringify(data)}">
    ${shown.length > 1 || others.length
      ? html`<ul class="legend">
          ${shown.map((p, i) => html`<li><span class="key s${i + 1}"></span>${p.name}</li>`)}
          ${others.length ? html`<li><span class="key s0"></span>Others</li>` : ''}
        </ul>`
      : ''}
    <div class="scroll">
      <div class="plot">
        <svg
          viewBox="0 0 ${WIDTH} ${HEIGHT}"
          role="img"
          tabindex="0"
          aria-label="Rating after each game for ${shown.map((p) => p.name).join(', ')}. Use the arrow keys to read each game."
        >
          ${ticks.map(
            (t) =>
              html`<line class="grid" x1="${BOX.left}" x2="${BOX.right}" y1="${y(t)}" y2="${y(t)}" />
                <text x="${BOX.left - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`,
          )}
          <line class="start" x1="${BOX.left}" x2="${BOX.right}" y1="${y(START)}" y2="${y(START)}" />
          ${xTicks.map((t) => html`<text x="${t.at}" y="${BOX.bottom + 20}" text-anchor="middle">#${t.game}</text>`)}
          ${lines.map((l) => html`<path class="line s${l.slot}" d="${path(l.values)}" />`)}
          ${ends.map(
            (e) =>
              html`<circle class="dot s${e.slot}" cx="${x(games.length)}" cy="${e.at}" r="4" />${e.free
                  ? html`<text class="name" x="${BOX.right + 10}" y="${e.at + 4}">
                      ${e.p.name} ${Math.round(e.p.rating)}
                    </text>`
                  : ''}`,
          )}
          <line class="cross" x1="0" x2="0" y1="${BOX.top}" y2="${BOX.bottom}" visibility="hidden" />
        </svg>
        <div class="tip" role="status" hidden></div>
      </div>
    </div>
    <figcaption><small>Rating after each game. The dashed line is the starting rating, ${START}.</small></figcaption>
  </figure>`
}
