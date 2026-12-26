// Tooltip and crosshair for the rating chart. The page works without this file.
for (const figure of document.querySelectorAll('[data-chart]')) {
  const { left, right, games } = JSON.parse(figure.dataset.chart)
  const svg = figure.querySelector('svg')
  const cross = figure.querySelector('.cross')
  const tip = figure.querySelector('.tip')
  const plot = figure.querySelector('.plot')
  let current = games.length - 1

  // On a phone, show the newest games first.
  const scroller = figure.querySelector('.scroll')
  scroller.scrollLeft = scroller.scrollWidth

  const add = (parent, tag, className, text = '') => {
    const element = document.createElement(tag)
    element.className = className
    element.textContent = text
    parent.append(element)
    return element
  }

  function show(index) {
    current = Math.max(0, Math.min(games.length - 1, index))
    const { game, rows } = games[current]
    const share = left + ((current + 1) / games.length) * (right - left)
    const at = share * svg.viewBox.baseVal.width
    cross.setAttribute('x1', at)
    cross.setAttribute('x2', at)
    cross.setAttribute('visibility', 'visible')

    tip.replaceChildren()
    add(tip, 'div', 'tip-title', `Game ${game}`)
    for (const row of rows) {
      const line = add(tip, 'div', 'tip-row')
      add(line, 'span', `key s${row.slot}`)
      add(line, 'strong', '', row.rating)
      add(line, 'span', '', row.name)
      const change = row.change === null ? 'did not play' : (row.change > 0 ? '+' : '') + row.change
      add(line, 'small', '', change)
    }
    tip.hidden = false
    const x = share * plot.clientWidth
    // Keep the tooltip inside the part of the chart that is scrolled into view.
    const start = scroller.scrollLeft + 4
    const end = scroller.scrollLeft + scroller.clientWidth - tip.offsetWidth - 4
    const side = x + 12 <= end ? x + 12 : x - tip.offsetWidth - 12
    tip.style.left = `${Math.max(start, Math.min(end, side))}px`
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
