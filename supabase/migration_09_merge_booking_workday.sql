-- =====================================================================
-- МІГРАЦІЯ 9: Запис + Робочий день в одній вкладці
-- Виконай у Supabase Dashboard → SQL Editor → New query
-- Спершу має бути виконана migration_08. Нічого не видаляє.
-- =====================================================================

-- 1. Запис тепер містить усе, що було в "Робочому дні"
alter table public.bookings add column if not exists body_type text;
alter table public.bookings add column if not exists services jsonb not null default '[]'::jsonb;
alter table public.bookings add column if not exists employee_ids jsonb not null default '[]'::jsonb;
alter table public.bookings add column if not exists price_note text;

-- 2. Зв'язок: авто в статистиці ← запис, який позначено "Виконано".
--    Якщо запис видалити, його авто теж зникне зі статистики.
alter table public.car_entries
  add column if not exists booking_id uuid references public.bookings(id) on delete cascade;

create index if not exists car_entries_booking_idx
  on public.car_entries (booking_id);
