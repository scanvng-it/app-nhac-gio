-- Add one nullable text field for a full birth date (ISO YYYY-MM-DD).
-- No existing values or legacy birth-year fields are modified.
alter table public.members add column if not exists ngay_sinh_day_du text;
