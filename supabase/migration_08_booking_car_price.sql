-- =====================================================================
-- МІГРАЦІЯ 8: Марка авто і ціна у вкладці "Запис"
-- Виконай у Supabase Dashboard → SQL Editor → New query
-- Доповнення, нічого не видаляє. Старі записи залишаються.
-- =====================================================================

alter table public.bookings
  add column if not exists car_brand text;

alter table public.bookings
  add column if not exists price numeric(12,2);

create index if not exists bookings_store_date_idx
  on public.bookings (store_id, booking_date);
