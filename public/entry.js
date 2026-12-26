// Score entry: suggests "Placed" from the points, until the user changes the box.
// Without this file, the boxes stay hidden and the site estimates instead.
for (const form of document.querySelectorAll('[data-placed-limit]')) {
  const limit = Number(form.dataset.placedLimit)
  form.classList.add('ready')
  form.elements.marked.value = '1'

  for (const row of form.querySelectorAll('.score')) {
    const points = row.querySelector('input[inputmode]')
    const box = row.querySelector('input[type=checkbox]')
    let chosen = box.dataset.chosen === 'true'

    const suggest = () => {
      const value = points.value.trim()
      const winner = /^0+$/.test(value)
      // The round winner has always placed their cards.
      box.disabled = value === '' || winner
      if (winner) box.checked = true
      else if (value === '') box.checked = false
      else if (!chosen) box.checked = Number(value) <= limit
    }
    points.addEventListener('input', suggest)
    box.addEventListener('change', () => (chosen = true))
    suggest()
  }
}

// Score entry: the jokers of a round are known for all players or for none.
for (const form of document.querySelectorAll('[data-placed-limit]')) {
  const groups = [...form.querySelectorAll('.jokers')]
  form.addEventListener('change', (event) => {
    const own = event.target.closest('.jokers')
    if (!own) return
    for (const group of groups) {
      const chosen = group.querySelector('input:checked')?.value ?? ''
      if (group === own || (event.target.value !== '' && chosen !== '')) continue
      group.querySelector(`input[value="${event.target.value === '' ? '' : '0'}"]`).checked = true
    }
  })
}

// New game: a player who has a seat is not in the other lists, and the optional seats
// appear when the seats before them are filled. Without this file, all seats are shown.
for (const form of document.querySelectorAll('[data-min-seats]')) {
  const min = Number(form.dataset.minSeats)
  const seats = [...form.querySelectorAll('.seats li')].map((row) => {
    const select = row.querySelector('select')
    return { row, select, input: row.querySelector('input'), options: [...select.options] }
  })
  const filled = (seat) => Boolean(seat.select.value || seat.input.value.trim())

  const update = () => {
    const taken = new Set(seats.map((seat) => seat.select.value).filter(Boolean))
    seats.forEach((seat, i) => {
      // Options are removed, because Safari does not hide them.
      const { value } = seat.select
      seat.select.replaceChildren(...seat.options.filter((o) => o.value === value || !taken.has(o.value)))
      seat.select.value = value
      seat.input.hidden = Boolean(value)
      seat.input.required = i < min && !value
      seat.row.hidden = i >= min && !filled(seat) && !seats.slice(0, i).every(filled)
    })
  }
  form.addEventListener('input', update)
  // The browser can restore old choices after the page has loaded.
  addEventListener('pageshow', update)
  update()
}
