import { createLockedUI } from './locked-ui.js'
import { readPreferences, writePreferences } from './preferences.js'
import { icon } from './icons.js'
import { gpuEngine, cpuEngine } from './engine.js'
const $ = (q) => document.querySelector(q),
  $$ = (q) => [...document.querySelectorAll(q)]
const el = (id) => document.getElementById(id)
const fmt = (n) => n.toLocaleString('en-US')
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const palettes = {
  Rainbow: ['#ff3249', '#ff8b19', '#ffdd05', '#5ce82b', '#00dced', '#195bff', '#9838ff', '#ff36b7'],
  Pastel: ['#ff92bc', '#ffbf91', '#fff699', '#acf6ac', '#96fcf1', '#92c1ff', '#c19bff', '#ffaefc'],
  Sunset: ['#ff2359', '#ff6824', '#ffb31e', '#fff264', '#f6398f', '#fa4955', '#c02967', '#ff9053'],
  Glacier: ['#a6ffff', '#007dff', '#d9ffff', '#33c8ef', '#ffffff', '#b8dfff', '#99a4ff', '#4276ea'],
  Gold: ['#ffaa02', '#ffce41', '#fff69c', '#f79904', '#ffd731', '#fff6c1', '#ffce36', '#fea829'],
  Custom: [],
}
const materials = {
  'Glossy foil': [100, 18, 87, 1.5, 78, 0, 5],
  Glass: [55, 4, 0, 1.52, 125, 86, 21],
  'Frosted plastic': [74, 81, 0, 1.46, 61, 66, 15],
  'Tinted plastic': [64, 10, 6, 1.48, 90, 50, 11],
  Paper: [100, 98, 0, 1.32, 9, 0, 3],
  Chrome: [100, 2, 100, 2.08, 164, 0, 10],
  Custom: [],
}
const properties = ['opacity', 'rough', 'metal', 'ior', 'shine', 'transmission', 'thickness']
const scenes = {
  Meadow: 'meadow',
  'Alpine Lake': 'alpine',
  'Neon Transit': 'neon',
  'Saturn Station': 'orbit',
  'Sky Kingdom': 'kingdom',
  'Coral Garden': 'reef',
  'Lantern Night': 'blossom',
  'Chip City': 'circuit',
  Dusk: 'meadow',
  Midnight: null,
  Studio: null,
  Solid: null,
}
// Hotspots are the tip of the pointer or the center of the active symbol.
const cursors = {
  System: null,
  'Big arrow': ['arrow', 4, 2],
  'Star rush': ['comet', 20, 21],
  'Love spell': ['heart', 22, 19],
  'Blast off': ['rocket', 2, 2],
  'Lock on': ['target', 31, 31],
}
const defaults = {
  count: 2000,
  material: 'Glossy foil',
  palette: 'Rainbow',
  size: 18,
  variation: 62,
  shape: 0,
  gravity: 9.8,
  wind: 0,
  turbulence: 35,
  spin: 1,
  power: 1,
  bounce: 0,
  drag: 1,
  strength: 100,
  radius: 190,
  lifetime: 10,
  rays: 3,
  resolution: 100,
  sky: 'Meadow',
  solid: '#100f23',
  tool: 1,
  colors: palettes.Rainbow.slice(),
  stars: true,
  button: true,
  always: false,
  cursor: 'System',
}
properties.forEach((k, i) => (defaults[k] = materials['Glossy foil'][i]))
let s = structuredClone(defaults),
  rain = false,
  paused = false,
  sound = true,
  engine,
  time = 0,
  dirty = true
let canvas = el('scene'),
  pointer = [0, 0, 0],
  batches = [],
  requests = [],
  z = 10
const sky = document.createElement('canvas')
sky.width = 640
sky.height = 400
el('wallpaper').append(sky)
const landscapes = new Map()
function landscapeFor(name) {
  const file = scenes[name]
  if (!file) return null
  if (!landscapes.has(file)) {
    const img = new Image()
    landscapes.set(file, img)
    img.onload = () => {
      if (scenes[s.sky] === file) background()
    }
    img.onerror = () => {
      landscapes.delete(file)
      if (scenes[s.sky] === file) {
        toast('Scene could not load. Pick another one or try again.')
        s.sky = file === 'meadow' ? 'Midnight' : 'Meadow'
        background()
      }
    }
    img.src = 'assets/' + file + '.png'
  }
  return landscapes.get(file)
}
const windows = {},
  defaultPanels = ['emitter', 'materialWin', 'performance', 'physics']
