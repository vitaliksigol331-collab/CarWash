import { useState } from 'react'
import { Save } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { SERVICES, BODY_TYPES } from '../lib/services'
import { Button, Modal } from './ui'

export function priceKey(service, bodyType) {
  return `${service}|${bodyType}`
}

export default function PriceListModal({ storeId, priceList, onClose, onSaved }) {
  const [values, setValues] = useState(() => {
    const initial = {}
    SERVICES.forEach((s) => {
      BODY_TYPES.forEach((b) => {
        initial[priceKey(s, b)] = priceList[priceKey(s, b)] ?? ''
      })
    })
    return initial
  })
  const [saving, setSaving] = useState(false)

  const handleSaveAll = async () => {
    setSaving(true)
    const rows = []
    SERVICES.forEach((service) => {
      BODY_TYPES.forEach((body_type) => {
        const val = values[priceKey(service, body_type)]
        if (val !== '' && val !== undefined && val !== null) {
          rows.push({ store_id: storeId, service, body_type, price: Number(val) || 0 })
        }
      })
    })
    const { error } = await supabase
      .from('price_list')
      .upsert(rows, { onConflict: 'store_id,service,body_type' })
    setSaving(false)
    if (!error) {
      onSaved()
      onClose()
    } else {
      alert('Помилка збереження прайс-листа: ' + error.message)
    }
  }

  return (
    <Modal title="Прайс-лист" onClose={onClose}>
      <p className="text-xs text-slate-500 mb-4">
        Задай базову ціну для кожної послуги й типу кузова. Порожнє поле — ціна не підставлятиметься автоматично,
        її доведеться вводити вручну.
      </p>
      <div className="space-y-5 max-h-[50vh] overflow-y-auto scrollbar-thin pr-1">
        {SERVICES.map((service) => (
          <div key={service}>
            <p className="text-sm font-semibold text-slate-200 mb-2">{service}</p>
            <div className="grid grid-cols-2 gap-2">
              {BODY_TYPES.map((body) => (
                <label key={body} className="block">
                  <span className="block text-[11px] text-slate-500 mb-1">{body}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={values[priceKey(service, body)]}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [priceKey(service, body)]: e.target.value }))
                    }
                    placeholder="—"
                    className="w-full bg-ink-900 border border-ink-600 rounded-lg px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-aqua-400"
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Button onClick={handleSaveAll} disabled={saving} className="w-full mt-5">
        {saving ? 'Збереження...' : <><Save size={14} /> Зберегти прайс-лист</>}
      </Button>
    </Modal>
  )
}
