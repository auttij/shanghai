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
