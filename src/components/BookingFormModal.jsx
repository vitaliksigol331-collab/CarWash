import { useMemo, useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'
import { SERVICES, BODY_TYPES } from '../lib/services'
import { priceKey } from './PriceListModal'
import { Button, Input, Select, Textarea, Modal } from './ui'

export const CARPET_SERVICE = 'Мийка килимків'
const CARPET_RATES = [100, 125, 150]

const fieldBox =
  'w-full flex items-center justify-between gap-2 bg-ink-900 border border-ink-600 rounded-xl px-3.5 py-2.5 text-sm text-left'

// initial: { id?, date, time, status, car_brand, body_type, price_note, client_name, phone, employee_ids, services: [{service, price}] }
export default function BookingFormModal({ initial, today, employees, priceList, onClose, onSubmit }) {
  const isEdit = Boolean(initial.id)
  const [form, setForm] = useState({
    date: initial.date,
    time: initial.time,
    status: initial.status,
    car_brand: initial.car_brand,
    body_type: initial.body_type,
    price_note: initial.price_note,
    client_name: initial.client_name,
    phone: initial.phone,
    employee_ids: initial.employee_ids,
  })
  // { [service]: priceString }
  const [selected, setSelected] = useState(() => {
    const m = {}
    initial.services.forEach((s) => { m[s.service] = String(s.price ?? '') })
    return m
  })
  // Ціни, які змінено вручну (їх не перезаписує зміна типу кузова). Для існуючого запису — усі.
  const [touched, setTouched] = useState(() => {
    const m = {}
    initial.services.forEach((s) => { m[s.service] = true })
    return m
  })
  const [carpetLength, setCarpetLength] = useState('')
  const [carpetWidth, setCarpetWidth] = useState('')
  const [carpetRate, setCarpetRate] = useState(String(CARPET_RATES[0]))
  const [servicesOpen, setServicesOpen] = useState(!isEdit && initial.services.length === 0)
  const [employeesOpen, setEmployeesOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }))

  const priceFor = (service, bodyType) => {
    const listed = priceList[priceKey(service, bodyType)]
    return listed !== undefined ? String(listed) : ''
  }

  const carpetPrice = (length, width, rate) => {
    const price = (Number(length) || 0) * (Number(width) || 0) * Number(rate)
    return price > 0 ? price.toFixed(2) : ''
  }

  const toggleService = (service) => {
    setSelected((prev) => {
      const next = { ...prev }
      if (service in next) {
        delete next[service]
        setTouched((t) => {
          const nt = { ...t }
          delete nt[service]
          return nt
        })
        if (service === CARPET_SERVICE) {
          setCarpetLength('')
          setCarpetWidth('')
          setCarpetRate(String(CARPET_RATES[0]))
        }
      } else {
        next[service] = service === CARPET_SERVICE ? '' : priceFor(service, form.body_type)
      }
      return next
    })
  }

  const changePrice = (service, value) => {
    setTouched((t) => ({ ...t, [service]: true }))
    setSelected((prev) => ({ ...prev, [service]: value }))
  }

  const changeBodyType = (bodyType) => {
    set('body_type', bodyType)
    setSelected((prev) => {
      const next = { ...prev }
      Object.keys(next).forEach((service) => {
        if (service !== CARPET_SERVICE && !touched[service]) next[service] = priceFor(service, bodyType)
      })
      return next
    })
  }

  const changeCarpet = (field, value) => {
    const n = { length: carpetLength, width: carpetWidth, rate: carpetRate, [field]: value }
    if (field === 'length') setCarpetLength(value)
    if (field === 'width') setCarpetWidth(value)
    if (field === 'rate') setCarpetRate(value)
    if (!touched[CARPET_SERVICE]) {
      setSelected((prev) => ({ ...prev, [CARPET_SERVICE]: carpetPrice(n.length, n.width, n.rate) }))
    }
  }

  const changeDate = (date) => {
    setForm((f) => ({
      ...f,
      date,
      // майбутнє авто не може бути вже виконаним
      status: date > today && f.status === 'виконано' ? 'заплановано' : f.status,
    }))
  }

  const toggleEmployee = (id) =>
    setForm((f) => ({
      ...f,
      employee_ids: f.employee_ids.includes(id) ? f.employee_ids.filter((x) => x !== id) : [...f.employee_ids, id],
    }))

  const carpetArea = (Number(carpetLength) || 0) * (Number(carpetWidth) || 0)
  const serviceNames = Object.keys(selected)
  const total = useMemo(() => Object.values(selected).reduce((s, v) => s + (Number(v) || 0), 0), [selected])
  const future = form.date > today

  const statusOptions = isEdit
    ? [['заплановано', 'Очікується'], ['виконано', 'Виконано'], ['скасовано', 'Скасовано']]
    : [['заплановано', 'Очікується'], ['виконано', 'Виконано']]

  const statusStyle = {
    'заплановано': 'bg-aqua-400/15 border-aqua-400/50 text-aqua-400',
    'виконано': 'bg-foam-500/15 border-foam-400/50 text-foam-400',
    'скасовано': 'bg-coral-400/15 border-coral-400/50 text-coral-400',
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (serviceNames.length === 0) {
      alert('Обери хоча б одну послугу')
      setServicesOpen(true)
      return
    }
    setSaving(true)
    const ok = await onSubmit({
      ...form,
      car_brand: form.car_brand.trim(),
      client_name: form.client_name.trim(),
      phone: form.phone.trim(),
      price_note: form.price_note.trim(),
      services: serviceNames.map((service) => ({ service, price: Number(selected[service]) || 0 })),
    })
    if (!ok) setSaving(false) // при успіху вікно закривається саме
  }

  return (
    <Modal title={isEdit ? 'Редагувати запис' : 'Новий запис'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="block text-xs font-medium text-slate-400 mb-1.5">Статус</span>
          <div className={`grid gap-2 ${statusOptions.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
            {statusOptions.map(([value, label]) => {
              const disabled = value === 'виконано' && future
              const active = form.status === value
              return (
                <button
                  type="button"
                  key={value}
                  disabled={disabled}
                  onClick={() => set('status', value)}
                  className={`rounded-xl border px-2 py-2 text-sm font-semibold transition-colors disabled:opacity-30 ${
                    active ? statusStyle[value] : 'bg-ink-900 border-ink-600 text-slate-400 hover:border-ink-500'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            {form.status === 'виконано'
              ? 'Авто одразу потрапить у статистику, дохід і виплати.'
              : form.status === 'скасовано'
                ? 'Скасований запис не входить у статистику.'
                : 'Очікується — у статистику не входить, доки не позначиш «Виконано».'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input label="Дата" type="date" required value={form.date} onChange={(e) => changeDate(e.target.value)} />
          <Input label="Час" type="time" required value={form.time} onChange={(e) => set('time', e.target.value)} />
        </div>

        <Input
          label="Марка/модель авто"
          value={form.car_brand}
          onChange={(e) => set('car_brand', e.target.value)}
          placeholder="Наприклад, Toyota Camry"
        />

        <Select label="Тип кузова" value={form.body_type} onChange={(e) => changeBodyType(e.target.value)}>
          {BODY_TYPES.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </Select>

        <div>
          <span className="block text-xs font-medium text-slate-400 mb-1.5">Послуги</span>
          <button type="button" onClick={() => setServicesOpen((v) => !v)} className={fieldBox}>
            <span className={serviceNames.length ? 'text-slate-100' : 'text-slate-600'}>
              {serviceNames.length ? serviceNames.join(', ') : 'Обери одну чи кілька послуг'}
            </span>
            <ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${servicesOpen ? 'rotate-180' : ''}`} />
          </button>

          {servicesOpen && (
            <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto scrollbar-thin pr-1">
              {SERVICES.map((service) => {
                const checked = service in selected
                return (
                  <button
                    type="button"
                    key={service}
                    onClick={() => toggleService(service)}
                    className={`w-full flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                      checked
                        ? 'bg-aqua-400/10 border-aqua-400/40 text-white'
                        : 'bg-ink-900 border-ink-600 text-slate-300 hover:border-ink-500'
                    }`}
                  >
                    <span className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                      checked ? 'bg-aqua-400 border-aqua-400' : 'border-ink-500'
                    }`}>
                      {checked && <Check size={12} className="text-ink-950" />}
                    </span>
                    {service}
                  </button>
                )
              })}
            </div>
          )}

          {serviceNames.length > 0 && (
            <div className="mt-3 space-y-3">
              {serviceNames.map((service) => (
                <div key={service} className="pl-2 border-l-2 border-aqua-400/30">
                  {service === CARPET_SERVICE ? (
                    <div className="space-y-3">
                      <p className="text-xs font-medium text-slate-300">{service}</p>
                      <div className="grid grid-cols-2 gap-3">
                        <Input label="Довжина, м" type="number" min="0" step="0.1" value={carpetLength}
                          onChange={(e) => changeCarpet('length', e.target.value)} placeholder="2" />
                        <Input label="Ширина, м" type="number" min="0" step="0.1" value={carpetWidth}
                          onChange={(e) => changeCarpet('width', e.target.value)} placeholder="1.5" />
                      </div>
                      <Select label="Ціна за м²" value={carpetRate} onChange={(e) => changeCarpet('rate', e.target.value)}>
                        {CARPET_RATES.map((r) => (
                          <option key={r} value={r}>
                            {r} ₴/м²{r === CARPET_RATES[0] ? ' — звичайні' : r === CARPET_RATES[CARPET_RATES.length - 1] ? ' — дуже брудні' : ' — брудні'}
                          </option>
                        ))}
                      </Select>
                      {carpetArea > 0 && (
                        <p className="text-xs text-slate-500">Площа: {carpetArea.toFixed(2)} м² × {carpetRate} ₴</p>
                      )}
                      <Input label="Ціна за килимки, ₴" type="number" min="0" step="0.01" required
                        value={selected[service]} onChange={(e) => changePrice(service, e.target.value)} placeholder="0" />
                    </div>
                  ) : (
                    <Input label={`Ціна за "${service}", ₴`} type="number" min="0" step="0.01" required
                      value={selected[service]} onChange={(e) => changePrice(service, e.target.value)} placeholder="0" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {serviceNames.length > 0 && (
          <div className="flex items-center justify-between bg-ink-900 border border-ink-600 rounded-xl px-3.5 py-2.5">
            <span className="text-xs text-slate-400">Загальна ціна</span>
            <span className="font-mono font-bold text-foam-400">{total.toLocaleString('uk-UA')} ₴</span>
          </div>
        )}

        <Textarea
          label="Нотатка до ціни (необов'язково)"
          rows={2}
          value={form.price_note}
          onChange={(e) => set('price_note', e.target.value)}
          placeholder="Наприклад: знижка постійному клієнту, дуже брудне авто..."
        />

        <div>
          <span className="block text-xs font-medium text-slate-400 mb-1.5">Працівники (можна вказати пізніше)</span>
          {employees.length === 0 ? (
            <p className="text-xs text-slate-500">Ще немає жодного працівника — додай у вкладці "Працівники".</p>
          ) : (
            <>
              <button type="button" onClick={() => setEmployeesOpen((v) => !v)} className={fieldBox}>
                <span className={form.employee_ids.length ? 'text-slate-100' : 'text-slate-600'}>
                  {form.employee_ids.length
                    ? employees.filter((e) => form.employee_ids.includes(e.id)).map((e) => e.name).join(', ')
                    : 'Обери одного чи кількох працівників'}
                </span>
                <ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${employeesOpen ? 'rotate-180' : ''}`} />
              </button>
              {employeesOpen && (
                <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto scrollbar-thin pr-1">
                  {employees.map((emp) => {
                    const checked = form.employee_ids.includes(emp.id)
                    return (
                      <button
                        type="button"
                        key={emp.id}
                        onClick={() => toggleEmployee(emp.id)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                          checked
                            ? 'bg-aqua-400/10 border-aqua-400/40 text-white'
                            : 'bg-ink-900 border-ink-600 text-slate-300 hover:border-ink-500'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                            checked ? 'bg-aqua-400 border-aqua-400' : 'border-ink-500'
                          }`}>
                            {checked && <Check size={12} className="text-ink-950" />}
                          </span>
                          {emp.name}
                        </span>
                        <span className="text-xs text-slate-500">{emp.commission_percent}%</span>
                      </button>
                    )
                  })}
                </div>
              )}
              {form.employee_ids.length > 1 && (
                <p className="text-xs text-slate-500 mt-1.5">
                  Кожен обраний працівник отримає свій % від загальної ціни цього авто.
                </p>
              )}
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input label="Клієнт (необов'язково)" value={form.client_name} onChange={(e) => set('client_name', e.target.value)} />
          <Input label="Телефон (необов'язково)" type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
        </div>

        <Button type="submit" disabled={saving} className="w-full">
          {saving
            ? 'Збереження...'
            : form.status === 'виконано'
              ? (isEdit ? 'Зберегти' : 'Додати виконане авто')
              : isEdit ? 'Зберегти зміни' : 'Записати'}
        </Button>
      </form>
    </Modal>
  )
}
