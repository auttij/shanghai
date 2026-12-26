import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getCookie, setCookie } from 'hono/cookie'
import { html } from 'hono/html'
import { secureHeaders } from 'hono/secure-headers'
import type { Passcodes } from './auth.ts'
import { createAuth } from './auth.ts'
import * as store from './db.ts'
import { InputError } from './db.ts'
import { browserLanguage, inLanguage, isLanguage, t } from './i18n.ts'
import { markToSave, placedRates, placingStats } from './placing.ts'
import { playerPage } from './player.ts'
import type { Sort } from './ranking.ts'
import { moves, ranking, SORTS } from './ranking.ts'
import { ratings } from './ratings.ts'
import { recordCharts } from './record-charts.ts'
import { accolades, personalBests, recordSections } from './records.ts'
import { rulesPage } from './rules.ts'
import * as stats from './stats.ts'
import * as views from './views.ts'

const COOKIE = 'shanghai_session'
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')

const chartJs = readFileSync(new URL('../public/chart.js', import.meta.url), 'utf8')
const recordsJs = readFileSync(new URL('../public/records.js', import.meta.url), 'utf8')
const entryJs = readFileSync(new URL('../public/entry.js', import.meta.url), 'utf8')

/** The address of the page that a request shows, without the language. A failed form shows the page of its game. */
function pageUrl(c: Context): string {
  const url = new URL(c.req.url)
  url.searchParams.delete('lang')
  const path = url.pathname.replace(/^\/+/, '/') // "//example.com" would be another site
  if (c.req.method !== 'GET') return path.replace(/\/(rounds\/\d+|left|abandon|date|dealer|delete)$/, '')
  return path + url.search
}

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date())

