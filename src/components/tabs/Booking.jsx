import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2, Pencil, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, Button, Input, Select, Modal, Loading } from '../ui'
import { SERVICES } from '../../lib/services'

// Дати рахуємо за місцевим часом (toISOString дає UTC і після півночі показував би "вчора")
function toISO(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}
const fromISO = (iso) => new Date(iso + 'T12:00:00')
const todayISO = () => toISO(new Date())
function addDays(iso, n) {
  const d = fromISO(iso)
  d.setDate(d.getDate() + n)
  return toISO(d)
}
const fmt = (iso, options) => fromISO(iso).toLocaleDateString('uk-UA', options)
const money = (n) => `${Number(n).toLocaleString('uk-UA')} ₴`

// У базі статус "очікується" зберігається як "заплановано" (його використовує вкладка "Огляд")
const STATUSES = [
  { value: 'заплановано', label: 'Очікується', className: 'bg-aqua-400/15 text-aqua-400' },
  { value: 'виконано', label: 'Виконано', className: 'bg-foam-500/15 text-foam-400' },
  { value: 'скасовано', label: 'Скасовано', className: 'bg-coral-400/15 text-coral-400' },
]

const COLUMNS = 'lg:grid-cols-[72px_minmax(0,1.2fr)_minmax(0,1.2fr)_100px_140px_72px]'

const emptyForm = (date) => ({
  booking_date: date,
  booking_time: '',
  service: SERVICES[0],
  car_brand: '',
  price: '',
  client_name: '',
  phone: '',
})

function errorText(error) {
  if (/car_brand|price/.test(error.message)) {
    return 'База ще не оновлена. Виконай файл supabase/migration_08_booking_car_price.sql у Supabase → SQL Editor.'
  }
  return error.message
}

