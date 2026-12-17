-- ============================================================================
-- Mealprep: databaseschema
-- ----------------------------------------------------------------------------
-- Plak dit hele bestand in Supabase › SQL Editor › New query en klik Run.
-- Je kunt het veilig opnieuw uitvoeren: bestaande tabellen en gegevens blijven
-- staan, regels en functies worden bijgewerkt.
--
-- Alles staat in een eigen schema "mealprep", los van andere apps in hetzelfde
-- Supabase-project. Er staat hier bewust geen enkele meal, ingrediënt of andere
-- inhoud in: de app start leeg. Alleen de keuzelijsten (types, eiwitbronnen,
-- afdelingen) worden per gebruiker aangemaakt bij de eerste start.
-- Er bestaan nergens prijzen of kosten.
-- ============================================================================

create schema if not exists mealprep;

-- Alleen ingelogde gebruikers mogen het schema gebruiken; anon en public niets.
revoke all on schema mealprep from public;
revoke all on schema mealprep from anon;
grant usage on schema mealprep to authenticated;

-- ----------------------------------------------------------------------------
-- Hulpfunctie: updated_at bijwerken bij elke wijziging
-- ----------------------------------------------------------------------------
create or replace function mealprep.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ============================================================================
-- Tabellen
-- ============================================================================

