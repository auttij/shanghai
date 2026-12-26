import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.ts'
import { getGame, openDb } from '../src/db.ts'
import { playerStats, winners } from '../src/stats.ts'

function setup() {
  const db = openDb(':memory:')
  const app = createApp(db, 'secret')
  let cookie = ''
  const post = (path: string, body: Record<string, string> | [string, string][], origin = 'https://cards.test') =>
    app.request(path, {
      method: 'POST',
      headers: { origin, host: 'cards.test', cookie, 'x-forwarded-proto': 'https' },
      body: new URLSearchParams(body),
    })
  const login = async () => {
    const response = await post('/login', { passcode: 'secret' })
    assert.equal(response.status, 303)
    const header = response.headers.get('set-cookie')!
    assert.match(header, /HttpOnly/)
    assert.match(header, /Secure/)
    cookie = header.split(';')[0]!
  }
  const get = async (path: string) => {
    const response = await app.request(path, { headers: { cookie } })
    return { status: response.status, text: await response.text() }
  }
  return { db, post, get, login }
}

test('visitors can read, but not edit', async () => {
  const { db, post, get, login } = setup()
  for (const path of ['/', '/games', '/rounds', '/records', '/ratings', '/rounds?round=x', '/login']) assert.equal((await get(path)).status, 200, path)
  assert.equal((await get('/games/99')).status, 404)
  assert.equal((await post('/games', { added: 'Ann,Bob' })).headers.get('location'), '/login')
  assert.equal((await post('/login', { passcode: 'wrong' })).status, 401)
  assert.equal(getGame(db, 1), undefined)
  await login()
  assert.equal((await post('/games', { added: 'Ann,Bob' }, 'https://evil.test')).status, 403)
  assert.equal(getGame(db, 1), undefined)
})

test('browsers send the real origin with forms', async () => {
  const response = await createApp(openDb(':memory:'), 'secret').request('/login')
  assert.equal(response.headers.get('referrer-policy'), 'same-origin')
})

test('a full game, with a player who leaves early and a tie', async () => {
  const { db, post, get, login } = setup()
  await login()
  assert.equal((await post('/games', { added: 'Ann, ann', date: '2026-12-26' })).status, 400)
  assert.equal((await post('/games', { added: 'Ann, Bob , <b>Cy</b>', date: '2026-12-26' })).status, 303)
  const [ann, bob, cy] = getGame(db, 1)!.players.map((p) => p.id)
  const round = (n: number, a: number, b: number, c?: number) =>
    post(`/games/1/rounds/${n}`, { [`p${ann}`]: `${a}`, [`p${bob}`]: `${b}`, ...(c === undefined ? {} : { [`p${cy}`]: `${c}` }) })

  assert.equal((await round(2, 0, 5, 5)).status, 400, 'rounds must be in order')
  assert.equal((await round(1, 0, 0, 5)).status, 400, 'two zeros')
  assert.equal((await round(1, 3, 4, 5)).status, 400, 'no zero')
  assert.equal((await round(1, 0, 4)).status, 400, 'missing score')
  assert.equal(getGame(db, 1)!.roundsPlayed, 0)

  assert.match((await get('/games/1')).text, /2 × three of a kind</)
  assert.equal((await round(1, 10, 20, 0)).status, 303)
  assert.match((await get('/games/1')).text, /1 × three of a kind \+ 1 × straight</)
  assert.equal((await post('/games/1/left', { player: String(cy) })).status, 303)
  assert.equal((await post('/games/1/left', { player: String(bob) })).status, 400, 'two players must stay')
  for (let n = 2; n <= 7; n++) assert.equal((await round(n, n % 2 ? 0 : 10, n % 2 ? 10 : 0)).status, 303)
  assert.equal(getGame(db, 1)!.status, 'finished')

  // Correct round 1, so that Ann and Bob tie.
  assert.equal((await round(1, 10, 10, 0)).status, 303)
  const game = getGame(db, 1)!
  assert.deepEqual(winners(game).map((p) => p.name), ['Ann', 'Bob'])
  const left = playerStats([game]).find((s) => s.id === cy)!
  assert.deepEqual([left.games, left.wins, left.roundWins, left.roundsPlayed], [0, 0, 1, 1])

  const { text } = await get('/games/1')
  assert.match(text, /Ann and Bob/)
  assert.match(text, /&lt;b&gt;Cy/)
  assert.doesNotMatch(text, /<b>Cy/)
  assert.equal((await get(`/players/${ann}`)).status, 200)
  assert.equal((await get(`/players/${cy}`)).status, 200)
})
