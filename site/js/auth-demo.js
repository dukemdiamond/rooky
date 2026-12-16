/* The right side of the sign-in pages: Rooky following the end of Nakamura vs Carlsen.
   It grades the moves up to the blunder, answers why the blunder lost, then reviews the game.
   The game, grades and answer are the same ones the home page uses (game.js and the hero film). */

import { GAME } from './game.js'
import { $, $$, reduceMotion, wait, LABEL, COLOR, BAD, SHOW_BETTER, badge, winWhite, fmt, makeBoard, whileVisible, mascot, settle } from './kit.js'

const moves = GAME.moves
const BLUNDER = moves.findIndex((m) => m.grade === 'blunder') // 34...Kg8
const FROM = BLUNDER - 7
const Q = `Why was ${moves[BLUNDER].san} a blunder?`
const A =
  'It let the rook check on e8. After 35.Re8+ Kh7 36.Qa8, White threatens Rh8 mate, and Black has no good defense. 34...Qd1 was the only move that kept the game level.'

const moveName = (i) => `${Math.floor(i / 2) + 1}${moves[i].color === 'w' ? '.' : '...'}${moves[i].san}`
const numbered = (from, sans) =>
  sans
    .map((san, k) => {
      const ply = from + k
      const n = Math.floor(ply / 2) + 1
      return ply % 2 === 0 ? `${n}.${san}` : k === 0 ? `${n}...${san}` : san
    })
    .join(' ')
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const clockAt = (color, i) => {
  for (let k = i; k >= 0; k--) if (moves[k].color === color) return moves[k].clk
  return 180
}

const STAGE = `
  <div class="a-demo-in" aria-hidden="true">
    <div class="a-stage">
      <div class="peek a-peek" data-pose="peek" data-face="idle">
        <i class="g g-blunder peek-bad">??</i>
        <span class="peek-z">z</span>
        <svg class="mascot" viewBox="0 0 103 144"><use href="#rook-body" /><use class="face" href="#face-idle" /></svg>
      </div>

      <div class="a-win">
        <div class="a-win-top"><i></i><i></i><i></i></div>
        <div class="a-win-body">
          <div class="a-player"><span class="a-ava"></span><span>${GAME.black.name} <small>${GAME.black.rating}</small></span><span class="a-clock" data-c="b"></span></div>
          <div class="a-boardrow">
            <div class="a-eval"><div class="a-eval-fill"></div></div>
            <div class="board"></div>
            <div class="a-end"><b>${GAME.result}</b><span>${GAME.end}</span></div>
          </div>
          <div class="a-player"><span class="a-ava w"></span><span>${GAME.white.name} <small>${GAME.white.rating}</small></span><span class="a-clock" data-c="w"></span></div>
        </div>
      </div>

      <div class="a-bar">
        <div class="a-ask"><span class="a-q"></span><span class="a-ph">Ask about the current move</span><i class="a-caret"></i><kbd class="a-enter">↵</kbd></div>
        <div class="a-row">
          <svg class="rook" viewBox="0 0 103 144"><use href="#rook-cut" /></svg>
          <span class="a-dot"></span><span>Watching</span>
          <span class="a-move"><span class="side"></span><b class="a-san"></b><span class="a-g"></span></span>
          <span class="a-gap"></span>
          <span class="a-mode">All</span>
          <span class="a-why">Why <kbd>⌘</kbd><kbd>↵</kbd></span>
        </div>
      </div>

      <div class="a-card">
        <div class="a-card-head"><span class="a-head">Move review</span><small>M</small></div>
        <div class="a-card-body">
          <div class="a-pane" data-pane="move">
            <div class="a-mtop"><span class="side"></span><b class="a-mname"></b><span class="a-ev"></span></div>
            <div class="a-grade"></div>
            <p class="a-better"></p>
            <p class="a-line"></p>
            <p class="a-text"></p>
          </div>
          <div class="a-pane" data-pane="chat" aria-hidden="true">
            <div class="a-mtop"><span class="side opp">Opponent</span><b>${moveName(BLUNDER)}</b>${badge('blunder')}</div>
            <p class="a-you">${Q}</p>
            <p class="a-think">Thinking…</p>
            <p class="a-ans"></p>
          </div>
          <div class="a-pane" data-pane="review" aria-hidden="true">
            <div class="a-acc"><span><b>${GAME.acc.w.toFixed(1)}</b>Your accuracy</span><span><b>${GAME.acc.b.toFixed(1)}</b>Opponent</span></div>
            <svg class="a-graph" viewBox="0 0 100 30" preserveAspectRatio="none">
              <defs><clipPath id="a-graph-clip"><rect class="a-graph-reveal" x="0" y="0" width="100" height="30" /></clipPath></defs>
              <path class="a-area" clip-path="url(#a-graph-clip)" />
              <path class="a-mid" d="M0 15H100" />
            </svg>
            <ul class="a-counts"></ul>
          </div>
        </div>
      </div>
    </div>

    <ol class="a-steps">
      <li><i><s></s></i><b>Grades each move</b></li>
      <li><i><s></s></i><b>Answers why</b></li>
      <li><i><s></s></i><b>Reviews the game</b></li>
    </ol>
  </div>`