export function createApp(db: DatabaseSync, passcodes: Passcodes = {}) {
  const app = new Hono()
  const auth = createAuth(passcodes)
  const role = (c: Context) => auth.role(getCookie(c, COOKIE))
  const canEdit = (c: Context) => role(c) !== null
  const page = (c: Context, title: string, body: ReturnType<typeof html>, status: 200 | 400 | 401 | 403 | 404 = 200) =>
    c.html(views.layout(title, canEdit(c), body, pageUrl(c)), status)
  const findGame = (c: Context) => store.getGame(db, Number(c.req.param('number')))
  /** The games that a page is about, and the number of players that the visitor chose. */
  const chosenGames = (c: Context) => {
    const all = store.loadGames(db)
    const requested = Number(c.req.query('players'))
    const current = views.PLAYER_COUNTS.includes(requested) ? requested : null
    return { games: stats.withPlayers(all, current), count: { current, all } }
  }
  /** `same` compares the game only with games that have the same number of players. */
  const gameInfo = (game: store.Game, same = false): views.GameInfo => {
    const games = store.loadGames(db)
    const at = games.findIndex((g) => g.number === game.number)
    const changes = ratings(games).flatMap((p) => p.history.filter((h) => h.game === game.number).map((h) => [p.id, h.change] as const))
    const compared = same ? game.players.length : null
    const others = stats.withPlayers(games, compared)
    return {
      compared,
      previous: games[at - 1]?.number,
      next: games[at + 1]?.number,
      ratingChanges: new Map(changes),
      accolades: accolades(others, game.number, same ? views.ACCOLADE_TOP_SAME : views.ACCOLADE_TOP),
      personalBests: personalBests(others, game.number),
    }
  }
  const notFound = (c: Context) => page(c, t().notFound, html`<p>${t().notFoundText}</p>`, 404)

  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"] },
      // The default, no-referrer, makes browsers send "Origin: null" with forms. The check below needs the origin.
      referrerPolicy: 'same-origin',
    }),
  )
  app.use(bodyLimit({ maxSize: 64 * 1024 }))
  app.use(async (c, next) => {
    const chosen = c.req.query('lang')
    if (c.req.method === 'GET' && isLanguage(chosen)) {
      setCookie(c, 'lang', chosen, { sameSite: 'Lax', path: '/', maxAge: 365 * 24 * 60 * 60 })
      return c.redirect(pageUrl(c), 303)
    }
    const saved = getCookie(c, 'lang')
    return inLanguage(isLanguage(saved) ? saved : browserLanguage(c.req.header('accept-language')), next)
  })
  app.use(async (c, next) => {
    if (c.req.method !== 'POST') return next()
    // Compare hosts only: behind a tunnel, the app sees http while the browser uses https.
    const origin = c.req.header('origin')
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== c.req.header('host')) {
      return c.text('Request from another site refused.', 403)
    }
    if (c.req.path !== '/login' && !canEdit(c)) return c.redirect('/login', 303)
    return next()
  })

  app.get('/style.css', (c) => c.body(css, 200, { 'Content-Type': 'text/css; charset=utf-8' }))

  app.get('/entry.js', (c) => c.body(entryJs, 200, { 'Content-Type': 'text/javascript; charset=utf-8' }))
  app.get('/records.js', (c) => c.body(recordsJs, 200, { 'Content-Type': 'text/javascript; charset=utf-8' }))
  app.get('/chart.js', (c) => c.body(chartJs, 200, { 'Content-Type': 'text/javascript; charset=utf-8' }))

  app.get('/', (c) => {
    const { games, count } = chosenGames(c)
    const requested = c.req.query('sort') ?? ''
    const sort: Sort = Object.hasOwn(SORTS, requested) ? (requested as Sort) : 'rating'
    const chosenMin = Number(c.req.query('min'))
    const minChosen = views.PLAYER_MINS.includes(chosenMin)
    const min = minChosen ? chosenMin : views.defaultMin(stats.playerStats(games).map((s) => s.games))
    return page(c, t().players, views.playersPage(ranking(games, sort, min), moves(games, sort, min), sort, min, minChosen, games, count))
  })

  app.get('/players/:id', (c) => {
    const id = Number(c.req.param('id'))
    const { games, count } = chosenGames(c)
    const player = stats.playerStats(count.all).find((s) => s.id === id)
    if (!player) return notFound(c)
    const all = count.all.filter((g) => g.players.some((p) => p.id === id))
    return page(c, player.name, playerPage(id, games, { ...count, all }))
  })

  app.get('/ratings', (c) => {
    const { games, count } = chosenGames(c)
    const all = ratings(games)
    const chosen = [...new Set((c.req.queries('p') ?? []).filter(Boolean).map(Number))]
      .flatMap((id) => all.find((p) => p.id === id) ?? [])
      .slice(0, 3)
    const mostGames = [...all].sort((a, b) => b.games - a.games).slice(0, 3)
    return page(c, t().ratings, views.ratingsPage(all, chosen.length ? chosen : mostGames, moves(games, 'rating', 1), count))
  })

  app.get('/rounds', (c) => {
    const { games, count } = chosenGames(c)
    const all = stats.playerStats(games)
    const placing = placingStats(games)
    const requested = Number(c.req.query('round'))
    const round = Number.isInteger(requested) && requested >= 1 && requested <= store.ROUNDS ? requested : store.ROUNDS
    const chosenMin = Number(c.req.query('min'))
    const minChosen = views.PLAYER_MINS.includes(chosenMin)
    const min = minChosen ? chosenMin : views.defaultMin(all.map((s) => s.games))
    const body = views.roundsPage({
      summary: stats.roundSummary(games),
      placedRates: placedRates(placing),
      stats: all.filter((s) => s.games >= min).sort((a, b) => a.average! - b.average!),
      placing: placing.filter((p) => p.games >= min).sort((a, b) => b.rate - a.rate),
      games,
      round,
      min,
      minChosen,
      count,
    })
    return page(c, t().rounds, body)
  })

  app.get('/records', (c) => {
    const pick = (name: string, allowed: number[]) => {
      const value = Number(c.req.query(name))
      return allowed.includes(value) ? value : allowed[0]!
    }
    const min = pick('min', views.RECORD_MINS)
    const top = pick('top', views.RECORD_TOPS)
    const { games, count } = chosenGames(c)
    const sections = recordSections(games, min, top)
    return page(c, t().records, views.recordsPage(sections, recordCharts(games, min), min, top, count))
  })
  app.get('/games', (c) => {
    const { games, count } = chosenGames(c)
    return page(c, t().games, views.gamesPage(games.toReversed(), count))
  })

  app.get('/games/new', (c) => {
    if (!canEdit(c)) return c.redirect('/login', 303)
    return page(c, t().newGame, views.newGamePage(store.listPlayers(db), today()))
  })

  app.post('/games', async (c) => {
    const form = await c.req.formData()
    const names = form.getAll('name').map(String)
    const seats = form.getAll('seat').map((player, i) => ({ player: String(player), name: names[i] ?? '' }))
    const date = String(form.get('date') ?? '')
    try {
      const order = seats.map((seat) => seat.player || seat.name)
      const number = store.createGame(db, order, date || null)
      return c.redirect(`/games/${number}`, 303)
    } catch (error) {
      if (!(error instanceof InputError)) throw error
      return page(c, t().newGame, views.newGamePage(store.listPlayers(db), date, error.message, seats), 400)
    }
  })

  app.get('/games/:number', (c) => {
    const game = findGame(c)
    if (!game) return notFound(c)
    const same = views.PLAYER_COUNTS.includes(game.players.length) && c.req.query('players') === String(game.players.length)
    const edit = Number(c.req.query('edit'))
    const editRound = Number.isInteger(edit) && edit >= 1 && edit <= game.roundsPlayed ? edit : null
    return page(c, t().gameNumber(game.number), views.gamePage(game, gameInfo(game, same), role(c), editRound))
  })

  /** The "Placed" boxes, or undefined if the browser did not show them. */
  const readChoices = (game: store.Game, form: FormData) => {
    if (form.get('marked') !== '1') return undefined
    const checked = new Set(form.getAll('placed').map(Number))
    return new Map(game.players.map((p) => [p.id, checked.has(p.id)]))
  }

  /** The numbers of jokers that were chosen. Empty if nobody counted. */
  const readJokers = (game: store.Game, form: FormData) =>
    new Map(
      game.players.flatMap((p): [number, number][] => {
        const value = String(form.get(`j${p.id}`) ?? '')
        return value === '' ? [] : [[p.id, Number(value)]]
      }),
    )

  /** Runs a change to a game, then shows the game. Input errors are shown on the game page. */
  const change =
    (work: (game: store.Game, form: FormData, c: Context) => void) =>
    async (c: Context) => {
      const game = findGame(c)
      if (!game) return notFound(c)
      const form = await c.req.formData()
      try {
        work(game, form, c)
        return c.redirect(`/games/${game.number}`, 303)
      } catch (error) {
        if (!(error instanceof InputError)) throw error
        const round = Number(c.req.param('round'))
        const entered = new Map(game.players.map((p) => [p.id, String(form.get(`p${p.id}`) ?? '')]))
        const editRound = round >= 1 && round <= game.roundsPlayed ? round : null
        const body = views.gamePage(game, gameInfo(game), role(c), editRound, error.message, round ? entered : undefined, readChoices(game, form), readJokers(game, form))
        return page(c, t().gameNumber(game.number), body, 400)
      }
    }

  app.post(
    '/games/:number/rounds/:round',
    change((game, form, c) => {
      const points = new Map<number, number>()
      for (const player of game.players) {
        const value = String(form.get(`p${player.id}`) ?? '').trim()
        if (/^\d+$/.test(value)) points.set(player.id, Number(value))
      }
      const round = Number(c.req.param('round'))
      const choices = readChoices(game, form)
      const marks = new Map(
        game.players.map((p) => [p.id, markToSave(p, round, points.get(p.id) ?? 0, choices?.get(p.id))]),
      )
      store.saveRound(db, game, round, points, marks, readJokers(game, form))
    }),
  )
  app.post('/games/:number/dealer', change((game, form) => store.setFirstDealer(db, game, Number(form.get('player')))))
  app.post('/games/:number/left', change((game, form) => store.toggleLeft(db, game, Number(form.get('player')))))
  app.post('/games/:number/abandon', change((game) => store.abandonGame(db, game)))
  app.post('/games/:number/date', change((game, form) => store.setDate(db, game, String(form.get('date') ?? '') || null)))

  app.post('/games/:number/delete', async (c) => {
    const game = findGame(c)
    if (!game) return notFound(c)
    const form = await c.req.formData()
    const admin = role(c) === 'admin'
    if (admin && form.get('confirm') === 'yes') {
      store.deleteGame(db, game)
      return c.redirect('/games', 303)
    }
    const error = admin ? t().errors.confirmDelete : t().errors.adminOnly
    return page(c, t().gameNumber(game.number), views.gamePage(game, gameInfo(game), role(c), null, error), admin ? 400 : 403)
  })

  app.get('/rules', (c) => page(c, t().rules, rulesPage(views.targetText)))

  app.get('/login', (c) => page(c, t().logIn, views.loginPage(auth.enabled)))
  app.post('/login', async (c) => {
    const form = await c.req.formData()
    const result = auth.login(String(form.get('passcode') ?? ''))
    if ('error' in result) return page(c, t().logIn, views.loginPage(auth.enabled, result.error), 401)
    setCookie(c, COOKIE, result.token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: c.req.header('x-forwarded-proto') === 'https',
      path: '/',
      maxAge: auth.maxAge,
    })
    return c.redirect('/', 303)
  })

  app.notFound(notFound)
  return app
}
