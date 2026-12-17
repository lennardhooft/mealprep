import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, ShoppingBasket, Snowflake, Sun, Trash2, Undo2, Utensils } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore, type MealView } from '../../app/Store';
import { useEat, useRemovePlanEntry, useUndoEaten } from '../../app/actions';
import { buildDay, MOMENTS } from '../../app/derive';
import { GoalBadge } from '../../components/kit';
import { EmptyState, Notice } from '../../components/ui';
import { useToast } from '../../components/toast';
import { PlanSheet } from '../week/PlanSheet';
import { ExtraSheet } from '../week/ExtraSheet';
import { DayStatusBadge, useFreezerShortage } from '../week/WeekScreen';
import { StatusBadge } from '../vriezer/VriezerScreen';
import { useShoppingBadge } from '../boodschappen/BoodschappenScreen';
import { bestBefore, checkGoal, dayRemaining, dayStatus, rankSuggestions } from '../../lib/calc';
import { date, kcal, longDate, MOMENT_LABEL, num } from '../../lib/format';
import * as db from '../../lib/db';

export function VandaagScreen() {
  const { data, meals, mealById, today, refresh } = useStore();
  const { dayGoal, goalFor } = useBasics();
  const eat = useEat();
  const undoEaten = useUndoEaten();
  const removeEntry = useRemovePlanEntry();
  const toast = useToast();
  const shortage = useFreezerShortage();
  const toBuy = useShoppingBadge();
  const [planning, setPlanning] = useState(false);
  const [planMeal, setPlanMeal] = useState<string | undefined>();
  const [extra, setExtra] = useState(false);

  const day = useMemo(() => buildDay(today, data.plan, data.extras, data.eaten, mealById), [today, data.plan, data.extras, data.eaten, mealById]);
  const status = dayStatus(day.total, dayGoal);
  const rem = dayRemaining(day.total, dayGoal);

  // "Wat eet ik vandaag?": eerst wat bijna op moet, dan wat ik het langst niet at.
  const suggestions = useMemo(() => {
    const plannedToday = new Set(day.entries.map((e) => e.entry.meal_id));
    const choices = meals
      .filter((m) => m.inFreezer > 0 && (m.meal.kind === 'lunch' || m.meal.kind === 'avondeten') && !plannedToday.has(m.meal.id))
      .map((m) => {
        const oldest = data.batches
          .filter((b) => b.meal_id === m.meal.id && b.count - b.eaten - b.discarded > 0)
          .sort((a, b) => a.frozen_on.localeCompare(b.frozen_on))[0];
        return { mealId: m.meal.id, status: m.freezerStatus ?? 'geen_datum', bestBefore: oldest ? bestBefore(oldest.frozen_on, m.meal.shelf_life_months) : null, lastEaten: m.lastEaten };
      });
    return rankSuggestions(choices)
      .slice(0, 3)
      .map((c) => ({ ...c, view: mealById.get(c.mealId)! }));
  }, [meals, data.batches, day.entries, mealById]);

  const urgent = meals.filter((m) => m.inFreezer > 0 && (m.freezerStatus === 'eerst_opeten' || m.freezerStatus === 'over_datum'));
  const hasMeals = meals.some((m) => !m.meal.archived);

  async function undo(logId: string, name: string) {
    try {
      await undoEaten(logId);
      toast(`${name}: niet meer als gegeten geteld`);
    } catch (e) {
      toast((e as Error).message);
    }
  }

  if (!hasMeals && !day.entries.length && !day.extras.length && !day.loose.length) {
    return (
      <Screen title="Vandaag" main>
        <EmptyState icon={<Sun size={26} />} title="Nog niets voor vandaag" text="Hier zie je wat je vandaag eet en hoeveel kcal en eiwit je nog over hebt. Begin met je eerste meal.">
          <Link to="/meals/nieuw" className="btn btn--primary">
            <Plus size={18} aria-hidden="true" />
            Meal toevoegen
          </Link>
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen title="Vandaag" main>
      <p className="muted" style={{ marginTop: 'calc(var(--s2) * -1)' }}>
        {longDate(today).replace(/^./, (c) => c.toUpperCase())}
      </p>

      {/* Dagtotaal */}
      <section className="card stack today-total" aria-labelledby="dagtotaal">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="dagtotaal" className="section-title">
            Vandaag
          </h2>
          <DayStatusBadge status={status} />
        </div>
        <div className="today-total__nums">
          <p>
            <strong className="num">{kcal(day.total.kcal)}</strong>
            <span className="muted"> {dayGoal?.maxKcal != null ? `/ ${kcal(dayGoal.maxKcal)} kcal` : 'kcal'}</span>
          </p>
          <p>
            <strong className="num">{num(day.total.protein, 0)}</strong>
            <span className="muted"> {dayGoal?.minProtein != null ? `/ ${num(dayGoal.minProtein, 0)} g eiwit` : 'g eiwit'}</span>
          </p>
        </div>
        <p className="small muted">
          Gegeten {kcal(day.eaten.kcal)} kcal, nog gepland {kcal(day.planned.kcal)} kcal.
          {rem.kcalLeft != null && (rem.kcalLeft >= 0 ? ` Je hebt nog ${kcal(rem.kcalLeft)} kcal over.` : ` ${kcal(-rem.kcalLeft)} kcal boven je doel.`)}
          {rem.proteinToGo != null && rem.proteinToGo > 0 && ` Nog ${num(rem.proteinToGo, 0)} g eiwit nodig.`}
        </p>
        {!dayGoal && (
          <p className="small">
            <Link to="/instellingen">Stel een dagdoel in</Link> om te zien hoeveel je nog over hebt.
          </p>
        )}
      </section>

      {/* Meldingen */}
      {urgent.length > 0 && (
        <Notice tone="warn">
          <p className="small">
            <Link to="/vriezer">Eerst opeten:</Link> {urgent.map((u) => `${u.meal.name} (${u.inFreezer})`).join(', ')}.
          </p>
        </Notice>
      )}
      {shortage.length > 0 && (
        <Notice tone="warn">
          <p className="small">
            Vanaf vandaag plan je meer uit de vriezer dan er ligt: {shortage.map((s) => `${s.name} (${s.need} gepland, ${s.have} in vriezer)`).join(', ')}.
          </p>
        </Notice>
      )}
      {toBuy > 0 && (
        <Link to="/boodschappen" className="notice notice--info today-link">
          <ShoppingBasket size={18} aria-hidden="true" />
          <span className="small">
            Nog {toBuy} {toBuy === 1 ? 'ding' : 'dingen'} op je boodschappenlijst
          </span>
        </Link>
      )}

      {/* Planning van vandaag */}
      <section className="stack" aria-labelledby="vandaag-plan">
        <h2 id="vandaag-plan" className="section-title">
          Op het menu
        </h2>
        {day.entries.length === 0 && day.loose.length === 0 && <p className="muted">Je hebt voor vandaag nog niets gepland.</p>}
        <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {MOMENTS.flatMap((m) => day.entries.filter((e) => e.entry.moment === m)).map((e) => {
            const v = e.view;
            const goal = v ? checkGoal(v.perPortion, goalFor(v.meal.kind)) : null;
            return (
              <li key={e.entry.id} className={`list-row today-entry${e.entry.eaten ? ' is-eaten' : ''}`}>
                <div className="list-row__main">
                  <span className="small muted">{MOMENT_LABEL[e.entry.moment]}</span>
                  {v ? (
                    <Link to={`/meals/${v.meal.id}`} className="list-row__title">
                      {v.meal.name}
                    </Link>
                  ) : (
                    <span className="list-row__title">Verwijderde meal</span>
                  )}
                  <span className="meta">
                    <span className="num">
                      {kcal(e.macros.kcal)} kcal · {num(e.macros.protein, 0)} g eiwit
                    </span>
                    {Number(e.entry.portions) !== 1 && <span>{num(e.entry.portions, 2)} porties</span>}
                    {e.entry.from_freezer && (
                      <span>
                        <Snowflake size={13} aria-hidden="true" /> uit vriezer
                      </span>
                    )}
                    {!e.entry.eaten && Number(e.entry.portions) === 1 && <GoalBadge result={goal} compact />}
                  </span>
                </div>
                {e.entry.eaten ? (
                  <button type="button" className="btn btn--ghost" onClick={() => e.log && undo(e.log.id, v?.meal.name ?? 'Meal')} disabled={!e.log}>
                    <Undo2 size={16} aria-hidden="true" />
                    Ongedaan
                  </button>
                ) : (
                  <div className="row today-entry__actions">
                    {v && (
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => eat({ view: v, portions: Number(e.entry.portions), fromFreezer: e.entry.from_freezer, planEntryId: e.entry.id })}
                      >
                        <Utensils size={18} aria-hidden="true" />
                        Opgegeten
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`${v?.meal.name ?? 'Meal'} uit je planning halen`}
                      title="Uit je planning halen"
                      onClick={() => removeEntry(e.entry, v?.meal.name ?? 'Meal')}
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
          {day.loose.map((l) => {
            const v = mealById.get(l.meal_id);
            return (
              <li key={l.id} className="list-row today-entry is-eaten">
                <div className="list-row__main">
                  <span className="small muted">Gegeten{l.freezer_batch_id ? ' uit de vriezer' : ''}</span>
                  <span className="list-row__title">{v?.meal.name ?? 'Meal'}</span>
                  <span className="meta num">
                    {kcal(Number(l.kcal))} kcal · {num(Number(l.protein), 0)} g eiwit
                  </span>
                </div>
                <button type="button" className="btn btn--ghost" onClick={() => undo(l.id, v?.meal.name ?? 'Meal')}>
                  <Undo2 size={16} aria-hidden="true" />
                  Ongedaan
                </button>
              </li>
            );
          })}
        </ul>
        {day.extras.length > 0 && (
          <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {day.extras.map((x) => (
              <li key={x.id} className="list-row">
                <div className="list-row__main">
                  <span className="small muted">Extra</span>
                  <span className="list-row__title">{x.name}</span>
                  <span className="meta num">
                    {kcal(Number(x.kcal))} kcal · {num(Number(x.protein), 0)} g eiwit
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`${x.name} verwijderen`}
                  onClick={async () => {
                    try {
                      await db.deleteExtra(x.id);
                      await refresh();
                      toast(`${x.name} verwijderd`, {
                        action: {
                          label: 'Maak ongedaan',
                          onClick: async () => {
                            await db.addExtra(x.day, x.name, Number(x.kcal), Number(x.protein));
                            await refresh();
                          },
                        },
                      });
                    } catch (err) {
                      toast((err as Error).message);
                    }
                  }}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPlanMeal(undefined);
              setPlanning(true);
            }}
          >
            <Plus size={18} aria-hidden="true" />
            Meal plannen
          </button>
          <button type="button" className="btn" onClick={() => setExtra(true)}>
            <Plus size={18} aria-hidden="true" />
            Extra
          </button>
        </div>
      </section>

      {/* Voorstel */}
      {suggestions.length > 0 && (
        <section className="stack" aria-labelledby="voorstel">
          <h2 id="voorstel" className="section-title">
            Wat eet ik vandaag?
          </h2>
          <p className="small muted">Uit je vriezer: eerst wat bijna op moet, dan wat je het langst niet at.</p>
          <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {suggestions.map((s) => (
              <Suggestion
                key={s.mealId}
                view={s.view}
                lastEaten={s.lastEaten}
                onPlan={() => {
                  setPlanMeal(s.mealId);
                  setPlanning(true);
                }}
                onEat={() => eat({ view: s.view, fromFreezer: true })}
              />
            ))}
          </ul>
        </section>
      )}

      <PlanSheet open={planning} onClose={() => setPlanning(false)} day={today} mealId={planMeal} />
      <ExtraSheet day={extra ? today : null} onClose={() => setExtra(false)} />
    </Screen>
  );
}

function Suggestion({ view, lastEaten, onPlan, onEat }: { view: MealView; lastEaten: string | null; onPlan: () => void; onEat: () => void }) {
  return (
    <li className="list-row" style={{ flexWrap: 'wrap' }}>
      <div className="list-row__main">
        <Link to={`/meals/${view.meal.id}`} className="list-row__title">
          {view.meal.name}
        </Link>
        <span className="meta">
          <span className="num">
            {view.inFreezer} in vriezer · {kcal(view.perPortion.kcal)} kcal
          </span>
          {view.freezerStatus && <StatusBadge status={view.freezerStatus} />}
          <span>{lastEaten ? `laatst gegeten ${date(lastEaten)}` : 'nog nooit gegeten'}</span>
        </span>
      </div>
      <div className="row">
        <button type="button" className="btn" onClick={onPlan}>
          <Check size={16} aria-hidden="true" />
          Plannen
        </button>
        <button type="button" className="btn btn--primary" onClick={onEat}>
          <Utensils size={16} aria-hidden="true" />
          Opgegeten
        </button>
      </div>
    </li>
  );
}