function panel(id, title, ico, html) {
  const win = document.createElement('section')
  win.className = 'win'
  win.id = id
  win.hidden = !defaultPanels.includes(id)
  win.innerHTML = `<div class="bar"><i data-icon="${ico}"></i>${title}<button title="Collapse" data-icon="min"></button><button title="Close" data-icon="close"></button></div><div class="body">${html}</div>`
  $('main').append(win)
  windows[id] = title
  const bar = win.firstChild
  bar.firstElementChild.nextElementSibling.onclick = () => toggle(win)
  bar.lastElementChild.onclick = () => {
    if (id === 'benchmark' && test) clear()
    win.hidden = true
    layout()
  }
  bar.ondblclick = (e) => {
    if (!e.target.closest('button')) toggle(win)
  }
  win.addEventListener('pointerdown', () => raise(win))
  drag(win, bar)
}
function range(key, title, min, max, step = 1, unit = '%', digits = 0) {
  return `<div><label class="row" for="${key}">${title}<output data-unit="${unit}" data-digits="${digits}"></output></label><input type="range" id="${key}" min="${min}" max="${max}" step="${step}"></div>`
}
function select(key, title, options) {
  return `<label class="row">${title}<select id="${key}">${options.map((v) => '<option>' + v + '</option>').join('')}</select></label>`
}
panel(
  'emitter',
  'Emitter',
  'party',
  `
<div class="group"><button id="burst"><i data-icon="burst"></i>Burst</button><button id="rain"><i data-icon="rain"></i>Rain</button></div>
<div><label class="row">Confetti count<input id="count" type="text" inputmode="numeric" autocomplete="off"></label>
<input type="range" aria-label="Confetti count slider" min="0" max="600" id="amount">
<div class="ends"><span>A little</span><span>My GPU will explode <i data-icon="fire"></i></span></div></div>
${range('power', 'Burst power', 0, 3, 0.1, '×', 1)}
<label class="row" title="Space still launches confetti">Show POP! button<input type="checkbox" id="showPop"></label>`,
)
panel(
  'materialWin',
  'Appearance',
  'material',
  `
${select('material', 'Material', Object.keys(materials))}
${select('palette', 'Palette', Object.keys(palettes))}
<div id="swatches">${defaults.colors.map((_, i) => `<input type="color" aria-label="Color ${i + 1}">`).join('')}</div>
${range('size', 'Size', 2, 64, 1, ' px')}
${range('opacity', 'Opacity', 0, 100)}
${range('rough', 'Roughness', 0, 100)}
<button id="advanced">Advanced…</button>`,
)
panel(
  'performance',
  'Performance',
  'monitor',
  `
<div class="chart"><canvas id="graph" width="480" height="170"></canvas><strong><span id="fps">–</span> <small>FPS</small></strong></div>
<div class="meter"><span>Frame time</span><b id="ms">– ms</b><span class="gpuTiming" hidden>GPU time</span><b class="gpuTiming" id="gpuTime" hidden>–</b><span>Particles</span><b id="active">0</b><span>Renderer</span><b id="backend">Starting</b></div>`,
)
panel(
  'physics',
  'Physics',
  'physics',
  `
${range('gravity', 'Gravity', -20, 30, 0.1, ' m/s²', 1)}
${range('wind', 'Wind speed', -25, 25, 0.5, ' m/s', 1)}
${range('turbulence', 'Turbulence', 0, 100)}
<div><label>Pointer force</label><div class="group" id="tools" style="margin-top:8px">${['Push', 'Pull', 'Swirl', 'Blow'].map((label, i) => `<button title="Move with Always on or drag to ${label.toLowerCase()}"><i data-icon="${['push', 'pull', 'swirl', 'wind'][i]}"></i>${label}</button>`).join('')}</div></div>
<label class="row" title="Apply the selected force without holding a mouse button">Always on<input type="checkbox" id="alwaysOn"></label>
<button id="forceButton">More physics…</button>`,
)
panel(
  'more',
  'Advanced appearance',
  'material',
  `
${select('shape', 'Shape', ['Rectangle', 'Square', 'Disc', 'Ribbon', 'Mixed'])}
${range('variation', 'Size variation', 0, 100)}
${range('thickness', 'Thickness', 1, 50)}
${range('metal', 'Metallic', 0, 100)}
${range('shine', 'Reflections', 0, 200)}
${range('ior', 'Index of refraction', 1, 2.5, 0.01, '', 2)}
${range('transmission', 'Transmission', 0, 100)}
${range('rays', 'Ray samples', 1, 32, 1, '')}
<button id="restoreMat">Restore glossy foil</button>`,
)
panel(
  'forces',
  'Motion & forces',
  'physics',
  `
${range('strength', 'Force strength', 0, 400)}
${range('radius', 'Force radius', 25, 700, 5, ' px')}
${range('spin', 'Spin', 0, 5, 0.1, '×', 1)}
${range('drag', 'Air resistance', 0, 3, 0.05, '×', 2)}
${range('bounce', 'Floor bounce', 0, 100)}
${range('lifetime', 'Burst lifetime', 1, 120, 1, ' s')}
<button id="restorePhys">Reset physics</button>`,
)
panel(
  'settings',
  'Scene & rendering',
  'monitor',
  `
${select('sky', 'Scene', Object.keys(scenes))}
<label class="row">Solid color<input id="solid" type="color" style="max-width:80px"></label>
<label class="row">Sparkles<input type="checkbox" id="starsOn"></label>
<label class="row">Show pop button<input type="checkbox" id="buttonOn"></label>
${range('resolution', 'Native resolution', 25, 200, 5)}
<p id="gpuInfo"></p>
<button id="reset">Reset all settings</button>`,
)
panel(
  'scenes',
  'Scenes',
  'material',
  `
<div class="choices">${Object.entries(scenes)
    .map(
      ([name, file]) =>
        `<button data-scene="${name}"><span class="preview" style="${file ? 'background-image:url(assets/' + file + '.png)' : ''}"></span>${name}</button>`,
    )
    .join('')}</div>
<div class="group"><button id="shuffle">Surprise me</button><button id="sceneOptions">Rendering…</button></div>`,
)
panel(
  'cursors',
  'Cursors',
  'cursor',
  `
<div class="choices">${Object.entries(cursors)
    .map(
      ([name, cursor]) =>
        `<button data-pointer="${name}"><span class="preview">${cursor ? '<img src="assets/cursor-' + cursor[0] + '.png" alt="" loading="lazy">' : icon('cursor')}</span>${name}</button>`,
    )
    .join('')}</div>
<p>Picking a custom cursor captures the mouse. Use it across the scene and controls. Press <b>Esc</b> to release. <b>System</b> keeps the mouse free.</p>`,
)
panel(
  'benchmark',
  'GPU benchmark',
  'monitor',
  `
<p>Run a 10-second rain test using the current count, material, and resolution. The first two seconds warm up the scene.</p>
<div class="meter"><span>Average FPS</span><b id="avg">–</b><span>1% low FPS</span><b id="low">–</b><span>Peak particles</span><b id="peak">–</b><span>Render size</span><b id="pixels">–</b></div>
<p id="testStatus">Ready</p>
<button id="runTest">Start test</button>`,
)
panel(
  'help',
  'How to play',
  'party',
  `
<p><b>Space</b> or the red button launches a burst. Rain keeps the selected count cycling. You can still pop during rain. Drag the count slider to resize rain, the latest burst, or the idle preview without restarting.</p>
<p>Pick a pointer force and drag across the sky, or check <b>Always on</b> to use it hands-free. Blow sends a gust to the right. Set gravity below zero for rising confetti.</p>
<p>Use <b>Scenes</b> and <b>Cursors</b> to change the desktop. Press <b>Esc</b> to release a captured mouse. Click the scene to recapture. Your preferences save in this browser. Use File → Reset all settings to start over.</p>
<p><b>P</b> pauses, <b>C</b> clears, and <b>H</b> hides or restores controls. Double-click a title bar to fold it. Reopen windows in View.</p>
<p>Type any whole count beyond the slider. Large requests load in batches and can stall the tab. Hover over the particle count to see how many are queued. The monitor counts simulated flakes, including those off screen.</p>
<p>WebGPU traces individual flakes against the scene environment. More ray samples smooth frosted surfaces and increase GPU load.</p>`,
)
function toggle(win) {
  const folded = win.classList.toggle('collapsed')
  const b = win.querySelector('.bar button')
  b.title = folded ? 'Expand' : 'Collapse'
  b.innerHTML = icon(folded ? 'max' : 'min')
  layout()
}
function barHeight() {
  return $('header').offsetHeight
}
function place(w, x, y) {
  w.style.left = clamp(x, 0, innerWidth - w.offsetWidth) + 'px'
  w.style.top = clamp(y, barHeight() + 2, innerHeight - w.offsetHeight - 3) + 'px'
}
function raise(win) {
  win.style.zIndex = ++z
}
function startDrag(w, x, y) {
  const rect = w.getBoundingClientRect()
  return (mouseX, mouseY) => {
    w.dataset.moved = 'yes'
    w.style.transform = 'none'
    w.style.bottom = 'auto'
    place(w, rect.x + mouseX - x, rect.y + mouseY - y)
  }
}
function drag(w, handle) {
  handle.onpointerdown = (e) => {
    if (e.target.closest('button')) return
    const move = startDrag(w, e.clientX, e.clientY)
    handle.setPointerCapture(e.pointerId)
    handle.onpointermove = (m) => move(m.clientX, m.clientY)
    handle.onlostpointercapture = () => {
      handle.onpointermove = null
      scheduleSave()
    }
  }
}
const dock = el('dock')
drag(dock, $('.grip'))
function layout(reset = false) {
  if (document.body.classList.contains('hidden')) return
  const mobile = innerWidth <= 720
  if (reset) {
    dock.classList.remove('collapsed')
    el('fold').textContent = '−'
    el('fold').title = 'Collapse toolbar'
    for (const w of [...$$('.win'), dock]) {
      delete w.dataset.moved
      w.removeAttribute('style')
      if (w !== dock) {
        w.hidden = !defaultPanels.includes(w.id) || mobile
        w.classList.remove('collapsed')
        const b = w.querySelector('.bar button')
        b.title = 'Collapse'
        b.innerHTML = icon('min')
      }
    }
  }
  const edge =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--edge')) ||
    clamp(innerWidth * 0.023, 18, 46)
  const y0 = barHeight() + clamp((innerHeight - 630) * 0.13, 10, 36)
  const next = [y0, y0]
  for (const w of $$('.win')) {
    if (w.hidden) continue
    if (w.dataset.moved) {
      place(w, parseFloat(w.style.left), parseFloat(w.style.top))
      continue
    }
    const i = defaultPanels.indexOf(w.id),
      side = +(i >= 2)
    if (i < 0 || mobile)
      place(w, (innerWidth - w.offsetWidth) / 2, (innerHeight - w.offsetHeight + barHeight()) / 2)
    else {
      const y = next[side]
      place(w, side ? innerWidth - edge - w.offsetWidth : edge, y)
      next[side] = y + w.offsetHeight + clamp((innerHeight - 640) * 0.1, 12, 24)
    }
  }
  if (dock.dataset.moved) place(dock, dock.offsetLeft, dock.offsetTop)
}
function show(id) {
  document.body.classList.remove('hidden')
  const w = el(id)
  w.hidden = false
  w.style.zIndex = ++z
  if (w.classList.contains('collapsed')) toggle(w)
  layout()
}
function toast(msg) {
  el('toast').textContent = msg
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el('toast').textContent = ''), 4000)
}
function paintRange(input) {
  input.style.setProperty('--v', ((input.value - input.min) / (input.max - input.min)) * 100 + '%')
  if (input.id === 'amount') return
  const out = input.previousElementSibling.querySelector('output')
  out.textContent = (+input.value).toFixed(+out.dataset.digits) + out.dataset.unit
}
function refresh() {
  dirty = true
  for (const input of $$('.body input[type=range]')) {
    input.value = input.id === 'amount' ? Math.log10(Math.max(1, Number(s.count))) * 100 : s[input.id]
    paintRange(input)
  }
  el('count').value = fmt(s.count)
  for (const input of $$('.body select')) {
    if (input.id === 'shape') input.selectedIndex = s.shape
    else input.value = s[input.id]
  }
  $$('#swatches input').forEach((v, i) => (v.value = s.colors[i]))
  $$('#tools button').forEach((b, i) => b.classList.toggle('active', s.tool === i + 1))
  el('solid').value = s.solid
  el('starsOn').checked = s.stars
  el('showPop').checked = el('buttonOn').checked = s.button
  el('alwaysOn').checked = s.always
  applyCursor()
  el('stars').hidden = !s.stars
  el('launch').hidden = !s.button
  el('burst').classList.toggle('active', !rain)
  el('rain').classList.toggle('active', rain)
}
function applyMaterial(name) {
  if (name === 'Custom') {
    s.material = 'Custom'
    return
  }
  properties.forEach((k, i) => (s[k] = materials[name][i]))
  s.material = name
  refresh()
}
for (const input of $$('.body input[type=range]')) {
  input.oninput = () => {
    const k = input.id
    if (k === 'amount') {
      s.count = Math.round(10 ** (input.value / 100))
      el('count').value = fmt(s.count)
      resizePopulation()
    } else {
      s[k] = +input.value
      if (properties.includes(k)) s.material = el('material').value = 'Custom'
    }
    dirty = true
    paintRange(input)
  }
}
el('count').onfocus = (e) => e.target.select()
el('count').onkeydown = (e) => {
  if (e.key === 'Enter') e.target.blur()
}
el('count').onchange = (e) => {
  const digits = e.target.value.replace(/[,\s]/g, '')
  if (/^\d+$/.test(digits)) {
    s.count = BigInt(digits)
    if (rain) resizePopulation()
  } else toast('Enter a whole number of pieces.')
  refresh()
}
el('material').onchange = (e) => applyMaterial(e.target.value)
el('palette').onchange = (e) => {
  s.palette = e.target.value
  if (s.palette !== 'Custom') s.colors = palettes[s.palette].slice()
  refresh()
}
el('shape').onchange = (e) => {
  s.shape = e.target.selectedIndex
  dirty = true
}
$$('#swatches input').forEach(
  (v, i) =>
    (v.oninput = () => {
      s.colors[i] = v.value
      s.palette = el('palette').value = 'Custom'
      dirty = true
    }),
)
$$('#tools button').forEach(
  (b, i) =>
    (b.onclick = () => {
      s.tool = i + 1
      refresh()
    }),
)
el('advanced').onclick = () => show('more')
el('forceButton').onclick = () => show('forces')
el('engine').onclick = () => show('settings')
el('restoreMat').onclick = () => applyMaterial('Glossy foil')
el('restorePhys').onclick = () => {
  for (const key of [
    'gravity',
    'wind',
    'turbulence',
    'strength',
    'radius',
    'spin',
    'drag',
    'bounce',
    'lifetime',
    'power',
    'tool',
    'always',
  ])
    s[key] = defaults[key]
  stopForce()
  refresh()
}
el('alwaysOn').onchange = (e) => {
  s.always = e.target.checked
  stopForce()
}
for (const [id, key] of Object.entries({ starsOn: 'stars', buttonOn: 'button', showPop: 'button' }))
  el(id).onchange = (e) => {
    s[key] = e.target.checked
    refresh()
    background()
  }