export function startDemo(host) {
  host.innerHTML = STAGE
  const one = (sel) => $(sel, host)
  const paint = makeBoard(one('.board'))
  const bar = one('.a-bar')
  const peek = one('.a-peek')
  const rook = mascot(one('.mascot'))
  const pose = (p) => (peek.dataset.pose = p)
  const panes = Object.fromEntries($$('[data-pane]', host).map((el) => [el.dataset.pane, el]))
  const steps = $$('.a-steps li', host)
  const clocks = { w: one('.a-clock[data-c="w"]'), b: one('.a-clock[data-c="b"]') }

  // the review pane: White's chances after every move, and White's grades
  const points = [GAME.start, ...moves.map((m) => m.eval)].map((s, k, all) => [(k / (all.length - 1)) * 100, 30 - (winWhite(s) / 100) * 30])
  one('.a-area').setAttribute('d', `M0 30L${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}L100 30Z`)
  const order = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']
  const counts = {}
  for (const m of moves) if (m.color === 'w') counts[m.grade] = (counts[m.grade] || 0) + 1
  one('.a-counts').innerHTML = order
    .filter((g) => counts[g])
    .map((g) => `<li>${badge(g)}<span>${LABEL[g].l}</span><b>${counts[g]}</b></li>`)
    .join('')

  function pane(name) {
    for (const [k, el] of Object.entries(panes)) el.setAttribute('aria-hidden', String(k !== name))
    one('.a-head').textContent = name === 'review' ? 'Game review' : 'Move review'
  }

  // the step bars: done ones full, the current one filling over `ms`
  let fill = null
  function step(n, ms) {
    fill?.cancel()
    steps.forEach((li, k) => {
      li.classList.toggle('on', k === n)
      $('s', li).style.transform = k < n ? 'scaleX(1)' : 'scaleX(0)'
    })
    if (n < 0 || n >= steps.length) return
    const s = $('s', steps[n])
    if (!ms) {
      s.style.transform = 'scaleX(1)'
      return
    }
    fill = s.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms, easing: 'linear', fill: 'forwards' })
  }

  function show(i, animate = !reduceMotion) {
    const m = moves[i]
    const before = i ? moves[i - 1].eval : GAME.start
    const you = m.color === 'w'
    paint(m.fen, m.uci, m.grade, { animate })
    one('.a-eval-fill').style.transform = `scaleY(${winWhite(m.eval) / 100})`
    for (const el of [one('.a-move .side'), one('[data-pane="move"] .side')]) {
      el.textContent = you ? 'You' : 'Opponent'
      el.className = `side${you ? '' : ' opp'}`
    }
    one('.a-san').textContent = m.san
    one('.a-g').innerHTML = badge(m.grade)
    one('.a-mname').textContent = moveName(i)
    one('.a-ev').textContent = `${fmt(before)} → ${fmt(m.eval)}`
    one('.a-grade').innerHTML = `${badge(m.grade)}<span style="color:${COLOR[m.grade]}">${LABEL[m.grade].l}</span>`
    one('.a-better').innerHTML = SHOW_BETTER.has(m.grade) && m.best && m.best !== m.san ? `Better: <b>${m.best}</b>` : ''
    one('.a-line').textContent = BAD.has(m.grade) && m.line.length ? numbered(i + 1, m.line.slice(0, 6)) : ''
    one('.a-text').textContent = m.text
    const toMove = you ? 'b' : 'w'
    for (const c of ['w', 'b']) {
      clocks[c].textContent = mmss(clockAt(c, i))
      clocks[c].classList.toggle('run', c === toMove && i < moves.length - 1)
    }
    if (!animate) return
    settle(panes.move)
    settle(one('.a-move'), 3, 220)
    // the rook reacts to the big moments
    if (m.grade === 'blunder') {
      rook.set('shock')
      pose('up')
    } else if (m.grade === 'great' || m.grade === 'brilliant') {
      rook.set('happy')
      pose('peek')
      rook.hop()
    } else {
      rook.set('idle')
      pose('peek')
    }
  }

  function reset() {
    one('.a-end').classList.remove('on')
    one('.a-q').textContent = ''
    one('.a-ans').textContent = ''
    one('.a-think').hidden = false
    one('.a-graph-reveal').setAttribute('width', '0')
    pane('move')
    rook.set('idle')
    pose('peek')
    show(FROM - 1, false)
  }

  async function grades() {
    const hold = 1300
    const last = 2600
    step(0, 700 + (BLUNDER - FROM) * hold + last)
    await wait(700)
    for (let i = FROM; i <= BLUNDER; i++) {
      show(i)
      await wait(i === BLUNDER ? last : hold)
    }
  }

  async function ask() {
    step(1, 9200)
    rook.set('idle')
    pose('peek')
    bar.classList.add('typing')
    const q = one('.a-q')
    for (const ch of Q) {
      q.textContent += ch
      await wait(42)
    }
    await wait(450)
    const enter = one('.a-enter')
    enter.classList.add('hit')
    await wait(220)
    enter.classList.remove('hit')
    bar.classList.remove('typing')
    q.textContent = ''
    pane('chat')
    await wait(1400)
    one('.a-think').hidden = true
    const a = one('.a-ans')
    const words = A.split(' ')
    for (let k = 0; k < words.length; k++) {
      a.textContent = words.slice(0, k + 1).join(' ')
      await wait(55)
    }
    rook.set('happy')
    rook.hop(8)
    await wait(2600)
  }

  async function review() {
    step(2, 9000)
    rook.set('idle')
    pane('move')
    for (let i = BLUNDER + 1; i < moves.length; i++) {
      show(i)
      await wait(750)
    }
    one('.a-end').classList.add('on')
    clocks.w.classList.remove('run')
    clocks.b.classList.remove('run')
    await wait(900)
    pane('review')
    // the graph draws left to right
    const reveal = one('.a-graph-reveal')
    const t0 = performance.now()
    await new Promise((done) => {
      const frame = (t) => {
        const k = Math.min(1, (t - t0) / 1100)
        reveal.setAttribute('width', String(100 * (1 - (1 - k) ** 3)))
        k < 1 ? requestAnimationFrame(frame) : done()
      }
      requestAnimationFrame(frame)
    })
    rook.set('wink')
    rook.hop(8)
    await wait(1400)
    rook.set('happy')
    await wait(2200)
  }

  if (reduceMotion) {
    show(BLUNDER, false)
    pane('chat')
    one('.a-think').hidden = true
    one('.a-ans').textContent = A
    step(1, 0)
    return
  }

  reset()
  whileVisible(host, async () => {
    reset()
    await grades()
    await ask()
    await review()
    // a short doze before it starts over
    step(3)
    rook.set('sleep')
    pose('low')
    await wait(2600)
  })
}
