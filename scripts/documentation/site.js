const menu = document.querySelector('.menu')
const languages = document.querySelector('.lang')
const mobile = window.matchMedia('(max-width: 48rem)')
const search = document.querySelector('.search')
const input = search.querySelector('input')
const results = document.getElementById('results')
const pages = document.getElementById('pages')

function fitMenu() {
  menu.open = !mobile.matches
}
fitMenu()
mobile.addEventListener('change', fitMenu)
document.addEventListener('click', event => {
  if (!languages.contains(event.target)) languages.open = false
})
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  if (languages.open) {
    languages.open = false
    languages.querySelector('summary').focus()
  } else if (mobile.matches && menu.open && !input.value) {
    menu.open = false
    menu.querySelector('summary').focus()
  }
})

// Match only the public documentation index. Search terms stay in this tab.
const normalize = text => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replaceAll('ı', 'i')
function filterPages(entries) {
  const words = normalize(input.value).trim().split(/\s+/).filter(Boolean)
  pages.hidden = words.length > 0
  results.hidden = !pages.hidden
  results.replaceChildren()
  if (!words.length) return
  const matches = entries.filter(entry => words.every(word => entry.text.includes(word)))
  matches.sort((a, b) => Number(b.title.includes(words[0])) - Number(a.title.includes(words[0])))
  for (const page of matches) {
    const link = document.createElement('a')
    link.href = new URL(page.url).pathname
    link.textContent = page.name
    link.dir = 'auto'
    results.append(link)
  }
  if (!matches.length) results.textContent = results.dataset.empty
}
fetch('/docs/search.json').then(response => response.json()).then(data => {
  const entries = data.map(({ name, url, body }) => ({ title: normalize(name), text: normalize(name + ' ' + body), name, url }))
  search.hidden = false
  input.addEventListener('input', () => filterPages(entries))
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') results.querySelector('a')?.click()
  })
  filterPages(entries)
}).catch(() => { search.hidden = true })
