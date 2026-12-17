import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, ListChecks, Plus, RefreshCw, ShoppingBasket, Trash2, Undo2, X } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { SelectField, Sheet, Stepper } from '../../components/kit';
import { EmptyState, Notice } from '../../components/ui';
import { useToast } from '../../components/toast';
import { addDays, mondayOf, piecesFor } from '../../lib/calc';
import { date, num, weight } from '../../lib/format';
import * as db from '../../lib/db';
import type { ShoppingItemRow, ShoppingListRow } from '../../lib/database.types';
import { computeItems, needsFor, planHash } from './shopping';
import { newOpId } from '../../app/derive';

/** De lijst waar je nu mee bezig bent: de nieuwste open lijst. */
export function useOpenList(): ShoppingListRow | undefined {
  const { data } = useStore();
  return data.lists.find((l) => l.status === 'open');
}

/** Aantal dingen dat nog gekocht moet worden (voor het bolletje op de tab). */
export function useShoppingBadge(): number {
  const { data } = useStore();
  const list = useOpenList();
  if (!list) return 0;
  return data.items.filter((i) => i.list_id === list.id && !i.checked && !i.in_house).length;
}

export function BoodschappenScreen() {
  const list = useOpenList();
  return list ? <ListView list={list} /> : <StartView />;
}

// ---------------------------------------------------------------- Nog geen lijst