-- Instellingen: één rij per gebruiker. Doelen zijn leeg tot je ze invult.
create table if not exists mealprep.settings (
  user_id          uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  day_max_kcal     numeric check (day_max_kcal is null or day_max_kcal >= 0),
  day_min_protein  numeric check (day_min_protein is null or day_min_protein >= 0),
  theme            text not null default 'system' check (theme in ('system', 'light', 'dark')),
  onboarded        boolean not null default false,  -- eerste start doorlopen (of overgeslagen)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on table mealprep.settings is 'Dagdoel, thema en of de eerste start doorlopen is. Eén rij per gebruiker.';

-- Doel per soort maaltijd (per portie).
create table if not exists mealprep.portion_goals (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('ontbijt', 'lunch', 'avondeten', 'snack')),
  max_kcal     numeric check (max_kcal is null or max_kcal >= 0),
  min_protein  numeric check (min_protein is null or min_protein >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (user_id, kind)
);
comment on table mealprep.portion_goals is 'Max. kcal en min. eiwit per portie, per soort maaltijd. Leeg = geen oordeel.';

-- Keuzelijsten: types, eiwitbronnen en winkelafdelingen (in winkelvolgorde).
create table if not exists mealprep.options (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  list        text not null check (list in ('type', 'protein', 'department')),
  value       text not null check (length(btrim(value)) > 0),
  position    integer not null default 0 check (position >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists options_user_list_value_uq on mealprep.options (user_id, list, lower(btrim(value)));
create index if not exists options_user_list_pos_idx on mealprep.options (user_id, list, position);
comment on table mealprep.options is 'Keuzelijsten die je zelf kunt aanvullen. Afdelingen staan in de volgorde van de winkel.';

-- Ingrediënten met voedingswaarden per 100 g.
create table if not exists mealprep.ingredients (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name             text not null check (length(btrim(name)) > 0),
  department       text,
  kcal             numeric not null default 0 check (kcal >= 0),
  protein          numeric not null default 0 check (protein >= 0),
  fat              numeric not null default 0 check (fat >= 0),
  carbs            numeric not null default 0 check (carbs >= 0),
  grams_per_piece  numeric check (grams_per_piece is null or grams_per_piece > 0),
  note             text,
  always_in_house  boolean default false,  -- altijd in huis (kruiden, zout, olie): komt nooit op de boodschappenlijst
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id)
);
-- Voor databases van vóór deze kolom. Leeg (null) telt als nee, zodat oude back-ups nog terug te zetten zijn.
alter table mealprep.ingredients add column if not exists always_in_house boolean default false;
create unique index if not exists ingredients_user_name_uq on mealprep.ingredients (user_id, lower(btrim(name)));
comment on table mealprep.ingredients is 'Kcal, eiwit, vet en koolhydraten per 100 g. Macro''s van meals worden altijd hieruit berekend.';

-- Meals. Macro's worden nooit bewaard: ze komen altijd uit de ingrediënten.
create table if not exists mealprep.meals (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name                text not null check (length(btrim(name)) > 0),
  type                text,
  protein_source      text,
  flavor              text,
  kind                text not null default 'avondeten' check (kind in ('ontbijt', 'lunch', 'avondeten', 'snack')),
  portions_per_batch  numeric not null check (portions_per_batch > 0),
  shelf_life_months   integer check (shelf_life_months is null or shelf_life_months >= 0),
  score               smallint check (score is null or score between 1 and 5),
  favorite            boolean not null default false,
  notes               text,
  archived            boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (id, user_id)
);
create unique index if not exists meals_user_name_uq on mealprep.meals (user_id, lower(btrim(name)));
comment on table mealprep.meals is 'Een meal met geschiedenis archiveer je. Echt verwijderen kan alleen als er niets aan hangt.';

-- Ingrediënten van een meal. basis = batch (voor alle porties samen) of portion (per portie, bv. een wrap).
create table if not exists mealprep.meal_ingredients (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_id        uuid not null,
  ingredient_id  uuid not null,
  amount_g       numeric not null check (amount_g >= 0),
  basis          text not null default 'batch' check (basis in ('batch', 'portion')),
  measure        text,
  position       integer not null default 0 check (position >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (meal_id, user_id) references mealprep.meals (id, user_id) on delete cascade,
  -- Een ingrediënt dat in een recept zit, kun je niet verwijderen.
  foreign key (ingredient_id, user_id) references mealprep.ingredients (id, user_id) on delete restrict
);
create index if not exists meal_ingredients_meal_idx on mealprep.meal_ingredients (meal_id, position);
create index if not exists meal_ingredients_ingredient_idx on mealprep.meal_ingredients (ingredient_id);

-- Bereidingsstappen.
create table if not exists mealprep.meal_steps (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_id        uuid not null,
  position       integer not null default 0 check (position >= 0),
  text           text not null check (length(btrim(text)) > 0),
  timer_minutes  numeric check (timer_minutes is null or timer_minutes > 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (meal_id, user_id) references mealprep.meals (id, user_id) on delete cascade
);
create index if not exists meal_steps_meal_idx on mealprep.meal_steps (meal_id, position);

-- Vriezer: één rij per keer dat je invriest.
create table if not exists mealprep.freezer_batches (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_id     uuid not null,
  frozen_on   date not null,
  count       integer not null check (count > 0),
  eaten       integer not null default 0 check (eaten >= 0),
  discarded   integer not null default 0 check (discarded >= 0),  -- weggegooid, telt niet als gegeten
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  check (eaten + discarded <= count),
  foreign key (meal_id, user_id) references mealprep.meals (id, user_id) on delete restrict
);
create index if not exists freezer_batches_meal_idx on mealprep.freezer_batches (meal_id, frozen_on);

-- Weekplanning.
create table if not exists mealprep.plan_entries (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day           date not null,
  moment        text not null check (moment in ('ontbijt', 'lunch', 'avondeten', 'snack')),
  meal_id       uuid not null,
  portions      numeric not null default 1 check (portions > 0),
  from_freezer  boolean not null default false,
  eaten         boolean not null default false,
  position      integer not null default 0 check (position >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, user_id),
  foreign key (meal_id, user_id) references mealprep.meals (id, user_id) on delete restrict
);
create index if not exists plan_entries_user_day_idx on mealprep.plan_entries (user_id, day);

-- Extra's in de planning, zoals een shake.
create table if not exists mealprep.plan_extras (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day         date not null,
  name        text not null check (length(btrim(name)) > 0),
  kcal        numeric not null default 0 check (kcal >= 0),
  protein     numeric not null default 0 check (protein >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists plan_extras_user_day_idx on mealprep.plan_extras (user_id, day);

-- Wat je echt gegeten hebt. Kcal en eiwit zijn een kopie van dat moment.
create table if not exists mealprep.eaten_log (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  eaten_on          date not null,
  meal_id           uuid not null,
  portions          numeric not null default 1 check (portions > 0),
  freezer_batch_id  uuid,
  plan_entry_id     uuid,
  kcal              numeric not null default 0 check (kcal >= 0),
  protein           numeric not null default 0 check (protein >= 0),
  client_op_id      uuid not null,  -- maakt dubbel tikken en een herhaalde offline-wachtrij onschadelijk
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, client_op_id),
  foreign key (meal_id, user_id) references mealprep.meals (id, user_id) on delete restrict,
  foreign key (freezer_batch_id, user_id) references mealprep.freezer_batches (id, user_id) on delete restrict,
  foreign key (plan_entry_id, user_id) references mealprep.plan_entries (id, user_id) on delete set null (plan_entry_id)
);
create index if not exists eaten_log_user_day_idx on mealprep.eaten_log (user_id, eaten_on);
create index if not exists eaten_log_meal_idx on mealprep.eaten_log (meal_id);

-- Boodschappenlijsten.
create table if not exists mealprep.shopping_lists (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (length(btrim(name)) > 0),
  source        text not null check (source in ('week', 'custom')),
  period_start  date,
  period_end    date,
  status        text not null default 'open' check (status in ('open', 'done')),
  plan_hash     text,  -- om te zien of de planning sindsdien gewijzigd is
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, user_id),
  check (period_end is null or period_start is null or period_end >= period_start)
);

-- Bij "eigen keuze": welke meals en hoeveel porties.
create table if not exists mealprep.shopping_list_meals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  list_id     uuid not null,
  meal_id     uuid not null,
  portions    numeric not null check (portions > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (list_id, user_id) references mealprep.shopping_lists (id, user_id) on delete cascade,
  foreign key (meal_id, user_id) references mealprep.meals (id, user_id) on delete restrict
);
create index if not exists shopping_list_meals_list_idx on mealprep.shopping_list_meals (list_id);

create table if not exists mealprep.shopping_items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  list_id        uuid not null,
  ingredient_id  uuid,          -- leeg bij een los ding, zoals wc-papier
  name           text not null check (length(btrim(name)) > 0),
  amount_g       numeric check (amount_g is null or amount_g >= 0),
  department     text,
  in_house       boolean not null default false,  -- "heb ik al in huis"
  checked        boolean not null default false,  -- afgevinkt in de winkel
  manual         boolean not null default false,  -- zelf toegevoegd, blijft bij bijwerken
  position       integer not null default 0 check (position >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (list_id, user_id) references mealprep.shopping_lists (id, user_id) on delete cascade,
  foreign key (ingredient_id, user_id) references mealprep.ingredients (id, user_id) on delete set null (ingredient_id)
);
create index if not exists shopping_items_list_idx on mealprep.shopping_items (list_id, position);

-- ============================================================================
-- updated_at-triggers
-- ============================================================================
do $$
declare t text;
begin
  foreach t in array array['settings','portion_goals','options','ingredients','meals','meal_ingredients','meal_steps',
                           'freezer_batches','plan_entries','plan_extras','eaten_log','shopping_lists',
                           'shopping_list_meals','shopping_items']
  loop
    execute format('drop trigger if exists touch_updated_at on mealprep.%I', t);
    execute format('create trigger touch_updated_at before update on mealprep.%I for each row execute function mealprep.touch_updated_at()', t);
  end loop;
end $$;

-- ============================================================================
-- Row Level Security: elke tabel, vier regels, alleen je eigen rijen
-- ============================================================================
do $$
declare t text;
begin
  foreach t in array array['settings','portion_goals','options','ingredients','meals','meal_ingredients','meal_steps',
                           'freezer_batches','plan_entries','plan_extras','eaten_log','shopping_lists',
                           'shopping_list_meals','shopping_items']
  loop
    execute format('alter table mealprep.%I enable row level security', t);
    execute format('alter table mealprep.%I force row level security', t);
    execute format('drop policy if exists own_select on mealprep.%I', t);
    execute format('drop policy if exists own_insert on mealprep.%I', t);
    execute format('drop policy if exists own_update on mealprep.%I', t);
    execute format('drop policy if exists own_delete on mealprep.%I', t);
    execute format('create policy own_select on mealprep.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy own_insert on mealprep.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy own_update on mealprep.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy own_delete on mealprep.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
    -- anon en public krijgen geen enkel recht; authenticated alleen wat nodig is.
    execute format('revoke all on mealprep.%I from public, anon', t);
    execute format('revoke all on mealprep.%I from authenticated', t);
    execute format('grant select, insert, update, delete on mealprep.%I to authenticated', t);
  end loop;
end $$;

-- ============================================================================
-- Functies (security invoker: de regels hierboven blijven gelden)
-- ============================================================================

-- Keuzelijsten aanmaken als ze nog leeg zijn. Dit is de werking, geen inhoud.
create or replace function mealprep.ensure_defaults() returns void
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Niet ingelogd'; end if;
  insert into mealprep.settings (user_id) values (uid) on conflict (user_id) do nothing;
  insert into mealprep.portion_goals (user_id, kind)
    select uid, k from unnest(array['ontbijt','lunch','avondeten','snack']) as k
    on conflict (user_id, kind) do nothing;
  if not exists (select 1 from mealprep.options where user_id = uid and list = 'type') then
    insert into mealprep.options (user_id, list, value, position)
      select uid, 'type', v, o - 1 from unnest(array['Wrap','Pasta','Bowl','Rijst','Noodles','Ovenschotel','Soep','Salade','Ontbijt','Snack','Andere']) with ordinality as t(v, o);
  end if;
  if not exists (select 1 from mealprep.options where user_id = uid and list = 'protein') then
    insert into mealprep.options (user_id, list, value, position)
      select uid, 'protein', v, o - 1 from unnest(array['Kip','Rund','Varken','Kalkoen','Ei','Zuivel','Vegetarisch','Andere']) with ordinality as t(v, o);
  end if;
  if not exists (select 1 from mealprep.options where user_id = uid and list = 'department') then
    insert into mealprep.options (user_id, list, value, position)
      select uid, 'department', v, o - 1 from unnest(array['Wraps','Vlees','Zuivel','Groenten en fruit','Pasta en rijst','Blik en bokaal','Sauzen en olie','Noten en zaden','Kruiden','Huishouden','Andere']) with ordinality as t(v, o);
  end if;
end $$;

-- Een meal opslaan met ingrediënten en stappen, in één transactie.
-- p_meal: {id?, name, type, protein_source, flavor, kind, portions_per_batch, shelf_life_months, score, favorite, notes, archived}
-- p_ingredients: [{ingredient_id, amount_g, basis, measure}]   (volgorde = positie)
-- p_steps:       [{text, timer_minutes}]                         (volgorde = positie)
create or replace function mealprep.save_meal(p_meal jsonb, p_ingredients jsonb, p_steps jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mid uuid := nullif(p_meal->>'id', '')::uuid;
begin
  if uid is null then raise exception 'Niet ingelogd'; end if;
  if mid is null then
    insert into mealprep.meals (user_id, name, type, protein_source, flavor, kind, portions_per_batch,
                                shelf_life_months, score, favorite, notes, archived)
    values (uid, btrim(p_meal->>'name'), nullif(p_meal->>'type', ''), nullif(p_meal->>'protein_source', ''),
            nullif(p_meal->>'flavor', ''), coalesce(nullif(p_meal->>'kind', ''), 'avondeten'),
            (p_meal->>'portions_per_batch')::numeric, nullif(p_meal->>'shelf_life_months', '')::integer,
            nullif(p_meal->>'score', '')::smallint, coalesce((p_meal->>'favorite')::boolean, false),
            nullif(p_meal->>'notes', ''), coalesce((p_meal->>'archived')::boolean, false))
    returning id into mid;
  else
    update mealprep.meals set
      name = btrim(p_meal->>'name'), type = nullif(p_meal->>'type', ''),
      protein_source = nullif(p_meal->>'protein_source', ''), flavor = nullif(p_meal->>'flavor', ''),
      kind = coalesce(nullif(p_meal->>'kind', ''), 'avondeten'),
      portions_per_batch = (p_meal->>'portions_per_batch')::numeric,
      shelf_life_months = nullif(p_meal->>'shelf_life_months', '')::integer,
      score = nullif(p_meal->>'score', '')::smallint, favorite = coalesce((p_meal->>'favorite')::boolean, false),
      notes = nullif(p_meal->>'notes', ''), archived = coalesce((p_meal->>'archived')::boolean, false)
    where id = mid and user_id = uid;
    if not found then raise exception 'Meal niet gevonden'; end if;
    delete from mealprep.meal_ingredients where meal_id = mid and user_id = uid;
    delete from mealprep.meal_steps where meal_id = mid and user_id = uid;
  end if;

  insert into mealprep.meal_ingredients (user_id, meal_id, ingredient_id, amount_g, basis, measure, position)
  select uid, mid, (x.v->>'ingredient_id')::uuid, (x.v->>'amount_g')::numeric,
         coalesce(nullif(x.v->>'basis', ''), 'batch'), nullif(x.v->>'measure', ''), (x.o - 1)::integer
  from jsonb_array_elements(coalesce(p_ingredients, '[]'::jsonb)) with ordinality as x(v, o);

  insert into mealprep.meal_steps (user_id, meal_id, position, text, timer_minutes)
  select uid, mid, (x.o - 1)::integer, btrim(x.v->>'text'), nullif(x.v->>'timer_minutes', '')::numeric
  from jsonb_array_elements(coalesce(p_steps, '[]'::jsonb)) with ordinality as x(v, o)
  where length(btrim(coalesce(x.v->>'text', ''))) > 0;

  return mid;
end $$;

-- Opgegeten. Neemt de oudste batch die nog niet over datum is (als p_from_freezer),
-- logt kcal en eiwit, en zet de planning op gegeten. Dezelfde p_op_id twee keer = één keer.
create or replace function mealprep.mark_eaten(
  p_op_id uuid, p_meal_id uuid, p_on date, p_portions numeric, p_kcal numeric, p_protein numeric,
  p_from_freezer boolean, p_plan_entry_id uuid default null
) returns mealprep.eaten_log
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  done mealprep.eaten_log;
  shelf integer;
  bid uuid;
  need integer;
begin
  if uid is null then raise exception 'Niet ingelogd'; end if;
  if p_portions is null or p_portions <= 0 then raise exception 'Aantal porties moet groter zijn dan 0'; end if;

  -- Al verwerkt? Dan niets opnieuw doen.
  select * into done from mealprep.eaten_log where user_id = uid and client_op_id = p_op_id;
  if found then return done; end if;

  -- Voorkom dat twee verzoeken tegelijk door deze controle glippen.
  perform pg_advisory_xact_lock(hashtextextended(uid::text || p_op_id::text, 0));
  select * into done from mealprep.eaten_log where user_id = uid and client_op_id = p_op_id;
  if found then return done; end if;

  if p_from_freezer then
    select shelf_life_months into shelf from mealprep.meals where id = p_meal_id and user_id = uid;
    if not found then raise exception 'Meal niet gevonden'; end if;
    need := ceil(p_portions)::integer;
    select b.id into bid
    from mealprep.freezer_batches b
    where b.user_id = uid and b.meal_id = p_meal_id
      and b.count - b.eaten - b.discarded >= need
      and (shelf is null or (b.frozen_on + make_interval(months => shelf))::date >= p_on)
    order by b.frozen_on, b.created_at
    limit 1
    for update;
    if bid is null then
      raise exception 'Geen porties meer in de vriezer die nog goed zijn' using errcode = 'P0002';
    end if;
    update mealprep.freezer_batches set eaten = eaten + need where id = bid and user_id = uid;
  end if;

  insert into mealprep.eaten_log (user_id, eaten_on, meal_id, portions, freezer_batch_id, plan_entry_id, kcal, protein, client_op_id)
  values (uid, p_on, p_meal_id, p_portions, bid, p_plan_entry_id, greatest(coalesce(p_kcal, 0), 0), greatest(coalesce(p_protein, 0), 0), p_op_id)
  returning * into done;

  if p_plan_entry_id is not null then
    update mealprep.plan_entries set eaten = true where id = p_plan_entry_id and user_id = uid;
  end if;
  return done;
end $$;

-- Maak "opgegeten" ongedaan: vriezer, log en planning samen terug. Twee keer = één keer.
create or replace function mealprep.undo_eaten(p_log_id uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  l mealprep.eaten_log;
begin
  if uid is null then raise exception 'Niet ingelogd'; end if;
  select * into l from mealprep.eaten_log where id = p_log_id and user_id = uid for update;
  if not found then return false; end if;
  if l.freezer_batch_id is not null then
    update mealprep.freezer_batches set eaten = greatest(0, eaten - ceil(l.portions)::integer)
    where id = l.freezer_batch_id and user_id = uid;
  end if;
  if l.plan_entry_id is not null then
    update mealprep.plan_entries set eaten = false where id = l.plan_entry_id and user_id = uid;
  end if;
  delete from mealprep.eaten_log where id = l.id and user_id = uid;
  return true;
end $$;

revoke all on function mealprep.ensure_defaults() from public, anon;
revoke all on function mealprep.save_meal(jsonb, jsonb, jsonb) from public, anon;
revoke all on function mealprep.mark_eaten(uuid, uuid, date, numeric, numeric, numeric, boolean, uuid) from public, anon;
revoke all on function mealprep.undo_eaten(uuid) from public, anon;
grant execute on function mealprep.ensure_defaults() to authenticated;
grant execute on function mealprep.save_meal(jsonb, jsonb, jsonb) to authenticated;
grant execute on function mealprep.mark_eaten(uuid, uuid, date, numeric, numeric, numeric, boolean, uuid) to authenticated;
grant execute on function mealprep.undo_eaten(uuid) to authenticated;
revoke all on function mealprep.touch_updated_at() from public, anon;

-- Nieuwe tabellen of functies in dit schema krijgen standaard geen rechten voor anon.
alter default privileges in schema mealprep revoke all on tables from public, anon;
alter default privileges in schema mealprep revoke all on functions from public, anon;

-- ---------------------------------------------------------------------------
-- Back-up terugzetten: alles in één transactie. Lukt één rij niet, dan verandert er niets.
-- p = de JSON-back-up uit de app: {"app":"mealprep","version":1,"data":{"meals":[...], ...}}
-- Je eigen gegevens worden vervangen door die van de back-up. Rijen krijgen altijd jouw user_id,
-- ook als de back-up van een ander account komt; andermans gegevens raak je nooit aan (RLS).
-- ---------------------------------------------------------------------------
create or replace function mealprep.restore_backup(p jsonb)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  -- volgorde van invoegen; verwijderen gebeurt in omgekeerde volgorde (vreemde sleutels)
  tbls text[] := array['options', 'ingredients', 'meals', 'meal_ingredients', 'meal_steps', 'freezer_batches',
                       'plan_entries', 'plan_extras', 'eaten_log', 'shopping_lists', 'shopping_list_meals', 'shopping_items',
                       'portion_goals'];
  t text;
  rows jsonb;
  counts jsonb := '{}'::jsonb;
  n integer;
  i integer;
begin
  if uid is null then raise exception 'Niet ingelogd'; end if;
  if coalesce(p->>'app', '') <> 'mealprep' or jsonb_typeof(p->'data') <> 'object' then
    raise exception 'Dit bestand is geen back-up van Mealprep' using errcode = '22023';
  end if;

  for i in reverse array_length(tbls, 1)..1 loop
    execute format('delete from mealprep.%I where user_id = $1', tbls[i]) using uid;
  end loop;

  foreach t in array tbls loop
    select coalesce(jsonb_agg(e || jsonb_build_object('user_id', uid)), '[]'::jsonb)
      into rows
      from jsonb_array_elements(coalesce(p->'data'->t, '[]'::jsonb)) e;
    execute format('insert into mealprep.%1$I select * from jsonb_populate_recordset(null::mealprep.%1$I, $1)', t) using rows;
    get diagnostics n = row_count;
    counts := counts || jsonb_build_object(t, n);
  end loop;

  -- Instellingen: één rij per gebruiker, bijwerken in plaats van vervangen.
  if jsonb_typeof(p->'data'->'settings') = 'array' and jsonb_array_length(p->'data'->'settings') > 0 then
    insert into mealprep.settings (user_id, day_max_kcal, day_min_protein, theme, onboarded)
    select uid, s.day_max_kcal, s.day_min_protein, coalesce(s.theme, 'system'), true
      from jsonb_populate_record(null::mealprep.settings, p->'data'->'settings'->0) s
    on conflict (user_id) do update
      set day_max_kcal = excluded.day_max_kcal, day_min_protein = excluded.day_min_protein,
          theme = excluded.theme, onboarded = true;
  end if;

  return counts;
end;
$$;

revoke all on function mealprep.restore_backup(jsonb) from public, anon;
grant execute on function mealprep.restore_backup(jsonb) to authenticated;


-- ---------------------------------------------------------------------------
-- Migratie (december 2026): soorten maaltijd = de momenten van je dag.
-- "hoofdmaaltijd" wordt "avondeten"; het doel van een hoofdmaaltijd geldt voor lunch én avondeten.
-- Veilig om opnieuw uit te voeren.
-- ---------------------------------------------------------------------------
alter table mealprep.meals drop constraint if exists meals_kind_check;
alter table mealprep.portion_goals drop constraint if exists portion_goals_kind_check;

update mealprep.meals set kind = 'avondeten' where kind = 'hoofdmaaltijd';

insert into mealprep.portion_goals (user_id, kind, max_kcal, min_protein)
  select g.user_id, k.kind, g.max_kcal, g.min_protein
    from mealprep.portion_goals g
    cross join (values ('lunch'), ('avondeten')) as k(kind)
   where g.kind = 'hoofdmaaltijd'
  on conflict (user_id, kind) do nothing;
delete from mealprep.portion_goals where kind = 'hoofdmaaltijd';

alter table mealprep.meals alter column kind set default 'avondeten';
alter table mealprep.meals add constraint meals_kind_check check (kind in ('ontbijt', 'lunch', 'avondeten', 'snack'));
alter table mealprep.portion_goals add constraint portion_goals_kind_check check (kind in ('ontbijt', 'lunch', 'avondeten', 'snack'));
