-- ============================================================================
-- Beveiligingstest (veilig: alles wordt aan het einde teruggedraaid)
-- ----------------------------------------------------------------------------
-- Plak in Supabase › SQL Editor en klik Run. Het resultaat verschijnt als
-- "foutmelding" die begint met TESTRESULTAAT: dat is bewust, want zo wordt alles
-- wat de test aanmaakte meteen weer ongedaan gemaakt. Elke regel moet "(ok)"
-- of het verwachte getal tonen. Vereist minstens één gebruiker.
-- ============================================================================
do $test$
declare
  a uuid; b uuid := gen_random_uuid();
  mid uuid; iid uuid; bid uuid; log1 mealprep.eaten_log; log2 mealprep.eaten_log;
  n int; res text := '';
begin
  select id into a from auth.users order by created_at limit 1;

  -- 1. Zonder login (rol anon) is niets leesbaar of uitvoerbaar
  execute 'set local role anon';
  begin
    perform count(*) from mealprep.meals;
    res := res || '1 anon: KON LEZEN (FOUT) | ';
  exception when insufficient_privilege then
    res := res || '1 anon leest niets (ok) | ';
  end;
  begin
    perform mealprep.ensure_defaults();
    res := res || '1b anon functie: KON (FOUT) | ';
  exception when insufficient_privilege then
    res := res || '1b anon functie geweigerd (ok) | ';
  end;
  execute 'reset role';

  -- 2. Gebruiker A maakt tijdelijke testgegevens
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform mealprep.ensure_defaults();
  insert into mealprep.ingredients (name, kcal, protein) values ('RLS-test ingredient', 100, 10) returning id into iid;
  mid := mealprep.save_meal(jsonb_build_object('name','RLS-test meal','portions_per_batch',4,'shelf_life_months',3),
                            jsonb_build_array(jsonb_build_object('ingredient_id', iid, 'amount_g', 400, 'basis', 'batch')), '[]'::jsonb);
  insert into mealprep.freezer_batches (meal_id, frozen_on, count) values (mid, current_date, 4) returning id into bid;

  -- 3. Twee keer "Opgegeten" met dezelfde id telt één keer; ongedaan maken herstelt alles
  log1 := mealprep.mark_eaten('11111111-1111-1111-1111-111111111111', mid, current_date, 1, 100, 10, true, null);
  log2 := mealprep.mark_eaten('11111111-1111-1111-1111-111111111111', mid, current_date, 1, 100, 10, true, null);
  select eaten into n from mealprep.freezer_batches where id = bid;
  res := res || '3 dubbel tikken: eaten=' || n || ' (verwacht 1), zelfde log=' || (log1.id = log2.id) || ' | ';
  perform mealprep.undo_eaten(log1.id);
  select eaten into n from mealprep.freezer_batches where id = bid;
  res := res || '3b ongedaan: eaten=' || n || ' (verwacht 0), logs=' || (select count(*) from mealprep.eaten_log) || ', nog eens=' || mealprep.undo_eaten(log1.id) || ' | ';

  -- 4-5. Regels van het datamodel
  begin
    delete from mealprep.ingredients where id = iid;
    res := res || '4 ingr weg: KON (FOUT) | ';
  exception when foreign_key_violation then
    res := res || '4 ingr in recept blijft (ok) | ';
  end;
  begin
    insert into mealprep.ingredients (name) values ('rls-TEST ingredient');
    res := res || '5 dubbele naam: KON (FOUT) | ';
  exception when unique_violation then
    res := res || '5 dubbele naam geweigerd (ok) | ';
  end;
  begin
    update mealprep.freezer_batches set eaten = 5 where id = bid;
    res := res || '5b opgegeten > aantal: KON (FOUT) | ';
  exception when check_violation then
    res := res || '5b opgegeten > aantal geweigerd (ok) | ';
  end;
  execute 'reset role';

  -- 6. Een tweede gebruiker B ziet en wijzigt niets van A
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from mealprep.meals; res := res || '6 B ziet meals van A: ' || n || ' | ';
  select count(*) into n from mealprep.ingredients; res := res || 'B ziet ingr: ' || n || ' | ';
  update mealprep.meals set name = 'gehackt' where id = mid; get diagnostics n = row_count; res := res || 'B wijzigt: ' || n || ' | ';
  delete from mealprep.freezer_batches where id = bid; get diagnostics n = row_count; res := res || 'B verwijdert: ' || n || ' | ';
  begin
    insert into mealprep.meals (user_id, name, portions_per_batch) values (a, 'inbraak', 1);
    res := res || 'B schrijft als A: KON (FOUT) | ';
  exception when insufficient_privilege or check_violation then
    res := res || 'B schrijft als A geweigerd (ok) | ';
  end;
  begin
    perform mealprep.mark_eaten(gen_random_uuid(), mid, current_date, 1, 1, 1, true, null);
    res := res || 'B eet van A: KON (FOUT) | ';
  exception when others then
    res := res || 'B eet van A geweigerd (ok) | ';
  end;
  execute 'reset role';

  raise exception 'TESTRESULTAAT (alles teruggedraaid): %', res;
end $test$;
