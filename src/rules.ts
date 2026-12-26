import { html } from 'hono/html'
import { MAX_PLAYERS, MIN_PLAYERS, TARGETS } from './db.ts'
import type { Language } from './i18n.ts'
import { language, t } from './i18n.ts'

const cardsNeeded = (target: string) => [...target].reduce((sum, set) => sum + (set === '3' ? 3 : 4), 0)
/** 11 cards, but 13 in the last round. */
const handSize = (round: number) => (round === TARGETS.length ? 13 : 11)

type SectionId = 'sets' | 'dealing' | 'turn' | 'hai' | 'placing' | 'lappu' | 'ending'
/** The first `steps` items are numbered, because they happen in that order. */
type Section = { id: SectionId; title: string; items: string[]; steps?: number }
type Text = {
  goal: string[]
  targets: string
  targetHeads: [string, string, string, string]
  targetsHelp: string
  play: Section[]
  pointsTitle: string
  points: string
  cards: [string, string][]
  lingoTitle: string
  lingoHelp: string
  /** The group's own words, in the order of LINGO_CARDS. */
  lingo: { name: string; meaning: string }[]
}

const texts: Record<Language, Text> = {
  en: {
    goal: [
      `${MIN_PLAYERS} to ${MAX_PLAYERS} players play ${TARGETS.length} rounds with two decks of cards. The player with the lowest total wins the game. If players tie, each of them wins.`,
      'Each round has a target: sets of cards that you must collect before you can place cards on the table. The targets get harder as the game goes on.',
    ],
    targets: 'Targets',
    targetHeads: ['Round', 'Target', 'Cards needed', 'Cards dealt'],
    targetsHelp: 'The cards are examples. Any sets of the right kind are fine.',
    play: [
      {
        id: 'sets',
        title: 'Sets, aces and jokers',
        items: [
          'Three of a kind is at least three cards of the same rank. Four or five of a kind is also fine.',
          'A straight flush is at least four cards in a row in the same suit.',
          'In a straight flush, an ace is both low and high, and the straight can continue past it. This applies to straights of any length. For example, 3, 2, A, K is valid.',
          'The 2 of clubs is the joker. It can replace any card. You cannot swap it out of a set on the table.',
        ],
      },
      {
        id: 'dealing',
        title: 'Dealing',
        items: [
          'The first dealer is random. After each round, the next player becomes the dealer.',
          'The player after the dealer starts the round.',
        ],
      },
      {
        id: 'turn',
        title: 'Your turn',
        steps: 3,
        items: [
          'Take one card from the draw deck or the discard pile.',
          'If you can and want to, place cards.',
          'Discard one card.',
          'If the draw deck runs out, shuffle the discard pile and use it as the new draw deck. This is very rare.',
        ],
      },
      {
        id: 'hai',
        title: 'Shouting “Hai!”',
        items: [
          'At the start of another player’s turn, before they take a card, you can shout “(Shang)hai!” to ask for the top card of the discard pile.',
          'The player in turn decides: they must give you the card, or take it themselves.',
          'If you get the card, you also take a penalty card from the draw deck.',
          'If several players shout, the first one gets the card. If it is unclear who was first, play rock-paper-scissors.',
          'If the shouted card was the last one in the discard pile, turn over a new one from the draw deck.',
          'Each player can have three successful shouts per round.',
          'You cannot shout after you have placed your cards.',
        ],
      },
      {
        id: 'placing',
        title: 'Placing cards',
        items: [
          'You can place cards during your turn, after you have taken a card.',
          'First, you must place the whole target of the round.',
          'You cannot place extra sets. If the target is 2 × three of a kind, you cannot place a third one. Your sets can have extra cards.',
          'After that, you can add cards to the sets of any player.',
        ],
      },
      {
        id: 'lappu',
        title: 'Lappu',
        items: [
          'The first time in a round that you have only one card left in your hand, you must say “Lappu”.',
          'If you forget and somebody points it out, you take three penalty cards from the draw deck.',
        ],
      },
      {
        id: 'ending',
        title: 'Ending the round',
        items: ['The round ends when a player has no cards left. The last card does not have to be a discard.'],
      },
    ],
    pointsTitle: 'Points',
    points: 'The player who ends the round gets 0 points. All others get the value of the cards in their hand.',
    cards: [['2 to 10', '2 to 10'], ['J', '11'], ['Q', '12'], ['K', '13'], ['Ace', '21'], ['Joker (2 of clubs)', '21']],
    lingoTitle: 'Lingo',
    lingoHelp: 'These are not official rules, just our own names for things that happen in the game.',
    lingo: [
      {
        name: 'Lappu & Loppu',
        meaning: 'You place your cards and end the round before anyone else has placed theirs.',
      },
      {
        name: 'The illusion of choice',
        meaning: 'You take a card from the draw deck, and it is the same as the top card of the discard pile.',
      },
      {
        name: 'The ethical two of clubs',
        meaning:
          'You play the 2 of clubs as a 2 of clubs and not as a joker: in a set of twos, or in its own place in a straight flush of clubs.',
      },
    ],
  },
  fi: {
    goal: [
      `${MIN_PLAYERS}-${MAX_PLAYERS} pelaajaa pelaa ${TARGETS.length} kierrosta kahdella korttipakalla. Pelin voittaa se, jolla on vähiten pisteitä. Tasapelissä kaikki kärjessä olevat voittavat.`,
      'Jokaisella kierroksella on tavoite: korttisarjat, jotka on kerättävä ennen kuin voi pöydätä. Tavoitteet vaikeutuvat pelin edetessä.',
    ],
    targets: 'Tavoitteet',
    targetHeads: ['Kierros', 'Tavoite', 'Kortteja tarvitaan', 'Kortteja jaetaan'],
    targetsHelp: 'Kortit ovat esimerkkejä. Mitkä tahansa oikeanlaiset sarjat kelpaavat.',
    play: [
      {
        id: 'sets',
        title: 'Sarjat, ässät ja jokerit',
        items: [
          'Kolmoset on vähintään kolme samanarvoista korttia. Myös neljä tai viisi samanarvoista kelpaa.',
          'Värisuora on vähintään neljä peräkkäistä korttia samaa maata.',
          'Värisuorassa ässä on sekä pienin että suurin kortti, ja suora voi jatkua sen yli. Tämä koskee kaikenpituisia suoria. Esimerkiksi 3, 2, A, K kelpaa.',
          'Ristikakkonen on jokeri. Se voi korvata minkä tahansa kortin. Pöydässä olevasta sarjasta jokeria ei voi vaihtaa pois.',
        ],
      },
      {
        id: 'dealing',
        title: 'Jakaminen',
        items: [
          'Ensimmäinen jakaja arvotaan. Jokaisen kierroksen jälkeen jakovuoro siirtyy seuraavalle.',
          'Kierroksen aloittaa jakajasta seuraava pelaaja.',
        ],
      },
      {
        id: 'turn',
        title: 'Oma vuoro',
        steps: 3,
        items: [
          'Nosta yksi kortti nostopakasta tai poistopakasta.',
          'Pöytää kortteja, jos voit ja haluat.',
          'Laita yksi kortti poistopakkaan.',
          'Jos nostopakka loppuu, poistopakka sekoitetaan uudeksi nostopakaksi. Näin käy hyvin harvoin.',
        ],
      },
      {
        id: 'hai',
        title: '”Hai!”-huuto',
        items: [
          'Toisen pelaajan vuoron alussa, ennen kuin hän on nostanut korttia, voit huutaa ”(Shang)hai!” ja pyytää poistopakan päällimmäistä korttia.',
          'Vuorossa oleva pelaaja päättää: hänen on annettava kortti sinulle tai otettava se itse.',
          'Jos saat kortin, nostat myös sakkokortin nostopakasta.',
          'Jos useampi huutaa, ensimmäinen saa kortin. Jos on epäselvää, kuka ehti ensin, ratkaiskaa se kivi-paperi-saksilla.',
          'Jos huudettu kortti oli poistopakan viimeinen, nostopakasta käännetään uusi kortti.',
          'Jokaisella pelaajalla voi olla kolme onnistunutta huutoa kierroksella.',
          'Et voi huutaa enää sen jälkeen, kun olet pöydännyt.',
        ],
      },
      {
        id: 'placing',
        title: 'Pöytääminen',
        items: [
          'Voit pöydätä omalla vuorollasi, kun olet nostanut kortin.',
          'Ensin on pöydättävä koko kierroksen tavoite.',
          'Ylimääräisiä sarjoja ei voi pöydätä. Jos tavoite on 2 × kolmoset, et voi pöydätä kolmansia kolmosia. Sarjoissasi voi kuitenkin olla ylimääräisiä kortteja.',
          'Sen jälkeen voit lisätä kortteja kenen tahansa pelaajan sarjoihin.',
        ],
      },
      {
        id: 'lappu',
        title: 'Lappu',
        items: [
          'Kun sinulla on ensimmäisen kerran kierroksen aikana vain yksi kortti kädessä, sinun on sanottava ”Lappu”.',
          'Jos unohdat ja joku huomauttaa siitä, nostat kolme sakkokorttia nostopakasta.',
        ],
      },
      {
        id: 'ending',
        title: 'Kierroksen päättyminen',
        items: ['Kierros päättyy, kun joltakin pelaajalta loppuvat kortit. Viimeistä korttia ei tarvitse laittaa poistopakkaan.'],
      },
    ],
    pointsTitle: 'Pisteet',
    points: 'Kierroksen lopettaja saa 0 pistettä. Muut saavat käteen jääneiden korttien arvon.',
    cards: [['2-10', '2-10'], ['J', '11'], ['Q', '12'], ['K', '13'], ['Ässä', '21'], ['Jokeri (ristikakkonen)', '21']],
    lingoTitle: 'Omat termit',
    lingoHelp: 'Nämä eivät ole virallisia sääntöjä, vaan omia nimityksiämme pelin tapahtumille.',
    lingo: [
      {
        name: 'Lappu & Loppu',
        meaning: 'Pelaaja pöytää ja lopettaa kierroksen ennen kuin kukaan muu on pöydännyt.',
      },
      {
        name: 'Valinnan illuusio',
        meaning: 'Pelaaja nostaa nostopakasta kortin, joka on sama kuin poistopakan päällimmäinen kortti.',
      },
      {
        name: 'Eettinen ristikakkonen',
        meaning:
          'Pelaaja käyttää ristikakkosen ristikakkosena eikä jokerina: kakkosten joukossa tai omalla paikallaan ristien värisuorassa.',
      },
    ],
  },
}