el('sky').onchange = (e) => {
  s.sky = e.target.value
  background()
}
el('solid').oninput = (e) => {
  s.solid = e.target.value
  s.sky = el('sky').value = 'Solid'
  background()
}
function markChoice(btn, selected) {
  btn.classList.toggle('active', selected)
  btn.setAttribute('aria-pressed', String(selected))
}
// A saved design is a preference. Only an explicit click can start Pointer Lock.
const scenePointer = el('scenePointer')
const captureButton = el('capture')
let cursorStyle,
  capturePending = false,
  held = false
let mouseX = 0,
  mouseY = 0
const captured = () => document.pointerLockElement === canvas
const lockedUI = createLockedUI({ closeMenu, startDrag, raise, scheduleSave })
function updateCaptureStatus() {
  captureButton.hidden = !cursorStyle
  captureButton.textContent = captured() ? 'Esc to release' : 'Capture mouse'
  scenePointer.hidden = !captured() || !cursorStyle
  document.body.classList.toggle('locked', captured())
}
function releaseCursor() {
  capturePending = false
  if (captured()) document.exitPointerLock()
}
function captureError() {
  if (!capturePending) return
  capturePending = false
  toast('Mouse capture was blocked. Check the browser permission or click the scene to retry.')
}
function captureMouse(x, y) {
  if (!cursorStyle || capturePending || document.pointerLockElement) return
  if (!canvas.requestPointerLock) {
    toast('Mouse capture is unavailable in this browser. Using the system pointer.')
    return
  }
  mouseX = x
  mouseY = y
  capturePending = true
  try {
    // Support both the Promise API and browsers reporting only lock events.
    canvas.requestPointerLock()?.catch(captureError)
  } catch {
    captureError()
  }
}
function applyCursor() {
  if (cursorStyle === cursors[s.cursor]) return
  cursorStyle = cursors[s.cursor]
  if (cursorStyle) scenePointer.src = `assets/cursor-${cursorStyle[0]}.png`
  else releaseCursor()
  updateCaptureStatus()
  for (const b of $$('[data-pointer]')) markChoice(b, b.dataset.pointer === s.cursor)
}
scenePointer.onerror = () => {
  releaseCursor()
  toast('Cursor artwork failed to load. Using the system pointer.')
}
for (const b of $$('[data-pointer]')) {
  b.onclick = (event) => {
    s.cursor = b.dataset.pointer
    applyCursor()
    if (cursorStyle && event.pointerType !== 'touch') {
      captureMouse(innerWidth / 2, innerHeight / 2)
    }
  }
}
captureButton.onclick = () =>
  captured() ? releaseCursor() : captureMouse(innerWidth / 2, innerHeight / 2)
