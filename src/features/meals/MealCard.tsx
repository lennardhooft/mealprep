import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArchiveRestore, CalendarPlus, ChefHat, Clock, Heart, Pencil, ShoppingBasket, Snowflake } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { GoalBadge, MacroStrip, Stepper } from '../../components/kit';
import { EmptyState, Notice, NumberField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { checkGoal, cookFor, fillingPerPortion, redistributeBatch } from '../../lib/calc';
import { date, kcal, KIND_LABEL, num, weight } from '../../lib/format';
import * as db from '../../lib/db';
import { FreezeSheet } from './FreezeSheet';
import { PlanSheet } from '../week/PlanSheet';
import { AddToListSheet } from '../boodschappen/BoodschappenScreen';

export function MealCard() {
  const { id = '' } = useParams();
  const { mealById, ing, ingredientById, refresh, patch, today } = useStore();
  const { goalFor } = useBasics();
  const toast = useToast();
  const navigate = useNavigate();
  const view = mealById.get(id);
  const batch = view ? Number(view.meal.portions_per_batch) : 1;
  const [portions, setPortions] = useState(batch);
  const [split, setSplit] = useState(batch);
  const [filling, setFilling] = useState<number | null>(null);
  const [freezeOpen, setFreezeOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  if (!view) {
    return (
      <Screen title="Meal" back={{ label: 'Meals', to: '/meals' }}>
        <EmptyState icon={<ChefHat size={26} />} title="Deze meal bestaat niet meer" text="Misschien heb je hem verwijderd. Ga terug naar je meals." />
      </Screen>
    );
  }

  const { meal, recipe, steps } = view;
  const goal = goalFor(meal.kind);
  const cook = cookFor(recipe, ing, batch, portions);
  const splitMacros = redistributeBatch(recipe, ing, split);
  const perFilling = fillingPerPortion(filling ?? 0, portions);
  const hasPortionLines = recipe.some((l) => l.basis === 'portion');

  async function toggleFavorite() {
    const next = !meal.favorite;
    patch((d) => ({ ...d, meals: d.meals.map((m) => (m.id === meal.id ? { ...m, favorite: next } : m)) }));
    try {
      await db.setMealFlags(meal.id, { favorite: next });
    } catch (e) {
      patch((d) => ({ ...d, meals: d.meals.map((m) => (m.id === meal.id ? { ...m, favorite: !next } : m)) }));
      toast((e as Error).message);
    }
  }

  async function unarchive() {
    try {
      await db.setMealFlags(meal.id, { archived: false });
      await refresh();
      toast('Meal staat terug bij je meals');
    } catch (e) {
      toast((e as Error).message);
    }
  }

  return (
    <Screen
      title={meal.name}
      back={{ label: 'Meals', to: '/meals' }}
      actions={
        <Link to={`/meals/${meal.id}/bewerken`} className="btn btn--ghost" style={{ minHeight: 44, padding: '0 8px' }}>
          <Pencil size={18} aria-hidden="true" />
          Bewerken
        </Link>
      }
    >
      <header className="stack">
        <h1 style={{ fontSize: 'var(--fs-2xl)', lineHeight: 1.15, overflowWrap: 'anywhere' }}>{meal.name}</h1>
        <div className="meta">
          <span>{KIND_LABEL[meal.kind]}</span>
          {meal.type && <span>{meal.type}</span>}
          {meal.protein_source && <span>{meal.protein_source}</span>}
          {meal.flavor && <span>{meal.flavor}</span>}
          {meal.score != null && <span>Score {meal.score}/5</span>}
          {view.inFreezer > 0 && (
            <span>
              <Snowflake size={14} aria-hidden="true" /> {view.inFreezer} in vriezer
            </span>
          )}
          {view.lastEaten && <span>Laatst gegeten {date(view.lastEaten)}</span>}
        </div>
        {meal.archived && (
          <Notice tone="warn">
            <div className="stack" style={{ flex: 1 }}>
              <p>Deze meal is gearchiveerd. Hij staat niet meer in je lijst, maar zijn geschiedenis blijft bewaard.</p>
              <button type="button" className="btn" onClick={unarchive}>
                <ArchiveRestore size={18} aria-hidden="true" />
                Terugzetten bij mijn meals
              </button>
            </div>
          </Notice>
        )}
      </header>

      <section className="card stack" aria-labelledby="per-portie">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="per-portie" className="section-title">
            Per portie
          </h2>
          <GoalBadge result={checkGoal(view.perPortion, goal)} />
        </div>
        <MacroStrip m={view.perPortion} big />
        {!goal && <p className="small muted">Stel een doel in voor {KIND_LABEL[meal.kind].toLowerCase()} in Instellingen om te zien of je het haalt.</p>}
        {recipe.length === 0 && <p className="small muted">Deze meal heeft nog geen ingrediënten. Tik op Bewerken om ze toe te voegen.</p>}
      </section>

      <div className="stack">
        <Link to={`/meals/${meal.id}/koken?porties=${portions}`} className="btn btn--primary btn--block" style={{ minHeight: 56 }}>
          <ChefHat size={20} aria-hidden="true" />
          Start met koken
        </Link>
        <div className="grid-2">
          <button type="button" className="btn" onClick={() => setFreezeOpen(true)}>
            <Snowflake size={18} aria-hidden="true" />
            In vriezer
          </button>
          <button type="button" className="btn" onClick={toggleFavorite} aria-pressed={meal.favorite}>
            <Heart size={18} aria-hidden="true" style={meal.favorite ? { color: 'var(--accent)', fill: 'currentColor' } : undefined} />
            {meal.favorite ? 'Favoriet' : 'Favoriet maken'}
          </button>
          <button type="button" className="btn" onClick={() => setPlanOpen(true)} disabled={meal.archived}>
            <CalendarPlus size={18} aria-hidden="true" />
            Zet in week
          </button>
          <button type="button" className="btn" onClick={() => setListOpen(true)} disabled={recipe.length === 0}>
            <ShoppingBasket size={18} aria-hidden="true" />
            Op boodschappenlijst
          </button>
        </div>
      </div>

      <section className="stack" aria-labelledby="koken">
        <h2 id="koken" className="section-title">
          Hoeveel porties kook je?
        </h2>
        <Stepper label="Porties koken" value={portions} onChange={setPortions} min={1} max={60} unit={(n) => (n === 1 ? 'portie' : 'porties')} />
        <p className="small muted">
          Dezelfde portie, meer of minder koken. Het recept is voor {num(batch, 1)} {batch === 1 ? 'portie' : 'porties'}.
        </p>
        {recipe.length > 0 && (
          <div className="list" role="table" aria-label="Ingrediënten">
            <div className="ing-row ing-row--head" role="row">
              <span role="columnheader">Ingrediënt</span>
              <span role="columnheader">Totaal</span>
              <span role="columnheader">Per portie</span>
            </div>
            {cook.lines.map((l, i) => (
              <div className="ing-row" role="row" key={i}>
                <span role="cell" className="ing-row__name">
                  {ingredientById.get(l.line.ingredientId)?.name ?? 'Onbekend ingrediënt'}
                  {l.line.basis === 'portion' ? (
                    <small className="muted"> · {l.measure ? `${l.measure} per portie` : 'per portie'}</small>
                  ) : (
                    l.measure && <small className="muted"> · {l.measure}</small>
                  )}
                </span>
                <span role="cell" className="num">
                  {weight(l.totalG)}
                </span>
                <span role="cell" className="num muted">
                  {weight(l.perPortionG)}
                </span>
              </div>
            ))}
            <div className="ing-row ing-row--total" role="row">
              <span role="cell">Totaal voor {num(portions, 1)} porties</span>
              <span role="cell" className="num">
                {kcal(cook.total.kcal)} kcal
              </span>
              <span role="cell" className="num">
                {num(cook.total.protein, 0)} g eiwit
              </span>
            </div>
          </div>
        )}
      </section>

      {recipe.length > 0 && (
        <section className="card stack" aria-labelledby="verdelen">
          <h2 id="verdelen" className="section-title">
            Batch anders verdelen
          </h2>
          <p className="small muted">
            Wat geeft deze batch ({num(batch, 1)} porties) als je hem over meer of minder porties verdeelt?
            {hasPortionLines ? ' Wat per portie telt, zoals de wrap, blijft per portie gelijk.' : ''}
          </p>
          <Stepper label="Verdelen over" value={split} onChange={setSplit} min={1} max={60} unit={(n) => (n === 1 ? 'portie' : 'porties')} />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="small muted">Per portie</span>
            <GoalBadge result={checkGoal(splitMacros, goal)} />
          </div>
          <MacroStrip m={splitMacros} />
        </section>
      )}

      <section className="card stack" aria-labelledby="vulling">
        <h2 id="vulling" className="section-title">
          Vulling wegen
        </h2>
        <p className="small muted">Weeg de afgewerkte vulling. Door vochtverlies kan dat minder zijn dan je ingrediënten, de macro's blijven gelijk.</p>
        <NumberField label="Gewicht van de afgewerkte vulling" unit="g" value={filling} onChange={setFilling} />
        {perFilling != null && (
          <p style={{ fontSize: 'var(--fs-lg)' }}>
            <strong className="num">{weight(perFilling)}</strong> per portie <span className="muted small">(bij {num(portions, 1)} porties)</span>
          </p>
        )}
      </section>

      {steps.length > 0 && (
        <section className="stack" aria-labelledby="bereiding">
          <h2 id="bereiding" className="section-title">
            Bereiding
          </h2>
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.id}>
                <span style={{ whiteSpace: 'pre-wrap' }}>{s.text}</span>
                {s.timer_minutes && (
                  <span className="meta">
                    <span>
                      <Clock size={14} aria-hidden="true" /> {num(s.timer_minutes, 1)} min
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {meal.notes && (
        <section className="stack" aria-labelledby="notities">
          <h2 id="notities" className="section-title">
            Notities
          </h2>
          <p style={{ whiteSpace: 'pre-wrap' }}>{meal.notes}</p>
        </section>
      )}

      <FreezeSheet
        open={freezeOpen}
        onClose={() => setFreezeOpen(false)}
        mealId={meal.id}
        mealName={meal.name}
        defaultCount={portions}
        onDone={() => navigate(`/meals/${meal.id}`, { replace: true })}
      />
      <PlanSheet open={planOpen} onClose={() => setPlanOpen(false)} day={today} mealId={meal.id} />
      <AddToListSheet open={listOpen} onClose={() => setListOpen(false)} mealId={meal.id} portions={portions} />
    </Screen>
  );
}
