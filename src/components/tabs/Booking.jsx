import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus, Trash2, Pencil, ChevronLeft, ChevronRight, AlertCircle, Tag, Check, Hourglass,
} from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../context/AuthContext'
import { BODY_TYPES } from '../../lib/services'
import { todayISO, addDays, formatDate, nowTime } from '../../lib/dates'
import { STATUSES, money, getServices, sumServices, errorText } from '../../lib/bookings'
import { PageHeader, Card, StatCard, Button, Modal, Loading, Badge } from '../ui'
import BookingFormModal from '../BookingFormModal'
import PriceListModal, { priceKey } from '../PriceListModal'

const DESKTOP = 'xl:grid-cols-[64px_minmax(0,1.2fr)_minmax(0,1.5fr)_110px_150px_72px]'

export default function Booking() {
  const { storeId } = useAuth()
  const [today, setToday] = useState(todayISO)
  const [date, setDate] = useState(todayISO)

  const [bookings, setBookings] = useState([])
  const [entries, setEntries] = useState([]) // авто дня зі статистики (car_entries)
  const [servicesByEntry, setServicesByEntry] = useState({})
  const [employeesByEntry, setEmployeesByEntry] = useState({})
  const [dayExpenses, setDayExpenses] = useState(0)
  const [history, setHistory] = useState([])
  const [counts, setCounts] = useState({})
  const [unmarked, setUnmarked] = useState([])
  const [employees, setEmployees] = useState([])
  const [priceList, setPriceList] = useState({})

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [formInitial, setFormInitial] = useState(null) // null = форма закрита
  const [pickFor, setPickFor] = useState(null) // запис, для якого обираємо працівників
  const [priceModalOpen, setPriceModalOpen] = useState(false)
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

  async function loadRefs() {
    const [{ data: emps }, { data: prices }] = await Promise.all([
      supabase.from('employees').select('id, name, commission_percent, active')
        .eq('store_id', storeId).eq('active', true).order('name'),
      supabase.from('price_list').select('service, body_type, price').eq('store_id', storeId),
    ])
    setEmployees(emps ?? [])
    const map = {}
    ;(prices ?? []).forEach((r) => { map[priceKey(r.service, r.body_type)] = r.price })
    setPriceList(map)
  }

  async function loadDay(showSpinner = false) {
    const request = ++requestRef.current
    if (showSpinner) setLoading(true)
    const [day, ent, svc, emp, exp, hist, upcoming, past] = await Promise.all([
      supabase.from('bookings').select('*').eq('store_id', storeId).eq('booking_date', date)
        .order('booking_time', { ascending: true }),
      supabase.from('car_entries').select('*').eq('store_id', storeId).eq('entry_date', date),
      supabase.from('car_entry_services').select('car_entry_id, service, price')
        .eq('store_id', storeId).eq('entry_date', date),
      supabase.from('car_entry_employees')
        .select('car_entry_id, employee_id, employee_name_snapshot, commission_percent_snapshot, commission_amount')
        .eq('store_id', storeId).eq('entry_date', date),
      supabase.from('expense_entries').select('amount').eq('store_id', storeId).eq('expense_date', date),
      supabase.from('work_days').select('date, revenue, cars_washed').eq('store_id', storeId)
        .order('date', { ascending: false }).limit(14),
      supabase.from('bookings').select('booking_date').eq('store_id', storeId)
        .gte('booking_date', today).neq('status', 'скасовано'),
      supabase.from('bookings').select('booking_date').eq('store_id', storeId)
        .lt('booking_date', today).eq('status', 'заплановано')
        .order('booking_date', { ascending: false }),
    ])
    if (request !== requestRef.current) return // вже обрали інший день

    const error = [day, ent, svc, emp, exp, hist, upcoming, past].find((r) => r.error)?.error
    setLoadError(error ? errorText(error) : '')
    setBookings(day.data ?? [])
    setEntries(ent.data ?? [])

    const sg = {}
    ;(svc.data ?? []).forEach((r) => { (sg[r.car_entry_id] ||= []).push(r) })
    setServicesByEntry(sg)
    const eg = {}
    ;(emp.data ?? []).forEach((r) => { (eg[r.car_entry_id] ||= []).push(r) })
    setEmployeesByEntry(eg)

    setDayExpenses((exp.data ?? []).reduce((s, r) => s + Number(r.amount || 0), 0))
    setHistory(hist.data ?? [])
    const map = {}
    ;(upcoming.data ?? []).forEach((b) => { map[b.booking_date] = (map[b.booking_date] || 0) + 1 })
    setCounts(map)
    setUnmarked((past.data ?? []).map((b) => b.booking_date))
    setLoading(false)
  }

  useEffect(() => {
    if (storeId) loadRefs()
  }, [storeId])

  useEffect(() => {
    if (storeId) loadDay(true)
  }, [storeId, date, today])

  // ---------- Рядки дня: записи + старі авто з "Робочого дня" (без запису) ----------
  const entryByBooking = useMemo(() => {
    const m = {}
    entries.forEach((e) => { if (e.booking_id) m[e.booking_id] = e })
    return m
  }, [entries])

  const rows = useMemo(() => {
    const list = bookings.map((b) => {
      const entry = entryByBooking[b.id]
      const entryServices = entry ? servicesByEntry[entry.id] : null
      const services = entryServices?.length
        ? entryServices.map((s) => ({ service: s.service, price: Number(s.price) || 0 }))
        : getServices(b)
      return {
        key: b.id,
        kind: 'booking',
        time: b.booking_time?.slice(0, 5) ?? '',
        b,
        entry,
        status: b.status,
        car_brand: b.car_brand,
        body_type: b.body_type || entry?.body_type,
        services,
        price: entry ? Number(entry.price) : sumServices(services),
        note: b.price_note,
        client: [b.client_name, b.phone].filter(Boolean),
        workers: entry ? employeesByEntry[entry.id] || [] : [],
        planned: (b.employee_ids || [])
          .map((id) => employees.find((e) => e.id === id)?.name)
          .filter(Boolean),
      }
    })
    entries.filter((e) => !e.booking_id).forEach((e) => {
      const services = (servicesByEntry[e.id] || []).map((s) => ({ service: s.service, price: Number(s.price) || 0 }))
      list.push({
        key: e.id,
        kind: 'legacy',
        time: new Date(e.created_at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }),
        entry: e,
        status: 'виконано',
        car_brand: e.car_brand,
        body_type: e.body_type,
        services: services.length ? services : [{ service: e.service, price: Number(e.price) || 0 }],
        price: Number(e.price) || 0,
        note: e.price_note,
        client: [],
        workers: employeesByEntry[e.id] || [],
        planned: [],
      })
    })
    return list.sort((a, b) => a.time.localeCompare(b.time))
  }, [bookings, entries, entryByBooking, servicesByEntry, employeesByEntry, employees])

  // ---------- Статистика дня: ТІЛЬКИ виконані авто ----------
  const totals = useMemo(() => {
    const revenue = entries.reduce((s, e) => s + Number(e.price || 0), 0)
    const commissions = Object.values(employeesByEntry).flat()
      .reduce((s, r) => s + Number(r.commission_amount || 0), 0)
    return { revenue, commissions, cars: entries.length, net: revenue - commissions - dayExpenses }
  }, [entries, employeesByEntry, dayExpenses])

  const pending = useMemo(() => {
    const list = bookings.filter((b) => b.status === 'заплановано')
    return { count: list.length, sum: list.reduce((s, b) => s + sumServices(getServices(b)), 0) }
  }, [bookings])

  // ---------- Дії ----------
  async function run(id, action) {
    setBusyId(id)
    try {
      await action()
    } catch (e) {
      alert('Не вдалося виконати дію. ' + errorText(e))
    }
    setBusyId(null)
    loadDay()
  }

  const must = (res) => {
    if (res.error) throw res.error
    return res.data
  }

  // Запис → авто у статистиці (дохід, кількість, виплати, склад — усе рахується з car_entries)
  async function completeBooking(b, employeeIds, oldEntryId) {
    const services = getServices(b)
    if (services.length === 0) throw new Error('У записі немає жодної послуги')
    const total = sumServices(services)

    const entry = must(await supabase.from('car_entries').insert({
      store_id: storeId,
      entry_date: b.booking_date,
      service: services[0].service,
      car_brand: b.car_brand || null,
      body_type: b.body_type || BODY_TYPES[0],
      price: total,
      price_note: b.price_note || null,
      booking_id: b.id,
    }).select().single())

    const rollback = () => supabase.from('car_entries').delete().eq('id', entry.id)

    const { error: svcError } = await supabase.from('car_entry_services').insert(
      services.map((s) => ({
        store_id: storeId, car_entry_id: entry.id, entry_date: b.booking_date, service: s.service, price: s.price,
      }))
    )
    if (svcError) {
      await rollback()
      throw svcError
    }

    if (employeeIds.length > 0) {
      const { error: empError } = await supabase.from('car_entry_employees').insert(
        employeeIds.map((id) => {
          const emp = employees.find((x) => x.id === id)
          const pct = Number(emp?.commission_percent || 0)
          return {
            store_id: storeId,
            car_entry_id: entry.id,
            entry_date: b.booking_date,
            employee_id: emp?.id || null,
            employee_name_snapshot: emp?.name || null,
            commission_percent_snapshot: pct,
            commission_amount: Number(((total * pct) / 100).toFixed(2)),
          }
        })
      )
      if (empError) alert('Авто збережено, але не вдалось прив\'язати працівників: ' + empError.message)
    }

    const { error: statusError } = await supabase.from('bookings')
      .update({ status: 'виконано', price: total, employee_ids: employeeIds }).eq('id', b.id)
    if (statusError) {
      await rollback()
      throw statusError
    }

    // старе авто (при редагуванні виконаного запису) прибираємо вже після успіху
    if (oldEntryId) must(await supabase.from('car_entries').delete().eq('id', oldEntryId))
  }

  // Знімаємо запис зі статистики: авто видаляється, матеріали повертаються на склад
  async function uncompleteBooking(b, nextStatus) {
    must(await supabase.from('car_entries').delete().eq('booking_id', b.id))
    must(await supabase.from('bookings').update({ status: nextStatus }).eq('id', b.id))
  }

  const changeStatus = (row, next) => {
    const b = row.b
    if (next === b.status) return
    if (next === 'виконано') {
      if (b.booking_date > today) {
        alert('Запис на майбутній день ще не можна позначити виконаним.')
        return
      }
      const ids = b.employee_ids || []
      if (ids.length === 0 && employees.length > 0) {
        setPickFor(b) // швидко спитаємо, хто мив
        return
      }
      run(b.id, () => completeBooking(b, ids))
    } else if (b.status === 'виконано') {
      if (!confirm('Авто буде прибрано зі статистики (дохід, виплати), а матеріали повернуться на склад. Продовжити?')) return
      run(b.id, () => uncompleteBooking(b, next))
    } else {
      run(b.id, async () => must(await supabase.from('bookings').update({ status: next }).eq('id', b.id)))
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

  const handleDelete = (row) => {
    const done = row.status === 'виконано'
    const text = done
      ? 'Видалити це авто? Воно зникне зі статистики, а матеріали повернуться на склад.'
      : 'Видалити запис?'
    if (!confirm(text)) return
    run(row.key, async () => {
      if (row.kind === 'legacy') {
        must(await supabase.from('car_entries').delete().eq('id', row.entry.id))
        return
      }
      must(await supabase.from('car_entries').delete().eq('booking_id', row.b.id))
      must(await supabase.from('bookings').delete().eq('id', row.b.id))
    })
  }

  // ---------- Форма ----------
  const openNew = () =>
    setFormInitial({
      date,
      time: date === today ? nowTime() : '',
      status: 'заплановано',
      car_brand: '',
      body_type: BODY_TYPES[0],
      price_note: '',
      client_name: '',
      phone: '',
      employee_ids: [],
      services: [],
    })

  const openEdit = (row) => {
    const b = row.b
    const fromEntry = row.entry ? (employeesByEntry[row.entry.id] || []).map((r) => r.employee_id).filter(Boolean) : null
    setFormInitial({
      id: b.id,
      date: b.booking_date,
      time: b.booking_time?.slice(0, 5) ?? '',
      status: b.status,
      car_brand: b.car_brand || '',
      body_type: row.body_type || BODY_TYPES[0],
      price_note: b.price_note || '',
      client_name: b.client_name || '',
      phone: b.phone || '',
      employee_ids: fromEntry ?? b.employee_ids ?? [],
      services: row.services,
    })
  }

  const handleSubmit = async (v) => {
    const editing = formInitial.id ? bookings.find((x) => x.id === formInitial.id) : null
    const fields = {
      booking_date: v.date,
      booking_time: v.time,
      service: v.services[0].service,
      services: v.services,
      car_brand: v.car_brand || null,
      body_type: v.body_type,
      price: sumServices(v.services),
      price_note: v.price_note || null,
      client_name: v.client_name,
      phone: v.phone || null,
      employee_ids: v.employee_ids,
    }
    try {
      let b
      if (editing) {
        must(await supabase.from('bookings').update(fields).eq('id', editing.id))
        b = { ...editing, ...fields }
      } else {
        b = must(await supabase.from('bookings')
          .insert({ ...fields, store_id: storeId, status: 'заплановано' }).select().single())
      }
      if (v.status === 'виконано') {
        await completeBooking(b, v.employee_ids, entryByBooking[b.id]?.id)
      } else if (editing?.status === 'виконано') {
        await uncompleteBooking(b, v.status)
      } else if (v.status !== b.status) {
        must(await supabase.from('bookings').update({ status: v.status }).eq('id', b.id))
      }
    } catch (e) {
      alert('Не вдалося зберегти. ' + errorText(e))
      loadDay()
      return false
    }
    setFormInitial(null)
    if (v.date !== date) setDate(v.date)
    else loadDay()
    return true
  }

  // ---------- Відображення ----------
  const nextDays = Array.from({ length: 14 }, (_, i) => addDays(today, i))
  const laterDays = Object.keys(counts).filter((d) => d > nextDays[13]).sort()
  const strip = [...nextDays, ...laterDays]

  const dayTitle =
    date === today ? 'Сьогодні' : date === addDays(today, 1) ? 'Завтра' : date === addDays(today, -1) ? 'Вчора' : null

  const arrow = 'p-2.5 rounded-xl bg-ink-800 border border-ink-600 text-slate-300 hover:bg-ink-700'

  return (
    <div>
      <PageHeader
        title="Запис"
        subtitle="Записуй авто наперед. Коли помито — став «Виконано», і воно потрапить у статистику"
        action={
          <div className="flex gap-2 w-full sm:w-auto">
            <Button variant="ghost" onClick={() => setPriceModalOpen(true)} className="flex-1 sm:flex-none">
              <Tag size={16} /> Прайс-лист
            </Button>
            <Button onClick={openNew} className="flex-1 sm:flex-none">
              <Plus size={16} /> Новий запис
            </Button>
          </div>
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
              Відкрити {formatDate(unmarked[0], { day: 'numeric', month: 'long' })}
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
            <span className="block text-[11px]">{formatDate(d, { weekday: 'short' })}</span>
            <span className="block font-mono font-bold text-sm">{formatDate(d, { day: '2-digit', month: '2-digit' })}</span>
            <span className={`block text-[11px] font-semibold ${d === date ? '' : counts[d] ? 'text-aqua-400' : 'text-slate-600'}`}>
              {counts[d] ? `${counts[d]} авто` : '–'}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-lg font-display font-bold text-white">
          {dayTitle ? `${dayTitle}, ` : ''}
          {formatDate(date, { weekday: dayTitle ? undefined : 'long', day: 'numeric', month: 'long' })}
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
          {date !== today && <Button variant="ghost" onClick={() => setDate(today)}>Сьогодні</Button>}
        </div>
      </div>

      {loadError && <p className="mb-3 text-sm text-coral-400">Помилка завантаження. {loadError}</p>}

      {/* Статистика дня: тільки виконані */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <StatCard label="Дохід за день" value={money(totals.revenue)} accent="foam" hint="Лише виконані" />
        <StatCard label="Помито авто" value={totals.cars} accent="aqua" hint="Лише виконані" />
        <StatCard label="Виплати працівникам" value={money(totals.commissions)} accent="amber" hint="Сума % за цей день" />
        <StatCard label="Чистими" value={money(totals.net)} accent="coral" hint="Дохід − виплати − витрати" />
      </div>

      <Card className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex items-center gap-2 text-sm">
          <Hourglass size={16} className="text-aqua-400" />
          <span className="text-slate-400">
            Очікується ще: <b className="text-aqua-400">{pending.count}</b>
            {pending.count > 0 && <> · <span className="font-mono text-slate-200">{money(pending.sum)}</span></>}
          </span>
          <span className="text-xs text-slate-600">(у статистику не входить)</span>
        </div>
        <p className="text-sm text-slate-400">
          Витрати за день: <b className="font-mono text-coral-400">{money(dayExpenses)}</b>
          <span className="text-xs text-slate-600"> · додаються у вкладці «Витрати»</span>
        </p>
      </Card>

      {loading ? (
        <Loading />
      ) : (
        <div className="bg-ink-800 border border-ink-600 rounded-2xl overflow-hidden mb-6">
          <div className={`hidden xl:grid ${DESKTOP} gap-3 px-4 py-3 border-b border-ink-600 text-xs font-semibold text-slate-400`}>
            <span>Час</span>
            <span>Авто</span>
            <span>Послуги</span>
            <span className="text-right">Ціна</span>
            <span>Статус</span>
            <span />
          </div>

          {rows.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-500">На цей день ще нікого не записано.</p>
          )}

          <div className="divide-y divide-ink-700">
            {rows.map((row) => (
              <DayRow
                key={row.key}
                row={row}
                busy={busyId === row.key}
                future={date > today}
                onStatus={(next) => changeStatus(row, next)}
                onEdit={() => openEdit(row)}
                onDelete={() => handleDelete(row)}
              />
            ))}
          </div>

          <button
            onClick={openNew}
            className="w-full flex items-center gap-2 px-4 py-3 border-t border-ink-700 text-sm font-semibold text-aqua-400 hover:bg-ink-700/50"
          >
            <Plus size={16} /> Додати запис
          </button>
        </div>
      )}

      {history.length > 0 && (
        <Card className="p-0 overflow-hidden">
          <p className="px-5 py-3 text-xs font-medium text-slate-500 border-b border-ink-700">Останні дні (виконані авто)</p>
          <div className="divide-y divide-ink-700/60">
            {history.map((d) => (
              <button
                key={d.date}
                onClick={() => setDate(d.date)}
                className={`w-full flex items-center justify-between px-5 py-3 text-sm hover:bg-ink-700/30 ${
                  d.date === date ? 'bg-ink-700/40' : ''
                }`}
              >
                <span className="text-slate-300">
                  {formatDate(d.date, { day: '2-digit', month: 'long', weekday: 'short' })}
                </span>
                <span className="flex items-center gap-4 text-xs">
                  <span className="text-foam-400 font-mono">{money(d.revenue)}</span>
                  <span className="text-slate-500">{d.cars_washed} авто</span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {formInitial && (
        <BookingFormModal
          initial={formInitial}
          today={today}
          employees={employees}
          priceList={priceList}
          onClose={() => setFormInitial(null)}
          onSubmit={handleSubmit}
        />
      )}

      {pickFor && (
        <PickEmployeesModal
          booking={pickFor}
          employees={employees}
          onClose={() => setPickFor(null)}
          onConfirm={(ids) => {
            const b = pickFor
            setPickFor(null)
            run(b.id, () => completeBooking(b, ids))
          }}
        />
      )}

      {priceModalOpen && (
        <PriceListModal
          storeId={storeId}
          priceList={priceList}
          onClose={() => setPriceModalOpen(false)}
          onSaved={loadRefs}
        />
      )}
    </div>
  )
}

function StatusControl({ row, busy, future, onStatus }) {
  if (row.kind === 'legacy') return <Badge tone="foam">Виконано</Badge>
  const status = STATUSES.find((s) => s.value === row.status) || STATUSES[0]
  return (
    <select
      aria-label="Статус"
      value={status.value}
      disabled={busy}
      onChange={(e) => onStatus(e.target.value)}
      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-aqua-400/40 cursor-pointer disabled:opacity-50 ${status.className}`}
    >
      {STATUSES.map((s) => (
        <option key={s.value} value={s.value} disabled={s.value === 'виконано' && future} className="bg-ink-900 text-slate-100">
          {s.label}
        </option>
      ))}
    </select>
  )
}

function Actions({ row, onEdit, onDelete }) {
  return (
    <div className="flex">
      {row.kind === 'booking' && (
        <button onClick={onEdit} title="Редагувати" aria-label="Редагувати"
          className="p-2 rounded-lg text-slate-500 hover:text-aqua-400 hover:bg-ink-700">
          <Pencil size={16} />
        </button>
      )}
      <button onClick={onDelete} title="Видалити" aria-label="Видалити"
        className="p-2 rounded-lg text-slate-500 hover:text-coral-400 hover:bg-ink-700">
        <Trash2 size={16} />
      </button>
    </div>
  )
}

function DayRow({ row, busy, future, onStatus, onEdit, onDelete }) {
  const cancelled = row.status === 'скасовано'
  const done = row.status === 'виконано'
  const muted = cancelled ? 'text-slate-500' : ''
  const clientLine = row.client.length > 0 && (
    <p className="text-xs text-slate-500 break-words">{row.client.join(', ')}</p>
  )
  const workers = row.workers.length > 0 && (
    <div className="flex flex-wrap gap-1.5 mt-1.5">
      {row.workers.map((w, i) => (
        <span key={i} className="text-[11px] font-mono text-amber-400 bg-amber-400/10 rounded-md px-1.5 py-0.5">
          {w.employee_name_snapshot}: {Number(w.commission_amount).toLocaleString('uk-UA')} ₴
        </span>
      ))}
    </div>
  )
  const planned = !done && row.planned.length > 0 && (
    <p className="text-xs text-slate-500 mt-1">Працівники: {row.planned.join(', ')}</p>
  )
  const serviceList = (
    <div className={`flex flex-col gap-0.5 ${cancelled ? 'text-slate-500' : 'text-slate-300'}`}>
      {row.services.map((s, i) => (
        <span key={i} className="text-sm break-words">
          {s.service} <span className="text-slate-500">— {money(s.price)}</span>
        </span>
      ))}
    </div>
  )
  const note = row.note && <p className="text-xs text-slate-500 italic mt-1 break-words">{row.note}</p>

  return (
    <div className={busy ? 'opacity-60' : ''}>
      {/* Комп'ютер */}
      <div className={`hidden xl:grid ${DESKTOP} items-start gap-3 px-4 py-3 text-sm`}>
        <span className={`font-mono font-bold ${cancelled ? 'text-slate-500 line-through' : 'text-white'}`}>{row.time}</span>
        <div className="min-w-0">
          <p className={`break-words ${cancelled ? 'text-slate-500' : 'text-slate-100'}`}>{row.car_brand || '—'}</p>
          {row.body_type && <div className="mt-0.5"><Badge tone="slate">{row.body_type}</Badge></div>}
          {clientLine}
        </div>
        <div className="min-w-0">
          {serviceList}
          {note}
          {workers}
          {planned}
        </div>
        <span className={`text-right font-mono font-semibold ${cancelled ? 'text-slate-500' : done ? 'text-foam-400' : 'text-white'}`}>
          {money(row.price)}
        </span>
        <StatusControl row={row} busy={busy} future={future} onStatus={onStatus} />
        <div className="justify-self-end"><Actions row={row} onEdit={onEdit} onDelete={onDelete} /></div>
      </div>

      {/* Телефон і планшет */}
      <div className="xl:hidden px-4 py-3 text-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-baseline gap-3 min-w-0">
            <span className={`font-mono font-bold shrink-0 ${cancelled ? 'text-slate-500 line-through' : 'text-white'}`}>{row.time}</span>
            <div className="min-w-0">
              <p className={`break-words ${cancelled ? 'text-slate-500' : 'text-slate-100'}`}>
                {row.car_brand || '—'}{' '}
                {row.body_type && <span className="align-middle"><Badge tone="slate">{row.body_type}</Badge></span>}
              </p>
              {clientLine}
            </div>
          </div>
          <span className={`font-mono font-semibold shrink-0 ${cancelled ? 'text-slate-500' : done ? 'text-foam-400' : 'text-white'}`}>
            {money(row.price)}
          </span>
        </div>
        <div className="mt-2 pl-[3.25rem]">
          {serviceList}
          {note}
          {workers}
          {planned}
        </div>
        <div className="mt-2 pl-[3.25rem] flex items-center justify-between">
          <StatusControl row={row} busy={busy} future={future} onStatus={onStatus} />
          <Actions row={row} onEdit={onEdit} onDelete={onDelete} />
        </div>
      </div>
    </div>
  )
}

function PickEmployeesModal({ booking, employees, onConfirm, onClose }) {
  const [ids, setIds] = useState([])
  const toggle = (id) => setIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <Modal title="Хто мив авто?" onClose={onClose}>
      <p className="text-xs text-slate-500 mb-3">
        {booking.car_brand || 'Авто'} · {money(sumServices(getServices(booking)))}. Кожен обраний працівник отримає свій %.
        Можна пропустити.
      </p>
      <div className="space-y-1.5 max-h-[45vh] overflow-y-auto scrollbar-thin pr-1">
        {employees.map((emp) => {
          const checked = ids.includes(emp.id)
          return (
            <button
              type="button"
              key={emp.id}
              onClick={() => toggle(emp.id)}
              className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-sm transition-colors ${
                checked ? 'bg-aqua-400/10 border-aqua-400/40 text-white' : 'bg-ink-900 border-ink-600 text-slate-300 hover:border-ink-500'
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
      <Button onClick={() => onConfirm(ids)} className="w-full mt-4">
        {ids.length ? 'Позначити виконаним' : 'Виконано без працівників'}
      </Button>
    </Modal>
  )
}