const JOKER = '2♣'

/** A drawn card, for example "10♥". The joker has its own color, unless `plain` is true. */
function card(name: string, plain = false) {
  const suit = name.slice(-1)
  const color = '♥♦'.includes(suit) ? 'red' : ''
  // The last character asks for the plain symbol and not an emoji.
  return html`<span class="playing ${color} ${name === JOKER && !plain ? 'joker-card' : ''}"
    ><b>${name.slice(0, -1)}</b><span>${suit}\uFE0E</span></span
  >`
}

/** Sets of cards beside each other. A set is written as "7♥ 7♠ 7♦". */
const hand = (sets: string[], plain = false) =>
  html`<div class="hand">
    ${sets.map((set) => html`<span class="set" role="img" aria-label="${set}">${set.split(' ').map((name) => card(name, plain))}</span>`)}
  </div>`

const THREES = ['7♥ 7♠ 7♦', 'Q♣ Q♥ Q♠', '4♦ 4♠ 4♥']
const STRAIGHTS = ['5♥ 6♥ 7♥ 8♥', '9♠ 10♠ J♠ Q♠', '3♦ 4♦ 5♦ 6♦']

/** Example cards for a target such as "33S". */
export function exampleSets(target: string): string[] {
  const threes = [...THREES]
  const straights = [...STRAIGHTS]
  return [...target].map((set) => (set === '3' ? threes : straights).shift()!)
}

