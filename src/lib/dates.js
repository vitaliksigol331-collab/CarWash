// Дати за МІСЦЕВИМ часом (toISOString віддає UTC і після півночі показує "вчора")
export function toISO(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export const fromISO = (iso) => new Date(iso + 'T12:00:00')

export const todayISO = () => toISO(new Date())

export function addDays(iso, n) {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}

export const formatDate = (iso, options) => fromISO(iso).toLocaleDateString('uk-UA', options)

export function nowTime() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
