import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../src/app.ts'
import { createGame, dealing, getGame, openDb } from '../src/db.ts'
import { playerStats, winners } from '../src/stats.ts'

/** The new game form, with a new player in each seat. */
const seats = (...names: string[]): [string, string][] => [
  ['date', '2026-12-26'],
  ...names.flatMap((name): [string, string][] => [['seat', ''], ['name', name]]),
]

function setup() {
  const db = openDb(':memory:')
  const app = createApp(db, { editor: 'secret', admin: 'boss' })
  let cookie = ''
  const post = (path: string, body: Record<string, string> | [string, string][], origin = 'https://cards.test') =>
    app.request(path, {
      method: 'POST',
      headers: { origin, host: 'cards.test', cookie, 'x-forwarded-proto': 'https' },
      body: new URLSearchParams(body),
    })
  const login = async (passcode = 'secret') => {
    const response = await post('/login', { passcode })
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
  assert.equal((await post('/games', seats('Ann', 'Bob', 'Cy'))).headers.get('location'), '/login')
  assert.equal((await post('/login', { passcode: 'wrong' })).status, 401)
  assert.equal(getGame(db, 1), undefined)
  await login()
  assert.equal((await post('/games', seats('Ann', 'Bob', 'Cy'), 'https://evil.test')).status, 403)
  assert.equal(getGame(db, 1), undefined)
})

test('browsers send the real origin with forms', async () => {
  const response = await createApp(openDb(':memory:'), { editor: 'secret' }).request('/login')
  assert.equal(response.headers.get('referrer-policy'), 'same-origin')
})