/** Examples for the rules of a section, in the order of its items. */
const examples: Partial<Record<SectionId, string[]>> = {
  sets: ['8♥ 8♣ 8♦ 8♠', '6♠ 7♠ 8♠ 9♠', '3♥ 2♥ A♥ K♥', `10♦ J♦ ${JOKER} K♦`],
}

/** One card for each row of the points. */
const POINT_CARDS = ['9♠', 'J♥', 'Q♠', 'K♦', 'A♠', JOKER]

/** Examples for the lingo. Here the 2 of clubs is not a joker. */
const LINGO_CARDS = [[], ['9♦', '9♦'], [`2♥ ${JOKER} 2♠`, `A♣ ${JOKER} 3♣ 4♣`]]

export function rulesPage(targetText: (round: number) => string) {
  const text = texts[language()]
  const panel = (id: string, title: string, body: unknown) =>
    html`<section class="panel" id="${id}">
      <header><h2>${title}</h2></header>
      <div class="body">${body}</div>
    </section>`
  const item = (section: Section, i: number) => {
    const example = examples[section.id]?.[i]
    return html`<li>${section.items[i]}${example ? hand([example]) : ''}</li>`
  }
  const section = (s: Section) => {
    const steps = s.steps ?? 0
    const items = s.items.map((_, i) => item(s, i))
    return html`${steps ? html`<ol class="steps-list">${items.slice(0, steps)}</ol>` : ''}
      <ul>${items.slice(steps)}</ul>`
  }
  const links: [id: string, title: string][] = [
    ['targets', text.targets],
    ...text.play.map((s): [string, string] => [s.id, s.title]),
    ['points', text.pointsTitle],
    ['lingo', text.lingoTitle],
  ]
  return html`<div class="rules">
    <div class="card intro">${text.goal.map((p) => html`<p>${p}</p>`)}</div>
    <div class="with-sections">
      <nav class="sections" aria-label="${t().sections}">
        ${links.map(([id, title]) => html`<a href="#${id}">${title}</a>`)}
      </nav>
      <div>
        ${panel(
          'targets',
          text.targets,
          html`<p>${text.targetsHelp}</p>
            <div class="scroll">
              <table class="targets">
                <thead>
                  <tr>${text.targetHeads.map((head) => html`<th scope="col">${head}</th>`)}</tr>
                </thead>
                <tbody>
                  ${TARGETS.map(
                    (target, i) =>
                      html`<tr>
                        <th scope="row">${i + 1} <small class="target">${target}</small></th>
                        <td>${targetText(i + 1)} ${hand(exampleSets(target))}</td>
                        <td>${cardsNeeded(target)}</td>
                        <td>${handSize(i + 1)}</td>
                      </tr>`,
                  )}
                </tbody>
              </table>
            </div>`,
        )}
        ${text.play.map((s) => panel(s.id, s.title, section(s)))}
        ${panel(
          'points',
          text.pointsTitle,
          html`<p>${text.points}</p>
            <dl class="card-points">
              ${text.cards.map(
                ([name, points], i) =>
                  html`<div>
                    <span aria-hidden="true">${card(POINT_CARDS[i]!)}</span>
                    <dt>${name}</dt>
                    <dd>${points}</dd>
                  </div>`,
              )}
            </dl>`,
        )}
        ${panel(
          'lingo',
          text.lingoTitle,
          html`<p>${text.lingoHelp}</p>
            ${text.lingo.map(
              ({ name, meaning }, i) =>
                html`<h3>${name}</h3>
                  <p>${meaning}</p>
                  ${LINGO_CARDS[i]!.length ? hand(LINGO_CARDS[i]!, true) : ''}`,
            )}`,
        )}
      </div>
    </div>
  </div>`
}
