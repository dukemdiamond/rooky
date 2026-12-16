/* Sign-in and sign-up: email, then a 6-digit code; or Google or Apple.
   The calls in `api` are placeholders until the auth Worker exists (docs/AUTH.md). They wait a
   moment and succeed, except the code 000000, which is refused so the error state can be seen. */

import { $, $$, wait, startTheme } from './kit.js'
import { startDemo } from './auth-demo.js'

const api = {
  async sendCode(/* { email, name } */) {
    await wait(700)
    return { error: null }
  },
  async verifyCode(email, code) {
    await wait(700)
    return { error: code === '000000' ? 'INVALID_OTP' : null }
  },
  async social(/* provider */) {
    await wait(900)
    return { error: null }
  }
}

const page = document.body.dataset.page // 'sign-in' or 'sign-up'
const fromApp = new URLSearchParams(location.search).get('from') === 'app'
const RESEND_WAIT = 30

startTheme()

const sections = Object.fromEntries($$('[data-step]').map((el) => [el.dataset.step, el]))
function go(name) {
  for (const [k, el] of Object.entries(sections)) el.hidden = k !== name
  const el = sections[name]
  el.classList.remove('a-step-in')
  void el.offsetWidth
  el.classList.add('a-step-in')
}

// disables every button while a request runs (the resend button keeps its own countdown)
function lock(on) {
  for (const b of $$('main button')) if (!b.hasAttribute('data-wait')) b.disabled = on
}

/* ---- step 1: name and email, or a provider ---- */
const startForm = $('[data-step="start"] form')
const startError = $('.a-error', startForm)
const startButton = $('button[type="submit"]', startForm)
let email = ''

startForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  const data = new FormData(startForm)
  const name = String(data.get('name') ?? '').trim()
  const address = String(data.get('email') ?? '').trim()
  startError.textContent = ''
  if (page === 'sign-up' && !name) return fail('Enter your name.', '#name')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return fail('Enter your email address, like you@example.com.', '#email')
  lock(true)
  startButton.textContent = 'Sending code…'
  const { error } = await api.sendCode({ email: address, name })
  lock(false)
  startButton.textContent = startButton.dataset.label
  if (error) return fail("We couldn't send a code just now. Try again in a minute.")
  email = address
  openCode()
})

function fail(message, focus) {
  startError.textContent = message
  if (focus) $(focus).focus()
}

for (const b of $$('[data-provider]')) {
  const span = $('span', b)
  span.dataset.label = span.textContent
  b.addEventListener('click', async () => {
    const provider = b.dataset.provider === 'apple' ? 'Apple' : 'Google'
    startError.textContent = ''
    lock(true)
    span.textContent = `Opening ${provider}…`
    const { error } = await api.social(b.dataset.provider)
    lock(false)
    span.textContent = span.dataset.label
    if (error) return fail(`${provider} sign-in didn't finish. Try again, or use your email.`)
    done()
  })
}

/* ---- step 2: the code ---- */
const codeForm = $('.a-code-form')
const codeBox = $('.a-code')
const codeInput = $('input', codeBox)
const cells = $$('span', codeBox)
const codeError = $('.a-error', codeForm)
const codeButton = $('button[type="submit"]', codeForm)
const resend = $('[data-resend]')
const status = $('[data-status]')
let timer = 0

function drawCode() {
  const v = codeInput.value
  cells.forEach((c, k) => {
    c.textContent = v[k] ?? ''
    c.classList.toggle('now', k === Math.min(v.length, 5))
  })
}

codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6)
  codeError.textContent = ''
  drawCode()
  if (codeInput.value.length === 6) codeForm.requestSubmit()
})
// keep the caret at the end, so the boxes fill left to right
codeInput.addEventListener('select', () => codeInput.setSelectionRange(codeInput.value.length, codeInput.value.length))

codeForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  const code = codeInput.value
  if (code.length < 6) {
    codeError.textContent = 'Enter all 6 digits.'
    codeInput.focus()
    return
  }
  lock(true)
  codeButton.textContent = 'Checking…'
  codeInput.disabled = true
  const { error } = await api.verifyCode(email, code)
  lock(false)
  codeButton.textContent = codeButton.dataset.label
  codeInput.disabled = false
  if (error) {
    codeError.textContent = "That code didn't match. Check the email and try again."
    codeBox.classList.remove('bad')
    void codeBox.offsetWidth
    codeBox.classList.add('bad')
    codeInput.value = ''
    drawCode()
    codeInput.focus()
    return
  }
  done()
})

function countdown() {
  clearInterval(timer)
  let left = RESEND_WAIT
  resend.disabled = true
  resend.dataset.wait = ''
  resend.textContent = `Resend code in ${left}s`
  timer = setInterval(() => {
    left--
    if (left > 0) {
      resend.textContent = `Resend code in ${left}s`
      return
    }
    clearInterval(timer)
    resend.disabled = false
    delete resend.dataset.wait
    resend.textContent = 'Resend code'
  }, 1000)
}

resend.addEventListener('click', async () => {
  resend.disabled = true
  resend.textContent = 'Sending…'
  const { error } = await api.sendCode({ email })
  status.hidden = false
  status.textContent = error ? "We couldn't send it just now. Try again in a minute." : 'Sent. It can take a minute to arrive.'
  countdown()
})

$('[data-back]').addEventListener('click', () => {
  clearInterval(timer)
  status.hidden = true
  go('start')
  $('#email').focus()
})

function openCode() {
  $('[data-email]').textContent = email
  codeInput.value = ''
  codeError.textContent = ''
  status.hidden = true
  drawCode()
  go('code')
  countdown()
  codeInput.focus()
}

/* ---- step 3: signed in ---- */
function done() {
  clearInterval(timer)
  const open = $('[data-open-app]')
  const dl = $('[data-dl]', sections.done)
  if (fromApp) {
    // the app opened this page; send the person back to it
    $('[data-done-title]').textContent = "You're signed in"
    $('[data-done-lead]').textContent = 'Go back to Rooky. You can close this tab.'
    dl.hidden = true
  } else {
    $('[data-done-title]').textContent = page === 'sign-up' ? 'Your account is ready' : "You're signed in"
    $('[data-done-lead]').textContent = 'Download Rooky, then sign in from Settings with the same email.'
    open.hidden = true
    dl.className = 'a-primary'
  }
  go('done')
}

/* ---- the demo on the right, only where there's room for it ---- */
const demo = $('.a-demo')
const wide = matchMedia('(min-width: 1081px)')
const mount = () => {
  if (!wide.matches || demo.childElementCount) return
  startDemo(demo)
}
mount()
wide.addEventListener('change', mount)
