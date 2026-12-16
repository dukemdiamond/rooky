/* Shared by the home page and the sign-in pages: the theme switch, grades, the board, the rook mascot. */

export const $ = (s, el = document) => el.querySelector(s)
export const $$ = (s, el = document) => [...el.querySelectorAll(s)]
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/* ---- theme: system, light or dark, saved under the page's data-theme-key ---- */
export function startTheme() {
  const key = document.documentElement.dataset.themeKey || 'rooky-theme'
  const set = (t) => {
    document.documentElement.dataset.theme = t
    localStorage.setItem(key, t)
    for (const b of $$('[data-set-theme]')) b.setAttribute('aria-checked', String(b.dataset.setTheme === t))
  }
  for (const b of $$('[data-set-theme]')) b.addEventListener('click', () => set(b.dataset.setTheme))
  set(document.documentElement.dataset.theme || 'system')
}

/* ---- chess helpers ---- */
export const GRADES = [
  ['brilliant', '!!', 'Brilliant'],
  ['great', '!', 'Great'],
  ['best', '★', 'Best'],
  ['excellent', '✓', 'Excellent'],
  ['good', '✓', 'Good'],
  ['book', '≡', 'Book'],
  ['inaccuracy', '?!', 'Inaccuracy'],
  ['mistake', '?', 'Mistake'],
  ['miss', '×', 'Miss'],
  ['blunder', '??', 'Blunder']
]
export const LABEL = Object.fromEntries(GRADES.map(([k, s, l]) => [k, { s, l }]))
export const COLOR = {
  brilliant: '#1baca6', great: '#5c8bb0', best: '#81b64c', excellent: '#81b64c', good: '#95b776',
  book: '#a88865', inaccuracy: '#f7c631', mistake: '#e58f2a', miss: '#ee6b55', blunder: '#ca3431'
}
export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder'])
export const SHOW_BETTER = new Set(['good', 'excellent', 'inaccuracy', 'mistake', 'miss', 'blunder'])
export const badge = (grade) => `<i class="g g-${grade}">${LABEL[grade].s}</i>`