window.addEventListener('click', (e) => {
  if (!e.isTrusted || !e.detail || e.button !== 0 || e.pointerType === 'touch' || e.target === canvas)
    return
  if (overScene(e.target)) captureMouse(e.clientX, e.clientY)
})
document.addEventListener('pointerlockerror', captureError)
document.addEventListener('pointerlockchange', () => {
  if (captured() && (!capturePending || !cursorStyle)) {
    releaseCursor()
    return
  }
  capturePending = false
  held = false
  stopForce()
  updateCaptureStatus()
  if (captured()) {
    el('cursors').hidden = true
    closeMenu()
    document.activeElement?.blur()
    moveCapturedCursor(0, 0)
    toast('Mouse captured. Press Esc to release.')
  } else {
    lockedUI.reset()
    if (el('toast').textContent.startsWith('Mouse captured')) toast('')
  }
})
window.addEventListener('blur', releaseCursor)

// With the mouse locked clientX/Y are frozen. Use relative movement for
// drawing, force application and hit testing, all at the same hotspot.
function moveCapturedCursor(dx, dy) {
  if (!captured() || !cursorStyle) return
  mouseX = clamp(mouseX + dx, 0, innerWidth - 1)
  mouseY = clamp(mouseY + dy, 0, innerHeight - 1)
  const [, x, y] = cursorStyle
  scenePointer.style.transform = `translate3d(${mouseX - x}px,${mouseY - y}px,0)`
  const target = document.elementFromPoint(mouseX, mouseY)
  lockedUI.move(target, mouseX, mouseY)
  if (!lockedUI.busy && target && overScene(target) && (s.always || held)) point(mouseX, mouseY)
  else if (pointer[2]) stopForce()
  return target
}
window.addEventListener('mousemove', (e) => moveCapturedCursor(e.movementX, e.movementY))
window.addEventListener('mousedown', (e) => {
  if (!captured() || e.button !== 0) return
  e.preventDefault()
  const target = moveCapturedCursor(0, 0)
  if (!target) return
  if (!overScene(target)) {
    lockedUI.down(target, mouseX, mouseY)
    return
  }
  closeMenu()
  document.activeElement?.blur()
  if (target.closest('#pop')) {
    pop()
  } else {
    held = true
    point(mouseX, mouseY)
  }
})
window.addEventListener('mouseup', (e) => {
  if (!captured() || e.button !== 0) return
  held = false
  lockedUI.up(document.elementFromPoint(mouseX, mouseY), mouseX, mouseY)
  moveCapturedCursor(0, 0)
})
window.addEventListener(
  'wheel',
  (e) => {
    if (!captured() || e.ctrlKey) return
    const panel = document.elementFromPoint(mouseX, mouseY)?.closest('.body,.menu')
    if (!panel) return
    e.preventDefault()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? panel.clientHeight : 1
    panel.scrollTop += e.deltaY * unit
    moveCapturedCursor(0, 0)
  },
  { passive: false },
)
for (const b of $$('[data-scene]')) {
  b.onclick = () => {
    s.sky = b.dataset.scene
    background()
  }
}
el('shuffle').onclick = () => {
  const names = Object.keys(scenes).filter((n) => scenes[n] && n !== s.sky)
  s.sky = names[Math.floor(Math.random() * names.length)]
  background()
}
el('sceneOptions').onclick = () => {
  el('scenes').hidden = true
  show('settings')
}
function background() {
  document.body.dataset.sky = s.sky
  document.body.style.setProperty('--solid', s.solid)
  el('sky').value = s.sky
  for (const b of $$('[data-scene]')) markChoice(b, b.dataset.scene === s.sky)
  const c = sky.getContext('2d')
  c.filter = 'none'
  const landscape = landscapeFor(s.sky)
  if (landscape) {
    if (!landscape.complete || !landscape.naturalWidth) return
    if (s.sky === 'Dusk') c.filter = 'hue-rotate(48deg) saturate(1.15) brightness(.8)'
    const width = innerWidth <= 720 ? Math.min(640, (400 * innerWidth) / innerHeight) : 640
    c.imageSmoothingEnabled = false
    c.drawImage(landscape, (640 - width) / 2, 0, width, 400, 0, 0, 640, 400)
  } else {
    const night = s.sky === 'Midnight'
    const g = night
      ? c.createLinearGradient(0, 0, 0, 400)
      : c.createRadialGradient(320, 0, 0, 320, 0, 490)
    g.addColorStop(0, night ? '#090826' : '#34374a')
    if (night) g.addColorStop(0.7, '#242058')
    g.addColorStop(1, night ? '#503373' : '#090a11')
    c.fillStyle = s.sky === 'Solid' ? s.solid : g
    c.fillRect(0, 0, 640, 400)
  }
  if (engine?.gpu) {
    const env = document.createElement('canvas')
    env.width = 640
    env.height = 400
    const ctx = env.getContext('2d')
    ctx.drawImage(sky, 0, 0)
    drawButton(ctx, 640, 400)
    engine.background(env)
  }
  dirty = true
}
function release(test = () => true) {
  batches = batches.filter((b) => {
    if (!test(b)) return true
    b.release()
    return false
  })
  requests = requests.filter((b) => !test(b))
  dirty = true
}
function request(mode, count = s.count) {
  if (!count) return
  requests.push({ mode, count: BigInt(count) })
  dirty = true
}
// A population is one rain field, preview, or POP, possibly split over
// multiple buffers. Replace its pending delta, never its existing particles.
function resizePopulation() {
  if (test) stopTest('Canceled on change of particle count')
  const matches = (item) => (rain ? item.mode === 1 : item.mode !== 1)
  const group = requests.findLast(matches) ?? batches.findLast(matches)?.group ?? { mode: rain ? 1 : 2 }
  requests = requests.filter((req) => req !== group)
  let remaining = BigInt(s.count)
  batches = batches.filter((b) => {
    if (b.group !== group) return true
    if (!remaining) {
      b.release()
      return false
    }
    b.count = Math.min(b.count, Number(remaining))
    b.initialized = Math.min(b.initialized, b.count)
    remaining -= BigInt(b.count)
    return true
  })
  if (remaining) {
    group.count = remaining
    group.live = true
    group.editWhilePaused = paused
    requests.unshift(group)
  }
  dirty = true
}
function total() {
  return batches.reduce((n, b) => n + b.count, 0)
}
// Keep the exact request as a BigInt. Submit independent chunks so C can
// interrupt even when one burst exceeds a single GPU storage binding.
let slowUntil = 0
function allocate(now, frameMs) {
  if (!requests.length) return
  if (engine.gpu && batches.length) {
    if (frameMs > 100) slowUntil = now + 500
    if (now < slowUntil) return
  }
  const req = requests[0],
    remaining = engine.gpu ? Infinity : engine.limit - total()
  if (remaining <= 0) {
    toast('Canvas 2D fallback reached ' + fmt(engine.limit) + ' pieces. Use WebGPU for higher counts.')
    requests = []
    return
  }
  const pixels = (s.size * devicePixelRatio * s.resolution) / 100
  const chunk = clamp(Math.floor(250000000 / (pixels * pixels * s.rays)), 4096, 131072)
  let count = Math.min(Number(req.count), remaining, chunk)
  const tail = batches.findLast((b) => b.group === req)
  // Fill unused space before adding another buffer. A late addition to
  // a burst gets a fresh lifetime without extending the original burst.
  if (tail && (req.mode || tail.age < 0.5)) {
    const extra = Math.min(count, tail.capacity - tail.count)
    tail.count += extra
    count -= extra
    req.count -= BigInt(extra)
  }
  if (count) {
    const capacity = Math.min(
      131072,
      Math.max(1024, 2 ** Math.ceil(Math.log2(count)), (tail?.capacity ?? 0) * 2),
    )
    const b = {
      mode: req.mode,
      group: req,
      count,
      capacity,
      initialized: 0,
      age: 0,
      seed: Math.floor(Math.random() * 0x1000000),
    }
    engine.allocate(b)
    batches.push(b)
  }
  req.count -= BigInt(count)
  if (!req.count) requests.shift()
}
function setRain(value) {
  if (value && rain) {
    pause(false)
    return
  }
  if (test) stopTest('Canceled on change of rain settings')
  rain = value
  release((b) => b.mode !== 0)
  if (value) {
    request(1)
    pause(false)
  }
  refresh()
}
function pause(value = !paused) {
  if (value && test) stopTest('Canceled on pause')
  paused = value
  if (paused) for (const req of requests) req.editWhilePaused = false
  frames = 0
  stamp = performance.now()
  el('pause').innerHTML =
    '<i data-icon>' +
    icon(paused ? 'play' : 'pause') +
    '</i><span>' +
    (paused ? 'Play' : 'Pause') +
    '</span>'
  el('pause').title = paused ? 'Resume (P)' : 'Pause (P)'
  dirty = true
}
function clear() {
  if (test) stopTest('Canceled')
  release()
  rain = false
  refresh()
}
let audio
function popSound() {
  if (!sound || !window.AudioContext) return
  audio ??= new AudioContext()
  const t = audio.currentTime,
    o = audio.createOscillator(),
    g = audio.createGain()
  o.frequency.setValueAtTime(430, t)
  o.frequency.exponentialRampToValueAtTime(60, t + 0.11)
  g.gain.setValueAtTime(0.23, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.15)
  o.connect(g).connect(audio.destination)
  o.start()
  o.stop(t + 0.16)
  const buf = audio.createBuffer(1, audio.sampleRate * 0.32, audio.sampleRate)
  const v = buf.getChannelData(0)
  for (let i = 0; i < v.length; i++) v[i] = (Math.random() - 0.5) * 0.31 * (1 - i / v.length) ** 4
  const noise = audio.createBufferSource()
  noise.buffer = buf
  noise.connect(audio.destination)
  noise.start(t + 0.006)
}
function pop() {
  if (test) stopTest('Canceled on burst')
  release((b) => b.mode === 2)
  request(0)
  pause(false)
  el('pop').classList.add('pressed')
  clearTimeout(pop.timer)
  pop.timer = setTimeout(() => el('pop').classList.remove('pressed'), 145)
  popSound()
}
function hide() {
  document.body.classList.toggle('hidden')
  if (document.body.classList.contains('hidden') && dock.classList.contains('collapsed'))
    el('fold').click()
  layout()
}
el('pop').onclick = pop
el('burst').onclick = () => setRain(false)
el('rain').onclick = () => setRain(true)
el('pause').onclick = () => pause()
el('clear').onclick = clear
el('hide').onclick = hide
el('sound').onclick = () => {
  sound = !sound
  el('sound').innerHTML = icon(sound ? 'sound' : 'mute')
}
el('full').onclick = async () => {
  try {
    await (document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen())
  } catch {
    toast('Fullscreen unavailable in this browser.')
  }
}
el('fold').onclick = () => {
  const collapsed = dock.classList.toggle('collapsed')
  el('fold').textContent = collapsed ? '+' : '−'
  el('fold').title = collapsed ? 'Expand toolbar' : 'Collapse toolbar'
  layout()
}
el('reset').onclick = () => {
  clearSavedSettings()
  stopForce()
  s = structuredClone(defaults)
  clear()
  background()
  pause(false)
  el('speed').value = '1×'
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) request(2, previewCount())
  if (!sound) el('sound').click()
  document.body.classList.remove('hidden')
  layout(true)
}
let snap = false
el('snap').onclick = () => {
  snap = dirty = true
}
function drawButton(ctx, w, h) {
  if (!s.button) return
  const { x, y, width, height } = el('pop').getBoundingClientRect()
  const rx = w / innerWidth,
    ry = h / innerHeight
  for (const img of $$('#pop img'))
    if (img.naturalWidth) ctx.drawImage(img, rx * x, ry * y, rx * width, ry * height)
}
function snapshot() {
  const out = document.createElement('canvas')
  out.width = canvas.width
  out.height = canvas.height
  const ctx = out.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(sky, 0, 0, out.width, out.height)
  drawButton(ctx, out.width, out.height)
  ctx.drawImage(canvas, 0, 0)
  out.toBlob((blob) => {
    if (!blob) return toast('Capture failed')
    const a = document.createElement('a')
    a.download = 'confetti-' + Date.now() + '.png'
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  })
  snap = false
}
const presets = {
  'Classic pop': () => {
    s = structuredClone(defaults)
  },
  'Glass shower': () => {
    s.palette = 'Glacier'
    s.size = 28
    s.gravity = 6
    s.rays = 6
    applyMaterial('Glass')
  },
  'Candy frost': () => {
    s.palette = 'Pastel'
    s.size = 33
    s.shape = 2
    s.rays = 7
    applyMaterial('Frosted plastic')
  },
  'Solar storm': () => {
    s.palette = 'Sunset'
    s.sky = 'Midnight'
    s.wind = 6
    s.turbulence = 90
    s.shape = 3
    applyMaterial('Glossy foil')
  },
  'Zero gravity': () => {
    s.gravity = 0
    s.drag = 0.5
    s.turbulence = 40
    s.power = 0.4
    s.lifetime = 60
  },
  'GPU workout': () => {
    s.count = 50000
    s.size = 12
    s.rays = 12
    s.sky = 'Studio'
    applyMaterial('Tinted plastic')
  },
}
function preset(name) {
  clear()
  const { cursor, always, button, stars, tool, sky, solid, resolution } = s
  s = structuredClone(defaults)
  presets[name]()
  Object.assign(s, { cursor, always, button, stars, tool, solid, resolution })
  if (name !== 'Solar storm' && name !== 'GPU workout') s.sky = sky
  s.colors = palettes[s.palette].slice()
  background()
  refresh()
  if (name === 'Classic pop' || name === 'Zero gravity') pop()
  else setRain(true)
}
let test = null
function stopTest(status) {
  test = null
  el('testStatus').textContent = status
  el('runTest').textContent = 'Start test'
}
el('runTest').onclick = () => {
  if (test) {
    stopTest('Canceled')
    clear()
    return
  }
  clear()
  setRain(true)
  test = { start: performance.now(), last: 0, durations: [], peak: 0 }
  el('runTest').textContent = 'Stop test'
  for (const key of ['avg', 'low', 'peak', 'pixels']) el(key).textContent = '–'
}
function sampleTest(now) {
  if (!test) return
  const t = (now - test.start) / 1000
  if (t < 2) {
    el('testStatus').textContent = 'Warming up…'
    return
  }
  if (test.last) test.durations.push(now - test.last)
  test.last = now
  test.peak = Math.max(test.peak, total())
  el('testStatus').textContent = 'Sampling · ' + Math.max(0, 10 - t).toFixed(1) + ' s left'
  if (t < 10 || !test.durations.length) return
  const sorted = test.durations.sort((a, b) => b - a)
  const rate = (times) => ((1000 * times.length) / times.reduce((a, b) => a + b, 0)).toFixed(1)
  el('avg').textContent = rate(sorted)
  el('low').textContent = rate(sorted.slice(0, Math.ceil(sorted.length / 100)))
  el('peak').textContent = fmt(test.peak)
  el('pixels').textContent = canvas.width + ' × ' + canvas.height
  stopTest(
    requests.length ? 'Finished with queued particles.' : 'Finished · ' + el('backend').textContent,
  )
  clear()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && test) {
    stopTest('Canceled while the tab was hidden.')
    clear()
  }
})
const menus = {
  File: {
    'Pop confetti': pop,
    'GPU benchmark': () => show('benchmark'),
    'Save PNG': () => el('snap').click(),
    'Clear particles': clear,
    'Reset all settings': () => el('reset').click(),
    'How to play': () => show('help'),
  },
  View: {
    ...Object.fromEntries(
      Object.entries(windows)
        .filter(([id]) => id !== 'help')
        .map(([id, title]) => [title, () => show(id)]),
    ),
    'Toggle controls': hide,
    'Reset layout': () => {
      document.body.classList.remove('hidden')
      layout(true)
    },
  },
  Presets: Object.fromEntries(Object.keys(presets).map((k) => [k, () => preset(k)])),
  Help: { 'How to play': () => show('help'), 'Renderer info': () => show('settings') },
}
function closeMenu() {
  $('.menu')?.remove()
  $('nav .open')?.classList.remove('open')
}
for (const [title, items] of Object.entries(menus)) {
  const b = document.createElement('button')
  b.textContent = title
  $('nav').append(b)
  b.onclick = () => {
    const was = b.classList.contains('open')
    closeMenu()
    if (was) return
    b.classList.add('open')
    const menu = document.createElement('div')
    menu.className = 'menu'
    for (const [label, action] of Object.entries(items)) {
      const option = document.createElement('button')
      option.textContent = label
      option.onclick = () => {
        closeMenu()
        action()
      }
      menu.append(option)
    }
    document.body.append(menu)
    menu.style.left = Math.min(b.getBoundingClientRect().x, innerWidth - menu.offsetWidth - 2) + 'px'
  }
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMenu()
    releaseCursor()
  }
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  if (e.key === ' ') {
    e.preventDefault()
    if (e.target === el('count')) e.target.blur()
    pop()
    return
  }
  if (e.target.matches('input[type=text],select')) return
  const action = { p: () => pause(), c: clear, h: hide }[e.key.toLowerCase()]
  if (action) {
    e.preventDefault()
    action()
  }
})
for (const id of ['scenes', 'cursors']) {
  const button = document.createElement('button')
  button.textContent = windows[id]
  button.onclick = () => {
    closeMenu()
    show(id)
  }
  $('nav').insertBefore(button, $('nav').lastElementChild)
}
let dragPointer = null
function stopForce() {
  dragPointer = null
  pointer[2] = 0
  el('brush').style.display = 'none'
}
function overScene(target) {
  return !target.closest('.win,header,#dock,.menu')
}
function point(x, y) {
  pointer = [x, y, s.tool]
  Object.assign(el('brush').style, {
    display: 'block',
    left: x + 'px',
    top: y + 'px',
    width: s.radius * 2 + 'px',
    height: s.radius * 2 + 'px',
  })
}
window.addEventListener('pointerdown', (e) => {
  if (captured()) return
  if (!e.target.closest('nav,.menu')) closeMenu()
  if (!overScene(e.target) || e.button !== 0 || !e.isPrimary) return stopForce()
  if (e.target.closest('#pop') && !s.always) return
  dragPointer = e.pointerId
  point(e.clientX, e.clientY)
})
window.addEventListener('pointermove', (e) => {
  if (captured()) return
  if (!e.isPrimary) return
  if (dragPointer === e.pointerId || (s.always && overScene(e.target) && !e.buttons))
    point(e.clientX, e.clientY)
  else if (pointer[2]) stopForce()
})
window.addEventListener('pointerup', (e) => {
  if (captured()) return
  if (!e.isPrimary) return
  dragPointer = null
  if (s.always && overScene(e.target)) point(e.clientX, e.clientY)
  else stopForce()
})
document.documentElement.addEventListener('pointerleave', (e) => {
  if (captured()) return
  if (e.pointerType !== 'touch') stopForce()
})
for (const type of ['pointercancel', 'blur']) window.addEventListener(type, stopForce)
let narrow = innerWidth <= 720
window.addEventListener('resize', () => {
  const mobile = innerWidth <= 720
  if (mobile !== narrow) {
    captureLayout()
    narrow = mobile
    restoreLayout()
    scheduleSave()
  } else layout()
  dirty = true
  closeMenu()
  moveCapturedCursor(0, 0)
  background()
})
function clock() {
  $('time').textContent = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}
