import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, Pencil, Plus, Snowflake, Trash2, Utensils } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useStore, type MealView } from '../../app/Store';
import { useEat, useRemoveFreezerBatch } from '../../app/actions';
import { SelectField, Sheet } from '../../components/kit';
import { EmptyState, Notice, NumberField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { FreezeSheet } from '../meals/FreezeSheet';
import { bestBefore, FREEZER_STATUS_LABEL, freezerStatus, pickBatchToEat, portionsLeft, STATUS_ORDER, type FreezerStatus } from '../../lib/calc';
import { date } from '../../lib/format';
import * as db from '../../lib/db';
import type { FreezerBatchRow } from '../../lib/database.types';

interface Group {
  view: MealView;
  batches: (FreezerBatchRow & { left: number; bb: string | null; status: FreezerStatus })[];
  left: number;
  status: FreezerStatus;
}

export function StatusBadge({ status }: { status: FreezerStatus }) {
  const cls = status === 'eerst_opeten' ? 'badge--accent' : status === 'over_datum' ? 'badge--warn' : status === 'goed' ? 'badge--ok' : 'badge--neutral';
  return <span className={`badge ${cls}`}>{FREEZER_STATUS_LABEL[status]}</span>;
}

export function VriezerScreen() {
  const { data, mealById, today } = useStore();
  const eat = useEat();
  const removeBatch = useRemoveFreezerBatch();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState<string | null>(null);
  const [pickMeal, setPickMeal] = useState(false);
  const [editing, setEditing] = useState<Group['batches'][number] | null>(null);
  const showEmpty = params.get('alles') === '1';
  const open = new Set((params.get('open') ?? '').split(',').filter(Boolean));

  const groups = useMemo<Group[]>(() => {
    const by = new Map<string, Group>();
    for (const b of data.batches) {
      const view = mealById.get(b.meal_id);
      if (!view) continue;
      const left = portionsLeft(b);
      const bb = bestBefore(b.frozen_on, view.meal.shelf_life_months);
      const status = freezerStatus(bb, today, left);
      const g = by.get(b.meal_id) ?? { view, batches: [], left: 0, status: 'op' as FreezerStatus };
      g.batches.push({ ...b, left, bb, status });
      g.left += left;
      if (left > 0 && (g.status === 'op' || STATUS_ORDER[status] < STATUS_ORDER[g.status])) g.status = status;
      by.set(b.meal_id, g);
    }
    for (const g of by.values()) g.batches.sort((a, b) => a.frozen_on.localeCompare(b.frozen_on));
    // Wat eerst op moet, bovenaan.
    return [...by.values()].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.view.meal.name.localeCompare(b.view.meal.name, 'nl'));
  }, [data.batches, mealById, today]);

  const visible = groups.filter((g) => showEmpty || g.left > 0);
  const urgent = groups.filter((g) => g.left > 0 && (g.status === 'eerst_opeten' || g.status === 'over_datum'));
  const total = groups.reduce((a, g) => a + g.left, 0);

  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const p = new URLSearchParams(params);
    if (next.size) p.set('open', [...next].join(','));
    else p.delete('open');
    setParams(p, { replace: true });
  };

  const mealsWithRecipe = [...mealById.values()].filter((v) => !v.meal.archived).sort((a, b) => a.meal.name.localeCompare(b.meal.name, 'nl'));

  return (
    <Screen title="Vriezer" main>
      {groups.length === 0 ? (
        <EmptyState
          icon={<Snowflake size={26} />}
          title="Je vriezer is leeg"
          text={
            mealsWithRecipe.length
              ? 'Hier zie je hoeveel porties er liggen en wat eerst op moet. Vries porties in na het koken, of voeg ze hier toe.'
              : 'Hier zie je hoeveel porties er liggen en wat eerst op moet. Voeg eerst een meal toe, daarna vries je er porties van in.'
          }
        >
          {mealsWithRecipe.length ? (
            <button type="button" className="btn btn--primary" onClick={() => setPickMeal(true)}>
              <Plus size={18} aria-hidden="true" />
              Porties invriezen
            </button>
          ) : (
            <Link to="/meals/nieuw" className="btn btn--primary">
              <Plus size={18} aria-hidden="true" />
              Meal toevoegen
            </Link>
          )}
        </EmptyState>
      ) : (
        <>
          <button type="button" className="btn btn--primary btn--block" onClick={() => setPickMeal(true)}>
            <Plus size={18} aria-hidden="true" />
            Porties invriezen
          </button>
          <p className="small muted">
            {total === 1 ? '1 portie' : `${total} porties`} in de vriezer
            {urgent.length > 0 && ` · ${urgent.length === 1 ? '1 meal moet' : `${urgent.length} meals moeten`} eerst op`}
          </p>
          {visible.length === 0 && <p className="muted">Alles is op. Vries nieuwe porties in, of toon ook de lege batches.</p>}
          <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {visible.map((g) => {
              const isOpen = open.has(g.view.meal.id);
              const canEat = pickBatchToEat(
                g.batches.map((b) => ({ id: b.id, mealId: b.meal_id, frozenOn: b.frozen_on, count: b.count, eaten: b.eaten, discarded: b.discarded })),
                g.view.meal.shelf_life_months,
                today,
              );
              return (
                <li key={g.view.meal.id}>
                  <div className="list-row" style={{ alignItems: 'flex-start' }}>
                    <button
                      type="button"
                      className="freezer-toggle"
                      aria-expanded={isOpen}
                      aria-controls={`batches-${g.view.meal.id}`}
                      onClick={() => toggle(g.view.meal.id)}
                    >
                      <span className="list-row__main">
                        <span className="list-row__title">{g.view.meal.name}</span>
                        <span className="meta">
                          <span className="num">
                            <strong style={{ color: 'var(--text)', fontSize: 'var(--fs-lg)' }}>{g.left}</strong>&nbsp;{g.left === 1 ? 'portie' : 'porties'}
                          </span>
                          {g.left > 0 && <StatusBadge status={g.status} />}
                        </span>
                      </span>
                      <ChevronDown size={20} aria-hidden="true" style={{ rotate: isOpen ? '180deg' : '0deg', transition: 'rotate var(--dur)' }} />
                    </button>
                    {g.left > 0 && (
                      <button
                        type="button"
                        className="btn"
                        disabled={!canEat}
                        title={canEat ? undefined : 'Alles wat er ligt is over datum'}
                        onClick={() => eat({ view: g.view, fromFreezer: true })}
                      >
                        <Utensils size={18} aria-hidden="true" />
                        Opgegeten
                      </button>
                    )}
                  </div>
                  {g.left > 0 && !canEat && (
                    <p className="small" style={{ padding: '0 var(--s4) var(--s3)' }}>
                      Alles wat er ligt is over datum. Gooi het weg of pas de datum aan.
                    </p>
                  )}
                  {isOpen && (
                    <ul id={`batches-${g.view.meal.id}`} className="batches">
                      {g.batches
                        .filter((b) => showEmpty || b.left > 0)
                        .map((b) => (
                          <li key={b.id} className="batch">
                            <div className="list-row__main">
                              <span>
                                Ingevroren {date(b.frozen_on)} · <strong className="num">{b.left}</strong> van {b.count} over
                              </span>
                              <span className="meta">
                                <span>{b.bb ? `Best vóór ${date(b.bb)}` : 'Geen houdbaarheid'}</span>
                                <StatusBadge status={b.status} />
                                {b.discarded > 0 && <span>{b.discarded} weggegooid</span>}
                              </span>
                              {b.note && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>{b.note}</span>}
                            </div>
                            <button type="button" className="btn" onClick={() => setEditing(b)}>
                              <Pencil size={16} aria-hidden="true" />
                              Aanpassen
                            </button>
                            {b.left > 0 && (
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`${g.view.meal.name} van ${date(b.frozen_on)} uit de vriezer halen`}
                                title="Uit de vriezer halen"
                                onClick={() => removeBatch(b, g.view.meal.name)}
                              >
                                <Trash2 size={18} aria-hidden="true" />
                              </button>
                            )}
                          </li>
                        ))}
                      <li className="batch">
                        <button type="button" className="btn btn--ghost" onClick={() => setAdding(g.view.meal.id)}>
                          <Plus size={16} aria-hidden="true" />
                          Porties toevoegen
                        </button>
                      </li>
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              const p = new URLSearchParams(params);
              if (showEmpty) p.delete('alles');
              else p.set('alles', '1');
              setParams(p, { replace: true });
            }}
          >
            {showEmpty ? 'Lege batches verbergen' : 'Ook lege batches tonen'}
          </button>
        </>
      )}

      <PickMealSheet
        open={pickMeal}
        onClose={() => setPickMeal(false)}
        meals={mealsWithRecipe}
        onPick={(id) => {
          setPickMeal(false);
          setAdding(id);
        }}
      />
      {adding && (
        <FreezeSheet
          open={!!adding}
          onClose={() => setAdding(null)}
          mealId={adding}
          mealName={mealById.get(adding)?.meal.name ?? ''}
          defaultCount={Number(mealById.get(adding)?.meal.portions_per_batch ?? 1)}
        />
      )}
      <BatchSheet batch={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

function PickMealSheet({ open, onClose, meals, onPick }: { open: boolean; onClose: () => void; meals: MealView[]; onPick: (id: string) => void }) {
  const [id, setId] = useState<string | null>(null);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Welke meal vries je in?"
      footer={
        <button type="button" className="btn btn--primary btn--block" disabled={!id} onClick={() => id && onPick(id)}>
          Verder
        </button>
      }
    >
      <SelectField label="Meal" value={id} onChange={setId} empty="Kies een meal…" options={meals.map((m) => ({ value: m.meal.id, label: m.meal.name }))} />
    </Sheet>
  );
}

/** Een batch aanpassen of porties weggooien (telt niet als gegeten). */
function BatchSheet({ batch, onClose }: { batch: (FreezerBatchRow & { left: number }) | null; onClose: () => void }) {
  const { refresh } = useStore();
  const toast = useToast();
  const [count, setCount] = useState<number | null>(null);
  const [frozenOn, setFrozenOn] = useState('');
  const [note, setNote] = useState('');
  const [discard, setDiscard] = useState<number | null>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);

  if (batch && batch.id !== lastId) {
    setLastId(batch.id);
    setCount(batch.count);
    setFrozenOn(batch.frozen_on);
    setNote(batch.note ?? '');
    setDiscard(1);
    setError(null);
  }

  async function save() {
    if (!batch) return;
    const used = batch.eaten + batch.discarded;
    if (!count || count < used || !Number.isInteger(count)) {
      setError(`Het aantal moet een geheel getal zijn van minstens ${Math.max(1, used)} (er zijn er al ${batch.eaten} opgegeten en ${batch.discarded} weggegooid).`);
      return;
    }
    setBusy(true);
    try {
      await db.updateFreezerBatch(batch.id, { count, frozen_on: frozenOn, note: note.trim() || null });
      await refresh();
      toast('Opgeslagen');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function throwAway() {
    if (!batch || !discard || discard < 1 || discard > batch.left || !Number.isInteger(discard)) {
      setError(`Je kunt 1 tot ${batch?.left ?? 0} porties weggooien.`);
      return;
    }
    setBusy(true);
    const before = batch.discarded;
    try {
      await db.updateFreezerBatch(batch.id, { discarded: before + discard });
      await refresh();
      onClose();
      toast(`${discard} ${discard === 1 ? 'portie' : 'porties'} weggegooid`, {
        action: {
          label: 'Maak ongedaan',
          onClick: async () => {
            await db.updateFreezerBatch(batch.id, { discarded: before });
            await refresh();
          },
        },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!batch) return;
    setBusy(true);
    try {
      await db.deleteFreezerBatch(batch.id);
      await refresh();
      toast('Batch verwijderd');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={!!batch}
      onClose={onClose}
      title="Batch aanpassen"
      footer={
        <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={busy}>
          {busy ? 'Bezig…' : 'Bewaren'}
        </button>
      }
    >
      {batch && (
        <>
          <NumberField label="Aantal ingevroren porties" value={count} onChange={setCount} integer min={1} />
          <div className="field">
            <label className="field__label" htmlFor="batch-date">
              Ingevroren op
            </label>
            <input id="batch-date" className="input" type="date" value={frozenOn} onChange={(e) => setFrozenOn(e.target.value)} />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="batch-note">
              Notitie
            </label>
            <textarea id="batch-note" className="textarea" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {batch.left > 0 && (
            <div className="card stack">
              <p className="section-title">Weggooien</p>
              <p className="small muted">Weggegooide porties tellen niet als gegeten.</p>
              <NumberField label="Hoeveel porties gooi je weg?" value={discard} onChange={setDiscard} integer min={1} />
              <button type="button" className="btn btn--danger" onClick={throwAway} disabled={busy}>
                <Trash2 size={18} aria-hidden="true" />
                Porties weggooien
              </button>
            </div>
          )}
          {batch.eaten === 0 && (
            <button type="button" className="btn btn--ghost btn--danger" onClick={remove} disabled={busy}>
              Hele batch verwijderen (per vergissing ingevoerd)
            </button>
          )}
          {error && <Notice tone="error">{error}</Notice>}
        </>
      )}
    </Sheet>
  );
}