test('a full game, with a player who leaves early and a tie', async () => {
  const { db, post, get, login } = setup()
  await login()
  assert.equal((await post('/games', seats('Ann', 'ann', 'Bob'))).status, 400)
  assert.equal((await post('/games', seats('Ann', 'Bob ', '<b>Cy</b>'))).status, 303)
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
  assert.match((await get('/games/1')).text, /1 × three of a kind \+ 1 × straight flush</)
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

test('placed marks are saved with the round, and can be changed', async () => {
  const { db, post, get, login } = setup()
  await login()
  await post('/games', seats('Ann', 'Bob', 'Cy'))
  const [ann, bob, cy] = getGame(db, 1)!.players.map((p) => p.id)
  const save = (bobPoints: string, placed: (number | undefined)[]) =>
    post('/games/1/rounds/1', [
      ['marked', '1'],
      [`p${ann}`, '0'],
      [`p${bob}`, bobPoints],
      [`p${cy}`, '90'],
      ...placed.map((id): [string, string] => ['placed', String(id)]),
    ])
  const marks = () => getGame(db, 1)!.players.map((p) => p.placed[0])

  assert.equal((await save('48', [])).status, 303)
  assert.deepEqual(marks(), [null, false, false])
  const { text } = await get('/games/1')
  assert.match(text, /not placed/)
  assert.match(text, /Lappu &amp; Loppu:<\/strong> Ann, round 1/)

  assert.equal((await save('48', [bob])).status, 303)
  assert.deepEqual(marks(), [null, true, false])
  assert.doesNotMatch((await get('/games/1')).text, /Lappu &amp; Loppu:/)

  // Two players with 0: the corrected box is kept, and the others still follow the points.
  const failed = await save('0', [cy])
  assert.equal(failed.status, 400)
  const page = await failed.text()
  assert.match(page, new RegExp(`value="${cy}"[^>]*data-chosen="true"[^>]*checked`))
  assert.match(page, new RegExp(`value="${bob}"[^>]*data-chosen="false"`))
})

test('an old database gets the new column', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shanghai-'))
  try {
    const old = openDb(join(dir, 'old.db'))
    createGame(old, ['Ann', 'Bob', 'Cy'], null)
    old.exec('ALTER TABLE scores DROP COLUMN placed')
    old.exec('INSERT INTO scores (game_id, player_id, round, points) VALUES (1, 1, 1, 0), (1, 2, 1, 48), (1, 3, 1, 90)')
    old.close()
    const db = openDb(join(dir, 'old.db'))
    assert.deepEqual(getGame(db, 1)!.players.map((p) => [p.scores[0], p.placed[0]]), [[0, null], [48, null], [90, null]])
    db.close()
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('a new game keeps the seat order, and mixes old and new players', async () => {
  const { db, post, get, login } = setup()
  await login()
  await post('/games', seats('Ann', 'Bob', 'Cy'))
  await post('/games', seats('Bob', 'Dee', 'Eve'))
  const list = (await get('/games/new')).text.match(/<select id="seat0"[^]*?<\/select>/)![0]
  assert.deepEqual([...list.matchAll(/value="(\w+)"/g)].map((m) => m[1]), ['Bob', 'Ann', 'Cy', 'Dee', 'Eve'])

  // Seat 2 is empty, seat 3 is a new player, and a name beside a chosen player is ignored.
  const form = (...rows: [string, string][]): [string, string][] => [
    ['date', '2026-12-26'],
    ...rows.flatMap(([seat, name]): [string, string][] => [['seat', seat], ['name', name]]),
  ]
  assert.equal((await post('/games', form(['Cy', 'x'], ['', ''], ['', 'Zed'], ['Ann', '']))).status, 303)
  assert.deepEqual(getGame(db, 3)!.players.map((p) => p.name), ['Cy', 'Zed', 'Ann'])

  const few = await post('/games', form(['Cy', ''], ['', 'New <name>']))
  assert.equal(few.status, 400)
  const page = await few.text()
  assert.match(page, /at least 3 players/)
  assert.match(page, /value="Cy" selected/)
  assert.match(page, /value="New &lt;name&gt;"/)
  assert.equal((await post('/games', seats('A', 'B', 'C', 'D', 'E', 'F'))).status, 400)
  assert.equal(getGame(db, 4), undefined)
})

test('only an admin can delete a game, and must confirm it', async () => {
  const { db, post, get, login } = setup()
  assert.equal((await post('/games/1/delete', { confirm: 'yes' })).headers.get('location'), '/login')
  await login()
  await post('/games', seats('Ann', 'Bob', 'Cy'))
  await post('/games', seats('Ann', 'Bob', 'Typo'))
  await post('/games', seats('Ann', 'Bob', 'Cy'))
  const [ann, bob, typo] = getGame(db, 2)!.players.map((p) => p.id)
  await post('/games/2/rounds/1', { [`p${ann}`]: '0', [`p${bob}`]: '5', [`p${typo}`]: '9' })

  assert.doesNotMatch((await get('/games/2')).text, /games\/2\/delete/)
  assert.equal((await post('/games/2/delete', { confirm: 'yes' })).status, 403)
  assert.ok(getGame(db, 2))

  await login('boss')
  assert.match((await get('/games/2')).text, /games\/2\/delete/)
  assert.equal((await post('/games/2/delete', {})).status, 400)
  assert.ok(getGame(db, 2))
  assert.equal((await post('/games/2/delete', { confirm: 'yes' })).headers.get('location'), '/games')
  assert.equal(getGame(db, 2), undefined)
  assert.ok(getGame(db, 1) && getGame(db, 3))
  const names = db.prepare('SELECT name FROM players ORDER BY name').all().map((p) => p.name)
  assert.deepEqual(names, ['Ann', 'Bob', 'Cy'], 'a player without games is removed')
  assert.equal((await post('/games', seats('Ann', 'Bob', 'Cy'))).headers.get('location'), '/games/4', 'an admin can edit')
})

test('equal passcodes are refused, and an empty login never works', async () => {
  assert.throws(() => createApp(openDb(':memory:'), { editor: 'x', admin: 'x' }), /must be different/)
  const app = createApp(openDb(':memory:'))
  const response = await app.request('/login', {
    method: 'POST',
    headers: { origin: 'http://x', host: 'x' },
    body: new URLSearchParams({ passcode: '' }),
  })
  assert.equal(response.status, 401)
})

test('the deal moves one seat each round and skips players who left', async () => {
  const { db, post, get, login } = setup()
  await login()
  await post('/games', seats('Ann', 'Bob', 'Cy', 'Dee'))
  const names = (round: number) => {
    const deal = dealing(getGame(db, 1)!, round)!
    return `${deal.dealer.name} ${deal.starter.name}`
  }
  assert.deepEqual([1, 2, 3, 4, 5].map(names), ['Ann Bob', 'Bob Cy', 'Cy Dee', 'Dee Ann', 'Ann Bob'])
  assert.match((await get('/games/1')).text, /Dealer: <strong>Ann<\/strong> · Starts: <strong>Bob</)

  const [a, b, c, d] = getGame(db, 1)!.players.map((p) => p.id)
  await post('/games/1/dealer', { player: String(c) })
  assert.deepEqual([1, 2, 3].map(names), ['Cy Dee', 'Dee Ann', 'Ann Bob'])
  assert.equal((await post('/games/1/dealer', { player: '999' })).status, 400)

  await post('/games/1/rounds/1', { [`p${a}`]: '0', [`p${b}`]: '5', [`p${c}`]: '9', [`p${d}`]: '9' })
  await post('/games/1/left', { player: String(d) })
  assert.deepEqual([1, 2, 3].map(names), ['Cy Dee', 'Ann Bob', 'Bob Cy'])
})

/** Three finished games of Ann, Bob, Cy and Dee. The second one has a tie for second place. */
async function played() {
  const site = setup()
  await site.login()
  const play = async (number: number, scores: number[][]) => {
    await site.post('/games', seats('Ann', 'Bob', 'Cy', 'Dee'))
    const ids = getGame(site.db, number)!.players.map((p) => p.id)
    for (const [i, row] of scores.entries()) {
      const body = Object.fromEntries(row.map((points, k) => [`p${ids[k]}`, String(points)]))
      assert.equal((await site.post(`/games/${number}/rounds/${i + 1}`, body)).status, 303)
    }
  }
  const quiet = Array.from({ length: 6 }, () => [0, 5, 5, 10])
  await play(1, [[90, 0, 20, 30], ...quiet])
  await play(2, [[0, 5, 5, 9], ...quiet])
  await play(3, [[4, 0, 6, 9], [0, 5, 5, 9]])
  return site
}

test('the page of a finished game shows places, rating changes and links to other games', async () => {
  const { get } = await played()
  const { text } = await get('/games/2')
  const medals = [...text.matchAll(/<th scope="col" class="(medal-\d)?">/g)].map((m) => m[1])
  assert.deepEqual(medals, ['medal-1', 'medal-2', 'medal-2', undefined], 'a tie shares the medal')
  assert.match(text, /href="\/games\/1" rel="prev"/)
  assert.match(text, /href="\/games\/3" rel="next"/)
  assert.match(text, /<tr class="change">/)
  const list = (await get('/games')).text
  const results = [...list.matchAll(/class="result (winner)? ?(medal-\d)?"\s*>(\w+)/g)].map((m) => [m[3], m[1], m[2]])
  assert.deepEqual(results.slice(-8, -4), [
    ['Ann', 'winner', 'medal-1'],
    ['Bob', undefined, 'medal-2'],
    ['Cy', undefined, 'medal-2'],
    ['Dee', undefined, undefined],
  ])
  assert.ok(results.slice(0, 4).every(([, , medal]) => !medal), 'a game in progress has no medals')
  const open = (await get('/games/3')).text
  assert.doesNotMatch(open, /medal-|rel="next"|<tr class="change">/, 'not finished')
})

test('the page of a game shows the totals after each round', async () => {
  const { get } = await played()
  const { text } = await get('/games/1')
  assert.match(text, /data-round="2"[^>]*data-sums="\[90,5,25,40\]"/)
  assert.match(text, /Round 2: Bob 5, Cy 25, Dee 40, Ann 90/)
  assert.match(text, /Bob won, and was never behind/)
  const open = (await get('/games/3')).text
  assert.match(open, /Round 2: Ann 4, Bob 5, Cy 11, Dee 18/)
  assert.match(open, /Total points after each round/)
})