clock()
setInterval(clock, 10000)
for (const node of $$('[data-icon]')) {
  node.innerHTML = icon(node.dataset.icon)
  if (node.title) node.setAttribute('aria-label', node.title)
}
for (let i = 0; i < 32; i++) {
  const star = document.createElement('i'),
    size = [9, 12, 18, 23][i % 4]
  star.style.cssText = `left:${(i * 61.82 + 24 + 6 * Math.cos(i * 1.4)) % 98}%;top:${((i * 29.1 + 14 + 7 * Math.sin(i * 2.7)) % 73) + 6}%;width:${size}px;height:${size}px;animation-delay:-${i * 0.27}s`
  el('stars').append(star)
}
// Each screen size has its own arrangement. Pop-up panels remember positions
// but open only when requested, so the scene is visible on the next visit.
let saveTimer,
  resetInProgress = false,
  saveWarning = false
let layouts = {}
function captureLayout() {
  const items = {}
  for (const win of [...$$('.win'), dock]) {
    items[win.id] = {
      hidden: win.hidden,
      folded: win.classList.contains('collapsed'),
      x: win.dataset.moved ? parseFloat(win.style.left) / innerWidth : null,
      y: win.dataset.moved ? parseFloat(win.style.top) / innerHeight : null,
      z: Number(win.style.zIndex),
    }
  }
  layouts[narrow ? 'mobile' : 'desktop'] = { items, hidden: document.body.classList.contains('hidden') }
}
function restoreLayout() {
  document.body.classList.remove('hidden')
  layout(true)
  const saved = layouts[narrow ? 'mobile' : 'desktop']
  if (!saved?.items) return
  for (const win of [...$$('.win'), dock]) {
    const item = saved.items[win.id]
    if (!item) continue
    if (defaultPanels.includes(win.id)) win.hidden = item.hidden === true
    if (item.folded === true) {
      if (win === dock) {
        dock.classList.add('collapsed')
        el('fold').textContent = '+'
        el('fold').title = 'Expand toolbar'
      } else toggle(win)
    }
    if (Number.isFinite(item.x) && Number.isFinite(item.y)) {
      win.dataset.moved = 'yes'
      win.style.transform = 'none'
      win.style.bottom = 'auto'
      win.style.left = clamp(item.x, 0, 1) * innerWidth + 'px'
      win.style.top = clamp(item.y, 0, 1) * innerHeight + 'px'
    }
    if (Number.isInteger(item.z) && item.z > 0 && item.z < 90000) {
      win.style.zIndex = item.z
      z = Math.max(z, item.z)
    }
  }
  layout()
  if (saved.hidden === true) document.body.classList.add('hidden')
}
function savePreferences() {
  clearTimeout(saveTimer)
  saveTimer = null
  if (resetInProgress) return
  captureLayout()
  const input = el('count').value.replace(/[,\s]/g, '')
  const count = /^\d+$/.test(input) ? input : String(s.count)
  try {
    writePreferences({
      settings: { ...s, count },
      rain: rain && !test,
      paused,
      sound,
      speed: el('speed').value,
      layout: layouts,
    })
  } catch {
    if (!saveWarning) toast('This browser could not save settings locally.')
    saveWarning = true
  }
}
function scheduleSave() {
  if (resetInProgress) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(savePreferences, 100)
}
function clearSavedSettings() {
  clearTimeout(saveTimer)
  saveTimer = null
  layouts = {}
  resetInProgress = true
  setTimeout(() => (resetInProgress = false), 0)
  try {
    writePreferences(null)
    toast('Default settings restored.')
  } catch {
    toast('Reset for this visit. Browser storage is unavailable.')
  }
}
function restoreSettings() {
  const saved = readPreferences(defaults, cursors)
  s = saved.settings
  if (saved.layout && typeof saved.layout === 'object') layouts = saved.layout
  sound = saved.sound
  el('sound').innerHTML = icon(sound ? 'sound' : 'mute')
  el('speed').value = saved.speed
  rain = saved.rain
  refresh()
  restoreLayout()
  if (rain) {
    request(1)
    if (saved.paused) {
      pause(true)
      toast('Rain is paused. Press Play or P to resume.')
    }
  } else if (!matchMedia('(prefers-reduced-motion: reduce)').matches) request(2, previewCount())
}
document.fonts.ready.then(() => layout())

