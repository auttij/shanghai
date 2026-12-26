// Tooltips for the charts. The pages work without this file.
const add = (parent, tag, className, text = '') => {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  parent.append(element)
  return element
}

/** Puts the tooltip beside x, inside the part of the chart that is scrolled into view. */
function placeTip(tip, scroller, x) {
  const start = scroller.scrollLeft + 4
  const end = scroller.scrollLeft + scroller.clientWidth - tip.offsetWidth - 4
  const side = x + 12 <= end ? x + 12 : x - tip.offsetWidth - 12
  tip.style.left = `${Math.max(start, Math.min(end, side))}px`
}

// Rating chart
for (const figure of document.querySelectorAll('[data-chart]')) {
  const { left, right, games, text } = JSON.parse(figure.dataset.chart)
  const svg = figure.querySelector('svg')
  const cross = figure.querySelector('.cross')
  const tip = figure.querySelector('.tip')
  const plot = figure.querySelector('.plot')
  let current = games.length - 1

  // On a phone, show the newest games first.
  const scroller = figure.querySelector('.scroll')
  scroller.scrollLeft = scroller.scrollWidth

  function show(index) {
    current = Math.max(0, Math.min(games.length - 1, index))
    const { game, rows } = games[current]
    const share = left + ((current + 1) / games.length) * (right - left)
    const at = share * svg.viewBox.baseVal.width
    cross.setAttribute('x1', at)
    cross.setAttribute('x2', at)
    cross.setAttribute('visibility', 'visible')

    tip.replaceChildren()
    add(tip, 'div', 'tip-title', `${text.game} ${game}`)
    for (const row of rows) {
      const line = add(tip, 'div', 'tip-row')
      add(line, 'span', `key s${row.slot}`)
      add(line, 'strong', '', row.rating)
      add(line, 'span', '', row.name)
      const change = row.change === null ? text.missed : (row.change > 0 ? '+' : '') + row.change
      add(line, 'small', '', change)
    }
    tip.hidden = false
    placeTip(tip, scroller, share * plot.clientWidth)
  }

  function hide() {
    tip.hidden = true
    cross.setAttribute('visibility', 'hidden')
  }

  const move = (event) => {
    const box = svg.getBoundingClientRect()
    const share = (event.clientX - box.left) / box.width
    show(Math.round(((share - left) / (right - left)) * games.length) - 1)
  }
  svg.addEventListener('pointermove', move)
  svg.addEventListener('pointerdown', move)
  svg.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') hide()
  })
  svg.addEventListener('blur', hide)
  svg.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (event.key === 'Escape') hide()
    if (!step) return
    event.preventDefault()
    show(tip.hidden ? current : current + step)
  })
}

// Score dots: the nearest dot is selected, because the dots are small. A click opens the game.
for (const figure of document.querySelectorAll('[data-dots]')) {
  const svg = figure.querySelector('svg')
  const tip = figure.querySelector('.tip')
  const scroller = figure.querySelector('.scroll')
  const dots = [...figure.querySelectorAll('[data-tip]')].map((element) => ({
    element,
    x: element.cx.baseVal.value,
    y: element.cy.baseVal.value,
  }))
  let active = null

  function select(dot) {
    active?.element.classList.remove('active')
    active = dot
    svg.classList.toggle('pointing', Boolean(dot))
    tip.hidden = !dot
    if (!dot) return
    dot.element.classList.add('active')
    const [points, name, game] = dot.element.dataset.tip.split('|')
    tip.replaceChildren()
    const line = add(tip, 'div', '')
    add(line, 'strong', '', points)
    line.append(` ${name} `)
    add(line, 'small', '', `${figure.dataset.dots.toLowerCase()} ${game}`)
    placeTip(tip, scroller, (dot.x / svg.viewBox.baseVal.width) * svg.clientWidth)
  }

  const nearest = (event) => {
    const box = svg.getBoundingClientRect()
    const scale = svg.viewBox.baseVal.width / box.width
    const distance = (dot) =>
      Math.hypot(dot.x - (event.clientX - box.left) * scale, dot.y - (event.clientY - box.top) * scale)
    const best = dots.reduce((a, b) => (distance(b) < distance(a) ? b : a))
    return distance(best) <= 24 * scale ? best : null
  }
  svg.addEventListener('pointermove', (event) => select(nearest(event)))
  svg.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') select(null)
  })
  // On a touch screen, the first tap shows the score and a second tap on the same dot opens the game.
  let before = null
  svg.addEventListener('pointerdown', (event) => {
    before = event.pointerType === 'mouse' ? nearest(event) : active
    select(nearest(event))
  })
  svg.addEventListener('click', () => {
    if (active && active === before) location.href = `/games/${active.element.dataset.tip.split('|')[2]}`
  })
}

// Charts of the Records page: each part of a chart has its own text.
for (const figure of document.querySelectorAll('[data-tips]')) {
  const plot = figure.querySelector('.plot')
  const tip = figure.querySelector('.tip')
  if (!tip) continue
  const show = (event) => {
    const part = event.target.closest('[data-tip]')
    tip.hidden = !part
    if (!part) return
    tip.textContent = part.dataset.tip
    const box = part.getBoundingClientRect()
    const area = plot.getBoundingClientRect()
    placeTip(tip, plot, box.left + box.width / 2 - area.left)
    // Beside a low part, the tooltip follows it. In a column, it stays at the top.
    tip.style.top = `${box.height < area.height / 2 ? Math.max(0, box.top - area.top - tip.offsetHeight - 6) : 0}px`
  }
  plot.addEventListener('pointermove', show)
  plot.addEventListener('pointerdown', show)
  plot.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') tip.hidden = true
  })
}

// Page of a game: a row shows the totals after its round, in the row of totals and in the chart.
for (const table of document.querySelectorAll('[data-totals]')) {
  const sums = table.querySelector('.sums')
  const cells = [...sums.cells]
  const final = cells.map((cell) => ({ text: cell.textContent, winner: cell.classList.contains('winner') }))
  const lines = document.querySelectorAll('.cross[data-round]')
  let current = null

  const show = (row) => {
    if (row === current) return
    current?.classList.remove('chosen')
    current = row
    current?.classList.add('chosen')
    sums.classList.toggle('partial', Boolean(row))
    const totals = row && JSON.parse(row.dataset.sums)
    const lowest = row && Math.min(...totals.filter((total) => total !== null))
    cells.forEach((cell, i) => {
      cell.textContent = !row ? final[i].text : i === 0 ? row.dataset.label : (totals[i - 1] ?? '-')
      if (i) cell.classList.toggle('winner', row ? totals[i - 1] === lowest : final[i].winner)
    })
    for (const line of lines) line.setAttribute('visibility', line.dataset.round === row?.dataset.round ? 'visible' : 'hidden')
  }
  const choose = (event) => show(event.target.closest('tr[data-round]'))
  table.addEventListener('pointerover', choose)
  table.addEventListener('focusin', choose)
  table.addEventListener('focusout', () => show(null))
  table.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') show(null)
  })
  // On a touch screen, a tap outside the table shows the final totals again.
  document.addEventListener('pointerdown', (event) => {
    if (!table.contains(event.target)) show(null)
  })
  const hint = document.querySelector('.hint')
  if (hint) hint.hidden = false
}
