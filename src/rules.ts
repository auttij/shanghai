import { html } from 'hono/html'
import { MAX_PLAYERS, MIN_PLAYERS, TARGETS } from './db.ts'
import type { Language } from './i18n.ts'
import { language } from './i18n.ts'

const cardsNeeded = (target: string) => [...target].reduce((sum, set) => sum + (set === '3' ? 3 : 4), 0)
/** 11 cards, but 13 in the last round. */
const handSize = (round: number) => (round === TARGETS.length ? 13 : 11)

type Section = { title: string; items: string[] }
type Text = {
  goal: string[]
  targets: string
  targetHeads: [string, string, string, string]
  play: Section[]
  pointsTitle: string
  points: string
  cardHeads: [string, string]
  cards: [string, string][]
  lappuLoppuTitle: string
  lappuLoppu: string
}

const texts: Record<Language, Text> = {
  en: {
    goal: [
      `${MIN_PLAYERS} to ${MAX_PLAYERS} players play ${TARGETS.length} rounds with two decks of cards. The player with the lowest total wins the game. If players tie, each of them wins.`,
      'Each round has a target: sets of cards that you must collect before you can place cards on the table. The targets get harder as the game goes on.',
    ],
    targets: 'Targets',
    targetHeads: ['Round', 'Target', 'Cards needed', 'Cards dealt'],
    play: [
      {
        title: 'Sets, aces and jokers',
        items: [
          'Three of a kind is at least three cards of the same rank. Four or five of a kind is also fine.',
          'A straight flush is at least four cards in a row in the same suit.',
          'In a straight flush, an ace is both low and high, and the straight can continue past it. This applies to straights of any length. For example, 3, 2, A, K is valid.',
          'The 2 of clubs is the joker. It can replace any card. You cannot swap it out of a set on the table.',
        ],
      },
      {
        title: 'Dealing',
        items: [
          'The first dealer is random. After each round, the next player becomes the dealer.',
          'The player after the dealer starts the round.',
        ],
      },
      {
        title: 'Your turn',
        items: [
          'Take one card from the draw deck or the discard pile.',
          'If you can and want to, place cards.',
          'Discard one card.',
          'If the draw deck runs out, shuffle the discard pile and use it as the new draw deck. This is very rare.',
        ],
      },
      {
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
        title: 'Placing cards',
        items: [
          'You can place cards during your turn, after you have taken a card.',
          'First, you must place the whole target of the round.',
          'You cannot place extra sets. If the target is 2 × three of a kind, you cannot place a third one. Your sets can have extra cards.',
          'After that, you can add cards to the sets of any player.',
        ],
      },
      {
        title: 'Lappu',
        items: [
          'The first time in a round that you have only one card left in your hand, you must say “Lappu”.',
          'If you forget and somebody points it out, you take three penalty cards from the draw deck.',
        ],
      },
      {
        title: 'Ending the round',
        items: ['The round ends when a player has no cards left. The last card does not have to be a discard.'],
      },
    ],
    pointsTitle: 'Points',
    points: 'The player who ends the round gets 0 points. All others get the value of the cards in their hand.',
    cardHeads: ['Card', 'Points'],
    cards: [['2 to 10', '2 to 10'], ['J', '11'], ['Q', '12'], ['K', '13'], ['Ace', '21'], ['Joker (2 of clubs)', '21']],
    lappuLoppuTitle: '“Lappu & Loppu”',
    lappuLoppu:
      'Not an official rule, just our name for it: you place your cards and end the round before anyone else has placed theirs.',
  },
  fi: {
    goal: [
      `${MIN_PLAYERS}-${MAX_PLAYERS} pelaajaa pelaa ${TARGETS.length} kierrosta kahdella korttipakalla. Pelin voittaa se, jolla on vähiten pisteitä. Tasapelissä kaikki kärjessä olevat voittavat.`,
      'Jokaisella kierroksella on tavoite: korttisarjat, jotka on kerättävä ennen kuin voi pöydätä. Tavoitteet vaikeutuvat pelin edetessä.',
    ],
    targets: 'Tavoitteet',
    targetHeads: ['Kierros', 'Tavoite', 'Kortteja tarvitaan', 'Kortteja jaetaan'],
    play: [
      {
        title: 'Sarjat, ässät ja jokerit',
        items: [
          'Kolmoset on vähintään kolme samanarvoista korttia. Myös neljä tai viisi samanarvoista kelpaa.',
          'Värisuora on vähintään neljä peräkkäistä korttia samaa maata.',
          'Värisuorassa ässä on sekä pienin että suurin kortti, ja suora voi jatkua sen yli. Tämä koskee kaikenpituisia suoria. Esimerkiksi 3, 2, A, K kelpaa.',
          'Ristikakkonen on jokeri. Se voi korvata minkä tahansa kortin. Pöydässä olevasta sarjasta jokeria ei voi vaihtaa pois.',
        ],
      },
      {
        title: 'Jakaminen',
        items: [
          'Ensimmäinen jakaja arvotaan. Jokaisen kierroksen jälkeen jakovuoro siirtyy seuraavalle.',
          'Kierroksen aloittaa jakajasta seuraava pelaaja.',
        ],
      },
      {
        title: 'Oma vuoro',
        items: [
          'Nosta yksi kortti nostopakasta tai poistopakasta.',
          'Pöytää kortteja, jos voit ja haluat.',
          'Laita yksi kortti poistopakkaan.',
          'Jos nostopakka loppuu, poistopakka sekoitetaan uudeksi nostopakaksi. Näin käy hyvin harvoin.',
        ],
      },
      {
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
        title: 'Pöytääminen',
        items: [
          'Voit pöydätä omalla vuorollasi, kun olet nostanut kortin.',
          'Ensin on pöydättävä koko kierroksen tavoite.',
          'Ylimääräisiä sarjoja ei voi pöydätä. Jos tavoite on 2 × kolmoset, et voi pöydätä kolmansia kolmosia. Sarjoissasi voi kuitenkin olla ylimääräisiä kortteja.',
          'Sen jälkeen voit lisätä kortteja kenen tahansa pelaajan sarjoihin.',
        ],
      },
      {
        title: 'Lappu',
        items: [
          'Kun sinulla on ensimmäisen kerran kierroksen aikana vain yksi kortti kädessä, sinun on sanottava ”Lappu”.',
          'Jos unohdat ja joku huomauttaa siitä, nostat kolme sakkokorttia nostopakasta.',
        ],
      },
      {
        title: 'Kierroksen päättyminen',
        items: ['Kierros päättyy, kun joltakin pelaajalta loppuvat kortit. Viimeistä korttia ei tarvitse laittaa poistopakkaan.'],
      },
    ],
    pointsTitle: 'Pisteet',
    points: 'Kierroksen lopettaja saa 0 pistettä. Muut saavat käteen jääneiden korttien arvon.',
    cardHeads: ['Kortti', 'Pisteet'],
    cards: [['2-10', '2-10'], ['J', '11'], ['Q', '12'], ['K', '13'], ['Ässä', '21'], ['Jokeri (ristikakkonen)', '21']],
    lappuLoppuTitle: '”Lappu & Loppu”',
    lappuLoppu:
      'Ei virallinen sääntö, vaan meidän oma nimityksemme: pelaaja pöytää ja lopettaa kierroksen ennen kuin kukaan muu on pöydännyt.',
  },
}

export function rulesPage(targetText: (round: number) => string) {
  const text = texts[language()]
  return html`<div class="rules">
    ${text.goal.map((p) => html`<p>${p}</p>`)}
    <h2>${text.targets}</h2>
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
                <td>${targetText(i + 1)}</td>
                <td>${cardsNeeded(target)}</td>
                <td>${handSize(i + 1)}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
    ${text.play.map(
      ({ title, items }) =>
        html`<h2>${title}</h2>
          <ul>
            ${items.map((item) => html`<li>${item}</li>`)}
          </ul>`,
    )}
    <h2>${text.pointsTitle}</h2>
    <p>${text.points}</p>
    <div class="scroll narrow">
      <table>
        <thead>
          <tr>${text.cardHeads.map((head) => html`<th scope="col">${head}</th>`)}</tr>
        </thead>
        <tbody>
          ${text.cards.map(([card, points]) => html`<tr><th scope="row">${card}</th><td>${points}</td></tr>`)}
        </tbody>
      </table>
    </div>
    <h2>${text.lappuLoppuTitle}</h2>
    <p>${text.lappuLoppu}</p>
  </div>`
}