const graph = el('graph').getContext('2d')
let lastCount = -1,
  lastQueued = -1
let stamp = performance.now(),
  last = stamp,
  frames = 0,
  history = []
function stats(now) {
  const delta = now - stamp
  if (delta < 180) return
  const fps = (frames * 1000) / delta
  history.push(fps)
  if (history.length > 96) history.shift()
  el('fps').textContent = Math.round(fps)
  el('ms').textContent = frames ? (delta / frames).toFixed(1) + ' ms' : '–'

  el('gpuTime').textContent = total() && engine.gpuTime != null ? engine.gpuTime.toFixed(2) + ' ms' : '–'
  frames = 0
  stamp = now
  graph.clearRect(0, 0, 480, 170)
  graph.fillStyle = '#123734'
  for (let i = 0; i < 480; i += 30) graph.fillRect(i, 0, 1, 170)
  for (let i = 0; i < 170; i += 24) graph.fillRect(0, i, 480, 1)
  const scale = Math.max(65, ...history)
  graph.beginPath()
  history.forEach((f, i) =>
    graph.lineTo((i * 480) / Math.max(1, history.length - 1), 168 - (f * 91) / scale),
  )
  graph.lineWidth = 3
  graph.strokeStyle = '#49fc79'
  graph.stroke()
  graph.lineTo(480, 170)
  graph.lineTo(0, 170)
  graph.fillStyle = '#26ef5c20'
  graph.fill()
}
function frame(now) {
  requestAnimationFrame(frame)
  if (!engine.ready()) return
  const frameMs = now - last
  const dt = paused ? 0 : clamp(frameMs / 1000, 0, 0.05) * parseFloat(el('speed').value)
  last = now
  time += dt
  const resizing = paused && requests[0]?.editWhilePaused
  if (paused && !dirty && !resizing) return
  if (!paused) {
    for (const b of batches) b.age += dt
    if (batches.some((b) => !b.mode && b.age > s.lifetime)) release((b) => !b.mode && b.age > s.lifetime)
  }
  if (dirty || resizing || (!paused && (requests.length || batches.length))) {
    if (!paused || resizing) allocate(now, frameMs)
    const ratio = Math.min(
      (devicePixelRatio * s.resolution) / 100,
      8192 / Math.max(innerWidth, innerHeight),
    )
    const w = Math.round(innerWidth * ratio),
      h = Math.round(innerHeight * ratio)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    engine.render(batches, s, pointer, dt, time, ratio)
    const count = total()
    if (count !== lastCount || lastQueued !== requests.length) {
      lastCount = count
      lastQueued = requests.length
      el('active').textContent = fmt(count) + (requests.length ? ' +…' : '')
      el('active').title = requests.length
        ? fmt(requests.reduce((n, r) => n + r.count, 0n)) +
          ' queued. Loading slows under heavy GPU load.'
        : 'Simulated particles'
    }
    if (snap) snapshot()
    dirty = false
  }
  sampleTest(now)
  frames++
  stats(now)
}
function previewCount() {
  return clamp(Math.round((innerWidth * innerHeight) / 8900), 65, 275)
}
function rendererInfo() {
  $$('.gpuTiming').forEach((item) => (item.hidden = !engine.timers))
  layout()
  el('backend').textContent = engine.gpu ? 'WebGPU RT' : 'Canvas 2D'
  $('#engine span').textContent = engine.gpu ? 'WebGPU' : 'Canvas 2D'
  el('engine').classList.toggle('cpu', !engine.gpu)
  el('gpuInfo').textContent = engine.gpu
    ? 'WebGPU compute and per-flake ray tracing. Large counts load in batches. A +… means particles are queued. Loading waits when frames exceed 100 ms.'
    : 'WebGPU unavailable. Canvas 2D approximates motion and shading without optical ray effects. Compatibility budget of ' +
      fmt(engine.limit) +
      ' pieces.'
}
function fallback(error) {
  console.warn('WebGPU unavailable', error)
  if (engine && !engine.gpu) return
  if (engine) {
    clear()
    rain = false
    refresh()
    toast('GPU device lost. Switched to Canvas 2D.')
  }
  const replacement = canvas.cloneNode()
  canvas.replaceWith(replacement)
  canvas = replacement
  engine = cpuEngine(canvas)
  rendererInfo()
}
restoreSettings()
for (const event of ['input', 'change', 'click', 'dblclick'])
  window.addEventListener(event, scheduleSave)
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) scheduleSave()
})
window.addEventListener('pagehide', () => {
  if (saveTimer) savePreferences()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && saveTimer) savePreferences()
})
background()
await Promise.allSettled($$('#pop img').map((img) => img.decode()))
try {
  engine = await gpuEngine(canvas, fallback)
} catch (error) {
  fallback(error)
}
rendererInfo()
background()
requestAnimationFrame(frame)
