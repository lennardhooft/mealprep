import { useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Copy, Plus, Search, Target, Trash2, X } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { GoalBadge, MacroStrip, ScoreInput, SelectField, Sheet } from '../../components/kit';
import { EmptyState, Notice, NumberField, TextField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { IngredientSheet } from '../ingredienten/IngredientSheet';
import { checkGoal, fillToTarget, macrosPerPortion, type Basis, type RecipeLine } from '../../lib/calc';
import { kcal, KIND_LABEL, num, weight } from '../../lib/format';
import * as db from '../../lib/db';
import type { IngredientRow, MealKind } from '../../lib/database.types';

type Line = { key: string; ingredientId: string; amountG: number | null; basis: Basis; measure: string };
type Step = { key: string; text: string; timer: number | null };
type Form = {
  name: string;
  kind: MealKind;
  type: string | null;
  protein_source: string | null;
  flavor: string;
  portions: number | null;
  shelf: number | null;
  score: number | null;
  favorite: boolean;
  notes: string;
  archived: boolean;
  lines: Line[];
  steps: Step[];
};

const uid = () => Math.random().toString(36).slice(2);
const KINDS: MealKind[] = ['hoofdmaaltijd', 'ontbijt', 'snack'];

function blank(): Form {
  return { name: '', kind: 'hoofdmaaltijd', type: null, protein_source: null, flavor: '', portions: null, shelf: null, score: null, favorite: false, notes: '', archived: false, lines: [], steps: [] };
}

export function MealEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const copyFrom = params.get('van');
  const navigate = useNavigate();
  const toast = useToast();
  const { mealById, ing, ingredientById, data, refresh } = useStore();
  const { goalFor, optionsOf, reload: reloadBasics } = useBasics();
  const existing = id ? mealById.get(id) : undefined;
  const source = existing ?? (copyFrom ? mealById.get(copyFrom) : undefined);
  const draftKey = `mealprep:draft:${id ?? (copyFrom ? `kopie-${copyFrom}` : 'nieuw')}`;

  const initial = useMemo<Form>(() => {
    if (!source) return blank();
    const m = source.meal;
    return {
      name: existing ? m.name : `${m.name} (kopie)`,
      kind: m.kind,
      type: m.type,
      protein_source: m.protein_source,
      flavor: m.flavor ?? '',
      portions: Number(m.portions_per_batch),
      shelf: m.shelf_life_months,
      score: m.score,
      favorite: existing ? m.favorite : false,
      notes: m.notes ?? '',
      archived: existing ? m.archived : false,
      lines: source.lines.map((l) => ({ key: uid(), ingredientId: l.ingredient_id, amountG: Number(l.amount_g), basis: l.basis, measure: l.measure ?? '' })),
      steps: source.steps.map((s) => ({ key: uid(), text: s.text, timer: s.timer_minutes != null ? Number(s.timer_minutes) : null })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source?.meal.id]);

  // Je invoer verdwijnt niet: een concept blijft bewaard tot je opslaat (ook als je offline bent).
  const [f, setF] = useState<Form>(() => {
    try {
      const d = sessionStorage.getItem(draftKey);
      if (d) return JSON.parse(d) as Form;
    } catch {
      /* ok */
    }
    return initial;
  });
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  useEffect(() => {
    try {
      if (dirty) sessionStorage.setItem(draftKey, JSON.stringify(f));
      else sessionStorage.removeItem(draftKey);
    } catch {
      /* ok */
    }
  }, [f, dirty, draftKey]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [triedSave, setTriedSave] = useState(false);
  const [picker, setPicker] = useState<null | { mode: 'add' } | { mode: 'fill' }>(null);
  const [newIngredient, setNewIngredient] = useState<string | null>(null);
  const [fill, setFill] = useState<{ ingredientId: string; target: number | null; basis: Basis } | null>(null);
  const [newOption, setNewOption] = useState<null | 'type' | 'protein'>(null);
  const [deleteState, setDeleteState] = useState<null | 'checking' | { blocked: string } | 'confirm'>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const savedRef = useRef(false);

  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  // Waarschuwing bij niet-opgeslagen wijzigingen: binnen de app en bij sluiten of vernieuwen.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !savedRef.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => {
      if (dirty && !savedRef.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [dirty]);

  const portions = f.portions ?? 0;
  const recipe: RecipeLine[] = f.lines.filter((l) => l.amountG != null).map((l) => ({ ingredientId: l.ingredientId, amountG: l.amountG ?? 0, basis: l.basis, measure: l.measure }));
  const per = portions > 0 ? macrosPerPortion(recipe, ing, portions) : null;
  const goal = goalFor(f.kind);
  const nameTaken = data.meals.some((m) => m.id !== existing?.meal.id && m.name.trim().toLowerCase() === f.name.trim().toLowerCase());

  const errors = {
    name: !f.name.trim() ? 'Geef je meal een naam.' : nameTaken ? 'Er bestaat al een meal met deze naam.' : null,
    portions: f.portions == null || f.portions <= 0 ? 'Vul in voor hoeveel porties het recept is (meer dan 0).' : null,
    lines: f.lines.some((l) => l.amountG == null) ? 'Vul bij elk ingrediënt een hoeveelheid in, of haal het weg.' : null,
  };
  const valid = !errors.name && !errors.portions && !errors.lines;

  const setLine = (key: string, p: Partial<Line>) => setF((x) => ({ ...x, lines: x.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) }));
  const move = <T,>(arr: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const a = [...arr];
    [a[i], a[j]] = [a[j], a[i]];
    return a;
  };

  function addIngredient(row: IngredientRow) {
    setF((x) => ({ ...x, lines: [...x.lines, { key: uid(), ingredientId: row.id, amountG: null, basis: 'batch', measure: '' }] }));
    setPicker(null);
    // het nieuwe hoeveelheidsveld krijgt de focus
    setTimeout(() => {
      const els = document.querySelectorAll<HTMLInputElement>('.edit-line .input.num');
      els[els.length - 1]?.focus();
    }, 80);
  }

  async function save() {
    setTriedSave(true);
    setError(null);
    if (!valid) {
      setError('Nog niet alles is ingevuld: kijk naar de rode meldingen.');
      return;
    }
    if (!navigator.onLine) {
      setError('Je bent offline. Recepten bewaren kan alleen online. Je invoer blijft staan: probeer opnieuw zodra je verbinding hebt.');
      return;
    }
    setBusy(true);
    try {
      const mealId = await db.saveMeal(
        {
          id: existing?.meal.id ?? null,
          name: f.name.trim(),
          type: f.type,
          protein_source: f.protein_source,
          flavor: f.flavor.trim() || null,
          kind: f.kind,
          portions_per_batch: portions,
          shelf_life_months: f.shelf,
          score: f.score,
          favorite: f.favorite,
          notes: f.notes.trim() || null,
          archived: f.archived,
        },
        f.lines.map((l) => ({ ingredient_id: l.ingredientId, amount_g: l.amountG ?? 0, basis: l.basis, measure: l.measure.trim() || null })),
        f.steps.filter((s) => s.text.trim()).map((s) => ({ text: s.text.trim(), timer_minutes: s.timer })),
      );
      await refresh();
      savedRef.current = true;
      sessionStorage.removeItem(draftKey);
      toast('Opgeslagen');
      navigate(`/meals/${mealId}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function startDelete() {
    if (!existing) return;
    setDeleteState('checking');
    try {
      const u = await db.mealUsage(existing.meal.id);
      if (u.any) {
        const parts = [
          u.freezer && `${u.freezer} vriezerbatch${u.freezer === 1 ? '' : 'es'}`,
          u.plan && `${u.plan} keer in je planning`,
          u.eaten && `${u.eaten} keer gegeten`,
          u.shopping && `${u.shopping} boodschappenlijst${u.shopping === 1 ? '' : 'en'}`,
        ].filter(Boolean);
        setDeleteState({ blocked: parts.join(', ') });
      } else setDeleteState('confirm');
    } catch (e) {
      setDeleteState(null);
      toast((e as Error).message);
    }
  }

  async function doDelete() {
    if (!existing) return;
    setBusy(true);
    try {
      await db.deleteMeal(existing.meal.id);
      savedRef.current = true;
      sessionStorage.removeItem(draftKey);
      await refresh();
      toast(`${existing.meal.name} verwijderd`);
      navigate('/meals', { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function setArchived(value: boolean) {
    if (!existing) return;
    setBusy(true);
    try {
      await db.setMealFlags(existing.meal.id, { archived: value });
      await refresh();
      savedRef.current = true;
      sessionStorage.removeItem(draftKey);
      toast(value ? 'Meal gearchiveerd' : 'Meal staat terug bij je meals');
      navigate(value ? '/meals' : `/meals/${existing.meal.id}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (id && !existing) {
    return (
      <Screen title="Meal bewerken" back={{ label: 'Meals', to: '/meals' }}>
        <EmptyState icon={<X size={26} />} title="Deze meal bestaat niet meer" text="Misschien heb je hem verwijderd. Ga terug naar je meals." />
      </Screen>
    );
  }

  const fillIngredient = fill ? ingredientById.get(fill.ingredientId) : undefined;
  const fillResult =
    fill && fillIngredient && fill.target != null && portions > 0
      ? fillToTarget(
          recipe,
          ing,
          portions,
          { id: fillIngredient.id, kcal: Number(fillIngredient.kcal), protein: Number(fillIngredient.protein), fat: Number(fillIngredient.fat), carbs: Number(fillIngredient.carbs) },
          fill.basis,
          fill.target,
        )
      : null;

  function applyFill() {
    if (!fill || !fillResult || !fillResult.ok) return;
    const add = fillResult.addTotalG;
    setF((x) => {
      const match = x.lines.find((l) => l.ingredientId === fill.ingredientId && l.basis === fill.basis);
      if (match) return { ...x, lines: x.lines.map((l) => (l === match ? { ...l, amountG: Math.round(((l.amountG ?? 0) + add) * 10) / 10 } : l)) };
      return { ...x, lines: [...x.lines, { key: uid(), ingredientId: fill.ingredientId, amountG: Math.round(add * 10) / 10, basis: fill.basis, measure: '' }] };
    });
    setFill(null);
    toast('Toegevoegd aan je recept. Vergeet niet op te slaan.');
  }

  const title = existing ? 'Meal bewerken' : copyFrom ? 'Meal dupliceren' : 'Meal toevoegen';
  const backTo = existing ? { label: existing.meal.name, to: `/meals/${existing.meal.id}` } : { label: 'Meals', to: '/meals' };

  return (
    <Screen title={title} back={backTo} wide>
      <div className="split">
        <div className="stack-lg">
          {!online && (
            <Notice tone="warn">
              <p className="small">Je bent offline. Je kunt verder typen, maar bewaren lukt pas als je weer verbinding hebt. Je invoer blijft staan.</p>
            </Notice>
          )}

          <section className="stack" aria-labelledby="gegevens">
            <h2 id="gegevens" className="section-title">
              Gegevens
            </h2>
            <TextField label="Naam" value={f.name} onChange={(name) => setF({ ...f, name })} error={triedSave || nameTaken ? errors.name : null} autoFocus={!existing} />
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="field__label">Soort</legend>
              <div className="segmented">
                {KINDS.map((k) => (
                  <button key={k} type="button" className="segmented__item" aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })}>
                    {KIND_LABEL[k]}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="grid-2">
              <NumberField label="Porties per batch" value={f.portions} onChange={(portions) => setF({ ...f, portions })} min={0.1} error={triedSave ? errors.portions : null} />
              <NumberField label="Houdbaar in vriezer" unit="mnd" value={f.shelf} onChange={(shelf) => setF({ ...f, shelf })} integer hint="Leeg = geen best-vóór-datum" />
            </div>
            <div className="grid-2">
              <OptionSelect label="Type" list="type" value={f.type} onChange={(type) => setF({ ...f, type })} options={optionsOf('type')} onNew={() => setNewOption('type')} />
              <OptionSelect
                label="Eiwitbron"
                list="protein"
                value={f.protein_source}
                onChange={(protein_source) => setF({ ...f, protein_source })}
                options={optionsOf('protein')}
                onNew={() => setNewOption('protein')}
              />
            </div>
            <TextField label="Smaak" value={f.flavor} onChange={(flavor) => setF({ ...f, flavor })} placeholder="Bv. pittig, romig" />
          </section>

          <section className="stack" aria-labelledby="ingredienten">
            <h2 id="ingredienten" className="section-title">
              Ingrediënten
            </h2>
            <p className="small muted">
              <strong>Hele batch</strong>: de hoeveelheid voor alle porties samen. <strong>Per portie</strong>: voor elke portie apart, zoals een wrap.
            </p>
            {f.lines.length === 0 && <p className="muted">Nog geen ingrediënten. Zoek ze hieronder of maak er een nieuw aan.</p>}
            <ol className="edit-lines">
              {f.lines.map((l, i) => {
                const row = ingredientById.get(l.ingredientId);
                const perG = l.amountG == null ? null : l.basis === 'batch' ? (portions > 0 ? l.amountG / portions : null) : l.amountG;
                return (
                  <li key={l.key} className="edit-line card">
                    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <strong style={{ overflowWrap: 'anywhere' }}>{row?.name ?? 'Onbekend ingrediënt'}</strong>
                      <div className="row" style={{ gap: 0 }}>
                        <button type="button" className="icon-btn" aria-label={`${row?.name}: hoger`} onClick={() => setF({ ...f, lines: move(f.lines, i, -1) })} disabled={i === 0}>
                          <ArrowUp size={20} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`${row?.name}: lager`}
                          onClick={() => setF({ ...f, lines: move(f.lines, i, 1) })}
                          disabled={i === f.lines.length - 1}
                        >
                          <ArrowDown size={20} aria-hidden="true" />
                        </button>
                        <button type="button" className="icon-btn" aria-label={`${row?.name} weghalen`} onClick={() => setF({ ...f, lines: f.lines.filter((x) => x.key !== l.key) })}>
                          <X size={20} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="segmented" role="group" aria-label={`${row?.name}: geldt voor`}>
                      <button type="button" className="segmented__item" aria-pressed={l.basis === 'batch'} onClick={() => setLine(l.key, { basis: 'batch' })}>
                        Hele batch
                      </button>
                      <button type="button" className="segmented__item" aria-pressed={l.basis === 'portion'} onClick={() => setLine(l.key, { basis: 'portion' })}>
                        Per portie
                      </button>
                    </div>
                    <div className="grid-2">
                      <NumberField
                        label={l.basis === 'batch' ? 'Hoeveelheid (batch)' : 'Hoeveelheid per portie'}
                        unit="g"
                        value={l.amountG}
                        onChange={(amountG) => setLine(l.key, { amountG })}
                        error={triedSave && l.amountG == null ? 'Vul in' : null}
                      />
                      <TextField label="Maat (optioneel)" value={l.measure} onChange={(measure) => setLine(l.key, { measure })} placeholder="±5 el" />
                    </div>
                    {perG != null && l.basis === 'batch' && <p className="small muted">{weight(perG)} per portie</p>}
                  </li>
                );
              })}
            </ol>
            {triedSave && errors.lines && <p className="field__error">{errors.lines}</p>}
            <button type="button" className="btn btn--block" onClick={() => setPicker({ mode: 'add' })}>
              <Plus size={18} aria-hidden="true" />
              Ingrediënt toevoegen
            </button>
          </section>

          <section className="stack" aria-labelledby="stappen">
            <h2 id="stappen" className="section-title">
              Bereiding
            </h2>
            {f.steps.length === 0 && <p className="muted">Nog geen stappen. Stappen zijn optioneel, maar handig in de kookmodus.</p>}
            <ol className="edit-lines">
              {f.steps.map((s, i) => (
                <li key={s.key} className="edit-line card">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>Stap {i + 1}</strong>
                    <div className="row" style={{ gap: 0 }}>
                      <button type="button" className="icon-btn" aria-label={`Stap ${i + 1} hoger`} onClick={() => setF({ ...f, steps: move(f.steps, i, -1) })} disabled={i === 0}>
                        <ArrowUp size={20} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Stap ${i + 1} lager`}
                        onClick={() => setF({ ...f, steps: move(f.steps, i, 1) })}
                        disabled={i === f.steps.length - 1}
                      >
                        <ArrowDown size={20} aria-hidden="true" />
                      </button>
                      <button type="button" className="icon-btn" aria-label={`Stap ${i + 1} weghalen`} onClick={() => setF({ ...f, steps: f.steps.filter((x) => x.key !== s.key) })}>
                        <X size={20} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="field">
                    <label className="sr-only" htmlFor={`stap-${s.key}`}>
                      Tekst van stap {i + 1}
                    </label>
                    <textarea
                      id={`stap-${s.key}`}
                      className="textarea"
                      value={s.text}
                      onChange={(e) => setF({ ...f, steps: f.steps.map((x) => (x.key === s.key ? { ...x, text: e.target.value } : x)) })}
                      placeholder="Wat doe je in deze stap?"
                    />
                  </div>
                  <NumberField
                    label="Timer (optioneel)"
                    unit="min"
                    value={s.timer}
                    min={0.1}
                    onChange={(timer) => setF({ ...f, steps: f.steps.map((x) => (x.key === s.key ? { ...x, timer } : x)) })}
                  />
                </li>
              ))}
            </ol>
            <button type="button" className="btn btn--block" onClick={() => setF({ ...f, steps: [...f.steps, { key: uid(), text: '', timer: null }] })}>
              <Plus size={18} aria-hidden="true" />
              Stap toevoegen
            </button>
          </section>

          <section className="stack" aria-labelledby="extra">
            <h2 id="extra" className="section-title">
              Extra
            </h2>
            <ScoreInput value={f.score} onChange={(score) => setF({ ...f, score })} />
            <label className="check-row">
              <input type="checkbox" checked={f.favorite} onChange={(e) => setF({ ...f, favorite: e.target.checked })} />
              Favoriet
            </label>
            <div className="field">
              <label className="field__label" htmlFor="notes">
                Notities
              </label>
              <textarea id="notes" className="textarea" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            </div>
          </section>

          {existing && (
            <section className="stack" aria-labelledby="beheer">
              <h2 id="beheer" className="section-title">
                Beheer
              </h2>
              <button type="button" className="btn" onClick={() => navigate(`/meals/nieuw?van=${existing.meal.id}`)} disabled={dirty}>
                <Copy size={18} aria-hidden="true" />
                Dupliceren
              </button>
              {dirty && <p className="small muted">Bewaar eerst je wijzigingen om te dupliceren of te archiveren.</p>}
              {existing.meal.archived ? (
                <button type="button" className="btn" onClick={() => setArchived(false)} disabled={busy || dirty}>
                  <ArchiveRestore size={18} aria-hidden="true" />
                  Terugzetten bij mijn meals
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => setArchived(true)} disabled={busy || dirty}>
                  <Archive size={18} aria-hidden="true" />
                  Archiveren
                </button>
              )}
              {deleteState == null || deleteState === 'checking' ? (
                <button type="button" className="btn btn--danger" onClick={startDelete} disabled={deleteState === 'checking'}>
                  <Trash2 size={18} aria-hidden="true" />
                  {deleteState === 'checking' ? 'Even controleren…' : 'Verwijderen'}
                </button>
              ) : deleteState === 'confirm' ? (
                <div className="stack">
                  <p className="small">Er hangt niets aan deze meal. Wil je hem echt verwijderen? Dat kan niet ongedaan worden.</p>
                  <div className="grid-2">
                    <button type="button" className="btn" onClick={() => setDeleteState(null)}>
                      Nee
                    </button>
                    <button type="button" className="btn btn--danger" onClick={doDelete} disabled={busy}>
                      Ja, verwijderen
                    </button>
                  </div>
                </div>
              ) : (
                <Notice>
                  <div className="stack" style={{ flex: 1 }}>
                    <p className="small">Deze meal heeft geschiedenis ({deleteState.blocked}), dus hij kan niet echt weg. Archiveer hem: dan verdwijnt hij uit je lijst en blijft de geschiedenis kloppen.</p>
                    <button type="button" className="btn" onClick={() => setArchived(true)} disabled={busy || dirty}>
                      <Archive size={18} aria-hidden="true" />
                      Archiveren
                    </button>
                  </div>
                </Notice>
              )}
            </section>
          )}
        </div>

        <aside className="split__side stack">
          <section className="card stack" aria-labelledby="live" aria-live="polite">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 id="live" className="section-title">
                Per portie
              </h2>
              {per && <GoalBadge result={checkGoal(per, goal)} />}
            </div>
            {per ? <MacroStrip m={per} big /> : <p className="muted small">Vul het aantal porties in om de macro's per portie te zien.</p>}
            {goal ? (
              <p className="small muted">
                Doel {KIND_LABEL[f.kind].toLowerCase()}: {goal.maxKcal != null ? `max. ${kcal(goal.maxKcal)} kcal` : ''}
                {goal.maxKcal != null && goal.minProtein != null ? ', ' : ''}
                {goal.minProtein != null ? `min. ${num(goal.minProtein, 0)} g eiwit` : ''}
              </p>
            ) : (
              <p className="small muted">Geen doel voor {KIND_LABEL[f.kind].toLowerCase()} ingesteld, dus geen oordeel.</p>
            )}
            <button type="button" className="btn" onClick={() => setPicker({ mode: 'fill' })} disabled={!per}>
              <Target size={18} aria-hidden="true" />
              Vul aan tot doel
            </button>
          </section>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="button" className="btn btn--primary btn--block" style={{ minHeight: 56 }} onClick={save} disabled={busy}>
            {busy ? 'Bezig met bewaren…' : existing ? 'Wijzigingen bewaren' : 'Meal bewaren'}
          </button>
        </aside>
      </div>

      <IngredientPicker
        open={picker != null}
        title={picker?.mode === 'fill' ? 'Welk ingrediënt vul je aan?' : 'Ingrediënt toevoegen'}
        preferIds={picker?.mode === 'fill' ? f.lines.map((l) => l.ingredientId) : []}
        onClose={() => setPicker(null)}
        onPick={(row) => {
          if (picker?.mode === 'fill') {
            const existingLine = f.lines.find((l) => l.ingredientId === row.id);
            setFill({ ingredientId: row.id, target: goal?.maxKcal ?? null, basis: existingLine?.basis ?? 'batch' });
            setPicker(null);
          } else addIngredient(row);
        }}
        onCreate={(name) => setNewIngredient(name)}
      />

      <IngredientSheet
        open={newIngredient != null}
        initialName={newIngredient ?? ''}
        onClose={() => setNewIngredient(null)}
        onSaved={(row) => {
          if (picker?.mode === 'fill') {
            setFill({ ingredientId: row.id, target: goal?.maxKcal ?? null, basis: 'batch' });
            setPicker(null);
          } else addIngredient(row);
        }}
      />

      <Sheet
        open={fill != null}
        onClose={() => setFill(null)}
        title="Vul aan tot doel"
        footer={
          <button type="button" className="btn btn--primary btn--block" disabled={!fillResult || !fillResult.ok} onClick={applyFill}>
            Toevoegen aan recept
          </button>
        }
      >
        {fill && fillIngredient && (
          <>
            <p>
              Hoeveel <strong>{fillIngredient.name}</strong> heb je nodig om per portie op dit aantal kcal te komen?
            </p>
            <NumberField label="Doel per portie" unit="kcal" value={fill.target} onChange={(target) => setFill({ ...fill, target })} />
            <div className="segmented" role="group" aria-label="Geldt voor">
              <button type="button" className="segmented__item" aria-pressed={fill.basis === 'batch'} onClick={() => setFill({ ...fill, basis: 'batch' })}>
                Hele batch
              </button>
              <button type="button" className="segmented__item" aria-pressed={fill.basis === 'portion'} onClick={() => setFill({ ...fill, basis: 'portion' })}>
                Per portie
              </button>
            </div>
            {fillResult && fillResult.ok && (
              <div className="card stack">
                <p style={{ fontSize: 'var(--fs-lg)' }}>
                  <strong className="num">+ {weight(fillResult.addTotalG)}</strong> {fill.basis === 'batch' ? `voor de hele batch (${weight(fillResult.addPerPortionG)} per portie)` : 'per portie'}
                </p>
                <p className="small muted">Resultaat per portie, eerst bekijken:</p>
                <MacroStrip m={fillResult.after} />
                <GoalBadge result={checkGoal(fillResult.after, goal)} />
              </div>
            )}
            {fillResult && !fillResult.ok && (
              <Notice tone="warn">
                <p className="small">
                  {fillResult.reason === 'al_genoeg'
                    ? `Je zit nu al op ${kcal(fillResult.before.kcal)} kcal per portie, dus er moet niets bij om op ${kcal(fill.target ?? 0)} te komen.`
                    : fillResult.reason === 'geen_kcal'
                      ? `${fillIngredient.name} heeft 0 kcal per 100 g, dus daarmee kun je niet aanvullen.`
                      : 'Vul eerst het aantal porties in.'}
                </p>
              </Notice>
            )}
            {fill.target == null && <p className="small muted">Vul het aantal kcal per portie in dat je wilt halen.</p>}
          </>
        )}
      </Sheet>

      <NewOptionSheet
        list={newOption}
        onClose={() => setNewOption(null)}
        onSaved={async (value) => {
          await reloadBasics();
          if (newOption === 'type') setF((x) => ({ ...x, type: value }));
          if (newOption === 'protein') setF((x) => ({ ...x, protein_source: value }));
          setNewOption(null);
        }}
        count={newOption ? optionsOf(newOption).length : 0}
      />

      <Sheet
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Wijzigingen niet bewaard"
        footer={
          <div className="grid-2">
            <button type="button" className="btn" onClick={() => blocker.reset?.()}>
              Blijven
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                sessionStorage.removeItem(draftKey);
                savedRef.current = true;
                blocker.proceed?.();
              }}
            >
              Weggooien
            </button>
          </div>
        }
      >
        <p>Je hebt wijzigingen die nog niet bewaard zijn. Wil je ze weggooien?</p>
      </Sheet>
    </Screen>
  );
}

function OptionSelect({
  label,
  value,
  onChange,
  options,
  onNew,
}: {
  label: string;
  list: 'type' | 'protein';
  value: string | null;
  onChange: (v: string | null) => void;
  options: string[];
  onNew: () => void;
}) {
  const all = value && !options.includes(value) ? [...options, value] : options;
  return (
    <div className="stack" style={{ gap: 4 }}>
      <SelectField
        label={label}
        value={value}
        onChange={(v) => (v === '__nieuw__' ? onNew() : onChange(v))}
        empty="Kies…"
        options={[...all.map((v) => ({ value: v, label: v })), { value: '__nieuw__', label: '+ Nieuwe keuze…' }]}
      />
    </div>
  );
}

function NewOptionSheet({ list, onClose, onSaved, count }: { list: null | 'type' | 'protein'; onClose: () => void; onSaved: (v: string) => void; count: number }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setValue('');
    setError(null);
  }, [list]);
  return (
    <Sheet
      open={list != null}
      onClose={onClose}
      title={list === 'type' ? 'Nieuw type' : 'Nieuwe eiwitbron'}
      footer={
        <button
          type="button"
          className="btn btn--primary btn--block"
          disabled={busy}
          onClick={async () => {
            if (!value.trim() || !list) {
              setError('Vul een naam in.');
              return;
            }
            setBusy(true);
            try {
              await db.addOption(list, value.trim(), count);
              onSaved(value.trim());
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Toevoegen
        </button>
      }
    >
      <TextField label="Naam" value={value} onChange={setValue} autoFocus />
      {error && <Notice tone="error">{error}</Notice>}
    </Sheet>
  );
}

/** Zoeken terwijl je typt. Bestaat het nog niet, dan maak je het meteen aan. */
function IngredientPicker({
  open,
  title,
  onClose,
  onPick,
  onCreate,
  preferIds,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onPick: (row: IngredientRow) => void;
  onCreate: (name: string) => void;
  preferIds: string[];
}) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  useEffect(() => {
    if (open) setQ('');
  }, [open]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const results = data.ingredients
    .filter((i) => words.every((w) => i.name.toLowerCase().includes(w)))
    .sort((a, b) => Number(preferIds.includes(b.id)) - Number(preferIds.includes(a.id)) || a.name.localeCompare(b.name, 'nl'))
    .slice(0, 40);
  const exact = data.ingredients.some((i) => i.name.trim().toLowerCase() === q.trim().toLowerCase());
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <label className="search">
        <span className="sr-only">Zoek een ingrediënt</span>
        <Search size={20} aria-hidden="true" />
        <input className="input" type="search" placeholder="Typ om te zoeken" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </label>
      {q.trim() && !exact && (
        <button type="button" className="btn btn--primary btn--block" onClick={() => onCreate(q.trim())}>
          <Plus size={18} aria-hidden="true" />
          Nieuw: “{q.trim()}” aanmaken
        </button>
      )}
      {results.length === 0 ? (
        <p className="muted">{data.ingredients.length === 0 ? 'Je hebt nog geen ingrediënten. Typ een naam om het eerste aan te maken.' : 'Niets gevonden.'}</p>
      ) : (
        <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {results.map((i) => (
            <li key={i.id}>
              <button type="button" className="list-row" onClick={() => onPick(i)}>
                <span className="list-row__main">
                  <span className="list-row__title">{i.name}</span>
                  <span className="list-row__sub">
                    {kcal(Number(i.kcal))} kcal · {num(Number(i.protein), 1)} g eiwit per 100 g
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!q.trim() && data.ingredients.length > 0 && <p className="small muted">Typ de naam van een ingrediënt. Staat het er niet bij, dan maak je het meteen aan.</p>}
    </Sheet>
  );
}
