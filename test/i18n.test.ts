import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.ts'
import { createGame, getGame, openDb, saveRound, toggleLeft } from '../src/db.ts'
import { browserLanguage, inLanguage, t } from '../src/i18n.ts'

function setup() {
  const db = openDb(':memory:')
  for (let game = 1; game <= 6; game++) {
    createGame(db, ['Xaa', 'Xbb', 'Xcc'], null)
    for (let round = 1; round <= 7; round++) {
      const current = getGame(db, game)!
      const ids = current.players.map((p) => p.id)
      saveRound(db, current, round, new Map(ids.map((id, i) => [id, [0, 70, 90][(i + round + game) % 3]!])), undefined, new Map([[ids[round % 3]!, round % 3]]))
      if (game === 5 && round === 6) toggleLeft(db, getGame(db, game)!, ids[2]!)
    }
  }
  createGame(db, ['Xaa', 'Xbb', 'Xcc'], null)
  return createApp(db, { admin: 'secret' })
}

/** Every text of the dictionary that has no parameters. */
function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  return value && typeof value === 'object' ? Object.values(value).flatMap(texts) : []
}

test('Finnish pages have no English text', async () => {
  const app = setup()
  const login = await app.request('/login', {
    method: 'POST',
    headers: { origin: 'http://x', host: 'x' },
    body: new URLSearchParams({ passcode: 'secret' }),
  })
  const session = login.headers.get('set-cookie')!.split(';')[0]
  const finnish = inLanguage('fi', () => new Set(texts(t())))
  const english = texts(t()).filter((text) => text.length > 4 && !finnish.has(text))
  const paths = ['/', '/ratings', '/ratings?players=3', '/games', '/rounds', '/rounds?min=10', '/records', '/records?players=3', '/rules', '/players/1', '/players/1?players=3', '/players/1?players=5', '/games/5', '/games/6?players=3', '/games/5?edit=2']
  for (const path of [...paths, '/games/7', '/games/new', '/login', '/missing']) {
    const response = await app.request(path, { headers: { cookie: `lang=fi; ${session}` } })
    const page = await response.text()
    assert.match(page, /<html lang="fi">/)
    const visible = page
      // Of the chart data, visitors only see the texts.
      .replaceAll(/data-chart="[^"]*?&quot;text&quot;:\{([^}]*)\}[^"]*"/g, (_, text) => `>${text.replace(/&quot;\w+&quot;:/g, '')}<`)
      .replaceAll(/(aria-label|data-dots)="([^"]*)"/g, '>$2<')
      .replaceAll(/<[^>]+>/g, '|')
      .replaceAll('English', '')
    for (const text of english) assert.ok(!new RegExp(`\\b${RegExp.escape(text)}\\b`).test(visible), `${path}: "${text}"`)
    assert.doesNotMatch(visible, /\b(the|round|rounds|game|games|after|with|player|total)\b/i, path)
  }
})

test('the language link keeps the page, and cannot lead to another site', async () => {
  const app = setup()
  const get = (path: string, headers = {}) => app.request(path, { headers })
  const response = await get('/records?min=5&lang=fi&top=25')
  assert.equal(response.headers.get('location'), '/records?min=5&top=25')
  assert.match(response.headers.get('set-cookie')!, /^lang=fi/)
  assert.equal((await get('http://localhost//evil.test/?lang=fi')).headers.get('location'), '/evil.test/')
  assert.match(await (await get('/rounds?round=2')).text(), /href="\/rounds\?round=2&amp;lang=fi"/)
})

test('the menu marks the current language', async () => {
  const page = await (await setup().request('/', { headers: { cookie: 'lang=fi' } })).text()
  const current = page.match(/<div class="languages"[^]*?<\/div>/)![0].split('<a').filter((a) => a.includes('aria-current'))
  assert.equal(current.length, 1)
  assert.match(current[0]!, /aria-label="Suomi"/)
})

test('errors use the language, and the language link leads back to the game', async () => {
  const app = setup()
  const post = (path: string, body: Record<string, string>, cookie = '') =>
    app.request(path, {
      method: 'POST',
      headers: { origin: 'http://x', host: 'x', cookie: `lang=fi; ${cookie}` },
      body: new URLSearchParams(body),
    })
  assert.match(await (await post('/login', { passcode: 'no' })).text(), /Väärä tunnussana/)
  const cookie = (await post('/login', { passcode: 'secret' })).headers.get('set-cookie')!.split(';')[0]
  const page = await (await post('/games/7/rounds/1', { p1: '5', p2: '6', p3: '7' }, cookie)).text()
  assert.match(page, /Täsmälleen yhdellä/)
  assert.match(page, /href="\/games\/7\?lang=en"/)
})

test('browser language', () => {
  assert.equal(browserLanguage('fi-FI,fi;q=0.9,en;q=0.8'), 'fi')
  assert.equal(browserLanguage('sv,en;q=0.5,fi;q=0.8'), 'fi')
  assert.equal(browserLanguage('de'), 'en')
  assert.equal(browserLanguage(undefined), 'en')
})
