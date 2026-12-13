// Pointer Lock sends real mouse events to the canvas. Route them to the
// control beneath the drawn hotspot, keeping the original control as the
// owner of a drag until button-up.
const emit = (field, type) => field.dispatchEvent(new Event(type, { bubbles: true }))
const fieldAt = (target) => target?.closest('button,input,select') || target?.closest('label')?.control

function adjustSlider(field, x) {
  const rect = field.getBoundingClientRect()
  const fraction = Math.max(0, Math.min(1, (x - rect.left - 7) / (rect.width - 14)))
  const previous = field.value
  // The range input itself snaps to its configured step.
  field.valueAsNumber = Number(field.min) + fraction * (field.max - field.min)
  if (field.value !== previous) emit(field, 'input')
}

// Native select and color dialogs use the system pointer. Present these
// choices inside the page while the browser has the mouse locked.
function popup(field, className) {
  const menu = document.createElement('div')
  menu.className = 'menu ' + className
  document.body.append(menu)
  const rect = field.getBoundingClientRect()
  menu.style.minWidth = Math.max(150, rect.width) + 'px'
  return {
    menu,
    position() {
      menu.style.left = Math.max(2, Math.min(rect.left, innerWidth - menu.offsetWidth - 3)) + 'px'
      const below = rect.bottom + 2
      const top = below + menu.offsetHeight < innerHeight ? below : rect.top - menu.offsetHeight - 2
      menu.style.top = Math.max(2, top) + 'px'
    },
  }
}

function showOptions(field) {
  const { menu, position } = popup(field, 'locked-options')
  for (const option of field.options) {
    const item = document.createElement('button')
    item.textContent = option.textContent
    item.disabled = option.disabled
    item.classList.toggle('active', option.selected)
    item.onclick = () => {
      menu.remove()
      if (field.selectedIndex === option.index) return
      field.selectedIndex = option.index
      emit(field, 'input')
      emit(field, 'change')
    }
    menu.append(item)
  }
  position()
  menu.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
}

function showColor(field) {
  const { menu, position } = popup(field, 'locked-color')
  menu.innerHTML = `<div class="row"><span class="color-sample"></span><input type="text" aria-label="Hex color" maxlength="7" spellcheck="false"><button>Done</button></div>
    ${['Red', 'Green', 'Blue'].map((label) => `<label class="row">${label}<input type="range" min="0" max="255" aria-label="${label}"><output></output></label>`).join('')}`
  const hex = menu.querySelector('input[type=text]')
  const sliders = [...menu.querySelectorAll('input[type=range]')]
  function sync(value) {
    hex.value = value
    menu.querySelector('.color-sample').style.backgroundColor = value
    sliders.forEach((slider, i) => {
      slider.value = parseInt(value.slice(1 + i * 2, 3 + i * 2), 16)
      slider.style.setProperty('--v', (slider.value / 255) * 100 + '%')
      slider.nextElementSibling.textContent = slider.value
    })
    if (field.value !== value) {
      field.value = value
      emit(field, 'input')
    }
  }
  for (const slider of sliders)
    slider.oninput = () =>
      sync('#' + sliders.map((s) => s.valueAsNumber.toString(16).padStart(2, '0')).join(''))
  hex.oninput = () => {
    const value = hex.value.replace(/^#/, '')
    if (/^[a-f0-9]{6}$/i.test(value)) sync('#' + value.toLowerCase())
  }
  hex.onkeydown = (e) => {
    if (e.key === 'Enter') menu.remove()
  }
  hex.onblur = () => (hex.value = field.value)
  menu.querySelector('button').onclick = () => menu.remove()
  sync(field.value)
  position()
}

export function createLockedUI({ closeMenu, startDrag, raise, scheduleSave }) {
  let hovered, press, lastBar
  function hover(target) {
    const next = fieldAt(target)
    if (hovered === next) return
    hovered?.classList.remove('aimed')
    hovered = next
    hovered?.classList.add('aimed')
  }
  function down(target, x, y) {
    if (!target.closest('.menu,nav')) closeMenu()
    const field = fieldAt(target)
    if (document.activeElement !== field) document.activeElement?.blur()
    const win = target.closest('.win')
    if (win) raise(win)
    const handle = target.closest('.bar,.grip')
    if (handle && !field) {
      press = { handle, x, y, drag: startDrag(handle.parentElement, x, y) }
    } else if (field?.type === 'range' && target === field) {
      press = { slider: field, initial: field.value }
      field.focus({ preventScroll: true })
      adjustSlider(field, x)
    } else if (field?.type === 'text') {
      field.focus({ preventScroll: true })
      field.select()
      press = {}
    } else {
      press = { field }
      field?.classList.add('pushed')
    }
  }
  function move(target, x, y) {
    hover(target)
    if (!press) return
    if (press.slider) adjustSlider(press.slider, x)
    if (press.drag && (press.moved || Math.hypot(x - press.x, y - press.y) > 2)) {
      press.moved = true
      press.drag(x, y)
    }
  }
  function up(target, x, y) {
    if (!press) return
    const action = press
    press = null
    const { field, handle, slider } = action
    field?.classList.remove('pushed')
    if (slider) {
      if (slider.value !== action.initial) emit(slider, 'change')
    } else if (handle) {
      if (action.moved) {
        lastBar = null
        scheduleSave()
      } else if (handle.matches('.bar')) {
        const now = performance.now()
        if (
          lastBar?.handle === handle &&
          now - lastBar.time < 450 &&
          Math.hypot(lastBar.x - x, lastBar.y - y) < 6
        ) {
          handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
          lastBar = null
        } else lastBar = { handle, time: now, x, y }
      }
    } else if (field && field === fieldAt(target) && !field.disabled) {
      if (field.matches('select')) showOptions(field)
      else if (field.type === 'color') showColor(field)
      else if (field.type === 'range') field.focus({ preventScroll: true })
      else field.click()
    }
  }
  function reset() {
    hover(null)
    press?.field?.classList.remove('pushed')
    if (press?.slider && press.slider.value !== press.initial) emit(press.slider, 'change')
    if (press?.moved) scheduleSave()
    press = lastBar = null
    closeMenu()
  }
  return {
    down,
    move,
    up,
    reset,
    get busy() {
      return !!press
    },
  }
}
