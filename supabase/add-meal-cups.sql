-- Lets a saved meal say how many cups it makes (a pot of chili: 8 cups),
-- so you can log it by the cup. Safe to run more than once; changes no data.
alter table public.meals add column if not exists cups numeric;
