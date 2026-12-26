import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TARGETS } from '../src/db.ts'
import { exampleSets } from '../src/rules.ts'

const ORDER = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

test('the example cards of each round are valid for its target', () => {
  for (const target of TARGETS) {
    const sets = exampleSets(target).map((set) => set.split(' '))
    assert.equal(sets.length, target.length, target)
    sets.forEach((cards, i) => {
      const ranks = cards.map((c) => c.slice(0, -1))
      const suits = new Set(cards.map((c) => c.slice(-1)))
      if (target[i] === '3') {
        assert.equal(cards.length, 3)
        assert.equal(new Set(ranks).size, 1, cards.join(' '))
      } else {
        assert.equal(cards.length, 4)
        assert.equal(suits.size, 1, cards.join(' '))
        ranks.forEach((rank, k) => assert.equal(ORDER.indexOf(rank), ORDER.indexOf(ranks[0]!) + k, cards.join(' ')))
      }
      assert.ok(!cards.includes('2♣'), 'the joker is not in the examples')
    })
  }
})
