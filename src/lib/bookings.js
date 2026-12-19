// У базі статус "очікується" зберігається як "заплановано" (його читає вкладка "Огляд")
export const STATUSES = [
  { value: 'заплановано', label: 'Очікується', className: 'bg-aqua-400/15 text-aqua-400' },
  { value: 'виконано', label: 'Виконано', className: 'bg-foam-500/15 text-foam-400' },
  { value: 'скасовано', label: 'Скасовано', className: 'bg-coral-400/15 text-coral-400' },
]

export const money = (n) => `${Number(n || 0).toLocaleString('uk-UA')} ₴`

// Послуги запису: [{ service, price }]. Старі записи мали лише одну послугу в полях service/price.
export function getServices(b) {
  if (Array.isArray(b.services) && b.services.length) {
    return b.services.map((s) => ({ service: s.service, price: Number(s.price) || 0 }))
  }
  if (b.service) return [{ service: b.service, price: Number(b.price) || 0 }]
  return []
}

export const sumServices = (services) => services.reduce((s, x) => s + (Number(x.price) || 0), 0)

export function errorText(error) {
  const msg = error?.message || String(error)
  if (/column|schema cache|booking_id|employee_ids|services|car_brand/i.test(msg)) {
    return 'База ще не оновлена. Виконай файл supabase/migration_09_merge_booking_workday.sql у Supabase → SQL Editor. (' + msg + ')'
  }
  return msg
}