export default function Booking() {
  const { storeId } = useAuth()
  const [today, setToday] = useState(todayISO)
  const [date, setDate] = useState(todayISO)
  const [rows, setRows] = useState([])
  const [counts, setCounts] = useState({}) // { 'YYYY-MM-DD': кількість записів }
  const [unmarked, setUnmarked] = useState([]) // дати минулих записів без позначки
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [form, setForm] = useState(null) // null = вікно закрите
  const [saving, setSaving] = useState(false)
  const requestRef = useRef(0)

  // Якщо вкладка залишилась відкритою до наступного дня — переходимо на новий день
  useEffect(() => {
    const check = () => {
      const now = todayISO()
      if (now === today) return
      setDate((d) => (d === today ? now : d))
      setToday(now)
    }
    const timer = setInterval(check, 60000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [today])

  async function load(showSpinner = false) {
    const request = ++requestRef.current
    if (showSpinner) setLoading(true)
    const [day, upcoming, past] = await Promise.all([
      supabase
        .from('bookings')
        .select('*')
        .eq('store_id', storeId)
        .eq('booking_date', date)
        .order('booking_time', { ascending: true }),
      supabase
        .from('bookings')
        .select('booking_date')
        .eq('store_id', storeId)
        .gte('booking_date', today)
        .neq('status', 'скасовано'),
      supabase
        .from('bookings')
        .select('booking_date')
        .eq('store_id', storeId)
        .lt('booking_date', today)
        .eq('status', 'заплановано')
        .order('booking_date', { ascending: false }),
    ])
    if (request !== requestRef.current) return // вже обрали інший день

    const error = day.error || upcoming.error || past.error
    setLoadError(error ? errorText(error) : '')
    setRows(day.data ?? [])
    const map = {}
    ;(upcoming.data ?? []).forEach((b) => {
      map[b.booking_date] = (map[b.booking_date] || 0) + 1
    })
    setCounts(map)
    setUnmarked((past.data ?? []).map((b) => b.booking_date))
    setLoading(false)
  }

  useEffect(() => {
    if (storeId) load(true)
  }, [storeId, date, today])

  const openNew = () => setForm(emptyForm(date))

  const openEdit = (b) =>
    setForm({
      id: b.id,
      booking_date: b.booking_date,
      booking_time: b.booking_time?.slice(0, 5) ?? '',
      service: b.service || SERVICES[0],
      car_brand: b.car_brand || '',
      price: b.price ?? '',
      client_name: b.client_name || '',
      phone: b.phone || '',
    })

  const field = (name) => ({
    value: form[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  })

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    const values = {
      booking_date: form.booking_date,
      booking_time: form.booking_time,
      service: form.service,
      car_brand: form.car_brand.trim() || null,
      price: form.price === '' ? null : Number(form.price),
      client_name: form.client_name.trim(),
      phone: form.phone.trim() || null,
    }
    const { error } = form.id
      ? await supabase.from('bookings').update(values).eq('id', form.id)
      : await supabase.from('bookings').insert({ ...values, store_id: storeId, status: 'заплановано' })
    setSaving(false)
    if (error) {
      alert('Не вдалося зберегти запис. ' + errorText(error))
      return
    }
    setForm(null)
    // Одразу показуємо той день, на який записали
    if (values.booking_date !== date) setDate(values.booking_date)
    else load()
  }

  const setStatus = async (id, status) => {
    const { error } = await supabase.from('bookings').update({ status }).eq('id', id)
    if (error) alert('Не вдалося змінити статус. ' + error.message)
    load()
  }

  const handleDelete = async (id) => {
    if (!confirm('Видалити запис?')) return
    const { error } = await supabase.from('bookings').delete().eq('id', id)
    if (error) alert('Не вдалося видалити запис. ' + error.message)
    load()
  }

  // Смуга днів: два тижні наперед + пізніші дати, на які вже є записи
  const nextDays = Array.from({ length: 14 }, (_, i) => addDays(today, i))
  const laterDays = Object.keys(counts).filter((d) => d > nextDays[13]).sort()
  const strip = [...nextDays, ...laterDays]

  const dayTitle =
    date === today ? 'Сьогодні' : date === addDays(today, 1) ? 'Завтра' : date === addDays(today, -1) ? 'Вчора' : null

  const waiting = rows.filter((b) => b.status === 'заплановано').length
  const done = rows.filter((b) => b.status === 'виконано')
  const doneSum = done.reduce((s, b) => s + Number(b.price || 0), 0)
  const sameTime =
    form && !form.id && form.booking_date === date &&
    rows.some((b) => b.status !== 'скасовано' && b.booking_time?.slice(0, 5) === form.booking_time)

  const arrow = 'p-2.5 rounded-xl bg-ink-800 border border-ink-600 text-slate-300 hover:bg-ink-700'

  return (
    <div>
      <PageHeader
        title="Запис"
        subtitle="Окрема таблиця на кожен день"
        action={
          <Button onClick={openNew} className="w-full sm:w-auto">
            <Plus size={16} /> Новий запис
          </Button>
        }
      />

      {unmarked.length > 0 && (
        <button
          onClick={() => setDate(unmarked[0])}
          className="w-full flex items-center gap-3 text-left mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-slate-200"
        >
          <AlertCircle size={18} className="text-amber-400 shrink-0" />
          <span>
            Записів з минулих днів без позначки: {unmarked.length}.{' '}
            <span className="text-amber-400 font-semibold">
              Відкрити {fmt(unmarked[0], { day: 'numeric', month: 'long' })}
            </span>
          </span>
        </button>
      )}

      <div className="flex gap-2 overflow-x-auto scrollbar-thin pb-2 mb-4">
        {strip.map((d) => (
          <button
            key={d}
            onClick={() => setDate(d)}
            aria-pressed={d === date}
            className={`shrink-0 w-16 rounded-xl border py-2 text-center transition-colors ${
              d === date
                ? 'bg-aqua-400 border-aqua-400 text-ink-950'
                : 'bg-ink-800 border-ink-600 text-slate-300 hover:border-aqua-400/50'
            }`}
          >
            <span className="block text-[11px]">{fmt(d, { weekday: 'short' })}</span>
            <span className="block font-mono font-bold text-sm">{fmt(d, { day: '2-digit', month: '2-digit' })}</span>
            <span className={`block text-[11px] font-semibold ${d === date ? '' : counts[d] ? 'text-aqua-400' : 'text-slate-600'}`}>
              {counts[d] ? `${counts[d]} авто` : '–'}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="text-lg font-display font-bold text-white">
          {dayTitle ? `${dayTitle}, ` : ''}
          {fmt(date, { weekday: dayTitle ? undefined : 'long', day: 'numeric', month: 'long' })}
        </h2>
        <div className="flex items-center gap-2">
          <button onClick={() => setDate(addDays(date, -1))} className={arrow} aria-label="Попередній день">
            <ChevronLeft size={16} />
          </button>
          <input
            type="date"
            aria-label="Обрати дату"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="bg-ink-800 border border-ink-600 rounded-xl px-3 py-2 text-sm text-slate-100 outline-none focus:border-aqua-400 [color-scheme:dark]"
          />
          <button onClick={() => setDate(addDays(date, 1))} className={arrow} aria-label="Наступний день">
            <ChevronRight size={16} />
          </button>
          {date !== today && (
            <Button variant="ghost" onClick={() => setDate(today)}>Сьогодні</Button>
          )}
        </div>
      </div>

      {loadError && <p className="mb-3 text-sm text-coral-400">Помилка завантаження. {loadError}</p>}

      {loading ? (
        <Loading />
      ) : (
        <div className="bg-ink-800 border border-ink-600 rounded-2xl overflow-hidden">
          <div className={`hidden lg:grid ${COLUMNS} gap-3 px-4 py-3 border-b border-ink-600 text-xs font-semibold text-slate-400`}>
            <span>Час</span>
            <span>Послуга</span>
            <span>Марка авто</span>
            <span className="text-right">Ціна</span>
            <span>Статус</span>
            <span />
          </div>

          {rows.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-500">На цей день ще нікого не записано.</p>
          )}

          <div className="divide-y divide-ink-700">
            {rows.map((b) => {
              const status = STATUSES.find((s) => s.value === b.status) || STATUSES[0]
              const cancelled = b.status === 'скасовано'
              const client = [b.client_name, b.phone].filter(Boolean)
              return (
                <div
                  key={b.id}
                  className={`grid grid-cols-[56px_minmax(0,1fr)_auto] ${COLUMNS} items-center gap-x-3 gap-y-1 px-4 py-3 text-sm`}
                >
                  <span className={`font-mono font-bold ${cancelled ? 'text-slate-500 line-through' : 'text-white'}`}>
                    {b.booking_time?.slice(0, 5)}
                  </span>
                  <span className={`break-words ${cancelled ? 'text-slate-500' : 'text-slate-100'}`}>{b.service}</span>
                  <div className="col-start-2 row-start-2 lg:col-start-auto lg:row-start-auto min-w-0">
                    <p className={`break-words ${cancelled ? 'text-slate-500' : 'text-slate-300'}`}>{b.car_brand || '—'}</p>
                    {client.length > 0 && (
                      <p className="text-xs text-slate-500 break-words">
                        {b.client_name}{client.length === 2 ? ', ' : ''}
                        {b.phone && <a href={`tel:${b.phone}`} className="hover:text-aqua-400">{b.phone}</a>}
                      </p>
                    )}
                  </div>
                  <span className={`col-start-3 row-start-1 lg:col-start-auto lg:row-start-auto text-right font-mono ${cancelled ? 'text-slate-500' : 'text-white'}`}>
                    {b.price != null ? money(b.price) : '—'}
                  </span>
                  <select
                    aria-label="Статус"
                    value={status.value}
                    onChange={(e) => setStatus(b.id, e.target.value)}
                    className={`col-start-2 justify-self-start lg:col-start-auto lg:justify-self-stretch mt-1 lg:mt-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-aqua-400/40 cursor-pointer ${status.className}`}
                  >
                    {STATUSES.map((s) => (
                      <option key={s.value} value={s.value} className="bg-ink-900 text-slate-100">{s.label}</option>
                    ))}
                  </select>
                  <div className="col-start-3 justify-self-end flex lg:col-start-auto">
                    <button onClick={() => openEdit(b)} title="Редагувати" aria-label="Редагувати" className="p-2 rounded-lg text-slate-500 hover:text-aqua-400 hover:bg-ink-700">
                      <Pencil size={16} />
                    </button>
                    <button onClick={() => handleDelete(b.id)} title="Видалити" aria-label="Видалити" className="p-2 rounded-lg text-slate-500 hover:text-coral-400 hover:bg-ink-700">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          <button
            onClick={openNew}
            className="w-full flex items-center gap-2 px-4 py-3 border-t border-ink-700 text-sm font-semibold text-aqua-400 hover:bg-ink-700/50"
          >
            <Plus size={16} /> Додати запис
          </button>

          {rows.length > 0 && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 py-3 border-t border-ink-600 bg-ink-900/60 text-sm text-slate-400">
              <span>Очікується: <b className="text-aqua-400">{waiting}</b></span>
              <span>Виконано: <b className="text-foam-400">{done.length}</b></span>
              <span>Сума виконаних: <b className="text-white font-mono">{money(doneSum)}</b></span>
            </div>
          )}
        </div>
      )}

      {form && (
        <Modal title={form.id ? 'Редагувати запис' : 'Новий запис'} onClose={() => setForm(null)}>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Input label="Дата" type="date" required {...field('booking_date')} />
              <Input label="Час" type="time" required {...field('booking_time')} />
            </div>
            {sameTime && <p className="text-xs text-amber-400">На цей час уже є запис.</p>}
            <Select label="Послуга" {...field('service')}>
              {SERVICES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
            <Input label="Марка авто" required {...field('car_brand')} placeholder="Наприклад, Toyota Camry" />
            <Input label="Ціна, ₴" type="number" min="0" step="any" inputMode="decimal" {...field('price')} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Клієнт (необов'язково)" {...field('client_name')} />
              <Input label="Телефон (необов'язково)" type="tel" {...field('phone')} />
            </div>
            <Button type="submit" disabled={saving} className="w-full">
              {saving ? 'Збереження...' : form.id ? 'Зберегти зміни' : 'Записати'}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  )
}
