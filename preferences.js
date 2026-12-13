// Store only settings, never live particle buffers, benchmark runs or browser state.
const key = 'confetti.exe.preferences.v1'
const color = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
const element = (id) => document.getElementById(id)

export function readPreferences(defaults, cursors) {
  const settings = structuredClone(defaults)
  const result = { settings, sound: true, speed: '1×', rain: false, paused: false, layout: null }
  try {
    const data = JSON.parse(localStorage.getItem(key))
    if (!data?.settings) return result
    for (const [id, initial] of Object.entries(defaults)) {
      const value = data.settings[id]
      const field = element(id)
      if (id === 'count') {
        if (typeof value === 'string' && /^\d+$/.test(value)) settings.count = BigInt(value)
      } else if (id === 'solid') {
        if (color(value)) settings.solid = value
      } else if (id === 'colors') {
        if (Array.isArray(value) && value.length === initial.length && value.every(color))
          settings.colors = value
      } else if (id === 'cursor') {
        if (typeof value === 'string' && Object.hasOwn(cursors, value)) settings.cursor = value
      } else if (id === 'shape' || id === 'tool') {
        const valid =
          id === 'shape' ? value >= 0 && value < field.options.length : value >= 1 && value <= 4
        if (Number.isInteger(value) && valid) settings[id] = value
      } else if (typeof initial === 'boolean') {
        if (typeof value === 'boolean') settings[id] = value
      } else if (field?.type === 'range' && Number.isFinite(value)) {
        field.value = value
        settings[id] = field.valueAsNumber
      } else if (field?.options && [...field.options].some((option) => option.value === value)) {
        settings[id] = value
      }
    }
    if ([...element('speed').options].some((opt) => opt.value === data.speed)) result.speed = data.speed
    result.sound = data.sound !== false
    result.rain = data.rain === true
    result.paused = result.rain && (data.paused === true || settings.count > 1000000)
    result.layout = data.layout
  } catch {
    // A private browser or an invalid old record must not prevent startup.
  }
  return result
}
export function writePreferences(value) {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, JSON.stringify(value))
}
