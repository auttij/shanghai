// Marks the section that is on the screen in the list of sections. The page works without this file.
const links = new Map(
  [...document.querySelectorAll('.sections a')].map((link) => [link.hash.slice(1), link]),
)
if (links.size) {
  const sections = [...links.keys()].map((id) => document.getElementById(id))
  const mark = () => {
    // The current section is the last one that starts above the upper third of the window.
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2
    const started = sections.filter((s) => s.getBoundingClientRect().top <= innerHeight / 3)
    const current = atEnd ? sections.at(-1) : started.at(-1)
    for (const [id, link] of links) {
      if (id === current?.id) link.setAttribute('aria-current', 'true')
      else link.removeAttribute('aria-current')
    }
  }
  addEventListener('scroll', mark, { passive: true })
  addEventListener('resize', mark)
  mark()
}