export function winWhite(score) {
  if ('mate' in score) return score.mate > 0 ? 100 : score.mate < 0 ? 0 : 50
  const cp = Math.max(-1000, Math.min(1000, score.cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

export function fmt(score) {
  if ('mate' in score) return score.mate === 0 ? '#' : `M${Math.abs(score.mate)}`
  const v = score.cp / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`
}

export function placement(fen) {
  const out = []
  for (const row of fen.split(' ')[0].split('/')) {
    const r = []
    for (const ch of row) {
      if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) r.push(null)
      else r.push(ch)
    }
    out.push(r)
  }
  return out
}

export const sqIndex = (name) => (8 - +name[1]) * 8 + 'abcdefgh'.indexOf(name[0])

export const PIECES = new URL('../assets/pieces/', import.meta.url).href
export const pieceSrc = (p) => `${PIECES}${p === p.toUpperCase() ? 'l' : 'd'}${p.toLowerCase()}.svg`
// a piece or badge sits on square i by moving its 1/8-size box i%8 widths right and i/8 heights down
export const place = (node, i) => (node.style.transform = `translate(${(i % 8) * 100}%, ${Math.floor(i / 8) * 100}%)`)
export const fileDist = (a, b) => Math.abs((a % 8) - (b % 8)) + Math.abs(Math.floor(a / 8) - Math.floor(b / 8))

/**
 * Builds 64 squares inside `el`, with the pieces on a layer above them. Returns a
 * function that shows a position. Pieces are kept between positions, so a move
 * slides the piece that moved (and the rook, when castling) instead of redrawing
 * the board, and a captured piece fades out under the piece that takes it.
 */
export function makeBoard(el, { coords = true } = {}) {
  const squares = []
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = document.createElement('div')
      sq.className = `sq${(r + f) % 2 ? ' dark' : ''}`
      if (coords && r === 7) sq.insertAdjacentHTML('beforeend', `<span class="coord file">${'abcdefgh'[f]}</span>`)
      if (coords && f === 0) sq.insertAdjacentHTML('beforeend', `<span class="coord rank">${8 - r}</span>`)
      el.append(sq)
      squares.push(sq)
    }
  }
  const layer = document.createElement('div')
  layer.className = 'pieces'
  const mark = document.createElement('div')
  mark.className = 'bmark'
  layer.append(mark)
  el.append(layer)

  let on = new Array(64).fill(null) // { el, p } per square
  let lit = []
  let instantFrame = 0

  const newPiece = (p, i) => {
    const img = document.createElement('img')
    img.src = pieceSrc(p)
    img.alt = ''
    img.draggable = false
    place(img, i)
    layer.insertBefore(img, mark)
    return { el: img, p }
  }

  return (fen, uci, grade, { animate = !reduceMotion } = {}) => {
    const grid = placement(fen).flat()
    const next = new Array(64).fill(null)
    let gone = []
    for (let i = 0; i < 64; i++) {
      const cur = on[i]
      if (!cur) continue
      if (cur.p === grid[i]) next[i] = cur
      else gone.push({ ...cur, i })
    }

    // no transitions for a jump: set it on the layer now, take it off two frames later
    cancelAnimationFrame(instantFrame)
    layer.classList.toggle('instant', !animate)
    if (!animate) instantFrame = requestAnimationFrame(() => (instantFrame = requestAnimationFrame(() => layer.classList.remove('instant'))))

    const from = uci ? sqIndex(uci.slice(0, 2)) : -1
    const to = uci ? sqIndex(uci.slice(2, 4)) : -1
    const need = []
    for (let i = 0; i < 64; i++) if (grid[i] && !next[i]) need.push(i)
    need.sort((a, b) => (b === to) - (a === to)) // the move itself first

    for (const i of need) {
      // the piece that moved comes from `from`, even if it promoted; any other
      // piece comes from the nearest square that lost a piece of its kind
      let k = i === to ? gone.findIndex((g) => g.i === from) : -1
      if (k < 0) {
        let best = Infinity
        gone.forEach((g, n) => {
          if (g.p === grid[i] && fileDist(g.i, i) < best) {
            best = fileDist(g.i, i)
            k = n
          }
        })
      }
      if (k >= 0) {
        const g = gone.splice(k, 1)[0]
        if (g.p !== grid[i]) g.el.src = pieceSrc(grid[i])
        g.el.style.zIndex = '2'
        place(g.el, i)
        next[i] = { el: g.el, p: grid[i] }
      } else {
        next[i] = newPiece(grid[i], i)
        if (animate) next[i].el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' })
      }
    }
    for (let i = 0; i < 64; i++) if (next[i] && !need.includes(i)) next[i].el.style.zIndex = ''

    // what's left was captured (or isn't in this position): fade it out where it stands
    for (const g of gone) {
      g.el.style.zIndex = '1'
      if (animate) {
        g.el.classList.add('out')
        setTimeout(() => g.el.remove(), 320)
      } else g.el.remove()
    }
    on = next

    for (const sq of lit) sq.classList.remove('hi')
    lit = []
    mark.textContent = ''
    if (!uci) return
    lit = [squares[from], squares[to]]
    for (const sq of lit) sq.classList.add('hi')
    if (!grade) return
    place(mark, to)
    mark.innerHTML = badge(grade)
    // the badge lands as the piece arrives
    if (animate) {
      mark.firstChild.animate(
        [
          { opacity: 0, transform: 'scale(0.3)' },
          { opacity: 1, transform: 'scale(1)' }
        ],
        { duration: 260, delay: 170, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)', fill: 'backwards' }
      )
    }
  }
}

/** Runs `step` again and again while `el` is on screen. */
export function whileVisible(el, step) {
  let on = false
  let running = false
  new IntersectionObserver(([e]) => {
    on = e.isIntersecting
    if (on && !running) loop()
  }).observe(el)
  async function loop() {
    running = true
    while (on) await step()
    running = false
  }
}

/* ---- the rook mascot: one body, faces swapped in from <symbol>s in index.html ---- */
export const FACE_FOR = {
  brilliant: 'happy', great: 'happy', best: 'happy',
  excellent: 'idle', good: 'idle', book: 'idle',
  inaccuracy: 'worry', mistake: 'worry', miss: 'shock', blunder: 'shock'
}
export function mascot(svg) {
  const face = $('.face', svg)
  const host = svg.parentElement.closest('[data-face]') // CSS hangs extras (a "??", a "z") off this
  let now = face.getAttribute('href').slice(6)
  return {
    get face() { return now },
    set(name) {
      if (name === now) return false
      now = name
      face.setAttribute('href', `#face-${name}`)
      if (host) host.dataset.face = name
      return true
    },
    hop(px = 10) {
      if (reduceMotion) return
      svg.animate(
        [{ transform: 'none' }, { transform: `translateY(${-px}px)`, offset: 0.4 }, { transform: 'none' }],
        { duration: 420, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' }
      )
    }
  }
}

// fades new content in, from a few px below; compositor-only (opacity and transform)
export const settle = (el, dy = 4, ms = 260) =>
  !reduceMotion &&
  el.animate([{ opacity: 0.25, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'none' }], { duration: ms, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' })