function StartView() {
  const { data, meals, mealById, today, refresh } = useStore();
  const { optionsOf } = useBasics();
  const toast = useToast();
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const hasMeals = meals.some((m) => !m.meal.archived);
  const thisMonday = mondayOf(today);
  const periods = [
    { key: 'deze', label: 'Rest van deze week', start: today, end: addDays(thisMonday, 6) },
    { key: 'volgende', label: 'Volgende week', start: addDays(thisMonday, 7), end: addDays(thisMonday, 13) },
  ];
  const plannedIn = (s: string, e: string) => data.plan.filter((p) => p.day >= s && p.day <= e && !p.from_freezer).length;
  const fromFreezerIn = (s: string, e: string) => data.plan.filter((p) => p.day >= s && p.day <= e && p.from_freezer).length;

  async function fromWeek(start: string, end: string) {
    setBusy(true);
    try {
      const listLike = { source: 'week' as const, period_start: start, period_end: end };
      const items = computeItems(needsFor(listLike, data, []), mealById, data, optionsOf('department'));
      await db.createShoppingList({ name: `Week ${date(start)} – ${date(end)}`, ...listLike, plan_hash: planHash(data, start, end) }, [], items);
      await refresh();
      toast('Boodschappenlijst gemaakt');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!hasMeals) {
    return (
      <Screen title="Boodschappen" main>
        <EmptyState icon={<ShoppingBasket size={26} />} title="Nog geen boodschappenlijst" text="Je lijst maak je uit je weekplanning of uit meals die je zelf kiest. Voeg eerst een meal toe.">
          <Link to="/meals/nieuw" className="btn btn--primary">
            <Plus size={18} aria-hidden="true" />
            Meal toevoegen
          </Link>
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen title="Boodschappen" main>
      <EmptyState
        icon={<ShoppingBasket size={26} />}
        title="Nog geen boodschappenlijst"
        text="Maak een lijst uit je weekplanning, of kies zelf welke meals je wilt koken. Porties die uit de vriezer komen, koop je niet opnieuw."
      />
      {periods.map((p) => {
        const n = plannedIn(p.start, p.end);
        const f = fromFreezerIn(p.start, p.end);
        return (
          <section key={p.key} className="card stack">
            <h2 className="section-title">{p.label}</h2>
            <p className="small muted">
              {date(p.start)} – {date(p.end)} · {n === 1 ? '1 meal om te koken' : `${n} meals om te koken`}
              {f > 0 && ` · ${f} uit de vriezer`}
            </p>
            {n > 0 ? (
              <button type="button" className="btn btn--primary" disabled={busy} onClick={() => fromWeek(p.start, p.end)}>
                <CalendarDays size={18} aria-hidden="true" />
                Lijst maken uit de week
              </button>
            ) : (
              <Link to={p.key === 'volgende' ? `/week?w=${addDays(thisMonday, 7)}` : '/week'} className="btn">
                Eerst plannen in Week
              </Link>
            )}
          </section>
        );
      })}
      <button type="button" className="btn" onClick={() => setCustom(true)}>
        <ListChecks size={18} aria-hidden="true" />
        Zelf meals kiezen
      </button>
      <CustomListSheet open={custom} onClose={() => setCustom(false)} />
    </Screen>
  );
}

function CustomListSheet({ open, onClose, listId }: { open: boolean; onClose: () => void; listId?: string }) {
  const { data, meals, mealById, refresh } = useStore();
  const { optionsOf } = useBasics();
  const toast = useToast();
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const options = meals.filter((m) => !m.meal.archived).sort((a, b) => a.meal.name.localeCompare(b.meal.name, 'nl'));
  const ids = Object.keys(picked);

  async function save() {
    if (!ids.length) return;
    setBusy(true);
    try {
      const chosen = ids.map((id) => ({ meal_id: id, portions: picked[id] }));
      if (listId) {
        const list = data.lists.find((l) => l.id === listId)!;
        const prevMeals = data.listMeals.filter((m) => m.list_id === listId).map((m) => ({ meal_id: m.meal_id, portions: Number(m.portions) }));
        const all = [...prevMeals, ...chosen];
        const items = computeItems(needsFor(list, data, all), mealById, data, optionsOf('department'), data.items.filter((i) => i.list_id === listId));
        await db.replaceComputedItems(listId, items, list.plan_hash, all);
      } else {
        const listLike = { source: 'custom' as const, period_start: null, period_end: null };
        const items = computeItems(needsFor(listLike, data, chosen), mealById, data, optionsOf('department'));
        await db.createShoppingList({ name: 'Eigen keuze', ...listLike, plan_hash: null }, chosen, items);
      }
      await refresh();
      toast(listId ? 'Toegevoegd aan je lijst' : 'Boodschappenlijst gemaakt');
      setPicked({});
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={listId ? 'Meals toevoegen aan je lijst' : 'Zelf meals kiezen'}
      footer={
        <button type="button" className="btn btn--primary btn--block" disabled={!ids.length || busy} onClick={save}>
          {ids.length ? `${ids.length === 1 ? '1 meal' : `${ids.length} meals`} op de lijst zetten` : 'Kies minstens één meal'}
        </button>
      }
    >
      <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {options.map((m) => {
          const on = m.meal.id in picked;
          return (
            <li key={m.meal.id} className="list-row" style={{ flexWrap: 'wrap' }}>
              <label className="check-row" style={{ flex: 1, minWidth: 0 }}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    setPicked((p) => {
                      const n = { ...p };
                      if (on) delete n[m.meal.id];
                      else n[m.meal.id] = Number(m.meal.portions_per_batch) || 1;
                      return n;
                    })
                  }
                />
                <span className="list-row__title">{m.meal.name}</span>
              </label>
              {on && <Stepper label={`Porties ${m.meal.name}`} value={picked[m.meal.id]} onChange={(v) => setPicked((p) => ({ ...p, [m.meal.id]: v }))} min={1} max={60} unit={(v) => (v === 1 ? "portie" : "porties")} />}
            </li>
          );
        })}
      </ul>
      <p className="small muted">Standaard een hele batch. Pas het aantal porties aan als je meer of minder kookt.</p>
    </Sheet>
  );
}

// ---------------------------------------------------------------- De lijst

function ListView({ list }: { list: ShoppingListRow }) {
  const { data, mealById, ingredientById, refresh, patch, runOrQueue } = useStore();
  const { optionsOf } = useBasics();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [addMeals, setAddMeals] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const items = useMemo(() => data.items.filter((i) => i.list_id === list.id).sort((a, b) => a.position - b.position), [data.items, list.id]);
  const listMeals = data.listMeals.filter((m) => m.list_id === list.id);
  const stale = list.source === 'week' && list.period_start && list.period_end && planHash(data, list.period_start, list.period_end) !== (list.plan_hash ?? '');
  const toBuy = items.filter((i) => !i.in_house);
  const inHouse = items.filter((i) => i.in_house);
  const openCount = toBuy.filter((i) => !i.checked).length;

  const order = optionsOf('department');
  const groups = useMemo(() => {
    const map = new Map<string, ShoppingItemRow[]>();
    for (const i of toBuy) {
      const d = i.department || 'Andere';
      map.set(d, [...(map.get(d) ?? []), i]);
    }
    const rank = (d: string) => {
      const x = order.findIndex((o) => o.toLowerCase() === d.toLowerCase());
      return x < 0 ? 999 : x;
    };
    return [...map].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'nl'));
  }, [toBuy, order]);

  /** Meteen tonen, daarna bewaren; lukt dat niet, dan terugzetten. */
  async function setItem(item: ShoppingItemRow, p: Partial<Pick<ShoppingItemRow, 'checked' | 'in_house'>>) {
    patch((d) => ({ ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, ...p } : i)) }));
    try {
      // Offline gaat het vinkje in de wachtrij en blijft het gewoon staan.
      await runOrQueue({ kind: 'shop', id: newOpId(), at: Date.now(), itemId: item.id, patch: p });
    } catch (e) {
      patch((d) => ({ ...d, items: d.items.map((i) => (i.id === item.id ? item : i)) }));
      toast((e as Error).message);
    }
  }

  async function update() {
    if (!list.period_start || !list.period_end) return;
    setBusy(true);
    try {
      const extra = listMeals.map((m) => ({ meal_id: m.meal_id, portions: Number(m.portions) }));
      const next = computeItems(needsFor(list, data, extra), mealById, data, order, items);
      await db.replaceComputedItems(list.id, next, planHash(data, list.period_start, list.period_end));
      await refresh();
      toast('Lijst bijgewerkt. Je vinkjes zijn bewaard.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addItem(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const row = await db.addManualItem(list.id, newName, newDept, items.length);
      patch((d) => ({ ...d, items: [...d.items, row] }));
      setNewName('');
      toast(`${row.name} toegevoegd`);
    } catch (err) {
      toast((err as Error).message);
    }
  }

  async function removeItem(item: ShoppingItemRow) {
    try {
      await db.deleteShoppingItem(item.id);
      patch((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }));
      toast(`${item.name} van je lijst gehaald`, {
        action: {
          label: 'Maak ongedaan',
          onClick: async () => {
            await db.restoreShoppingItem(item);
            await refresh();
          },
        },
      });
    } catch (e) {
      toast((e as Error).message);
    }
  }

  async function finish(remove: boolean) {
    setBusy(true);
    try {
      if (remove) await db.deleteShoppingList(list.id);
      else await db.setListStatus(list.id, 'done');
      await refresh();
      setConfirmDone(false);
      toast(remove ? 'Lijst verwijderd' : 'Lijst afgerond', remove ? undefined : {
        action: {
          label: 'Maak ongedaan',
          onClick: async () => {
            await db.setListStatus(list.id, 'open');
            await refresh();
          },
        },
      });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const amount = (i: ShoppingItemRow) => {
    if (i.amount_g == null) return null;
    const ing = i.ingredient_id ? ingredientById.get(i.ingredient_id) : undefined;
    const pcs = piecesFor(Number(i.amount_g), ing?.grams_per_piece == null ? null : Number(ing.grams_per_piece));
    return (
      <span className="num shop-item__amount">
        {weight(Number(i.amount_g))}
        {pcs != null && <small className="muted"> · ±{num(pcs)} {pcs === 1 ? 'stuk' : 'stuks'}</small>}
      </span>
    );
  };

  return (
    <Screen title="Boodschappen" main>
      <header className="stack" style={{ gap: 'var(--s1)' }}>
        <p className="small muted">
          {list.source === 'week' ? `Uit je week · ${date(list.period_start)} – ${date(list.period_end)}` : 'Eigen keuze'}
          {listMeals.length > 0 && ` · ${listMeals.map((m) => `${mealById.get(m.meal_id)?.meal.name ?? 'meal'} (${num(m.portions, 2)})`).join(', ')}`}
        </p>
        <p>
          <strong className="num" style={{ fontSize: 'var(--fs-xl)' }}>{openCount}</strong> {openCount === 1 ? 'ding' : 'dingen'} nog te kopen
        </p>
      </header>

      {stale && (
        <Notice tone="warn">
          <div className="stack" style={{ gap: 'var(--s2)' }}>
            <p className="small">Je planning is veranderd sinds je deze lijst maakte.</p>
            <button type="button" className="btn" onClick={update} disabled={busy}>
              <RefreshCw size={16} aria-hidden="true" />
              Lijst bijwerken
            </button>
          </div>
        </Notice>
      )}

      {items.length === 0 && <p className="muted">Er staat niets op deze lijst. Voeg zelf iets toe of kies meals.</p>}

      {groups.map(([dept, list]) => (
        <section key={dept} className="card shop-group" aria-label={dept}>
          <h2 className="section-title">{dept}</h2>
          <ul>
            {list.map((i) => (
              <li key={i.id} className={`shop-item${i.checked ? ' is-checked' : ''}`}>
                <label className="shop-item__check">
                  <input type="checkbox" checked={i.checked} onChange={() => setItem(i, { checked: !i.checked })} />
                  <span className="shop-item__name">{i.name}</span>
                  {amount(i)}
                </label>
                {!i.manual && (
                  <button type="button" className="btn btn--ghost shop-item__have" onClick={() => setItem(i, { in_house: true, checked: false })}>
                    Heb ik al
                  </button>
                )}
                <button type="button" className="icon-btn" aria-label={`${i.name} van je lijst halen`} title="Van je lijst halen" onClick={() => removeItem(i)}>
                  <X size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {inHouse.length > 0 && (
        <section className="card shop-group" aria-label="Heb ik al in huis">
          <h2 className="section-title">Heb ik al in huis</h2>
          <ul>
            {inHouse.map((i) => (
              <li key={i.id} className="shop-item is-checked">
                <span className="shop-item__check">
                  <Check size={18} aria-hidden="true" />
                  <span className="shop-item__name">{i.name}</span>
                  {amount(i)}
                </span>
                <button type="button" className="btn btn--ghost shop-item__have" onClick={() => setItem(i, { in_house: false })}>
                  <Undo2 size={16} aria-hidden="true" />
                  Toch kopen
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {adding ? (
        <form className="card stack" onSubmit={addItem}>
          <div className="field">
            <label className="field__label" htmlFor="los-item">
              Iets anders op de lijst
            </label>
            <input id="los-item" className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Bv. keukenrol" autoFocus maxLength={120} />
          </div>
          <SelectField label="Afdeling" value={newDept} onChange={setNewDept} empty="Andere" options={order.map((o) => ({ value: o, label: o }))} />
          <div className="row">
            <button type="submit" className="btn btn--primary" disabled={!newName.trim()}>
              Toevoegen
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setAdding(false)}>
              Klaar
            </button>
          </div>
        </form>
      ) : (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            Iets toevoegen
          </button>
          <button type="button" className="btn" onClick={() => setAddMeals(true)}>
            <Plus size={18} aria-hidden="true" />
            Meals toevoegen
          </button>
        </div>
      )}

      <button type="button" className="btn btn--ghost" onClick={() => setConfirmDone(true)}>
        Lijst afronden
      </button>

      <CustomListSheet open={addMeals} onClose={() => setAddMeals(false)} listId={list.id} />
      <Sheet open={confirmDone} onClose={() => setConfirmDone(false)} title="Lijst afronden">
        <p>
          {openCount > 0
            ? `Er staan nog ${openCount} ${openCount === 1 ? 'ding' : 'dingen'} open. Rond je de lijst toch af?`
            : 'Alles is gekocht. Na het afronden kun je een nieuwe lijst maken.'}
        </p>
        <button type="button" className="btn btn--primary" onClick={() => finish(false)} disabled={busy}>
          <Check size={18} aria-hidden="true" />
          Afronden
        </button>
        <button type="button" className="btn btn--danger" onClick={() => finish(true)} disabled={busy}>
          <Trash2 size={18} aria-hidden="true" />
          Lijst verwijderen
        </button>
      </Sheet>
    </Screen>
  );
}

/** "Op boodschappenlijst" op de receptkaart: op de open lijst, of een nieuwe lijst. */
export function AddToListSheet({ open, onClose, mealId, portions }: { open: boolean; onClose: () => void; mealId: string; portions: number }) {
  const { data, mealById, refresh } = useStore();
  const { optionsOf } = useBasics();
  const toast = useToast();
  const list = useOpenList();
  const [n, setN] = useState(portions);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(open);
  if (open !== last) {
    setLast(open);
    if (open) setN(portions);
  }
  const view = mealById.get(mealId);

  async function save() {
    setBusy(true);
    try {
      const chosen = { meal_id: mealId, portions: n };
      if (list) {
        const prev = data.listMeals.filter((m) => m.list_id === list.id).map((m) => ({ meal_id: m.meal_id, portions: Number(m.portions) }));
        const all = [...prev, chosen];
        const items = computeItems(needsFor(list, data, all), mealById, data, optionsOf('department'), data.items.filter((i) => i.list_id === list.id));
        await db.replaceComputedItems(list.id, items, list.plan_hash, all);
      } else {
        const listLike = { source: 'custom' as const, period_start: null, period_end: null };
        await db.createShoppingList({ name: 'Eigen keuze', ...listLike, plan_hash: null }, [chosen], computeItems(needsFor(listLike, data, [chosen]), mealById, data, optionsOf('department')));
      }
      await refresh();
      toast(list ? `${view?.meal.name} toegevoegd aan je lijst` : 'Boodschappenlijst gemaakt');
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Op boodschappenlijst"
      footer={
        <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={busy}>
          {list ? 'Toevoegen aan je lijst' : 'Nieuwe lijst maken'}
        </button>
      }
    >
      <p className="muted">{view?.meal.name}</p>
      <Stepper label="Porties" value={n} onChange={setN} min={1} max={60} unit={(v) => (v === 1 ? "portie" : "porties")} />
      <p className="small muted">{list ? 'De ingrediënten komen bij je open lijst. Wat je al afvinkte, blijft afgevinkt.' : 'Je hebt nog geen open lijst, dus er komt een nieuwe.'}</p>
    </Sheet>
  );
}
