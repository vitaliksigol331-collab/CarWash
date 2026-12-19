# Оновлення 9: «Запис» + «Робочий день» в одній вкладці

1. Supabase → SQL Editor → виконати `supabase/migration_09_merge_booking_workday.sql` (спершу має бути виконана migration_08).
2. `git add .` → `git commit -m "Об'єднано Запис і Робочий день"` → `git push`
3. Vercel збере нову версію сам (Deployments → Ready).

Вкладку «Робочий день» прибрано, усе тепер у «Запис».
